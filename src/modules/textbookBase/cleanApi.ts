import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { normalizeExtractedText } from './pdfExtractor';

export interface CleanChunkResult {
  text: string;
  usedAi: false;
}

/**
 * Чисто локальная детерминированная очистка текста регулярками (0 запросов к Gemini API).
 * Убирает квадраты/PUA/мусорные символы, склеивает переносы через дефис и нормализует пробелы и седильи.
 */
export function cleanChunkTextLocally(rawText: string): string {
  return normalizeExtractedText(rawText).slice(0, BLUEPRINT_LIMITS.chunkTextMax);
}

/**
 * Оставлен для совместимости сигнатуры — всегда выполняет только локальную очистку без обращений к ИИ.
 */
export async function cleanChunkTextWithFallback(
  rawText: string,
): Promise<CleanChunkResult> {
  return {
    text: cleanChunkTextLocally(rawText),
    usedAi: false,
  };
}

/**
 * Последовательная или ограниченно-параллельная обработка списка с поддержкой AbortSignal.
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
