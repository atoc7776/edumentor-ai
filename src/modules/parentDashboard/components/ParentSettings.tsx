import { useState } from 'react';
import {
  Cloud,
  Eye,
  KeyRound,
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
  updateCloudStudentPinHash,
  updateStudentProfileName,
  type StudentProfile,
} from '@/src/modules/profiles';

interface ParentSettingsProps {
  profiles: StudentProfile[];
  parentUser: ParentAuthUser | null;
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
  const [newProfileName, setNewProfileName] = useState('');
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
    const created = createStudentProfile({ displayName: trimmed });
    if (!created) return;
    setNewProfileName('');
    onProfilesChanged([...profiles, created]);

    if (canWriteCloud && parentUser) {
      try {
        await createCloudStudentProfile(parentUser.uid, created);
        setFeedback(`Профиль «${created.displayName}» добавлен и сохранён в Firestore.`);
      } catch {
        setFeedback(`Профиль «${created.displayName}» сохранён локально (ошибка записи в Firestore).`);
      }
    } else {
      setFeedback(`Профиль «${created.displayName}» добавлен локально.`);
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
        setFeedback('Имя профиля обновлено локально и в Firestore.');
      } catch {
        setFeedback('Имя обновлено локально (ошибка синхронизации Firestore).');
      }
    } else {
      setFeedback('Имя профиля обновлено локально.');
    }
  };

  const handleDeleteProfile = async (profileId: string) => {
    const updated = deleteStudentProfile(profileId);
    onProfilesChanged(updated);

    if (canWriteCloud && parentUser) {
      try {
        await deleteCloudStudentProfile(parentUser.uid, profileId);
        setFeedback('Профиль удалён локально и из Firestore.');
      } catch {
        setFeedback('Профиль удалён локально (ошибка удаления из Firestore).');
      }
    } else {
      setFeedback('Профиль удалён локально.');
    }
  };

  const handleClearStudentPin = async (profile: StudentProfile) => {
    const updated = setStudentProfilePinRecord(profile.id, null);
    onProfilesChanged(updated);

    if (canWriteCloud && parentUser) {
      try {
        await updateCloudStudentPinHash(parentUser.uid, profile.id, null);
        setFeedback(`PIN для профиля «${profile.displayName}» снят локально и в Firestore.`);
      } catch {
        setFeedback(`PIN снят локально (ошибка синхронизации Firestore).`);
      }
    } else {
      setFeedback(`PIN для профиля «${profile.displayName}» снят.`);
    }
  };

  const handlePinSubmit = async (pin: string) => {
    if (!pinDialog) return;
    setPinError(null);
    try {
      if (pinDialog.kind === 'parent_setup') {
        await saveParentPin(pin);
        onParentPinChanged();
        setFeedback('Локальный PIN родителя сохранён в виде хеша SHA-256 (без открытого текста).');
      } else {
        const updated = await setStudentProfilePin(pinDialog.profileId, pin);
        onProfilesChanged(updated);
        const saved = updated.find((item) => item.id === pinDialog.profileId);

        if (canWriteCloud && parentUser && saved) {
          try {
            await updateCloudStudentPinHash(parentUser.uid, saved.id, saved.pinHash);
            setFeedback(
              `PIN для профиля «${pinDialog.profileName}» сохранён в виде хеша SHA-256 (локально и в Firestore).`,
            );
          } catch {
            setFeedback(
              `PIN для профиля «${pinDialog.profileName}» сохранён локально (ошибка записи в Firestore).`,
            );
          }
        } else {
          setFeedback(`PIN для профиля «${pinDialog.profileName}» сохранён в виде хеша.`);
        }
      }
      setPinDialog(null);
    } catch {
      setPinError('Не удалось сохранить хеш PIN в текущем браузере.');
    }
  };

  const handleResendVerification = async () => {
    setCloudBusy(true);
    try {
      await resendParentVerificationEmail();
      setFeedback('Письмо для подтверждения email отправлено повторно.');
    } catch {
      setFeedback('Не удалось отправить письмо повторно. Попробуйте позже.');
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
        refreshed?.emailVerified
          ? 'Email подтверждён. Синхронизация Firestore доступна.'
          : 'Email пока не подтверждён. Перейдите по ссылке из письма.',
      );
    } catch {
      setFeedback('Не удалось обновить статус аккаунта.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSyncClick = async () => {
    setCloudBusy(true);
    try {
      await onSyncFromCloud();
      setFeedback('Профили синхронизированы из Firestore.');
    } catch {
      setFeedback('Ошибка синхронизации с Firestore. Проверьте правила и подтверждение email.');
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

      {/* Firebase Auth & Cloud Sync status */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                Firebase Auth и Firestore
              </h2>
            </div>
            {!isFirebaseConfigured ? (
              <div className="space-y-2 text-sm text-[#526071]">
                <p>
                  Переменные окружения <code>VITE_FIREBASE_*</code> не заданы — приложение работает
                  локально через <code>localStorage</code>.
                </p>
                <p className="font-mono text-xs text-[#8F4F0E]">
                  Отсутствуют: {missingFirebaseEnvKeys.join(', ')}
                </p>
              </div>
            ) : !parentUser ? (
              <p className="text-sm text-[#526071]">
                Проект подключён ({firebaseProjectId}). Войдите через Email/Password для
                синхронизации профилей и прогресса в Firestore.
              </p>
            ) : (
              <div className="space-y-1 text-sm text-[#526071]">
                <p>
                  Аккаунт: <span className="font-medium text-[#141923]">{parentUser.email}</span>
                </p>
                <p className="text-xs text-[#6E7C8E]">
                  Проект: {firebaseProjectId} ·{' '}
                  {parentUser.emailVerified
                    ? 'Email подтверждён (синхронизация активна)'
                    : 'Email не подтверждён (запись в Firestore заблокирована правилами)'}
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
                Войти (Email / Password)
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
                <span>Синхронизировать</span>
              </button>
            )}

            {isFirebaseConfigured && parentUser && (
              <button
                type="button"
                onClick={() => void onSignOutParent()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] hover:text-[#141923] whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Выйти</span>
              </button>
            )}
          </div>
        </div>

        {isFirebaseConfigured && parentUser && !parentUser.emailVerified && (
          <div className="flex flex-col gap-3 rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5 text-sm text-[#5C3409]">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
              <span>
                Подтвердите email по ссылке из письма, чтобы Security Rules разрешили запись
                профилей и настроек в Firestore.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleRefreshVerification()}
                className="min-h-[38px] rounded-lg bg-[#8F4F0E] px-3 text-xs font-medium text-white hover:bg-[#75400B] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Проверить статус
              </button>
              <button
                type="button"
                disabled={cloudBusy}
                onClick={() => void handleResendVerification()}
                className="min-h-[38px] rounded-lg border border-[#E5C9A8] bg-white px-3 text-xs font-medium text-[#5C3409] hover:bg-[#FAF3EA] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Отправить снова
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Скрытый режим «Тест / Проверка» */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-[#8F4F0E]" aria-hidden="true" />
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                Режим «Тест / Проверка»
              </h2>
            </div>
            <p className="max-w-xl text-sm leading-relaxed text-[#526071]">
              Когда режим включён, в интерфейсе ученика появляются русские пояснения модулей и
              ошибок для проверки. В обычном режиме ученика русский текст скрыт. Также
              переключается долгим нажатием на логотип «EduMentor AI».
            </p>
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
            {testMode ? 'Включён · Выключить' : 'Выключен · Включить'}
          </button>
        </div>
      </div>

      {/* Профили учеников (1–2) */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="font-editorial text-lg font-semibold text-[#141923]">
            Профили учеников (6 класс)
          </h2>
          <p className="text-sm text-[#526071]">
            Поддерживается до {MAX_STUDENT_PROFILES} учеников. Язык интерфейса ученика всегда
            фиксирован на румынском. В Firestore сохраняются только соль и хеш SHA-256 PIN-кода.
          </p>
        </div>

        <div className="divide-y divide-[#E2E6EC]">
          {profiles.length === 0 ? (
            <p className="py-3 text-sm text-[#526071]">Пока не добавлен ни один профиль.</p>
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
                        placeholder="Имя ученика"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveRename(profile.id)}
                        className="min-h-[40px] rounded-lg bg-[#1E4E68] px-3 text-xs font-medium text-white whitespace-nowrap shrink-0"
                      >
                        Сохранить
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[40px] rounded-lg border border-[#E2E6EC] px-3 text-xs font-medium text-[#526071] whitespace-nowrap shrink-0"
                      >
                        Отмена
                      </button>
                    </div>
                  ) : (
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#141923]">
                        {profile.displayName}
                      </p>
                      <p className="text-xs text-[#6E7C8E]">
                        6 класс · {profile.pinHash ? 'PIN установлен (SHA-256)' : 'Без PIN'}
                      </p>
                    </div>
                  )}
                </div>

                {editingId !== profile.id && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(profile.id);
                        setEditingName(profile.displayName);
                      }}
                      className="min-h-[40px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                    >
                      Переименовать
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
                      {profile.pinHash ? 'Сменить PIN' : 'Задать PIN'}
                    </button>
                    {profile.pinHash && (
                      <button
                        type="button"
                        onClick={() => void handleClearStudentPin(profile)}
                        className="min-h-[40px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                      >
                        Убрать PIN
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteProfile(profile.id)}
                      aria-label={`Удалить профиль ${profile.displayName}`}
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
          <form onSubmit={(event) => void handleAddProfile(event)} className="flex flex-col gap-2.5 pt-2 sm:flex-row">
            <input
              type="text"
              value={newProfileName}
              maxLength={60}
              onChange={(event) => setNewProfileName(event.target.value)}
              placeholder="Имя ученика (например, Mihai или Ana)"
              className="min-h-[44px] flex-1 rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
            />
            <button
              type="submit"
              disabled={!newProfileName.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Добавить ученика</span>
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
                Локальный PIN-код на этом устройстве
              </h2>
            </div>
            <p className="text-sm text-[#526071]">
              {parentHasPin
                ? 'Быстрая блокировка включена. В localStorage хранится только соль и хеш SHA-256.'
                : 'Дополнительная локальная блокировка кабинета родителя не задана.'}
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
              {parentHasPin ? 'Изменить PIN' : 'Установить PIN'}
            </button>
            {parentHasPin && (
              <button
                type="button"
                onClick={() => {
                  clearParentPin();
                  onParentPinChanged();
                  setFeedback('Локальный PIN родителя удалён.');
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
              >
                Отключить PIN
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
                Локальный кэш (localStorage)
              </h2>
            </div>
            <p className="text-sm text-[#526071]">
              Очищает только локальные данные в этом браузере. Облачные документы Firestore не
              удаляются.
            </p>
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
                Подтвердить очистку
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] whitespace-nowrap shrink-0"
              >
                Отмена
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#9F2B2B] hover:bg-[#FDF2F2] whitespace-nowrap shrink-0"
            >
              Очистить данные
            </button>
          )}
        </div>
      </div>

      <PinModal
        open={pinDialog !== null}
        mode="setup"
        title={
          pinDialog?.kind === 'parent_setup'
            ? 'Локальный PIN родителя'
            : `PIN для ${pinDialog?.profileName ?? ''}`
        }
        description="Введите 4 цифры для нового локального PIN-кода."
        confirmLabel="Повторите 4 цифры для подтверждения."
        cancelLabel="Отмена"
        mismatchError="PIN-коды не совпадают."
        invalidError="Нужно ввести ровно 4 цифры."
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
