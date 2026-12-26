import type { UiLanguage } from '@/src/shared/types';
import { auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const currentUser = auth?.currentUser ?? null;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function mapFirebaseAuthError(error: unknown, lang: UiLanguage = 'ru'): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';

  if (lang === 'ro') {
    switch (code) {
      case 'auth/invalid-email':
        return 'Adresa de email este invalidă.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Email sau parolă incorecte.';
      case 'auth/email-already-in-use':
        return 'Acest email este deja înregistrat.';
      case 'auth/weak-password':
        return 'Parola trebuie să aibă cel puțin 6 caractere.';
      case 'auth/too-many-requests':
        return 'Prea multe încercări. Încearcă din nou mai târziu.';
      case 'auth/operation-not-allowed':
        return 'Autentificarea cu Email/Password nu este activată în Firebase Console.';
      case 'auth/network-request-failed':
        return 'Eroare de rețea. Verifică conexiunea la internet.';
      case 'auth/user-mismatch':
        return 'Contul selectat nu coincide cu contul de părinte conectat acum.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return 'Fereastra Google a fost închisă înainte de confirmare.';
      case 'auth/popup-blocked':
        return 'Browserul a blocat fereastra pop-up. Permite ferestrele pop-up pentru acest site.';
      case 'auth/account-exists-with-different-credential':
        return 'Acest cont folosește o altă metodă de autentificare.';
      default:
        return 'Nu s-a putut finaliza autentificarea. Verifică configurarea Firebase.';
    }
  }

  switch (code) {
    case 'auth/invalid-email':
      return 'Некорректный адрес электронной почты.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Неверный email или пароль.';
    case 'auth/email-already-in-use':
      return 'Этот email уже зарегистрирован.';
    case 'auth/weak-password':
      return 'Пароль должен содержать не менее 6 символов.';
    case 'auth/too-many-requests':
      return 'Слишком много попыток. Повторите позже.';
    case 'auth/operation-not-allowed':
      return 'Вход по Email/Password не включён в Firebase Console.';
    case 'auth/network-request-failed':
      return 'Ошибка сети. Проверьте подключение к интернету.';
    case 'auth/user-mismatch':
      return 'Выбранный аккаунт не совпадает с текущим аккаунтом родителя.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Окно Google было закрыто до завершения подтверждения.';
    case 'auth/popup-blocked':
      return 'Браузер заблокировал всплывающее окно. Разрешите всплывающие окна для этого сайта.';
    case 'auth/account-exists-with-different-credential':
      return 'Для этого аккаунта используется другой способ входа.';
    default:
      return 'Не удалось выполнить операцию авторизации. Проверьте настройки Firebase.';
  }
}

export function mapFirebaseAuthErrorRu(error: unknown): string {
  return mapFirebaseAuthError(error, 'ru');
}
