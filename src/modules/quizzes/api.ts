import type { TextbookChunkRecord } from '@/src/modules/textbookBase';
import type { SubjectId } from '@/src/shared/types';
import type { QuizQuestion } from './types';

export interface GenerateQuizResponse {
  title: string;
  questions: QuizQuestion[];
  insufficientMaterial: boolean;
  materialNoteRo?: string;
  materialNoteRu?: string;
}

const REQUEST_TIMEOUT_MS = 60000;

function mapQuizHttpError(status: number, serverMessage?: string): string {
  if (status === 429) {
    return 'Limita temporară pentru generarea testelor a fost atinsă. Așteaptă puțin și încearcă din nou.';
  }
  if (status === 503) {
    return 'Serviciul AI nu este disponibil momentan. Verifică configurarea cheii pe server sau încearcă mai târziu.';
  }
  if (status >= 500) {
    return 'Testul nu a putut fi generat acum din cauza unei erori temporare. Încearcă din nou.';
  }
  return serverMessage || 'Nu s-a putut genera testul în acest moment. Încearcă din nou.';
}

export async function generateQuizApi(params: {
  subjectId: SubjectId;
  chunks: TextbookChunkRecord[];
  questionCount: number;
  topicTitle?: string;
}): Promise<GenerateQuizResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Nu există conexiune la internet. Verifică rețeaua și încearcă din nou.');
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
      throw new Error('Generarea testului a durat prea mult. Încearcă din nou cu mai puține întrebări.');
    }
    throw new Error('Nu s-a putut stabili conexiunea cu serverul. Verifică internetul și încearcă din nou.');
  } finally {
    window.clearTimeout(timeoutId);
  }

  const data = (await response.json().catch(() => null)) as
    | (GenerateQuizResponse & { error?: string })
    | null;

  if (!response.ok || !data || !Array.isArray(data.questions) || data.questions.length === 0) {
    throw new Error(mapQuizHttpError(response.status, data?.error));
  }

  return {
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Mini-test',
    questions: data.questions,
    insufficientMaterial: Boolean(data.insufficientMaterial),
    materialNoteRo: typeof data.materialNoteRo === 'string' ? data.materialNoteRo : undefined,
    materialNoteRu: typeof data.materialNoteRu === 'string' ? data.materialNoteRu : undefined,
  };
}
