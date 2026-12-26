import type { GradeLevel, SubjectId } from '@/src/shared/types';

export interface StudySessionRecord {
  id: string;
  profileId: string;
  subjectId: SubjectId;
  grade?: GradeLevel;
  academicYear?: string;
  language?: 'ru' | 'ro';
  topicTitle: string;
  durationMinutes: number;
  kind: 'lesson' | 'task' | 'quiz' | 'review';
  completedAt: string;
}

export interface SubjectProgressSummary {
  subjectId: SubjectId;
  sessionsCount: number;
  totalMinutes: number;
  quizAttemptsCount: number;
  averageAccuracyPercent: number | null;
  unresolvedErrorsCount: number;
}

export interface OverallProgressSummary {
  sessionsCount: number;
  totalMinutes: number;
  quizAttemptsCount: number;
  averageAccuracyPercent: number | null;
  unresolvedErrorsCount: number;
}
