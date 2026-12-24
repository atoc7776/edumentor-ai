import {
  groupRecurringErrors,
  listErrorRecords,
  listUnresolvedErrors,
} from '@/src/modules/errorAnalysis';
import {
  getOverallProgress,
  getSubjectProgress,
  listStudySessions,
} from '@/src/modules/progress';
import { listQuizAttempts } from '@/src/modules/quizzes';
import { getTextbookCounts, listSubjects } from '@/src/modules/textbookBase';
import type { ParentDashboardSnapshot, ProblemTopicSummary } from './types';

export function buildParentDashboardSnapshot(
  profileId: string | null,
  parentUid?: string | null,
): ParentDashboardSnapshot {
  const scopeId = profileId ?? undefined;
  const subjects = listSubjects(parentUid).map((definition) => {
    const counts = getTextbookCounts(definition.id);
    return {
      definition,
      progress: getSubjectProgress(definition.id, scopeId),
      unitsCount: counts.unitsCount,
      lessonsCount: counts.lessonsCount,
    };
  });

  const quizAttempts = scopeId
    ? [...listQuizAttempts(scopeId)].sort(
        (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
      )
    : [];

  const sessionHistory = scopeId
    ? [...listStudySessions(scopeId)].sort(
        (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
      )
    : [];

  const unresolvedErrors = scopeId ? listUnresolvedErrors(scopeId) : [];
  const topicMap = new Map<string, ProblemTopicSummary>();
  unresolvedErrors.forEach((error) => {
    const key = `${error.subjectId}::${error.topicTitle}`;
    const existing = topicMap.get(key);
    if (existing) {
      existing.unresolvedErrorsCount += 1;
    } else {
      topicMap.set(key, {
        subjectId: error.subjectId,
        topicTitle: error.topicTitle,
        unresolvedErrorsCount: 1,
      });
    }
  });

  const problemTopics = Array.from(topicMap.values()).sort(
    (a, b) => b.unresolvedErrorsCount - a.unresolvedErrorsCount,
  );

  const recurringErrors = scopeId ? groupRecurringErrors(scopeId) : [];
  const recentErrors = scopeId ? listErrorRecords(scopeId).slice(0, 10) : [];

  return {
    profileId,
    overall: scopeId
      ? getOverallProgress(scopeId)
      : {
          sessionsCount: 0,
          totalMinutes: 0,
          quizAttemptsCount: 0,
          averageAccuracyPercent: null,
          unresolvedErrorsCount: 0,
        },
    subjects,
    quizAttempts,
    sessionHistory,
    problemTopics,
    recurringErrors,
    recentErrors,
    // Рекомендации формируются только на основе накопленных реальных занятий и ошибок.
    recommendations: [],
  };
}
