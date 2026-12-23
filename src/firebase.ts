import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const FIRESTORE_DATABASE_ID =
  ((firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '').trim() ||
  'ai-studio-livefeed1x-a0be2da8-850d-410f-899d-8c2b6f44fb53';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    typeof window !== 'undefined'
      ? {
          experimentalAutoDetectLongPolling: true,
          ignoreUndefinedProperties: true,
        }
      : {
          ignoreUndefinedProperties: true,
        },
    FIRESTORE_DATABASE_ID
  );
} catch {
  dbInstance = getFirestore(app, FIRESTORE_DATABASE_ID);
}

let authInstance: Auth;
try {
  authInstance = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
  });
} catch {
  authInstance = getAuth(app);
}

export const db = dbInstance;
export const auth = authInstance;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isTransientFirestoreOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  const code = String((error as { code?: unknown }).code ?? '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'cancelled' ||
    msg.includes('offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes("backend didn't respond") ||
    msg.includes('within 10 seconds') ||
    msg.includes('failed to get document') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('fetch')
  );
}

function hasValidFirebaseConfig(): boolean {
  const cfg = firebaseConfig as Record<string, unknown>;
  const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
  const apiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey.trim() : '';
  const appId = typeof cfg.appId === 'string' ? cfg.appId.trim() : '';
  return Boolean(
    projectId &&
      projectId !== 'remixed-project-id' &&
      apiKey &&
      appId &&
      FIRESTORE_DATABASE_ID
  );
}

async function probeFirestoreRestReachability(): Promise<'ok' | 'network_unreachable' | 'bad_config'> {
  try {
    const projectId = encodeURIComponent(firebaseConfig.projectId);
    const dbId = encodeURIComponent(FIRESTORE_DATABASE_ID);
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/test/connection`;
    const res = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) return 'ok';
    const text = await res.text().catch(() => '');
    if (res.status === 404 && !/database .* does not exist/i.test(text)) {
      return 'ok';
    }
    if (res.status === 400 || res.status === 403 || res.status === 404) {
      return 'bad_config';
    }
    return 'network_unreachable';
  } catch {
    return 'network_unreachable';
  }
}

export async function testConnection(): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  if (!hasValidFirebaseConfig()) {
    console.error('Please check your Firebase configuration.');
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const probe = await probeFirestoreRestReachability();
  if (probe === 'bad_config') {
    console.error('Please check your Firebase configuration.');
    return false;
  }
  return probe === 'ok';
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const lower = email.toLowerCase();
  return lower === 'djinphassa7@gmail.com' || lower === 'djinvektor@gmail.com';
}
