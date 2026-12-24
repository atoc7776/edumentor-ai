import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from '@/src/components/ErrorBoundary';
import { PinModal } from '@/src/components/PinModal';
import { ParentShell } from '@/src/layouts/ParentShell';
import { StudentShell } from '@/src/layouts/StudentShell';
import {
  ParentAuthPanel,
  ensureParentAccountDocument,
  getTestMode,
  hasParentPin,
  isFirebaseConfigured,
  loadParentTestModeFromCloud,
  saveParentTestModeToCloud,
  setTestMode as persistTestMode,
  signOutParent,
  subscribeParentAuth,
  testFirestoreConnection,
  verifyParentPin,
  type ParentAuthUser,
} from '@/src/modules/auth';
import { ErrorReviewView } from '@/src/modules/errorAnalysis';
import { ParentCabinet } from '@/src/modules/parentDashboard';
import {
  createCloudStudentProfile,
  fetchCloudStudentProfiles,
  getActiveProfileId,
  listStudentProfiles,
  saveStudentProfiles,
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
import {
  SubjectList,
  fetchCloudTextbookChunks,
  fetchCloudTextbooks,
  hasCleanChunksForSubject,
  listLocalTextbookChunks,
  listLocalTextbooks,
  saveLocalTextbookChunks,
  saveLocalTextbooks,
  type TextbookChunkRecord,
} from '@/src/modules/textbookBase';
import { TutorWorkspace } from '@/src/modules/tutor';
import { EntryScreen } from '@/src/pages/EntryScreen';
import { StudentHomeView } from '@/src/pages/StudentHomeView';
import { UI_TEXT, interpolate } from '@/src/shared/i18n';
import {
  STORAGE_KEYS,
  clearAllEduMentorStorage,
  readStorage,
  writeStorage,
} from '@/src/shared/storage';
import type {
  AppRole,
  ParentSectionId,
  StudentTabId,
  SubjectId,
  UiLanguage,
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
  const [profiles, setProfiles] = useState<StudentProfile[]>(() => listStudentProfiles());
  const [activeProfileId, setActiveProfileIdState] = useState<string | null>(() =>
    getActiveProfileId(),
  );
  const [parentSelectedProfileId, setParentSelectedProfileId] = useState<string | null>(() =>
    getActiveProfileId(),
  );
  const [role, setRole] = useState<ExtendedRole>('entry');
  const [studentTab, setStudentTab] = useState<StudentTabId>('home');
  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId>('istorie');
  const [parentSection, setParentSection] = useState<ParentSectionId>('overview');
  const [uiLang, setUiLangState] = useState<UiLanguage>(() => loadInitialUiLang());
  const [testMode, setTestModeState] = useState<boolean>(() => getTestMode());
  const [pinPrompt, setPinPrompt] = useState<PinPromptState>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [parentPinVersion, setParentPinVersion] = useState(0);
  const [parentUser, setParentUser] = useState<ParentAuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pendingQuizChunks, setPendingQuizChunks] = useState<TextbookChunkRecord[] | null>(null);
  const [pendingQuizTopic, setPendingQuizTopic] = useState<string>('');
  const [dataSyncVersion, setDataSyncVersion] = useState(0);

  const activeProfile =
    profiles.find((item) => item.id === activeProfileId) ?? profiles[0] ?? null;
  const effectiveParentUid = parentUser?.uid ?? null;
  const canSyncCloud = Boolean(isFirebaseConfigured && parentUser?.emailVerified);
  const pText = UI_TEXT[uiLang].pin;
  const cText = UI_TEXT[uiLang].common;

  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  const handleChangeUiLang = (nextLang: UiLanguage) => {
    const safeLang: UiLanguage = nextLang === 'ru' ? 'ru' : 'ro';
    setUiLangState(safeLang);
    writeStorage(STORAGE_KEYS.uiLang, safeLang);
    if (role === 'student' && activeProfile) {
      const updated = updateStudentProfileLanguage(activeProfile.id, safeLang);
      setProfiles(updated);
      if (parentUser?.emailVerified) {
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

    const cloudProfiles = await fetchCloudStudentProfiles(user.uid);
    if (cloudProfiles.length > 0) {
      const saved = saveStudentProfiles(cloudProfiles);
      setProfiles(saved);
      setParentSelectedProfileId((prev) =>
        prev && saved.some((item) => item.id === prev) ? prev : saved[0]?.id ?? null,
      );
      setActiveProfileIdState((prev) => {
        if (prev && saved.some((item) => item.id === prev)) return prev;
        setActiveProfileId(saved[0]?.id ?? null);
        return saved[0]?.id ?? null;
      });
    }

    const cloudTestMode = await loadParentTestModeFromCloud(user);
    if (cloudTestMode !== null) {
      persistTestMode(cloudTestMode);
      setTestModeState(cloudTestMode);
    }

    const [cloudTextbooks, cloudChunks] = await Promise.all([
      fetchCloudTextbooks(user.uid),
      fetchCloudTextbookChunks(user.uid),
    ]);
    const otherBooks = listLocalTextbooks().filter((item) => item.parentUid !== user.uid);
    const otherChunks = listLocalTextbookChunks().filter((item) => item.parentUid !== user.uid);
    saveLocalTextbooks([...otherBooks, ...cloudTextbooks]);
    saveLocalTextbookChunks([...otherChunks, ...cloudChunks]);

    const targetStudents = cloudProfiles.length > 0 ? cloudProfiles : listStudentProfiles();
    await Promise.all(
      targetStudents.map((student) => syncStudentLearningFromCloud(user.uid, student.id)),
    );
    setDataSyncVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!authReady || !parentUser || !parentUser.emailVerified) return;
    void syncFromCloud(parentUser).catch(() => {
      // Structured Firestore error is already logged by handleFirestoreError.
    });
  }, [authReady, parentUser, syncFromCloud]);

  const handleToggleTestMode = (nextValue?: boolean) => {
    const resolved = typeof nextValue === 'boolean' ? nextValue : !testMode;
    persistTestMode(resolved);
    setTestModeState(resolved);
    if (parentUser?.emailVerified) {
      void saveParentTestModeToCloud(parentUser, resolved).catch(() => {});
    }
  };

  const enterStudentProfile = (profile: StudentProfile) => {
    setActiveProfileId(profile.id);
    setActiveProfileIdState(profile.id);
    const updated = touchStudentProfileActivity(profile.id);
    setProfiles(updated);
    if (parentUser?.emailVerified) {
      void touchCloudStudentActivity(parentUser.uid, profile.id).catch(() => {});
    }
    setStudentTab('home');
    setRole('student');
  };

  const handleRequestSelectProfile = (profile: StudentProfile) => {
    if (profile.pinHash) {
      setPinError(null);
      setPinPrompt({ kind: 'student', profile });
      return;
    }
    enterStudentProfile(profile);
  };

  const handleProfileCreated = (profile: StudentProfile) => {
    const next = listStudentProfiles();
    setProfiles(next);
    setParentSelectedProfileId(profile.id);
    if (parentUser?.emailVerified) {
      void createCloudStudentProfile(parentUser.uid, profile).catch(() => {});
    }
    enterStudentProfile(profile);
  };

  const enterParentCabinet = () => {
    void parentPinVersion;
    if (hasParentPin()) {
      setPinError(null);
      setPinPrompt({ kind: 'parent' });
      return;
    }
    setParentSection('overview');
    setRole('parent');
  };

  const handleOpenParent = () => {
    if (isFirebaseConfigured && !parentUser) {
      setRole('parent_auth');
      return;
    }
    enterParentCabinet();
  };

  const handleSwitchToStudent = () => {
    setPinPrompt(null);
    setPinError(null);
    if (activeProfile) {
      setRole('student');
    } else {
      setRole('entry');
    }
  };

  const handleParentSignOut = async () => {
    await signOutParent();
    setParentUser(null);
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
    setParentSection('overview');
    setRole('parent');
  };

  const handleOpenSubject = (subjectId: SubjectId) => {
    if (
      subjectId !== 'istorie' &&
      !hasCleanChunksForSubject(effectiveParentUid, subjectId, activeProfile?.grade)
    ) {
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

  const handleResetAllData = () => {
    clearAllEduMentorStorage();
    setProfiles([]);
    setActiveProfileIdState(null);
    setParentSelectedProfileId(null);
    setTestModeState(false);
    setParentPinVersion((v) => v + 1);
    setRole('entry');
  };

  const renderContent = () => {
    if (role === 'parent_auth') {
      return (
        <ParentAuthPanel
          uiLang={uiLang}
          onChangeUiLang={handleChangeUiLang}
          testMode={testMode}
          onToggleTestMode={() => handleToggleTestMode()}
          onAuthenticated={(user) => {
            setParentUser(user);
            setParentSection('overview');
            setRole('parent');
          }}
          onContinueLocal={() => enterParentCabinet()}
          onBack={handleSwitchToStudent}
        />
      );
    }

    if (role === 'parent') {
      return (
        <ParentShell
          activeSection={parentSection}
          uiLang={uiLang}
          onChangeUiLang={handleChangeUiLang}
          testMode={testMode}
          onToggleTestMode={() => handleToggleTestMode()}
          onSelectSection={setParentSection}
          onExitParent={handleSwitchToStudent}
        >
          <ParentCabinet
            key={`parent-${parentSection}-${dataSyncVersion}`}
            section={parentSection}
            profiles={profiles}
            parentUser={parentUser}
            uiLang={uiLang}
            onChangeUiLang={handleChangeUiLang}
            selectedProfileId={parentSelectedProfileId}
            onSelectProfileId={setParentSelectedProfileId}
            testMode={testMode}
            onToggleTestMode={(enabled) => handleToggleTestMode(enabled)}
            onProfilesChanged={(next) => {
              setProfiles(next);
              if (next.length > 0 && !next.some((item) => item.id === activeProfileId)) {
                setActiveProfileId(next[0].id);
                setActiveProfileIdState(next[0].id);
              } else if (next.length === 0) {
                setActiveProfileId(null);
                setActiveProfileIdState(null);
              }
            }}
            onParentPinChanged={() => setParentPinVersion((v) => v + 1)}
            onParentUserChanged={setParentUser}
            onSyncFromCloud={async () => {
              if (parentUser) await syncFromCloud(parentUser);
            }}
            onSignOutParent={handleParentSignOut}
            onOpenParentAuth={() => setRole('parent_auth')}
            onResetAllData={handleResetAllData}
          />
        </ParentShell>
      );
    }

    if (role === 'student' && activeProfile) {
      return (
        <StudentShell
          profile={activeProfile}
          activeTab={studentTab}
          uiLang={uiLang}
          onChangeUiLang={handleChangeUiLang}
          testMode={testMode}
          onToggleTestMode={() => handleToggleTestMode()}
          onSelectTab={setStudentTab}
          onSwitchProfile={() => setRole('entry')}
          onOpenParent={handleOpenParent}
        >
          {studentTab === 'home' && (
            <StudentHomeView
              key={`home-${dataSyncVersion}-${activeProfile.grade}`}
              profile={activeProfile}
              parentUid={effectiveParentUid}
              uiLang={uiLang}
              testMode={testMode}
              onNavigate={setStudentTab}
              onOpenSubject={handleOpenSubject}
            />
          )}
          {studentTab === 'subjects' && (
            <SubjectList
              key={`subjects-${dataSyncVersion}-${activeProfile.grade}`}
              parentUid={effectiveParentUid}
              grade={activeProfile.grade}
              uiLang={uiLang}
              selectedSubjectId={selectedSubjectId}
              onOpenSubject={handleOpenSubject}
              testMode={testMode}
            />
          )}
          {studentTab === 'tutor' && (
            <TutorWorkspace
              profileId={activeProfile.id}
              grade={activeProfile.grade}
              uiLang={uiLang}
              parentUid={effectiveParentUid}
              syncCloud={canSyncCloud}
              subjectId={selectedSubjectId}
              testMode={testMode}
              onSelectSubject={setSelectedSubjectId}
              onGoToSubjects={() => setStudentTab('subjects')}
              onStartQuizFromChunks={handleStartQuizFromChunks}
            />
          )}
          {studentTab === 'quizzes' && (
            <QuizzesView
              profileId={activeProfile.id}
              grade={activeProfile.grade}
              uiLang={uiLang}
              parentUid={effectiveParentUid}
              syncCloud={canSyncCloud}
              subjectId={selectedSubjectId}
              testMode={testMode}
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
              testMode={testMode}
            />
          )}
          {studentTab === 'progress' && (
            <StudentProgressView
              key={`progress-${dataSyncVersion}-${activeProfile.grade}`}
              profileId={activeProfile.id}
              grade={activeProfile.grade}
              uiLang={uiLang}
              testMode={testMode}
            />
          )}
        </StudentShell>
      );
    }

    return (
      <EntryScreen
        profiles={profiles}
        activeProfileId={activeProfileId}
        uiLang={uiLang}
        onChangeUiLang={handleChangeUiLang}
        testMode={testMode}
        onToggleTestMode={() => handleToggleTestMode()}
        onSelectProfile={handleRequestSelectProfile}
        onProfileCreated={handleProfileCreated}
        onOpenParent={handleOpenParent}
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
      />
    </ErrorBoundary>
  );
}
