import type { StudentGender } from '@/src/shared/studentGender';
import type {
  GradeLevel,
  PinHashRecord,
  StudentLanguage,
  SubjectId,
  UiLanguage,
} from '@/src/shared/types';

export type { StudentGender };
export const MAX_STUDENT_PROFILES = 2;

export interface CustomSubjectMeta {
  id: SubjectId;
  titleRu: string;
  titleRo: string;
}

export interface StudentProfile {
  id: string;
  ownerUid?: string;
  displayName: string;
  grade: GradeLevel;
  language: StudentLanguage;
  gender?: StudentGender;
  curriculum?: 'moldova_mec';
  activeSubjectIds?: SubjectId[];
  customSubjects?: CustomSubjectMeta[];
  pinHash: PinHashRecord | null;
  createdAt: string;
  lastActiveAt: string | null;
}

export interface CreateProfileInput {
  displayName: string;
  grade?: GradeLevel;
  language?: UiLanguage;
  gender?: StudentGender;
  activeSubjectIds?: SubjectId[];
  customSubjects?: CustomSubjectMeta[];
  pinHash?: PinHashRecord | null;
}
