import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { firestore } from './firebaseClient.js';
import {
  profileErrorState,
  profileStateFromDocument,
  unauthenticatedProfileState,
} from './cloudProfileState.js';

function projectId() {
  return firestore?.app?.options?.projectId || '';
}

function configurationError(user) {
  return profileErrorState(
    user,
    Object.assign(new Error('Firestore não está configurado neste build.'), {
      code: 'firestore/not-configured',
    }),
    projectId(),
  );
}

export async function readCloudProfileState(user) {
  if (!user?.uid) return unauthenticatedProfileState(projectId());
  if (!firestore) return configurationError(user);

  try {
    const snapshot = await getDoc(doc(firestore, 'perfis', user.uid));
    return profileStateFromDocument(
      user,
      snapshot.exists(),
      snapshot.exists() ? snapshot.data() : null,
      projectId(),
    );
  } catch (error) {
    return profileErrorState(user, error, projectId());
  }
}

/** Only active, recognized profiles are returned to privileged write services. */
export async function loadCloudProfile(user) {
  const state = await readCloudProfileState(user);
  if (state.status === 'active-admin' || state.status === 'active-user') return state.profile;
  if (['permission-denied', 'network-error', 'firestore-error'].includes(state.status)) {
    throw Object.assign(new Error(state.message), { code: state.code });
  }
  return null;
}

/** Subscribes to this user's exact profile document; no collection scans are used. */
export function subscribeCloudProfile(user, onState) {
  if (!user?.uid) {
    onState(unauthenticatedProfileState(projectId()));
    return () => {};
  }
  if (!firestore) {
    onState(configurationError(user));
    return () => {};
  }

  try {
    return onSnapshot(
      doc(firestore, 'perfis', user.uid),
      snapshot => {
        onState(
          profileStateFromDocument(
            user,
            snapshot.exists(),
            snapshot.exists() ? snapshot.data() : null,
            projectId(),
          ),
        );
      },
      error => onState(profileErrorState(user, error, projectId())),
    );
  } catch (error) {
    onState(profileErrorState(user, error, projectId()));
    return () => {};
  }
}

export function isCloudAdmin(profile) {
  return profile?.perfil === 'admin' && profile?.ativo === true;
}
