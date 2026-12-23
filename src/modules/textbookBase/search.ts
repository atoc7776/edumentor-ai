import type { ChunkSearchHit, TextbookChunkRecord } from './types';

function normalizeForSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ș/g, 's')
    .replace(/ş/g, 's')
    .replace(/ț/g, 't')
    .replace(/ţ/g, 't')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeSearchQuery(query: string): string[] {
  const normalized = normalizeForSearch(query);
  if (!normalized) return [];
  const rawTokens = normalized.split(' ').filter((token) => token.length >= 2);
  return Array.from(new Set(rawTokens));
}

function countOccurrences(haystack: string, needle: string): number {
  if (!haystack || !needle) return 0;
  let count = 0;
  let offset = 0;
  while (offset <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, offset);
    if (idx === -1) break;
    count += 1;
    offset = idx + needle.length;
  }
  return count;
}

/**
 * Простой локальный поиск по ключевым словам (без платных векторных баз).
 * Используется и в кабинете родителя, и в будущем AI-репетитором для выборки только нужных фрагментов.
 */
export function searchTextbookChunks(
  chunks: TextbookChunkRecord[],
  query: string,
): ChunkSearchHit[] {
  const terms = tokenizeSearchQuery(query);
  if (terms.length === 0) {
    return chunks.map((chunk) => ({ chunk, score: 0, matchedTerms: [] }));
  }

  const hits: ChunkSearchHit[] = [];

  for (const chunk of chunks) {
    const normTopic = normalizeForSearch(chunk.topic);
    const normChapter = normalizeForSearch(chunk.chapter);
    const normText = normalizeForSearch(chunk.text);

    let score = 0;
    const matchedTerms: string[] = [];

    for (const term of terms) {
      const topicHits = countOccurrences(normTopic, term);
      const chapterHits = countOccurrences(normChapter, term);
      const textHits = countOccurrences(normText, term);

      if (topicHits > 0 || chapterHits > 0 || textHits > 0) {
        matchedTerms.push(term);
        score += topicHits * 6 + chapterHits * 4 + Math.min(textHits, 5) * 1.5;
      }
    }

    if (matchedTerms.length > 0) {
      if (matchedTerms.length === terms.length) {
        score += 5;
      }
      hits.push({ chunk, score, matchedTerms });
    }
  }

  return hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.chunk.page !== b.chunk.page) return a.chunk.page - b.chunk.page;
    return a.chunk.chunkIndex - b.chunk.chunkIndex;
  });
}

/**
 * Выбор небольшого количества релевантных фрагментов для передачи в будущий AI-репетитор.
 */
export function retrieveRelevantChunks(
  chunks: TextbookChunkRecord[],
  query: string,
  maxResults = 4,
): TextbookChunkRecord[] {
  return searchTextbookChunks(chunks, query)
    .filter((hit) => hit.score > 0)
    .slice(0, maxResults)
    .map((hit) => hit.chunk);
}
