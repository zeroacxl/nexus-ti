import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { firestore, getFirebaseAuth } from './firebaseClient.js';
import { isCloudAdmin, loadCloudProfile } from './cloudAccess.js';

const VALID_ORIGINS = new Set(['manual', 'leitura', 'importacao']);

async function requireAdmin() {
  const auth = getFirebaseAuth();
  const user = auth?.currentUser;
  if (!user?.uid) {
    throw Object.assign(new Error('Entre com uma conta Firebase para salvar no Firestore.'), {
      code: 'auth/unauthenticated',
    });
  }
  if (!firestore) throw new Error('Firestore não está configurado neste ambiente.');

  const profile = await loadCloudProfile(user);
  if (!isCloudAdmin(profile)) {
    throw Object.assign(new Error('Somente um administrador ativo pode alterar máquinas.'), {
      code: 'permission-denied',
    });
  }
  return user;
}

function originFor(item, existing) {
  if (existing?.origem) return existing.origem;
  if (item.origem === 'importacao' || item.origem === 'importado') return 'importacao';
  if (item.origem === 'leitura' || item.origem === 'leitor' || item.origem === 'escaneado')
    return 'leitura';
  return VALID_ORIGINS.has(item.origem) ? item.origem : 'manual';
}

function firestoreMessage(error) {
  const code = String(error?.code || '').toLowerCase();
  if (code.includes('unauthenticated'))
    return 'Sua sessão expirou. Entre novamente para salvar o ativo.';
  if (code.includes('permission-denied') || code.includes('unauthorized')) {
    return 'O Firestore recusou a gravação. Verifique se seu perfil está ativo como administrador e se as regras permitem a operação.';
  }
  if (code.includes('unavailable') || code.includes('deadline-exceeded')) {
    return 'Firestore indisponível no momento. Verifique sua conexão e tente novamente.';
  }
  if (
    error?.message?.startsWith('Entre com') ||
    error?.message?.startsWith('Somente ') ||
    error?.message?.startsWith('Firestore não está configurado')
  )
    return error.message;
  return `Não foi possível salvar no Firestore: ${error?.message || 'erro inesperado'}`;
}

export async function saveMachineToFirestore(item, month) {
  const user = await requireAdmin();
  const reference = doc(firestore, 'maquinas', item.id);

  await runTransaction(firestore, async transaction => {
    const snapshot = await transaction.get(reference);
    const existing = snapshot.exists() ? snapshot.data() : null;
    const months = new Set(
      Array.isArray(existing?.mesesInventariados) ? existing.mesesInventariados : [],
    );
    if (/^\d{4}-\d{2}$/.test(month || '')) months.add(month);

    transaction.set(reference, {
      tipo: String(item.tipo || 'Não identificado'),
      marca: String(item.marca || ''),
      modelo: String(item.modelo || ''),
      serial: String(item.serial || ''),
      patrimonio: String(item.patrimonio || ''),
      local: String(item.local || ''),
      responsavel: String(item.responsavel || ''),
      status: ['Manutenção', 'Locado', 'Disponível'].includes(item.status)
        ? item.status
        : 'Disponível',
      origem: originFor(item, existing),
      dataHora: String(item.dataHora || new Date().toISOString()),
      mesesInventariados: [...months].slice(-120),
      criadoPor: existing?.criadoPor || user.uid,
      criadoEm: existing?.criadoEm || serverTimestamp(),
      atualizadoPor: user.uid,
      atualizadoEm: serverTimestamp(),
    });
  });
}

export async function deleteMachineFromFirestore(id, month) {
  await requireAdmin();
  const reference = doc(firestore, 'maquinas', id);
  await runTransaction(firestore, async transaction => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists()) return;
    const existing = snapshot.data();
    const months = Array.isArray(existing.mesesInventariados) ? existing.mesesInventariados : [];
    if (!months.length || !months.includes(month)) {
      transaction.delete(reference);
      return;
    }
    const remainingMonths = months.filter(value => value !== month);
    if (!remainingMonths.length) transaction.delete(reference);
    else
      transaction.update(reference, {
        mesesInventariados: remainingMonths,
        atualizadoPor: getFirebaseAuth().currentUser.uid,
        atualizadoEm: serverTimestamp(),
      });
  });
}

export function explainFirestoreInventoryError(error) {
  return firestoreMessage(error);
}
