import type { TextbookChunkRecord } from '@/src/modules/textbookBase';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import type { TutorSourceRef } from './types';

export interface TutorAskResponse {
  answer: string;
  answerRo: string;
  notInBase: boolean;
  sources: TutorSourceRef[];
  noteRu?: string;
}

const REQUEST_TIMEOUT_MS = 45000;

function mapTutorHttpError(status: number, lang: UiLanguage, serverMessage?: string): string {
  if (status === 429) {
    return lang === 'ru'
      ? 'Достигнут временный лимит сервиса AI. Подождите несколько секунд и попробуйте снова.'
      : 'Limita temporară pentru serviciul AI a fost atinsă. Așteaptă câteva secunde și încearcă din nou.';
  }
  if (status === 503) {
    return lang === 'ru'
      ? 'Сервис AI временно недоступен. Проверьте настройку ключа на сервере или попробуйте позже.'
      : 'Serviciul AI nu este disponibil momentan. Verifică configurarea cheii pe server sau încearcă mai târziu.';
  }
  if (status >= 500) {
    return lang === 'ru'
      ? 'Сервис AI не смог ответить сейчас. Попробуйте снова через несколько мгновений.'
      : 'Serviciul AI nu a putut răspunde acum. Încearcă din nou peste câteva momente.';
  }
  return (
    serverMessage ||
    (lang === 'ru'
      ? 'Не удалось получить ответ сейчас. Попробуйте снова.'
      : 'Nu s-a putut obține răspunsul în acest moment. Încearcă din nou.')
  );
}

export async function askTutorApi(params: {
  subjectId: SubjectId;
  subjectNameRu?: string;
  subjectNameRo?: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  question: string;
  chunks: TextbookChunkRecord[];
  testMode: boolean;
}): Promise<TutorAskResponse> {
  const { uiLang } = params;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      uiLang === 'ru'
        ? 'Нет подключения к интернету. Проверьте сеть и попробуйте снова.'
        : 'Nu există conexiune la internet. Verifică rețeaua și încearcă din nou.',
    );
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch('/api/tutor/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        subjectId: params.subjectId,
        subjectName: params.uiLang === 'ru' ? params.subjectNameRu : params.subjectNameRo,
        subjectNameRu: params.subjectNameRu,
        subjectNameRo: params.subjectNameRo,
        grade: params.grade,
        uiLang: params.uiLang,
        question: params.question,
        testMode: params.testMode,
        chunks: params.chunks.map((chunk) => ({
          id: chunk.id,
          chapter: chunk.chapter,
          topic: chunk.topic,
          page: chunk.page,
          text: chunk.text,
          needsReview: Boolean(chunk.needsReview),
        })),
      }),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error(
        uiLang === 'ru'
          ? 'Ответ занял слишком много времени. Попробуйте снова.'
          : 'Răspunsul a durat prea mult. Încearcă din nou.',
      );
    }
    throw new Error(
      uiLang === 'ru'
        ? 'Не удалось соединиться с сервером. Проверьте интернет и попробуйте снова.'
        : 'Nu s-a putut stabili conexiunea cu serverul. Verifică internetul și încearcă din nou.',
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  const data = (await response.json().catch(() => null)) as
    | (Partial<TutorAskResponse> & { error?: string })
    | null;

  const answerText =
    typeof data?.answer === 'string'
      ? data.answer
      : typeof data?.answerRo === 'string'
        ? data.answerRo
        : '';

  if (!response.ok || !data || !answerText) {
    throw new Error(mapTutorHttpError(response.status, uiLang, data?.error));
  }

  return {
    answer: answerText,
    answerRo: typeof data.answerRo === 'string' ? data.answerRo : answerText,
    notInBase: Boolean(data.notInBase),
    sources: Array.isArray(data.sources) ? data.sources : [],
    noteRu: typeof data.noteRu === 'string' ? data.noteRu : undefined,
  };
}
