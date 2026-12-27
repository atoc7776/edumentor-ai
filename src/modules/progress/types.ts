import type { GradeLevel, SubjectId } from '@/src/shared/types';

export type CheckVerdict = 'correct' | 'partial' | 'incorrect';

export interface SessionCheckRecord {
  question: string;
  childAnswer: string;
  verdict: CheckVerdict;
  feedback: string;
  timestamp: string;
}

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
  scoreCorrect?: number;
  scoreTotal?: number;
  statusLabel?: string;
  checks?: SessionCheckRecord[];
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
