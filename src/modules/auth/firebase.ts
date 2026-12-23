import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  measurementId?: string;
  databaseId?: string;
}

function sanitizeEnvValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .replace(/,+$/, '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

function isUsableConfigValue(value: string): boolean {
  if (!value) return false;
  const upper = value.toUpperCase();
  if (upper.startsWith('MY_') || upper.startsWith('YOUR_')) return false;
  if (value.startsWith('<') && value.endsWith('>')) return false;
  return true;
}

const rawConfig = {
  apiKey: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_API_KEY),
  authDomain: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_PROJECT_ID),
  storageBucket: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_APP_ID),
  measurementId: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID),
  databaseId: sanitizeEnvValue(import.meta.env.VITE_FIREBASE_DATABASE_ID),
};

const REQUIRED_ENV_KEYS: Array<{ key: keyof typeof rawConfig; envName: string }> = [
  { key: 'apiKey', envName: 'VITE_FIREBASE_API_KEY' },
  { key: 'authDomain', envName: 'VITE_FIREBASE_AUTH_DOMAIN' },
  { key: 'projectId', envName: 'VITE_FIREBASE_PROJECT_ID' },
  { key: 'appId', envName: 'VITE_FIREBASE_APP_ID' },
];

export const missingFirebaseEnvKeys: string[] = REQUIRED_ENV_KEYS.filter(
  (item) => !isUsableConfigValue(rawConfig[item.key]),
).map((item) => item.envName);

const normalizedDatabaseId =
  rawConfig.databaseId && rawConfig.databaseId !== '(default)'
    ? rawConfig.databaseId
    : undefined;

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firestoreDb: Firestore | null = null;
let initFailed = false;

if (missingFirebaseEnvKeys.length === 0) {
  const clientConfig: FirebaseEnvConfig = {
    apiKey: rawConfig.apiKey,
    authDomain: rawConfig.authDomain,
    projectId: rawConfig.projectId,
    appId: rawConfig.appId,
    ...(rawConfig.storageBucket ? { storageBucket: rawConfig.storageBucket } : {}),
    ...(rawConfig.messagingSenderId ? { messagingSenderId: rawConfig.messagingSenderId } : {}),
    ...(rawConfig.measurementId ? { measurementId: rawConfig.measurementId } : {}),
  };

  try {
    firebaseApp = getApps().length > 0 ? getApp() : initializeApp(clientConfig);
    firebaseAuth = getAuth(firebaseApp);
    try {
      firestoreDb = initializeFirestore(
        firebaseApp,
        { experimentalAutoDetectLongPolling: true },
        normalizedDatabaseId,
      );
    } catch {
      firestoreDb = normalizedDatabaseId
        ? getFirestore(firebaseApp, normalizedDatabaseId)
        : getFirestore(firebaseApp);
    }
  } catch (error) {
    initFailed = true;
    firebaseApp = null;
    firebaseAuth = null;
    firestoreDb = null;
    console.warn('Firebase initialization failed; falling back to local mode.', error);
  }
}

export const isFirebaseConfigured =
  missingFirebaseEnvKeys.length === 0 && !initFailed && firestoreDb !== null;

export const firebaseProjectId: string | null = isFirebaseConfigured ? rawConfig.projectId : null;

export const app = firebaseApp;
export const auth = firebaseAuth;
export const db = firestoreDb;

let connectionTested = false;

export async function testFirestoreConnection(): Promise<void> {
  if (!firestoreDb || connectionTested) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code: unknown }).code)
        : '';
    const message = error instanceof Error ? error.message : String(error);
    const lowerMessage = message.toLowerCase();

    // Expected when Firestore is reachable and security rules deny /test/connection by default.
    if (
      code === 'permission-denied' ||
      lowerMessage.includes('missing or insufficient permissions')
    ) {
      return;
    }

    if (code === 'unavailable' || lowerMessage.includes('the client is offline')) {
      console.warn(
        'Firestore could not be reached right now. Verify that Cloud Firestore is created in your Firebase project and that VITE_FIREBASE_PROJECT_ID / VITE_FIREBASE_DATABASE_ID match.',
        {
          projectId: rawConfig.projectId,
          databaseId: normalizedDatabaseId ?? '(default)',
          code,
          message,
        },
      );
    }
  }
}
