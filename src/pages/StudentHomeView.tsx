import { ArrowRight, BookOpen, ClipboardCheck, RotateCcw } from 'lucide-react';
import { InspectionNote } from '@/src/components/InspectionNote';
import { getOverallProgress } from '@/src/modules/progress';
import { getProfileActiveSubjectIds, type StudentProfile } from '@/src/modules/profiles';
import {
  getChunksForOwnerAndSubject,
  listSubjects,
  resolveSubjectTitle,
} from '@/src/modules/textbookBase';
import { getLatestLessonContinuation } from '@/src/modules/tutor';
import {
  DEMO_ERROR_RECORDS,
  DEMO_QUIZ_ATTEMPTS,
  DEMO_STUDY_SESSIONS,
  getDemoChunksForSubject,
} from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeLabel,
  interpolate,
} from '@/src/shared/i18n';
import {
  BASE_SUBJECT_IDS,
  type StudentTabId,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';

interface StudentHomeViewProps {
  profile: StudentProfile;
  parentUid: string | null;
  uiLang: UiLanguage;
  testMode: boolean;
  isDemoMode?: boolean;
  onNavigate: (tab: StudentTabId) => void;
  onOpenSubject: (subjectId: SubjectId) => void;
}

export function StudentHomeView({
  profile,
  parentUid,
  uiLang,
  testMode,
  isDemoMode = false,
  onNavigate,
  onOpenSubject,
}: StudentHomeViewProps) {
  const t = UI_TEXT[uiLang].studentHome;
  const c = UI_TEXT[uiLang].common;
  const gradeLabel = formatGradeLabel(profile.grade, uiLang);
  const continuation = isDemoMode
    ? { topicTitle: 'Umanismul și Renașterea' }
    : getLatestLessonContinuation(profile.id);
  const progress = isDemoMode
    ? {
        sessionsCount: DEMO_STUDY_SESSIONS.length,
        totalMinutes: DEMO_STUDY_SESSIONS.reduce((sum, s) => sum + s.durationMinutes, 0),
        quizAttemptsCount: DEMO_QUIZ_ATTEMPTS.length,
        averageAccuracyPercent: 67,
        unresolvedErrorsCount: DEMO_ERROR_RECORDS.filter((e) => !e.resolved).length,
      }
    : getOverallProgress(profile.id);
  const effectiveParentUid = isDemoMode ? null : parentUid;
  const allSubjects = listSubjects(effectiveParentUid);
  const allowedSet = new Set<SubjectId>(
    isDemoMode ? BASE_SUBJECT_IDS : getProfileActiveSubjectIds(profile),
  );
  const visibleSubjects = allSubjects
    .map((subject) => {
      const cleanCount = isDemoMode
        ? getDemoChunksForSubject(subject.id).length
        : getChunksForOwnerAndSubject(parentUid, subject.id, profile.grade, {
            studentId: profile.id,
          }).cleanChunks.length;
      return { subject, cleanCount, isAllowed: allowedSet.has(subject.id) };
    })
    .filter((entry) =>
      isDemoMode
        ? (BASE_SUBJECT_IDS as readonly SubjectId[]).includes(entry.subject.id)
        : entry.isAllowed || entry.cleanCount > 0,
    );
  const totalCleanChunks = visibleSubjects.reduce((sum, entry) => sum + entry.cleanCount, 0);

  return (
    <section className="space-y-8">
      <div className="space-y-2">
        <p className="text-xs font-medium text-[#6E7C8E]">
          {interpolate(t.eyebrow, { grade: gradeLabel })}
        </p>
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
          {interpolate(t.greeting, { name: profile.displayName })}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">{t.subtitle}</p>
      </div>

      <InspectionNote
        enabled={testMode}
        title={uiLang === 'ru' ? 'Экран ученика (главная)' : 'Ecranul elevului (acasă)'}
      >
        {uiLang === 'ru'
          ? `Реальный профиль «${profile.displayName}» (${gradeLabel}), чистых фрагментов для этого класса: ${totalCleanChunks}. Язык интерфейса: ${uiLang.toUpperCase()}.`
          : `Profil real „${profile.displayName}” (${gradeLabel}), fragmente curate pentru această clasă: ${totalCleanChunks}. Limbă interfață: ${uiLang.toUpperCase()}.`}
      </InspectionNote>

      {/* Continuă lecția */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#6E7C8E]">{t.continuationEyebrow}</p>
            {continuation ? (
              <>
                <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                  {continuation.topicTitle}
                </h2>
                <p className="text-sm text-[#526071]">{t.continuationResume}</p>
              </>
            ) : (
              <>
                <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                  {totalCleanChunks > 0 ? t.readyTitle : t.noLessonsTitle}
                </h2>
                <p className="max-w-xl text-sm leading-relaxed text-[#526071]">
                  {totalCleanChunks > 0
                    ? interpolate(t.readyDesc, { grade: gradeLabel, count: totalCleanChunks })
                    : interpolate(t.noLessonsDesc, { grade: gradeLabel })}
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tutor')}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] whitespace-nowrap shrink-0"
          >
            <span>{continuation ? t.continueBtn : t.openLessonsBtn}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Materii */}
      <div className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-editorial text-xl font-semibold text-[#141923]">{t.subjectsTitle}</h2>
          <button
            type="button"
            onClick={() => onNavigate('tutor')}
            className="text-sm font-medium text-[#1E4E68] hover:underline whitespace-nowrap shrink-0"
          >
            {t.openLessonsBtn}
          </button>
        </div>

        <div
          className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${
            visibleSubjects.length > 2 ? 'lg:grid-cols-3' : ''
          }`}
        >
          {visibleSubjects.map(({ subject, cleanCount, isAllowed }) => {
            const isActive = isAllowed || cleanCount > 0;
            return (
              <div
                key={subject.id}
                className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 ${
                  isActive ? 'border-[#E2E6EC] bg-white' : 'border-[#E2E6EC] bg-[#F0F2F5]/70'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="font-editorial text-lg font-semibold text-[#141923]">
                      {resolveSubjectTitle(subject.id, uiLang, effectiveParentUid)}
                    </h3>
                    <p className="text-xs text-[#6E7C8E] tabular-nums">
                      {gradeLabel} ·{' '}
                      {cleanCount > 0
                        ? interpolate(t.cleanChunks, { count: cleanCount })
                        : isActive
                          ? c.active
                          : c.comingSoon}
                    </p>
                  </div>
                  <BookOpen
                    className={`h-5 w-5 shrink-0 ${isActive ? 'text-[#1E4E68]' : 'text-[#6E7C8E]'}`}
                    aria-hidden="true"
                  />
                </div>
                {isActive ? (
                  <button
                    type="button"
                    onClick={() => onOpenSubject(subject.id)}
                    className="inline-flex min-h-[40px] w-fit items-center gap-1.5 text-sm font-medium text-[#1E4E68] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>{t.enterSubject}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="text-xs font-medium text-[#6E7C8E]">{c.comingSoon}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Acces rapid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('quizzes')}
          className="flex items-center justify-between gap-4 rounded-2xl border border-[#E2E6EC] bg-white p-5 text-left transition-colors hover:border-[#CBD2DC]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0F2F5] text-[#1E4E68]">
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#141923]">{t.quizzesTitle}</p>
              <p className="text-xs text-[#6E7C8E] tabular-nums">
                {interpolate(t.quizzesCompleted, { count: progress.quizAttemptsCount })}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#6E7C8E]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('errors')}
          className="flex items-center justify-between gap-4 rounded-2xl border border-[#E2E6EC] bg-white p-5 text-left transition-colors hover:border-[#CBD2DC]"
        >
          <div className="flex items-center gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0F2F5] text-[#1E4E68]">
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#141923]">{t.errorsTitle}</p>
              <p className="text-xs text-[#6E7C8E] tabular-nums">
                {interpolate(t.errorsOpen, { count: progress.unresolvedErrorsCount })}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#6E7C8E]" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
