import { ArrowRight, BookOpen, Clock3 } from 'lucide-react';
import { InspectionNote } from '@/src/components/InspectionNote';
import { getDemoChunksForSubject } from '@/src/shared/demoData';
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
import { getChunksForOwnerAndSubject } from '../rag';
import {
  getTextbookCounts,
  listSubjects,
  resolveSubjectDescription,
  resolveSubjectTitle,
} from '../service';

interface SubjectListProps {
  parentUid: string | null;
  studentId?: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  selectedSubjectId: SubjectId;
  activeSubjectIds?: SubjectId[];
  onOpenSubject: (subjectId: SubjectId) => void;
  testMode: boolean;
  isDemoMode?: boolean;
}

export function SubjectList({
  parentUid,
  studentId,
  grade,
  uiLang,
  selectedSubjectId,
  activeSubjectIds,
  onOpenSubject,
  testMode,
  isDemoMode = false,
}: SubjectListProps) {
  const allSubjects = listSubjects(isDemoMode ? null : parentUid);
  const t = UI_TEXT[uiLang].subjects;
  const c = UI_TEXT[uiLang].common;
  const gradeLabel = formatGradeLabel(grade, uiLang);
  const allowedSet = new Set<SubjectId>(
    isDemoMode
      ? BASE_SUBJECT_IDS
      : activeSubjectIds && activeSubjectIds.length > 0
        ? activeSubjectIds
        : BASE_SUBJECT_IDS,
  );

  const visibleSubjects = allSubjects
    .map((subject) => {
      const demoChunks = isDemoMode ? getDemoChunksForSubject(subject.id) : null;
      const chunkInfo = demoChunks
        ? { cleanChunks: demoChunks, excludedCount: 0, textbookTitle: null }
        : getChunksForOwnerAndSubject(parentUid, subject.id, grade, { studentId });
      const isAllowed = allowedSet.has(subject.id);
      const hasChunks = chunkInfo.cleanChunks.length > 0;
      return { subject, chunkInfo, isAllowed, hasChunks };
    })
    .filter((entry) =>
      isDemoMode
        ? (BASE_SUBJECT_IDS as readonly SubjectId[]).includes(entry.subject.id)
        : entry.isAllowed || entry.hasChunks,
    );

  return (
    <section className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#6E7C8E]">
          {interpolate(t.eyebrow, { grade: gradeLabel })}
        </p>
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
          {t.title}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
          {interpolate(t.subtitle, { grade: gradeLabel })}
        </p>
      </div>

      <InspectionNote enabled={testMode} title={uiLang === 'ru' ? 'Модуль textbookBase' : 'Modulul textbookBase'}>
        {uiLang === 'ru'
          ? `Карточки показывают активные предметы ученика и число чистых фрагментов для класса «${gradeLabel}» (needsReview != true и без битых символов). Показано предметов: ${visibleSubjects.length}.`
          : `Cardurile arată materiile active ale elevului și numărul real de fragmente curate pentru ${gradeLabel} (needsReview != true și fără simboluri defecte). Materii afișate: ${visibleSubjects.length}.`}
      </InspectionNote>

      <div
        className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${
          visibleSubjects.length > 2 ? 'lg:grid-cols-3' : ''
        }`}
      >
        {visibleSubjects.map(({ subject, chunkInfo, isAllowed, hasChunks }) => {
          const isActive = isAllowed || hasChunks;
          const isSelected = subject.id === selectedSubjectId && isActive;
          const counts = isDemoMode
            ? { unitsCount: 0, lessonsCount: 0 }
            : getTextbookCounts(subject.id);

          return (
            <div
              key={subject.id}
              className={`flex h-full flex-col justify-between rounded-2xl border p-6 transition-colors ${
                isActive
                  ? isSelected
                    ? 'border-[#1E4E68] bg-white'
                    : 'border-[#E2E6EC] bg-white hover:border-[#CBD2DC]'
                  : 'border-[#E2E6EC] bg-[#F0F2F5]/70'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      isActive ? 'bg-[#E9F0F4] text-[#1E4E68]' : 'bg-white text-[#6E7C8E]'
                    }`}
                  >
                    {isActive ? (
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Clock3 className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-xs font-medium text-[#526071] tabular-nums">
                    {isActive
                      ? chunkInfo.cleanChunks.length > 0
                        ? t.connected
                        : c.active
                      : c.comingSoon}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                    {resolveSubjectTitle(subject.id, uiLang, isDemoMode ? null : parentUid)}
                  </h2>
                  <p className="text-sm leading-relaxed text-[#526071]">
                    {resolveSubjectDescription(subject.id, grade, uiLang, isDemoMode ? null : parentUid)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E6EC] pt-4 text-xs text-[#6E7C8E] tabular-nums">
                  {chunkInfo.cleanChunks.length > 0 ? (
                    <span>{interpolate(t.cleanAvailable, { count: chunkInfo.cleanChunks.length })}</span>
                  ) : isActive && (counts.unitsCount > 0 || counts.lessonsCount > 0) ? (
                    <span>
                      {interpolate(t.unitsLessons, {
                        units: counts.unitsCount,
                        lessons: counts.lessonsCount,
                      })}
                    </span>
                  ) : (
                    <span>{t.notConnected}</span>
                  )}
                </div>
              </div>

              <div className="pt-5">
                {isActive ? (
                  <button
                    type="button"
                    onClick={() => onOpenSubject(subject.id)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] whitespace-nowrap shrink-0 sm:w-auto"
                  >
                    <span>{t.openLessons}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-[44px] w-full cursor-not-allowed items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2.5 text-sm font-medium text-[#6E7C8E] whitespace-nowrap shrink-0 sm:w-auto"
                  >
                    {c.comingSoon}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
