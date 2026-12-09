import { doc, getDoc } from 'firebase/firestore';
import { firestore } from './firebaseClient.js';

const allowedRoles = new Set(['admin', 'usuario']);

// Sem perfil ativo e válido, nenhuma conta recebe acesso por padrão.
export async function loadCloudProfile(user) {
  if (!user?.uid) return null;
  const snapshot = await getDoc(doc(firestore, 'perfis', user.uid));
  if (!snapshot.exists()) return null;
  const data = snapshot.data();
  if (data.ativo !== true || !allowedRoles.has(data.perfil)) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    nome: typeof data.nome === 'string' ? data.nome.slice(0, 100) : '',
    perfil: data.perfil,
  };
}

export function isCloudAdmin(profile) {
  return profile?.perfil === 'admin';
}
