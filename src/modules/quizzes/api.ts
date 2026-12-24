import type { TextbookChunkRecord } from '@/src/modules/textbookBase';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import type { QuizQuestion } from './types';

export interface GenerateQuizResponse {
  title: string;
  questions: QuizQuestion[];
  insufficientMaterial: boolean;
  materialNoteRo?: string;
  materialNoteRu?: string;
}

const REQUEST_TIMEOUT_MS = 60000;

function mapQuizHttpError(status: number, lang: UiLanguage, serverMessage?: string): string {
  if (status === 429) {
    return lang === 'ru'
      ? 'Достигнут временный лимит генерации тестов. Подождите немного и попробуйте снова.'
      : 'Limita temporară pentru generarea testelor a fost atinsă. Așteaptă puțin și încearcă din nou.';
  }
  if (status === 503) {
    return lang === 'ru'
      ? 'Сервис AI временно недоступен. Проверьте настройку ключа на сервере или попробуйте позже.'
      : 'Serviciul AI nu este disponibil momentan. Verifică configurarea cheii pe server sau încearcă mai târziu.';
  }
  if (status >= 500) {
    return lang === 'ru'
      ? 'Тест не удалось сгенерировать из-за временной ошибки. Попробуйте снова.'
      : 'Testul nu a putut fi generat acum din cauza unei erori temporare. Încearcă din nou.';
  }
  return (
    serverMessage ||
    (lang === 'ru'
      ? 'Не удалось сгенерировать тест сейчас. Попробуйте снова.'
      : 'Nu s-a putut genera testul în acest moment. Încearcă din nou.')
  );
}

export async function generateQuizApi(params: {
  subjectId: SubjectId;
  subjectNameRu?: string;
  subjectNameRo?: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  chunks: TextbookChunkRecord[];
  questionCount: number;
  topicTitle?: string;
}): Promise<GenerateQuizResponse> {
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
    response = await fetch('/api/quiz/generate', {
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
        questionCount: params.questionCount,
        topicTitle: params.topicTitle,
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
          ? 'Генерация теста заняла слишком много времени. Попробуйте с меньшим числом вопросов.'
          : 'Generarea testului a durat prea mult. Încearcă din nou cu mai puține întrebări.',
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
    | (GenerateQuizResponse & { error?: string })
    | null;

  if (!response.ok || !data || !Array.isArray(data.questions) || data.questions.length === 0) {
    throw new Error(mapQuizHttpError(response.status, uiLang, data?.error));
  }

  return {
    title:
      typeof data.title === 'string' && data.title.trim()
        ? data.title.trim()
        : uiLang === 'ru'
          ? 'Мини-тест'
          : 'Mini-test',
    questions: data.questions,
    insufficientMaterial: Boolean(data.insufficientMaterial),
    materialNoteRo: typeof data.materialNoteRo === 'string' ? data.materialNoteRo : undefined,
    materialNoteRu: typeof data.materialNoteRu === 'string' ? data.materialNoteRu : undefined,
  };
}
