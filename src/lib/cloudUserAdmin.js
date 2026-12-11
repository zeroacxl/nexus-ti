import { deleteApp, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, deleteUser, getAuth, signOut } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { firebaseApp, firestore, getFirebaseAuth } from './firebaseClient.js';
import { isCloudAdmin, loadCloudProfile } from './cloudAccess.js';
import { prepareAdminUser } from './usernameAuth.js';

let secondaryAppSequence = 0;

function errorWithCode(code, message, cause) {
  const error = new Error(message, { cause });
  error.code = code;
  return error;
}

export async function createAdminUser(name, username, password) {
  const profile = prepareAdminUser(name, username);
  if (!password || password.length < 6) {
    throw errorWithCode('auth/weak-password', 'A senha precisa ter ao menos seis caracteres.');
  }
  if (!firebaseApp || !firestore) {
    throw errorWithCode('firebase/not-configured', 'A configuração Firebase Web está ausente.');
  }

  const primaryAuth = getFirebaseAuth();
  const requester = primaryAuth?.currentUser;
  if (!requester) {
    throw errorWithCode('auth/unauthenticated', 'Entre como administrador para criar usuários.');
  }
  const requesterProfile = await loadCloudProfile(requester);
  if (!isCloudAdmin(requesterProfile)) {
    throw errorWithCode('permission-denied', 'Somente um administrador ativo pode criar usuários.');
  }

  const appName = `nexus-user-create-${Date.now()}-${secondaryAppSequence++}`;
  let secondaryApp;
  let secondaryAuth;
  let createdUser;

  try {
    secondaryApp = initializeApp(firebaseApp.options, appName);
    secondaryAuth = getAuth(secondaryApp);
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      profile.emailInterno,
      password,
    );
    createdUser = credential.user;

    await setDoc(doc(firestore, 'perfis', createdUser.uid), profile);

    return { uid: createdUser.uid, nome: profile.nome, usuario: profile.usuario };
  } catch (cause) {
    if (createdUser) {
      try {
        await deleteUser(createdUser);
      } catch (cleanupError) {
        throw errorWithCode(
          'admin/profile-create-failed',
          'A conta foi criada, mas não foi possível gravar o perfil admin nem remover a conta. Contate o responsável pelo Firebase.',
          cleanupError,
        );
      }
    }
    throw cause;
  } finally {
    if (secondaryAuth) await signOut(secondaryAuth).catch(() => {});
    if (secondaryApp) await deleteApp(secondaryApp).catch(() => {});
  }
}
