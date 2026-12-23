import type { GradeLevel, PinHashRecord, StudentLanguage } from '@/src/shared/types';

export const MAX_STUDENT_PROFILES = 2;

export interface StudentProfile {
  id: string;
  displayName: string;
  grade: GradeLevel;
  language: StudentLanguage;
  pinHash: PinHashRecord | null;
  createdAt: string;
  lastActiveAt: string | null;
}

export interface CreateProfileInput {
  displayName: string;
  pinHash?: PinHashRecord | null;
}
