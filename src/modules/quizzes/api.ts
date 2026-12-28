import type { TextbookChunkRecord } from '@/src/modules/textbookBase';
import { fetchWithAiRateLimit } from '@/src/shared/aiRateLimit';
import { getAgeGroupForGrade, type AgeGroup } from '@/src/shared/curriculum';
import type { CurriculumAlignment, QuizCurriculumScope } from '@/src/shared/curriculumAlignment';
import { resolveStudentGender, type StudentGender } from '@/src/shared/studentGender';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import type { QuizQuestion } from './types';

export interface GenerateQuizResponse {
  title: string;
  questions: QuizQuestion[];
  insufficientMaterial: boolean;
  materialNoteRo?: string;
  materialNoteRu?: string;
  quizScope?: QuizCurriculumScope;
  curriculumAlignment?: CurriculumAlignment;
}

const REQUEST_TIMEOUT_MS = 75000;

function mapQuizHttpError(status: number, lang: UiLanguage, serverMessage?: string): string {
  const statusTag = status > 0 ? ` (HTTP ${status})` : '';
  if (status === 404) {
    return lang === 'ru'
      ? `Маршрут генерации теста /api/quiz/generate не найден${statusTag}. Проверьте, что папка api/ задеплоена на сервере.`
      : `Ruta /api/quiz/generate nu a fost găsită${statusTag}. Verifică dacă folderul api/ este publicat pe server.`;
  }
  if (status === 429) {
    return lang === 'ru'
      ? `Достигнут временный лимит генерации тестов${statusTag}. Подождите немного и попробуйте снова.`
      : `Limita temporară pentru generarea testelor a fost atinsă${statusTag}. Așteaptă puțin și încearcă din nou.`;
  }
  if (status === 503) {
    const base =
      serverMessage ||
      (lang === 'ru'
        ? 'Сервис AI временно недоступен. Проверьте настройку GEMINI_API_KEY на сервере.'
        : 'Serviciul AI nu este disponibil momentan. Verifică configurarea GEMINI_API_KEY pe server.');
    return `${base}${statusTag}`;
  }
  if (status >= 500) {
    const base =
      serverMessage ||
      (lang === 'ru'
        ? 'Тест не удалось сгенерировать из-за временной ошибки сервера. Попробуйте снова.'
        : 'Testul nu a putut fi generat acum din cauza unei erori temporare a serverului. Încearcă din nou.');
    return `${base}${statusTag}`;
  }
  const base =
    serverMessage ||
    (lang === 'ru'
      ? 'Не удалось сгенерировать тест сейчас. Попробуйте снова.'
      : 'Nu s-a putut genera testul în acest moment. Încearcă din nou.');
  return `${base}${statusTag}`;
}

export async function generateQuizApi(params: {
  subjectId: SubjectId;
  subjectNameRu?: string;
  subjectNameRo?: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  chunks?: TextbookChunkRecord[];
  questionCount: number;
  topicTitle?: string;
  curriculum?: 'moldova_mec';
  optionalSnippet?: string;
  imageBase64?: string;
  imageMimeType?: string;
  quizScope?: QuizCurriculumScope;
  ageGroup?: AgeGroup;
  studentName?: string;
  studentGender?: StudentGender;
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
    response = await fetchWithAiRateLimit(
      '/api/quiz/generate',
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
          questionCount: params.questionCount,
          topicTitle: params.topicTitle,
          curriculum: params.curriculum ?? 'moldova_mec',
          optionalSnippet: params.optionalSnippet,
          imageBase64: params.imageBase64,
          imageMimeType: params.imageMimeType,
          quizScope: params.quizScope ?? 'requested_topic',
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
    quizScope: data.quizScope,
    curriculumAlignment: data.curriculumAlignment,
  };
}
