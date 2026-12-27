import { useRef, useState } from 'react';
import {
  Cloud,
  Eye,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserRound,
} from 'lucide-react';
import { PinModal } from '@/src/components/PinModal';
import {
  clearParentPin,
  firebaseProjectId,
  hasParentPin,
  isFirebaseConfigured,
  missingFirebaseEnvKeys,
  refreshParentAuthUser,
  resendParentVerificationEmail,
  saveParentPin,
  saveParentPinToCloud,
  type ParentAuthUser,
} from '@/src/modules/auth';
import {
  MAX_STUDENT_PROFILES,
  createCloudStudentProfile,
  createStudentProfile,
  deleteCloudStudentProfileAndData,
  deleteStudentProfile,
  getProfileActiveSubjectIds,
  renameCloudStudentProfile,
  setStudentProfilePin,
  setStudentProfilePinRecord,
  updateCloudStudentGrade,
  updateCloudStudentPinHash,
  updateCloudStudentSubjects,
  updateStudentProfileGrade,
  updateStudentProfileName,
  updateStudentProfileSubjects,
  type StudentProfile,
} from '@/src/modules/profiles';
import {
  addCustomSubject,
  archiveTextbooksForGrade,
  deleteAllTextbooksAndChunksForParent,
  deleteTextbooksForGrade,
  listActiveBooksForStudent,
  listCustomSubjects,
  listLocalTextbookChunks,
  listLocalTextbooks,
  listSubjects,
  removeCustomSubject,
} from '@/src/modules/textbookBase';
import {
  MOLDOVA_CURRICULUM_LABEL,
  getLanguageBadgeLabel,
} from '@/src/shared/curriculum';
import { UI_TEXT, formatGradeLabel, interpolate } from '@/src/shared/i18n';
import { GRADE_LEVELS, type GradeLevel, type SubjectId, type UiLanguage } from '@/src/shared/types';
import { DeleteProfileModal } from './DeleteProfileModal';
import { PromoteStudentModal, type PromoteBookAction } from './PromoteStudentModal';

interface ParentSettingsProps {
  profiles: StudentProfile[];
  parentUser: ParentAuthUser | null;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  testMode: boolean;
  onToggleTestMode: (enabled: boolean) => void;
  onProfilesChanged: (profiles: StudentProfile[]) => void;
  onProfileDeleted?: (deletedProfileId: string, nextProfiles: StudentProfile[]) => void;
  onSubjectsChanged?: () => void;
  onTextbooksChanged?: () => void;
  onParentPinChanged: () => void;
  onParentUserChanged: (user: ParentAuthUser | null) => void;
  onSyncFromCloud: () => Promise<void>;
  onSignOutParent: () => Promise<void>;
  onOpenParentAuth: () => void;
  onClearLocalCache: () => Promise<void>;
  onResetAllData: () => void;
  isDemoMode?: boolean;
}

type PinDialogState =
  | { kind: 'parent_setup'; hasExistingPin: boolean }
  | { kind: 'student_setup'; profileId: string; profileName: string; hasExistingPin: boolean }
  | null;

export function ParentSettings({
  profiles,
  parentUser,
  uiLang,
  onChangeUiLang: _onChangeUiLang,
  testMode,
  onToggleTestMode,
  onProfilesChanged,
  onProfileDeleted,
  onSubjectsChanged,
  onTextbooksChanged,
  onParentPinChanged,
  onParentUserChanged,
  onSyncFromCloud,
  onSignOutParent,
  onOpenParentAuth,
  onClearLocalCache,
  onResetAllData,
  isDemoMode = false,
}: ParentSettingsProps) {
  const t = UI_TEXT[uiLang].settings;
  const c = UI_TEXT[uiLang].common;
  const pText = UI_TEXT[uiLang].pin;
  const demoText = UI_TEXT[uiLang].demo;

  const newProfileInputRef = useRef<HTMLInputElement | null>(null);
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileGrade, setNewProfileGrade] = useState<GradeLevel>(6);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [pinDialog, setPinDialog] = useState<PinDialogState>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentProfile | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [promoteTarget, setPromoteTarget] = useState<{
    profile: StudentProfile;
    targetGrade: GradeLevel;
    activeBooksCount: number;
  } | null>(null);
  const [promoteBusy, setPromoteBusy] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [clearCacheBusy, setClearCacheBusy] = useState(false);
  const [confirmDeleteLegacyBooks, setConfirmDeleteLegacyBooks] = useState(false);
  const [legacyBooksBusy, setLegacyBooksBusy] = useState(false);
  const [legacyTick, setLegacyTick] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [customTitleRu, setCustomTitleRu] = useState('');
  const [customTitleRo, setCustomTitleRo] = useState('');
  const [localSubjectsTick, setLocalSubjectsTick] = useState(0);

  const parentHasPin = !isDemoMode && hasParentPin();
  const mutationsLocked = isDemoMode || !parentUser;
  const canWriteCloud = Boolean(!isDemoMode && isFirebaseConfigured && parentUser?.emailVerified);
  void localSubjectsTick;
  void legacyTick;
  const allSubjects = listSubjects(isDemoMode ? null : parentUser?.uid ?? null);
  const customSubjects = listCustomSubjects(isDemoMode ? null : parentUser?.uid ?? null);
  const ownerIdForLegacy = isDemoMode ? null : (parentUser?.uid ?? null);
  const legacyBooks = ownerIdForLegacy
    ? listLocalTextbooks().filter((b) => b.parentUid === ownerIdForLegacy)
    : [];
  const legacyBookIds = new Set(legacyBooks.map((b) => b.id));
  const legacyChunksCount = ownerIdForLegacy
    ? listLocalTextbookChunks().filter(
        (c) => c.parentUid === ownerIdForLegacy || legacyBookIds.has(c.textbookId),
      ).length
    : 0;

  const handleAddProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mutationsLocked || !parentUser) return;
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    const created = createStudentProfile(
      {
        displayName: trimmed,
        grade: newProfileGrade,
        language: uiLang,
      },
      parentUser.uid,
    );
    if (!created) return;
    setNewProfileName('');
    setNewProfileGrade(6);
    onProfilesChanged([...profiles, created]);

    if (canWriteCloud && parentUser) {
      try {
        await createCloudStudentProfile(parentUser.uid, created);
        setFeedback(
          uiLang === 'ru'
            ? `Профиль «${created.displayName}» (${formatGradeLabel(created.grade, uiLang)}) добавлен и сохранён в Firestore.`
            : `Profilul „${created.displayName}” (${formatGradeLabel(created.grade, uiLang)}) a fost adăugat în Firestore.`,
        );
      } catch {
        setFeedback(
          uiLang === 'ru'
            ? `Профиль «${created.displayName}» сохранён локально (ошибка записи в Firestore).`
            : `Profilul „${created.displayName}” a fost salvat local (eroare Firestore).`,
        );
      }
    } else {
      setFeedback(
        uiLang === 'ru'
          ? `Профиль «${created.displayName}» (${formatGradeLabel(created.grade, uiLang)}) добавлен локально.`
          : `Profilul „${created.displayName}” (${formatGradeLabel(created.grade, uiLang)}) a fost adăugat local.`,
      );
    }
  };

  const handleSaveRename = async (profileId: string) => {
    if (mutationsLocked) return;
    const trimmed = editingName.trim();
    if (!trimmed) return;
    const updated = updateStudentProfileName(profileId, trimmed);
    onProfilesChanged(updated);
    setEditingId(null);
    setEditingName('');

    if (canWriteCloud && parentUser) {
      try {
        await renameCloudStudentProfile(parentUser.uid, profileId, trimmed);
        setFeedback(
          uiLang === 'ru'
            ? 'Имя профиля обновлено локально и в Firestore.'
            : 'Numele profilului a fost actualizat local și în Firestore.',
        );
      } catch {
        setFeedback(
          uiLang === 'ru'
            ? 'Имя обновлено локально (ошибка синхронизации Firestore).'
            : 'Numele a fost actualizat local (eroare Firestore).',
        );
      }
    } else {
      setFeedback(
        uiLang === 'ru' ? 'Имя профиля обновлено локально.' : 'Numele profilului a fost actualizat local.',
      );
    }
  };

  const handleRequestChangeGrade = (profile: StudentProfile, nextGrade: GradeLevel) => {
    if (mutationsLocked || nextGrade === profile.grade) return;
    const activeBooksCount = listActiveBooksForStudent(parentUser?.uid ?? null, {
      studentId: profile.id,
      grade: profile.grade,
    }).length;
    setPromoteTarget({ profile, targetGrade: nextGrade, activeBooksCount });
  };

  const handleConfirmPromoteGrade = async (bookAction: PromoteBookAction) => {
    if (mutationsLocked || !promoteTarget || promoteBusy) return;
    const { profile, targetGrade } = promoteTarget;
    const previousGrade = profile.grade;
    setPromoteBusy(true);

    try {
      const updated = updateStudentProfileGrade(profile.id, targetGrade);
      onProfilesChanged(updated);

      let bookNote = '';
      if (bookAction === 'archive') {
        const res = await archiveTextbooksForGrade(
          parentUser?.uid ?? null,
          previousGrade,
          profile.id,
          { syncCloud: canWriteCloud },
        );
        if (res.archivedCount > 0) {
          onTextbooksChanged?.();
          bookNote =
            uiLang === 'ru'
              ? ` Учебники за ${formatGradeLabel(previousGrade, uiLang)} перенесены в архив: ${res.archivedCount}.`
              : ` Manualele pentru ${formatGradeLabel(previousGrade, uiLang)} au fost arhivate: ${res.archivedCount}.`;
        }
      } else if (bookAction === 'delete') {
        const res = await deleteTextbooksForGrade(parentUser?.uid ?? null, previousGrade, {
          studentId: profile.id,
          includeArchived: false,
          syncCloud: canWriteCloud,
        });
        if (res.deletedBooksCount > 0) {
          onTextbooksChanged?.();
          bookNote =
            uiLang === 'ru'
              ? ` Удалено учебников за ${formatGradeLabel(previousGrade, uiLang)}: ${res.deletedBooksCount} (статистика сохранена).`
              : ` Manuale șterse pentru ${formatGradeLabel(previousGrade, uiLang)}: ${res.deletedBooksCount} (statistica se păstrează).`;
        }
      }

      if (canWriteCloud && parentUser) {
        try {
          await updateCloudStudentGrade(parentUser.uid, profile.id, targetGrade);
          setFeedback(
            uiLang === 'ru'
              ? `Класс ученика «${profile.displayName}» изменён на ${formatGradeLabel(targetGrade, uiLang)} (история сохранена).${bookNote}`
              : `Clasa elevului „${profile.displayName}” a fost schimbată în ${formatGradeLabel(targetGrade, uiLang)} (istoricul se păstrează).${bookNote}`,
          );
        } catch {
          setFeedback(
            uiLang === 'ru'
              ? `Класс изменён локально (ошибка синхронизации Firestore).${bookNote}`
              : `Clasa a fost schimbată local (eroare Firestore).${bookNote}`,
          );
        }
      } else {
        setFeedback(
          uiLang === 'ru'
            ? `Класс ученика «${profile.displayName}» изменён на ${formatGradeLabel(targetGrade, uiLang)} (история сохранена).${bookNote}`
            : `Clasa elevului „${profile.displayName}” a fost schimbată în ${formatGradeLabel(targetGrade, uiLang)} (istoricul se păstrează).${bookNote}`,
        );
      }

      setPromoteTarget(null);
    } finally {
      setPromoteBusy(false);
    }
  };

  const handleToggleStudentSubject = async (profile: StudentProfile, subjectId: SubjectId) => {
    if (mutationsLocked) return;
    const currentIds = getProfileActiveSubjectIds(profile);
    const hasSubject = currentIds.includes(subjectId);
    if (hasSubject && currentIds.length <= 1) {
      setFeedback(t.activeSubjectsMinHint);
      return;
    }
    const nextIds = hasSubject
      ? currentIds.filter((id) => id !== subjectId)
      : [...currentIds, subjectId];
    const updated = updateStudentProfileSubjects(profile.id, nextIds);
    onProfilesChanged(updated);
    onSubjectsChanged?.();

    if (canWriteCloud && parentUser) {
      try {
        await updateCloudStudentSubjects(parentUser.uid, profile.id, nextIds);
      } catch {
        setFeedback(
          uiLang === 'ru'
            ? 'Список предметов обновлён локально (ошибка синхронизации Firestore).'
            : 'Lista materiilor a fost actualizată local (eroare Firestore).',
        );
      }
    }
  };

  const handleAddCustomSubject = (event: React.FormEvent) => {
    event.preventDefault();
    if (mutationsLocked || !parentUser) return;
    const ru = customTitleRu.trim();
    const ro = customTitleRo.trim();
    if (!ru && !ro) return;
    const created = addCustomSubject(parentUser.uid, { titleRu: ru, titleRo: ro });
    if (!created) return;
    setCustomTitleRu('');
    setCustomTitleRo('');
    setLocalSubjectsTick((v) => v + 1);
    onSubjectsChanged?.();
    setFeedback(
      interpolate(t.customSubjectAdded, {
        name: uiLang === 'ro' ? created.titleRo : created.titleRu,
      }),
    );
  };

  const handleRemoveCustomSubject = (subjectId: SubjectId) => {
    if (mutationsLocked || !parentUser) return;
    const removed = removeCustomSubject(parentUser.uid, subjectId);
    if (!removed) return;
    setLocalSubjectsTick((v) => v + 1);
    onSubjectsChanged?.();
    setFeedback(t.customSubjectRemoved);
  };

  const handleConfirmDeleteProfile = async (profile: StudentProfile) => {
    if (mutationsLocked || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);

    try {
      let deletedSubDocs = 0;
      if (canWriteCloud && parentUser) {
        const result = await deleteCloudStudentProfileAndData(parentUser.uid, profile.id);
        deletedSubDocs = result.deletedSubDocs;
      }

      const updatedAll = deleteStudentProfile(profile.id);
      const ownedRemaining = parentUser
        ? updatedAll.filter((item) => item.ownerUid === parentUser.uid)
        : updatedAll;

      if (onProfileDeleted) {
        onProfileDeleted(profile.id, ownedRemaining);
      } else {
        onProfilesChanged(ownedRemaining);
      }

      setDeleteTarget(null);
      setFeedback(
        canWriteCloud && parentUser
          ? interpolate(t.deleteProfileSuccessCloud, {
              name: profile.displayName,
              count: deletedSubDocs,
            })
          : interpolate(t.deleteProfileSuccessLocal, {
              name: profile.displayName,
            }),
      );

      if (ownedRemaining.length === 0) {
        window.setTimeout(() => {
          newProfileInputRef.current?.focus();
        }, 50);
      }
    } catch {
      setDeleteError(t.deleteProfileErrorCloud);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleClearCacheClick = async () => {
    if (mutationsLocked || clearCacheBusy) return;
    setClearCacheBusy(true);
    try {
      await onClearLocalCache();
      setConfirmClearCache(false);
      setLocalSubjectsTick((v) => v + 1);
      setLegacyTick((v) => v + 1);
      setFeedback(t.resetDoneNotice);
    } finally {
      setClearCacheBusy(false);
    }
  };

  const handleDeleteAllLegacyBooks = async () => {
    if (mutationsLocked || !parentUser || legacyBooksBusy) return;
    setLegacyBooksBusy(true);
    try {
      const result = await deleteAllTextbooksAndChunksForParent(parentUser.uid, {
        syncCloud: canWriteCloud,
      });
      setConfirmDeleteLegacyBooks(false);
      setLegacyTick((v) => v + 1);
      onTextbooksChanged?.();
      setFeedback(
        uiLang === 'ru'
          ? `Удалено старых учебников: ${result.deletedBooksCount}, фрагментов: ${result.deletedChunksCount}. Вся статистика и история тестов сохранены.`
          : `Manuale vechi șterse: ${result.deletedBooksCount}, fragmente: ${result.deletedChunksCount}. Istoricul și statistica testelor au fost păstrate.`,
      );
    } catch {
      setFeedback(
        uiLang === 'ru'
          ? 'Не удалось полностью удалить старые учебники из облака. Проверьте интернет и попробуйте снова.'
          : 'Nu s-au putut șterge toate manualele vechi din cloud. Verifică internetul și încearcă din nou.',
      );
    } finally {
      setLegacyBooksBusy(false);
    }
  };

  const handleClearStudentPin = async (profile: StudentProfile) => {
    if (mutationsLocked) return;
    const updated = setStudentProfilePinRecord(profile.id, null);
    onProfilesChanged(updated);

    if (canWriteCloud && parentUser) {
      try {
        await updateCloudStudentPinHash(parentUser.uid, profile.id, null);
        setFeedback(
          uiLang === 'ru'
            ? `PIN для профиля «${profile.displayName}» снят.`
            : `Codul PIN pentru „${profile.displayName}” a fost eliminat.`,
        );
      } catch {
        setFeedback(
          uiLang === 'ru' ? 'PIN снят локально (ошибка Firestore).' : 'PIN eliminat local (eroare Firestore).',
        );
      }
    } else {
      setFeedback(
        uiLang === 'ru'
          ? `PIN для профиля «${profile.displayName}» снят.`
          : `Codul PIN pentru „${profile.displayName}” a fost eliminat.`,
      );
    }
  };

  const handleClearParentPin = async () => {
    if (mutationsLocked) return;
    clearParentPin();
    onParentPinChanged();

    if (canWriteCloud && parentUser) {
      try {
        await saveParentPinToCloud(parentUser, null, testMode);
        setFeedback(
          uiLang === 'ru'
            ? 'PIN-код родителя отключён (локально и в Firestore).'
            : 'Codul PIN al părintelui a fost dezactivat (local și în Firestore).',
        );
      } catch {
        setFeedback(
          uiLang === 'ru'
            ? 'PIN-код родителя отключён локально (не удалось обновить Firestore).'
            : 'Codul PIN al părintelui a fost dezactivat local (eroare Firestore).',
        );
      }
    } else {
      setFeedback(
        uiLang === 'ru'
          ? 'PIN-код родителя отключён локально.'
          : 'Codul PIN al părintelui a fost dezactivat local.',
      );
    }
  };

  const handlePinSubmit = async (pin: string) => {
    if (mutationsLocked || !pinDialog) return;
    setPinError(null);
    try {
      if (pinDialog.kind === 'parent_setup') {
        const record = await saveParentPin(pin);
        onParentPinChanged();
        if (canWriteCloud && parentUser) {
          try {
            await saveParentPinToCloud(parentUser, record, testMode);
            setFeedback(
              uiLang === 'ru'
                ? 'PIN-код родителя сохранён (SHA-256, локально и в Firestore).'
                : 'PIN-ul părintelui a fost salvat (SHA-256, local și în Firestore).',
            );
          } catch {
            setFeedback(
              uiLang === 'ru'
                ? 'PIN-код родителя сохранён локально (не удалось сохранить в Firestore).'
                : 'PIN-ul părintelui a fost salvat local (eroare Firestore).',
            );
          }
        } else {
          setFeedback(
            uiLang === 'ru'
              ? 'PIN-код родителя сохранён локально (SHA-256).'
              : 'PIN-ul părintelui a fost salvat local (SHA-256).',
          );
        }
      } else {
        const updated = await setStudentProfilePin(pinDialog.profileId, pin);
        onProfilesChanged(updated);
        const saved = updated.find((item) => item.id === pinDialog.profileId);

        if (canWriteCloud && parentUser && saved) {
          try {
            await updateCloudStudentPinHash(parentUser.uid, saved.id, saved.pinHash);
            setFeedback(
              uiLang === 'ru'
                ? `Новый PIN для «${pinDialog.profileName}» сохранён (SHA-256, локально и в Firestore).`
                : `Noul PIN pentru „${pinDialog.profileName}” a fost salvat (SHA-256, local și Firestore).`,
            );
          } catch {
            setFeedback(
              uiLang === 'ru'
                ? `PIN сохранён локально (ошибка Firestore).`
                : `PIN salvat local (eroare Firestore).`,
            );
          }
        } else {
          setFeedback(
            uiLang === 'ru'
              ? `Новый PIN для «${pinDialog.profileName}» сохранён.`
              : `Noul PIN pentru „${pinDialog.profileName}” a fost salvat.`,
          );
        }
      }
      setPinDialog(null);
    } catch {
      setPinError(pText.saveError);
    }
  };

  const handleResendVerification = async () => {
    setCloudBusy(true);
    try {
      await resendParentVerificationEmail();
      setFeedback(
        uiLang === 'ru'
          ? 'Письмо для подтверждения email отправлено повторно.'
          : 'Emailul de confirmare a fost retrimis.',
      );
    } catch {
      setFeedback(
        uiLang === 'ru'
          ? 'Не удалось отправить письмо повторно. Попробуйте позже.'
          : 'Nu s-a putut retrimite emailul. Încearcă mai târziu.',
      );
    } finally {
      setCloudBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setCloudBusy(true);
    try {
      const refreshed = await refreshParentAuthUser();
      onParentUserChanged(refreshed);
      setFeedback(
        refreshed?.emailVerified ? t.emailVerified : t.emailNotVerified,
      );
    } catch {
      setFeedback(
        uiLang === 'ru'
          ? 'Не удалось обновить статус аккаунта.'
          : 'Nu s-a putut actualiza starea contului.',
      );
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSyncClick = async () => {
    setCloudBusy(true);
    try {
      await onSyncFromCloud();
      setFeedback(
        uiLang === 'ru'
          ? 'Профили синхронизированы из Firestore.'
          : 'Profilurile au fost sincronizate din Firestore.',
      );
    } catch {
      setFeedback(
        uiLang === 'ru'
          ? 'Ошибка синхронизации с Firestore. Проверьте правила и подтверждение email.'
          : 'Eroare de sincronizare cu Firestore. Verifică regulile și emailul.',
      );
    } finally {
      setCloudBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {isDemoMode && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#BFD3DF] bg-[#E9F0F4] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-[#173E53]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">{demoText.settingsBannerTitle}</p>
              <p className="text-xs leading-relaxed opacity-90">{demoText.settingsBannerDesc}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenParentAuth}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white hover:bg-[#173E53] whitespace-nowrap shrink-0"
          >
            {demoText.signInBtn}
          </button>
        </div>
      )}

      {feedback && (
        <p className="rounded-xl border border-[#CBD2DC] bg-white px-4 py-3 text-sm text-[#141923]">
          {feedback}
        </p>
      )}

      {/* Язык интерфейса — управляется из шапки */}
      <div className="flex items-center gap-2.5 rounded-xl border border-[#E2E6EC] bg-white px-4 py-3 text-xs text-[#526071]">
        <Globe className="h-4 w-4 shrink-0 text-[#1E4E68]" aria-hidden="true" />
        <span>{t.uiLangManagedInHeader}</span>
      </div>

      {/* Parent account & cloud sync status */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {t.cloudTitle}
              </h2>
            </div>
            {!isFirebaseConfigured ? (
              <div className="space-y-2 text-sm text-[#526071]">
                <p>{t.envMissing}</p>
                <p className="font-mono text-xs text-[#8F4F0E]">
                  {t.missingKeys} {missingFirebaseEnvKeys.join(', ')}
                </p>
              </div>
            ) : !parentUser ? (
              <p className="text-sm text-[#526071]">
                {interpolate(t.projectConnected, { projectId: firebaseProjectId ?? '—' })}
              </p>
            ) : (
              <div className="space-y-1 text-sm text-[#526071]">
                <p>
                  {t.account} <span className="font-medium text-[#141923]">{parentUser.email}</span>
                </p>
                <p className="text-xs text-[#6E7C8E]">
                  {t.project} {firebaseProjectId} ·{' '}
                  {parentUser.emailVerified ? t.emailVerified : t.emailNotVerified}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isFirebaseConfigured && !parentUser && (
              <button
                type="button"
                onClick={onOpenParentAuth}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white hover:bg-[#173E53] whitespace-nowrap shrink-0"
              >
                {t.signInBtn}
              </button>
            )}

            {isFirebaseConfigured && parentUser && parentUser.emailVerified && (
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleSyncClick()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2 text-sm font-medium text-[#141923] hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{t.syncBtn}</span>
              </button>
            )}

            {isFirebaseConfigured && parentUser && (
              <button
                type="button"
                onClick={() => void onSignOutParent()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] hover:text-[#141923] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{t.signOutBtn}</span>
              </button>
            )}
          </div>
        </div>

        {isFirebaseConfigured && parentUser && !parentUser.emailVerified && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-[#5C3409]">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
              <span>{t.verifyBanner}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleRefreshVerification()}
                className="min-h-[38px] rounded-lg bg-[#8F4F0E] px-3 text-xs font-medium text-white hover:bg-[#75400B] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {t.checkStatus}
              </button>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleResendVerification()}
                className="min-h-[38px] rounded-lg border border-[#E5C9A8] bg-white px-3 text-xs font-medium text-[#5C3409] hover:bg-[#FAF3EA] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {t.resendEmail}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Режим «Тест / Проверка» */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-[#8F4F0E]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {t.testModeTitle}
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-relaxed text-[#526071]">{t.testModeDesc}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={testMode}
            disabled={isDemoMode}
            onClick={() => onToggleTestMode(!testMode)}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 ${
              testMode
                ? 'bg-[#8F4F0E] text-white hover:bg-[#75400B]'
                : 'border border-[#CBD2DC] bg-[#F6F7F9] text-[#141923] hover:bg-[#E9F0F4]'
            }`}
          >
            {testMode ? t.testModeOn : t.testModeOff}
          </button>
        </div>
      </div>

      {/* Профили учеников (5–12 классы) */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="font-editorial text-lg font-semibold text-[#141923]">
            {t.profilesTitle}
          </h2>
          <p className="text-sm text-[#526071]">
            {interpolate(t.profilesDesc, { max: MAX_STUDENT_PROFILES })}
          </p>
        </div>

        <div className="divide-y divide-[#E2E6EC]">
          {profiles.length === 0 ? (
            <p className="py-3 text-sm text-[#526071]">{t.noProfiles}</p>
          ) : (
            profiles.map((profile) => {
              const activeIds = getProfileActiveSubjectIds(profile);
              return (
                <div key={profile.id} className="space-y-3 py-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F0F2F5] text-[#526071]">
                        <UserRound className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {editingId === profile.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={editingName}
                            maxLength={60}
                            onChange={(event) => setEditingName(event.target.value)}
                            className="min-h-[40px] rounded-lg border border-[#CBD2DC] px-3 text-sm text-[#141923]"
                            placeholder={t.studentNamePlaceholder}
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(profile.id)}
                            className="min-h-[40px] rounded-lg bg-[#1E4E68] px-3 text-xs font-medium text-white whitespace-nowrap shrink-0"
                          >
                            {c.save}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="min-h-[40px] rounded-lg border border-[#E2E6EC] px-3 text-xs font-medium text-[#526071] whitespace-nowrap shrink-0"
                          >
                            {c.cancel}
                          </button>
                        </div>
                      ) : (
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#141923]">
                            {profile.displayName}
                          </p>
                          <p className="text-xs text-[#6E7C8E]">
                            {formatGradeLabel(profile.grade, uiLang)} ·{' '}
                            {getLanguageBadgeLabel(profile.language ?? uiLang)} ·{' '}
                            {profile.pinHash ? t.pinSet : c.noPin}
                          </p>
                          <p className="text-[11px] text-[#526071]">
                            {MOLDOVA_CURRICULUM_LABEL[uiLang]}
                          </p>
                        </div>
                      )}
                    </div>

                    {editingId !== profile.id && (
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`${c.grade} · ${profile.displayName}`}
                          value={profile.grade}
                          disabled={mutationsLocked}
                          onChange={(event) =>
                            handleRequestChangeGrade(profile, Number(event.target.value) as GradeLevel)
                          }
                          className="min-h-[40px] rounded-lg border border-[#CBD2DC] bg-[#F6F7F9] px-2.5 text-xs font-medium text-[#141923] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {GRADE_LEVELS.map((g) => (
                            <option key={g} value={g}>
                              {formatGradeLabel(g, uiLang)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={mutationsLocked}
                          onClick={() => {
                            setEditingId(profile.id);
                            setEditingName(profile.displayName);
                          }}
                          className="min-h-[40px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {c.rename}
                        </button>
                        <button
                          type="button"
                          disabled={mutationsLocked}
                          onClick={() => {
                            setPinError(null);
                            setPinDialog({
                              kind: 'student_setup',
                              profileId: profile.id,
                              profileName: profile.displayName,
                              hasExistingPin: Boolean(profile.pinHash),
                            });
                          }}
                          className="min-h-[40px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {profile.pinHash ? t.changePin : t.setPin}
                        </button>
                        <button
                          type="button"
                          disabled={mutationsLocked}
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(profile);
                          }}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#9F2B2B] hover:bg-[#FDF2F2] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.deleteProfileBtn}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Выбор активных предметов отдельно для каждого ребёнка */}
                  <div className="space-y-2 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] p-3.5">
                    <p className="text-xs font-medium text-[#526071]">{t.activeSubjectsLabel}</p>
                    <div className="flex flex-wrap gap-2">
                      {allSubjects.map((subject) => {
                        const checked = activeIds.includes(subject.id);
                        return (
                          <label
                            key={subject.id}
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              checked
                                ? 'border-[#1E4E68] bg-[#E9F0F4] text-[#173E53]'
                                : 'border-[#E2E6EC] bg-white text-[#526071] hover:border-[#CBD2DC]'
                            } ${mutationsLocked ? 'cursor-not-allowed opacity-60' : ''}`}
                          >
                            <input
                              type="checkbox"
                              disabled={mutationsLocked}
                              checked={checked}
                              onChange={() => void handleToggleStudentSubject(profile, subject.id)}
                              className="h-3.5 w-3.5 accent-[#1E4E68]"
                            />
                            <span>
                              {uiLang === 'ro'
                                ? subject.shortTitleRo
                                : subject.shortTitleRu ?? subject.titleRu}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {profiles.length < MAX_STUDENT_PROFILES && (
          <form
            onSubmit={(event) => void handleAddProfile(event)}
            className="flex flex-col gap-2.5 pt-2 sm:flex-row"
          >
            <input
              ref={newProfileInputRef}
              type="text"
              disabled={mutationsLocked}
              value={newProfileName}
              maxLength={60}
              onChange={(event) => setNewProfileName(event.target.value)}
              placeholder={mutationsLocked ? demoText.readOnlyNotice : t.newStudentPlaceholder}
              className="min-h-[44px] flex-1 rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50"
            />
            <select
              aria-label={c.grade}
              disabled={mutationsLocked}
              value={newProfileGrade}
              onChange={(event) => setNewProfileGrade(Number(event.target.value) as GradeLevel)}
              className="min-h-[44px] rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {GRADE_LEVELS.map((g) => (
                <option key={g} value={g}>
                  {formatGradeLabel(g, uiLang)}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={mutationsLocked || !newProfileName.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.addStudentBtn}</span>
            </button>
          </form>
        )}
      </div>

      {/* Свои предметы родителя (RU / RO) */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-editorial text-lg font-semibold text-[#141923]">
            {t.customSubjectsTitle}
          </h2>
          <p className="text-sm text-[#526071]">{t.customSubjectsDesc}</p>
        </div>

        <form onSubmit={handleAddCustomSubject} className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1fr_auto]">
          <input
            type="text"
            disabled={mutationsLocked}
            value={customTitleRu}
            maxLength={100}
            onChange={(event) => setCustomTitleRu(event.target.value)}
            placeholder={mutationsLocked ? demoText.readOnlyNotice : t.customSubjectRuPlaceholder}
            className="min-h-[44px] rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          />
          <input
            type="text"
            disabled={mutationsLocked}
            value={customTitleRo}
            maxLength={100}
            onChange={(event) => setCustomTitleRo(event.target.value)}
            placeholder={mutationsLocked ? demoText.readOnlyNotice : t.customSubjectRoPlaceholder}
            className="min-h-[44px] rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={mutationsLocked || (!customTitleRu.trim() && !customTitleRo.trim())}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.customSubjectAddBtn}</span>
          </button>
        </form>

        {customSubjects.length === 0 ? (
          <p className="text-xs text-[#6E7C8E]">{t.customSubjectEmpty}</p>
        ) : (
          <ul className="divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
            {customSubjects.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#141923]">
                    {item.titleRu} / {item.titleRo}
                  </p>
                  <p className="font-mono text-[11px] text-[#6E7C8E]">{item.id}</p>
                </div>
                <button
                  type="button"
                  disabled={mutationsLocked}
                  aria-label={`${c.delete} ${item.titleRu}`}
                  onClick={() => handleRemoveCustomSubject(item.id)}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[#E2E6EC] bg-white text-[#9F2B2B] hover:bg-[#FDF2F2] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Локальный PIN родителя */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {t.parentPinTitle}
              </h2>
            </div>
            <p className="text-sm text-[#526071]">
              {parentHasPin ? t.parentPinOn : t.parentPinOff}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={mutationsLocked}
              onClick={() => {
                setPinError(null);
                setPinDialog({ kind: 'parent_setup', hasExistingPin: parentHasPin });
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {parentHasPin ? t.parentPinChange : t.parentPinSet}
            </button>
            {parentHasPin && (
              <button
                type="button"
                disabled={mutationsLocked}
                onClick={() => void handleClearParentPin()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {t.parentPinDisable}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Очистка старых загруженных учебников (Firestore + localStorage) */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-[#8F4F0E]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {uiLang === 'ru'
                  ? 'Старые загруженные учебники (очистка базы)'
                  : 'Manuale vechi încărcate (curățare bază)'}
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-relaxed text-[#526071]">
              {uiLang === 'ru'
                ? 'Учебники больше не нужны для уроков и тестов. Здесь можно безопасно удалить старые файлы и фрагменты из облака и браузера — профили детей и многолетняя статистика сохранятся.'
                : 'Manualele nu mai sunt necesare pentru lecții și teste. Aici poți șterge în siguranță vechile manuale și fragmente — profilurile copiilor și statistica multianuală rămân intacte.'}
            </p>
            <p className="text-xs font-medium text-[#6E7C8E] tabular-nums">
              {uiLang === 'ru'
                ? `Найдено в базе: учебников — ${legacyBooks.length}, фрагментов — ${legacyChunksCount}`
                : `Găsite în bază: manuale — ${legacyBooks.length}, fragmente — ${legacyChunksCount}`}
            </p>
          </div>

          {(legacyBooks.length > 0 || legacyChunksCount > 0) && (
            confirmDeleteLegacyBooks ? (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={legacyBooksBusy || mutationsLocked}
                  onClick={() => void handleDeleteAllLegacyBooks()}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#9F2B2B] px-4 py-2 text-xs font-medium text-white hover:bg-[#822121] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {legacyBooksBusy
                    ? c.loading
                    : uiLang === 'ru'
                      ? 'Подтвердить удаление'
                      : 'Confirmă ștergerea'}
                </button>
                <button
                  type="button"
                  disabled={legacyBooksBusy}
                  onClick={() => setConfirmDeleteLegacyBooks(false)}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-3.5 text-xs font-medium text-[#526071] whitespace-nowrap shrink-0"
                >
                  {c.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={mutationsLocked}
                onClick={() => setConfirmDeleteLegacyBooks(true)}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-xs font-medium text-[#9F2B2B] hover:bg-[#FDF2F2] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {uiLang === 'ru'
                    ? 'Удалить старые учебники'
                    : 'Șterge manualele vechi'}
                </span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Сброс локального кэша и черновиков */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#8F4F0E]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {t.resetTitle}
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-relaxed text-[#526071]">{t.resetDesc}</p>
          </div>
          {confirmClearCache ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={clearCacheBusy}
                onClick={() => void handleClearCacheClick()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#8F4F0E] px-4 py-2 text-sm font-medium text-white hover:bg-[#75400B] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {clearCacheBusy ? c.loading : t.confirmReset}
              </button>
              <button
                type="button"
                disabled={clearCacheBusy}
                onClick={() => setConfirmClearCache(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] whitespace-nowrap shrink-0"
              >
                {c.cancel}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={mutationsLocked}
              onClick={() => {
                setConfirmReset(false);
                setConfirmClearCache(true);
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] px-4 py-2 text-sm font-medium text-[#5C3409] hover:bg-[#F5E7D5] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {t.resetBtn}
            </button>
          )}
        </div>

        <div className="border-t border-[#E2E6EC] pt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-xs leading-relaxed text-[#6E7C8E]">{t.resetAndSignOutWarn}</p>
          {confirmReset ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setConfirmReset(false);
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#9F2B2B] px-3.5 text-xs font-medium text-white hover:bg-[#822121] whitespace-nowrap shrink-0"
              >
                {t.resetAndSignOutConfirm}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-3.5 text-xs font-medium text-[#526071] whitespace-nowrap shrink-0"
              >
                {c.cancel}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={mutationsLocked}
              onClick={() => {
                setConfirmClearCache(false);
                setConfirmReset(true);
              }}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-3.5 text-xs font-medium text-[#9F2B2B] hover:bg-[#FDF2F2] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {t.resetAndSignOutBtn}
            </button>
          )}
        </div>
      </div>

      <PromoteStudentModal
        profile={promoteTarget?.profile ?? null}
        targetGrade={promoteTarget?.targetGrade ?? null}
        activeBooksCount={promoteTarget?.activeBooksCount ?? 0}
        uiLang={uiLang}
        busy={promoteBusy}
        onCancel={() => {
          if (promoteBusy) return;
          setPromoteTarget(null);
        }}
        onConfirm={handleConfirmPromoteGrade}
      />

      <DeleteProfileModal
        profile={deleteTarget}
        uiLang={uiLang}
        busy={deleteBusy}
        willDeleteCloud={canWriteCloud}
        errorMessage={deleteError}
        onCancel={() => {
          if (deleteBusy) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        onConfirm={handleConfirmDeleteProfile}
      />

      <PinModal
        open={pinDialog !== null}
        mode="setup"
        title={
          pinDialog?.kind === 'parent_setup'
            ? pText.setupParentTitle
            : interpolate(pText.setupStudentTitle, { name: pinDialog?.profileName ?? '' })
        }
        description={
          pinDialog?.hasExistingPin ? pText.resetChildPinDesc : pText.setupDesc
        }
        confirmLabel={pText.setupConfirm}
        cancelLabel={c.cancel}
        mismatchError={pText.mismatch}
        invalidError={pText.invalid4}
        errorMessage={pinError}
        onCancel={() => {
          setPinDialog(null);
          setPinError(null);
        }}
        onSubmit={handlePinSubmit}
        dangerActionLabel={
          pinDialog?.hasExistingPin ? pText.disablePinAction : undefined
        }
        onDangerAction={
          pinDialog?.hasExistingPin
            ? async () => {
                if (pinDialog.kind === 'parent_setup') {
                  await handleClearParentPin();
                } else {
                  const target = profiles.find((item) => item.id === pinDialog.profileId);
                  if (target) {
                    await handleClearStudentPin(target);
                  }
                }
                setPinDialog(null);
                setPinError(null);
              }
            : undefined
        }
      />
    </div>
  );
}
