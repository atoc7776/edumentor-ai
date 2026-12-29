import {
  STORAGE_KEYS,
  purgeLocalStudentRecords,
  readStorage,
  removeStorage,
  writeStorage,
} from '@/src/shared/storage';
import { getDefaultSubjectIdsForGrade } from '@/src/shared/curriculum';
import {
  DEFAULT_ACTIVE_SUBJECT_IDS,
  clampGradeLevel,
  resolveStudentLanguage,
  type GradeLevel,
  type PinHashRecord,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';
import { hashPin, isWebCryptoAvailable, verifyPin } from '@/src/modules/auth';
import {
  BLUEPRINT_LIMITS,
  isValidSubjectId,
  sanitizeDisplayName,
} from '@/src/shared/validation';
import {
  normalizeStudentGender,
  resolveStudentGender,
  type StudentGender,
} from '@/src/shared/studentGender';
import {
  MAX_STUDENT_PROFILES,
  type CreateProfileInput,
  type CustomSubjectMeta,
  type StudentProfile,
} from './types';

export function normalizeCustomSubjects(raw: unknown): CustomSubjectMeta[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: CustomSubjectMeta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isValidSubjectId(obj.id) || seen.has(obj.id)) continue;
    const titleRu =
      typeof obj.titleRu === 'string' ? obj.titleRu.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax) : '';
    const titleRo =
      typeof obj.titleRo === 'string' ? obj.titleRo.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax) : '';
    if (!titleRu && !titleRo) continue;
    seen.add(obj.id);
    result.push({
      id: obj.id,
      titleRu: titleRu || titleRo,
      titleRo: titleRo || titleRu,
    });
    if (result.length >= BLUEPRINT_LIMITS.activeSubjectsMax) break;
  }
  return result;
}

export function normalizeActiveSubjectIds(raw: unknown, grade?: GradeLevel): SubjectId[] {
  const fallback = grade ? getDefaultSubjectIdsForGrade(grade) : [...DEFAULT_ACTIVE_SUBJECT_IDS];
  if (!Array.isArray(raw)) return fallback;
  const unique: SubjectId[] = [];
  for (const item of raw) {
    if (isValidSubjectId(item) && !unique.includes(item)) {
      unique.push(item);
      if (unique.length >= BLUEPRINT_LIMITS.activeSubjectsMax) break;
    }
  }
  return unique.length > 0 ? unique : fallback;
}

export function getProfileActiveSubjectIds(
  profile: Pick<StudentProfile, 'activeSubjectIds' | 'grade'> | null | undefined,
): SubjectId[] {
  return normalizeActiveSubjectIds(profile?.activeSubjectIds, profile?.grade);
}

function createProfileId(): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `student_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getSessionLanguageFallback(): UiLanguage {
  const stored = readStorage<unknown>(STORAGE_KEYS.uiLang, 'ru');
  return resolveStudentLanguage(stored, 'ru');
}

export function listStudentProfiles(): StudentProfile[] {
  const stored = readStorage<StudentProfile[]>(STORAGE_KEYS.profiles, []);
  if (!Array.isArray(stored)) return [];
  const fallbackLang = getSessionLanguageFallback();
  return stored.map((profile) => {
    const safeGrade = clampGradeLevel(profile.grade, 6);
    return {
      ...profile,
      grade: safeGrade,
      language: resolveStudentLanguage(profile.language, fallbackLang),
      gender: resolveStudentGender(profile.gender, profile.displayName),
      activeSubjectIds: normalizeActiveSubjectIds(profile.activeSubjectIds, safeGrade),
      customSubjects: normalizeCustomSubjects(profile.customSubjects),
    };
  });
}

export function listProfilesForOwner(ownerUid: string): StudentProfile[] {
  if (!ownerUid || ownerUid === 'local' || ownerUid === 'demo') return [];
  return listStudentProfiles()
    .filter((profile) => profile.ownerUid === ownerUid)
    .slice(0, MAX_STUDENT_PROFILES);
}

export function saveStudentProfiles(profiles: StudentProfile[]): StudentProfile[] {
  writeStorage(STORAGE_KEYS.profiles, profiles);
  return profiles;
}

export function saveProfilesForOwner(ownerUid: string, ownedProfiles: StudentProfile[]): StudentProfile[] {
  const others = listStudentProfiles().filter((profile) => profile.ownerUid !== ownerUid);
  const stamped = ownedProfiles
    .slice(0, MAX_STUDENT_PROFILES)
    .map((profile) => ({ ...profile, ownerUid }));
  saveStudentProfiles([...others, ...stamped]);
  return stamped;
}

export function createStudentProfile(
  input: CreateProfileInput,
  ownerUid: string,
): StudentProfile | null {
  if (!ownerUid || ownerUid === 'local' || ownerUid === 'demo') return null;
  const currentOwned = listProfilesForOwner(ownerUid);
  if (currentOwned.length >= MAX_STUDENT_PROFILES) return null;

  const trimmed = sanitizeDisplayName(input.displayName);
  if (!trimmed) return null;

  const safeGrade = clampGradeLevel(input.grade, 6);
  const profile: StudentProfile = {
    id: createProfileId(),
    ownerUid,
    displayName: trimmed,
    grade: safeGrade,
    language: resolveStudentLanguage(input.language, getSessionLanguageFallback()),
    gender: normalizeStudentGender(input.gender),
    activeSubjectIds: normalizeActiveSubjectIds(input.activeSubjectIds, safeGrade),
    customSubjects: normalizeCustomSubjects(input.customSubjects),
    pinHash: input.pinHash ?? null,
    createdAt: new Date().toISOString(),
    lastActiveAt: null,
  };

  saveStudentProfiles([...listStudentProfiles(), profile]);
  return profile;
}

export function updateStudentProfileName(profileId: string, displayName: string): StudentProfile[] {
  const trimmed = sanitizeDisplayName(displayName);
  if (!trimmed) return listStudentProfiles();
  const next = listStudentProfiles().map((profile) =>
    profile.id === profileId ? { ...profile, displayName: trimmed } : profile,
  );
  return saveStudentProfiles(next);
}

export function updateStudentProfileGrade(profileId: string, grade: GradeLevel): StudentProfile[] {
  const safeGrade = clampGradeLevel(grade, 6);
  const next = listStudentProfiles().map((profile) =>
    profile.id === profileId ? { ...profile, grade: safeGrade } : profile,
  );
  return saveStudentProfiles(next);
}

export function updateStudentProfileLanguage(
  profileId: string,
  language: UiLanguage,
): StudentProfile[] {
  const safeLang: UiLanguage = resolveStudentLanguage(language, getSessionLanguageFallback());
  const next = listStudentProfiles().map((profile) =>
    profile.id === profileId ? { ...profile, language: safeLang } : profile,
  );
  return saveStudentProfiles(next);
}

export function updateStudentProfileGender(
  profileId: string,
  gender: StudentGender,
): StudentProfile[] {
  const safeGender = normalizeStudentGender(gender);
  const next = listStudentProfiles().map((profile) =>
    profile.id === profileId ? { ...profile, gender: safeGender } : profile,
  );
  return saveStudentProfiles(next);
}

export function updateStudentProfileSubjects(
  profileId: string,
  subjectIds: SubjectId[],
  customSubjects?: CustomSubjectMeta[],
): StudentProfile[] {
  const next = listStudentProfiles().map((profile) => {
    if (profile.id !== profileId) return profile;
    const normalized = normalizeActiveSubjectIds(subjectIds, profile.grade);
    return {
      ...profile,
      activeSubjectIds: normalized,
      ...(customSubjects !== undefined
        ? { customSubjects: normalizeCustomSubjects(customSubjects) }
        : {}),
    };
  });
  return saveStudentProfiles(next);
}

export function setStudentProfilePinRecord(
  profileId: string,
  pinHash: PinHashRecord | null,
): StudentProfile[] {
  const next = listStudentProfiles().map((profile) =>
    profile.id === profileId ? { ...profile, pinHash } : profile,
  );
  return saveStudentProfiles(next);
}

export async function setStudentProfilePin(profileId: string, pin: string): Promise<StudentProfile[]> {
  const record = await hashPin(pin);
  return setStudentProfilePinRecord(profileId, record);
}

export async function verifyStudentPin(profileId: string, pin: string): Promise<boolean> {
  const profile = listStudentProfiles().find((item) => item.id === profileId);
  if (!profile) return false;
  if (!profile.pinHash) return true;
  if (!isWebCryptoAvailable()) return false;
  return verifyPin(pin, profile.pinHash);
}

export function deleteStudentProfile(profileId: string): StudentProfile[] {
  const all = listStudentProfiles();
  const target = all.find((profile) => profile.id === profileId);
  const next = all.filter((profile) => profile.id !== profileId);
  saveStudentProfiles(next);
  purgeLocalStudentRecords(profileId);
  if (getActiveProfileId() === profileId) {
    const sameOwner = target
      ? next.filter((profile) => profile.ownerUid === target.ownerUid)
      : next;
    setActiveProfileId(sameOwner[0]?.id ?? null);
  }
  return next;
}

export function getActiveProfileId(): string | null {
  return readStorage<string | null>(STORAGE_KEYS.activeProfileId, null);
}

export function setActiveProfileId(profileId: string | null): void {
  if (!profileId) {
    removeStorage(STORAGE_KEYS.activeProfileId);
    return;
  }
  writeStorage(STORAGE_KEYS.activeProfileId, profileId);
}

export function touchStudentProfileActivity(profileId: string): StudentProfile[] {
  const now = new Date().toISOString();
  const next = listStudentProfiles().map((profile) =>
    profile.id === profileId ? { ...profile, lastActiveAt: now } : profile,
  );
  return saveStudentProfiles(next);
}
