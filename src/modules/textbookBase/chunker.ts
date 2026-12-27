import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { countBrokenGlyphs, normalizeExtractedTextWithStats } from './pdfExtractor';
import {
  OCR_MASK_TOKEN,
  createEmptyOcrCleanupStats,
  deduplicateOverlappingLinesBetweenPages,
  mergeOcrCleanupStats,
  normalizePunctuationAndBrackets,
  separateBlocksAndCaptions,
  type OcrCleanupStats,
} from './ocrCleanup';
import type { ChunkDraft, ExtractedPdfPage, TextbookChunkRecord } from './types';

export const MIN_CHUNK_CHARS = 50;

export interface ChunkingOptions {
  chapter: string;
  topic: string;
  targetWords?: number;
  minWords?: number;
  maxWords?: number;
  overlapWords?: number;
  /** Если true, текст страниц уже прошёл однократную нормализацию (например, из pdfExtractor). */
  alreadyNormalized?: boolean;
}

export interface ChunkQualityReport {
  brokenGlyphCount: number;
  questionClusterCount: number;
  mixedColumnSuspect: boolean;
  tooShort: boolean;
  lowTextRatio: boolean;
  needsReview: boolean;
  reasons: string[];
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function truncateToMaxChars(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  return (lastSpace > maxChars * 0.7 ? slice.slice(0, lastSpace) : slice).trim();
}

const REPEATED_QUESTION_MARKS_RE = /\?(?:\s*\?){1,}/g;
const STRICT_QUESTION_GARBAGE_RE = /\?(?:\s*\?){2,}/;
const WIDE_INLINE_GAP_RE = /\p{L}[ \t]{4,}\p{L}/u;

/**
 * Проверяет, содержит ли фрагмент связный учебный текст (а не обрывок < 50 символов, квадраты или «?»).
 */
export function isCoherentChunkText(text: string): boolean {
  const withoutMasks = text.split(OCR_MASK_TOKEN).join(' ');
  const trimmed = withoutMasks.trim();
  if (trimmed.length < MIN_CHUNK_CHARS) return false;

  const alnumCount = trimmed.replace(/[^\p{L}\p{N}]+/gu, '').length;
  const nonWsCount = trimmed.replace(/\s+/g, '').length;
  if (alnumCount < 30 || nonWsCount === 0) return false;

  // Отсекаем куски, где преобладают символы подмены, вопросы или пунктуация
  if (alnumCount / nonWsCount < 0.5) return false;

  const letterWords = trimmed.match(/\p{L}{2,}/gu) ?? [];
  if (letterWords.length < 6) return false;

  return true;
}

function detectMixedColumnSuspect(text: string, multiColumnDetected: boolean): boolean {
  if (WIDE_INLINE_GAP_RE.test(text)) return true;

  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('- '));

  if (lines.length < 8) return false;

  const shortLines = lines.filter((line) => line.length < 24);
  const avgLineLen = lines.reduce((sum, line) => sum + line.length, 0) / lines.length;
  const noPunctuationEnds = lines.filter((line) => !/[.!?;:»"…]$/.test(line)).length;

  // На многоколоночных страницах рваные короткие строки без знаков конца предложения — частый признак перемешивания
  if (
    multiColumnDetected &&
    shortLines.length / lines.length >= 0.55 &&
    avgLineLen < 28 &&
    noPunctuationEnds / lines.length >= 0.6
  ) {
    return true;
  }

  // Сильно раздробленный текст из одних коротких обрывков (не стих, без знаков препинания)
  if (
    lines.length >= 10 &&
    lines.filter((line) => line.length < 18).length / lines.length >= 0.7 &&
    noPunctuationEnds / lines.length >= 0.75
  ) {
    return true;
  }

  return false;
}

/**
 * Оценивает качество фрагмента перед сохранением в Firestore (не изменяя текст).
 */
export function analyzeChunkQuality(
  text: string,
  meta?: {
    sourceBrokenGlyphCount?: number;
    sourceReplacementGlyphCount?: number;
    multiColumnDetected?: boolean;
  },
): ChunkQualityReport {
  const trimmed = text.trim();
  const withoutMasks = trimmed.split(OCR_MASK_TOKEN).join(' ');
  const maskedOcrCount = trimmed.split(OCR_MASK_TOKEN).length - 1;
  const brokenGlyphCount = countBrokenGlyphs(withoutMasks);
  const questionMatches = withoutMasks.match(REPEATED_QUESTION_MARKS_RE);
  const questionClusterCount = questionMatches ? questionMatches.length : 0;
  const sourceBroken = meta?.sourceBrokenGlyphCount ?? 0;
  const sourceReplacement = meta?.sourceReplacementGlyphCount ?? 0;
  const multiColumnDetected = Boolean(meta?.multiColumnDetected);

  const tooShort = withoutMasks.trim().length < MIN_CHUNK_CHARS;
  const alnumCount = withoutMasks.replace(/[^\p{L}\p{N}]+/gu, '').length;
  const nonWsCount = withoutMasks.replace(/\s+/g, '').length;
  const letterWords = withoutMasks.match(/\p{L}{2,}/gu) ?? [];
  const lowTextRatio =
    nonWsCount === 0 || alnumCount / nonWsCount < 0.5 || letterWords.length < 6;
  const mixedColumnSuspect = detectMixedColumnSuspect(withoutMasks, multiColumnDetected);

  const reasons: string[] = [];
  if (brokenGlyphCount > 0) {
    reasons.push(`остались битые символы (${brokenGlyphCount})`);
  }
  if (maskedOcrCount >= 3) {
    reasons.push(`скрыто нечитаемых OCR-вставок (${maskedOcrCount})`);
  }
  if (sourceReplacement >= 2 && maskedOcrCount === 0) {
    reasons.push(`на исходной странице PDF были символы замены (${sourceReplacement})`);
  } else if (sourceBroken >= 6) {
    reasons.push(`много служебных квадратов/буллитов до чистки (${sourceBroken})`);
  }
  if (questionClusterCount >= 1) {
    reasons.push(`повторяющиеся знаки «?» (${questionClusterCount})`);
  }
  if (mixedColumnSuspect) {
    reasons.push('подозрение на перемешанные колонки или рваные строки');
  }
  if (tooShort) {
    reasons.push(`слишком короткий (${trimmed.length} симв.)`);
  }
  if (lowTextRatio && !tooShort) {
    reasons.push('мало связного текста (много пунктуации/символов)');
  }

  return {
    brokenGlyphCount,
    questionClusterCount,
    mixedColumnSuspect,
    tooShort,
    lowTextRatio,
    needsReview: reasons.length > 0,
    reasons,
  };
}

/**
 * Определяет уже сохранённые бракованные/подозрительные фрагменты для фильтрации и безопасной очистки.
 * Не изменяет текст и не запускает повторную нормализацию при рендере.
 */
export function isBrokenChunkRecord(
  chunk: Pick<TextbookChunkRecord, 'text' | 'needsReview'>,
): boolean {
  if (chunk.needsReview === true) return true;
  const text = chunk.text ?? '';
  if (!isCoherentChunkText(text)) return true;
  if (countBrokenGlyphs(text) > 0) return true;
  if (STRICT_QUESTION_GARBAGE_RE.test(text)) return true;
  return false;
}

const GARBAGE_CONTROL_OR_MOJIBAKE_RE = /[\uFFFD\u0000-\u0008\u000E-\u001F\u007F]|\?\?|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|\u00E2[\u20AC-\u2122]/;

/**
 * Определяет, содержит ли текст реальные артефакты кодировки/распознавания,
 * из-за которых его действительно стоит отправлять в Gemini API.
 * Обычные чистые фрагменты пропускаются, чтобы не тратить время и квоту API.
 */
export function hasEncodingArtifacts(
  text: string,
  meta?: { sourceReplacementGlyphCount?: number; needsReview?: boolean },
): boolean {
  if (!text || !text.trim()) return false;
  if (countBrokenGlyphs(text) > 0) return true;
  if (GARBAGE_CONTROL_OR_MOJIBAKE_RE.test(text)) return true;
  if (STRICT_QUESTION_GARBAGE_RE.test(text)) return true;
  if ((meta?.sourceReplacementGlyphCount ?? 0) >= 2) return true;
  return false;
}

function cleanChunkSurface(text: string): string {
  return separateBlocksAndCaptions(normalizePunctuationAndBrackets(text))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

interface PageToken {
  text: string;
  page: number;
  breakBefore: 'none' | 'line' | 'paragraph';
  pageBrokenGlyphs: number;
  pageReplacementGlyphs: number;
  pageMultiColumn: boolean;
}

function findSentenceBreakNearEnd(tokens: PageToken[], minIndex: number, maxIndex: number): number {
  const sentenceEnd = /[.!?…;»"]+$/;
  for (let i = maxIndex; i >= minIndex; i -= 1) {
    if (sentenceEnd.test(tokens[i].text)) {
      return i + 1;
    }
  }
  return maxIndex + 1;
}

function joinTokens(tokens: PageToken[]): string {
  let result = '';
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (i > 0) {
      if (token.breakBefore === 'paragraph') {
        result += '\n\n';
      } else if (token.breakBefore === 'line') {
        result += '\n';
      } else {
        result += ' ';
      }
    }
    result += token.text;
  }
  return cleanChunkSurface(result);
}

/**
 * Нарезает страницы (или вставленный текст одной страницы) на логические фрагменты
 * примерно по 350–500 слов с небольшим перекрытием, сохраняя привязку к главе, теме и странице.
 * Нормализация выполняется только один раз при импорте (если alreadyNormalized !== true).
 */
export function buildTextbookChunksFromPages(
  pages: ExtractedPdfPage[],
  options: ChunkingOptions,
): ChunkDraft[] {
  const targetWords = options.targetWords ?? 420;
  const minWords = options.minWords ?? 350;
  const maxWords = options.maxWords ?? 500;
  const overlapWords = options.overlapWords ?? 50;
  const alreadyNormalized = options.alreadyNormalized ?? false;

  const chapter = options.chapter.trim().slice(0, BLUEPRINT_LIMITS.chunkChapterMax);
  const topic = options.topic.trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax);

  const tokens: PageToken[] = [];
  const pageStatsByNumber = new Map<number, OcrCleanupStats>();
  let prevPageCleanedText = '';

  for (const entry of pages) {
    const rawBrokenOnInput = alreadyNormalized
      ? entry.rawBrokenGlyphCount ?? countBrokenGlyphs(entry.text)
      : countBrokenGlyphs(entry.text);
    const rawReplacementOnInput = alreadyNormalized
      ? entry.rawReplacementGlyphCount ?? 0
      : 0;

    let cleaned: string;
    const entryStats = createEmptyOcrCleanupStats();
    if (alreadyNormalized) {
      cleaned = entry.text.trim();
      if (entry.ocrCleanupStats) {
        mergeOcrCleanupStats(entryStats, entry.ocrCleanupStats);
      }
    } else {
      const normalized = normalizeExtractedTextWithStats(entry.text);
      cleaned = normalized.text;
      mergeOcrCleanupStats(entryStats, normalized.stats);
    }

    if (!cleaned) continue;

    // Отбрасываем «эхо» строк на стыке двух соседних страниц (например, дублирующий заголовок/последняя строка)
    if (prevPageCleanedText) {
      const seamDedup = deduplicateOverlappingLinesBetweenPages(prevPageCleanedText, cleaned);
      if (seamDedup.removedCount > 0) {
        cleaned = seamDedup.text.trim();
        entryStats.removedDuplicateLines += seamDedup.removedCount;
      }
    }
    if (!cleaned) continue;
    prevPageCleanedText = cleaned;

    const safePage = Math.max(1, Math.min(Math.round(entry.pageNumber), BLUEPRINT_LIMITS.chunkPageMax));
    const existingStats = pageStatsByNumber.get(safePage) ?? createEmptyOcrCleanupStats();
    mergeOcrCleanupStats(existingStats, entryStats);
    pageStatsByNumber.set(safePage, existingStats);

    const lines = cleaned.split('\n');
    let pendingBlankLine = tokens.length > 0;
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
      const lineWords = lines[lineIdx].trim().split(/\s+/).filter(Boolean);
      if (lineWords.length === 0) {
        if (tokens.length > 0) {
          pendingBlankLine = true;
        }
        continue;
      }
      for (let wIdx = 0; wIdx < lineWords.length; wIdx += 1) {
        const breakBefore: PageToken['breakBefore'] =
          wIdx > 0
            ? 'none'
            : tokens.length === 0
              ? 'none'
              : pendingBlankLine
                ? 'paragraph'
                : lineIdx > 0
                  ? 'line'
                  : 'paragraph';
        tokens.push({
          text: lineWords[wIdx],
          page: safePage,
          breakBefore,
          pageBrokenGlyphs: rawBrokenOnInput,
          pageReplacementGlyphs: rawReplacementOnInput,
          pageMultiColumn: Boolean(entry.multiColumnDetected),
        });
      }
      pendingBlankLine = false;
    }
  }

  if (tokens.length === 0) return [];

  const chunks: ChunkDraft[] = [];
  let cursor = 0;
  let chunkIndex = 0;

  while (cursor < tokens.length) {
    const remaining = tokens.length - cursor;
    let endExclusive: number;

    if (remaining <= maxWords) {
      endExclusive = tokens.length;
    } else {
      const searchStart = Math.min(cursor + minWords - 1, tokens.length - 1);
      const searchEnd = Math.min(cursor + maxWords - 1, tokens.length - 1);
      const preferred = cursor + targetWords - 1;
      const breakAfterTarget = findSentenceBreakNearEnd(
        tokens,
        Math.max(searchStart, preferred - 40),
        searchEnd,
      );
      endExclusive =
        breakAfterTarget <= searchEnd + 1 && breakAfterTarget > searchStart
          ? breakAfterTarget
          : findSentenceBreakNearEnd(tokens, searchStart, searchEnd);
    }

    const slice = tokens.slice(cursor, endExclusive);
    const startPage = slice[0].page;
    const joined = joinTokens(slice);
    const text = truncateToMaxChars(joined, BLUEPRINT_LIMITS.chunkTextMax);
    const wordCount = countWords(text);

    if (wordCount > 0 && isCoherentChunkText(text)) {
      const seenPages = new Map<number, { broken: number; replacement: number; multiCol: boolean }>();
      for (const tok of slice) {
        if (!seenPages.has(tok.page)) {
          seenPages.set(tok.page, {
            broken: tok.pageBrokenGlyphs,
            replacement: tok.pageReplacementGlyphs,
            multiCol: tok.pageMultiColumn,
          });
        }
      }
      let sourceBrokenGlyphCount = 0;
      let sourceReplacementGlyphCount = 0;
      let multiColumnDetected = false;
      const chunkCleanupStats = createEmptyOcrCleanupStats();
      for (const [pageNo, pageMeta] of seenPages.entries()) {
        sourceBrokenGlyphCount += pageMeta.broken;
        sourceReplacementGlyphCount += pageMeta.replacement;
        if (pageMeta.multiCol) multiColumnDetected = true;
        const pStats = pageStatsByNumber.get(pageNo);
        if (pStats) {
          mergeOcrCleanupStats(chunkCleanupStats, pStats);
        }
      }

      const report = analyzeChunkQuality(text, {
        sourceBrokenGlyphCount,
        sourceReplacementGlyphCount,
        multiColumnDetected,
      });

      chunks.push({
        chapter,
        topic,
        page: startPage,
        text,
        wordCount,
        chunkIndex,
        needsReview: report.needsReview,
        brokenGlyphCount: report.brokenGlyphCount,
        sourceBrokenGlyphCount,
        multiColumnDetected,
        reviewReasons: report.reasons,
        ocrCleanupStats: chunkCleanupStats,
      });
      chunkIndex += 1;
    }

    if (endExclusive >= tokens.length) break;
    const nextCursor = Math.max(cursor + 1, endExclusive - overlapWords);
    cursor = nextCursor;
  }

  return chunks;
}

export function buildTextbookChunksFromRawText(
  rawText: string,
  pageNumber: number,
  options: ChunkingOptions,
): ChunkDraft[] {
  const safePage = Number.isFinite(pageNumber) && pageNumber >= 1 ? Math.round(pageNumber) : 1;
  return buildTextbookChunksFromPages(
    [
      {
        pageNumber: safePage,
        text: rawText,
        rawBrokenGlyphCount: countBrokenGlyphs(rawText),
      },
    ],
    {
      ...options,
      alreadyNormalized: false,
    },
  );
}
