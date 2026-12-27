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
  'yearly_progress',
  'quizzes',
  'history',
  'problem_topics',
  'recommendations',
  'settings',
];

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

export function parseNavHash(hashRaw: string): Partial<PersistedNavState> | null {
  const cleaned = hashRaw.replace(/^#\/?/, '').trim();
  if (!cleaned) return null;
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const first = parts[0];
  const second = parts[1];

  if (first === 'demo') {
    if (isValidParentSection(second)) {
      return { role: 'parent', parentSection: second, isDemoMode: true };
    }
    if (isValidStudentTab(second)) {
      return { role: 'student', studentTab: second, isDemoMode: true };
    }
    return { role: 'student', studentTab: 'home', isDemoMode: true };
  }

  if (first === 'parent') {
    return {
      role: 'parent',
      parentSection: isValidParentSection(second) ? second : 'overview',
      isDemoMode: false,
    };
  }

  if (first === 'student') {
    return {
      role: 'student',
      studentTab: isValidStudentTab(second) ? second : 'home',
      isDemoMode: false,
    };
  }

  return null;
}

export function formatNavHash(state: Pick<PersistedNavState, 'role' | 'studentTab' | 'parentSection' | 'isDemoMode'>): string {
  if (state.isDemoMode) {
    return state.role === 'parent'
      ? `#/demo/${state.parentSection}`
      : `#/demo/${state.studentTab}`;
  }
  if (state.role === 'parent') {
    return `#/parent/${state.parentSection}`;
  }
  if (state.role === 'student') {
    return `#/student/${state.studentTab}`;
  }
  return '';
}

export function readNavSessionState(): Partial<PersistedNavState> {
  const storage = getSessionStorageSafe();
  if (storage) {
    try {
      const raw = storage.getItem(NAV_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') {
          const result: Partial<PersistedNavState> = {};
          if (isValidRole(parsed.role)) result.role = parsed.role;
          if (isValidStudentTab(parsed.studentTab)) result.studentTab = parsed.studentTab;
          if (isValidParentSection(parsed.parentSection)) {
            result.parentSection = parsed.parentSection;
          }
          if (isValidSubjectId(parsed.selectedSubjectId)) {
            result.selectedSubjectId = parsed.selectedSubjectId;
          }
          result.activeProfileId = sanitizeOptionalId(parsed.activeProfileId);
          result.parentSelectedProfileId = sanitizeOptionalId(parsed.parentSelectedProfileId);
          result.isDemoMode = parsed.isDemoMode === true;
          if (typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt)) {
            result.savedAt = parsed.savedAt;
          }
          return result;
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

export function writeNavSessionState(state: Omit<PersistedNavState, 'savedAt'>): void {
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

  if (typeof window !== 'undefined' && window.history?.replaceState) {
    const nextHash = formatNavHash(payload);
    const currentHash = window.location.hash;
    if (nextHash !== currentHash) {
      const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
      try {
        window.history.replaceState(null, '', nextUrl);
      } catch {
        // ignore sandboxed iframe history errors
      }
    }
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
  if (typeof window !== 'undefined' && window.history?.replaceState && window.location.hash) {
    const nextUrl = `${window.location.pathname}${window.location.search}`;
    try {
      window.history.replaceState(null, '', nextUrl);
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
