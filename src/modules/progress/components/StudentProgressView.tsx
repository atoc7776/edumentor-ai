import { BarChart3, History } from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { listErrorRecords } from '@/src/modules/errorAnalysis/service';
import { listQuizAttempts } from '@/src/modules/quizzes/service';
import { listSubjects, resolveSubjectTitle } from '@/src/modules/textbookBase';
import {
  DEMO_ERROR_RECORDS,
  DEMO_QUIZ_ATTEMPTS,
  DEMO_STUDY_SESSIONS,
} from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeLabel,
  interpolate,
} from '@/src/shared/i18n';
import {
  BASE_SUBJECT_IDS,
  type GradeLevel,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';
import { getOverallProgress, getSubjectProgress, listStudySessions } from '../service';

interface StudentProgressViewProps {
  profileId: string;
  parentUid?: string | null;
  grade: GradeLevel;
  uiLang: UiLanguage;
  activeSubjectIds?: SubjectId[];
  isDemoMode?: boolean;
}

export function StudentProgressView({
  profileId,
  parentUid = null,
  grade,
  uiLang,
  activeSubjectIds,
  isDemoMode = false,
}: StudentProgressViewProps) {
  const t = UI_TEXT[uiLang].progress;
  const gradeLabel = formatGradeLabel(grade, uiLang);
  const effectiveParentUid = isDemoMode ? null : parentUid;

  const overall = isDemoMode
    ? {
        sessionsCount: DEMO_STUDY_SESSIONS.length,
        totalMinutes: DEMO_STUDY_SESSIONS.reduce((sum, s) => sum + s.durationMinutes, 0),
        quizAttemptsCount: DEMO_QUIZ_ATTEMPTS.length,
        averageAccuracyPercent: 67,
        unresolvedErrorsCount: DEMO_ERROR_RECORDS.filter((e) => !e.resolved).length,
      }
    : getOverallProgress(profileId);

  const sessions = isDemoMode ? DEMO_STUDY_SESSIONS : listStudySessions(profileId);
  const attempts = isDemoMode ? DEMO_QUIZ_ATTEMPTS : listQuizAttempts(profileId);
  const errors = isDemoMode ? DEMO_ERROR_RECORDS : listErrorRecords(profileId);

  const visibleSubjectIds = new Set<SubjectId>(
    isDemoMode
      ? BASE_SUBJECT_IDS
      : activeSubjectIds && activeSubjectIds.length > 0
        ? activeSubjectIds
        : BASE_SUBJECT_IDS,
  );
  if (!isDemoMode) {
    sessions.forEach((s) => visibleSubjectIds.add(s.subjectId));
    attempts.forEach((a) => visibleSubjectIds.add(a.subjectId));
    errors.forEach((e) => visibleSubjectIds.add(e.subjectId));
  }

  const catalog = listSubjects(effectiveParentUid);
  const orderedIds: SubjectId[] = [
    ...catalog.map((s) => s.id).filter((id) => visibleSubjectIds.has(id)),
    ...Array.from(visibleSubjectIds).filter((id) => !catalog.some((s) => s.id === id)),
  ];

  const subjectCards = orderedIds.map((id) => {
    const title = resolveSubjectTitle(id, uiLang, effectiveParentUid);
    if (isDemoMode) {
      const demoSessions = DEMO_STUDY_SESSIONS.filter((s) => s.subjectId === id);
      const demoAttempts = DEMO_QUIZ_ATTEMPTS.filter((a) => a.subjectId === id);
      const totalQ = demoAttempts.reduce((sum, a) => sum + a.totalQuestions, 0);
      const correctQ = demoAttempts.reduce((sum, a) => sum + a.correctCount, 0);
      return {
        id,
        title,
        stats: {
          sessionsCount: demoSessions.length,
          totalMinutes: demoSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
          quizAttemptsCount: demoAttempts.length,
          averageAccuracyPercent: totalQ > 0 ? Math.round((correctQ / totalQ) * 100) : null,
          unresolvedErrorsCount: DEMO_ERROR_RECORDS.filter(
            (e) => e.subjectId === id && !e.resolved,
          ).length,
        },
      };
    }
    return {
      id,
      title,
      stats: getSubjectProgress(id, profileId),
    };
  });

  const minUnit = UI_TEXT[uiLang].parent.minUnit;

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#6E7C8E]">
          {interpolate(t.eyebrow, { grade: gradeLabel })}
        </p>
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
          {t.title}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">{t.subtitle}</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">{t.sessions}</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.sessionsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">{t.timeStudied}</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.totalMinutes} {minUnit}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">{t.quizzesDone}</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.quizAttemptsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">{t.avgAccuracy}</p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {overall.averageAccuracyPercent === null ? '—' : `${overall.averageAccuracyPercent}%`}
          </p>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${
          subjectCards.length > 2 ? 'lg:grid-cols-3' : ''
        }`}
      >
        {subjectCards.map(({ id, title, stats }) => (
          <div key={id} className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {title}
              </h2>
              <span className="text-xs text-[#6E7C8E] tabular-nums">
                {interpolate(t.sessionsCount, { count: stats.sessionsCount })} ·{' '}
                {interpolate(t.pointsToReview, { count: stats.unresolvedErrorsCount })}
              </span>
            </div>
            <p className="mt-2 text-sm text-[#526071]">
              {stats.averageAccuracyPercent === null
                ? interpolate(t.noQuizResults, { subject: title })
                : interpolate(t.accuracyValue, { percent: stats.averageAccuracyPercent })}
            </p>
          </div>
        ))}
      </div>

      {sessions.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          meta={t.emptyMeta}
          title={t.emptyTitle}
          description={t.emptyDesc}
        />
      ) : (
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
          <div className="flex items-center gap-2 text-[#141923]">
            <History className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold">
              {uiLang === 'ru' ? 'Недавние сессии' : 'Sesiuni recente'}
            </h2>
          </div>
          <ul className="mt-3 divide-y divide-[#E2E6EC]">
            {sessions.slice(0, 12).map((session) => {
              const subjectName = resolveSubjectTitle(session.subjectId, uiLang, effectiveParentUid);
              const dateLabel = session.completedAt.slice(0, 10);
              const hasChecks =
                typeof session.scoreTotal === 'number' && session.scoreTotal > 0;
              return (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#141923]">
                      {session.topicTitle}
                    </p>
                    <p className="mt-0.5 text-xs text-[#6E7C8E] tabular-nums">
                      {subjectName} · {dateLabel} · {session.durationMinutes} {minUnit}
                    </p>
                  </div>
                  {hasChecks && (
                    <span className="shrink-0 rounded-md bg-[#E9F0F4] px-2 py-0.5 text-xs font-medium text-[#1E4E68] tabular-nums">
                      {session.scoreCorrect ?? 0}/{session.scoreTotal}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
