import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { isCloudAdmin, loadCloudProfile } from './cloudAccess.js';
import { firestore, getFirebaseAuth } from './firebaseClient.js';

const TRANSACTION_CONCURRENCY = 20;

export { prepareLocalMigration } from './firestoreMigrationPlan.js';

async function assertAdmin(user) {
  const auth = getFirebaseAuth();
  if (!user?.uid || user.uid !== auth?.currentUser?.uid) {
    throw new Error('Sessão Firebase inválida. Entre novamente.');
  }
  const profile = await loadCloudProfile(user);
  if (!isCloudAdmin(profile)) {
    throw new Error('Apenas um perfil administrador ativo pode importar dados.');
  }
}

async function createIfMissing(item) {
  const reference = doc(firestore, item.collection, item.id);
  return runTransaction(firestore, async transaction => {
    const existing = await transaction.get(reference);
    if (existing.exists()) return false;

    transaction.set(reference, {
      ...item.data,
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp(),
    });
    return true;
  });
}

/** Cria apenas documentos ausentes, usando transações para não sobrescrever em concorrência. */
export async function importLocalMigration(plan, user, onProgress = () => {}) {
  if (!Array.isArray(plan?.machines) || !Array.isArray(plan?.models)) {
    throw new Error('Prévia de importação inválida. Selecione o backup novamente.');
  }
  await assertAdmin(user);

  const writes = [
    ...plan.machines.map(item => ({ collection: 'maquinas', ...item })),
    ...plan.models.map(item => ({ collection: 'modelos', ...item })),
  ];
  let importedMachines = 0;
  let importedModels = 0;
  let skippedExisting = 0;

  for (let offset = 0; offset < writes.length; offset += TRANSACTION_CONCURRENCY) {
    const chunk = writes.slice(offset, offset + TRANSACTION_CONCURRENCY);
    const outcomes = await Promise.all(chunk.map(createIfMissing));
    outcomes.forEach((created, index) => {
      if (created && chunk[index].collection === 'maquinas') importedMachines += 1;
      else if (created) importedModels += 1;
      else skippedExisting += 1;
    });
    onProgress({
      processed: offset + chunk.length,
      total: writes.length,
      imported: importedMachines + importedModels,
    });
  }

  return {
    machines: importedMachines,
    models: importedModels,
    imported: importedMachines + importedModels,
    skippedExisting,
    skippedInvalid: plan.skipped.length,
  };
}
