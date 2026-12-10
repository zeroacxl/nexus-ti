// A configuração Firebase Web é injetada no build pelo ambiente de hospedagem.
// Ela é pública por natureza; nunca coloque credenciais de Admin SDK aqui.
import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const requiredConfig = [
  'apiKey',
  'authDomain',
  'projectId',
  'storageBucket',
  'messagingSenderId',
  'appId',
];

export const firebaseConfigured = requiredConfig.every(key => Boolean(firebaseConfig[key]?.trim()));
export const firebaseApp = firebaseConfigured
  ? (getApps().find(app => app.name === '[DEFAULT]') ?? initializeApp(firebaseConfig))
  : null;

// Initialize the app above before obtaining the Firestore instance.
export const firestore = firebaseApp ? getFirestore(firebaseApp) : null;

let firebaseAuth;
export function getFirebaseAuth() {
  if (!firebaseApp) return null;
  firebaseAuth ??= getAuth(firebaseApp);
  return firebaseAuth;
}

export { onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut };
