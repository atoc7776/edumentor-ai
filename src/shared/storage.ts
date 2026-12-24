const STORAGE_PREFIX = 'edumentor.v1.';

export const STORAGE_KEYS = {
  testMode: `${STORAGE_PREFIX}auth.testMode`,
  parentPin: `${STORAGE_PREFIX}auth.parentPin`,
  profiles: `${STORAGE_PREFIX}profiles.list`,
  activeProfileId: `${STORAGE_PREFIX}profiles.activeId`,
  textbookUnits: `${STORAGE_PREFIX}textbook.units`,
  lessons: `${STORAGE_PREFIX}textbook.lessons`,
  textbooks: `${STORAGE_PREFIX}textbooks.list`,
  textbookChunks: `${STORAGE_PREFIX}textbookChunks.list`,
  tutorSessions: `${STORAGE_PREFIX}tutor.sessions`,
  quizDefinitions: `${STORAGE_PREFIX}quizzes.definitions`,
  quizAttempts: `${STORAGE_PREFIX}quizzes.attempts`,
  errorRecords: `${STORAGE_PREFIX}errors.records`,
  studySessions: `${STORAGE_PREFIX}progress.sessions`,
  parentReviewNotes: `${STORAGE_PREFIX}parent.reviewNotes`,
  customSubjects: `${STORAGE_PREFIX}subjects.custom`,
  uiLang: `${STORAGE_PREFIX}ui.lang`,
} as const;

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

export function clearAllEduMentorStorage(): void {
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        keysToDelete.push(key);
      }
    }
    keysToDelete.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors.
  }
}
