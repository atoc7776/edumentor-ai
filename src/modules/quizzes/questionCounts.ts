import type { GradeLevel } from '@/src/shared/types';

export type QuizQuestionCount = 5 | 7 | 10 | 15 | 20;

export const PRIMARY_QUESTION_COUNTS: readonly QuizQuestionCount[] = [5, 7, 10];
export const MIDDLE_HIGH_QUESTION_COUNTS: readonly QuizQuestionCount[] = [10, 15, 20];

export function getAllowedQuestionCounts(grade: GradeLevel): readonly QuizQuestionCount[] {
  return grade <= 4 ? PRIMARY_QUESTION_COUNTS : MIDDLE_HIGH_QUESTION_COUNTS;
}

export function getDefaultQuestionCountForGrade(grade: GradeLevel): QuizQuestionCount {
  return grade <= 4 ? 7 : 10;
}

export function clampQuestionCountForGrade(
  count: number,
  grade: GradeLevel,
): QuizQuestionCount {
  const allowed = getAllowedQuestionCounts(grade);
  if (!Number.isFinite(count)) {
    return getDefaultQuestionCountForGrade(grade);
  }
  const rounded = Math.round(count);
  if (allowed.includes(rounded as QuizQuestionCount)) {
    return rounded as QuizQuestionCount;
  }
  let best = allowed[0];
  let minDiff = Math.abs(rounded - best);
  for (let i = 1; i < allowed.length; i += 1) {
    const candidate = allowed[i];
    const diff = Math.abs(rounded - candidate);
    if (diff < minDiff) {
      best = candidate;
      minDiff = diff;
    }
  }
  return best;
}

export function formatAllowedCountsList(grade: GradeLevel, lang: 'ru' | 'ro'): string {
  const allowed = getAllowedQuestionCounts(grade);
  const conj = lang === 'ru' ? 'или' : 'sau';
  return `${allowed.slice(0, -1).join(', ')} ${conj} ${allowed[allowed.length - 1]}`;
}
