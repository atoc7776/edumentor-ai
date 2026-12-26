import type { ErrorRecord } from '@/src/modules/errorAnalysis';
import type { StudySessionRecord } from '@/src/modules/progress';
import type { QuizAttempt } from '@/src/modules/quizzes';
import {
  compareAcademicYearsDesc,
  getCurrentAcademicYear,
  sanitizeAcademicYear,
} from '@/src/shared/academicYear';
import { clampGradeLevel, type GradeLevel, type SubjectId } from '@/src/shared/types';

export interface SubjectMetricBucket {
  subjectId: SubjectId;
  quizzesCount: number;
  sessionsCount: number;
  totalMinutes: number;
  totalCorrect: number;
  totalQuestions: number;
  averagePercent: number | null;
}

export interface PeriodMetricBucket {
  key: string;
  academicYear?: string;
  grade?: GradeLevel;
  grades: GradeLevel[];
  academicYears: string[];
  quizzesCount: number;
  sessionsCount: number;
  totalMinutes: number;
  totalCorrect: number;
  totalQuestions: number;
  averagePercent: number | null;
  unresolvedErrorsCount: number;
  resolvedErrorsCount: number;
  bySubject: SubjectMetricBucket[];
}

export interface TopicOutcomeRecord {
  subjectId: SubjectId;
  topicTitle: string;
  yearsSeen: string[];
  gradesSeen: GradeLevel[];
  totalErrors: number;
  unresolvedErrors: number;
  latestQuizPercent: number | null;
  latestQuizDate: string | null;
  repeatingAcrossPeriods: boolean;
  status: 'mastered' | 'repeating' | 'needs_work';
}

export interface NormalizedAttemptRow {
  id: string;
  subjectId: SubjectId;
  academicYear: string;
  grade: GradeLevel;
  topicTitle: string;
  correctCount: number;
  totalQuestions: number;
  percentage: number;
  weakTopics: string[];
  completedAt: string;
}

export interface MultiYearStatsReport {
  currentAcademicYear: string;
  availableYears: string[];
  availableGrades: GradeLevel[];
  byYear: PeriodMetricBucket[];
  byGrade: PeriodMetricBucket[];
  overall: {
    quizzesCount: number;
    sessionsCount: number;
    totalMinutes: number;
    averagePercent: number | null;
    totalCorrect: number;
    totalQuestions: number;
  };
  masteredTopics: TopicOutcomeRecord[];
  strugglingTopics: TopicOutcomeRecord[];
  normalizedAttempts: NormalizedAttemptRow[];
}

function normalizeTopicKey(subjectId: SubjectId, topicTitle: string): string {
  return `${subjectId}::${topicTitle.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

function computeAvgPercent(correct: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((Math.min(correct, total) / total) * 100);
}

function buildSubjectBuckets(
  attempts: NormalizedAttemptRow[],
  sessions: Array<{ subjectId: SubjectId; durationMinutes: number }>,
): SubjectMetricBucket[] {
  const map = new Map<
    SubjectId,
    { quizzesCount: number; sessionsCount: number; totalMinutes: number; totalCorrect: number; totalQuestions: number }
  >();

  for (const att of attempts) {
    const entry = map.get(att.subjectId) ?? {
      quizzesCount: 0,
      sessionsCount: 0,
      totalMinutes: 0,
      totalCorrect: 0,
      totalQuestions: 0,
    };
    entry.quizzesCount += 1;
    entry.totalCorrect += Math.max(0, Math.min(att.correctCount, att.totalQuestions));
    entry.totalQuestions += Math.max(0, att.totalQuestions);
    map.set(att.subjectId, entry);
  }

  for (const sess of sessions) {
    const entry = map.get(sess.subjectId) ?? {
      quizzesCount: 0,
      sessionsCount: 0,
      totalMinutes: 0,
      totalCorrect: 0,
      totalQuestions: 0,
    };
    entry.sessionsCount += 1;
    entry.totalMinutes += Math.max(0, Math.round(sess.durationMinutes));
    map.set(sess.subjectId, entry);
  }

  return Array.from(map.entries())
    .map(([subjectId, entry]) => ({
      subjectId,
      quizzesCount: entry.quizzesCount,
      sessionsCount: entry.sessionsCount,
      totalMinutes: entry.totalMinutes,
      totalCorrect: entry.totalCorrect,
      totalQuestions: entry.totalQuestions,
      averagePercent: computeAvgPercent(entry.totalCorrect, entry.totalQuestions),
    }))
    .sort((a, b) => b.quizzesCount + b.sessionsCount - (a.quizzesCount + a.sessionsCount));
}

export function buildMultiYearStatsReport(input: {
  quizAttempts: QuizAttempt[];
  studySessions: StudySessionRecord[];
  errorRecords: ErrorRecord[];
  fallbackGrade: GradeLevel;
}): MultiYearStatsReport {
  const currentAcademicYear = getCurrentAcademicYear();
  const fallbackGrade = clampGradeLevel(input.fallbackGrade, 6);

  const normalizedAttempts: NormalizedAttemptRow[] = input.quizAttempts
    .map((attempt) => {
      const totalQuestions = Math.max(1, attempt.totalQuestions);
      const correctCount = Math.max(0, Math.min(attempt.correctCount, totalQuestions));
      const percentage =
        typeof attempt.percentage === 'number' && Number.isFinite(attempt.percentage)
          ? Math.max(0, Math.min(100, Math.round(attempt.percentage)))
          : Math.round((correctCount / totalQuestions) * 100);
      return {
        id: attempt.id,
        subjectId: attempt.subjectId,
        academicYear: sanitizeAcademicYear(attempt.academicYear, attempt.completedAt),
        grade: clampGradeLevel(attempt.grade ?? fallbackGrade, fallbackGrade),
        topicTitle: attempt.topicTitle || '—',
        correctCount,
        totalQuestions,
        percentage,
        weakTopics: Array.isArray(attempt.weakTopics) ? attempt.weakTopics : [],
        completedAt: attempt.completedAt,
      };
    })
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());

  const normalizedSessions = input.studySessions.map((sess) => ({
    ...sess,
    academicYear: sanitizeAcademicYear(sess.academicYear, sess.completedAt),
    grade: clampGradeLevel(sess.grade ?? fallbackGrade, fallbackGrade),
  }));

  const normalizedErrors = input.errorRecords.map((err) => ({
    ...err,
    academicYear: sanitizeAcademicYear(err.academicYear, err.createdAt),
    grade: clampGradeLevel(err.grade ?? fallbackGrade, fallbackGrade),
  }));

  const yearsSet = new Set<string>();
  const gradesSet = new Set<GradeLevel>();

  for (const a of normalizedAttempts) {
    yearsSet.add(a.academicYear);
    gradesSet.add(a.grade);
  }
  for (const s of normalizedSessions) {
    yearsSet.add(s.academicYear);
    gradesSet.add(s.grade);
  }
  for (const e of normalizedErrors) {
    yearsSet.add(e.academicYear);
    gradesSet.add(e.grade);
  }

  const availableYears = Array.from(yearsSet).sort(compareAcademicYearsDesc);
  const availableGrades = Array.from(gradesSet).sort((a, b) => a - b);

  const byYear: PeriodMetricBucket[] = availableYears.map((yearKey) => {
    const yearAttempts = normalizedAttempts.filter((a) => a.academicYear === yearKey);
    const yearSessions = normalizedSessions.filter((s) => s.academicYear === yearKey);
    const yearErrors = normalizedErrors.filter((e) => e.academicYear === yearKey);
    const grades = Array.from(
      new Set<GradeLevel>([
        ...yearAttempts.map((a) => a.grade),
        ...yearSessions.map((s) => s.grade),
        ...yearErrors.map((e) => e.grade),
      ]),
    ).sort((a, b) => a - b);
    const totalCorrect = yearAttempts.reduce((sum, a) => sum + a.correctCount, 0);
    const totalQuestions = yearAttempts.reduce((sum, a) => sum + a.totalQuestions, 0);

    return {
      key: yearKey,
      academicYear: yearKey,
      grades,
      academicYears: [yearKey],
      quizzesCount: yearAttempts.length,
      sessionsCount: yearSessions.length,
      totalMinutes: yearSessions.reduce((sum, s) => sum + Math.max(0, Math.round(s.durationMinutes)), 0),
      totalCorrect,
      totalQuestions,
      averagePercent: computeAvgPercent(totalCorrect, totalQuestions),
      unresolvedErrorsCount: yearErrors.filter((e) => !e.resolved).length,
      resolvedErrorsCount: yearErrors.filter((e) => e.resolved).length,
      bySubject: buildSubjectBuckets(yearAttempts, yearSessions),
    };
  });

  const byGrade: PeriodMetricBucket[] = availableGrades.map((gradeValue) => {
    const gradeAttempts = normalizedAttempts.filter((a) => a.grade === gradeValue);
    const gradeSessions = normalizedSessions.filter((s) => s.grade === gradeValue);
    const gradeErrors = normalizedErrors.filter((e) => e.grade === gradeValue);
    const academicYears = Array.from(
      new Set<string>([
        ...gradeAttempts.map((a) => a.academicYear),
        ...gradeSessions.map((s) => s.academicYear),
        ...gradeErrors.map((e) => e.academicYear),
      ]),
    ).sort(compareAcademicYearsDesc);
    const totalCorrect = gradeAttempts.reduce((sum, a) => sum + a.correctCount, 0);
    const totalQuestions = gradeAttempts.reduce((sum, a) => sum + a.totalQuestions, 0);

    return {
      key: String(gradeValue),
      grade: gradeValue,
      grades: [gradeValue],
      academicYears,
      quizzesCount: gradeAttempts.length,
      sessionsCount: gradeSessions.length,
      totalMinutes: gradeSessions.reduce((sum, s) => sum + Math.max(0, Math.round(s.durationMinutes)), 0),
      totalCorrect,
      totalQuestions,
      averagePercent: computeAvgPercent(totalCorrect, totalQuestions),
      unresolvedErrorsCount: gradeErrors.filter((e) => !e.resolved).length,
      resolvedErrorsCount: gradeErrors.filter((e) => e.resolved).length,
      bySubject: buildSubjectBuckets(gradeAttempts, gradeSessions),
    };
  });

  // Разбор «успехи / неуспехи» по темам (учитываем ошибки, weakTopics и последние оценки тестов)
  const topicMap = new Map<
    string,
    {
      subjectId: SubjectId;
      topicTitle: string;
      years: Set<string>;
      grades: Set<GradeLevel>;
      totalErrors: number;
      unresolvedErrors: number;
      latestQuizPercent: number | null;
      latestQuizDate: string | null;
    }
  >();

  for (const err of normalizedErrors) {
    const topicTitle = err.topicTitle.trim();
    if (!topicTitle) continue;
    const key = normalizeTopicKey(err.subjectId, topicTitle);
    const entry = topicMap.get(key) ?? {
      subjectId: err.subjectId,
      topicTitle,
      years: new Set<string>(),
      grades: new Set<GradeLevel>(),
      totalErrors: 0,
      unresolvedErrors: 0,
      latestQuizPercent: null,
      latestQuizDate: null,
    };
    entry.years.add(err.academicYear);
    entry.grades.add(err.grade);
    entry.totalErrors += 1;
    if (!err.resolved) entry.unresolvedErrors += 1;
    topicMap.set(key, entry);
  }

  for (const att of normalizedAttempts) {
    for (const weak of att.weakTopics) {
      const cleaned = weak.trim();
      if (!cleaned) continue;
      const key = normalizeTopicKey(att.subjectId, cleaned);
      const entry = topicMap.get(key) ?? {
        subjectId: att.subjectId,
        topicTitle: cleaned,
        years: new Set<string>(),
        grades: new Set<GradeLevel>(),
        totalErrors: 0,
        unresolvedErrors: 0,
        latestQuizPercent: null,
        latestQuizDate: null,
      };
      entry.years.add(att.academicYear);
      entry.grades.add(att.grade);
      if (entry.totalErrors === 0) entry.totalErrors = 1;
      topicMap.set(key, entry);
    }

    const attKey = normalizeTopicKey(att.subjectId, att.topicTitle);
    const attEntry = topicMap.get(attKey);
    if (attEntry) {
      if (
        !attEntry.latestQuizDate ||
        new Date(att.completedAt).getTime() > new Date(attEntry.latestQuizDate).getTime()
      ) {
        attEntry.latestQuizDate = att.completedAt;
        attEntry.latestQuizPercent = att.percentage;
      }
    } else if (att.percentage >= 80 && att.topicTitle.trim()) {
      topicMap.set(attKey, {
        subjectId: att.subjectId,
        topicTitle: att.topicTitle.trim(),
        years: new Set<string>([att.academicYear]),
        grades: new Set<GradeLevel>([att.grade]),
        totalErrors: 0,
        unresolvedErrors: 0,
        latestQuizPercent: att.percentage,
        latestQuizDate: att.completedAt,
      });
    }
  }

  const masteredTopics: TopicOutcomeRecord[] = [];
  const strugglingTopics: TopicOutcomeRecord[] = [];

  for (const entry of topicMap.values()) {
    const yearsSeen = Array.from(entry.years).sort(compareAcademicYearsDesc);
    const gradesSeen = Array.from(entry.grades).sort((a, b) => a - b);
    const repeatingAcrossPeriods =
      (entry.totalErrors > 0 && (yearsSeen.length >= 2 || gradesSeen.length >= 2));

    let status: TopicOutcomeRecord['status'];
    if (entry.unresolvedErrors > 0 || (entry.latestQuizPercent !== null && entry.latestQuizPercent < 60)) {
      status = repeatingAcrossPeriods ? 'repeating' : 'needs_work';
    } else if (repeatingAcrossPeriods && (entry.latestQuizPercent === null || entry.latestQuizPercent < 80)) {
      status = 'repeating';
    } else {
      status = 'mastered';
    }

    const record: TopicOutcomeRecord = {
      subjectId: entry.subjectId,
      topicTitle: entry.topicTitle,
      yearsSeen,
      gradesSeen,
      totalErrors: entry.totalErrors,
      unresolvedErrors: entry.unresolvedErrors,
      latestQuizPercent: entry.latestQuizPercent,
      latestQuizDate: entry.latestQuizDate,
      repeatingAcrossPeriods,
      status,
    };

    if (status === 'mastered') {
      masteredTopics.push(record);
    } else {
      strugglingTopics.push(record);
    }
  }

  strugglingTopics.sort((a, b) => {
    if (a.status === 'repeating' && b.status !== 'repeating') return -1;
    if (b.status === 'repeating' && a.status !== 'repeating') return 1;
    return b.unresolvedErrors - a.unresolvedErrors || b.totalErrors - a.totalErrors;
  });

  masteredTopics.sort((a, b) => (b.latestQuizPercent ?? 100) - (a.latestQuizPercent ?? 100));

  const totalCorrect = normalizedAttempts.reduce((sum, a) => sum + a.correctCount, 0);
  const totalQuestions = normalizedAttempts.reduce((sum, a) => sum + a.totalQuestions, 0);

  return {
    currentAcademicYear,
    availableYears,
    availableGrades,
    byYear,
    byGrade,
    overall: {
      quizzesCount: normalizedAttempts.length,
      sessionsCount: normalizedSessions.length,
      totalMinutes: normalizedSessions.reduce((sum, s) => sum + Math.max(0, Math.round(s.durationMinutes)), 0),
      averagePercent: computeAvgPercent(totalCorrect, totalQuestions),
      totalCorrect,
      totalQuestions,
    },
    masteredTopics,
    strugglingTopics,
    normalizedAttempts,
  };
}
