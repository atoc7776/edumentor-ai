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
  pendingImportDraft: `${STORAGE_PREFIX}textbook.pendingDraft`,
  tutorSessions: `${STORAGE_PREFIX}tutor.sessions`,
  quizDefinitions: `${STORAGE_PREFIX}quizzes.definitions`,
  quizAttempts: `${STORAGE_PREFIX}quizzes.attempts`,
  errorRecords: `${STORAGE_PREFIX}errors.records`,
  studySessions: `${STORAGE_PREFIX}progress.sessions`,
  parentReviewNotes: `${STORAGE_PREFIX}parent.reviewNotes`,
  customSubjects: `${STORAGE_PREFIX}subjects.custom`,
  uiLang: `${STORAGE_PREFIX}ui.lang`,
} as const;

const CACHE_AND_DRAFT_KEYS: readonly string[] = [
  STORAGE_KEYS.profiles,
  STORAGE_KEYS.activeProfileId,
  STORAGE_KEYS.textbookUnits,
  STORAGE_KEYS.lessons,
  STORAGE_KEYS.textbooks,
  STORAGE_KEYS.textbookChunks,
  STORAGE_KEYS.pendingImportDraft,
  STORAGE_KEYS.tutorSessions,
  STORAGE_KEYS.quizDefinitions,
  STORAGE_KEYS.quizAttempts,
  STORAGE_KEYS.errorRecords,
  STORAGE_KEYS.studySessions,
  STORAGE_KEYS.parentReviewNotes,
  STORAGE_KEYS.customSubjects,
];

const STUDENT_SCOPED_LIST_KEYS: readonly string[] = [
  STORAGE_KEYS.tutorSessions,
  STORAGE_KEYS.quizAttempts,
  STORAGE_KEYS.errorRecords,
  STORAGE_KEYS.studySessions,
];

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

function clearPrefixedSessionStorage(): void {
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        keysToDelete.push(key);
      }
    }
    keysToDelete.forEach((key) => window.sessionStorage.removeItem(key));
  } catch {
    // Ignore sessionStorage access errors.
  }
}

/**
 * Удаляет локальные записи (сессии, попытки тестов, ошибки, диалоги репетитора)
 * только для указанного профиля ученика, не затрагивая остальных детей и учебники.
 */
export function purgeLocalStudentRecords(studentId: string): void {
  if (!studentId) return;
  for (const key of STUDENT_SCOPED_LIST_KEYS) {
    const list = readStorage<Array<Record<string, unknown>>>(key, []);
    if (!Array.isArray(list)) continue;
    const filtered = list.filter(
      (item) => item?.profileId !== studentId && item?.studentId !== studentId,
    );
    if (filtered.length !== list.length) {
      writeStorage(key, filtered);
    }
  }
}

/**
 * Очищает только локальный кэш и черновики EduMentor (включая sessionStorage),
 * сохраняя авторизацию Firebase Auth, язык интерфейса и локальный PIN родителя.
 */
export function clearEduMentorCacheAndDrafts(): void {
  for (const key of CACHE_AND_DRAFT_KEYS) {
    removeStorage(key);
  }
  clearPrefixedSessionStorage();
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
  clearPrefixedSessionStorage();
}
