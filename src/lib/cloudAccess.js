import { collection, doc, documentId, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { firestore } from './firebaseClient.js';

const allowedRoles = new Set(['admin', 'usuario']);

function profileFromData(user, data) {
  if (!data || data.ativo !== true || !allowedRoles.has(data.perfil)) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    nome: typeof data.nome === 'string' ? data.nome.slice(0, 100) : '',
    perfil: data.perfil,
    ativo: true,
  };
}

function profileQuery(uid) {
  return query(collection(firestore, 'perfis'), where(documentId(), '==', uid));
}

/** One-shot read used for initial access checks and as a fallback when Listen is blocked. */
export async function loadCloudProfile(user) {
  if (!user?.uid) return null;
  if (!firestore) throw new Error('Firestore não está configurado neste ambiente.');
  const snapshot = await getDocs(profileQuery(user.uid));
  const profile = snapshot.docs[0]?.data();
  return profileFromData(user, profile);
}

/** Watches an authenticated profile, then falls back to a one-time getDocs read on listener errors. */
export function subscribeCloudProfile(user, onProfile, onError = () => {}) {
  if (!user?.uid) {
    onProfile(null);
    return () => {};
  }
  if (!firestore) {
    onError(new Error('Firestore não está configurado neste ambiente.'));
    return () => {};
  }

  let stopped = false;
  let fallbackStarted = false;
  let unsubscribe = () => {};

  const fallbackToSingleRead = async listenerError => {
    if (stopped || fallbackStarted) return;
    fallbackStarted = true;
    unsubscribe();
    try {
      const profile = await loadCloudProfile(user);
      if (!stopped) onProfile(profile);
    } catch (error) {
      if (!stopped) onError(error || listenerError);
    }
  };

  unsubscribe = onSnapshot(
    doc(firestore, 'perfis', user.uid),
    snapshot => onProfile(profileFromData(user, snapshot.exists() ? snapshot.data() : null)),
    fallbackToSingleRead,
  );

  return () => {
    stopped = true;
    unsubscribe();
  };
}

export function isCloudAdmin(profile) {
  return profile?.perfil === 'admin' && profile?.ativo === true;
}
