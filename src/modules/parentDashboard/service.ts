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
import { listSubjects } from '@/src/modules/textbookBase';
import { buildParentRecommendations } from './recommendations';
import type {
  ParentDashboardSnapshot,
  ParentDashboardSnapshotOptions,
  ProblemTopicSummary,
  TopicActivitySummary,
} from './types';

function normalizeTopicKey(topic: string): string {
  return topic
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getAttemptPercent(correct: number, total: number, explicit?: number): number {
  if (typeof explicit === 'number' && Number.isFinite(explicit)) {
    return Math.max(0, Math.min(100, Math.round(explicit)));
  }
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

export function buildParentDashboardSnapshot(
  profileId: string | null,
  parentUid?: string | null,
  options?: ParentDashboardSnapshotOptions,
): ParentDashboardSnapshot {
  const scopeId = profileId ?? undefined;
  const uiLang = options?.uiLang ?? 'ru';
  const studentName = options?.studentName ?? '';
  const studentGrade = options?.studentGrade ?? 6;

  const subjects = listSubjects(parentUid).map((definition) => ({
    definition,
    progress: getSubjectProgress(definition.id, scopeId),
    unitsCount: 0,
    lessonsCount: 0,
  }));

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

  const allErrors = scopeId ? listErrorRecords(scopeId) : [];
  const unresolvedErrors = scopeId ? listUnresolvedErrors(scopeId) : [];

  const problemMap = new Map<string, ProblemTopicSummary>();
  unresolvedErrors.forEach((error) => {
    const key = `${error.subjectId}::${normalizeTopicKey(error.topicTitle)}`;
    const existing = problemMap.get(key);
    if (existing) {
      existing.unresolvedErrorsCount += 1;
    } else {
      problemMap.set(key, {
        subjectId: error.subjectId,
        topicTitle: error.topicTitle,
        unresolvedErrorsCount: 1,
      });
    }
  });

  const problemTopics = Array.from(problemMap.values()).sort(
    (a, b) => b.unresolvedErrorsCount - a.unresolvedErrorsCount,
  );

  // Aggregate unique topics from ALL real completed quizzes, study sessions, and errors
  const activityMap = new Map<string, TopicActivitySummary & { latestQuizAt: string }>();

  const ensureTopic = (subjectId: string, topicTitle: string, timestamp: string) => {
    const cleanTitle = topicTitle.trim();
    if (!cleanTitle) return null;
    const key = `${subjectId}::${normalizeTopicKey(cleanTitle)}`;
    let entry = activityMap.get(key);
    if (!entry) {
      entry = {
        subjectId,
        topicTitle: cleanTitle,
        quizAttemptsCount: 0,
        sessionsCount: 0,
        latestAccuracyPercent: null,
        bestAccuracyPercent: null,
        unresolvedErrorsCount: 0,
        totalErrorsCount: 0,
        needsReview: false,
        lastActivityAt: timestamp,
        latestQuizAt: '',
      };
      activityMap.set(key, entry);
    } else if (new Date(timestamp).getTime() > new Date(entry.lastActivityAt).getTime()) {
      entry.lastActivityAt = timestamp;
    }
    return entry;
  };

  for (const attempt of quizAttempts) {
    const entry = ensureTopic(attempt.subjectId, attempt.topicTitle, attempt.completedAt);
    if (!entry) continue;
    const acc = getAttemptPercent(attempt.correctCount, attempt.totalQuestions, attempt.percentage);
    entry.quizAttemptsCount += 1;
    if (entry.bestAccuracyPercent === null || acc > entry.bestAccuracyPercent) {
      entry.bestAccuracyPercent = acc;
    }
    if (
      !entry.latestQuizAt ||
      new Date(attempt.completedAt).getTime() >= new Date(entry.latestQuizAt).getTime()
    ) {
      entry.latestQuizAt = attempt.completedAt;
      entry.latestAccuracyPercent = acc;
    }
  }

  for (const session of sessionHistory) {
    const entry = ensureTopic(session.subjectId, session.topicTitle, session.completedAt);
    if (!entry) continue;
    entry.sessionsCount += 1;
    // If session has score data and no quiz attempt recorded accuracy for this topic yet
    if (
      entry.latestAccuracyPercent === null &&
      typeof session.scoreCorrect === 'number' &&
      typeof session.scoreTotal === 'number' &&
      session.scoreTotal > 0
    ) {
      const pct = Math.round((session.scoreCorrect / session.scoreTotal) * 100);
      entry.latestAccuracyPercent = pct;
      entry.bestAccuracyPercent = pct;
    }
  }

  for (const error of allErrors) {
    const entry = ensureTopic(error.subjectId, error.topicTitle, error.createdAt);
    if (!entry) continue;
    entry.totalErrorsCount += 1;
    if (!error.resolved) {
      entry.unresolvedErrorsCount += 1;
    }
  }

  const topicSummaries: TopicActivitySummary[] = Array.from(activityMap.values())
    .map(({ latestQuizAt: _latestQuizAt, ...rest }) => ({
      ...rest,
      needsReview:
        rest.unresolvedErrorsCount > 0 ||
        (rest.latestAccuracyPercent !== null && rest.latestAccuracyPercent < 75),
    }))
    .sort((a, b) => {
      if (a.needsReview !== b.needsReview) return a.needsReview ? -1 : 1;
      if (b.unresolvedErrorsCount !== a.unresolvedErrorsCount) {
        return b.unresolvedErrorsCount - a.unresolvedErrorsCount;
      }
      if (a.needsReview && b.needsReview) {
        return (a.latestAccuracyPercent ?? 100) - (b.latestAccuracyPercent ?? 100);
      }
      return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
    });

  const recurringErrors = scopeId ? groupRecurringErrors(scopeId) : [];
  const recentErrors = allErrors.slice(0, 10);
  const overall = scopeId
    ? getOverallProgress(scopeId)
    : {
        sessionsCount: 0,
        totalMinutes: 0,
        quizAttemptsCount: 0,
        averageAccuracyPercent: null,
        unresolvedErrorsCount: 0,
      };

  const { recommendations, meta: recommendationsMeta } = buildParentRecommendations({
    studentName,
    studentGrade,
    uiLang,
    ownerUid: parentUid,
    quizAttempts,
    sessionHistory,
    errorRecords: allErrors,
    topicSummaries,
    recurringErrors,
    overall,
  });

  return {
    profileId,
    overall,
    subjects,
    quizAttempts,
    sessionHistory,
    problemTopics,
    topicSummaries,
    recurringErrors,
    recentErrors,
    recommendations,
    recommendationsMeta,
  };
}
