import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { SubjectId } from '@/src/shared/types';
import { listErrorRecords } from '@/src/modules/errorAnalysis';
import { listQuizAttempts } from '@/src/modules/quizzes';
import type {
  OverallProgressSummary,
  StudySessionRecord,
  SubjectProgressSummary,
} from './types';

export function listStudySessions(profileId?: string): StudySessionRecord[] {
  const sessions = readStorage<StudySessionRecord[]>(STORAGE_KEYS.studySessions, []);
  if (!profileId) return sessions;
  return sessions.filter((item) => item.profileId === profileId);
}

export function saveStudySessions(sessions: StudySessionRecord[]): void {
  writeStorage(STORAGE_KEYS.studySessions, sessions);
}

function calculateAverageAccuracy(
  attempts: Array<{ correctCount: number; totalQuestions: number }>,
): number | null {
  const valid = attempts.filter((item) => item.totalQuestions > 0);
  if (valid.length === 0) return null;
  const totalCorrect = valid.reduce((sum, item) => sum + item.correctCount, 0);
  const totalQuestions = valid.reduce((sum, item) => sum + item.totalQuestions, 0);
  if (totalQuestions === 0) return null;
  return Math.round((totalCorrect / totalQuestions) * 100);
}

export function getOverallProgress(profileId?: string): OverallProgressSummary {
  const sessions = listStudySessions(profileId);
  const attempts = listQuizAttempts(profileId);
  const errors = listErrorRecords(profileId).filter((item) => !item.resolved);

  return {
    sessionsCount: sessions.length,
    totalMinutes: sessions.reduce((sum, item) => sum + item.durationMinutes, 0),
    quizAttemptsCount: attempts.length,
    averageAccuracyPercent: calculateAverageAccuracy(attempts),
    unresolvedErrorsCount: errors.length,
  };
}

export function getSubjectProgress(
  subjectId: SubjectId,
  profileId?: string,
): SubjectProgressSummary {
  const sessions = listStudySessions(profileId).filter((item) => item.subjectId === subjectId);
  const attempts = listQuizAttempts(profileId).filter((item) => item.subjectId === subjectId);
  const errors = listErrorRecords(profileId).filter(
    (item) => item.subjectId === subjectId && !item.resolved,
  );

  return {
    subjectId,
    sessionsCount: sessions.length,
    totalMinutes: sessions.reduce((sum, item) => sum + item.durationMinutes, 0),
    quizAttemptsCount: attempts.length,
    averageAccuracyPercent: calculateAverageAccuracy(attempts),
    unresolvedErrorsCount: errors.length,
  };
}
