import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { isCloudAdmin, loadCloudProfile } from './cloudAccess.js';
import { firestore, getFirebaseAuth } from './firebaseClient.js';
import { sanitizeDatabase } from './databaseSanitizer.js';
import {
  assertCloudAdminSession,
  buildCompatibilityDocuments,
  executeBatchedUpserts,
  MAX_FIRESTORE_DATABASE_BYTES,
  mergeCloudBackup,
  prepareCloudBackup,
  previewCloudBackup,
  summarizeCloudDatabase,
} from './firestoreBackupPlan.js';

const APP_DATA_COLLECTION = 'nexusData';
const APP_DATA_DOCUMENT = 'current';
const WRITE_BATCH_SIZE = 400;

function rootReference() {
  return doc(firestore, APP_DATA_COLLECTION, APP_DATA_DOCUMENT);
}

function jsonSafeDatabase(database) {
  let serialized;
  try {
    serialized = JSON.stringify(database);
  } catch {
    throw new Error('O banco contém um valor incompatível com o armazenamento Firestore.');
  }
  if (!serialized || new TextEncoder().encode(serialized).length > MAX_FIRESTORE_DATABASE_BYTES) {
    throw Object.assign(
      new Error('O banco excede o limite seguro de tamanho para um documento Firestore.'),
      { code: 'backup/size-limit' },
    );
  }
  return JSON.parse(serialized);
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

/** Reads the canonical cloud database and imports legacy machine/model documents as fallback. */
export async function loadCloudDatabase(user) {
  await assertAdministrator(user);
  const reference = rootReference();
  const [rootSnapshot, machineSnapshot, modelSnapshot] = await Promise.all([
    getDoc(reference),
    getDocs(collection(firestore, 'maquinas')),
    getDocs(collection(firestore, 'modelos')),
  ]);
  const legacyDatabase = legacyDatabaseFromCollections(machineSnapshot, modelSnapshot);

  if (!rootSnapshot.exists()) return sanitizeDatabase(legacyDatabase);
  const storedDatabase = rootSnapshot.data()?.database;
  if (!storedDatabase || typeof storedDatabase !== 'object') {
    throw new Error('O documento de dados cloud está inválido. Contate o administrador.');
  }
  return sanitizeDatabase(mergeCloudBackup(storedDatabase, legacyDatabase));
}

export async function saveCloudDatabase(database, user) {
  await assertAdministrator(user);
  const safeDatabase = jsonSafeDatabase(database);
  await setDoc(rootReference(), {
    versao: 1,
    database: safeDatabase,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });
}

async function writeCompatibilityDocuments(database, user, onProgress) {
  const documents = buildCompatibilityDocuments(database, user.uid);
  const [machines, models] = await Promise.all([
    getDocs(collection(firestore, 'maquinas')),
    getDocs(collection(firestore, 'modelos')),
  ]);
  const existingDocuments = {
    maquinas: new Map(machines.docs.map(snapshot => [snapshot.id, snapshot.data()])),
    modelos: new Map(models.docs.map(snapshot => [snapshot.id, snapshot.data()])),
  };

  await executeBatchedUpserts(
    documents,
    async chunk => {
      const batch = writeBatch(firestore);
      for (const item of chunk) {
        const previous = existingDocuments[item.collection].get(item.id);
        const data = {
          ...item.data,
          atualizadoEm: serverTimestamp(),
        };
        if (previous) {
          delete data.criadoPor;
          delete data.criadoEm;
          if (item.collection === 'maquinas' && previous.origem) {
            data.origem = previous.origem;
          }
        } else {
          data.criadoEm = serverTimestamp();
        }
        batch.set(doc(firestore, item.collection, item.id), data, { merge: true });
      }
      await batch.commit();
    },
    WRITE_BATCH_SIZE,
    onProgress,
  );
  return { compatibilityDocuments: documents.length };
}

/** Imports a complete backup into the canonical app document, then mirrors legacy collections. */
export async function importCloudBackup(preparedBackup, user, onProgress = () => {}) {
  await assertAdministrator(user);
  if (!preparedBackup?.database || preparedBackup.versao !== 1) {
    throw new Error('Prévia de backup inválida. Selecione o arquivo novamente.');
  }

  const existingDatabase = await loadCloudDatabase(user);
  let mergedDatabase;
  try {
    await runTransaction(firestore, async transaction => {
      const snapshot = await transaction.get(rootReference());
      const latest = snapshot.exists() ? snapshot.data()?.database : null;
      const latestWithLegacy = latest
        ? mergeCloudBackup(latest, existingDatabase)
        : existingDatabase;
      mergedDatabase = mergeCloudBackup(latestWithLegacy, preparedBackup.database);
      const safeDatabase = jsonSafeDatabase(mergedDatabase);
      transaction.set(rootReference(), {
        versao: 1,
        database: safeDatabase,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (cause) {
    if (['backup/invalid', 'backup/size-limit'].includes(cause?.code)) throw cause;
    throw Object.assign(
      new Error(
        'Não foi possível gravar o backup no Firestore. Confira as regras e tente novamente.',
      ),
      { code: 'backup/write-failed', cause },
    );
  }

  let compatibilityResult;
  try {
    compatibilityResult = await writeCompatibilityDocuments(mergedDatabase, user, progress =>
      onProgress({ ...progress, phase: 'compatibility' }),
    );
  } catch (cause) {
    if (cause?.code === 'backup/partial') throw cause;
    throw Object.assign(
      new Error(
        'O banco principal foi gravado, mas a atualização de compatibilidade ficou incompleta. Repita o mesmo backup; a operação é idempotente.',
      ),
      { code: 'backup/partial', cause },
    );
  }

  try {
    const verifiedSnapshot = await getDoc(rootReference());
    if (!verifiedSnapshot.exists()) throw new Error('Documento de verificação ausente.');
    const verifiedDatabase = verifiedSnapshot.data()?.database;
    const counts = summarizeCloudDatabase(verifiedDatabase);
    const expected = summarizeCloudDatabase(mergedDatabase);
    if (JSON.stringify(counts) !== JSON.stringify(expected)) {
      throw new Error('As contagens lidas não correspondem às gravadas.');
    }
    onProgress({ phase: 'verified', processed: compatibilityResult.compatibilityDocuments });
    return {
      database: sanitizeDatabase(verifiedDatabase),
      counts,
      compatibilityDocuments: compatibilityResult.compatibilityDocuments,
    };
  } catch (cause) {
    throw Object.assign(
      new Error(
        'Os dados foram gravados, mas a verificação de leitura não terminou. Repita o mesmo backup para verificar novamente.',
      ),
      { code: 'backup/partial', cause },
    );
  }
}

export { prepareCloudBackup, previewCloudBackup } from './firestoreBackupPlan.js';
