import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import type { StudentLanguage, UiLanguage } from '@/src/shared/types';
import { normalizeExtractedText } from './pdfExtractor';

export interface CleanChunkResult {
  text: string;
  usedAi: boolean;
}

const REQUEST_TIMEOUT_MS = 22_000;

/**
 * Сначала выполняет детерминированную локальную чистку (квадраты, PUA, кавычки, переносы через дефис, седильи),
 * затем при наличии связи вызывает /api/chunks/clean для разделения склеенных слов и восстановления диакритик ă, â, î, ș, ț.
 * При ошибке сети, лимите API или отмене безопасно возвращает локально очищенный текст (если не была запрошена отмена).
 */
export async function cleanChunkTextWithFallback(
  rawText: string,
  options: {
    language: StudentLanguage;
    uiLang: UiLanguage;
    signal?: AbortSignal;
  },
): Promise<CleanChunkResult> {
  const localCleaned = normalizeExtractedText(rawText).slice(0, BLUEPRINT_LIMITS.chunkTextMax);
  if (!localCleaned) {
    return { text: '', usedAi: false };
  }

  if (options.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onParentAbort, { once: true });
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch('/api/chunks/clean', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        text: localCleaned,
        language: options.language,
        uiLang: options.uiLang,
      }),
    });

    if (!response.ok) {
      return { text: localCleaned, usedAi: false };
    }

    const data = (await response.json()) as { text?: string; usedAi?: boolean };
    if (typeof data.text === 'string' && data.text.trim().length > 0) {
      // Финальный проход локальной чистки гарантирует отсутствие битых глифов и устаревших седильй
      const verified = normalizeExtractedText(data.text).slice(0, BLUEPRINT_LIMITS.chunkTextMax);
      if (verified.length >= Math.min(20, Math.floor(localCleaned.length * 0.45))) {
        return { text: verified, usedAi: Boolean(data.usedAi) };
      }
    }

    return { text: localCleaned, usedAi: false };
  } catch (err) {
    if (options.signal?.aborted) {
      throw err instanceof Error ? err : new DOMException('Aborted', 'AbortError');
    }
    return { text: localCleaned, usedAi: false };
  } finally {
    window.clearTimeout(timeoutId);
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Запускает асинхронную обработку списка элементов небольшими параллельными пакетами (concurrency 3–5).
 * Уважает AbortSignal и вызывает onItemComplete по мере завершения каждого элемента.
 */
export async function runWithConcurrency<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  options?: {
    signal?: AbortSignal;
    onItemComplete?: (completed: number, total: number) => void;
  },
): Promise<{ completed: number; cancelled: boolean }> {
  const total = items.length;
  if (total === 0) return { completed: 0, cancelled: false };

  const workerCount = Math.max(1, Math.min(Math.floor(concurrency) || 1, total));
  let nextIndex = 0;
  let completed = 0;
  let cancelled = false;

  const runWorker = async () => {
    while (true) {
      if (options?.signal?.aborted) {
        cancelled = true;
        return;
      }
      const currentIdx = nextIndex;
      if (currentIdx >= total) return;
      nextIndex += 1;
      try {
        await worker(items[currentIdx], currentIdx);
        completed += 1;
        options?.onItemComplete?.(completed, total);
      } catch {
        if (options?.signal?.aborted) {
          cancelled = true;
          return;
        }
        completed += 1;
        options?.onItemComplete?.(completed, total);
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return { completed, cancelled: cancelled || Boolean(options?.signal?.aborted) };
}
