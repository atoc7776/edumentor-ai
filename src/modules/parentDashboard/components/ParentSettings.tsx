import { useState } from 'react';
import {
  Cloud,
  Eye,
  Globe,
  KeyRound,
  LogOut,
  MailCheck,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserRound,
} from 'lucide-react';
import { LanguageToggle } from '@/src/components/LanguageToggle';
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
  type ParentAuthUser,
} from '@/src/modules/auth';
import {
  MAX_STUDENT_PROFILES,
  createCloudStudentProfile,
  createStudentProfile,
  deleteCloudStudentProfile,
  deleteStudentProfile,
  renameCloudStudentProfile,
  setStudentProfilePin,
  setStudentProfilePinRecord,
  updateCloudStudentGrade,
  updateCloudStudentPinHash,
  updateStudentProfileGrade,
  updateStudentProfileName,
  type StudentProfile,
} from '@/src/modules/profiles';
import { UI_TEXT, formatGradeLabel, interpolate } from '@/src/shared/i18n';
import { GRADE_LEVELS, type GradeLevel, type UiLanguage } from '@/src/shared/types';

interface ParentSettingsProps {
  profiles: StudentProfile[];
  parentUser: ParentAuthUser | null;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  testMode: boolean;
  onToggleTestMode: (enabled: boolean) => void;
  onProfilesChanged: (profiles: StudentProfile[]) => void;
  onParentPinChanged: () => void;
  onParentUserChanged: (user: ParentAuthUser | null) => void;
  onSyncFromCloud: () => Promise<void>;
  onSignOutParent: () => Promise<void>;
  onOpenParentAuth: () => void;
  onResetAllData: () => void;
}

type PinDialogState =
  | { kind: 'parent_setup' }
  | { kind: 'student_setup'; profileId: string; profileName: string }
  | null;

export function ParentSettings({
  profiles,
  parentUser,
  uiLang,
  onChangeUiLang,
  testMode,
  onToggleTestMode,
  onProfilesChanged,
  onParentPinChanged,
  onParentUserChanged,
  onSyncFromCloud,
  onSignOutParent,
  onOpenParentAuth,
  onResetAllData,
}: ParentSettingsProps) {
  const t = UI_TEXT[uiLang].settings;
  const c = UI_TEXT[uiLang].common;
  const pText = UI_TEXT[uiLang].pin;

  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileGrade, setNewProfileGrade] = useState<GradeLevel>(6);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [pinDialog, setPinDialog] = useState<PinDialogState>(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);

  const parentHasPin = hasParentPin();
  const canWriteCloud = Boolean(isFirebaseConfigured && parentUser?.emailVerified);

  const handleAddProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newProfileName.trim();
    if (!trimmed) return;
    const created = createStudentProfile({
      displayName: trimmed,
      grade: newProfileGrade,
      language: uiLang,
    });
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

  const handleChangeGrade = async (profile: StudentProfile, nextGrade: GradeLevel) => {
    const updated = updateStudentProfileGrade(profile.id, nextGrade);
    onProfilesChanged(updated);

    if (canWriteCloud && parentUser) {
      try {
        await updateCloudStudentGrade(parentUser.uid, profile.id, nextGrade);
        setFeedback(
          uiLang === 'ru'
            ? `Класс ученика «${profile.displayName}» изменён на ${formatGradeLabel(nextGrade, uiLang)} (история сохранена).`
            : `Clasa elevului „${profile.displayName}” a fost schimbată în ${formatGradeLabel(nextGrade, uiLang)} (istoricul se păstrează).`,
        );
      } catch {
        setFeedback(
          uiLang === 'ru'
            ? `Класс изменён локально (ошибка синхронизации Firestore).`
            : `Clasa a fost schimbată local (eroare Firestore).`,
        );
      }
    } else {
      setFeedback(
        uiLang === 'ru'
          ? `Класс ученика «${profile.displayName}» изменён на ${formatGradeLabel(nextGrade, uiLang)} (история сохранена).`
          : `Clasa elevului „${profile.displayName}” a fost schimbată în ${formatGradeLabel(nextGrade, uiLang)} (istoricul se păstrează).`,
      );
    }
  };

  const handleDeleteProfile = async (profileId: string) => {
    const updated = deleteStudentProfile(profileId);
    onProfilesChanged(updated);

    if (canWriteCloud && parentUser) {
      try {
        await deleteCloudStudentProfile(parentUser.uid, profileId);
        setFeedback(
          uiLang === 'ru'
            ? 'Профиль удалён локально и из Firestore.'
            : 'Profilul a fost șters local și din Firestore.',
        );
      } catch {
        setFeedback(
          uiLang === 'ru'
            ? 'Профиль удалён локально (ошибка удаления из Firestore).'
            : 'Profilul a fost șters local (eroare Firestore).',
        );
      }
    } else {
      setFeedback(uiLang === 'ru' ? 'Профиль удалён локально.' : 'Profilul a fost șters local.');
    }
  };

  const handleClearStudentPin = async (profile: StudentProfile) => {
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

  const handlePinSubmit = async (pin: string) => {
    if (!pinDialog) return;
    setPinError(null);
    try {
      if (pinDialog.kind === 'parent_setup') {
        await saveParentPin(pin);
        onParentPinChanged();
        setFeedback(
          uiLang === 'ru'
            ? 'Локальный PIN родителя сохранён (SHA-256).'
            : 'PIN-ul local al părintelui a fost salvat (SHA-256).',
        );
      } else {
        const updated = await setStudentProfilePin(pinDialog.profileId, pin);
        onProfilesChanged(updated);
        const saved = updated.find((item) => item.id === pinDialog.profileId);

        if (canWriteCloud && parentUser && saved) {
          try {
            await updateCloudStudentPinHash(parentUser.uid, saved.id, saved.pinHash);
            setFeedback(
              uiLang === 'ru'
                ? `PIN для профиля «${pinDialog.profileName}» сохранён (SHA-256, локально и в Firestore).`
                : `PIN-ul pentru „${pinDialog.profileName}” a fost salvat (SHA-256, local și Firestore).`,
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
              ? `PIN для профиля «${pinDialog.profileName}» сохранён.`
              : `PIN-ul pentru „${pinDialog.profileName}” a fost salvat.`,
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
      {feedback && (
        <p className="rounded-xl border border-[#CBD2DC] bg-white px-4 py-3 text-sm text-[#141923]">
          {feedback}
        </p>
      )}

      {/* Язык интерфейса */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {t.uiLangTitle}
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-relaxed text-[#526071]">{t.uiLangDesc}</p>
          </div>
          <LanguageToggle lang={uiLang} onChange={onChangeUiLang} />
        </div>
      </div>

      {/* Firebase Auth & Cloud Sync status */}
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
            onClick={() => onToggleTestMode(!testMode)}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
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
            profiles.map((profile) => (
              <div
                key={profile.id}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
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
                        {profile.pinHash ? t.pinSet : c.noPin}
                      </p>
                    </div>
                  )}
                </div>

                {editingId !== profile.id && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`${c.grade} · ${profile.displayName}`}
                      value={profile.grade}
                      onChange={(event) =>
                        void handleChangeGrade(profile, Number(event.target.value) as GradeLevel)
                      }
                      className="min-h-[40px] rounded-lg border border-[#CBD2DC] bg-[#F6F7F9] px-2.5 text-xs font-medium text-[#141923] focus:bg-white"
                    >
                      {GRADE_LEVELS.map((g) => (
                        <option key={g} value={g}>
                          {formatGradeLabel(g, uiLang)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(profile.id);
                        setEditingName(profile.displayName);
                      }}
                      className="min-h-[40px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                    >
                      {c.rename}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPinError(null);
                        setPinDialog({
                          kind: 'student_setup',
                          profileId: profile.id,
                          profileName: profile.displayName,
                        });
                      }}
                      className="min-h-[40px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                    >
                      {profile.pinHash ? t.changePin : t.setPin}
                    </button>
                    {profile.pinHash && (
                      <button
                        type="button"
                        onClick={() => void handleClearStudentPin(profile)}
                        className="min-h-[40px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                      >
                        {t.removePin}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteProfile(profile.id)}
                      aria-label={`${c.delete} ${profile.displayName}`}
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#E2E6EC] bg-white text-[#9F2B2B] hover:bg-[#FDF2F2]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {profiles.length < MAX_STUDENT_PROFILES && (
          <form
            onSubmit={(event) => void handleAddProfile(event)}
            className="flex flex-col gap-2.5 pt-2 sm:flex-row"
          >
            <input
              type="text"
              value={newProfileName}
              maxLength={60}
              onChange={(event) => setNewProfileName(event.target.value)}
              placeholder={t.newStudentPlaceholder}
              className="min-h-[44px] flex-1 rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
            />
            <select
              aria-label={c.grade}
              value={newProfileGrade}
              onChange={(event) => setNewProfileGrade(Number(event.target.value) as GradeLevel)}
              className="min-h-[44px] rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923] focus:bg-white"
            >
              {GRADE_LEVELS.map((g) => (
                <option key={g} value={g}>
                  {formatGradeLabel(g, uiLang)}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!newProfileName.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t.addStudentBtn}</span>
            </button>
          </form>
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
              onClick={() => {
                setPinError(null);
                setPinDialog({ kind: 'parent_setup' });
              }}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] whitespace-nowrap shrink-0"
            >
              {parentHasPin ? t.parentPinChange : t.parentPinSet}
            </button>
            {parentHasPin && (
              <button
                type="button"
                onClick={() => {
                  clearParentPin();
                  onParentPinChanged();
                  setFeedback(
                    uiLang === 'ru'
                      ? 'Локальный PIN родителя удалён.'
                      : 'Codul PIN local al părintelui a fost șters.',
                  );
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
              >
                {t.parentPinDisable}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Сброс локальных данных */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#9F2B2B]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {t.resetTitle}
              </h2>
            </div>
            <p className="text-sm text-[#526071]">{t.resetDesc}</p>
          </div>
          {confirmReset ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setConfirmReset(false);
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#9F2B2B] px-4 py-2 text-sm font-medium text-white hover:bg-[#822121] whitespace-nowrap shrink-0"
              >
                {t.confirmReset}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] whitespace-nowrap shrink-0"
              >
                {c.cancel}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#9F2B2B] hover:bg-[#FDF2F2] whitespace-nowrap shrink-0"
            >
              {t.resetBtn}
            </button>
          )}
        </div>
      </div>

      <PinModal
        open={pinDialog !== null}
        mode="setup"
        title={
          pinDialog?.kind === 'parent_setup'
            ? pText.setupParentTitle
            : interpolate(pText.setupStudentTitle, { name: pinDialog?.profileName ?? '' })
        }
        description={pText.setupDesc}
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
      />
    </div>
  );
}
