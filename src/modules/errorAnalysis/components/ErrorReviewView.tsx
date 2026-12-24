import { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { InspectionNote } from '@/src/components/InspectionNote';
import { markErrorResolved } from '@/src/modules/progress';
import { DEMO_ERROR_RECORDS } from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeLabel,
  formatGradeShort,
  getErrorCategoryLabel,
  interpolate,
} from '@/src/shared/i18n';
import type { GradeLevel, UiLanguage } from '@/src/shared/types';
import { listErrorRecords } from '../service';
import type { ErrorRecord } from '../types';

interface ErrorReviewViewProps {
  profileId: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  parentUid: string | null;
  syncCloud: boolean;
  testMode: boolean;
  isDemoMode?: boolean;
}

export function ErrorReviewView({
  profileId,
  grade,
  uiLang,
  parentUid,
  syncCloud,
  testMode,
  isDemoMode = false,
}: ErrorReviewViewProps) {
  const t = UI_TEXT[uiLang].errors;
  const demoText = UI_TEXT[uiLang].demo;
  const gradeLabel = formatGradeLabel(grade, uiLang);
  const [errors, setErrors] = useState<ErrorRecord[]>(() =>
    isDemoMode ? DEMO_ERROR_RECORDS : listErrorRecords(profileId),
  );

  useEffect(() => {
    setErrors(isDemoMode ? DEMO_ERROR_RECORDS : listErrorRecords(profileId));
  }, [isDemoMode, profileId]);

  const unresolved = errors.filter((item) => !item.resolved);

  const handleResolve = async (record: ErrorRecord) => {
    if (isDemoMode) return;
    await markErrorResolved(record, true, { parentUid, syncCloud }).catch(() => {});
    setErrors(listErrorRecords(profileId));
  };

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

      <InspectionNote enabled={testMode} title={uiLang === 'ru' ? 'Модуль errorAnalysis' : 'Modulul errorAnalysis'}>
        {uiLang === 'ru'
          ? `Записей: ${errors.length}, открыто: ${unresolved.length}. История сохраняется с меткой класса при смене класса ученика.`
          : `Înregistrări: ${errors.length}, deschise: ${unresolved.length}. Istoricul se păstrează cu eticheta clasei la promovare.`}
      </InspectionNote>

      {unresolved.length === 0 ? (
        <EmptyState
          icon={RotateCcw}
          meta={t.emptyMeta}
          title={t.emptyTitle}
          description={t.emptyDesc}
        />
      ) : (
        <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
          {unresolved.map((record) => {
            const primaryNote = uiLang === 'ru' ? record.noteRu || record.noteRo : record.noteRo || record.noteRu;
            const secondaryNote = uiLang === 'ru' ? record.noteRo : record.noteRu;
            return (
              <div key={record.id} className="space-y-3 px-6 py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E7C8E]">
                      <span>{record.topicTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getErrorCategoryLabel(record.category, uiLang)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatGradeShort(record.grade ?? grade, uiLang)}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#141923]">{record.questionSummary}</p>
                  </div>
                  <button
                    type="button"
                    disabled={isDemoMode}
                    title={isDemoMode ? demoText.errorResolveDisabled : undefined}
                    onClick={() => handleResolve(record)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3 py-1.5 text-xs font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Check className="h-3.5 w-3.5 text-[#1E6B4F]" aria-hidden="true" />
                    <span>{t.markReviewed}</span>
                  </button>
                </div>
                {primaryNote && <p className="text-sm leading-relaxed text-[#526071]">{primaryNote}</p>}
                {testMode && secondaryNote && secondaryNote !== primaryNote && (
                  <p className="rounded-xl bg-[#FAF3EA] px-3 py-2 text-xs text-[#5C3409]">
                    {uiLang === 'ru' ? 'RO: ' : 'RU: '}
                    {secondaryNote}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
