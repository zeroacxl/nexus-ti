import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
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

async function loadCloudProfileWithGetDocs(user) {
  const snapshot = await getDocs(profileQuery(user.uid));
  return profileFromData(user, snapshot.docs[0]?.data());
}

/** Reads the exact profile document, then uses a one-time query if the read transport fails. */
export async function loadCloudProfile(user) {
  if (!user?.uid) return null;
  if (!firestore) throw new Error('Firestore não está configurado neste ambiente.');
  try {
    const snapshot = await getDoc(doc(firestore, 'perfis', user.uid));
    return profileFromData(user, snapshot.exists() ? snapshot.data() : null);
  } catch (error) {
    try {
      return await loadCloudProfileWithGetDocs(user);
    } catch {
      throw error;
    }
  }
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
      const profile = await loadCloudProfileWithGetDocs(user);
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
