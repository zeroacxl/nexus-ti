// Configuração pública do aplicativo web. Não inclui credenciais administrativas.
import { initializeApp, getApps } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyB_Yc_UUUzf6ol51hXeh35NxxB3YeDF0ZE',
  authDomain: 'nexus-ti-830a2.firebaseapp.com',
  projectId: 'nexus-ti-830a2',
  storageBucket: 'nexus-ti-830a2.firebasestorage.app',
  messagingSenderId: '422328483591',
  appId: '1:422328483591:web:ecc563c9d5f79eb4ba8fa2',
};

export const firebaseApp = getApps()[0] || initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(firebaseApp);
export const firestore = getFirestore(firebaseApp);
