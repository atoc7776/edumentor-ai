import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ClipboardList,
  Compass,
  History,
  Lightbulb,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { isFirebaseConfigured, type ParentAuthUser } from '@/src/modules/auth';
import {
  detectLegacyLocalDrafts,
  discardLegacyLocalDrafts,
  getProfileActiveSubjectIds,
  importLegacyDraftsToParent,
  listProfilesForOwner,
  type LegacyLocalDraftSummary,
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
import { buildParentDashboardSnapshot } from '../service';
import type { ParentDashboardSnapshot } from '../types';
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
  testMode: boolean;
  onToggleTestMode: (enabled: boolean) => void;
  onProfilesChanged: (profiles: StudentProfile[]) => void;
  onProfileDeleted?: (deletedProfileId: string, nextProfiles: StudentProfile[]) => void;
  onParentPinChanged: () => void;
  onParentUserChanged: (user: ParentAuthUser | null) => void;
  onSyncFromCloud: () => Promise<void>;
  onSignOutParent: () => Promise<void>;
  onOpenParentAuth: () => void;
  onClearLocalCache: () => Promise<void>;
  onResetAllData: () => void;
  isDemoMode?: boolean;
  onDraftsImported?: () => void;
  onSubjectsChanged?: () => void;
  onTextbooksChanged?: () => void;
}

function buildDemoParentSnapshot(): ParentDashboardSnapshot {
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

  return {
    profileId: DEMO_PROFILE_ID,
    overall: {
      sessionsCount: DEMO_STUDY_SESSIONS.length,
      totalMinutes: DEMO_STUDY_SESSIONS.reduce((sum, s) => sum + s.durationMinutes, 0),
      quizAttemptsCount: DEMO_QUIZ_ATTEMPTS.length,
      averageAccuracyPercent: 67,
      unresolvedErrorsCount: DEMO_ERROR_RECORDS.filter((e) => !e.resolved).length,
    },
    subjects,
    quizAttempts: DEMO_QUIZ_ATTEMPTS,
    sessionHistory: DEMO_STUDY_SESSIONS,
    problemTopics: [
      {
        subjectId: 'istorie',
        topicTitle: 'Marile descoperiri geografice',
        unresolvedErrorsCount: 1,
      },
    ],
    recurringErrors: [
      {
        subjectId: 'istorie',
        topicTitle: 'Marile descoperiri geografice',
        category: 'chronology',
        count: 1,
        unresolvedCount: 1,
      },
    ],
    recentErrors: DEMO_ERROR_RECORDS,
    recommendations: [],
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
  testMode,
  onToggleTestMode,
  onProfilesChanged,
  onProfileDeleted,
  onParentPinChanged,
  onParentUserChanged,
  onSyncFromCloud,
  onSignOutParent,
  onOpenParentAuth,
  onClearLocalCache,
  onResetAllData,
  isDemoMode = false,
  onDraftsImported,
  onSubjectsChanged,
  onTextbooksChanged,
}: ParentCabinetProps) {
  const navMeta = getParentNavItems(uiLang)[section];
  const t = UI_TEXT[uiLang].parent;
  const draftText = UI_TEXT[uiLang].draftImport;

  const [draftSummary, setDraftSummary] = useState<LegacyLocalDraftSummary | null>(() =>
    !isDemoMode && parentUser ? detectLegacyLocalDrafts() : null,
  );
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [errorsSubTab, setErrorsSubTab] = useState<'errors' | 'topics'>('errors');

  useEffect(() => {
    if (isDemoMode || !parentUser) {
      setDraftSummary(null);
      return;
    }
    setDraftSummary(detectLegacyLocalDrafts());
  }, [isDemoMode, parentUser]);

  const canImportDraftCloud = Boolean(
    isFirebaseConfigured && parentUser?.emailVerified,
  );

  const handleImportDrafts = async () => {
    if (!parentUser || isDemoMode || draftBusy) return;
    if (isFirebaseConfigured && !parentUser.emailVerified) {
      setDraftError(draftText.verifyFirst);
      return;
    }
    setDraftBusy(true);
    setDraftError(null);
    setDraftNotice(null);
    try {
      const result = await importLegacyDraftsToParent(parentUser.uid, {
        syncCloud: canImportDraftCloud,
      });
      setDraftSummary(detectLegacyLocalDrafts());
      onProfilesChanged(listProfilesForOwner(parentUser.uid));
      onDraftsImported?.();
      const baseMsg = interpolate(draftText.importedOk, {
        profiles: result.importedProfiles,
        textbooks: result.importedTextbooks,
        chunks: result.importedChunks,
      });
      const extraMsg =
        result.skippedProfiles > 0
          ? interpolate(draftText.importedSkipped, { skipped: result.skippedProfiles })
          : '';
      setDraftNotice(`${baseMsg}${extraMsg}`);
    } catch {
      setDraftError(draftText.importError);
    } finally {
      setDraftBusy(false);
    }
  };

  const handleDiscardDrafts = () => {
    if (isDemoMode || draftBusy) return;
    discardLegacyLocalDrafts();
    setDraftSummary(detectLegacyLocalDrafts());
    setDraftError(null);
    setDraftNotice(draftText.discardedOk);
  };

  const effectiveProfile =
    (selectedProfileId ? profiles.find((item) => item.id === selectedProfileId) : null) ??
    profiles[0] ??
    null;
  const effectiveProfileId = effectiveProfile?.id ?? null;
  const effectiveGrade = effectiveProfile?.grade ?? 6;
  const ownerUid = isDemoMode ? null : parentUser?.uid ?? null;
  const [refreshingData, setRefreshingData] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null);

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

  const snapshot = isDemoMode
    ? buildDemoParentSnapshot()
    : buildParentDashboardSnapshot(effectiveProfileId, ownerUid);

  return (
    <section className="space-y-6" lang={uiLang}>
      {!isDemoMode && parentUser && draftSummary?.hasDrafts && !draftDismissed && (
        <div className="rounded-2xl border border-[#E5C9A8] bg-[#FAF3EA] p-5 space-y-3">
          <div className="flex items-start gap-2.5 text-[#5C3409]">
            <Upload className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[#5C3409]">{draftText.title}</h2>
              <p className="text-xs leading-relaxed">
                {interpolate(draftText.desc, {
                  profiles: draftSummary.profiles.length,
                  textbooks: draftSummary.textbooks.length,
                  chunks: draftSummary.chunks.length,
                })}
              </p>
              {isFirebaseConfigured && !parentUser.emailVerified && (
                <p className="text-xs font-medium text-[#8F4F0E]">{draftText.verifyFirst}</p>
              )}
            </div>
          </div>

          {draftError && (
            <p className="rounded-xl bg-[#FDF2F2] px-3 py-2 text-xs text-[#9F2B2B]" role="alert">
              {draftError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              disabled={draftBusy || (isFirebaseConfigured && !parentUser.emailVerified)}
              onClick={() => void handleImportDrafts()}
              className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              {draftBusy ? draftText.importing : draftText.importBtn}
            </button>
            <button
              type="button"
              disabled={draftBusy}
              onClick={handleDiscardDrafts}
              className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-3.5 text-xs font-medium text-[#9F2B2B] hover:bg-[#FDF2F2] disabled:opacity-50 whitespace-nowrap"
            >
              {draftText.discardBtn}
            </button>
            <button
              type="button"
              disabled={draftBusy}
              onClick={() => setDraftDismissed(true)}
              className="inline-flex min-h-[38px] items-center justify-center rounded-xl px-3 text-xs font-medium text-[#5C3409] hover:underline whitespace-nowrap"
            >
              {draftText.laterBtn}
            </button>
          </div>
        </div>
      )}

      {draftNotice && (
        <p className="rounded-xl bg-[#E9F0F4] px-4 py-3 text-sm text-[#1E4E68]">{draftNotice}</p>
      )}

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
        const topicStatsCount = snapshot.problemTopics.length + snapshot.recurringErrors.length;

        return (
          <div className="space-y-5">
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
                  ? `Темы (${snapshot.problemTopics.length})`
                  : `Teme (${snapshot.problemTopics.length})`}
              </button>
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
                title={t.emptyRecurringTitle}
                description={t.emptyRecurringDesc}
              />
            ) : (
              <div className="space-y-4">
                {snapshot.problemTopics.length > 0 && (
                  <div className="overflow-hidden rounded-2xl border border-[#E2E6EC] bg-white">
                    <div className="border-b border-[#E2E6EC] px-6 py-3.5 text-xs font-medium text-[#6E7C8E]">
                      {uiLang === 'ru' ? 'Сводка по темам' : 'Statistici pe teme'}
                    </div>
                    <div className="divide-y divide-[#E2E6EC]">
                      {snapshot.problemTopics.map((topic) => (
                        <div
                          key={`${topic.subjectId}-${topic.topicTitle}`}
                          className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#141923]">{topic.topicTitle}</p>
                            <p className="text-xs text-[#6E7C8E]">
                              {resolveSubjectTitle(topic.subjectId, uiLang, ownerUid)}
                            </p>
                          </div>
                          <p className="text-xs font-medium text-[#8C4A1C] tabular-nums whitespace-nowrap shrink-0">
                            {interpolate(t.unresolvedCount, { count: topic.unresolvedErrorsCount })}
                          </p>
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
              activeSubjectIds={
                effectiveProfile ? getProfileActiveSubjectIds(effectiveProfile) : undefined
              }
              studentName={effectiveProfile?.displayName ?? '—'}
              snapshot={snapshot}
              uiLang={uiLang}
              isDemoMode={isDemoMode}
            />
          </div>
        );
      })()}

      {section === 'recommendations' && (
        <EmptyState
          icon={Lightbulb}
          meta={t.emptyRecMeta}
          title={t.emptyRecTitle}
          description={t.emptyRecDesc}
        />
      )}

      {section === 'settings' && (
        <ParentSettings
          profiles={profiles}
          parentUser={parentUser}
          uiLang={uiLang}
          onChangeUiLang={onChangeUiLang}
          testMode={testMode}
          onToggleTestMode={onToggleTestMode}
          onProfilesChanged={onProfilesChanged}
          onProfileDeleted={onProfileDeleted}
          onSubjectsChanged={onSubjectsChanged}
          onTextbooksChanged={onTextbooksChanged}
          onParentPinChanged={onParentPinChanged}
          onParentUserChanged={onParentUserChanged}
          onSyncFromCloud={onSyncFromCloud}
          onSignOutParent={onSignOutParent}
          onOpenParentAuth={onOpenParentAuth}
          onClearLocalCache={onClearLocalCache}
          onResetAllData={onResetAllData}
          isDemoMode={isDemoMode}
        />
      )}
    </section>
  );
}
