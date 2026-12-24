import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ClipboardList,
  Compass,
  History,
  Lightbulb,
  Repeat2,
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
import {
  TextbookBaseManager,
  getChunksForOwnerAndSubject,
  listSubjects,
  resolveSubjectDescription,
  resolveSubjectShortTitle,
  resolveSubjectTitle,
} from '@/src/modules/textbookBase';
import {
  DEMO_ERROR_RECORDS,
  DEMO_PROFILE_ID,
  DEMO_QUIZ_ATTEMPTS,
  DEMO_STUDY_SESSIONS,
  getDemoChunksForSubject,
} from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeShort,
  getErrorCategoryLabel,
  getParentNavItems,
  getSessionKindLabel,
  interpolate,
} from '@/src/shared/i18n';
import type { ParentSectionId, UiLanguage } from '@/src/shared/types';
import { buildParentDashboardSnapshot } from '../service';
import type { ParentDashboardSnapshot } from '../types';
import { ParentReviewNotes } from './ParentReviewNotes';
import { ParentSettings } from './ParentSettings';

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
}: ParentCabinetProps) {
  const navMeta = getParentNavItems(uiLang)[section];
  const t = UI_TEXT[uiLang].parent;
  const c = UI_TEXT[uiLang].common;
  const draftText = UI_TEXT[uiLang].draftImport;

  const [draftSummary, setDraftSummary] = useState<LegacyLocalDraftSummary | null>(() =>
    !isDemoMode && parentUser ? detectLegacyLocalDrafts() : null,
  );
  const [draftDismissed, setDraftDismissed] = useState(false);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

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
  const effectiveActiveIds = getProfileActiveSubjectIds(effectiveProfile);
  const ownerUid = isDemoMode ? null : parentUser?.uid ?? null;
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

        {section !== 'settings' && section !== 'textbook_base' && profiles.length > 0 && (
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
      </div>

      {section === 'textbook_base' && (
        <TextbookBaseManager
          parentUser={parentUser}
          defaultGrade={effectiveGrade}
          uiLang={uiLang}
          isDemoMode={isDemoMode}
          onOpenParentAuth={onOpenParentAuth}
          onSubjectsChanged={onSubjectsChanged}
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

          <ParentReviewNotes
            parentUid={parentUser?.uid ?? null}
            studentName={effectiveProfile?.displayName ?? '—'}
            snapshot={snapshot}
            uiLang={uiLang}
            isDemoMode={isDemoMode}
          />
        </div>
      )}

      {section === 'subjects' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {snapshot.subjects
            .filter((item) => {
              if (isDemoMode) return true;
              const cleanCount = getChunksForOwnerAndSubject(
                ownerUid,
                item.definition.id,
                effectiveGrade,
              ).cleanChunks.length;
              return (
                effectiveActiveIds.includes(item.definition.id) ||
                cleanCount > 0 ||
                item.progress.sessionsCount > 0 ||
                item.progress.quizAttemptsCount > 0
              );
            })
            .map(({ definition, progress, unitsCount, lessonsCount }) => {
              const cleanCount = isDemoMode
                ? getDemoChunksForSubject(definition.id).length
                : getChunksForOwnerAndSubject(
                    ownerUid,
                    definition.id,
                    effectiveGrade,
                  ).cleanChunks.length;
              const isSelectedForChild = isDemoMode || effectiveActiveIds.includes(definition.id);
              const isActive = isSelectedForChild || cleanCount > 0;
              return (
                <div
                  key={definition.id}
                  className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0F2F5] text-[#1E4E68]">
                        <BookOpen className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                          {resolveSubjectTitle(definition.id, uiLang, ownerUid)}
                        </h2>
                        <p className="text-xs text-[#6E7C8E]">
                          {formatGradeShort(effectiveGrade, uiLang)}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#526071] whitespace-nowrap shrink-0">
                      {isActive ? c.active : c.comingSoon}
                    </span>
                  </div>

                  <p className="text-sm leading-relaxed text-[#526071]">
                    {resolveSubjectDescription(definition.id, effectiveGrade, uiLang, ownerUid)}
                  </p>

                  <div className="grid grid-cols-2 gap-3 border-t border-[#E2E6EC] pt-4 text-xs text-[#526071] tabular-nums">
                    <div>
                      <span className="text-[#6E7C8E]">{t.cleanChunks}</span>{' '}
                      <span className="font-medium text-[#141923]">{cleanCount}</span>
                    </div>
                    <div>
                      <span className="text-[#6E7C8E]">{t.unitsLessons}</span>{' '}
                      <span className="font-medium text-[#141923]">
                        {unitsCount} / {lessonsCount}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6E7C8E]">{t.quizzesLabel}</span>{' '}
                      <span className="font-medium text-[#141923]">{progress.quizAttemptsCount}</span>
                    </div>
                    <div>
                      <span className="text-[#6E7C8E]">{t.accuracyLabel}</span>{' '}
                      <span className="font-medium text-[#141923]">
                        {progress.averageAccuracyPercent === null
                          ? '—'
                          : `${progress.averageAccuracyPercent}%`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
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
          <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
            {snapshot.sessionHistory.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-6 py-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#141923]">{item.topicTitle}</p>
                  <p className="text-xs text-[#6E7C8E]">
                    {getSessionKindLabel(item.kind, uiLang)} ·{' '}
                    {formatGradeShort(item.grade ?? effectiveGrade, uiLang)} ·{' '}
                    {item.completedAt.slice(0, 10)}
                  </p>
                </div>
                <p className="text-xs font-medium text-[#526071] tabular-nums">
                  {item.durationMinutes} {t.minUnit}
                </p>
              </div>
            ))}
          </div>
        ))}

      {section === 'problem_topics' &&
        (snapshot.problemTopics.length === 0 ? (
          <EmptyState
            icon={AlertCircle}
            meta={t.emptyTopicsMeta}
            title={t.emptyTopicsTitle}
            description={t.emptyTopicsDesc}
          />
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
              {snapshot.problemTopics.map((topic) => (
                <div
                  key={`${topic.subjectId}-${topic.topicTitle}`}
                  className="flex items-center justify-between gap-4 px-6 py-4"
                >
                  <p className="text-sm font-semibold text-[#141923]">{topic.topicTitle}</p>
                  <p className="text-xs text-[#526071] tabular-nums">
                    {interpolate(t.unresolvedCount, { count: topic.unresolvedErrorsCount })}
                  </p>
                </div>
              ))}
            </div>

            {snapshot.recentErrors.filter((e) => !e.resolved).length > 0 && (
              <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
                <div className="px-6 py-3.5 text-xs font-medium text-[#6E7C8E]">
                  {t.recentErrorsHeading}
                </div>
                {snapshot.recentErrors
                  .filter((e) => !e.resolved)
                  .slice(0, 8)
                  .map((err) => (
                    <div key={err.id} className="space-y-1.5 px-6 py-4">
                      <p className="text-xs text-[#6E7C8E]">
                        {resolveSubjectShortTitle(err.subjectId, uiLang, ownerUid)} ·{' '}
                        {formatGradeShort(err.grade ?? effectiveGrade, uiLang)} · {err.topicTitle} ·{' '}
                        {getErrorCategoryLabel(err.category, uiLang)}
                      </p>
                      <p className="text-sm font-medium text-[#141923]">{err.questionSummary}</p>
                      {(uiLang === 'ru' ? err.noteRu || err.noteRo : err.noteRo || err.noteRu) && (
                        <p className="text-xs leading-relaxed text-[#526071]">
                          {uiLang === 'ru' ? err.noteRu || err.noteRo : err.noteRo || err.noteRu}
                        </p>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        ))}

      {section === 'problem_topics' && (
        <ParentReviewNotes
          parentUid={parentUser?.uid ?? null}
          studentName={effectiveProfile?.displayName ?? '—'}
          snapshot={snapshot}
          uiLang={uiLang}
          isDemoMode={isDemoMode}
        />
      )}

      {section === 'recurring_errors' &&
        (snapshot.recurringErrors.length === 0 ? (
          <EmptyState
            icon={Repeat2}
            meta={t.emptyRecurringMeta}
            title={t.emptyRecurringTitle}
            description={t.emptyRecurringDesc}
          />
        ) : (
          <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
            {snapshot.recurringErrors.map((group) => (
              <div
                key={`${group.subjectId}-${group.topicTitle}-${group.category}`}
                className="flex flex-wrap items-center justify-between gap-2 px-6 py-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#141923]">{group.topicTitle}</p>
                  <p className="text-xs text-[#6E7C8E]">
                    {t.categoryLabel} {getErrorCategoryLabel(group.category, uiLang)}
                  </p>
                </div>
                <p className="text-xs font-medium text-[#526071] tabular-nums">
                  {t.totalLabel} {group.count} · {t.openLabel} {group.unresolvedCount}
                </p>
              </div>
            ))}
          </div>
        ))}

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
