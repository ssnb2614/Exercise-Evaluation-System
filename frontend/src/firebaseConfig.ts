import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getFirestore, type Firestore } from 'firebase/firestore';

export interface FirebaseConfigObject {
  apiKey: string;
  authDomain?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

const STORAGE_KEY = 'ees_firebase_config_v1';

// Built-in config from environment variables or pasted directly by user
const ENV_CONFIG: FirebaseConfigObject | null =
  import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID
    ? {
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      }
    : null;

export function parseFirebaseConfigInput(raw: string): FirebaseConfigObject | null {
  const text = raw.trim();
  if (!text) return null;

  // Try direct JSON parse first
  try {
    const parsed = JSON.parse(text);
    if (parsed?.apiKey && parsed?.projectId) return parsed;
  } catch {
    // Parse JS object literal copied from Firebase Console (e.g., const firebaseConfig = { apiKey: "...", ... };)
  }

  const extract = (key: string): string => {
    const regex = new RegExp(`${key}\\s*:\\s*["'\`]([^"'\`]+)["'\`]`);
    const match = text.match(regex);
    return match ? match[1].trim() : '';
  };

  const apiKey = extract('apiKey');
  const projectId = extract('projectId');
  const appId = extract('appId');
  if (!apiKey || !projectId) return null;

  return {
    apiKey,
    authDomain: extract('authDomain') || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: extract('storageBucket'),
    messagingSenderId: extract('messagingSenderId'),
    appId: appId || 'web',
  };
}

export function getSavedFirebaseConfig(): FirebaseConfigObject | null {
  if (ENV_CONFIG) return ENV_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FirebaseConfigObject;
    if (parsed?.apiKey && parsed?.projectId) return parsed;
  } catch {
    // ignore
  }
  return null;
}

export function saveFirebaseConfig(config: FirebaseConfigObject): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function clearFirebaseConfig(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}

let cachedApp: FirebaseApp | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseDb(): Firestore | null {
  const cfg = getSavedFirebaseConfig();
  if (!cfg) return null;
  if (cachedDb) return cachedDb;
  const existing = getApps();
  cachedApp = existing.length > 0 ? existing[0] : initializeApp(cfg);
  cachedDb = getFirestore(cachedApp);
  return cachedDb;
}
