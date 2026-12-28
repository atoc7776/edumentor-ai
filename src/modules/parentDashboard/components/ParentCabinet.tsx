import { useState } from 'react';
import {
  AlertCircle,
  ClipboardList,
  Compass,
  History,
  Lightbulb,
  RefreshCw,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { isFirebaseConfigured, type ParentAuthUser } from '@/src/modules/auth';
import {
  getProfileActiveSubjectIds,
  type StudentProfile,
} from '@/src/modules/profiles';
import { listErrorRecords } from '@/src/modules/errorAnalysis';
import {
  listSubjects,
  resolveSubjectShortTitle,
  resolveSubjectTitle,
} from '@/src/modules/textbookBase';
import {
  DEMO_ERROR_RECORDS,
  DEMO_PROFILE_ID,
  DEMO_QUIZ_ATTEMPTS,
  DEMO_STUDY_SESSIONS,
} from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeShort,
  getErrorCategoryLabel,
  getParentNavItems,
  interpolate,
} from '@/src/shared/i18n';
import type { ParentSectionId, UiLanguage } from '@/src/shared/types';
import { buildParentRecommendations } from '../recommendations';
import { buildParentDashboardSnapshot } from '../service';
import type {
  ParentDashboardSnapshot,
  RecommendationTone,
  TopicActivitySummary,
} from '../types';
import { MultiYearProgressView } from './MultiYearProgressView';
import { ParentReviewNotes } from './ParentReviewNotes';
import { ParentSettings } from './ParentSettings';
import { SessionHistoryList } from './SessionHistoryList';

interface ParentCabinetProps {
  section: ParentSectionId;
  profiles: StudentProfile[];
  parentUser: ParentAuthUser | null;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  selectedProfileId: string | null;
  onSelectProfileId: (profileId: string | null) => void;
  onProfilesChanged: (profiles: StudentProfile[]) => void;
  onProfileDeleted?: (deletedProfileId: string, nextProfiles: StudentProfile[]) => void;
  onParentPinChanged: () => void;
  onParentUserChanged: (user: ParentAuthUser | null) => void;
  onSyncFromCloud: () => Promise<void>;
  onSignOutParent: () => Promise<void>;
  onOpenParentAuth: () => void;
  isDemoMode?: boolean;
  onSubjectsChanged?: () => void;
}

function buildDemoParentSnapshot(uiLang: UiLanguage): ParentDashboardSnapshot {
  const subjects = listSubjects(null)
    .filter((d) => d.id === 'istorie' || d.id === 'limba_romana')
    .map((definition) => {
      const isIstorie = definition.id === 'istorie';
      return {
        definition,
        progress: isIstorie
          ? {
              subjectId: definition.id,
              sessionsCount: DEMO_STUDY_SESSIONS.length,
              totalMinutes: DEMO_STUDY_SESSIONS.reduce((sum, s) => sum + s.durationMinutes, 0),
              quizAttemptsCount: DEMO_QUIZ_ATTEMPTS.length,
              averageAccuracyPercent: 67,
              unresolvedErrorsCount: DEMO_ERROR_RECORDS.filter((e) => !e.resolved).length,
            }
          : {
              subjectId: definition.id,
              sessionsCount: 0,
              totalMinutes: 0,
              quizAttemptsCount: 0,
              averageAccuracyPercent: null,
              unresolvedErrorsCount: 0,
            },
        unitsCount: 0,
        lessonsCount: 0,
      };
    });

  const overall = {
    sessionsCount: DEMO_STUDY_SESSIONS.length,
    totalMinutes: DEMO_STUDY_SESSIONS.reduce((sum, s) => sum + s.durationMinutes, 0),
    quizAttemptsCount: DEMO_QUIZ_ATTEMPTS.length,
    averageAccuracyPercent: 67,
    unresolvedErrorsCount: DEMO_ERROR_RECORDS.filter((e) => !e.resolved).length,
  };

  const problemTopics = [
    {
      subjectId: 'istorie',
      topicTitle: 'Marile descoperiri geografice',
      unresolvedErrorsCount: 1,
    },
  ];

  const topicSummaries: TopicActivitySummary[] = [
    {
      subjectId: 'istorie',
      topicTitle: 'Marile descoperiri geografice',
      quizAttemptsCount: DEMO_QUIZ_ATTEMPTS.length,
      sessionsCount: DEMO_STUDY_SESSIONS.length,
      latestAccuracyPercent: 67,
      bestAccuracyPercent: 67,
      unresolvedErrorsCount: 1,
      totalErrorsCount: DEMO_ERROR_RECORDS.length,
      needsReview: true,
      lastActivityAt: DEMO_QUIZ_ATTEMPTS[0]?.completedAt ?? new Date().toISOString(),
    },
  ];

  const recurringErrors = [
    {
      subjectId: 'istorie',
      topicTitle: 'Marile descoperiri geografice',
      category: 'chronology' as const,
      count: 1,
      unresolvedCount: 1,
    },
  ];

  const { recommendations, meta: recommendationsMeta } = buildParentRecommendations({
    studentName: uiLang === 'ru' ? 'Демо-ученик' : 'Elev demo',
    studentGrade: 6,
    uiLang,
    ownerUid: null,
    quizAttempts: DEMO_QUIZ_ATTEMPTS,
    sessionHistory: DEMO_STUDY_SESSIONS,
    errorRecords: DEMO_ERROR_RECORDS,
    topicSummaries,
    recurringErrors,
    overall,
  });

  return {
    profileId: DEMO_PROFILE_ID,
    overall,
    subjects,
    quizAttempts: DEMO_QUIZ_ATTEMPTS,
    sessionHistory: DEMO_STUDY_SESSIONS,
    problemTopics,
    topicSummaries,
    recurringErrors,
    recentErrors: DEMO_ERROR_RECORDS,
    recommendations,
    recommendationsMeta,
  };
}

export function ParentCabinet({
  section,
  profiles,
  parentUser,
  uiLang,
  onChangeUiLang,
  selectedProfileId,
  onSelectProfileId,
  onProfilesChanged,
  onProfileDeleted,
  onParentPinChanged,
  onParentUserChanged,
  onSyncFromCloud,
  onSignOutParent,
  onOpenParentAuth,
  isDemoMode = false,
  onSubjectsChanged,
}: ParentCabinetProps) {
  const navMeta = getParentNavItems(uiLang)[section];
  const t = UI_TEXT[uiLang].parent;
  const [errorsSubTab, setErrorsSubTab] = useState<'errors' | 'topics'>('errors');

  const effectiveProfile =
    (selectedProfileId ? profiles.find((item) => item.id === selectedProfileId) : null) ??
    profiles[0] ??
    null;
  const effectiveProfileId = effectiveProfile?.id ?? null;
  const effectiveGrade = effectiveProfile?.grade ?? 6;
  const ownerUid = isDemoMode ? null : parentUser?.uid ?? null;
  const [refreshingData, setRefreshingData] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null);
  const [recRefreshTick, setRecRefreshTick] = useState(0);
  const [recNotice, setRecNotice] = useState<string | null>(null);

  const canRefreshCloud = Boolean(
    !isDemoMode && parentUser && isFirebaseConfigured && parentUser.emailVerified,
  );

  const handleRefreshData = async () => {
    if (!canRefreshCloud || refreshingData) return;
    setRefreshingData(true);
    setRefreshNotice(null);
    try {
      await onSyncFromCloud();
      setRefreshNotice(uiLang === 'ru' ? 'Данные обновлены.' : 'Datele au fost actualizate.');
      window.setTimeout(() => setRefreshNotice(null), 3500);
    } catch {
      setRefreshNotice(
        uiLang === 'ru'
          ? 'Не удалось обновить данные. Проверьте соединение.'
          : 'Nu s-au putut actualiza datele. Verifică conexiunea.',
      );
    } finally {
      setRefreshingData(false);
    }
  };

  const handleRefreshRecommendations = async () => {
    if (refreshingData) return;
    setRecNotice(null);
    if (canRefreshCloud) {
      setRefreshingData(true);
      try {
        await onSyncFromCloud();
      } catch {
        // Continue with latest local snapshot
      } finally {
        setRefreshingData(false);
      }
    }
    setRecRefreshTick((prev) => prev + 1);
    setRecNotice(
      uiLang === 'ru'
        ? 'Советы пересчитаны по текущим тестам и ошибкам (без расхода квоты AI).'
        : 'Sfaturile au fost recalculate din testele și erorile curente (fără consum de cotă AI).',
    );
    window.setTimeout(() => setRecNotice(null), 4000);
  };

  void recRefreshTick;
  const snapshot = isDemoMode
    ? buildDemoParentSnapshot(uiLang)
    : buildParentDashboardSnapshot(effectiveProfileId, ownerUid, {
        uiLang,
        studentName: effectiveProfile?.displayName ?? '',
        studentGrade: effectiveGrade,
      });

  return (
    <section className="space-y-6" lang={uiLang}>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#6E7C8E]">{t.eyebrow}</p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
            {navMeta.label}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">{navMeta.subtitle}</p>
        </div>

        {section !== 'settings' && (profiles.length > 0 || canRefreshCloud) && (
          <div className="flex flex-wrap items-center gap-2">
            {profiles.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1">
                {profiles.map((profile) => {
                  const active = profile.id === effectiveProfileId;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      onClick={() => onSelectProfileId(profile.id)}
                      className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white text-[#141923] shadow-sm'
                          : 'text-[#526071] hover:text-[#141923]'
                      }`}
                    >
                      {profile.displayName} ({formatGradeShort(profile.grade, uiLang)})
                    </button>
                  );
                })}
              </div>
            )}

            {canRefreshCloud && (
              <button
                type="button"
                disabled={refreshingData}
                onClick={() => void handleRefreshData()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#E2E6EC] bg-white px-3.5 text-xs font-medium text-[#141923] transition-colors hover:border-[#CBD2DC] hover:bg-[#F0F2F5] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#1E4E68] ${refreshingData ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {refreshingData
                    ? uiLang === 'ru'
                      ? 'Обновление...'
                      : 'Se actualizează...'
                    : uiLang === 'ru'
                      ? 'Обновить данные'
                      : 'Actualizează datele'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {refreshNotice && section !== 'settings' && (
        <p role="status" className="rounded-xl bg-[#E9F0F4] px-4 py-2.5 text-xs font-medium text-[#173E53]">
          {refreshNotice}
        </p>
      )}

      {section === 'yearly_progress' && (
        <MultiYearProgressView
          studentName={effectiveProfile?.displayName ?? '—'}
          currentGrade={effectiveGrade}
          ownerUid={ownerUid}
          uiLang={uiLang}
          quizAttempts={snapshot.quizAttempts}
          studySessions={snapshot.sessionHistory}
          errorRecords={
            isDemoMode
              ? DEMO_ERROR_RECORDS
              : effectiveProfileId
                ? listErrorRecords(effectiveProfileId)
                : []
          }
        />
      )}

      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">{t.sessions}</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.sessionsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">{t.studyTime}</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.totalMinutes} {t.minUnit}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">{t.quizzesDone}</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.quizAttemptsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
              <p className="text-xs text-[#6E7C8E]">{t.avgAccuracy}</p>
              <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
                {snapshot.overall.averageAccuracyPercent === null
                  ? '—'
                  : `${snapshot.overall.averageAccuracyPercent}%`}
              </p>
            </div>
          </div>

          {profiles.length === 0 ? (
            <EmptyState
              icon={Compass}
              meta={t.noProfilesMeta}
              title={t.noProfilesTitle}
              description={t.noProfilesDesc}
            />
          ) : snapshot.overall.sessionsCount === 0 &&
            snapshot.overall.quizAttemptsCount === 0 &&
            snapshot.overall.unresolvedErrorsCount === 0 ? (
            <EmptyState
              icon={Compass}
              meta={`${t.studentPrefix} ${effectiveProfile?.displayName ?? '—'}`}
              title={t.noDataTitle}
              description={t.noDataDesc}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
                <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                  {t.recentTests}
                </h2>
                {snapshot.quizAttempts.length === 0 ? (
                  <p className="mt-3 text-sm text-[#526071]">{t.noTestsYet}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#E2E6EC]">
                    {snapshot.quizAttempts.slice(0, 5).map((attempt) => (
                      <li
                        key={attempt.id}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#141923]">{attempt.topicTitle}</p>
                          <p className="text-xs text-[#6E7C8E] tabular-nums">
                            {resolveSubjectShortTitle(attempt.subjectId, uiLang, ownerUid)} ·{' '}
                            {formatGradeShort(attempt.grade ?? effectiveGrade, uiLang)} ·{' '}
                            {attempt.completedAt.slice(0, 10)}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#141923] tabular-nums whitespace-nowrap shrink-0">
                          {attempt.correctCount}/{attempt.totalQuestions}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
                <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                  {t.weakTopics}
                </h2>
                {snapshot.problemTopics.length === 0 ? (
                  <p className="mt-3 text-sm text-[#526071]">{t.noErrorsYet}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#E2E6EC]">
                    {snapshot.problemTopics.slice(0, 5).map((topic) => (
                      <li
                        key={`${topic.subjectId}-${topic.topicTitle}`}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <span className="truncate font-medium text-[#141923]">
                          {topic.topicTitle}
                        </span>
                        <span className="text-xs font-medium text-[#8C4A1C] tabular-nums whitespace-nowrap shrink-0">
                          {topic.unresolvedErrorsCount} {t.errShort}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {section === 'quizzes' &&
        (snapshot.quizAttempts.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            meta={t.emptyQuizzesMeta}
            title={t.emptyQuizzesTitle}
            description={t.emptyQuizzesDesc}
          />
        ) : (
          <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
            {snapshot.quizAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="flex flex-wrap items-center justify-between gap-2 px-6 py-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#141923]">{attempt.topicTitle}</p>
                  <p className="text-xs text-[#6E7C8E] tabular-nums">
                    {resolveSubjectShortTitle(attempt.subjectId, uiLang, ownerUid)} ·{' '}
                    {formatGradeShort(attempt.grade ?? effectiveGrade, uiLang)} ·{' '}
                    {attempt.completedAt.slice(0, 10)}
                  </p>
                </div>
                <p className="font-mono text-sm text-[#141923] tabular-nums">
                  {attempt.correctCount} / {attempt.totalQuestions}
                </p>
              </div>
            ))}
          </div>
        ))}

      {section === 'history' &&
        (snapshot.sessionHistory.length === 0 ? (
          <EmptyState
            icon={History}
            meta={t.emptyHistoryMeta}
            title={t.emptyHistoryTitle}
            description={t.emptyHistoryDesc}
          />
        ) : (
          <SessionHistoryList
            sessions={snapshot.sessionHistory}
            uiLang={uiLang}
            ownerUid={ownerUid}
            fallbackGrade={effectiveGrade}
            minUnit={t.minUnit}
          />
        ))}

      {section === 'problem_topics' && (() => {
        const unresolvedErrors = snapshot.recentErrors.filter((e) => !e.resolved);
        const concreteErrors = unresolvedErrors.length > 0 ? unresolvedErrors : snapshot.recentErrors;
        const topicsCount = snapshot.topicSummaries.length;
        const topicsNeedingReviewCount = snapshot.topicSummaries.filter((item) => item.needsReview).length;
        const topicStatsCount = topicsCount + snapshot.recurringErrors.length;

        return (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1 w-full sm:w-fit">
                <button
                  type="button"
                  onClick={() => setErrorsSubTab('errors')}
                  className={`min-h-[38px] flex-1 rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums sm:flex-none ${
                    errorsSubTab === 'errors' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071] hover:text-[#141923]'
                  }`}
                >
                  {uiLang === 'ru'
                    ? `Ошибки (${concreteErrors.length})`
                    : `Erori (${concreteErrors.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setErrorsSubTab('topics')}
                  className={`min-h-[38px] flex-1 rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums sm:flex-none ${
                    errorsSubTab === 'topics' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071] hover:text-[#141923]'
                  }`}
                >
                  {uiLang === 'ru'
                    ? `Темы (${topicsCount})`
                    : `Teme (${topicsCount})`}
                </button>
              </div>
              <p className="text-xs leading-relaxed text-[#6E7C8E]">
                {uiLang === 'ru'
                  ? `Счётчик «Темы» показывает число уникальных тем из завершённых тестов, занятий и ошибок (сейчас: ${topicsCount}, требуют повторения: ${topicsNeedingReviewCount}).`
                  : `Contorul «Teme» arată numărul de teme unice din testele finalizate, sesiuni și erori (acum: ${topicsCount}, de recapitulat: ${topicsNeedingReviewCount}).`}
              </p>
            </div>

            {errorsSubTab === 'errors' ? (
              concreteErrors.length === 0 ? (
                <EmptyState
                  icon={AlertCircle}
                  meta={t.emptyTopicsMeta}
                  title={uiLang === 'ru' ? 'Конкретных ошибок пока нет' : 'Nu există încă greșeli concrete'}
                  description={t.emptyTopicsDesc}
                />
              ) : (
                <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
                  <div className="px-6 py-3.5 text-xs font-medium text-[#6E7C8E]">
                    {t.recentErrorsHeading}
                  </div>
                  {concreteErrors.map((err) => (
                    <div key={err.id} className="space-y-1.5 px-6 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E7C8E]">
                        <span>
                          {resolveSubjectTitle(err.subjectId, uiLang, ownerUid)} ·{' '}
                          {formatGradeShort(err.grade ?? effectiveGrade, uiLang)} · {err.topicTitle} ·{' '}
                          {getErrorCategoryLabel(err.category, uiLang)}
                        </span>
                        <span
                          className={`font-medium ${
                            err.resolved ? 'text-[#1E6B52]' : 'text-[#8C4A1C]'
                          }`}
                        >
                          {err.resolved
                            ? uiLang === 'ru' ? 'Разобрано' : 'Rezolvat'
                            : uiLang === 'ru' ? 'Не разобрано' : 'Nerezolvat'}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#141923]">{err.questionSummary}</p>
                      {(uiLang === 'ru' ? err.noteRu || err.noteRo : err.noteRo || err.noteRu) && (
                        <p className="text-xs leading-relaxed text-[#526071]">
                          {uiLang === 'ru' ? err.noteRu || err.noteRo : err.noteRo || err.noteRu}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )
            ) : topicStatsCount === 0 ? (
              <EmptyState
                icon={AlertCircle}
                meta={t.emptyRecurringMeta}
                title={uiLang === 'ru' ? 'Изученных тем пока нет' : 'Nu există încă teme parcurse'}
                description={
                  uiLang === 'ru'
                    ? 'После первого завершённого теста или учебного занятия здесь появится список тем с результатами и пометками, что повторить.'
                    : 'După primul test finalizat sau prima sesiune, aici va apărea lista temelor cu rezultate și ce merită recapitulat.'
                }
              />
            ) : (
              <div className="space-y-4">
                {snapshot.topicSummaries.length > 0 && (
                  <div className="overflow-hidden rounded-2xl border border-[#E2E6EC] bg-white">
                    <div className="border-b border-[#E2E6EC] px-6 py-3.5 text-xs font-medium text-[#6E7C8E]">
                      {uiLang === 'ru'
                        ? 'Уникальные темы по тестам, занятиям и ошибкам'
                        : 'Teme unice din teste, sesiuni și erori'}
                    </div>
                    <div className="divide-y divide-[#E2E6EC]">
                      {snapshot.topicSummaries.map((topic) => (
                        <div
                          key={`${topic.subjectId}-${topic.topicTitle}`}
                          className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-semibold text-[#141923]">{topic.topicTitle}</p>
                            <p className="text-xs text-[#6E7C8E] tabular-nums">
                              {resolveSubjectTitle(topic.subjectId, uiLang, ownerUid)}
                              {topic.quizAttemptsCount > 0 &&
                                (uiLang === 'ru'
                                  ? ` · Тестов: ${topic.quizAttemptsCount}`
                                  : ` · Teste: ${topic.quizAttemptsCount}`)}
                              {topic.sessionsCount > 0 &&
                                (uiLang === 'ru'
                                  ? ` · Сессий: ${topic.sessionsCount}`
                                  : ` · Sesiuni: ${topic.sessionsCount}`)}
                              {topic.lastActivityAt && ` · ${topic.lastActivityAt.slice(0, 10)}`}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums whitespace-nowrap shrink-0">
                            {topic.latestAccuracyPercent !== null && (
                              <span
                                className={`rounded-md px-2 py-0.5 font-semibold ${
                                  topic.latestAccuracyPercent >= 75
                                    ? 'bg-[#EDF7F3] text-[#124532]'
                                    : 'bg-[#FAF3EA] text-[#8C4A1C]'
                                }`}
                              >
                                {topic.latestAccuracyPercent}%
                              </span>
                            )}
                            {topic.unresolvedErrorsCount > 0 ? (
                              <span className="font-medium text-[#8C4A1C]">
                                {interpolate(t.unresolvedCount, { count: topic.unresolvedErrorsCount })}
                              </span>
                            ) : topic.needsReview ? (
                              <span className="font-medium text-[#8C4A1C]">
                                {uiLang === 'ru' ? 'Стоит повторить' : 'De recapitulat'}
                              </span>
                            ) : (
                              <span className="font-medium text-[#1E6B52]">
                                {uiLang === 'ru' ? 'Пройдено' : 'Parcurs'}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {snapshot.recurringErrors.length > 0 && (
                  <div className="overflow-hidden rounded-2xl border border-[#E2E6EC] bg-white">
                    <div className="border-b border-[#E2E6EC] px-6 py-3.5 text-xs font-medium text-[#6E7C8E]">
                      {uiLang === 'ru' ? 'Группировка по категориям' : 'Grupare pe categorii'}
                    </div>
                    <div className="divide-y divide-[#E2E6EC]">
                      {snapshot.recurringErrors.map((group) => (
                        <div
                          key={`${group.subjectId}-${group.topicTitle}-${group.category}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-6 py-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#141923]">{group.topicTitle}</p>
                            <p className="text-xs text-[#6E7C8E]">
                              {resolveSubjectShortTitle(group.subjectId, uiLang, ownerUid)} ·{' '}
                              {t.categoryLabel} {getErrorCategoryLabel(group.category, uiLang)}
                            </p>
                          </div>
                          <p className="text-xs font-medium text-[#526071] tabular-nums whitespace-nowrap shrink-0">
                            {t.totalLabel} {group.count} · {t.openLabel} {group.unresolvedCount}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <ParentReviewNotes
              parentUid={parentUser?.uid ?? null}
              studentId={effectiveProfile?.id ?? null}
              studentGrade={effectiveProfile?.grade ?? null}
              studentLanguage={effectiveProfile?.language ?? uiLang}
              activeSubjectIds={
                effectiveProfile ? getProfileActiveSubjectIds(effectiveProfile) : undefined
              }
              studentName={effectiveProfile?.displayName ?? '—'}
              snapshot={snapshot}
              uiLang={uiLang}
              isDemoMode={isDemoMode}
              syncCloud={canRefreshCloud}
            />
          </div>
        );
      })()}

      {section === 'recommendations' && (() => {
        const meta = snapshot.recommendationsMeta;
        const toneBorder: Record<RecommendationTone, string> = {
          attention: 'border-l-[#8F4F0E] bg-[#FFFDFB]',
          progress: 'border-l-[#1E4E68] bg-white',
          strength: 'border-l-[#1E6B4F] bg-[#FBFEFC]',
          pace: 'border-l-[#6E7C8E] bg-white',
        };

        return (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E6EC] bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1E4E68]">
                  <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {meta.tier === 'detailed'
                      ? uiLang === 'ru'
                        ? 'Подробный разбор'
                        : 'Analiză detaliată'
                      : meta.tier === 'initial'
                        ? uiLang === 'ru'
                          ? 'Первичная рекомендация'
                          : 'Recomandare inițială'
                        : uiLang === 'ru'
                          ? 'Ожидание данных'
                          : 'Se așteaptă date'}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[#141923]">{meta.statusText}</p>
                <p className="text-xs text-[#6E7C8E] tabular-nums">
                  {uiLang === 'ru'
                    ? `Расчёт по сохранённым результатам (тестов: ${meta.evaluatedQuizzesCount}, сессий: ${meta.evaluatedSessionsCount}, открытых ошибок: ${meta.unresolvedErrorsCount}) · без расхода квоты AI.`
                    : `Calcul din rezultatele salvate (teste: ${meta.evaluatedQuizzesCount}, sesiuni: ${meta.evaluatedSessionsCount}, greșeli deschise: ${meta.unresolvedErrorsCount}) · fără consum de cotă AI.`}
                </p>
              </div>

              <button
                type="button"
                disabled={refreshingData}
                onClick={() => void handleRefreshRecommendations()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#1E4E68]/30 bg-[#F4F8FA] px-4 text-xs font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshingData ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {uiLang === 'ru' ? 'Обновить советы' : 'Actualizează sfaturile'}
                </span>
              </button>
            </div>

            {recNotice && (
              <p role="status" className="rounded-xl bg-[#E9F0F4] px-4 py-2.5 text-xs font-medium text-[#173E53]">
                {recNotice}
              </p>
            )}

            {snapshot.recommendations.length === 0 ? (
              <EmptyState
                icon={Lightbulb}
                meta={t.emptyRecMeta}
                title={t.emptyRecTitle}
                description={t.emptyRecDesc}
              />
            ) : (
              <div className="space-y-3">
                {snapshot.recommendations.map((rec) => {
                  const toneClass = toneBorder[rec.tone ?? 'progress'];
                  return (
                    <article
                      key={rec.id}
                      className={`rounded-2xl border border-[#E2E6EC] border-l-4 p-5 space-y-1.5 ${toneClass}`}
                    >
                      <h2 className="font-editorial text-base font-semibold text-[#141923]">
                        {rec.title}
                      </h2>
                      <p className="text-sm leading-relaxed text-[#526071]">{rec.description}</p>
                      {rec.actionHint && (
                        <p className="pt-1 text-xs font-medium text-[#1E4E68]">{rec.actionHint}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {section === 'settings' && (
        <ParentSettings
          profiles={profiles}
          parentUser={parentUser}
          uiLang={uiLang}
          onChangeUiLang={onChangeUiLang}
          onProfilesChanged={onProfilesChanged}
          onProfileDeleted={onProfileDeleted}
          onSubjectsChanged={onSubjectsChanged}
          onParentPinChanged={onParentPinChanged}
          onParentUserChanged={onParentUserChanged}
          onSyncFromCloud={onSyncFromCloud}
          onSignOutParent={onSignOutParent}
          onOpenParentAuth={onOpenParentAuth}
          isDemoMode={isDemoMode}
        />
      )}
    </section>
  );
}
