export type SubjectId = string;

export const BASE_SUBJECT_IDS = ['istorie', 'limba_romana'] as const;

export const DEFAULT_ACTIVE_SUBJECT_IDS: SubjectId[] = ['istorie', 'limba_romana'];

export type SubjectStatus = 'active' | 'coming_soon';

export const GRADE_LEVELS = [5, 6, 7, 8, 9, 10, 11, 12] as const;

export type GradeLevel = (typeof GRADE_LEVELS)[number];

export type UiLanguage = 'ru' | 'ro';

export type StudentLanguage = UiLanguage;

export type ParentLanguage = UiLanguage;

export type AppRole = 'entry' | 'student' | 'parent';

export type StudentTabId =
  | 'home'
  | 'subjects'
  | 'tutor'
  | 'quizzes'
  | 'errors'
  | 'progress';

export type ParentSectionId =
  | 'overview'
  | 'textbook_base'
  | 'subjects'
  | 'quizzes'
  | 'history'
  | 'problem_topics'
  | 'recurring_errors'
  | 'recommendations'
  | 'settings';

export interface PinHashRecord {
  algorithm: 'SHA-256';
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

export function clampGradeLevel(value: unknown, fallback: GradeLevel = 6): GradeLevel {
  const num = Number(value);
  if (Number.isInteger(num) && num >= 5 && num <= 12) {
    return num as GradeLevel;
  }
  return fallback;
}
