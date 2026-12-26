import type { GradeLevel, SubjectId } from '@/src/shared/types';

export type ErrorCategory =
  | 'chronology'
  | 'terminology'
  | 'comprehension'
  | 'carelessness'
  | 'other';

export interface ErrorRecord {
  id: string;
  profileId: string;
  subjectId: SubjectId;
  grade?: GradeLevel;
  academicYear?: string;
  topicTitle: string;
  questionSummary: string;
  category: ErrorCategory;
  noteRo: string;
  noteRu: string;
  resolved: boolean;
  createdAt: string;
}

export interface RecurringErrorGroup {
  category: ErrorCategory;
  subjectId: SubjectId;
  topicTitle: string;
  count: number;
  unresolvedCount: number;
}
