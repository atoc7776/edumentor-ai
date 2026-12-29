export type SubjectId = string;

export const BASE_SUBJECT_IDS = ['istorie', 'limba_romana'] as const;

export const DEFAULT_ACTIVE_SUBJECT_IDS: SubjectId[] = [
  'matematica',
  'limba_romana',
  'limba_rusa',
  'stiinte',
];

export type SubjectStatus = 'active' | 'coming_soon';

export const GRADE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export type GradeLevel = (typeof GRADE_LEVELS)[number];

export type UiLanguage = 'ru' | 'ro';

export type StudentLanguage = UiLanguage;

export type ParentLanguage = UiLanguage;

export type AppRole = 'entry' | 'student' | 'parent';

export type StudentTabId =
  | 'home'
  | 'tutor'
  | 'quizzes'
  | 'errors'
  | 'progress';

export type ParentSectionId =
  | 'overview'
  | 'textbook_base'
  | 'yearly_progress'
  | 'quizzes'
  | 'history'
  | 'problem_topics'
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
  if (Number.isInteger(num) && num >= 1 && num <= 12) {
    return num as GradeLevel;
  }
  return fallback;
}

export function resolveStudentLanguage(
  value: unknown,
  fallback: UiLanguage = 'ru',
): StudentLanguage {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'ru' || normalized.startsWith('ru-') || normalized.startsWith('ru_')) {
      return 'ru';
    }
    if (normalized === 'ro' || normalized.startsWith('ro-') || normalized.startsWith('ro_')) {
      return 'ro';
    }
  }
  return fallback === 'ro' ? 'ro' : 'ru';
}
