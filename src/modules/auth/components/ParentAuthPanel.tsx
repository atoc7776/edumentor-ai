import { useState } from 'react';
import { KeyRound, MailCheck } from 'lucide-react';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import { ModeToggle } from '@/src/components/ModeToggle';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import type { UiLanguage } from '@/src/shared/types';
import { isFirebaseConfigured, missingFirebaseEnvKeys } from '../firebase';
import { mapFirebaseAuthError } from '../firebaseErrors';
import {
  registerParentWithEmail,
  sendParentPasswordReset,
  signInParentWithEmail,
  type ParentAuthUser,
} from '../parentAuthService';

interface ParentAuthPanelProps {
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  testMode: boolean;
  onToggleTestMode: () => void;
  onAuthenticated: (user: ParentAuthUser) => void;
  onEnterDemo: () => void;
  onBack: () => void;
}

type AuthMode = 'signin' | 'signup' | 'reset';

const COPY = {
  ru: {
    back: 'Назад',
    eyebrow: 'Кабинет родителя · Email / Password',
    titleMissing: 'Подключите параметры Firebase',
    titleSignin: 'Вход родителя',
    titleSignup: 'Регистрация родителя',
    titleReset: 'Восстановление пароля',
    descMissing:
      'Переменные окружения VITE_FIREBASE_* ещё не заданы. Создание профилей и сохранение данных доступны только после подключения Firebase Auth. Пока вы можете открыть безопасный демо-просмотр (только чтение).',
    descAuth:
      'Учётная запись родителя управляет профилями учеников (до 2, классы 5–12), хешированными PIN-кодами и синхронизацией Firestore.',
    missingTitle: 'Не заданы переменные окружения:',
    missingHint:
      'Добавьте параметры вашего проекта Firebase в .env.local или в панель переменных окружения, включите вход Email/Password в Firebase Console и примените firestore.rules.',
    demoViewBtn: 'Демо-просмотр (только чтение)',
    tabSignin: 'Вход',
    tabSignup: 'Создать аккаунт',
    tabReset: 'Сброс',
    emailLabel: 'Email',
    passwordLabel: 'Пароль',
    passwordPlaceholder: 'Минимум 6 символов',
    errEmail: 'Введите email.',
    errPassword: 'Пароль должен содержать не менее 6 символов.',
    noticeSignup:
      'Аккаунт создан. Мы отправили письмо для подтверждения email — подтвердите адрес перед синхронизацией в Firestore.',
    noticeReset: 'Письмо для сброса пароля отправлено на указанный email.',
    busy: 'Подождите...',
    submitSignin: 'Войти в кабинет',
    submitSignup: 'Зарегистрироваться',
    submitReset: 'Отправить ссылку для сброса',
    demoHint: 'Примеры 6 класса: Istorie и Limba și literatura română, без сохранения данных.',
  },
  ro: {
    back: 'Înapoi',
    eyebrow: 'Cabinetul părintelui · Email / Password',
    titleMissing: 'Configurează parametrii Firebase',
    titleSignin: 'Autentificare părinte',
    titleSignup: 'Înregistrare părinte',
    titleReset: 'Resetare parolă',
    descMissing:
      'Variabilele de mediu VITE_FIREBASE_* nu sunt configurate încă. Crearea profilurilor și salvarea datelor necesită conectarea Firebase Auth. Poți explora aplicația în modul demo (doar citire).',
    descAuth:
      'Contul părintelui administrează profilurile elevilor (până la 2, clasele V–XII), codurile PIN hash-uite și sincronizarea Firestore.',
    missingTitle: 'Lipsesc variabilele de mediu:',
    missingHint:
      'Adaugă parametrii proiectului Firebase în .env.local, activează autentificarea Email/Password în Firebase Console și aplică firestore.rules.',
    demoViewBtn: 'Vizualizare demo (doar citire)',
    tabSignin: 'Autentificare',
    tabSignup: 'Cont nou',
    tabReset: 'Resetare',
    emailLabel: 'Email',
    passwordLabel: 'Parolă',
    passwordPlaceholder: 'Minim 6 caractere',
    errEmail: 'Introdu adresa de email.',
    errPassword: 'Parola trebuie să aibă cel puțin 6 caractere.',
    noticeSignup:
      'Contul a fost creat. Am trimis un email de confirmare — confirmă adresa înainte de sincronizarea în Firestore.',
    noticeReset: 'Linkul pentru resetarea parolei a fost trimis pe email.',
    busy: 'Așteaptă...',
    submitSignin: 'Intră în cabinet',
    submitSignup: 'Înregistrează-te',
    submitReset: 'Trimite linkul de resetare',
    demoHint: 'Exemple clasa a VI-a: Istorie și Limba și literatura română, fără salvare.',
  },
};

export function ParentAuthPanel({
  uiLang,
  onChangeUiLang,
  testMode,
  onToggleTestMode,
  onAuthenticated,
  onEnterDemo,
  onBack,
}: ParentAuthPanelProps) {
  const t = COPY[uiLang];
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim()) {
      setError(t.errEmail);
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setError(t.errPassword);
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        const user = await signInParentWithEmail(email, password);
        onAuthenticated(user);
      } else if (mode === 'signup') {
        const user = await registerParentWithEmail(email, password);
        setNotice(t.noticeSignup);
        onAuthenticated(user);
      } else {
        await sendParentPasswordReset(email);
        setNotice(t.noticeReset);
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err, uiLang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col" lang={uiLang}>
      <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-8 sm:py-3">
          <LogoLongPress onLongPress={onToggleTestMode} testMode={testMode} />
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={uiLang} compact />
            <ModeToggle
              mode="parent"
              lang={uiLang}
              compact
              onSelectStudent={onBack}
              onSelectParent={() => {}}
            />
            <LanguageToggle lang={uiLang} onChange={onChangeUiLang} compact />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-5 py-8 sm:px-8">
        <div className="w-full rounded-2xl border border-[#E2E6EC] bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#6E7C8E]">
              <KeyRound className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <span>{t.eyebrow}</span>
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-[#141923]">
              {!isFirebaseConfigured
                ? t.titleMissing
                : mode === 'signin'
                  ? t.titleSignin
                  : mode === 'signup'
                    ? t.titleSignup
                    : t.titleReset}
            </h1>
            <p className="text-sm leading-relaxed text-[#526071]">
              {!isFirebaseConfigured ? t.descMissing : t.descAuth}
            </p>
          </div>

          {!isFirebaseConfigured ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] p-4 space-y-2 text-sm text-[#5C3409]">
                <p className="font-semibold text-[#8F4F0E]">{t.missingTitle}</p>
                <ul className="space-y-1 font-mono text-xs">
                  {missingFirebaseEnvKeys.map((key) => (
                    <li key={key}>{key}</li>
                  ))}
                </ul>
                <p className="text-xs leading-relaxed pt-1">{t.missingHint}</p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E4E68] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53]"
                >
                  {t.demoViewBtn}
                </button>
                <p className="text-center text-xs text-[#6E7C8E]">{t.demoHint}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`min-h-[38px] flex-1 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'signin' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
                  }`}
                >
                  {t.tabSignin}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`min-h-[38px] flex-1 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'signup' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
                  }`}
                >
                  {t.tabSignup}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`min-h-[38px] flex-1 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    mode === 'reset' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
                  }`}
                >
                  {t.tabReset}
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="parent-email" className="block text-sm font-medium text-[#141923]">
                    {t.emailLabel}
                  </label>
                  <input
                    id="parent-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="parent@example.com"
                    className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                  />
                </div>

                {mode !== 'reset' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="parent-password"
                      className="block text-sm font-medium text-[#141923]"
                    >
                      {t.passwordLabel}
                    </label>
                    <input
                      id="parent-password"
                      type="password"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={t.passwordPlaceholder}
                      className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                    />
                  </div>
                )}

                {error && (
                  <p className="rounded-xl bg-[#FDF2F2] px-4 py-2.5 text-sm text-[#9F2B2B]" role="alert">
                    {error}
                  </p>
                )}

                {notice && (
                  <p className="flex items-start gap-2 rounded-xl bg-[#E9F0F4] px-4 py-2.5 text-sm text-[#1E4E68]">
                    <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{notice}</span>
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E4E68] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-50"
                >
                  {busy
                    ? t.busy
                    : mode === 'signin'
                      ? t.submitSignin
                      : mode === 'signup'
                        ? t.submitSignup
                        : t.submitReset}
                </button>
              </form>

              <div className="space-y-1.5 border-t border-[#E2E6EC] pt-4">
                <button
                  type="button"
                  onClick={onEnterDemo}
                  className="w-full min-h-[42px] rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 text-xs font-medium text-[#1E4E68] transition-colors hover:bg-[#E9F0F4]"
                >
                  {t.demoViewBtn}
                </button>
                <p className="text-center text-[11px] text-[#6E7C8E]">{t.demoHint}</p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
