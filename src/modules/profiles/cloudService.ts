import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '@/src/modules/auth';
import {
  DEFAULT_ACTIVE_SUBJECT_IDS,
  clampGradeLevel,
  type GradeLevel,
  type PinHashRecord,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';
import {
  BLUEPRINT_LIMITS,
  isValidFirestoreId,
  isValidHexString,
  isValidSubjectId,
  sanitizeDisplayName,
} from '@/src/shared/validation';
import {
  normalizeStudentGender,
  resolveStudentGender,
  type StudentGender,
} from '@/src/shared/studentGender';
import { MAX_STUDENT_PROFILES, type StudentProfile } from './types';

function normalizeCloudSubjectIds(raw: unknown): SubjectId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_ACTIVE_SUBJECT_IDS];
  const unique: SubjectId[] = [];
  for (const item of raw) {
    if (isValidSubjectId(item) && !unique.includes(item)) {
      unique.push(item);
      if (unique.length >= BLUEPRINT_LIMITS.activeSubjectsMax) break;
    }
  }
  return unique.length > 0 ? unique : [...DEFAULT_ACTIVE_SUBJECT_IDS];
}

function timestampToIso(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as Timestamp).toDate === 'function'
  ) {
    return (value as Timestamp).toDate().toISOString();
  }
  return null;
}

function validatePinRecordForCloud(pinHash: PinHashRecord | null): PinHashRecord | null {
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

export async function fetchCloudStudentProfiles(parentUid: string): Promise<StudentProfile[]> {
  if (!db || !isValidFirestoreId(parentUid)) return [];
  const path = `parents/${parentUid}/students`;
  try {
    const q = query(
      collection(db, 'parents', parentUid, 'students'),
      where('ownerUid', '==', parentUid),
      limit(MAX_STUDENT_PROFILES),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const hasPin =
        data.pinAlgorithm === 'SHA-256' &&
        typeof data.pinSaltHex === 'string' &&
        typeof data.pinHashHex === 'string';
      return {
        id: docSnap.id,
        ownerUid: parentUid,
        displayName: String(data.displayName ?? ''),
        grade: clampGradeLevel(data.grade, 6),
        language: data.language === 'ru' ? 'ru' : 'ro',
        gender: resolveStudentGender(data.gender, String(data.displayName ?? '')),
        activeSubjectIds: normalizeCloudSubjectIds(data.activeSubjectIds),
        pinHash: hasPin
          ? {
              algorithm: 'SHA-256',
              saltHex: data.pinSaltHex,
              hashHex: data.pinHashHex,
              updatedAt: timestampToIso(data.pinUpdatedAt) ?? new Date().toISOString(),
            }
          : null,
        createdAt: timestampToIso(data.createdAt) ?? new Date().toISOString(),
        lastActiveAt: timestampToIso(data.lastActiveAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudStudentProfile(
  parentUid: string,
  profile: StudentProfile,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(profile.id)) return;
  const safeName = sanitizeDisplayName(profile.displayName);
  if (safeName.length < BLUEPRINT_LIMITS.displayNameMin) return;

  const validPin = validatePinRecordForCloud(profile.pinHash);
  const path = `parents/${parentUid}/students/${profile.id}`;
  const ref = doc(db, 'parents', parentUid, 'students', profile.id);

  try {
    await setDoc(ref, {
      ownerUid: parentUid,
      displayName: safeName,
      grade: clampGradeLevel(profile.grade, 6),
      language: profile.language === 'ru' ? 'ru' : 'ro',
      gender: normalizeStudentGender(profile.gender),
      activeSubjectIds: normalizeCloudSubjectIds(profile.activeSubjectIds),
      ...(validPin
        ? {
            pinAlgorithm: 'SHA-256',
            pinSaltHex: validPin.saltHex,
            pinHashHex: validPin.hashHex,
            pinUpdatedAt: serverTimestamp(),
          }
        : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameCloudStudentProfile(
  parentUid: string,
  studentId: string,
  displayName: string,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const safeName = sanitizeDisplayName(displayName);
  if (safeName.length < BLUEPRINT_LIMITS.displayNameMin) return;

  const path = `parents/${parentUid}/students/${studentId}`;
  const ref = doc(db, 'parents', parentUid, 'students', studentId);

  try {
    await updateDoc(ref, {
      displayName: safeName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudStudentGrade(
  parentUid: string,
  studentId: string,
  grade: GradeLevel,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const path = `parents/${parentUid}/students/${studentId}`;
  const ref = doc(db, 'parents', parentUid, 'students', studentId);

  try {
    await updateDoc(ref, {
      grade: clampGradeLevel(grade, 6),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudStudentLanguage(
  parentUid: string,
  studentId: string,
  language: UiLanguage,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const path = `parents/${parentUid}/students/${studentId}`;
  const ref = doc(db, 'parents', parentUid, 'students', studentId);

  try {
    await updateDoc(ref, {
      language: language === 'ru' ? 'ru' : 'ro',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudStudentGender(
  parentUid: string,
  studentId: string,
  gender: StudentGender,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const path = `parents/${parentUid}/students/${studentId}`;
  const ref = doc(db, 'parents', parentUid, 'students', studentId);

  try {
    await updateDoc(ref, {
      gender: normalizeStudentGender(gender),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudStudentSubjects(
  parentUid: string,
  studentId: string,
  subjectIds: SubjectId[],
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const path = `parents/${parentUid}/students/${studentId}`;
  const ref = doc(db, 'parents', parentUid, 'students', studentId);

  try {
    await updateDoc(ref, {
      activeSubjectIds: normalizeCloudSubjectIds(subjectIds),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudStudentPinHash(
  parentUid: string,
  studentId: string,
  pinHash: PinHashRecord | null,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const path = `parents/${parentUid}/students/${studentId}`;
  const ref = doc(db, 'parents', parentUid, 'students', studentId);
  const validPin = validatePinRecordForCloud(pinHash);

  try {
    if (validPin) {
      await updateDoc(ref, {
        pinAlgorithm: 'SHA-256',
        pinSaltHex: validPin.saltHex,
        pinHashHex: validPin.hashHex,
        pinUpdatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        pinAlgorithm: deleteField(),
        pinSaltHex: deleteField(),
        pinHashHex: deleteField(),
        pinUpdatedAt: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function touchCloudStudentActivity(
  parentUid: string,
  studentId: string,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const path = `parents/${parentUid}/students/${studentId}`;
  const ref = doc(db, 'parents', parentUid, 'students', studentId);

  try {
    await updateDoc(ref, {
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const STUDENT_SUBCOLLECTIONS = ['progress', 'sessions', 'quizAttempts', 'errors'] as const;
const MAX_DELETE_BATCH_OPS = 450;

export interface DeleteStudentCloudResult {
  deletedSubDocs: number;
}

/**
 * Удаляет профиль ученика `parents/{parentUid}/students/{studentId}` и все связанные
 * подколлекции (`progress`, `sessions`, `quizAttempts`, `errors`) батчами в Firestore.
 * Все запросы строго фильтруются по `ownerUid == parentUid` для соответствия Security Rules.
 */
export async function deleteCloudStudentProfileAndData(
  parentUid: string,
  studentId: string,
): Promise<DeleteStudentCloudResult> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) {
    return { deletedSubDocs: 0 };
  }

  let deletedSubDocs = 0;

  for (const subName of STUDENT_SUBCOLLECTIONS) {
    const subPath = `parents/${parentUid}/students/${studentId}/${subName}`;
    try {
      while (true) {
        const snap = await getDocs(
          query(
            collection(db, 'parents', parentUid, 'students', studentId, subName),
            where('ownerUid', '==', parentUid),
            limit(MAX_DELETE_BATCH_OPS),
          ),
        );
        if (snap.empty) break;

        const batch = writeBatch(db);
        snap.docs.forEach((docSnap) => {
          batch.delete(docSnap.ref);
        });
        await batch.commit();
        deletedSubDocs += snap.docs.length;

        if (snap.docs.length < MAX_DELETE_BATCH_OPS) break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, subPath);
    }
  }

  const profilePath = `parents/${parentUid}/students/${studentId}`;
  try {
    await deleteDoc(doc(db, 'parents', parentUid, 'students', studentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, profilePath);
  }

  return { deletedSubDocs };
}

export async function deleteCloudStudentProfile(
  parentUid: string,
  studentId: string,
): Promise<void> {
  await deleteCloudStudentProfileAndData(parentUid, studentId);
}
