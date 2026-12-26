import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  TrendingUp,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import type { ErrorRecord } from '@/src/modules/errorAnalysis';
import type { StudySessionRecord } from '@/src/modules/progress';
import type { QuizAttempt } from '@/src/modules/quizzes';
import { resolveSubjectShortTitle, resolveSubjectTitle } from '@/src/modules/textbookBase';
import {
  formatAcademicYearShort,
  getCurrentAcademicYear,
} from '@/src/shared/academicYear';
import { formatGradeLabel, formatGradeShort } from '@/src/shared/i18n';
import type { GradeLevel, UiLanguage } from '@/src/shared/types';
import { buildMultiYearStatsReport } from '../multiYearStats';

interface MultiYearProgressViewProps {
  studentName: string;
  currentGrade: GradeLevel;
  ownerUid: string | null;
  uiLang: UiLanguage;
  quizAttempts: QuizAttempt[];
  studySessions: StudySessionRecord[];
  errorRecords: ErrorRecord[];
}

type ViewMode = 'current_year' | 'all_years' | 'compare_grades';

export function MultiYearProgressView({
  studentName,
  currentGrade,
  ownerUid,
  uiLang,
  quizAttempts,
  studySessions,
  errorRecords,
}: MultiYearProgressViewProps) {
  const report = useMemo(
    () =>
      buildMultiYearStatsReport({
        quizAttempts,
        studySessions,
        errorRecords,
        fallbackGrade: currentGrade,
      }),
    [quizAttempts, studySessions, errorRecords, currentGrade],
  );

  const currentYearKey = getCurrentAcademicYear();
  const [mode, setMode] = useState<ViewMode>('current_year');
  const [pickedYear, setPickedYear] = useState<string>(currentYearKey);

  const effectiveYear =
    report.availableYears.includes(pickedYear)
      ? pickedYear
      : report.availableYears[0] ?? currentYearKey;

  const activeYearBucket = report.byYear.find((b) => b.academicYear === effectiveYear) ?? null;

  const filteredAttempts = useMemo(() => {
    if (mode === 'current_year') {
      return report.normalizedAttempts.filter((a) => a.academicYear === effectiveYear);
    }
    return report.normalizedAttempts;
  }, [mode, report.normalizedAttempts, effectiveYear]);

  const kpi = useMemo(() => {
    if (mode === 'current_year') {
      return {
        quizzesCount: activeYearBucket?.quizzesCount ?? 0,
        averagePercent: activeYearBucket?.averagePercent ?? null,
        sessionsCount: activeYearBucket?.sessionsCount ?? 0,
        totalMinutes: activeYearBucket?.totalMinutes ?? 0,
      };
    }
    return {
      quizzesCount: report.overall.quizzesCount,
      averagePercent: report.overall.averagePercent,
      sessionsCount: report.overall.sessionsCount,
      totalMinutes: report.overall.totalMinutes,
    };
  }, [mode, activeYearBucket, report.overall]);

  const isEmpty =
    report.overall.quizzesCount === 0 &&
    report.overall.sessionsCount === 0 &&
    errorRecords.length === 0;

  if (isEmpty) {
    return (
      <EmptyState
        icon={TrendingUp}
        meta={`${uiLang === 'ru' ? 'Ученик:' : 'Elev:'} ${studentName}`}
        title={
          uiLang === 'ru'
            ? 'Многолетняя история пока пуста'
            : 'Istoricul multianual este gol'
        }
        description={
          uiLang === 'ru'
            ? 'Краткие сводки сохраняются автоматически после каждого теста и занятия. Даже если удалить старые PDF-учебники за прошлый класс, статистика останется здесь.'
            : 'Rezumatele scurte se salvează automat după fiecare test și lecție. Chiar dacă ștergi manualele PDF vechi, statistica rămâne aici.'
        }
      />
    );
  }

  return (
    <div className="space-y-5" lang={uiLang}>
      {/* Переключатель режима и учебного года */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E6EC] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1">
          <button
            type="button"
            onClick={() => setMode('current_year')}
            className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'current_year'
                ? 'bg-white text-[#141923] shadow-sm'
                : 'text-[#526071] hover:text-[#141923]'
            }`}
          >
            {uiLang === 'ru' ? 'Текущий год' : 'Anul curent'}
          </button>
          <button
            type="button"
            onClick={() => setMode('all_years')}
            className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'all_years'
                ? 'bg-white text-[#141923] shadow-sm'
                : 'text-[#526071] hover:text-[#141923]'
            }`}
          >
            {uiLang === 'ru' ? 'Все годы' : 'Toți anii'}
          </button>
          <button
            type="button"
            onClick={() => setMode('compare_grades')}
            className={`min-h-[36px] rounded-lg px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'compare_grades'
                ? 'bg-white text-[#141923] shadow-sm'
                : 'text-[#526071] hover:text-[#141923]'
            }`}
          >
            {uiLang === 'ru' ? 'Сравнение классов' : 'Comparare clase'}
          </button>
        </div>

        {mode === 'current_year' && report.availableYears.length > 0 && (
          <select
            aria-label={uiLang === 'ru' ? 'Учебный год' : 'An școlar'}
            value={effectiveYear}
            onChange={(event) => setPickedYear(event.target.value)}
            className="min-h-[38px] rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-xs font-medium text-[#141923] focus:bg-white"
          >
            {report.availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {formatAcademicYearShort(yr)} {uiLang === 'ru' ? 'уч. год' : 'an șc.'}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Карточки KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">
            {uiLang === 'ru' ? 'Число тестов' : 'Teste finalizate'}
          </p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {kpi.quizzesCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">
            {uiLang === 'ru' ? 'Средний результат' : 'Scor mediu'}
          </p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {kpi.averagePercent === null ? '—' : `${kpi.averagePercent}%`}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">
            {uiLang === 'ru' ? 'Активность тренировок' : 'Sesiuni de studiu'}
          </p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {kpi.sessionsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5">
          <p className="text-xs text-[#6E7C8E]">
            {uiLang === 'ru' ? 'Время занятий' : 'Timp total'}
          </p>
          <p className="mt-2 font-editorial text-2xl font-semibold text-[#141923] tabular-nums">
            {kpi.totalMinutes} {uiLang === 'ru' ? 'мин' : 'min'}
          </p>
        </div>
      </div>

      {/* Сравнение по годам или по классам */}
      {mode === 'compare_grades' ? (
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              {uiLang === 'ru'
                ? 'Сравнение результатов по классам'
                : 'Compararea rezultatelor pe clase'}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {report.byGrade.map((bucket) => (
              <div
                key={bucket.key}
                className="rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] p-4 space-y-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#141923]">
                      {bucket.grade ? formatGradeLabel(bucket.grade, uiLang) : '—'}
                    </p>
                    <p className="text-xs text-[#6E7C8E]">
                      {bucket.academicYears.map(formatAcademicYearShort).join(', ')}
                    </p>
                  </div>
                  <p className="font-mono text-lg font-semibold text-[#1E4E68] tabular-nums">
                    {bucket.averagePercent === null ? '—' : `${bucket.averagePercent}%`}
                  </p>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E2E6EC]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      (bucket.averagePercent ?? 0) >= 80
                        ? 'bg-[#1E6B52]'
                        : (bucket.averagePercent ?? 0) >= 60
                          ? 'bg-[#1E4E68]'
                          : 'bg-[#B86A35]'
                    }`}
                    style={{ width: `${Math.max(bucket.averagePercent ? 4 : 0, bucket.averagePercent ?? 0)}%` }}
                  />
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#526071] tabular-nums">
                  <span>
                    {uiLang === 'ru' ? 'Тестов:' : 'Teste:'} {bucket.quizzesCount}
                  </span>
                  <span>
                    {uiLang === 'ru' ? 'Тренировок:' : 'Sesiuni:'} {bucket.sessionsCount}
                  </span>
                  <span>
                    {bucket.totalMinutes} {uiLang === 'ru' ? 'мин' : 'min'}
                  </span>
                  <span>
                    {uiLang === 'ru' ? 'Открытых ошибок:' : 'Erori active:'}{' '}
                    {bucket.unresolvedErrorsCount}
                  </span>
                </div>

                {bucket.bySubject.length > 0 && (
                  <div className="space-y-1.5 border-t border-[#E2E6EC] pt-2.5">
                    {bucket.bySubject.map((subj) => (
                      <div
                        key={subj.subjectId}
                        className="flex items-center justify-between gap-2 text-xs text-[#526071]"
                      >
                        <span className="truncate">
                          {resolveSubjectTitle(subj.subjectId, uiLang, ownerUid)}
                        </span>
                        <span className="font-mono font-medium text-[#141923] tabular-nums whitespace-nowrap">
                          {subj.averagePercent === null ? '—' : `${subj.averagePercent}%`} (
                          {subj.quizzesCount})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              {mode === 'current_year'
                ? uiLang === 'ru'
                  ? `Динамика по предметам (${formatAcademicYearShort(effectiveYear)})`
                  : `Progres pe materii (${formatAcademicYearShort(effectiveYear)})`
                : uiLang === 'ru'
                  ? 'Сравнение по учебным годам'
                  : 'Comparație pe ani școlari'}
            </h2>
          </div>

          {mode === 'current_year' ? (
            activeYearBucket && activeYearBucket.bySubject.length > 0 ? (
              <div className="space-y-3">
                {activeYearBucket.bySubject.map((subj) => (
                  <div key={subj.subjectId} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#141923]">
                        {resolveSubjectTitle(subj.subjectId, uiLang, ownerUid)}
                      </span>
                      <span className="text-[#526071] tabular-nums">
                        {subj.averagePercent === null ? '—' : `${subj.averagePercent}%`} ·{' '}
                        {uiLang === 'ru' ? 'тестов:' : 'teste:'} {subj.quizzesCount} ·{' '}
                        {subj.totalMinutes} {uiLang === 'ru' ? 'мин' : 'min'}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F0F2F5]">
                      <div
                        className={`h-full rounded-full ${
                          (subj.averagePercent ?? 0) >= 80
                            ? 'bg-[#1E6B52]'
                            : (subj.averagePercent ?? 0) >= 60
                              ? 'bg-[#1E4E68]'
                              : 'bg-[#B86A35]'
                        }`}
                        style={{
                          width: `${Math.max(subj.averagePercent ? 4 : 0, subj.averagePercent ?? 0)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#6E7C8E]">
                {uiLang === 'ru'
                  ? 'За выбранный учебный год записей пока нет.'
                  : 'Nu există încă date pentru anul școlar selectat.'}
              </p>
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-xs">
                <thead className="border-b border-[#E2E6EC] text-[#6E7C8E]">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">
                      {uiLang === 'ru' ? 'Учебный год' : 'An școlar'}
                    </th>
                    <th className="py-2.5 pr-4 font-medium">
                      {uiLang === 'ru' ? 'Классы' : 'Clase'}
                    </th>
                    <th className="py-2.5 pr-4 font-medium">
                      {uiLang === 'ru' ? 'Тестов' : 'Teste'}
                    </th>
                    <th className="py-2.5 pr-4 font-medium">
                      {uiLang === 'ru' ? 'Тренировок' : 'Sesiuni'}
                    </th>
                    <th className="py-2.5 pr-4 font-medium">
                      {uiLang === 'ru' ? 'Средний балл' : 'Scor mediu'}
                    </th>
                    <th className="py-2.5 font-medium">
                      {uiLang === 'ru' ? 'Прогресс' : 'Progres'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E6EC]">
                  {report.byYear.map((yr) => (
                    <tr key={yr.key}>
                      <td className="py-3 pr-4 font-semibold text-[#141923] tabular-nums whitespace-nowrap">
                        {formatAcademicYearShort(yr.key)}
                      </td>
                      <td className="py-3 pr-4 text-[#526071] whitespace-nowrap">
                        {yr.grades.map((g) => formatGradeShort(g, uiLang)).join(', ')}
                      </td>
                      <td className="py-3 pr-4 text-[#141923] tabular-nums">{yr.quizzesCount}</td>
                      <td className="py-3 pr-4 text-[#526071] tabular-nums">
                        {yr.sessionsCount} ({yr.totalMinutes} {uiLang === 'ru' ? 'мин' : 'min'})
                      </td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[#141923] tabular-nums">
                        {yr.averagePercent === null ? '—' : `${yr.averagePercent}%`}
                      </td>
                      <td className="py-3 w-36">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[#F0F2F5]">
                          <div
                            className={`h-full rounded-full ${
                              (yr.averagePercent ?? 0) >= 80
                                ? 'bg-[#1E6B52]'
                                : (yr.averagePercent ?? 0) >= 60
                                  ? 'bg-[#1E4E68]'
                                  : 'bg-[#B86A35]'
                            }`}
                            style={{
                              width: `${Math.max(yr.averagePercent ? 4 : 0, yr.averagePercent ?? 0)}%`,
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Успехи и неуспехи по темам */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#C6DFD2] bg-white p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#184E3A]">
            <CheckCircle2 className="h-4 w-4 text-[#1E6B52]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              {uiLang === 'ru' ? 'Успехи: закрытые темы' : 'Reușite: teme stăpânite'}
            </h2>
          </div>
          {report.masteredTopics.length === 0 ? (
            <p className="text-xs text-[#6E7C8E]">
              {uiLang === 'ru'
                ? 'Закрытые темы появятся после успешного разбора ошибок или тестов от 80%.'
                : 'Temele stăpânite vor apărea după rezolvarea erorilor sau teste cu ≥80%.'}
            </p>
          ) : (
            <ul className="divide-y divide-[#E2E6EC]">
              {report.masteredTopics.slice(0, 8).map((item) => (
                <li
                  key={`${item.subjectId}-${item.topicTitle}`}
                  className="flex items-start justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#141923]">{item.topicTitle}</p>
                    <p className="text-[#6E7C8E]">
                      {resolveSubjectShortTitle(item.subjectId, uiLang, ownerUid)} ·{' '}
                      {item.gradesSeen.map((g) => formatGradeShort(g, uiLang)).join(', ')} ·{' '}
                      {item.yearsSeen.map(formatAcademicYearShort).join(', ')}
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-[#1E6B52] whitespace-nowrap shrink-0 tabular-nums">
                    {item.latestQuizPercent !== null
                      ? `${item.latestQuizPercent}%`
                      : uiLang === 'ru'
                        ? 'Закрыто'
                        : 'Rezolvat'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-[#E5C9A8] bg-white p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#5C3409]">
            <AlertTriangle className="h-4 w-4 text-[#8F4F0E]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              {uiLang === 'ru'
                ? 'Неуспехи: повторяющиеся и сложные темы'
                : 'Puncte slabe: teme repetate și dificile'}
            </h2>
          </div>
          {report.strugglingTopics.length === 0 ? (
            <p className="text-xs text-[#6E7C8E]">
              {uiLang === 'ru'
                ? 'Открытых проблемных или повторяющихся тем сейчас нет.'
                : 'Nu există teme problematice sau repetitive în acest moment.'}
            </p>
          ) : (
            <ul className="divide-y divide-[#E2E6EC]">
              {report.strugglingTopics.slice(0, 8).map((item) => (
                <li
                  key={`${item.subjectId}-${item.topicTitle}`}
                  className="flex items-start justify-between gap-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#141923]">{item.topicTitle}</p>
                    <p className="text-[#6E7C8E]">
                      {resolveSubjectShortTitle(item.subjectId, uiLang, ownerUid)} ·{' '}
                      {item.gradesSeen.map((g) => formatGradeShort(g, uiLang)).join(', ')} ·{' '}
                      {item.yearsSeen.map(formatAcademicYearShort).join(', ')}
                    </p>
                  </div>
                  <div className="text-right whitespace-nowrap shrink-0">
                    <p className="font-medium text-[#8C4A1C]">
                      {item.status === 'repeating'
                        ? uiLang === 'ru'
                          ? 'Повторяется'
                          : 'Se repetă'
                        : uiLang === 'ru'
                          ? 'Нужен разбор'
                          : 'De reluat'}
                    </p>
                    {item.unresolvedErrors > 0 && (
                      <p className="text-[11px] text-[#6E7C8E] tabular-nums">
                        {uiLang === 'ru' ? 'ошибок:' : 'erori:'} {item.unresolvedErrors}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Краткий журнал сводок тестов */}
      {filteredAttempts.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-[#E2E6EC] bg-white">
          <div className="border-b border-[#E2E6EC] px-6 py-3.5 text-xs font-medium text-[#6E7C8E]">
            {uiLang === 'ru'
              ? 'Краткие сводки тестов (сохраняются даже после удаления старых PDF)'
              : 'Rezumate scurte ale testelor (se păstrează chiar și după ștergerea PDF-urilor vechi)'}
          </div>
          <div className="divide-y divide-[#E2E6EC]">
            {filteredAttempts.slice(0, 20).map((att) => (
              <div
                key={att.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-sm font-semibold text-[#141923]">{att.topicTitle}</p>
                  <p className="text-[#6E7C8E] tabular-nums">
                    {formatAcademicYearShort(att.academicYear)} ·{' '}
                    {formatGradeShort(att.grade, uiLang)} ·{' '}
                    {resolveSubjectShortTitle(att.subjectId, uiLang, ownerUid)} ·{' '}
                    {att.completedAt.slice(0, 10)}
                  </p>
                  {att.weakTopics.length > 0 && (
                    <p className="text-[#8C4A1C]">
                      {uiLang === 'ru' ? 'Слабые темы:' : 'Teme slabe:'}{' '}
                      {att.weakTopics.slice(0, 3).join(', ')}
                    </p>
                  )}
                </div>
                <div className="text-right font-mono tabular-nums whitespace-nowrap shrink-0">
                  <p className="text-sm font-semibold text-[#141923]">
                    {att.correctCount}/{att.totalQuestions}
                  </p>
                  <p
                    className={`text-xs font-medium ${
                      att.percentage >= 80
                        ? 'text-[#1E6B52]'
                        : att.percentage >= 60
                          ? 'text-[#1E4E68]'
                          : 'text-[#8C4A1C]'
                    }`}
                  >
                    {att.percentage}%
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
