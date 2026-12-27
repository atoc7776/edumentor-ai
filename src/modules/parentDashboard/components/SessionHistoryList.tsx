import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  XCircle,
} from 'lucide-react';
import {
  deduplicateTopicLabel,
  formatSessionChecksSummary,
  sanitizeSessionChecks,
  type CheckVerdict,
  type StudySessionRecord,
} from '@/src/modules/progress';
import { resolveSubjectShortTitle } from '@/src/modules/textbookBase';
import {
  formatGradeShort,
  getSessionKindLabel,
} from '@/src/shared/i18n';
import type { GradeLevel, UiLanguage } from '@/src/shared/types';

interface SessionHistoryListProps {
  sessions: StudySessionRecord[];
  uiLang: UiLanguage;
  ownerUid: string | null;
  fallbackGrade: GradeLevel;
  minUnit: string;
}

function getVerdictMeta(
  verdict: CheckVerdict,
  uiLang: UiLanguage,
): { label: string; badgeClass: string; Icon: typeof CheckCircle2 } {
  if (verdict === 'correct') {
    return {
      label: uiLang === 'ru' ? 'Верно' : 'Corect',
      badgeClass: 'border-[#1E6B4F]/25 bg-[#EDF7F3] text-[#124532]',
      Icon: CheckCircle2,
    };
  }
  if (verdict === 'partial') {
    return {
      label: uiLang === 'ru' ? 'Частично' : 'Parțial',
      badgeClass: 'border-[#E5C9A8] bg-[#FAF3EA] text-[#8F4F0E]',
      Icon: AlertCircle,
    };
  }
  return {
    label: uiLang === 'ru' ? 'Неверно' : 'Incorect',
    badgeClass: 'border-[#9F2B2B]/25 bg-[#FBEFEF] text-[#9F2B2B]',
    Icon: XCircle,
  };
}

function getSummaryToneClass(tone: 'neutral' | 'positive' | 'mixed' | 'attention'): string {
  if (tone === 'positive') return 'text-[#1E6B4F]';
  if (tone === 'mixed') return 'text-[#8F4F0E]';
  if (tone === 'attention') return 'text-[#9F2B2B]';
  return 'text-[#6E7C8E]';
}

function formatCheckTime(iso: string): string {
  if (!iso || iso.length < 16) return '';
  const timeMatch = /T(\d{2}:\d{2})/.exec(iso);
  return timeMatch ? timeMatch[1] : '';
}

export function SessionHistoryList({
  sessions,
  uiLang,
  ownerUid,
  fallbackGrade,
  minUnit,
}: SessionHistoryListProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="divide-y divide-[#E2E6EC] rounded-2xl border border-[#E2E6EC] bg-white">
      {sessions.map((item) => {
        const cleanTopic = deduplicateTopicLabel(item.topicTitle);
        const safeChecks = sanitizeSessionChecks(item.checks, item.completedAt);
        const summary = formatSessionChecksSummary(
          {
            kind: item.kind,
            checks: safeChecks,
            scoreCorrect: item.scoreCorrect,
            scoreTotal: item.scoreTotal,
          },
          uiLang,
        );
        const isExpanded = expandedId === item.id;
        const subjectShort = resolveSubjectShortTitle(item.subjectId, uiLang, ownerUid);
        const gradeLabel = formatGradeShort(item.grade ?? fallbackGrade, uiLang);
        const dateLabel = item.completedAt.slice(0, 10);

        return (
          <div key={item.id} className="transition-colors">
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => setExpandedId(isExpanded ? null : item.id)}
              className="flex w-full flex-wrap items-center justify-between gap-3 px-6 py-4 text-left transition-colors hover:bg-[#F6F7F9]"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-sm font-semibold text-[#141923]">{cleanTopic}</p>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E7C8E] tabular-nums">
                  <span>{getSessionKindLabel(item.kind, uiLang)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{subjectShort}</span>
                  <span aria-hidden="true">·</span>
                  <span>{gradeLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{dateLabel}</span>
                </p>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right">
                  <p className={`text-xs font-semibold tabular-nums ${getSummaryToneClass(summary.tone)}`}>
                    {summary.text}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6E7C8E] tabular-nums">
                    {item.durationMinutes} {minUnit}
                  </p>
                </div>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2E6EC] bg-white text-[#526071]">
                  {isExpanded ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </span>
              </div>
            </button>

            {isExpanded && (
              <div className="border-t border-[#E2E6EC] bg-[#FAFBFC] px-6 py-4">
                {safeChecks.length === 0 ? (
                  <p className="text-xs leading-relaxed text-[#6E7C8E]">
                    {uiLang === 'ru'
                      ? 'Подробный разбор не сохранялся (запись создана до включения протокола мини-проверок).'
                      : 'Analiza detaliată nu a fost salvată (înregistrare creată înainte de activarea protocolului de verificări).'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-[#526071]">
                      {uiLang === 'ru'
                        ? `Протокол проверок (${safeChecks.length})`
                        : `Protocolul verificărilor (${safeChecks.length})`}
                    </p>
                    <ol className="space-y-3">
                      {safeChecks.map((check, idx) => {
                        const verdictMeta = getVerdictMeta(check.verdict, uiLang);
                        const VerdictIcon = verdictMeta.Icon;
                        const timeText = formatCheckTime(check.timestamp);
                        return (
                          <li
                            key={`${item.id}-chk-${idx}`}
                            className="space-y-2 rounded-xl border border-[#E2E6EC] bg-white p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="min-w-0 flex-1 text-xs font-semibold leading-relaxed text-[#141923]">
                                <span className="mr-1.5 text-[#6E7C8E] tabular-nums">{idx + 1}.</span>
                                {check.question}
                              </p>
                              <div className="flex items-center gap-2 shrink-0">
                                {timeText && (
                                  <span className="text-[11px] text-[#8A94A3] tabular-nums">
                                    {timeText}
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${verdictMeta.badgeClass}`}
                                >
                                  <VerdictIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                  {verdictMeta.label}
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-2 border-t border-[#F0F2F5] pt-2 text-xs sm:grid-cols-2">
                              <div>
                                <p className="text-[11px] font-medium text-[#6E7C8E]">
                                  {uiLang === 'ru' ? 'Ответ ребёнка' : 'Răspunsul copilului'}
                                </p>
                                <p className="mt-0.5 whitespace-pre-line text-[#141923]">
                                  {check.childAnswer}
                                </p>
                              </div>
                              <div>
                                <p className="text-[11px] font-medium text-[#6E7C8E]">
                                  {uiLang === 'ru' ? 'Разбор репетитора' : 'Feedbackul meditatorului'}
                                </p>
                                <p className="mt-0.5 whitespace-pre-line leading-relaxed text-[#526071]">
                                  {check.feedback || '—'}
                                </p>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
