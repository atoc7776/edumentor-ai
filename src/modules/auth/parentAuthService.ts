import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { deleteField, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import type { PinHashRecord } from '@/src/shared/types';
import { BLUEPRINT_LIMITS, isValidHexString } from '@/src/shared/validation';
import { auth, db, isFirebaseConfigured } from './firebase';
import { OperationType, handleFirestoreError } from './firebaseErrors';

export interface ParentAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export interface ParentAuthProvidersInfo {
  email: string;
  hasPassword: boolean;
  hasGoogle: boolean;
}

export interface ParentCloudSettings {
  exists: boolean;
  testMode: boolean | null;
  hasPinFields: boolean;
  pinHash: PinHashRecord | null;
}

function validateParentPinForCloud(pinHash: PinHashRecord | null): PinHashRecord | null {
  if (!pinHash) return null;
  if (
    pinHash.algorithm !== 'SHA-256' ||
    !isValidHexString(pinHash.saltHex, BLUEPRINT_LIMITS.pinSaltMin, BLUEPRINT_LIMITS.pinSaltMax) ||
    !isValidHexString(pinHash.hashHex, BLUEPRINT_LIMITS.pinHashExact, BLUEPRINT_LIMITS.pinHashExact)
  ) {
    return null;
  }
  return pinHash;
}

function timestampToIsoOrNow(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

function toParentAuthUser(user: User): ParentAuthUser {
  return {
    uid: user.uid,
    email: user.email ?? '',
    emailVerified: user.emailVerified,
  };
}

export function getParentAuthProviders(): ParentAuthProvidersInfo {
  const user = auth?.currentUser ?? null;
  const providerIds = new Set((user?.providerData ?? []).map((p) => p.providerId));
  return {
    email: user?.email ?? '',
    hasPassword: providerIds.has('password'),
    hasGoogle: providerIds.has('google.com'),
  };
}

export function subscribeParentAuth(
  callback: (user: ParentAuthUser | null, ready: boolean) => void,
): () => void {
  if (!isFirebaseConfigured || !auth) {
    callback(null, true);
    return () => {};
  }
  return onAuthStateChanged(auth, (firebaseUser) => {
    callback(firebaseUser ? toParentAuthUser(firebaseUser) : null, true);
  });
}

export async function signInParentWithEmail(
  email: string,
  password: string,
): Promise<ParentAuthUser> {
  if (!auth) throw new Error('FIREBASE_NOT_CONFIGURED');
  const trimmedEmail = email.trim().slice(0, BLUEPRINT_LIMITS.emailMax);
  const credential = await signInWithEmailAndPassword(auth, trimmedEmail, password);
  return toParentAuthUser(credential.user);
}

export async function reauthenticateParentWithEmail(password: string): Promise<ParentAuthUser> {
  if (!auth?.currentUser) throw new Error('NOT_SIGNED_IN');
  const email = auth.currentUser.email;
  if (!email) throw new Error('MISSING_EMAIL');
  const credential = EmailAuthProvider.credential(email, password);
  const result = await reauthenticateWithCredential(auth.currentUser, credential);
  return toParentAuthUser(result.user);
}

export async function reauthenticateParentWithGoogle(): Promise<ParentAuthUser> {
  if (!auth?.currentUser) throw new Error('NOT_SIGNED_IN');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({
    prompt: 'select_account',
    ...(auth.currentUser.email ? { login_hint: auth.currentUser.email } : {}),
  });
  const result = await reauthenticateWithPopup(auth.currentUser, provider);
  if (result.user.uid !== auth.currentUser.uid) {
    const mismatch = new Error('USER_MISMATCH') as Error & { code?: string };
    mismatch.code = 'auth/user-mismatch';
    throw mismatch;
  }
  return toParentAuthUser(result.user);
}

export async function registerParentWithEmail(
  email: string,
  password: string,
): Promise<ParentAuthUser> {
  if (!auth) throw new Error('FIREBASE_NOT_CONFIGURED');
  const trimmedEmail = email.trim().slice(0, BLUEPRINT_LIMITS.emailMax);
  const credential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
  await sendEmailVerification(credential.user);
  return toParentAuthUser(credential.user);
}

export async function resendParentVerificationEmail(): Promise<void> {
  if (!auth?.currentUser) throw new Error('NOT_SIGNED_IN');
  await sendEmailVerification(auth.currentUser);
}

export async function refreshParentAuthUser(): Promise<ParentAuthUser | null> {
  if (!auth?.currentUser) return null;
  await reload(auth.currentUser);
  return toParentAuthUser(auth.currentUser);
}

export async function sendParentPasswordReset(email: string): Promise<void> {
  if (!auth) throw new Error('FIREBASE_NOT_CONFIGURED');
  const trimmedEmail = email.trim().slice(0, BLUEPRINT_LIMITS.emailMax);
  await sendPasswordResetEmail(auth, trimmedEmail);
}

export async function signOutParent(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export async function ensureParentAccountDocument(parent: ParentAuthUser): Promise<void> {
  if (!db || !parent.emailVerified) return;
  const path = `parents/${parent.uid}`;
  const ref = doc(db, 'parents', parent.uid);
  const safeEmail = parent.email.trim().slice(0, BLUEPRINT_LIMITS.emailMax);
  if (safeEmail.length < BLUEPRINT_LIMITS.emailMin) return;

  try {
    const snapshot = await getDoc(ref);
    if (!snapshot.exists()) {
      await setDoc(ref, {
        ownerUid: parent.uid,
        email: safeEmail,
        language: 'ru',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existingEmail = snapshot.data().email;
    if (existingEmail !== safeEmail) {
      await updateDoc(ref, {
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveParentTestModeToCloud(
  parent: ParentAuthUser,
  testMode: boolean,
): Promise<void> {
  if (!db || !parent.emailVerified) return;
  const path = `parents/${parent.uid}/settings/app`;
  const ref = doc(db, 'parents', parent.uid, 'settings', 'app');
  try {
    await setDoc(
      ref,
      {
        ownerUid: parent.uid,
        testMode,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Сохраняет или удаляет хеш PIN-кода родителя (только соль и SHA-256) в parents/{parentUid}/settings/app.
 */
export async function saveParentPinToCloud(
  parent: ParentAuthUser,
  pinHash: PinHashRecord | null,
  fallbackTestMode = false,
): Promise<void> {
  if (!db || !parent.emailVerified) return;
  const path = `parents/${parent.uid}/settings/app`;
  const ref = doc(db, 'parents', parent.uid, 'settings', 'app');
  const validPin = validateParentPinForCloud(pinHash);

  try {
    const snapshot = await getDoc(ref);
    if (!snapshot.exists()) {
      await setDoc(ref, {
        ownerUid: parent.uid,
        testMode: fallbackTestMode,
        ...(validPin
          ? {
              pinAlgorithm: 'SHA-256',
              pinSaltHex: validPin.saltHex,
              pinHashHex: validPin.hashHex,
              pinUpdatedAt: serverTimestamp(),
            }
          : {}),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (validPin) {
      await updateDoc(ref, {
        pinAlgorithm: 'SHA-256',
        pinSaltHex: validPin.saltHex,
        pinHashHex: validPin.hashHex,
        pinUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snapshot.data();
      const hasAnyCloudPin =
        'pinAlgorithm' in data ||
        'pinSaltHex' in data ||
        'pinHashHex' in data ||
        'pinUpdatedAt' in data;
      if (!hasAnyCloudPin) return;
      await updateDoc(ref, {
        pinAlgorithm: deleteField(),
        pinSaltHex: deleteField(),
        pinHashHex: deleteField(),
        pinUpdatedAt: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadParentSettingsFromCloud(
  parent: ParentAuthUser,
): Promise<ParentCloudSettings> {
  if (!db) {
    return { exists: false, testMode: null, hasPinFields: false, pinHash: null };
  }
  const path = `parents/${parent.uid}/settings/app`;
  const ref = doc(db, 'parents', parent.uid, 'settings', 'app');
  try {
    const snapshot = await getDoc(ref);
    if (!snapshot.exists()) {
      return { exists: false, testMode: null, hasPinFields: false, pinHash: null };
    }
    const data = snapshot.data();
    const hasPin =
      data.pinAlgorithm === 'SHA-256' &&
      typeof data.pinSaltHex === 'string' &&
      typeof data.pinHashHex === 'string';
    return {
      exists: true,
      testMode: typeof data.testMode === 'boolean' ? data.testMode : null,
      hasPinFields: hasPin,
      pinHash: hasPin
        ? {
            algorithm: 'SHA-256',
            saltHex: data.pinSaltHex,
            hashHex: data.pinHashHex,
            updatedAt: timestampToIsoOrNow(data.pinUpdatedAt),
          }
        : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function loadParentTestModeFromCloud(parent: ParentAuthUser): Promise<boolean | null> {
  const settings = await loadParentSettingsFromCloud(parent);
  return settings.testMode;
}
