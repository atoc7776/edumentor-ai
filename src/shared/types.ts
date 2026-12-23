export type SubjectId = 'istorie' | 'limba_romana';

export type SubjectStatus = 'active' | 'coming_soon';

export type GradeLevel = 6;

export type StudentLanguage = 'ro';

export type ParentLanguage = 'ru';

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
