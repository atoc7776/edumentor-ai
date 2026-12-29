import type { TextbookChunkRecord } from '@/src/modules/textbookBase';
import { fetchWithAiRateLimit } from '@/src/shared/aiRateLimit';
import { getAgeGroupForGrade, type AgeGroup } from '@/src/shared/curriculum';
import type { CurriculumAlignment } from '@/src/shared/curriculumAlignment';
import { resolveStudentGender, type StudentGender } from '@/src/shared/studentGender';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import type { SubjectAlignment, TutorSourceRef } from './types';

export interface MiniCheckEvaluation {
  isMiniCheckAnswer: boolean;
  question: string;
  verdict: 'correct' | 'partial' | 'incorrect';
  feedback: string;
}

export interface TutorAskResponse {
  answer: string;
  answerRo: string;
  notInBase: boolean;
  sources: TutorSourceRef[];
  noteRu?: string;
  curriculumAlignment?: CurriculumAlignment;
  subjectAlignment?: SubjectAlignment;
  miniCheckEvaluation?: MiniCheckEvaluation;
}

export type TutorErrorKind = 'network' | 'timeout' | 'rate_limit' | 'auth_key' | 'server';

export class TutorApiError extends Error {
  public readonly kind: TutorErrorKind;

  constructor(message: string, kind: TutorErrorKind) {
    super(message);
    this.name = 'TutorApiError';
    this.kind = kind;
  }
}

const REQUEST_TIMEOUT_MS = 45000;

function mapTutorHttpError(
  status: number,
  lang: UiLanguage,
  code?: string,
  serverMessage?: string,
): TutorApiError {
  const statusTag = status > 0 ? ` (HTTP ${status})` : '';
  if (status === 404) {
    return new TutorApiError(
      lang === 'ru'
        ? `Маршрут AI-репетитора /api/tutor/ask не найден${statusTag}. Проверьте, что папка api/ задеплоена на сервере.`
        : `Ruta /api/tutor/ask nu a fost găsită${statusTag}. Verifică dacă folderul api/ este publicat pe server.`,
      'server',
    );
  }
  if (status === 429 || code === 'RATE_LIMITED') {
    return new TutorApiError(
      lang === 'ru'
        ? `Лимит запросов Gemini Flash временно исчерпан${statusTag}. Подождите несколько секунд и нажмите «Повторить».`
        : `Limita temporară Gemini Flash a fost atinsă${statusTag}. Așteaptă câteva secunde și apasă „Reîncearcă”.`,
      'rate_limit',
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    code === 'MISSING_API_KEY' ||
    code === 'AI_AUTH_ERROR'
  ) {
    const base =
      serverMessage ||
      (lang === 'ru'
        ? 'Ошибка ключа GEMINI_API_KEY на сервере. Проверьте настройки ключа окружения.'
        : 'Eroare de cheie GEMINI_API_KEY pe server. Verifică configurarea cheii.');
    return new TutorApiError(`${base}${statusTag}`, 'auth_key');
  }
  if (status === 503) {
    const base =
      serverMessage ||
      (lang === 'ru'
        ? 'Сервис AI временно недоступен (сеть или ключ). Попробуйте повторить через пару секунд.'
        : 'Serviciul AI nu este disponibil momentan (rețea sau cheie). Încearcă din nou.');
    return new TutorApiError(`${base}${statusTag}`, 'auth_key');
  }
  if (status >= 500) {
    const base =
      serverMessage ||
      (lang === 'ru'
        ? 'Сервер AI не смог сформировать ответ. Нажмите «Повторить» через мгновение.'
        : 'Serverul AI nu a putut genera răspunsul. Apasă „Reîncearcă”.');
    return new TutorApiError(`${base}${statusTag}`, 'server');
  }
  const base =
    serverMessage ||
    (lang === 'ru'
      ? 'Не удалось получить ответ сейчас. Попробуйте снова.'
      : 'Nu s-a putut obține răspunsul în acest moment. Încearcă din nou.');
  return new TutorApiError(`${base}${statusTag}`, 'server');
}

export async function askTutorApi(params: {
  subjectId: SubjectId;
  subjectNameRu?: string;
  subjectNameRo?: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  question: string;
  topic?: string;
  curriculum?: 'moldova_mec';
  optionalSnippet?: string;
  imageBase64?: string;
  imageMimeType?: string;
  history?: Array<{ role: 'student' | 'mentor'; content: string }>;
  chunks?: TextbookChunkRecord[];
  ageGroup?: AgeGroup;
  studentName?: string;
  studentGender?: StudentGender;
}): Promise<TutorAskResponse> {
  const { uiLang } = params;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new TutorApiError(
      uiLang === 'ru'
        ? 'Нет подключения к интернету. Проверьте сеть и нажмите «Повторить».'
        : 'Nu există conexiune la internet. Verifică rețeaua și apasă „Reîncearcă”.',
      'network',
    );
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetchWithAiRateLimit(
      '/api/tutor/ask',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectId: params.subjectId,
          subjectName: params.uiLang === 'ru' ? params.subjectNameRu : params.subjectNameRo,
          subjectNameRu: params.subjectNameRu,
          subjectNameRo: params.subjectNameRo,
          grade: params.grade,
          uiLang: params.uiLang,
          question: params.question,
          topic: params.topic,
          curriculum: params.curriculum ?? 'moldova_mec',
          optionalSnippet: params.optionalSnippet,
          imageBase64: params.imageBase64,
          imageMimeType: params.imageMimeType,
          history: params.history,
          ageGroup: params.ageGroup ?? getAgeGroupForGrade(params.grade),
          studentName: params.studentName,
          studentGender: resolveStudentGender(params.studentGender, params.studentName),
          chunks: (params.chunks ?? []).map((chunk) => ({
            id: chunk.id,
            chapter: chunk.chapter,
            topic: chunk.topic,
            page: chunk.page,
            text: chunk.text,
            needsReview: Boolean(chunk.needsReview),
          })),
        }),
      },
      { signal: controller.signal },
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new TutorApiError(
        uiLang === 'ru'
          ? 'Превышено время ожидания ответа от сети. Нажмите «Повторить».'
          : 'Timpul de așteptare a expirat. Apasă „Reîncearcă”.',
        'timeout',
      );
    }
    throw new TutorApiError(
      uiLang === 'ru'
        ? 'Ошибка сети: не удалось соединиться с сервером. Проверьте интернет и нажмите «Повторить».'
        : 'Eroare de rețea: nu s-a putut conecta la server. Verifică internetul și apasă „Reîncearcă”.',
      'network',
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  const data = (await response.json().catch(() => null)) as
    | (Partial<TutorAskResponse> & { error?: string; code?: string })
    | null;

  const answerText =
    typeof data?.answer === 'string'
      ? data.answer
      : typeof data?.answerRo === 'string'
        ? data.answerRo
        : '';

  if (!response.ok || !data || !answerText) {
    throw mapTutorHttpError(response.status, uiLang, data?.code, data?.error);
  }

  const rawSubjectAlign = data.subjectAlignment;
  const subjectAlignment: SubjectAlignment | undefined =
    rawSubjectAlign &&
    typeof rawSubjectAlign === 'object' &&
    typeof rawSubjectAlign.detectedSubjectId === 'string' &&
    rawSubjectAlign.detectedSubjectId.trim().length > 0 &&
    typeof rawSubjectAlign.labelRu === 'string' &&
    typeof rawSubjectAlign.labelRo === 'string'
      ? {
          detectedSubjectId: rawSubjectAlign.detectedSubjectId.trim(),
          labelRu: rawSubjectAlign.labelRu,
          labelRo: rawSubjectAlign.labelRo,
          noteRu: typeof rawSubjectAlign.noteRu === 'string' ? rawSubjectAlign.noteRu : '',
          noteRo: typeof rawSubjectAlign.noteRo === 'string' ? rawSubjectAlign.noteRo : '',
        }
      : undefined;

  return {
    answer: answerText,
    answerRo: typeof data.answerRo === 'string' ? data.answerRo : answerText,
    notInBase: Boolean(data.notInBase),
    sources: Array.isArray(data.sources) ? data.sources : [],
    noteRu: typeof data.noteRu === 'string' ? data.noteRu : undefined,
    curriculumAlignment: data.curriculumAlignment,
    subjectAlignment,
    miniCheckEvaluation:
      data.miniCheckEvaluation &&
      typeof data.miniCheckEvaluation === 'object' &&
      data.miniCheckEvaluation.isMiniCheckAnswer === true
        ? data.miniCheckEvaluation
        : undefined,
  };
}
