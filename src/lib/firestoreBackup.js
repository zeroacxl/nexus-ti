import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { bancoVazio } from './core.js';
import { loadCloudProfile } from './cloudAccess.js';
import { firestore, getFirebaseAuth } from './firebaseClient.js';
import { sanitizeDatabase } from './databaseSanitizer.js';
import {
  assertCloudAdminSession,
  buildCompatibilityDocuments,
  buildFirestoreDocuments,
  CLOUD_COLLECTIONS,
  executeBatchedUpserts,
  mergeCloudBackup,
  prepareCloudBackup,
  previewCloudBackup,
  restoreCloudDatabase,
  summarizeCloudDatabase,
} from './firestoreBackupPlan.js';

const LEGACY_DATA_COLLECTION = 'nexusData';
const LEGACY_DATA_DOCUMENT = 'current';
const WRITE_BATCH_SIZE = 350;
const normalizedCollections = Object.values(CLOUD_COLLECTIONS);

function legacyRootReference() {
  return doc(firestore, LEGACY_DATA_COLLECTION, LEGACY_DATA_DOCUMENT);
}

async function assertAdministrator(user) {
  const auth = getFirebaseAuth();
  const profile = user?.uid ? await loadCloudProfile(user) : null;
  assertCloudAdminSession(user, auth?.currentUser, profile);
  if (!firestore) throw new Error('Firestore não está configurado neste build.');
}

function legacyDatabaseFromCollections(machineSnapshot, modelSnapshot) {
  const database = {
    versao: 1,
    config: {},
    contagens: {},
    padroes: modelSnapshot.docs.map(snapshot => {
      const { criadoPor, criadoEm, atualizadoPor, atualizadoEm, ...pattern } = snapshot.data();
      return { ...pattern, id: snapshot.id };
    }),
    termoSeq: {},
    manutencaoSeq: 1,
    manutencoes: [],
    termos: [],
    auditoria: [],
  };

  for (const snapshot of machineSnapshot.docs) {
    const stored = snapshot.data();
    const months = (
      Array.isArray(stored.mesesInventariados) ? stored.mesesInventariados : []
    ).filter(month => /^\d{4}-(0[1-9]|1[0-2])$/.test(month));
    if (!months.length && /^\d{4}-(0[1-9]|1[0-2])/.test(stored.dataHora || '')) {
      months.push(stored.dataHora.slice(0, 7));
    }
    const { criadoPor, criadoEm, atualizadoPor, atualizadoEm, mesesInventariados, ...item } =
      stored;
    for (const month of months) {
      database.contagens[month] ||= {
        criadaEm: new Date().toISOString(),
        validada: false,
        validadaEm: '',
        itens: [],
      };
      if (!database.contagens[month].itens.some(existing => existing.id === snapshot.id)) {
        database.contagens[month].itens.push({ ...item, id: snapshot.id });
      }
    }
  }
  return database;
}

async function readDatabaseDocuments() {
  const [root, machineSnapshot, modelSnapshot, ...collectionSnapshots] = await Promise.all([
    getDoc(legacyRootReference()),
    getDocs(collection(firestore, 'maquinas')),
    getDocs(collection(firestore, 'modelos')),
    ...normalizedCollections.map(name => getDocs(collection(firestore, name))),
  ]);
  const cloudCollections = Object.fromEntries(
    normalizedCollections.map((name, index) => [
      name,
      collectionSnapshots[index].docs.map(snapshot => ({ id: snapshot.id, ...snapshot.data() })),
    ]),
  );
  return {
    root,
    machineSnapshot,
    modelSnapshot,
    cloudCollections,
    hasNormalizedData: collectionSnapshots.some(snapshot => !snapshot.empty),
  };
}

/** Reads normalized cloud collections and migrates older root/legacy documents into the app schema. */
export async function loadCloudDatabase(user) {
  await assertAdministrator(user);
  const snapshots = await readDatabaseDocuments();
  const legacyDatabase = legacyDatabaseFromCollections(
    snapshots.machineSnapshot,
    snapshots.modelSnapshot,
  );
  const normalizedDatabase = restoreCloudDatabase(snapshots.cloudCollections, bancoVazio());
  const oldRootDatabase = snapshots.root.exists() ? snapshots.root.data()?.database : null;

  let database = snapshots.hasNormalizedData
    ? normalizedDatabase
    : oldRootDatabase && typeof oldRootDatabase === 'object'
      ? oldRootDatabase
      : legacyDatabase;
  if (snapshots.hasNormalizedData && oldRootDatabase && typeof oldRootDatabase === 'object') {
    database = mergeCloudBackup(database, oldRootDatabase);
  }
  database = mergeCloudBackup(database, legacyDatabase);
  return sanitizeDatabase(database);
}

async function writeCompatibilityDocuments(database, user) {
  const documents = buildCompatibilityDocuments(database, user.uid);
  const [machines, models] = await Promise.all([
    getDocs(collection(firestore, 'maquinas')),
    getDocs(collection(firestore, 'modelos')),
  ]);
  const existingDocuments = {
    maquinas: new Map(machines.docs.map(snapshot => [snapshot.id, snapshot.data()])),
    modelos: new Map(models.docs.map(snapshot => [snapshot.id, snapshot.data()])),
  };
  return documents.map(item => ({
    ...item,
    previous: existingDocuments[item.collection].get(item.id),
  }));
}

async function deleteRemovedCloudDocuments(database) {
  const canonicalWrites = buildFirestoreDocuments(database);
  const managedCollections = [
    CLOUD_COLLECTIONS.patterns,
    CLOUD_COLLECTIONS.counts,
    CLOUD_COLLECTIONS.countItems,
    CLOUD_COLLECTIONS.assets,
    CLOUD_COLLECTIONS.terms,
    CLOUD_COLLECTIONS.maintenance,
    CLOUD_COLLECTIONS.audit,
  ];
  const desiredByCollection = new Map(
    managedCollections.map(name => [
      name,
      new Set(canonicalWrites.filter(item => item.collection === name).map(item => item.id)),
    ]),
  );
  const existingByCollection = await Promise.all(
    managedCollections.map(name => getDocs(collection(firestore, name))),
  );
  const staleReferences = existingByCollection.flatMap((snapshot, index) => {
    const collectionName = managedCollections[index];
    return snapshot.docs
      .filter(item => !desiredByCollection.get(collectionName).has(item.id))
      .map(item => item.ref);
  });
  for (let offset = 0; offset < staleReferences.length; offset += WRITE_BATCH_SIZE) {
    const batch = writeBatch(firestore);
    staleReferences
      .slice(offset, offset + WRITE_BATCH_SIZE)
      .forEach(reference => batch.delete(reference));
    await batch.commit();
  }
}

async function writeDatabaseCollections(
  database,
  user,
  onProgress = () => {},
  { deleteMissing = false } = {},
) {
  const canonicalWrites = buildFirestoreDocuments(database);
  const compatibilityWrites = await writeCompatibilityDocuments(database, user);
  const writes = [...canonicalWrites, ...compatibilityWrites];

  await executeBatchedUpserts(
    writes,
    async chunk => {
      const batch = writeBatch(firestore);
      for (const item of chunk) {
        let data = item.data;
        if (item.collection === 'maquinas' || item.collection === 'modelos') {
          data = { ...data, atualizadoEm: serverTimestamp() };
          if (item.previous) {
            delete data.criadoPor;
            delete data.criadoEm;
            if (item.collection === 'maquinas' && item.previous.origem) {
              data.origem = item.previous.origem;
            }
          } else {
            data.criadoEm = serverTimestamp();
          }
        } else {
          data = {
            ...data,
            updatedBy: user.uid,
            updatedAt: serverTimestamp(),
          };
        }
        batch.set(doc(firestore, item.collection, item.id), data, { merge: true });
      }
      await batch.commit();
    },
    WRITE_BATCH_SIZE,
    progress => onProgress({ ...progress, phase: 'writing' }),
  );
  if (deleteMissing) await deleteRemovedCloudDocuments(database);

  // A small marker is written last. On a partial failure, retrying safely upserts every document.
  await setDoc(legacyRootReference(), {
    versao: 2,
    schema: 'nexus-normalized-v1',
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });
  return {
    canonicalDocuments: canonicalWrites.length,
    compatibilityDocuments: compatibilityWrites.length,
  };
}

/** Imports every entity into its own Firestore collection using admin Client SDK batches. */
export async function importCloudBackup(preparedBackup, user, onProgress = () => {}) {
  await assertAdministrator(user);
  if (!preparedBackup?.database || preparedBackup.versao !== 1) {
    throw new Error('Prévia de backup inválida. Selecione o arquivo novamente.');
  }

  const existingDatabase = await loadCloudDatabase(user);
  const mergedDatabase = mergeCloudBackup(existingDatabase, preparedBackup.database);
  let writeResult;
  try {
    writeResult = await writeDatabaseCollections(mergedDatabase, user, progress =>
      onProgress({ ...progress, phase: 'writing' }),
    );
  } catch (cause) {
    if (cause?.code === 'backup/partial' || cause?.code === 'backup/invalid') throw cause;
    throw Object.assign(
      new Error(
        'A importação foi aplicada parcialmente ou foi bloqueada pelas regras. Repita o mesmo backup após corrigir a permissão; não há remoção de dados nesta operação.',
      ),
      { code: 'backup/partial', cause },
    );
  }

  try {
    const verifiedDatabase = await loadCloudDatabase(user);
    const counts = summarizeCloudDatabase(verifiedDatabase);
    const expected = summarizeCloudDatabase(mergedDatabase);
    if (JSON.stringify(counts) !== JSON.stringify(expected)) {
      throw new Error('As contagens lidas não correspondem às gravadas.');
    }
    onProgress({ phase: 'verified', processed: writeResult.canonicalDocuments });
    return {
      database: verifiedDatabase,
      counts,
      ...writeResult,
    };
  } catch (cause) {
    throw Object.assign(
      new Error(
        'Os dados foram gravados, mas a releitura de verificação não terminou. Repita o mesmo backup para verificar novamente.',
      ),
      { code: 'backup/partial', cause },
    );
  }
}

/** Persists the same cloud schema used by import, so app changes survive reloads. */
export async function saveCloudDatabase(database, user) {
  await assertAdministrator(user);
  const safeDatabase = sanitizeDatabase(database);
  await writeDatabaseCollections(safeDatabase, user, () => {}, { deleteMissing: true });
}

export { prepareCloudBackup, previewCloudBackup } from './firestoreBackupPlan.js';
