import type { UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import type { CheckVerdict, SessionCheckRecord, StudySessionRecord } from './types';

function clampString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function normalizeCheckVerdict(value: unknown): CheckVerdict {
  if (value === 'correct' || value === 'partial' || value === 'incorrect') {
    return value;
  }
  return 'partial';
}

export function sanitizeSessionCheck(
  raw: unknown,
  fallbackTimestamp?: string,
): SessionCheckRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const question = clampString(obj.question, BLUEPRINT_LIMITS.checkQuestionMax);
  const childAnswer = clampString(obj.childAnswer, BLUEPRINT_LIMITS.checkChildAnswerMax);
  const feedback = clampString(obj.feedback, BLUEPRINT_LIMITS.checkFeedbackMax);

  if (!question && !childAnswer && !feedback) return null;

  const rawTs = typeof obj.timestamp === 'string' && obj.timestamp.trim()
    ? obj.timestamp.trim()
    : fallbackTimestamp ?? new Date().toISOString();

  return {
    question: question || '—',
    childAnswer: childAnswer || '—',
    verdict: normalizeCheckVerdict(obj.verdict),
    feedback,
    timestamp: rawTs.slice(0, 40),
  };
}

export function sanitizeSessionChecks(
  raw: unknown,
  fallbackTimestamp?: string,
): SessionCheckRecord[] {
  if (!Array.isArray(raw)) return [];
  const result: SessionCheckRecord[] = [];
  for (let i = 0; i < raw.length && result.length < BLUEPRINT_LIMITS.sessionChecksMax; i += 1) {
    const clean = sanitizeSessionCheck(raw[i], fallbackTimestamp);
    if (clean) result.push(clean);
  }
  return result;
}

export function computeChecksTotals(checks: SessionCheckRecord[] | undefined): {
  correct: number;
  partial: number;
  incorrect: number;
  total: number;
} {
  if (!Array.isArray(checks) || checks.length === 0) {
    return { correct: 0, partial: 0, incorrect: 0, total: 0 };
  }
  let correct = 0;
  let partial = 0;
  let incorrect = 0;
  for (const item of checks) {
    if (item.verdict === 'correct') correct += 1;
    else if (item.verdict === 'partial') partial += 1;
    else incorrect += 1;
  }
  return { correct, partial, incorrect, total: checks.length };
}

/**
 * Removes accidental duplicate topic labels such as
 * "Потсдамская конференция, Потсдамская конференция" or "Тема · Тема".
 */
export function deduplicateTopicLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '—';

  for (const sep of [', ', ' · ', ' — ', ' - ', '; ', ' / ']) {
    if (trimmed.includes(sep)) {
      const parts = trimmed
        .split(sep)
        .map((p) => p.trim())
        .filter(Boolean);
      const unique: string[] = [];
      for (const part of parts) {
        const lower = part.toLowerCase();
        if (!unique.some((existing) => existing.toLowerCase() === lower)) {
          unique.push(part);
        }
      }
      if (unique.length < parts.length && unique.length > 0) {
        return unique.join(sep);
      }
    }
  }
  return trimmed;
}

export function formatSessionChecksSummary(
  record: Pick<StudySessionRecord, 'kind' | 'checks' | 'scoreCorrect' | 'scoreTotal'>,
  uiLang: UiLanguage,
): { text: string; hasDetails: boolean; tone: 'neutral' | 'positive' | 'mixed' | 'attention' } {
  const checks = Array.isArray(record.checks) ? record.checks : [];
  if (checks.length === 0) {
    if (
      typeof record.scoreCorrect === 'number' &&
      typeof record.scoreTotal === 'number' &&
      record.scoreTotal > 0
    ) {
      const ratio = record.scoreCorrect / record.scoreTotal;
      return {
        text:
          uiLang === 'ru'
            ? `${record.kind === 'quiz' ? 'Тест' : 'Мини-проверок'}: ${record.scoreCorrect}/${record.scoreTotal} верно`
            : `${record.kind === 'quiz' ? 'Test' : 'Mini-verificări'}: ${record.scoreCorrect}/${record.scoreTotal} corecte`,
        hasDetails: false,
        tone: ratio >= 0.8 ? 'positive' : ratio >= 0.5 ? 'mixed' : 'attention',
      };
    }
    return {
      text:
        uiLang === 'ru'
          ? 'Подробный разбор не сохранялся'
          : 'Analiza detaliată nu a fost salvată',
      hasDetails: false,
      tone: 'neutral',
    };
  }

  const totals = computeChecksTotals(checks);
  const label =
    record.kind === 'quiz'
      ? uiLang === 'ru'
        ? 'Тест'
        : 'Test'
      : uiLang === 'ru'
        ? 'Мини-проверок'
        : 'Mini-verificări';

  const partialSuffix =
    totals.partial > 0
      ? uiLang === 'ru'
        ? `, ${totals.partial} част.`
        : `, ${totals.partial} parț.`
      : '';

  const text =
    uiLang === 'ru'
      ? `${label}: ${totals.correct}/${totals.total} верно${partialSuffix}`
      : `${label}: ${totals.correct}/${totals.total} corecte${partialSuffix}`;

  const ratio = totals.total > 0 ? totals.correct / totals.total : 0;
  const tone = ratio >= 0.8 ? 'positive' : ratio >= 0.5 || totals.partial > 0 ? 'mixed' : 'attention';

  return { text, hasDetails: true, tone };
}

/**
 * Deterministic fallback when a tutor reply clearly evaluates a student's
 * answer to a previous mini-check question, without any extra AI API call.
 */
export function extractFallbackMiniCheck(params: {
  previousMentorText: string;
  studentAnswer: string;
  mentorReplyText: string;
  timestamp: string;
}): SessionCheckRecord | null {
  const prev = params.previousMentorText.trim();
  const reply = params.mentorReplyText.trim();
  const child = params.studentAnswer.trim();
  if (!prev || !reply || !child) return null;

  // Must look like previous mentor message ended with a question
  const questionMatches = prev.match(/[^.!?\n]*\?/g);
  if (!questionMatches || questionMatches.length === 0) return null;
  const lastQuestion = questionMatches[questionMatches.length - 1].trim();
  if (lastQuestion.length < 8) return null;

  const lower = reply.toLowerCase();
  const partialMatch =
    /^(?:частично|не\s+совсем|почти\s+верно|близко|отчасти|parțial|nu\s+chiar|aproape\s+corect|pe\s+aproape)/i.test(
      lower,
    );
  const incorrectMatch =
    /^(?:неверно|неправильно|к\s+сожалению,\s+нет|нет,|incorect|greșit|nu\s+este\s+corect|din\s+păcate,\s+nu)/i.test(
      lower,
    );
  const correctMatch =
    /^(?:верно|правильно|отлично|точно|да,\s+верно|молодец|corect|excelent|exact|foarte\s+bine|bravo|așa\s+este)/i.test(
      lower,
    );

  let verdict: CheckVerdict | null = null;
  if (partialMatch) verdict = 'partial';
  else if (incorrectMatch) verdict = 'incorrect';
  else if (correctMatch) verdict = 'correct';

  if (!verdict) return null;

  return sanitizeSessionCheck(
    {
      question: lastQuestion,
      childAnswer: child,
      verdict,
      feedback: reply,
      timestamp: params.timestamp,
    },
    params.timestamp,
  );
}
