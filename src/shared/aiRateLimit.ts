/**
 * Клиентский ограничитель частоты запросов к Gemini AI (чат репетитора и генерация тестов):
 * - максимум 1 одновременный запрос и не чаще ~1 запроса в секунду;
 * - не более 14 запросов за 60 секунд (безопасный запас ниже лимита 15 RPM);
 * - автоматическая пауза и повтор при HTTP 429 (Retry-After или экспоненциальный backoff).
 */

const MIN_INTERVAL_MS = 1000;
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_MINUTE = 14;
const MAX_429_RETRIES = 2;
const BASE_RETRY_DELAY_MS = 3_500;
const MAX_RETRY_DELAY_MS = 20_000;

let tailQueue: Promise<void> = Promise.resolve();
let lastRequestAt = 0;
const requestTimestamps: number[] = [];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function parseRetryAfterMs(response: Response): number | null {
  const header = response.headers.get('Retry-After');
  if (!header) return null;
  const seconds = Number(header.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(1500, Math.round(seconds * 1000)));
  }
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) {
      return Math.min(MAX_RETRY_DELAY_MS, Math.max(1500, delta));
    }
  }
  return null;
}

async function waitForRateSlot(signal?: AbortSignal): Promise<void> {
  const now = Date.now();

  // Очищаем отметки старше 60 секунд
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] >= WINDOW_MS) {
    requestTimestamps.shift();
  }

  let waitMs = 0;
  const sinceLast = now - lastRequestAt;
  if (sinceLast < MIN_INTERVAL_MS) {
    waitMs = Math.max(waitMs, MIN_INTERVAL_MS - sinceLast);
  }

  if (requestTimestamps.length >= MAX_REQUESTS_PER_MINUTE) {
    const oldest = requestTimestamps[0];
    waitMs = Math.max(waitMs, WINDOW_MS - (now - oldest) + 100);
  }

  if (waitMs > 0) {
    await sleep(waitMs, signal);
  }

  const stamp = Date.now();
  lastRequestAt = stamp;
  requestTimestamps.push(stamp);
}

function runSerialized<T>(task: () => Promise<T>): Promise<T> {
  const run = tailQueue.then(task, task);
  tailQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function fetchWithAiRateLimit(
  input: string,
  init: RequestInit,
  options?: { signal?: AbortSignal; maxRetries?: number },
): Promise<Response> {
  const maxRetries = options?.maxRetries ?? MAX_429_RETRIES;
  const signal = options?.signal;

  return runSerialized(async () => {
    let attempt = 0;
    while (true) {
      await waitForRateSlot(signal);
      const response = await fetch(input, { ...init, signal });

      if (response.status !== 429 || attempt >= maxRetries) {
        return response;
      }

      const retryDelay =
        parseRetryAfterMs(response) ??
        Math.min(MAX_RETRY_DELAY_MS, BASE_RETRY_DELAY_MS * Math.pow(2, attempt));
      attempt += 1;
      await sleep(retryDelay, signal);
    }
  });
}
