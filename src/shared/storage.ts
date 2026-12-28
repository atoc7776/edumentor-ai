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

export const LEGACY_TEXTBOOK_DRAFT_KEYS: readonly string[] = [
  STORAGE_KEYS.textbookUnits,
  STORAGE_KEYS.lessons,
  STORAGE_KEYS.textbooks,
  STORAGE_KEYS.textbookChunks,
  STORAGE_KEYS.pendingImportDraft,
];

const LEGACY_KEY_PATTERN = /textbook|draft|chunk/i;

const CACHE_AND_DRAFT_KEYS: readonly string[] = [
  ...LEGACY_TEXTBOOK_DRAFT_KEYS,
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
 * Одноразовая/идемпотентная очистка устаревших ключей импорта учебников и черновиков
 * из localStorage и sessionStorage при старте приложения.
 * НЕ затрагивает авторизацию родителя, PIN-коды, профили детей, историю занятий,
 * тесты, ошибки, кастомные предметы, язык интерфейса, состояние навигации и IndexedDB Firebase.
 */
export function purgeLegacyTextbookAndDraftStorage(): {
  removedLocalKeys: string[];
  removedSessionKeys: string[];
} {
  const removedLocalKeys: string[] = [];
  const removedSessionKeys: string[] = [];

  if (typeof window === 'undefined') {
    return { removedLocalKeys, removedSessionKeys };
  }

  try {
    const localToRemove = new Set<string>(LEGACY_TEXTBOOK_DRAFT_KEYS);
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX) && LEGACY_KEY_PATTERN.test(key)) {
        localToRemove.add(key);
      }
    }
    localToRemove.forEach((key) => {
      if (window.localStorage.getItem(key) !== null) {
        window.localStorage.removeItem(key);
        removedLocalKeys.push(key);
      }
    });
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }

  try {
    const sessionToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX) && LEGACY_KEY_PATTERN.test(key)) {
        sessionToRemove.push(key);
      }
    }
    sessionToRemove.forEach((key) => {
      window.sessionStorage.removeItem(key);
      removedSessionKeys.push(key);
    });
  } catch {
    // Ignore sessionStorage access errors.
  }

  return { removedLocalKeys, removedSessionKeys };
}

/**
 * Удаляет локальные записи (сессии, попытки тестов, ошибки, диалоги репетитора)
 * только для указанного профиля ученика, не затрагивая остальных детей.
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
 * сохраняя авторизацию Firebase Auth, профили детей, язык интерфейса и локальный PIN родителя.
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
