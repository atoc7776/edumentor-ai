import type { TextbookChunkRecord } from '@/src/modules/textbookBase';
import type { SubjectId } from '@/src/shared/types';
import type { TutorSourceRef } from './types';

export interface TutorAskResponse {
  answerRo: string;
  notInBase: boolean;
  sources: TutorSourceRef[];
  noteRu?: string;
}

const REQUEST_TIMEOUT_MS = 45000;

function mapTutorHttpError(status: number, serverMessage?: string): string {
  if (status === 429) {
    return 'Limita temporară pentru serviciul AI a fost atinsă. Așteaptă câteva secunde și încearcă din nou.';
  }
  if (status === 503) {
    return 'Serviciul AI nu este disponibil momentan. Verifică configurarea cheii pe server sau încearcă mai târziu.';
  }
  if (status >= 500) {
    return 'Serviciul AI nu a putut răspunde acum. Încearcă din nou peste câteva momente.';
  }
  return serverMessage || 'Nu s-a putut obține răspunsul în acest moment. Încearcă din nou.';
}

export async function askTutorApi(params: {
  subjectId: SubjectId;
  question: string;
  chunks: TextbookChunkRecord[];
  testMode: boolean;
}): Promise<TutorAskResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Nu există conexiune la internet. Verifică rețeaua și încearcă din nou.');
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
      throw new Error('Răspunsul a durat prea mult. Încearcă din nou.');
    }
    throw new Error('Nu s-a putut stabili conexiunea cu serverul. Verifică internetul și încearcă din nou.');
  } finally {
    window.clearTimeout(timeoutId);
  }

  const data = (await response.json().catch(() => null)) as
    | (TutorAskResponse & { error?: string })
    | null;

  if (!response.ok || !data || typeof data.answerRo !== 'string') {
    throw new Error(mapTutorHttpError(response.status, data?.error));
  }

  return {
    answerRo: data.answerRo,
    notInBase: Boolean(data.notInBase),
    sources: Array.isArray(data.sources) ? data.sources : [],
    noteRu: typeof data.noteRu === 'string' ? data.noteRu : undefined,
  };
}
