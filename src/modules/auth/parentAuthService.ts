import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { auth, db, isFirebaseConfigured } from './firebase';
import { OperationType, handleFirestoreError } from './firebaseErrors';

export interface ParentAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function toParentAuthUser(user: User): ParentAuthUser {
  return {
    uid: user.uid,
    email: user.email ?? '',
    emailVerified: user.emailVerified,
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

export async function loadParentTestModeFromCloud(parent: ParentAuthUser): Promise<boolean | null> {
  if (!db) return null;
  const path = `parents/${parent.uid}/settings/app`;
  const ref = doc(db, 'parents', parent.uid, 'settings', 'app');
  try {
    const snapshot = await getDoc(ref);
    if (!snapshot.exists()) return null;
    const value = snapshot.data().testMode;
    return typeof value === 'boolean' ? value : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}
