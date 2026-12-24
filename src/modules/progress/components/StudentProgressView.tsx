import { BarChart3 } from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { InspectionNote } from '@/src/components/InspectionNote';
import {
  UI_TEXT,
  formatGradeLabel,
  getSubjectTitle,
  interpolate,
} from '@/src/shared/i18n';
import type { GradeLevel, UiLanguage } from '@/src/shared/types';
import { getOverallProgress, getSubjectProgress, listStudySessions } from '../service';

interface StudentProgressViewProps {
  profileId: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  testMode: boolean;
}

export function StudentProgressView({
  profileId,
  grade,
  uiLang,
  testMode,
}: StudentProgressViewProps) {
  const t = UI_TEXT[uiLang].progress;
  const gradeLabel = formatGradeLabel(grade, uiLang);
  const overall = getOverallProgress(profileId);
  const istorie = getSubjectProgress('istorie', profileId);
  const romana = getSubjectProgress('limba_romana', profileId);
  const sessions = listStudySessions(profileId);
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

      <InspectionNote enabled={testMode} title={uiLang === 'ru' ? 'Модуль progress' : 'Modulul progress'}>
        {uiLang === 'ru'
          ? 'Показатели вычисляются из реальных записей (localStorage + Firestore). История не очищается при смене класса.'
          : 'Indicatorii sunt calculați din înregistrări reale (localStorage + Firestore). Istoricul nu se șterge la schimbarea clasei.'}
      </InspectionNote>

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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              {getSubjectTitle('istorie', uiLang)}
            </h2>
            <span className="text-xs text-[#6E7C8E] tabular-nums">
              {interpolate(t.sessionsCount, { count: istorie.sessionsCount })} ·{' '}
              {interpolate(t.pointsToReview, { count: istorie.unresolvedErrorsCount })}
            </span>
          </div>
          <p className="mt-2 text-sm text-[#526071]">
            {istorie.averageAccuracyPercent === null
              ? interpolate(t.noQuizResults, { subject: getSubjectTitle('istorie', uiLang) })
              : interpolate(t.accuracyValue, { percent: istorie.averageAccuracyPercent })}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              {getSubjectTitle('limba_romana', uiLang)}
            </h2>
            <span className="text-xs text-[#6E7C8E] tabular-nums">
              {interpolate(t.sessionsCount, { count: romana.sessionsCount })} ·{' '}
              {interpolate(t.pointsToReview, { count: romana.unresolvedErrorsCount })}
            </span>
          </div>
          <p className="mt-2 text-sm text-[#526071]">
            {romana.averageAccuracyPercent === null
              ? interpolate(t.noQuizResults, { subject: getSubjectTitle('limba_romana', uiLang) })
              : interpolate(t.accuracyValue, { percent: romana.averageAccuracyPercent })}
          </p>
        </div>
      </div>

      {sessions.length === 0 && (
        <EmptyState
          icon={BarChart3}
          meta={t.emptyMeta}
          title={t.emptyTitle}
          description={t.emptyDesc}
        />
      )}
    </section>
  );
}
