import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { SubjectId } from '@/src/shared/types';
import type { QuizAttempt, QuizDefinition } from './types';

export function listQuizDefinitions(subjectId?: SubjectId): QuizDefinition[] {
  const definitions = readStorage<QuizDefinition[]>(STORAGE_KEYS.quizDefinitions, []);
  if (!subjectId) return definitions;
  return definitions.filter((item) => item.subjectId === subjectId);
}

export function listQuizAttempts(profileId?: string): QuizAttempt[] {
  const attempts = readStorage<QuizAttempt[]>(STORAGE_KEYS.quizAttempts, []);
  if (!profileId) return attempts;
  return attempts.filter((item) => item.profileId === profileId);
}

export function saveQuizDefinitions(definitions: QuizDefinition[]): void {
  writeStorage(STORAGE_KEYS.quizDefinitions, definitions);
}

export function saveQuizAttempts(attempts: QuizAttempt[]): void {
  writeStorage(STORAGE_KEYS.quizAttempts, attempts);
}
