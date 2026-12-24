import {
  AlertCircle,
  BookOpen,
  ClipboardList,
  Compass,
  History,
  Lightbulb,
  Repeat2,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import type { ParentAuthUser } from '@/src/modules/auth';
import type { StudentProfile } from '@/src/modules/profiles';
import { TextbookBaseManager, getChunksForOwnerAndSubject } from '@/src/modules/textbookBase';
import {
  UI_TEXT,
  formatGradeShort,
  getErrorCategoryLabel,
  getParentNavItems,
  getSessionKindLabel,
  getSubjectDescription,
  getSubjectShortTitle,
  getSubjectTitle,
  interpolate,
} from '@/src/shared/i18n';
import type { ParentSectionId, UiLanguage } from '@/src/shared/types';
import { buildParentDashboardSnapshot } from '../service';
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
  onParentPinChanged: () => void;
  onParentUserChanged: (user: ParentAuthUser | null) => void;
  onSyncFromCloud: () => Promise<void>;
  onSignOutParent: () => Promise<void>;
  onOpenParentAuth: () => void;
  onResetAllData: () => void;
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
  onParentPinChanged,
  onParentUserChanged,
  onSyncFromCloud,
  onSignOutParent,
  onOpenParentAuth,
  onResetAllData,
}: ParentCabinetProps) {
  const navMeta = getParentNavItems(uiLang)[section];
  const t = UI_TEXT[uiLang].parent;
  const c = UI_TEXT[uiLang].common;

  const effectiveProfile =
    (selectedProfileId ? profiles.find((item) => item.id === selectedProfileId) : null) ??
    profiles[0] ??
    null;
  const effectiveProfileId = effectiveProfile?.id ?? null;
  const effectiveGrade = effectiveProfile?.grade ?? 6;
  const snapshot = buildParentDashboardSnapshot(effectiveProfileId);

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
                            {getSubjectShortTitle(attempt.subjectId, uiLang)} ·{' '}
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
          />
        </div>
      )}

      {section === 'subjects' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {snapshot.subjects.map(({ definition, progress, unitsCount, lessonsCount }) => {
            const cleanCount = getChunksForOwnerAndSubject(
              parentUser?.uid ?? null,
              definition.id,
              effectiveGrade,
            ).cleanChunks.length;
            const isActive = definition.status === 'active' || cleanCount > 0;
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
                        {getSubjectTitle(definition.id, uiLang)}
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
                  {getSubjectDescription(definition.id, effectiveGrade, uiLang)}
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
                    {getSubjectShortTitle(attempt.subjectId, uiLang)} ·{' '}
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
                        {getSubjectShortTitle(err.subjectId, uiLang)} ·{' '}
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
          onParentPinChanged={onParentPinChanged}
          onParentUserChanged={onParentUserChanged}
          onSyncFromCloud={onSyncFromCloud}
          onSignOutParent={onSignOutParent}
          onOpenParentAuth={onOpenParentAuth}
          onResetAllData={onResetAllData}
        />
      )}
    </section>
  );
}
