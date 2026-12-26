import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Delete, MailCheck, ShieldCheck, X } from 'lucide-react';
import {
  getParentAuthProviders,
  mapFirebaseAuthError,
  reauthenticateParentWithEmail,
  reauthenticateParentWithGoogle,
  saveParentPin,
  saveParentPinToCloud,
  sendParentPasswordReset,
  clearParentPin,
  type ParentAuthUser,
} from '@/src/modules/auth';
import type { UiLanguage } from '@/src/shared/types';

interface ForgotParentPinModalProps {
  open: boolean;
  parentUser: ParentAuthUser | null;
  canSyncCloud: boolean;
  testMode: boolean;
  uiLang: UiLanguage;
  onCancel: () => void;
  onResetComplete: (result: { mode: 'changed' | 'disabled'; cloudSynced: boolean }) => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

const COPY = {
  ru: {
    eyebrow: 'Подтверждение доступа',
    titleVerify: 'Сброс PIN-кода родителя',
    descVerify: 'Подтвердите вход в ваш аккаунт, чтобы задать новый PIN-код.',
    accountLabel: 'Текущий аккаунт:',
    passwordLabel: 'Пароль от аккаунта',
    passwordPlaceholder: 'Введите пароль',
    verifyPasswordBtn: 'Подтвердить и сбросить PIN',
    verifyGoogleBtn: 'Подтвердить через Google',
    googleHint: 'Восстановление и вход выполняются через ваш аккаунт Google.',
    orDivider: 'или',
    forgotPasswordBtn: 'Забыли пароль?',
    resetEmailSent:
      'Мы отправили ссылку для восстановления на вашу почту (проверьте папку Спам).',
    errEmptyPassword: 'Введите пароль от аккаунта родителя.',
    errNoAccount: 'Аккаунт родителя не найден. Войдите снова.',
    busy: 'Проверяем...',
    cancel: 'Отмена',
    titleNewPin: 'Задайте новый PIN-код',
    descNewPin: 'Вход подтверждён. Введите 4 цифры для нового PIN-кода родителя.',
    descConfirmPin: 'Повторите 4 цифры для подтверждения нового PIN-кода.',
    mismatch: 'PIN-коды не совпадают. Попробуйте снова.',
    disableAndEnter: 'Отключить PIN и войти в кабинет',
    saveError: 'Не удалось сохранить новый PIN-код.',
  },
  ro: {
    eyebrow: 'Confirmarea accesului',
    titleVerify: 'Resetare cod PIN părinte',
    descVerify: 'Confirmă autentificarea în contul tău pentru a seta un nou cod PIN.',
    accountLabel: 'Cont curent:',
    passwordLabel: 'Parola contului',
    passwordPlaceholder: 'Introdu parola',
    verifyPasswordBtn: 'Confirmă și resetează PIN',
    verifyGoogleBtn: 'Confirmă cu Google',
    googleHint: 'Recuperarea și autentificarea se fac prin contul tău Google.',
    orDivider: 'sau',
    forgotPasswordBtn: 'Ai uitat parola?',
    resetEmailSent:
      'Am trimis linkul de recuperare pe adresa ta de email (verifică folderul Spam).',
    errEmptyPassword: 'Introdu parola contului de părinte.',
    errNoAccount: 'Contul de părinte nu a fost găsit. Autentifică-te din nou.',
    busy: 'Se verifică...',
    cancel: 'Anulează',
    titleNewPin: 'Setează un nou cod PIN',
    descNewPin: 'Autentificarea a fost confirmată. Introdu 4 cifre pentru noul cod PIN al părintelui.',
    descConfirmPin: 'Repetă cele 4 cifre pentru confirmarea noului cod PIN.',
    mismatch: 'Codurile PIN nu coincid. Încearcă din nou.',
    disableAndEnter: 'Dezactivează PIN și intră în cabinet',
    saveError: 'Nu s-a putut salva noul cod PIN.',
  },
};

export function ForgotParentPinModal({
  open,
  parentUser,
  canSyncCloud,
  testMode,
  uiLang,
  onCancel,
  onResetComplete,
}: ForgotParentPinModalProps) {
  const t = COPY[uiLang];
  const [step, setStep] = useState<'verify' | 'enter_pin' | 'confirm_pin'>('verify');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStep('verify');
      setPassword('');
      setPin('');
      setFirstPin('');
      setBusy(false);
      setError(null);
      setNotice(null);
    }
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const providers = getParentAuthProviders();
  const displayEmail = providers.email || parentUser?.email || '';
  const showPasswordForm = providers.hasPassword || !providers.hasGoogle;
  const showGoogleBtn = providers.hasGoogle || !providers.hasPassword;

  const handleVerifyPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!parentUser) {
      setError(t.errNoAccount);
      return;
    }
    if (!password) {
      setError(t.errEmptyPassword);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await reauthenticateParentWithEmail(password);
      setPassword('');
      setStep('enter_pin');
    } catch (err) {
      setError(mapFirebaseAuthError(err, uiLang));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyGoogle = async () => {
    if (!parentUser) {
      setError(t.errNoAccount);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await reauthenticateParentWithGoogle();
      setStep('enter_pin');
    } catch (err) {
      setError(mapFirebaseAuthError(err, uiLang));
    } finally {
      setBusy(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!displayEmail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendParentPasswordReset(displayEmail);
      setNotice(t.resetEmailSent.replace('{email}', displayEmail));
    } catch (err) {
      setError(mapFirebaseAuthError(err, uiLang));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNewPin = async (newPin: string) => {
    setBusy(true);
    setError(null);
    try {
      const record = await saveParentPin(newPin);
      let cloudSynced = false;
      if (canSyncCloud && parentUser) {
        try {
          await saveParentPinToCloud(parentUser, record, testMode);
          cloudSynced = true;
        } catch {
          cloudSynced = false;
        }
      }
      onResetComplete({ mode: 'changed', cloudSynced });
    } catch {
      setError(t.saveError);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePin = async () => {
    setBusy(true);
    setError(null);
    try {
      clearParentPin();
      let cloudSynced = false;
      if (canSyncCloud && parentUser) {
        try {
          await saveParentPinToCloud(parentUser, null, testMode);
          cloudSynced = true;
        } catch {
          cloudSynced = false;
        }
      }
      onResetComplete({ mode: 'disabled', cloudSynced });
    } catch {
      setError(t.saveError);
    } finally {
      setBusy(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (busy || pin.length >= 4) return;
    const next = `${pin}${digit}`;
    setPin(next);
    setError(null);
    if (next.length === 4) {
      if (step === 'enter_pin') {
        setFirstPin(next);
        setPin('');
        setStep('confirm_pin');
      } else if (step === 'confirm_pin') {
        if (next !== firstPin) {
          setError(t.mismatch);
          setPin('');
        } else {
          void handleSaveNewPin(next);
        }
      }
    }
  };

  const handleBackspace = () => {
    if (busy) return;
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#141923]/45 p-4 pt-[max(4rem,calc(env(safe-area-inset-top,0px)+1rem))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] backdrop-blur-[2px] sm:items-center sm:pt-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="forgot-pin-modal-title"
    >
      <div className="relative my-auto w-full max-w-sm max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-[#E2E6EC] bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#F0F2F5] bg-white px-6 pb-3 pt-5">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#1E4E68]">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.eyebrow}</span>
            </div>
            <h2
              id="forgot-pin-modal-title"
              className="font-editorial text-xl font-semibold text-[#141923]"
            >
              {step === 'verify' ? t.titleVerify : t.titleNewPin}
            </h2>
            <p className="text-sm text-[#526071]">
              {step === 'verify'
                ? t.descVerify
                : step === 'confirm_pin'
                  ? t.descConfirmPin
                  : t.descNewPin}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={t.cancel}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923] disabled:opacity-40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 pb-6 pt-5">
          {step === 'verify' ? (
            <div className="space-y-4">
              {displayEmail && (
                <div className="rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 py-2.5 text-xs text-[#526071]">
                  <span>{t.accountLabel} </span>
                  <span className="font-semibold text-[#141923] break-all">{displayEmail}</span>
                </div>
              )}

              {showPasswordForm && (
                <form onSubmit={handleVerifyPassword} className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="forgot-pin-password"
                      className="block text-sm font-medium text-[#141923]"
                    >
                      {t.passwordLabel}
                    </label>
                    <input
                      id="forgot-pin-password"
                      type="password"
                      autoComplete="current-password"
                      disabled={busy}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError(null);
                      }}
                      placeholder={t.passwordPlaceholder}
                      className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || !password}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E4E68] px-4 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-50"
                  >
                    {busy ? t.busy : t.verifyPasswordBtn}
                  </button>
                </form>
              )}

              {showPasswordForm && showGoogleBtn && (
                <div className="flex items-center gap-3 text-xs text-[#6E7C8E]">
                  <span className="h-px flex-1 bg-[#E2E6EC]" />
                  <span>{t.orDivider}</span>
                  <span className="h-px flex-1 bg-[#E2E6EC]" />
                </div>
              )}

              {showGoogleBtn && (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerifyGoogle()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#CBD2DC] bg-white px-4 text-sm font-medium text-[#141923] transition-colors hover:bg-[#F6F7F9] disabled:opacity-50"
                  >
                    <span>{busy ? t.busy : t.verifyGoogleBtn}</span>
                  </button>
                  <p className="text-center text-xs text-[#6E7C8E]">{t.googleHint}</p>
                </div>
              )}

              {error && (
                <p className="rounded-xl bg-[#FDF2F2] px-3.5 py-2.5 text-xs font-medium text-[#9F2B2B]" role="alert">
                  {error}
                </p>
              )}

              {notice && (
                <p className="flex items-start gap-2 rounded-xl bg-[#E9F0F4] px-3.5 py-2.5 text-xs text-[#1E4E68]">
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{notice}</span>
                </p>
              )}

              {showPasswordForm && displayEmail && (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSendPasswordReset()}
                    className="text-xs font-medium text-[#1E4E68] hover:underline disabled:opacity-50"
                  >
                    {t.forgotPasswordBtn}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="mb-6 flex items-center justify-center gap-4" aria-label="PIN">
                {[0, 1, 2, 3].map((slot) => (
                  <span
                    key={slot}
                    className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                      slot < pin.length
                        ? 'border-[#1E4E68] bg-[#1E4E68]'
                        : 'border-[#CBD2DC] bg-[#F6F7F9]'
                    }`}
                  />
                ))}
              </div>

              {error && (
                <p className="mb-4 text-center text-sm font-medium text-[#9F2B2B]" role="alert">
                  {error}
                </p>
              )}

              <div className="grid grid-cols-3 gap-2.5">
                {KEYPAD.map((digit) => (
                  <button
                    key={digit}
                    type="button"
                    disabled={busy}
                    onClick={() => handleDigit(digit)}
                    className="flex h-14 items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] font-mono text-lg font-medium text-[#141923] tabular-nums transition-colors hover:bg-[#E9F0F4] active:scale-[0.98] disabled:opacity-50"
                  >
                    {digit}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCancel}
                  className="flex h-14 items-center justify-center rounded-xl text-sm font-medium text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923] disabled:opacity-50"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDigit('0')}
                  className="flex h-14 items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] font-mono text-lg font-medium text-[#141923] tabular-nums transition-colors hover:bg-[#E9F0F4] active:scale-[0.98] disabled:opacity-50"
                >
                  0
                </button>
                <button
                  type="button"
                  disabled={busy || pin.length === 0}
                  onClick={handleBackspace}
                  aria-label="Backspace"
                  className="flex h-14 items-center justify-center rounded-xl text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923] disabled:opacity-35"
                >
                  <Delete className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 border-t border-[#F0F2F5] pt-3.5 text-center">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisablePin()}
                  className="min-h-[38px] rounded-lg px-3 text-xs font-medium text-[#9F2B2B] transition-colors hover:bg-[#FDF2F2] disabled:opacity-50"
                >
                  {t.disableAndEnter}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
