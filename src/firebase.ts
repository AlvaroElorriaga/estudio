import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore } from 'firebase/firestore';

/**
 * Pega aquí el firebaseConfig de tu proyecto «estudio»
 * (Firebase › Configuración del proyecto › Tus apps › App web).
 * Mientras esté vacío, la app funciona en «modo prueba» y guarda los datos solo en este dispositivo.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyB3AuCfifjnIP02UAROqc9LRh4IxaUVS1s',
  authDomain: 'estudio-efc65.firebaseapp.com',
  projectId: 'estudio-efc65',
  storageBucket: 'estudio-efc65.firebasestorage.app',
  messagingSenderId: '38727097054',
  appId: '1:38727097054:web:d5b9835d33422651f2804f',
};

export const demoMode = !firebaseConfig.apiKey;

let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let db: Firestore | null = null;

if (!demoMode) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
}
