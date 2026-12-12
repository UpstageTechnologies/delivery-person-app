import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  initializeAuth,
  Auth,
  getAuth,
  signInAnonymously,
} from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

// In React Native Metro bundler, getReactNativePersistence is provided by firebase/auth react-native entry
const { getReactNativePersistence } = require('firebase/auth') as {
  getReactNativePersistence?: (storage: any) => any;
};

// Connected to the same Firebase project (`scaner-billing`) as Kadai-webApp & Upstagekadai POS
export const firebaseConfig = {
  apiKey: 'AIzaSyCa0MF38J0Zyjjn26mhFEqifzHKOM2r3lI',
  authDomain: 'scaner-billing.firebaseapp.com',
  projectId: 'scaner-billing',
  storageBucket: 'scaner-billing.firebasestorage.app',
  messagingSenderId: '207862672282',
  appId: '1:207862672282:web:a1465f24b5c14e3a1ae823',
};

let app: FirebaseApp;
let auth: Auth;
let firestore: Firestore;

export function getFirebaseApp(): FirebaseApp {
  if (!getApps().length) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApp();
  }
  return app;
}

export function getFirebaseAuth(): Auth {
  const currentApp = getFirebaseApp();
  if (!auth) {
    try {
      if (typeof getReactNativePersistence === 'function') {
        auth = initializeAuth(currentApp, {
          persistence: getReactNativePersistence(AsyncStorage),
        });
      } else {
        auth = getAuth(currentApp);
      }
    } catch {
      auth = getAuth(currentApp);
    }
  }
  return auth;
}

export async function ensureFirebaseAuthSession(): Promise<void> {
  try {
    const authInstance = getFirebaseAuth();
    if (!authInstance.currentUser && typeof signInAnonymously === 'function') {
      await signInAnonymously(authInstance);
    }
  } catch {
    // Non-blocking if Anonymous Auth is disabled in Firebase Console
  }
}

export function getFirebaseFirestore(): Firestore {
  const currentApp = getFirebaseApp();
  if (!firestore) {
    firestore = getFirestore(currentApp);
  }
  return firestore;
}
