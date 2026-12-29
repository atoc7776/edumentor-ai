import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { ForgotParentPinModal } from '@/src/components/ForgotParentPinModal';
import { PinModal } from '@/src/components/PinModal';
import { ParentShell } from '@/src/layouts/ParentShell';
import { StudentShell } from '@/src/layouts/StudentShell';
import {
  ParentAuthPanel,
  ensureParentAccountDocument,
  hasParentPin,
  isFirebaseConfigured,
  loadParentSettingsFromCloud,
  setParentPinRecord,
  signOutParent,
  subscribeParentAuth,
  testFirestoreConnection,
  verifyParentPin,
  type ParentAuthUser,
} from '@/src/modules/auth';
import { ErrorReviewView } from '@/src/modules/errorAnalysis';
import { ParentCabinet } from '@/src/modules/parentDashboard';
import {
  fetchCloudStudentProfiles,
  getActiveProfileId,
  getProfileActiveSubjectIds,
  listProfilesForOwner,
  saveProfilesForOwner,
  setActiveProfileId,
  touchCloudStudentActivity,
  touchStudentProfileActivity,
  updateCloudStudentLanguage,
  updateStudentProfileLanguage,
  verifyStudentPin,
  type StudentProfile,
} from '@/src/modules/profiles';
import {
  StudentProgressView,
  syncStudentLearningFromCloud,
} from '@/src/modules/progress';
import { QuizzesView } from '@/src/modules/quizzes';
import { listSubjects, type TextbookChunkRecord } from '@/src/modules/textbookBase';
import { TutorWorkspace } from '@/src/modules/tutor';
import { EntryScreen } from '@/src/pages/EntryScreen';
import { StudentHomeView } from '@/src/pages/StudentHomeView';
import { DEMO_PROFILE } from '@/src/shared/demoData';
import { UI_TEXT, interpolate } from '@/src/shared/i18n';
import {
  STORAGE_KEYS,
  purgeLocalStudentRecords,
  readStorage,
  writeStorage,
} from '@/src/shared/storage';
import {
  clearNavSessionState,
  clearParentUnlock,
  getNavRouteKey,
  isParentUnlockValid,
  parseNavHash,
  readNavHistoryState,
  readNavSessionState,
  saveParentUnlock,
  touchParentUnlock,
  writeNavSessionState,
  type NavHistoryWriteMode,
  type PersistedNavState,
} from '@/src/shared/navigationState';
import {
  BASE_SUBJECT_IDS,
  type AppRole,
  type ParentSectionId,
  type StudentTabId,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';

type PinPromptState =
  | { kind: 'student'; profile: StudentProfile }
  | { kind: 'parent' }
  | null;

type ExtendedRole = AppRole | 'parent_auth';

function loadInitialUiLang(): UiLanguage {
  const stored = readStorage<string | null>(STORAGE_KEYS.uiLang, null);
  return stored === 'ru' ? 'ru' : 'ro';
}

export default function App() {
  const initialNavRef = useRef<Partial<PersistedNavState> | null>(null);
  if (initialNavRef.current === null) {
    initialNavRef.current = readNavSessionState();
  }
  const initialNav = initialNavRef.current;

  const [profiles, setProfiles] = useState<StudentProfile[]>([]);
  const [activeProfileId, setActiveProfileIdState] = useState<string | null>(() =>
    initialNav.activeProfileId ?? getActiveProfileId(),
  );
  const [parentSelectedProfileId, setParentSelectedProfileId] = useState<string | null>(() =>
    initialNav.parentSelectedProfileId ?? initialNav.activeProfileId ?? getActiveProfileId(),
  );
  const [role, setRole] = useState<ExtendedRole>(() =>
    initialNav.isDemoMode
      ? initialNav.role === 'parent'
        ? 'parent'
        : 'student'
      : 'entry',
  );
  const [isDemoMode, setIsDemoMode] = useState(() => initialNav.isDemoMode === true);
  const [studentTab, setStudentTab] = useState<StudentTabId>(() => initialNav.studentTab ?? 'home');
  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId>(
    () => initialNav.selectedSubjectId ?? 'istorie',
  );
  const [parentSection, setParentSection] = useState<ParentSectionId>(
    () => initialNav.parentSection ?? 'overview',
  );
  const [uiLang, setUiLangState] = useState<UiLanguage>(() => loadInitialUiLang());
  const [pinPrompt, setPinPrompt] = useState<PinPromptState>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [forgotParentPinOpen, setForgotParentPinOpen] = useState(false);
  const [pinResetNotice, setPinResetNotice] = useState<string | null>(null);
  const [parentPinVersion, setParentPinVersion] = useState(0);
  const [parentUser, setParentUser] = useState<ParentAuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pendingQuizChunks, setPendingQuizChunks] = useState<TextbookChunkRecord[] | null>(null);
  const [pendingQuizTopic, setPendingQuizTopic] = useState<string>('');
  const [pendingTutorTopic, setPendingTutorTopic] = useState<string>('');
  const [pendingTutorAutoAsk, setPendingTutorAutoAsk] = useState<boolean>(false);
  const [dataSyncVersion, setDataSyncVersion] = useState(0);
  const [subjectsVersion, setSubjectsVersion] = useState(0);
  const [navRestored, setNavRestored] = useState(() => initialNav.isDemoMode === true);
  const restoreAttemptedRef = useRef(initialNav.isDemoMode === true);
  const pendingStudentRestoreRef = useRef(false);
  const pendingParentSectionRef = useRef<ParentSectionId | null>(null);
  const lastTouchMsRef = useRef(0);
  const hasSyncedHistoryRef = useRef(false);
  const lastRouteKeyRef = useRef<string | null>(null);
  const skipNextHistoryModeRef = useRef<NavHistoryWriteMode | null>(null);
  const navSnapshotRef = useRef({
    role: 'entry' as ExtendedRole,
    studentTab: 'home' as StudentTabId,
    parentSection: 'overview' as ParentSectionId,
    selectedSubjectId: 'istorie' as SubjectId,
    activeProfileId: null as string | null,
    parentSelectedProfileId: null as string | null,
    isDemoMode: false,
    parentUser: null as ParentAuthUser | null,
    profiles: [] as StudentProfile[],
    authReady: false,
    navRestored: false,
  });

  navSnapshotRef.current = {
    role,
    studentTab,
    parentSection,
    selectedSubjectId,
    activeProfileId,
    parentSelectedProfileId,
    isDemoMode,
    parentUser,
    profiles,
    authReady,
    navRestored,
  };

  const visibleProfiles = isDemoMode ? [DEMO_PROFILE] : parentUser ? profiles : [];
  const activeProfile = isDemoMode
    ? DEMO_PROFILE
    : visibleProfiles.find((item) => item.id === activeProfileId) ?? visibleProfiles[0] ?? null;
  const effectiveParentUid = isDemoMode ? null : parentUser?.uid ?? null;
  const canSyncCloud = Boolean(!isDemoMode && isFirebaseConfigured && parentUser?.emailVerified);
  const activeProfileSubjectIds: SubjectId[] = isDemoMode
    ? [...BASE_SUBJECT_IDS]
    : activeProfile
      ? getProfileActiveSubjectIds(activeProfile)
      : [...BASE_SUBJECT_IDS];
  const pText = UI_TEXT[uiLang].pin;
  const cText = UI_TEXT[uiLang].common;

  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  useEffect(() => {
    if (!activeProfile) return;
    if (isDemoMode) {
      if (!(BASE_SUBJECT_IDS as readonly SubjectId[]).includes(selectedSubjectId)) {
        setSelectedSubjectId(BASE_SUBJECT_IDS[0]);
      }
      return;
    }
    const availableIds = listSubjects(parentUser?.uid ?? null).map((item) => item.id);
    if (!availableIds.includes(selectedSubjectId)) {
      const preferred = getProfileActiveSubjectIds(activeProfile);
      setSelectedSubjectId(preferred[0] ?? availableIds[0] ?? 'matematica');
    }
  }, [activeProfile, isDemoMode, parentUser?.uid, selectedSubjectId, subjectsVersion]);

  const handleChangeUiLang = (nextLang: UiLanguage) => {
    const safeLang: UiLanguage = nextLang === 'ru' ? 'ru' : 'ro';
    setUiLangState(safeLang);
    writeStorage(STORAGE_KEYS.uiLang, safeLang);
    if (!isDemoMode && parentUser && role === 'student' && activeProfile) {
      const updated = updateStudentProfileLanguage(activeProfile.id, safeLang).filter(
        (item) => item.ownerUid === parentUser.uid,
      );
      setProfiles(updated);
      if (parentUser.emailVerified) {
        void updateCloudStudentLanguage(parentUser.uid, activeProfile.id, safeLang).catch(() => {});
      }
    }
  };

  useEffect(() => {
    if (isFirebaseConfigured) {
      void testFirestoreConnection();
    }
    return subscribeParentAuth((user, ready) => {
      setParentUser(user);
      setAuthReady(ready);
    });
  }, []);

  const syncFromCloud = useCallback(async (user: ParentAuthUser) => {
    if (!isFirebaseConfigured || !user.emailVerified) return;
    await ensureParentAccountDocument(user);

    const prevOwnedIds = listProfilesForOwner(user.uid).map((item) => item.id);
    const cloudProfiles = await fetchCloudStudentProfiles(user.uid);
    const cloudIds = new Set(cloudProfiles.map((item) => item.id));
    for (const removedId of prevOwnedIds) {
      if (!cloudIds.has(removedId)) {
        purgeLocalStudentRecords(removedId);
      }
    }
    const saved = saveProfilesForOwner(user.uid, cloudProfiles);
    setProfiles(saved);
    setParentSelectedProfileId((prev) =>
      prev && saved.some((item) => item.id === prev) ? prev : saved[0]?.id ?? null,
    );
    setActiveProfileIdState((prev) => {
      if (prev && saved.some((item) => item.id === prev)) return prev;
      setActiveProfileId(saved[0]?.id ?? null);
      return saved[0]?.id ?? null;
    });

    const cloudSettings = await loadParentSettingsFromCloud(user);
    if (cloudSettings.hasPinFields && cloudSettings.pinHash) {
      setParentPinRecord(cloudSettings.pinHash);
      setParentPinVersion((v) => v + 1);
    }

    await Promise.all(
      saved.map((student) => syncStudentLearningFromCloud(user.uid, student.id)),
    );
    setDataSyncVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!parentUser) {
      setProfiles([]);
      setActiveProfileIdState(null);
      setParentSelectedProfileId(null);
      return;
    }
    const owned = listProfilesForOwner(parentUser.uid);
    setProfiles(owned);
    setActiveProfileIdState((prev) =>
      prev && owned.some((item) => item.id === prev) ? prev : owned[0]?.id ?? null,
    );
    setParentSelectedProfileId((prev) =>
      prev && owned.some((item) => item.id === prev) ? prev : owned[0]?.id ?? null,
    );
    if (parentUser.emailVerified) {
      void syncFromCloud(parentUser).catch(() => {
        // Structured Firestore error is already logged by handleFirestoreError.
      });
    }
  }, [authReady, parentUser, syncFromCloud]);

  // Restore saved mode, tab, and profile once authReady resolves (preserving PIN & owner isolation)
  useEffect(() => {
    if (!authReady || restoreAttemptedRef.current) return;
    restoreAttemptedRef.current = true;
    const saved = initialNavRef.current ?? {};

    if (!parentUser) {
      setNavRestored(true);
      return;
    }

    const owned = listProfilesForOwner(parentUser.uid);
    if (saved.role === 'parent') {
      const targetSection = saved.parentSection ?? 'overview';
      const validSelected =
        saved.parentSelectedProfileId &&
        owned.some((item) => item.id === saved.parentSelectedProfileId)
          ? saved.parentSelectedProfileId
          : owned[0]?.id ?? null;
      if (validSelected) {
        setParentSelectedProfileId(validSelected);
      }
      if (!hasParentPin() || isParentUnlockValid(parentUser.uid)) {
        saveParentUnlock(parentUser.uid);
        setParentSection(targetSection);
        setRole('parent');
      } else {
        pendingParentSectionRef.current = targetSection;
        setParentSection(targetSection);
        setRole('entry');
        setPinError(null);
        setPinPrompt({ kind: 'parent' });
      }
      setNavRestored(true);
      return;
    }

    if (saved.role === 'student') {
      if (owned.length > 0) {
        const match =
          saved.activeProfileId && owned.some((item) => item.id === saved.activeProfileId)
            ? saved.activeProfileId
            : owned[0].id;
        setActiveProfileId(match);
        setActiveProfileIdState(match);
        setStudentTab(saved.studentTab ?? 'home');
        setRole('student');
      } else {
        pendingStudentRestoreRef.current = true;
      }
      setNavRestored(true);
      return;
    }

    setNavRestored(true);
  }, [authReady, parentUser]);

  // Finish restoring student mode if profiles loaded asynchronously from cloud
  useEffect(() => {
    if (!pendingStudentRestoreRef.current || !parentUser) return;
    if (profiles.length === 0) return;
    pendingStudentRestoreRef.current = false;
    const saved = initialNavRef.current ?? {};
    const match =
      saved.activeProfileId && profiles.some((item) => item.id === saved.activeProfileId)
        ? saved.activeProfileId
        : profiles[0].id;
    setActiveProfileId(match);
    setActiveProfileIdState(match);
    setStudentTab(saved.studentTab ?? 'home');
    setRole('student');
  }, [parentUser, profiles]);

  // Persist navigation state to sessionStorage and synchronize browser history (pushState/replaceState)
  useEffect(() => {
    if (!navRestored) return;
    if (role === 'parent_auth') return;

    const payload = {
      role,
      studentTab,
      parentSection,
      selectedSubjectId,
      activeProfileId,
      parentSelectedProfileId,
      isDemoMode,
    };
    const routeKey = getNavRouteKey(payload);

    let mode: NavHistoryWriteMode;
    if (!hasSyncedHistoryRef.current) {
      hasSyncedHistoryRef.current = true;
      mode = 'replace';
    } else if (skipNextHistoryModeRef.current !== null) {
      mode = skipNextHistoryModeRef.current;
      skipNextHistoryModeRef.current = null;
    } else if (routeKey !== lastRouteKeyRef.current) {
      mode = 'push';
    } else {
      mode = 'replace';
    }

    lastRouteKeyRef.current = routeKey;
    writeNavSessionState(payload, { mode });
  }, [
    activeProfileId,
    isDemoMode,
    navRestored,
    parentSection,
    parentSelectedProfileId,
    role,
    selectedSubjectId,
    studentTab,
  ]);

  // Handle mobile swipe back/forward and browser history navigation without leaving the app or bypassing PIN
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const snap = navSnapshotRef.current;
      if (!snap.navRestored || !snap.authReady) return;

      const target =
        readNavHistoryState(event.state) ??
        parseNavHash(window.location.hash) ?? {
          role: 'entry' as AppRole,
          isDemoMode: false,
        };

      const targetRole: AppRole = target.role ?? 'entry';
      const targetDemo = target.isDemoMode === true;

      if (targetDemo) {
        if (snap.role === 'parent' && !snap.isDemoMode) {
          clearParentUnlock();
        }
        setPinPrompt(null);
        setPinError(null);
        setForgotParentPinOpen(false);
        skipNextHistoryModeRef.current = 'storage-only';
        setIsDemoMode(true);
        if (targetRole === 'parent') {
          setParentSection(target.parentSection ?? 'overview');
          setRole('parent');
        } else {
          setStudentTab(target.studentTab ?? 'home');
          if (target.selectedSubjectId) {
            setSelectedSubjectId(target.selectedSubjectId);
          }
          setRole('student');
        }
        return;
      }

      if (!snap.parentUser) {
        clearParentUnlock();
        setPinPrompt(null);
        setPinError(null);
        skipNextHistoryModeRef.current = 'replace';
        setIsDemoMode(false);
        setRole('entry');
        return;
      }

      if (targetRole === 'parent') {
        const targetSection = target.parentSection ?? 'overview';
        if (isParentUnlockValid(snap.parentUser.uid)) {
          touchParentUnlock(snap.parentUser.uid);
          setPinPrompt(null);
          setPinError(null);
          skipNextHistoryModeRef.current = 'storage-only';
          setIsDemoMode(false);
          setParentSection(targetSection);
          if (
            target.parentSelectedProfileId &&
            snap.profiles.some((item) => item.id === target.parentSelectedProfileId)
          ) {
            setParentSelectedProfileId(target.parentSelectedProfileId);
          }
          setRole('parent');
          return;
        }

        // Parent session is locked or was explicitly exited — block history re-entry
        pendingParentSectionRef.current = targetSection;
        skipNextHistoryModeRef.current = 'replace';
        setIsDemoMode(false);
        if (hasParentPin()) {
          if (snap.role === 'parent' || snap.role === 'parent_auth') {
            setRole('entry');
          } else {
            // Force history URL back to current safe screen without leaving #/parent in bar
            writeNavSessionState(
              {
                role: snap.role,
                studentTab: snap.studentTab,
                parentSection: snap.parentSection,
                selectedSubjectId: snap.selectedSubjectId,
                activeProfileId: snap.activeProfileId,
                parentSelectedProfileId: snap.parentSelectedProfileId,
                isDemoMode: snap.isDemoMode,
              },
              { mode: 'replace' },
            );
            skipNextHistoryModeRef.current = null;
          }
          setPinError(null);
          setPinPrompt({ kind: 'parent' });
        } else {
          setPinPrompt(null);
          setPinError(null);
          setRole('entry');
        }
        return;
      }

      if (targetRole === 'student') {
        if (snap.role === 'parent' && !snap.isDemoMode) {
          clearParentUnlock();
        }
        setForgotParentPinOpen(false);
        const match =
          (target.activeProfileId &&
            snap.profiles.find((item) => item.id === target.activeProfileId)) ??
          (snap.activeProfileId &&
            snap.profiles.find((item) => item.id === snap.activeProfileId)) ??
          snap.profiles[0] ??
          null;

        if (!match) {
          setPinPrompt(null);
          setPinError(null);
          skipNextHistoryModeRef.current = 'replace';
          setIsDemoMode(false);
          setRole('entry');
          return;
        }

        if (match.pinHash && match.id !== snap.activeProfileId) {
          skipNextHistoryModeRef.current = 'replace';
          setIsDemoMode(false);
          setRole('entry');
          setPinError(null);
          setPinPrompt({ kind: 'student', profile: match });
          return;
        }

        setPinPrompt(null);
        setPinError(null);
        skipNextHistoryModeRef.current = 'storage-only';
        setIsDemoMode(false);
        setActiveProfileId(match.id);
        setActiveProfileIdState(match.id);
        setStudentTab(target.studentTab ?? 'home');
        if (target.selectedSubjectId) {
          setSelectedSubjectId(target.selectedSubjectId);
        }
        setRole('student');
        return;
      }

      // targetRole === 'entry'
      if (snap.role === 'parent' && !snap.isDemoMode) {
        clearParentUnlock();
      }
      setForgotParentPinOpen(false);
      setPinPrompt(null);
      setPinError(null);
      skipNextHistoryModeRef.current = 'storage-only';
      setIsDemoMode(false);
      setRole('entry');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Auto-lock parent cabinet after 30 minutes of inactivity (including tab resume on mobile)
  useEffect(() => {
    if (role !== 'parent' || isDemoMode || !parentUser) return;
    const uid = parentUser.uid;
    lastTouchMsRef.current = Date.now();
    touchParentUnlock(uid);

    const handleActivity = () => {
      const now = Date.now();
      if (now - lastTouchMsRef.current < 15_000) return;
      lastTouchMsRef.current = now;
      touchParentUnlock(uid, now);
    };

    const enforceTimeout = () => {
      if (isParentUnlockValid(uid)) return;
      clearParentUnlock();
      setForgotParentPinOpen(false);
      pendingParentSectionRef.current = parentSection;
      setRole('entry');
      if (hasParentPin()) {
        setPinError(
          uiLang === 'ru'
            ? 'Сессия кабинета родителя заблокирована из-за неактивности (30 мин). Введите PIN-код.'
            : 'Sesiunea cabinetului părintelui a fost blocată după 30 min de inactivitate. Introdu codul PIN.',
        );
        setPinPrompt({ kind: 'parent' });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        enforceTimeout();
      }
    };

    const timer = window.setInterval(enforceTimeout, 30_000);
    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity);
    window.addEventListener('touchstart', handleActivity, { passive: true });
    window.addEventListener('scroll', handleActivity, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('scroll', handleActivity);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isDemoMode, parentSection, parentUser, role, uiLang]);

  const handleEnterDemo = () => {
    clearParentUnlock();
    setPinPrompt(null);
    setPinError(null);
    setPendingQuizChunks(null);
    setPendingQuizTopic('');
    setSelectedSubjectId('istorie');
    setStudentTab('home');
    setIsDemoMode(true);
    setRole('student');
  };

  const handleExitDemo = () => {
    clearParentUnlock();
    setIsDemoMode(false);
    setPendingQuizChunks(null);
    setPendingQuizTopic('');
    skipNextHistoryModeRef.current = 'replace';
    lastRouteKeyRef.current = 'live|entry||';
    clearNavSessionState();
    setRole('entry');
  };

  const handleSignInFromDemo = () => {
    setIsDemoMode(false);
    setPendingQuizChunks(null);
    setPendingQuizTopic('');
    setRole('parent_auth');
  };

  const enterStudentProfile = (profile: StudentProfile) => {
    if (!parentUser || isDemoMode) return;
    setActiveProfileId(profile.id);
    setActiveProfileIdState(profile.id);
    const updated = touchStudentProfileActivity(profile.id).filter(
      (item) => item.ownerUid === parentUser.uid,
    );
    setProfiles(updated);
    if (parentUser.emailVerified) {
      void touchCloudStudentActivity(parentUser.uid, profile.id).catch(() => {});
    }
    setStudentTab('home');
    setRole('student');
  };

  const handleRequestSelectProfile = (profile: StudentProfile) => {
    if (!parentUser) {
      setRole('parent_auth');
      return;
    }
    if (profile.pinHash) {
      setPinError(null);
      setPinPrompt({ kind: 'student', profile });
      return;
    }
    enterStudentProfile(profile);
  };

  const enterParentCabinet = () => {
    if (isDemoMode) {
      setParentSection('overview');
      setRole('parent');
      return;
    }
    if (!parentUser) {
      setRole('parent_auth');
      return;
    }
    void parentPinVersion;
    if (hasParentPin() && !isParentUnlockValid(parentUser.uid)) {
      setPinError(null);
      setPinPrompt({ kind: 'parent' });
      return;
    }
    saveParentUnlock(parentUser.uid);
    const nextSection = pendingParentSectionRef.current ?? parentSection ?? 'overview';
    pendingParentSectionRef.current = null;
    setParentSection(nextSection);
    setRole('parent');
  };

  const handleOpenParent = () => {
    if (isDemoMode) {
      setParentSection('overview');
      setRole('parent');
      return;
    }
    if (!parentUser) {
      setRole('parent_auth');
      return;
    }
    enterParentCabinet();
  };

  const handleSwitchToStudent = () => {
    clearParentUnlock();
    setForgotParentPinOpen(false);
    setPinPrompt(null);
    setPinError(null);
    pendingParentSectionRef.current = null;
    if (isDemoMode) {
      setRole('student');
      return;
    }
    if (parentUser && activeProfile) {
      setRole('student');
    } else {
      setRole('entry');
    }
  };

  const handleLockParent = () => {
    clearParentUnlock();
    setForgotParentPinOpen(false);
    setPinPrompt(null);
    setPinError(null);
    pendingParentSectionRef.current = null;
    setRole('entry');
  };

  const handleParentSignOut = async () => {
    clearParentUnlock();
    clearNavSessionState();
    skipNextHistoryModeRef.current = 'replace';
    lastRouteKeyRef.current = 'live|entry||';
    await signOutParent();
    setParentUser(null);
    setProfiles([]);
    setActiveProfileId(null);
    setActiveProfileIdState(null);
    setParentSelectedProfileId(null);
    setIsDemoMode(false);
    setPendingQuizChunks(null);
    setPendingQuizTopic('');
    setDataSyncVersion((v) => v + 1);
    setRole('entry');
  };

  const handlePinSubmit = async (pin: string) => {
    if (!pinPrompt) return;
    if (pinPrompt.kind === 'student') {
      const ok = await verifyStudentPin(pinPrompt.profile.id, pin);
      if (!ok) {
        setPinError(pText.incorrectStudent);
        return;
      }
      const target = pinPrompt.profile;
      setPinPrompt(null);
      setPinError(null);
      enterStudentProfile(target);
      return;
    }

    const result = await verifyParentPin(pin);
    if (!result.ok) {
      setPinError(
        result.reason === 'crypto_unavailable' ? pText.cryptoUnavailable : pText.incorrectParent,
      );
      return;
    }
    setPinPrompt(null);
    setPinError(null);
    if (parentUser) {
      saveParentUnlock(parentUser.uid);
    }
    const targetSection = pendingParentSectionRef.current ?? 'overview';
    pendingParentSectionRef.current = null;
    setParentSection(targetSection);
    setRole('parent');
  };

  const handleOpenSubject = (subjectId: SubjectId) => {
    if (!isDemoMode && !activeProfileSubjectIds.includes(subjectId)) {
      return;
    }
    setSelectedSubjectId(subjectId);
    setStudentTab('tutor');
  };

  const handleStartQuizFromChunks = (
    subjectId: SubjectId,
    chunks: TextbookChunkRecord[],
    topicTitle: string,
  ) => {
    setSelectedSubjectId(subjectId);
    setPendingQuizChunks(chunks);
    setPendingQuizTopic(topicTitle);
    setStudentTab('quizzes');
  };

  const handleStartTopicLesson = (subjectId: SubjectId, topicTitle: string) => {
    setSelectedSubjectId(subjectId);
    setPendingTutorTopic(topicTitle);
    setPendingTutorAutoAsk(Boolean(topicTitle.trim()));
    setStudentTab('tutor');
  };

  const handleStartTopicQuiz = (subjectId: SubjectId, topicTitle: string) => {
    setSelectedSubjectId(subjectId);
    setPendingQuizChunks(null);
    setPendingQuizTopic(topicTitle);
    setStudentTab('quizzes');
  };

  const renderContent = () => {
    if (role === 'parent_auth') {
      return (
        <ParentAuthPanel
          uiLang={uiLang}
          onChangeUiLang={handleChangeUiLang}
          onAuthenticated={(user) => {
            setIsDemoMode(false);
            setParentUser(user);
            const owned = listProfilesForOwner(user.uid);
            setProfiles(owned);
            setParentSelectedProfileId(owned[0]?.id ?? null);
            saveParentUnlock(user.uid);
            setParentSection('overview');
            setRole('parent');
          }}
          onEnterDemo={handleEnterDemo}
          onBack={handleSwitchToStudent}
        />
      );
    }

    if (role === 'parent' && (isDemoMode || parentUser)) {
      return (
        <ParentShell
          activeSection={parentSection}
          uiLang={uiLang}
          onChangeUiLang={handleChangeUiLang}
          onSelectSection={setParentSection}
          onExitParent={handleSwitchToStudent}
          onLockParent={handleLockParent}
          isDemoMode={isDemoMode}
          onSignInFromDemo={handleSignInFromDemo}
          onExitDemo={handleExitDemo}
        >
          <ParentCabinet
            key={`parent-${isDemoMode ? 'demo' : parentUser?.uid ?? 'none'}-${parentSection === 'settings' ? 'settings' : `${parentSection}-${dataSyncVersion}`}`}
            section={parentSection}
            profiles={visibleProfiles}
            parentUser={isDemoMode ? null : parentUser}
            uiLang={uiLang}
            onChangeUiLang={handleChangeUiLang}
            selectedProfileId={isDemoMode ? DEMO_PROFILE.id : parentSelectedProfileId}
            onSelectProfileId={setParentSelectedProfileId}
            onProfilesChanged={(next) => {
              if (isDemoMode || !parentUser) return;
              const scoped = next.filter((item) => item.ownerUid === parentUser.uid);
              setProfiles(scoped);
              if (scoped.length > 0 && !scoped.some((item) => item.id === activeProfileId)) {
                setActiveProfileId(scoped[0].id);
                setActiveProfileIdState(scoped[0].id);
              } else if (scoped.length === 0) {
                setActiveProfileId(null);
                setActiveProfileIdState(null);
              }
              setParentSelectedProfileId((prev) =>
                prev && scoped.some((item) => item.id === prev) ? prev : scoped[0]?.id ?? null,
              );
            }}
            onProfileDeleted={(deletedId, nextProfiles) => {
              if (isDemoMode || !parentUser) return;
              const scoped = nextProfiles.filter((item) => item.ownerUid === parentUser.uid);
              const fallbackId = scoped[0]?.id ?? null;
              setProfiles(scoped);
              setPendingQuizChunks(null);
              setPendingQuizTopic('');
              if (activeProfileId === deletedId || !scoped.some((item) => item.id === activeProfileId)) {
                setActiveProfileId(fallbackId);
                setActiveProfileIdState(fallbackId);
              }
              if (
                parentSelectedProfileId === deletedId ||
                !scoped.some((item) => item.id === parentSelectedProfileId)
              ) {
                setParentSelectedProfileId(fallbackId);
              }
              setDataSyncVersion((v) => v + 1);
            }}
            onParentPinChanged={() => setParentPinVersion((v) => v + 1)}
            onParentUserChanged={setParentUser}
            onSyncFromCloud={async () => {
              if (!isDemoMode && parentUser) await syncFromCloud(parentUser);
            }}
            onSignOutParent={handleParentSignOut}
            onOpenParentAuth={() => {
              setIsDemoMode(false);
              setRole('parent_auth');
            }}
            isDemoMode={isDemoMode}
            onSubjectsChanged={() => {
              setSubjectsVersion((v) => v + 1);
            }}
          />
        </ParentShell>
      );
    }

    if (role === 'student' && activeProfile && (isDemoMode || parentUser)) {
      return (
        <StudentShell
          profile={activeProfile}
          activeTab={studentTab}
          uiLang={uiLang}
          onChangeUiLang={handleChangeUiLang}
          onSelectTab={setStudentTab}
          onSwitchProfile={() => {
            if (isDemoMode) {
              handleExitDemo();
              return;
            }
            clearParentUnlock();
            setPinPrompt(null);
            setPinError(null);
            setRole('entry');
          }}
          onOpenParent={handleOpenParent}
          isDemoMode={isDemoMode}
          onSignInFromDemo={handleSignInFromDemo}
          onExitDemo={handleExitDemo}
        >
          {studentTab === 'home' && (
            <StudentHomeView
              key={`home-${isDemoMode ? 'demo' : dataSyncVersion}-${subjectsVersion}-${activeProfile.grade}`}
              profile={activeProfile}
              parentUid={effectiveParentUid}
              syncCloud={canSyncCloud}
              uiLang={uiLang}
              isDemoMode={isDemoMode}
              onNavigate={setStudentTab}
              onOpenSubject={handleOpenSubject}
              onStartTopicLesson={handleStartTopicLesson}
              onStartTopicQuiz={handleStartTopicQuiz}
              onProfilesUpdated={(updatedAll) => {
                if (!parentUser) return;
                setProfiles(updatedAll.filter((item) => item.ownerUid === parentUser.uid));
              }}
            />
          )}
          {studentTab === 'tutor' && (
            <TutorWorkspace
              key={`tutor-${isDemoMode ? 'demo' : dataSyncVersion}-${subjectsVersion}-${activeProfile.id}`}
              profileId={activeProfile.id}
              studentName={activeProfile.displayName}
              studentGender={activeProfile.gender}
              grade={activeProfile.grade}
              uiLang={uiLang}
              parentUid={effectiveParentUid}
              syncCloud={canSyncCloud}
              subjectId={selectedSubjectId}
              activeSubjectIds={activeProfileSubjectIds}
              isDemoMode={isDemoMode}
              initialTopic={pendingTutorTopic}
              autoAskInitialTopic={pendingTutorAutoAsk}
              onClearInitialTopic={() => {
                setPendingTutorTopic('');
                setPendingTutorAutoAsk(false);
              }}
              onSelectSubject={setSelectedSubjectId}
              onProfilesUpdated={(updatedAll) => {
                if (!parentUser) return;
                setProfiles(updatedAll.filter((item) => item.ownerUid === parentUser.uid));
              }}
              onStartQuizFromChunks={handleStartQuizFromChunks}
              onStartQuizForTopic={handleStartTopicQuiz}
            />
          )}
          {studentTab === 'quizzes' && (
            <QuizzesView
              key={`quizzes-${isDemoMode ? 'demo' : dataSyncVersion}-${subjectsVersion}-${activeProfile.id}`}
              profileId={activeProfile.id}
              studentName={activeProfile.displayName}
              studentGender={activeProfile.gender}
              grade={activeProfile.grade}
              uiLang={uiLang}
              parentUid={effectiveParentUid}
              syncCloud={canSyncCloud}
              subjectId={selectedSubjectId}
              activeSubjectIds={activeProfileSubjectIds}
              isDemoMode={isDemoMode}
              initialChunks={pendingQuizChunks}
              initialTopicTitle={pendingQuizTopic}
              onClearInitialChunks={() => {
                setPendingQuizChunks(null);
                setPendingQuizTopic('');
              }}
              onSelectSubject={setSelectedSubjectId}
              onGoToLessons={() => setStudentTab('tutor')}
            />
          )}
          {studentTab === 'errors' && (
            <ErrorReviewView
              profileId={activeProfile.id}
              grade={activeProfile.grade}
              uiLang={uiLang}
              parentUid={effectiveParentUid}
              syncCloud={canSyncCloud}
              isDemoMode={isDemoMode}
            />
          )}
          {studentTab === 'progress' && (
            <StudentProgressView
              key={`progress-${isDemoMode ? 'demo' : dataSyncVersion}-${subjectsVersion}-${activeProfile.grade}`}
              profileId={activeProfile.id}
              parentUid={effectiveParentUid}
              grade={activeProfile.grade}
              uiLang={uiLang}
              activeSubjectIds={activeProfileSubjectIds}
              isDemoMode={isDemoMode}
            />
          )}
        </StudentShell>
      );
    }

    return (
      <EntryScreen
        profiles={parentUser ? profiles : []}
        activeProfileId={parentUser ? activeProfileId : null}
        isAuthenticated={Boolean(parentUser)}
        uiLang={uiLang}
        onChangeUiLang={handleChangeUiLang}
        onSelectProfile={handleRequestSelectProfile}
        onOpenParent={handleOpenParent}
        onEnterDemo={handleEnterDemo}
      />
    );
  };

  return (
    <ErrorBoundary>
      {renderContent()}

      <PinModal
        open={pinPrompt !== null}
        mode="verify"
        title={
          pinPrompt?.kind === 'parent'
            ? pText.parentTitle
            : interpolate(pText.studentTitle, { name: pinPrompt?.profile.displayName ?? '' })
        }
        description={pinPrompt?.kind === 'parent' ? pText.parentDesc : pText.studentDesc}
        cancelLabel={cText.cancel}
        invalidError={pText.invalid4}
        errorMessage={pinError}
        onCancel={() => {
          setPinPrompt(null);
          setPinError(null);
        }}
        onSubmit={handlePinSubmit}
        secondaryActionLabel={
          pinPrompt?.kind === 'parent' && parentUser && isFirebaseConfigured
            ? pText.forgotPin
            : undefined
        }
        onSecondaryAction={
          pinPrompt?.kind === 'parent' && parentUser && isFirebaseConfigured
            ? () => {
                setPinPrompt(null);
                setPinError(null);
                setForgotParentPinOpen(true);
              }
            : undefined
        }
      />

      <ForgotParentPinModal
        open={forgotParentPinOpen}
        parentUser={parentUser}
        canSyncCloud={canSyncCloud}
        uiLang={uiLang}
        onCancel={() => setForgotParentPinOpen(false)}
        onResetComplete={({ mode, cloudSynced }) => {
          setForgotParentPinOpen(false);
          setParentPinVersion((v) => v + 1);
          if (parentUser) {
            saveParentUnlock(parentUser.uid);
          }
          setParentSection('overview');
          setRole('parent');
          const msg =
            mode === 'disabled'
              ? uiLang === 'ru'
                ? cloudSynced
                  ? 'PIN-код родителя отключён локально и в Firestore.'
                  : 'PIN-код родителя отключён локально.'
                : cloudSynced
                  ? 'Codul PIN al părintelui a fost dezactivat local și în Firestore.'
                  : 'Codul PIN al părintelui a fost dezactivat local.'
              : uiLang === 'ru'
                ? cloudSynced
                  ? 'Новый PIN-код родителя сохранён локально и в Firestore.'
                  : 'Новый PIN-код родителя сохранён локально.'
                : cloudSynced
                  ? 'Noul cod PIN al părintelui a fost salvat local și în Firestore.'
                  : 'Noul cod PIN al părintelui a fost salvat local.';
          setPinResetNotice(msg);
          window.setTimeout(() => setPinResetNotice(null), 6000);
        }}
      />

      {pinResetNotice && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 w-[min(92vw,32rem)] -translate-x-1/2 rounded-xl border border-[#1E4E68]/20 bg-[#1E4E68] px-4 py-3 text-center text-sm font-medium text-white shadow-lg"
        >
          {pinResetNotice}
        </div>
      )}
    </ErrorBoundary>
  );
}
