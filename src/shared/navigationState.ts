import type {
  AppRole,
  ParentSectionId,
  StudentTabId,
  SubjectId,
} from './types';
import { isValidSubjectId } from './validation';

const NAV_SESSION_KEY = 'edumentor_nav_state_v1';
const PARENT_UNLOCK_KEY = 'edumentor_parent_unlock_v1';

/** 30 minutes of inactivity before parent PIN/session re-lock */
export const PARENT_SESSION_TIMEOUT_MS = 30 * 60 * 1000;

const VALID_ROLES: readonly AppRole[] = ['entry', 'student', 'parent'];
const VALID_STUDENT_TABS: readonly StudentTabId[] = [
  'home',
  'tutor',
  'quizzes',
  'errors',
  'progress',
];
const VALID_PARENT_SECTIONS: readonly ParentSectionId[] = [
  'overview',
  'textbook_base',
  'yearly_progress',
  'quizzes',
  'history',
  'problem_topics',
  'recommendations',
  'settings',
];

const HISTORY_MARKER = '__edumentorNav';

export interface PersistedNavState {
  role: AppRole;
  studentTab: StudentTabId;
  parentSection: ParentSectionId;
  selectedSubjectId: SubjectId;
  activeProfileId: string | null;
  parentSelectedProfileId: string | null;
  isDemoMode: boolean;
  savedAt: number;
}

export type NavHistoryWriteMode = 'push' | 'replace' | 'storage-only';

interface ParentUnlockRecord {
  parentUid: string;
  unlockedAt: number;
  lastActivityAt: number;
}

function getSessionStorageSafe(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isValidRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (VALID_ROLES as readonly string[]).includes(value);
}

function isValidStudentTab(value: unknown): value is StudentTabId {
  return typeof value === 'string' && (VALID_STUDENT_TABS as readonly string[]).includes(value);
}

function isValidParentSection(value: unknown): value is ParentSectionId {
  return typeof value === 'string' && (VALID_PARENT_SECTIONS as readonly string[]).includes(value);
}

function sanitizeOptionalId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return null;
  return /^[a-zA-Z0-9_-]+$/.test(trimmed) ? trimmed : null;
}

export function sanitizeNavState(raw: unknown): Partial<PersistedNavState> | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as Record<string, unknown>;
  const result: Partial<PersistedNavState> = {};
  let hasKnownField = false;

  if (isValidRole(parsed.role)) {
    result.role = parsed.role;
    hasKnownField = true;
  }
  if (isValidStudentTab(parsed.studentTab)) {
    result.studentTab = parsed.studentTab;
    hasKnownField = true;
  }
  if (isValidParentSection(parsed.parentSection)) {
    result.parentSection = parsed.parentSection;
    hasKnownField = true;
  }
  if (isValidSubjectId(parsed.selectedSubjectId)) {
    result.selectedSubjectId = parsed.selectedSubjectId;
    hasKnownField = true;
  }
  if ('activeProfileId' in parsed) {
    result.activeProfileId = sanitizeOptionalId(parsed.activeProfileId);
  }
  if ('parentSelectedProfileId' in parsed) {
    result.parentSelectedProfileId = sanitizeOptionalId(parsed.parentSelectedProfileId);
  }
  if (typeof parsed.isDemoMode === 'boolean') {
    result.isDemoMode = parsed.isDemoMode;
    hasKnownField = true;
  }
  if (typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt)) {
    result.savedAt = parsed.savedAt;
  }
  return hasKnownField ? result : null;
}

export function getNavRouteKey(
  state: Pick<
    PersistedNavState,
    'role' | 'studentTab' | 'parentSection' | 'activeProfileId' | 'parentSelectedProfileId' | 'isDemoMode'
  >,
): string {
  const mode = state.isDemoMode ? 'demo' : 'live';
  if (state.role === 'parent') {
    return `${mode}|parent|${state.parentSection}|${state.parentSelectedProfileId ?? ''}`;
  }
  if (state.role === 'student') {
    return `${mode}|student|${state.studentTab}|${state.activeProfileId ?? ''}`;
  }
  return `${mode}|entry||`;
}

export function parseNavHash(hashRaw: string): Partial<PersistedNavState> | null {
  const withoutHash = hashRaw.replace(/^#\/?/, '').trim();
  if (!withoutHash) return null;

  const [pathPart, queryPart = ''] = withoutHash.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const params = new URLSearchParams(queryPart);
  const profileParam = sanitizeOptionalId(params.get('p'));
  const subjectRaw = params.get('s');
  const subjectParam = subjectRaw && isValidSubjectId(subjectRaw) ? subjectRaw : undefined;

  const first = parts[0];
  const second = parts[1];

  if (first === 'entry') {
    return {
      role: 'entry',
      isDemoMode: false,
      ...(profileParam ? { activeProfileId: profileParam } : {}),
    };
  }

  if (first === 'demo') {
    if (isValidParentSection(second)) {
      return { role: 'parent', parentSection: second, isDemoMode: true };
    }
    if (isValidStudentTab(second)) {
      return {
        role: 'student',
        studentTab: second,
        isDemoMode: true,
        ...(subjectParam ? { selectedSubjectId: subjectParam } : {}),
      };
    }
    return { role: 'student', studentTab: 'home', isDemoMode: true };
  }

  if (first === 'parent') {
    return {
      role: 'parent',
      parentSection: isValidParentSection(second) ? second : 'overview',
      isDemoMode: false,
      ...(profileParam ? { parentSelectedProfileId: profileParam } : {}),
    };
  }

  if (first === 'student') {
    return {
      role: 'student',
      studentTab: isValidStudentTab(second) ? second : 'home',
      isDemoMode: false,
      ...(profileParam ? { activeProfileId: profileParam } : {}),
      ...(subjectParam ? { selectedSubjectId: subjectParam } : {}),
    };
  }

  return null;
}

export function formatNavHash(
  state: Pick<
    PersistedNavState,
    | 'role'
    | 'studentTab'
    | 'parentSection'
    | 'selectedSubjectId'
    | 'activeProfileId'
    | 'parentSelectedProfileId'
    | 'isDemoMode'
  >,
): string {
  if (state.isDemoMode) {
    if (state.role === 'parent') {
      return `#/demo/${state.parentSection}`;
    }
    return `#/demo/${state.studentTab}`;
  }
  if (state.role === 'parent') {
    const query = new URLSearchParams();
    if (state.parentSelectedProfileId) {
      query.set('p', state.parentSelectedProfileId);
    }
    const qs = query.toString();
    return `#/parent/${state.parentSection}${qs ? `?${qs}` : ''}`;
  }
  if (state.role === 'student') {
    const query = new URLSearchParams();
    if (state.activeProfileId) {
      query.set('p', state.activeProfileId);
    }
    if (state.studentTab === 'tutor' || state.studentTab === 'quizzes') {
      if (state.selectedSubjectId && isValidSubjectId(state.selectedSubjectId)) {
        query.set('s', state.selectedSubjectId);
      }
    }
    const qs = query.toString();
    return `#/student/${state.studentTab}${qs ? `?${qs}` : ''}`;
  }
  return '#/entry';
}

export function readNavHistoryState(rawState: unknown): Partial<PersistedNavState> | null {
  if (!rawState || typeof rawState !== 'object') return null;
  const record = rawState as Record<string, unknown>;
  if (record[HISTORY_MARKER] !== true) return null;
  return sanitizeNavState(record);
}

export function readNavSessionState(): Partial<PersistedNavState> {
  if (typeof window !== 'undefined') {
    const fromHistory = readNavHistoryState(window.history?.state);
    if (fromHistory) {
      return fromHistory;
    }
  }

  const storage = getSessionStorageSafe();
  if (storage) {
    try {
      const raw = storage.getItem(NAV_SESSION_KEY);
      if (raw) {
        const parsed = sanitizeNavState(JSON.parse(raw));
        if (parsed) {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted sessionStorage
    }
  }

  if (typeof window !== 'undefined' && window.location.hash) {
    return parseNavHash(window.location.hash) ?? {};
  }
  return {};
}

export function writeNavSessionState(
  state: Omit<PersistedNavState, 'savedAt'>,
  options?: { mode?: NavHistoryWriteMode },
): void {
  const mode = options?.mode ?? 'replace';
  const storage = getSessionStorageSafe();
  const payload: PersistedNavState = {
    role: isValidRole(state.role) ? state.role : 'entry',
    studentTab: isValidStudentTab(state.studentTab) ? state.studentTab : 'home',
    parentSection: isValidParentSection(state.parentSection) ? state.parentSection : 'overview',
    selectedSubjectId: isValidSubjectId(state.selectedSubjectId) ? state.selectedSubjectId : 'istorie',
    activeProfileId: sanitizeOptionalId(state.activeProfileId),
    parentSelectedProfileId: sanitizeOptionalId(state.parentSelectedProfileId),
    isDemoMode: Boolean(state.isDemoMode),
    savedAt: Date.now(),
  };

  if (storage) {
    try {
      storage.setItem(NAV_SESSION_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }

  if (mode === 'storage-only' || typeof window === 'undefined' || !window.history) {
    return;
  }

  const nextHash = formatNavHash(payload);
  const currentHash = window.location.hash;
  const currentState = readNavHistoryState(window.history.state);
  const nextKey = getNavRouteKey(payload);
  const currentKey = currentState ? getNavRouteKey({
    role: currentState.role ?? 'entry',
    studentTab: currentState.studentTab ?? 'home',
    parentSection: currentState.parentSection ?? 'overview',
    activeProfileId: currentState.activeProfileId ?? null,
    parentSelectedProfileId: currentState.parentSelectedProfileId ?? null,
    isDemoMode: currentState.isDemoMode === true,
  }) : null;

  const historyData = { [HISTORY_MARKER]: true, ...payload };
  const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;

  try {
    if (mode === 'push' && (nextHash !== currentHash || nextKey !== currentKey)) {
      window.history.pushState(historyData, '', nextUrl);
    } else {
      window.history.replaceState(historyData, '', nextUrl);
    }
  } catch {
    // ignore sandboxed iframe history errors
  }
}

export function clearNavSessionState(): void {
  const storage = getSessionStorageSafe();
  if (storage) {
    try {
      storage.removeItem(NAV_SESSION_KEY);
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && window.history?.replaceState) {
    const nextUrl = `${window.location.pathname}${window.location.search}#/entry`;
    const historyData: Record<string, unknown> = {
      [HISTORY_MARKER]: true,
      role: 'entry',
      studentTab: 'home',
      parentSection: 'overview',
      selectedSubjectId: 'istorie',
      activeProfileId: null,
      parentSelectedProfileId: null,
      isDemoMode: false,
      savedAt: Date.now(),
    };
    try {
      window.history.replaceState(historyData, '', nextUrl);
    } catch {
      // ignore
    }
  }
}

export function saveParentUnlock(parentUid: string, now = Date.now()): void {
  const storage = getSessionStorageSafe();
  if (!storage || !parentUid) return;
  const record: ParentUnlockRecord = {
    parentUid,
    unlockedAt: now,
    lastActivityAt: now,
  };
  try {
    storage.setItem(PARENT_UNLOCK_KEY, JSON.stringify(record));
  } catch {
    // ignore
  }
}

export function isParentUnlockValid(
  parentUid: string,
  now = Date.now(),
  timeoutMs = PARENT_SESSION_TIMEOUT_MS,
): boolean {
  const storage = getSessionStorageSafe();
  if (!storage || !parentUid) return false;
  try {
    const raw = storage.getItem(PARENT_UNLOCK_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<ParentUnlockRecord> | null;
    if (
      !parsed ||
      parsed.parentUid !== parentUid ||
      typeof parsed.lastActivityAt !== 'number' ||
      !Number.isFinite(parsed.lastActivityAt)
    ) {
      storage.removeItem(PARENT_UNLOCK_KEY);
      return false;
    }
    if (now - parsed.lastActivityAt > timeoutMs || now < parsed.lastActivityAt - 60_000) {
      storage.removeItem(PARENT_UNLOCK_KEY);
      return false;
    }
    return true;
  } catch {
    try {
      storage.removeItem(PARENT_UNLOCK_KEY);
    } catch {
      // ignore
    }
    return false;
  }
}

export function touchParentUnlock(parentUid: string, now = Date.now()): void {
  if (!isParentUnlockValid(parentUid, now)) return;
  const storage = getSessionStorageSafe();
  if (!storage) return;
  try {
    const raw = storage.getItem(PARENT_UNLOCK_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<ParentUnlockRecord>;
    const updated: ParentUnlockRecord = {
      parentUid,
      unlockedAt: typeof parsed.unlockedAt === 'number' ? parsed.unlockedAt : now,
      lastActivityAt: now,
    };
    storage.setItem(PARENT_UNLOCK_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

export function clearParentUnlock(): void {
  const storage = getSessionStorageSafe();
  if (!storage) return;
  try {
    storage.removeItem(PARENT_UNLOCK_KEY);
  } catch {
    // ignore
  }
}
