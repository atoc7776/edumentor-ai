import type { ErrorCategory, ErrorRecord } from '@/src/modules/errorAnalysis';
import type { UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import type {
  GradedQuestionResult,
  QuizAnswerValue,
  QuizDefinition,
  QuizQuestion,
} from './types';

function normalizeAnswerText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ș/g, 's')
    .replace(/ş/g, 's')
    .replace(/ț/g, 't')
    .replace(/ţ/g, 't')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createErrorId(): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `err_${window.crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `err_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordMatchesText(normalizedAnswer: string, keyword: string): boolean {
  const normKeyword = normalizeAnswerText(keyword);
  if (!normKeyword) return false;
  if (normalizedAnswer === normKeyword) return true;
  if (normKeyword.includes(' ')) {
    return normalizedAnswer.includes(normKeyword);
  }
  // Для коротких слов и годов (например, "1859" или "un") проверяем точную границу слова
  const boundaryRe = new RegExp(`(?:^|\\s)${escapeRegExp(normKeyword)}(?:$|\\s)`);
  if (boundaryRe.test(normalizedAnswer)) return true;
  // Для румынских слов >= 5 символов допускаем совпадение по корню/основе (например, окончания)
  if (normKeyword.length >= 5) {
    const stem = normKeyword.slice(0, normKeyword.length - 1);
    return normalizedAnswer.includes(stem);
  }
  return false;
}

export function gradeQuizQuestion(
  question: QuizQuestion,
  answer: QuizAnswerValue | undefined,
  uiLang: UiLanguage = 'ro',
): GradedQuestionResult {
  const category: ErrorCategory = question.category ?? 'comprehension';
  const explanationRo = question.explanation || 'Verifică din nou fragmentul din manual.';
  const explanationRu =
    question.explanationRu || 'Проверьте соответствующий фрагмент учебника.';
  const noAnswer = uiLang === 'ru' ? 'Без ответа' : 'Fără răspuns';
  const trueLabel = uiLang === 'ru' ? 'Верно' : 'Adevărat';
  const falseLabel = uiLang === 'ru' ? 'Неверно' : 'Fals';

  if (question.type === 'true_false') {
    const expectedBool =
      typeof question.correctBoolean === 'boolean'
        ? question.correctBoolean
        : question.correctOptionIndex === 0;
    const selectedBool =
      typeof answer?.booleanValue === 'boolean'
        ? answer.booleanValue
        : typeof answer?.optionIndex === 'number'
          ? answer.optionIndex === 0
          : null;

    const isCorrect = selectedBool !== null && selectedBool === expectedBool;
    return {
      questionId: question.id,
      isCorrect,
      studentAnswerDisplay:
        selectedBool === null ? noAnswer : selectedBool ? trueLabel : falseLabel,
      expectedAnswerDisplay: expectedBool ? trueLabel : falseLabel,
      matchedKeywords: [],
      explanationRo,
      explanationRu,
      category,
      topicTitle: question.topicTitle,
      sourcePage: question.sourcePage,
    };
  }

  if (question.type === 'short_answer') {
    const rawStudent = (answer?.textValue ?? '').trim();
    const normStudent = normalizeAnswerText(rawStudent);
    const expectedAnswer = (question.expectedAnswer ?? '').trim();
    const normExpected = normalizeAnswerText(expectedAnswer);
    const keywords = (question.acceptedKeywords ?? []).filter((k) => k.trim().length > 0);
    const required = Math.max(
      1,
      Math.min(keywords.length || 1, question.minKeywordsRequired ?? 1),
    );

    const matchedKeywords = keywords.filter((kw) => keywordMatchesText(normStudent, kw));
    const exactMatch = normExpected.length > 0 && normStudent === normExpected;
    const containsExpected =
      normExpected.length >= 3 && keywordMatchesText(normStudent, expectedAnswer);
    const isCorrect =
      normStudent.length > 0 && (exactMatch || containsExpected || matchedKeywords.length >= required);

    return {
      questionId: question.id,
      isCorrect,
      studentAnswerDisplay: rawStudent || noAnswer,
      expectedAnswerDisplay: expectedAnswer || keywords.join(', '),
      matchedKeywords,
      explanationRo,
      explanationRu,
      category,
      topicTitle: question.topicTitle,
      sourcePage: question.sourcePage,
    };
  }

  // multiple_choice (exact option index match)
  const selectedIndex =
    typeof answer?.optionIndex === 'number' && Number.isInteger(answer.optionIndex)
      ? answer.optionIndex
      : null;
  const isCorrect = selectedIndex !== null && selectedIndex === question.correctOptionIndex;

  return {
    questionId: question.id,
    isCorrect,
    studentAnswerDisplay:
      selectedIndex !== null && question.options[selectedIndex]
        ? question.options[selectedIndex]
        : noAnswer,
    expectedAnswerDisplay: question.options[question.correctOptionIndex] ?? '—',
    matchedKeywords: [],
    explanationRo,
    explanationRu,
    category,
    topicTitle: question.topicTitle,
    sourcePage: question.sourcePage,
  };
}

export interface QuizGradingSummary {
  correctCount: number;
  totalQuestions: number;
  accuracyPercent: number;
  results: GradedQuestionResult[];
  errorRecords: ErrorRecord[];
}

/**
 * Детерминированная проверка всего мини-теста в коде (без LLM-судейства).
 * Для каждого неверного ответа формируется запись ErrorRecord (noteRo + noteRu).
 */
export function gradeQuiz(
  quiz: QuizDefinition,
  answers: Record<string, QuizAnswerValue>,
  profileId: string,
  uiLang: UiLanguage = 'ro',
): QuizGradingSummary {
  const now = new Date().toISOString();
  const results = quiz.questions.map((question) =>
    gradeQuizQuestion(question, answers[question.id], uiLang),
  );
  const correctCount = results.filter((res) => res.isCorrect).length;
  const totalQuestions = quiz.questions.length;
  const accuracyPercent =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const errorRecords: ErrorRecord[] = [];
  for (let i = 0; i < quiz.questions.length; i += 1) {
    const question = quiz.questions[i];
    const result = results[i];
    if (result.isCorrect) continue;

    const noteRo = `Răspunsul tău: ${result.studentAnswerDisplay}. Corect: ${result.expectedAnswerDisplay}. ${result.explanationRo}`.slice(
      0,
      BLUEPRINT_LIMITS.errorNoteMax,
    );
    const noteRu = `Ответ ученика: ${result.studentAnswerDisplay}. Верно: ${result.expectedAnswerDisplay}. ${result.explanationRu}`.slice(
      0,
      BLUEPRINT_LIMITS.errorNoteMax,
    );

    errorRecords.push({
      id: createErrorId(),
      profileId,
      subjectId: quiz.subjectId,
      grade: quiz.grade,
      topicTitle: (result.topicTitle || quiz.title).slice(0, BLUEPRINT_LIMITS.topicTitleMax),
      questionSummary: question.prompt.slice(0, BLUEPRINT_LIMITS.questionSummaryMax),
      category: result.category,
      noteRo,
      noteRu,
      resolved: false,
      createdAt: now,
    });
  }

  return {
    correctCount,
    totalQuestions,
    accuracyPercent,
    results,
    errorRecords,
  };
}
