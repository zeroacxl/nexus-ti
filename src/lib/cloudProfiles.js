import { collection, deleteDoc, doc, getDocs, setDoc } from 'firebase/firestore';
import { firestore } from './firebaseClient.js';

function validate(uid, profile) {
  if (typeof uid !== 'string' || !uid || uid.length > 128 || uid.includes('/')) {
    throw new Error('UID inválido. Copie o UID da conta em Firebase Authentication.');
  }
  const nome = String(profile.nome || '').trim();
  if (!nome || nome.length > 100) throw new Error('Informe um nome de até 100 caracteres.');
  if (!['admin', 'usuario'].includes(profile.perfil) || typeof profile.ativo !== 'boolean') {
    throw new Error('Perfil ou status inválido.');
  }
  return { nome, perfil: profile.perfil, ativo: profile.ativo };
}

// As regras do Firestore, não apenas esta interface, devem autorizar essas operações.
export async function listCloudProfiles() {
  const query = await getDocs(collection(firestore, 'perfis'));
  return query.docs.map(item => ({ uid: item.id, ...item.data() }));
}

export async function saveCloudProfile(uid, profile) {
  await setDoc(doc(firestore, 'perfis', uid), validate(uid, profile));
}

export async function removeCloudProfile(uid) {
  if (typeof uid !== 'string' || !uid || uid.includes('/')) throw new Error('UID inválido.');
  await deleteDoc(doc(firestore, 'perfis', uid));
}
