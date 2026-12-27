import type {
  GradeLevel,
  PinHashRecord,
  StudentLanguage,
  SubjectId,
  UiLanguage,
} from '@/src/shared/types';

export const MAX_STUDENT_PROFILES = 2;

export interface StudentProfile {
  id: string;
  ownerUid?: string;
  displayName: string;
  grade: GradeLevel;
  language: StudentLanguage;
  curriculum?: 'moldova_mec';
  activeSubjectIds?: SubjectId[];
  pinHash: PinHashRecord | null;
  createdAt: string;
  lastActiveAt: string | null;
}

export interface CreateProfileInput {
  displayName: string;
  grade?: GradeLevel;
  language?: UiLanguage;
  activeSubjectIds?: SubjectId[];
  pinHash?: PinHashRecord | null;
}
