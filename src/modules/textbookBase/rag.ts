import { clampGradeLevel, type GradeLevel, type SubjectId } from '@/src/shared/types';
import { isCoherentChunkText } from './chunker';
import { countBrokenGlyphs } from './pdfExtractor';
import { listLocalTextbookChunks, listLocalTextbooks } from './repository';
import { searchTextbookChunks, tokenizeSearchQuery } from './search';
import type { ChunkSearchHit, TextbookChunkRecord } from './types';

const STRICT_QUESTION_GARBAGE_RE = /\?(?:\s*\?){2,}/;

// Частотные служебные слова румынского языка, которые не должны давать ложные совпадения в RAG.
const RO_STOPWORDS = new Set([
  'si',
  'sau',
  'dar',
  'din',
  'cu',
  'pe',
  'la',
  'in',
  'de',
  'pentru',
  'despre',
  'care',
  'este',
  'sunt',
  'fost',
  'era',
  'mai',
  'cel',
  'cea',
  'cei',
  'cele',
  'un',
  'una',
  'unei',
  'unui',
  'lor',
  'lui',
  'ei',
  'al',
  'ale',
  'ai',
  'cum',
  'cand',
  'unde',
  'cine',
  'ce',
  'explica',
  'spune',
  'mi',
  'te',
  'rog',
  'imi',
  'sa',
  'nu',
  'se',
  'ca',
  'fi',
  'fara',
  'intre',
  'dupa',
  'pana',
  'prin',
  'sub',
  'foarte',
  'doar',
  'deja',
  'lectia',
  'manual',
  'tema',
]);

export function isCleanChunkForRag(chunk: TextbookChunkRecord): boolean {
  if (chunk.needsReview === true) return false;
  const text = chunk.text ?? '';
  if (!isCoherentChunkText(text)) return false;
  if (countBrokenGlyphs(text) > 0) return false;
  if (STRICT_QUESTION_GARBAGE_RE.test(text)) return false;
  return true;
}

export function getChunksForOwnerAndSubject(
  parentUid: string | null,
  subjectId: SubjectId,
  grade?: GradeLevel,
): {
  cleanChunks: TextbookChunkRecord[];
  excludedCount: number;
  textbookTitle: string | null;
  textbookLanguage: 'ru' | 'ro' | null;
} {
  const ownerId = parentUid ?? 'local';
  const effectiveTextbooks = listLocalTextbooks().filter(
    (tb) =>
      tb.subjectId === subjectId &&
      tb.parentUid === ownerId &&
      (grade === undefined || clampGradeLevel(tb.grade, 6) === grade),
  );

  const textbookIds = new Set(effectiveTextbooks.map((tb) => tb.id));

  const allMatchingChunks = listLocalTextbookChunks().filter(
    (chunk) => textbookIds.has(chunk.textbookId) && chunk.parentUid === ownerId,
  );

  const cleanChunks: TextbookChunkRecord[] = [];
  let excludedCount = 0;

  for (const chunk of allMatchingChunks) {
    if (isCleanChunkForRag(chunk)) {
      cleanChunks.push(chunk);
    } else {
      excludedCount += 1;
    }
  }

  cleanChunks.sort((a, b) => (a.page !== b.page ? a.page - b.page : a.chunkIndex - b.chunkIndex));

  return {
    cleanChunks,
    excludedCount,
    textbookTitle: effectiveTextbooks[0]?.title ?? null,
    textbookLanguage: effectiveTextbooks[0]?.language ?? null,
  };
}

export function listCleanChunksBySubject(
  parentUid: string | null,
  subjectId: SubjectId,
  grade?: GradeLevel,
): TextbookChunkRecord[] {
  return getChunksForOwnerAndSubject(parentUid, subjectId, grade).cleanChunks;
}

export function hasCleanChunksForSubject(
  parentUid: string | null,
  subjectId: SubjectId,
  grade?: GradeLevel,
): boolean {
  return listCleanChunksBySubject(parentUid, subjectId, grade).length > 0;
}

function buildEffectiveRagQuery(rawQuery: string): string {
  const tokens = tokenizeSearchQuery(rawQuery);
  const meaningful = tokens.filter((token) => !RO_STOPWORDS.has(token) && token.length >= 2);
  return meaningful.join(' ');
}

export interface RagRetrievalResult {
  cleanBaseCount: number;
  excludedCount: number;
  textbookTitle: string | null;
  matchedHits: ChunkSearchHit[];
  effectiveQueryTerms: string[];
}

/**
 * Локальный RAG-поиск без векторных баз данных:
 * фильтрует по владельцу (parentUid), предмету и качеству (игнорирует needsReview и битые глифы),
 * затем ранжирует фрагменты по ключевым словам темы, главы и текста.
 */
export function retrieveCleanChunksForStudent(options: {
  parentUid: string | null;
  subjectId: SubjectId;
  grade?: GradeLevel;
  query: string;
  topicFilter?: string;
  maxResults?: number;
}): RagRetrievalResult {
  const { parentUid, subjectId, grade, query, topicFilter = '', maxResults = 4 } = options;
  const { cleanChunks, excludedCount, textbookTitle } = getChunksForOwnerAndSubject(
    parentUid,
    subjectId,
    grade,
  );

  if (cleanChunks.length === 0) {
    return {
      cleanBaseCount: 0,
      excludedCount,
      textbookTitle,
      matchedHits: [],
      effectiveQueryTerms: [],
    };
  }

  const scopedChunks = topicFilter.trim()
    ? cleanChunks.filter((chunk) => {
        const needle = topicFilter.trim().toLowerCase();
        return (
          chunk.topic.toLowerCase() === needle ||
          chunk.chapter.toLowerCase() === needle ||
          `${chunk.chapter} · ${chunk.topic}`.toLowerCase() === needle
        );
      })
    : cleanChunks;

  const candidateChunks = scopedChunks.length > 0 ? scopedChunks : cleanChunks;
  const effectiveQuery = buildEffectiveRagQuery(query);
  const effectiveQueryTerms = tokenizeSearchQuery(effectiveQuery);

  // Если пользователь не указал содержательных слов, но выбрал конкретную тему — вернём её первые фрагменты.
  if (effectiveQueryTerms.length === 0) {
    if (topicFilter.trim() && scopedChunks.length > 0) {
      return {
        cleanBaseCount: cleanChunks.length,
        excludedCount,
        textbookTitle,
        matchedHits: scopedChunks.slice(0, maxResults).map((chunk) => ({
          chunk,
          score: 1,
          matchedTerms: [],
        })),
        effectiveQueryTerms: [],
      };
    }
    return {
      cleanBaseCount: cleanChunks.length,
      excludedCount,
      textbookTitle,
      matchedHits: [],
      effectiveQueryTerms: [],
    };
  }

  const hits = searchTextbookChunks(candidateChunks, effectiveQuery)
    .filter((hit) => hit.score >= 1.5)
    .slice(0, maxResults);

  return {
    cleanBaseCount: cleanChunks.length,
    excludedCount,
    textbookTitle,
    matchedHits: hits,
    effectiveQueryTerms,
  };
}

export function listUniqueTopicsFromChunks(chunks: TextbookChunkRecord[]): string[] {
  const seen = new Set<string>();
  const topics: string[] = [];
  for (const chunk of chunks) {
    const label = chunk.topic.trim() || chunk.chapter.trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      topics.push(label);
    }
  }
  return topics;
}
