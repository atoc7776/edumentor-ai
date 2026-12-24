import { STORAGE_KEYS, readStorage, removeStorage, writeStorage } from '@/src/shared/storage';
import {
  clampGradeLevel,
  type GradeLevel,
  type PinHashRecord,
  type UiLanguage,
} from '@/src/shared/types';
import { hashPin, isWebCryptoAvailable, verifyPin } from '@/src/modules/auth';
import { sanitizeDisplayName } from '@/src/shared/validation';
import {
  MAX_STUDENT_PROFILES,
  type CreateProfileInput,
  type StudentProfile,
} from './types';

function createProfileId(): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `student_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function listStudentProfiles(): StudentProfile[] {
  const stored = readStorage<StudentProfile[]>(STORAGE_KEYS.profiles, []);
  if (!Array.isArray(stored)) return [];
  return stored.slice(0, MAX_STUDENT_PROFILES).map((profile) => ({
    ...profile,
    grade: clampGradeLevel(profile.grade, 6),
    language: profile.language === 'ru' ? 'ru' : 'ro',
  }));
}

export function saveStudentProfiles(profiles: StudentProfile[]): StudentProfile[] {
  const capped = profiles.slice(0, MAX_STUDENT_PROFILES);
  writeStorage(STORAGE_KEYS.profiles, capped);
  return capped;
}

export function createStudentProfile(input: CreateProfileInput): StudentProfile | null {
  const current = listStudentProfiles();
  if (current.length >= MAX_STUDENT_PROFILES) return null;

  const trimmed = sanitizeDisplayName(input.displayName);
  if (!trimmed) return null;

  const profile: StudentProfile = {
    id: createProfileId(),
    displayName: trimmed,
    grade: clampGradeLevel(input.grade, 6),
    language: input.language === 'ru' ? 'ru' : 'ro',
    pinHash: input.pinHash ?? null,
    createdAt: new Date().toISOString(),
    lastActiveAt: null,
  };

  saveStudentProfiles([...current, profile]);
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
  const safeLang: UiLanguage = language === 'ru' ? 'ru' : 'ro';
  const next = listStudentProfiles().map((profile) =>
    profile.id === profileId ? { ...profile, language: safeLang } : profile,
  );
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
  const next = listStudentProfiles().filter((profile) => profile.id !== profileId);
  saveStudentProfiles(next);
  if (getActiveProfileId() === profileId) {
    setActiveProfileId(next[0]?.id ?? null);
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
