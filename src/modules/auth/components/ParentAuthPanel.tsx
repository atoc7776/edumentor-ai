import { useState } from 'react';
import { ArrowLeft, KeyRound, MailCheck } from 'lucide-react';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import { isFirebaseConfigured, missingFirebaseEnvKeys } from '../firebase';
import { mapFirebaseAuthErrorRu } from '../firebaseErrors';
import {
  registerParentWithEmail,
  sendParentPasswordReset,
  signInParentWithEmail,
  type ParentAuthUser,
} from '../parentAuthService';

interface ParentAuthPanelProps {
  testMode: boolean;
  onToggleTestMode: () => void;
  onAuthenticated: (user: ParentAuthUser) => void;
  onContinueLocal: () => void;
  onBack: () => void;
}

type AuthMode = 'signin' | 'signup' | 'reset';

export function ParentAuthPanel({
  testMode,
  onToggleTestMode,
  onAuthenticated,
  onContinueLocal,
  onBack,
}: ParentAuthPanelProps) {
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
      setError('Введите email.');
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setError('Пароль должен содержать не менее 6 символов.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        const user = await signInParentWithEmail(email, password);
        onAuthenticated(user);
      } else if (mode === 'signup') {
        const user = await registerParentWithEmail(email, password);
        setNotice(
          'Аккаунт создан. Мы отправили письмо для подтверждения email — подтвердите адрес перед синхронизацией в Firestore.',
        );
        onAuthenticated(user);
      } else {
        await sendParentPasswordReset(email);
        setNotice('Письмо для сброса пароля отправлено на указанный email.');
      }
    } catch (err) {
      setError(mapFirebaseAuthErrorRu(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col" lang="ru">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-6 px-5 py-4 sm:px-8">
        <LogoLongPress onLongPress={onToggleTestMode} testMode={testMode} />
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:bg-[#F0F2F5] whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Назад</span>
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-5 py-8 sm:px-8">
        <div className="w-full rounded-2xl border border-[#E2E6EC] bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#6E7C8E]">
              <KeyRound className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <span>Кабинет родителя · Email / Password</span>
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-[#141923]">
              {!isFirebaseConfigured
                ? 'Подключите параметры Firebase'
                : mode === 'signin'
                  ? 'Вход родителя'
                  : mode === 'signup'
                    ? 'Регистрация родителя'
                    : 'Восстановление пароля'}
            </h1>
            <p className="text-sm leading-relaxed text-[#526071]">
              {!isFirebaseConfigured
                ? 'Переменные окружения VITE_FIREBASE_* ещё не заданы. Пока вы можете открыть кабинет локально или добавить ключи Firebase.'
                : 'Учётная запись родителя управляет профилями учеников (до 2), хешированными PIN-кодами и синхронизацией Firestore.'}
            </p>
          </div>

          {!isFirebaseConfigured ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] p-4 space-y-2 text-sm text-[#5C3409]">
                <p className="font-semibold text-[#8F4F0E]">Не заданы переменные окружения:</p>
                <ul className="space-y-1 font-mono text-xs">
                  {missingFirebaseEnvKeys.map((key) => (
                    <li key={key}>{key}</li>
                  ))}
                </ul>
                <p className="text-xs leading-relaxed pt-1">
                  Добавьте параметры вашего проекта Firebase в <code>.env.local</code> или в панель
                  переменных окружения, включите вход Email/Password в Firebase Console и примените{' '}
                  <code>firestore.rules</code>.
                </p>
              </div>

              <button
                type="button"
                onClick={onContinueLocal}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#1E4E68] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53]"
              >
                Открыть кабинет локально (без облака)
              </button>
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
                  Вход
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
                  Создать аккаунт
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
                  Сброс
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="parent-email" className="block text-sm font-medium text-[#141923]">
                    Email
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
                      Пароль
                    </label>
                    <input
                      id="parent-password"
                      type="password"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Минимум 6 символов"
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
                    ? 'Подождите...'
                    : mode === 'signin'
                      ? 'Войти в кабинет'
                      : mode === 'signup'
                        ? 'Зарегистрироваться'
                        : 'Отправить ссылку для сброса'}
                </button>
              </form>

              <button
                type="button"
                onClick={onContinueLocal}
                className="w-full min-h-[40px] rounded-xl text-xs font-medium text-[#526071] transition-colors hover:bg-[#F6F7F9] hover:text-[#141923]"
              >
                Продолжить локально без входа
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
