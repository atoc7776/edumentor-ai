import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  ExtractedPdfPage,
  PdfExtractionResult,
  PdfHeadingCandidate,
  PdfOutlineEntry,
} from './types';
import {
  OCR_MASK_TOKEN,
  cleanInlineOcrArtifactsInText,
  cleanUnitAndPunctuationArtifacts,
  collapseGluedAndPhraseEchoes,
  createEmptyOcrCleanupStats,
  deduplicateAdjacentLines,
  deduplicateAdjacentSentences,
  deduplicateDelimiterEchoes,
  deduplicateDuplicateSpans,
  mergeOcrCleanupStats,
  normalizePunctuationAndBrackets,
  normalizeWordGlitchesAndCase,
  separateBlocksAndCaptions,
  type OcrCleanupStats,
} from './ocrCleanup';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfTextItemLike {
  str?: string;
  hasEOL?: boolean;
  width?: number;
  height?: number;
  transform?: number[];
}

interface PositionedSpan {
  str: string;
  x: number;
  endX: number;
  y: number;
  fontSize: number;
  hasEOL: boolean;
}

interface LineSegment {
  y: number;
  minX: number;
  maxX: number;
  fontSize: number;
  text: string;
}

// Буллиты и квадраты, которые шрифты PDF часто экспортируют как ■, □, ▪, •, Wingdings/Symbol PUA
const BULLET_GLYPHS_RE =
  /[\u25A0\u25A1\u25AA\u25AB\u25AC\u25AD\u25AE\u25B2\u25B6\u25B8\u25BA\u25C6\u25C7\u25CB\u25CF\u25E6\u2022\u2023\u2043\uF0B7\uF0A7\uF0D8\uF0FC\uF076\u27A2\u2756\u2713\u2714\u2610\u2611\u2612]+/g;

// Оставшиеся геометрические/битые глифы подмены, которые не должны попадать внутрь слов
const STRAY_BROKEN_GLYPHS_RE = /[\uFFFD\u25A2-\u25FF\uE000-\uF8FF]+/g;

// Подсчёт всех битых символов/квадратов (■, □, символы подмены, Wingdings/PUA)
const ALL_BROKEN_GLYPHS_GLOBAL_RE = /[\uFFFD\u25A0-\u25FF\uE000-\uF8FF]/g;

// Символы подмены кодировки (\uFFFD и не-буллитовые PUA-глифы)
const REPLACEMENT_GLYPHS_GLOBAL_RE = /[\uFFFD]|[\uE000-\uF075\uF077-\uF0A6\uF0A8-\uF0B6\uF0B8-\uF0D7\uF0D9-\uF0FB\uF0FD-\uF8FF]/g;

// Румынские проклитики/связки с дефисом, которые нельзя склеивать на переносе строки (s-au, într-un, dintr-o...)
const ROMANIAN_CLITIC_PREFIXES = new Set([
  's',
  'm',
  'l',
  'n',
  'c',
  'd',
  't',
  'v',
  'f',
  'o',
  'a',
  'i',
  'ș',
  'ț',
  'într',
  'dintr',
  'printr',
]);

/**
 * Подсчитывает количество битых символов (■, □, символы замены \uFFFD, PUA) в строке.
 * Не изменяет текст.
 */
export function countBrokenGlyphs(text: string): number {
  const matches = text.match(ALL_BROKEN_GLYPHS_GLOBAL_RE);
  return matches ? matches.length : 0;
}

function countReplacementGlyphs(text: string): number {
  const matches = text.match(REPLACEMENT_GLYPHS_GLOBAL_RE);
  return matches ? matches.length : 0;
}

/**
 * Однократная нормализация текста ПРИ ИМПОРТЕ / СОХРАНЕНИИ с возвратом статистики очистки OCR.
 * Сохраняет все валидные румынские диакритики: ă, â, î, ș, ț (и заглавные Ă, Â, Î, Ș, Ț).
 */
export function normalizeExtractedTextWithStats(raw: string): {
  text: string;
  stats: OcrCleanupStats;
} {
  const stats = createEmptyOcrCleanupStats();

  let text = raw
    // Убираем невидимые управляющие символы, BOM
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\u2028|\u2029/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Единые кавычки и апострофы
    .replace(/[\u201E\u201C\u201D\u201F\u00AB\u00BB\u2033\u2036]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B\u02BC\u00B4\u0060\u2032]/g, "'")
    // Единые дефисы и тире (soft-hyphen приводим к обычному дефису для последующей склейки переносов)
    .replace(/[\u00AD\u2010\u2011]/g, '-')
    .replace(/[\u2012\u2013\u2014\u2015]/g, '–')
    // Устаревшие формы седильи → стандартные румынские ș/ț (валидные ă, â, î, ș, ț не трогаем)
    .replace(/\u015F/g, 'ș')
    .replace(/\u015E/g, 'Ș')
    .replace(/\u0163/g, 'ț')
    .replace(/\u0162/g, 'Ț')
    // Буллиты/квадраты заменяем на аккуратный перенос строки и маркер списка
    .replace(BULLET_GLYPHS_RE, '\n- ');

  // Скрываем/помечаем одиночные «мусорные» OCR-вставки внутри абзацев, не удаляя весь раздел
  const artifactPass = cleanInlineOcrArtifactsInText(text);
  text = artifactPass.text;
  stats.cleanedOcrArtifacts += artifactPass.cleanedCount;
  stats.maskedOcrArtifacts += artifactPass.maskedCount;

  // Подчищаем любые оставшиеся редкие символы подмены/PUA
  text = text.replace(STRAY_BROKEN_GLYPHS_RE, '');

  // Склеиваем переносы слов через дефис на границе строки: "Emi-\nnescu" -> "Eminescu", "li-\nteratură" -> "literatură"
  // Сохраняем румынские связки вроде "s-au", "într-un", "dintr-o", "printr-o".
  text = text.replace(
    /(\p{L}+)[ \t]*-[ \t]*\n[ \t]*(\p{Ll}+)/gu,
    (fullMatch, left: string, right: string) => {
      if (ROMANIAN_CLITIC_PREFIXES.has(left.toLowerCase())) {
        return `${left}-${right}`;
      }
      return `${left}${right}`;
    },
  );

  // Склеиваем разорванные дефисом части слова с пробелом перед дефисом ("Emi -nescu" -> "Eminescu")
  text = text.replace(
    /(\p{L}{2,})[ \t]+-[ \t]*(\p{Ll}{2,})/gu,
    (fullMatch, left: string, right: string) => {
      if (ROMANIAN_CLITIC_PREFIXES.has(left.toLowerCase())) {
        return fullMatch;
      }
      return `${left}${right}`;
    },
  );

  // Чистим артефакты единиц измерения («200г% – 200 г» -> «200 г») и битые дефисы («достаточ-вы» -> «достаточ… вы»)
  const unitPass = cleanUnitAndPunctuationArtifacts(text);
  text = unitPass.text;
  stats.cleanedOcrArtifacts += unitPass.cleanedCount;

  // Нормализуем пробелы вокруг знаков препинания и скобок
  text = normalizePunctuationAndBrackets(text);

  // Убираем пустые и мусорные строки (одни "?", "-", пунктуация или одиночный маркер […] без текста)
  const filteredLines = text
    .split('\n')
    .map((line) => line.replace(/^(?:-\s*){2,}/, '- ').trim())
    .filter((line) => {
      if (!line) return false;
      const withoutMasks = line.split(OCR_MASK_TOKEN).join(' ');
      const alnumCount = withoutMasks.replace(/[^\p{L}\p{N}]+/gu, '').length;
      if (alnumCount === 0) return false;
      if (alnumCount === 1 && !/^\d+$/.test(withoutMasks.trim())) return false;
      if (/^[\s\-?.!•·,;:]+$/.test(withoutMasks)) return false;
      if (/\?(?:\s*\?){2,}/.test(withoutMasks)) return false;
      return true;
    })
    .map((line) => {
      // 1) Склеенные дубли («следуетследует» -> «следует», «А Б А Б» -> «А Б»)
      const phraseEcho = collapseGluedAndPhraseEchoes(line);
      stats.removedDuplicatePhrases += phraseEcho.removedCount;
      // 2) Повторы через разделители и скобки («(рис. 1.12) : рис. 1.12) :» -> «(рис. 1.12)»)
      const delimEcho = deduplicateDelimiterEchoes(phraseEcho.text);
      stats.removedDuplicatePhrases += delimEcho.removedCount;
      // 3) Прилипшие буквы и сбитый регистр («пПищевая» -> «Пищевая», «УжинжиН» -> «Ужин», «перекусУЕеЛШо» -> «перекус»)
      const wordCasePass = normalizeWordGlitchesAndCase(delimEcho.text);
      stats.cleanedOcrArtifacts += wordCasePass.cleanedCount;
      // 4) Дублирующиеся соседние предложения
      const sentEcho = deduplicateAdjacentSentences(wordCasePass.text);
      stats.removedDuplicatePhrases += sentEcho.removedCount;
      return normalizePunctuationAndBrackets(sentEcho.text).trim();
    })
    .filter(Boolean);

  // Убираем дублирующиеся и почти идентичные соседние строки (включая A, B, A, B)
  const lineEcho = deduplicateAdjacentLines(filteredLines);
  stats.removedDuplicateLines += lineEcho.removedCount;

  // Принудительно разделяем схемы, рисунки, таблицы и тематические вставки пустыми строками
  const separated = separateBlocksAndCaptions(lineEcho.lines.join('\n'));

  return {
    text: separated.replace(/\n{3,}/g, '\n\n').trim(),
    stats,
  };
}

/**
 * Однократная нормализация текста ПРИ ИМПОРТЕ / СОХРАНЕНИИ.
 * Никогда не вызывается при чтении или рендере уже сохранённых записей.
 * Сохраняет все валидные румынские диакритики: ă, â, î, ș, ț (и заглавные Ă, Â, Î, Ș, Ț).
 */
export function normalizeExtractedText(raw: string): string {
  return normalizeExtractedTextWithStats(raw).text;
}

function joinSegmentSpans(spans: PositionedSpan[]): {
  segment: LineSegment;
  removedDuplicateSpans: number;
} {
  const sortedRaw = [...spans].sort((a, b) => a.x - b.x);
  const { spans: sorted, removedCount: removedDuplicateSpans } = deduplicateDuplicateSpans(sortedRaw);
  let text = '';
  let prevEndX: number | null = null;
  let prevStr = '';
  let minX = sorted[0].x;
  let maxX = sorted[0].endX;
  let sumFont = 0;

  for (const span of sorted) {
    minX = Math.min(minX, span.x);
    maxX = Math.max(maxX, span.endX);
    sumFont += span.fontSize;

    if (prevEndX !== null && text.length > 0) {
      const gap = span.x - prevEndX;
      // Вставляем пробел только при реальном межсловном интервале (защита от рваных слов)
      const needsSpace =
        gap > span.fontSize * 0.22 &&
        !prevStr.endsWith(' ') &&
        !prevStr.endsWith('-') &&
        !span.str.startsWith(' ') &&
        !/^[.,;:!?\])"]/.test(span.str);
      if (needsSpace) {
        text += ' ';
      }
    }

    text += span.str;
    prevEndX = span.endX;
    prevStr = span.str;
  }

  return {
    segment: {
      y: sorted[0].y,
      minX,
      maxX,
      fontSize: sumFont / sorted.length,
      text,
    },
    removedDuplicateSpans,
  };
}

function collectHeadingCandidates(orderedSegments: LineSegment[]): PdfHeadingCandidate[] {
  const sortedFonts = orderedSegments.map((s) => s.fontSize).sort((a, b) => a - b);
  const medianFontSize = sortedFonts[Math.floor(sortedFonts.length / 2)] ?? 11;
  const largeFontThreshold = Math.max(medianFontSize + 1.4, medianFontSize * 1.15);

  const headingCandidates: PdfHeadingCandidate[] = [];
  const seenCandidates = new Set<string>();
  for (let i = 0; i < orderedSegments.length; i += 1) {
    const seg = orderedSegments[i];
    const isLargeFont = seg.fontSize >= largeFontThreshold;
    const isTopRegion = i < 4;
    if (!isLargeFont && !isTopRegion) continue;
    const normalizedLine = normalizeExtractedText(seg.text).replace(/\n+/g, ' ').trim();
    if (normalizedLine.length < 4 || normalizedLine.length > 120) continue;
    if (seenCandidates.has(normalizedLine)) continue;
    seenCandidates.add(normalizedLine);
    headingCandidates.push({
      text: normalizedLine,
      isLargeFont,
      isTopRegion,
    });
    if (headingCandidates.length >= 10) break;
  }

  return headingCandidates;
}

/**
 * Группирует элементы PDF в строковые сегменты с учётом X/Y координат.
 * Если на одной горизонтали есть большой разрыв (две колонки на одном Y), разбивает на два сегмента.
 * Затем при явной двухколоночной вёрстке читает: верхние заголовки -> левая колонка -> правая колонка -> низ.
 */
function reconstructPageText(items: unknown[]): {
  text: string;
  rawBrokenGlyphCount: number;
  rawReplacementGlyphCount: number;
  multiColumnDetected: boolean;
  headingCandidates: PdfHeadingCandidate[];
  ocrCleanupStats: OcrCleanupStats;
} {
  let rawCombined = '';
  const spans: PositionedSpan[] = [];

  for (const raw of items) {
    const item = raw as PdfTextItemLike;
    if (typeof item.str !== 'string') continue;
    rawCombined += item.str;
    if (item.str.trim().length === 0) continue;

    const transform = Array.isArray(item.transform) ? item.transform : null;
    const x = transform ? Number(transform[4] ?? 0) : 0;
    const y = transform ? Number(transform[5] ?? 0) : 0;
    const fontSize = Math.max(
      6,
      Math.abs(item.height || (transform ? Number(transform[3] ?? 11) : 11)) || 11,
    );
    const width = Math.max(0, Number(item.width ?? 0));

    spans.push({
      str: item.str,
      x,
      endX: x + width,
      y,
      fontSize,
      hasEOL: Boolean(item.hasEOL),
    });
  }

  const rawBrokenGlyphCount = countBrokenGlyphs(rawCombined);
  const rawReplacementGlyphCount = countReplacementGlyphs(rawCombined);

  if (spans.length === 0) {
    return {
      text: '',
      rawBrokenGlyphCount,
      rawReplacementGlyphCount,
      multiColumnDetected: false,
      headingCandidates: [],
      ocrCleanupStats: createEmptyOcrCleanupStats(),
    };
  }

  // Группируем спаны в горизонтальные строки по координате Y (в PDF Y растёт снизу вверх)
  const sortedByY = [...spans].sort((a, b) => (Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.x - b.x));
  const rowGroups: PositionedSpan[][] = [];

  for (const span of sortedByY) {
    const lastRow = rowGroups[rowGroups.length - 1];
    if (!lastRow) {
      rowGroups.push([span]);
      continue;
    }
    const rowY = lastRow[0].y;
    const rowFont = lastRow[0].fontSize;
    if (Math.abs(span.y - rowY) <= Math.max(rowFont, span.fontSize) * 0.45) {
      lastRow.push(span);
    } else {
      rowGroups.push([span]);
    }
  }

  // Внутри каждой строки режем широкие разрывы (> 3 * fontSize) на отдельные колоночные сегменты
  const segments: LineSegment[] = [];
  const pageStats = createEmptyOcrCleanupStats();
  for (const row of rowGroups) {
    const sortedRow = [...row].sort((a, b) => a.x - b.x);
    let currentGroup: PositionedSpan[] = [sortedRow[0]];

    for (let i = 1; i < sortedRow.length; i += 1) {
      const prev = sortedRow[i - 1];
      const curr = sortedRow[i];
      const gap = curr.x - prev.endX;
      const splitGapThreshold = Math.max(24, Math.max(prev.fontSize, curr.fontSize) * 2.8);
      if (gap > splitGapThreshold) {
        const joined = joinSegmentSpans(currentGroup);
        segments.push(joined.segment);
        pageStats.removedDuplicatePhrases += joined.removedDuplicateSpans;
        currentGroup = [curr];
      } else {
        currentGroup.push(curr);
      }
    }
    const joined = joinSegmentSpans(currentGroup);
    segments.push(joined.segment);
    pageStats.removedDuplicatePhrases += joined.removedDuplicateSpans;
  }

  // Оцениваем границы страницы и пытаемся безопасно определить двухколоночную вёрстку
  const pageMinX = Math.min(...segments.map((s) => s.minX));
  const pageMaxX = Math.max(...segments.map((s) => s.maxX));
  const pageWidth = Math.max(1, pageMaxX - pageMinX);

  let multiColumnDetected = false;
  let orderedSegments = segments;

  if (segments.length >= 6 && pageWidth > 220) {
    const splitCandidates = [0.46, 0.5, 0.54];
    for (const ratio of splitCandidates) {
      const splitX = pageMinX + pageWidth * ratio;
      const gutterHalf = Math.max(6, pageWidth * 0.015);
      const wideThreshold = pageWidth * 0.58;

      const leftSegs: LineSegment[] = [];
      const rightSegs: LineSegment[] = [];
      const spanningSegs: LineSegment[] = [];
      let crossingCount = 0;

      for (const seg of segments) {
        const segWidth = seg.maxX - seg.minX;
        if (segWidth >= wideThreshold) {
          spanningSegs.push(seg);
        } else if (seg.maxX <= splitX + gutterHalf) {
          leftSegs.push(seg);
        } else if (seg.minX >= splitX - gutterHalf) {
          rightSegs.push(seg);
        } else {
          crossingCount += 1;
        }
      }

      if (leftSegs.length >= 3 && rightSegs.length >= 3 && crossingCount <= 1) {
        const colTopY = Math.max(
          ...leftSegs.map((s) => s.y),
          ...rightSegs.map((s) => s.y),
        );
        const colBottomY = Math.min(
          ...leftSegs.map((s) => s.y),
          ...rightSegs.map((s) => s.y),
        );

        const topSpanning = spanningSegs
          .filter((s) => s.y > colTopY)
          .sort((a, b) => b.y - a.y);
        const midSpanning = spanningSegs
          .filter((s) => s.y <= colTopY && s.y >= colBottomY)
          .sort((a, b) => b.y - a.y);
        const bottomSpanning = spanningSegs
          .filter((s) => s.y < colBottomY)
          .sort((a, b) => b.y - a.y);

        const sortedLeft = leftSegs.sort((a, b) => b.y - a.y);
        const sortedRight = rightSegs.sort((a, b) => b.y - a.y);

        multiColumnDetected = true;
        const regionTexts: string[] = [];
        const regions = [
          topSpanning,
          midSpanning,
          sortedLeft,
          sortedRight,
          bottomSpanning,
        ];
        for (const region of regions) {
          if (region.length > 0) {
            regionTexts.push(region.map((seg) => seg.text).join('\n'));
          }
        }
        orderedSegments = [
          ...topSpanning,
          ...midSpanning,
          ...sortedLeft,
          ...sortedRight,
          ...bottomSpanning,
        ];
        const rawJoinedRegions = regionTexts.join('\n\n');
        const normalizedRegions = normalizeExtractedTextWithStats(rawJoinedRegions);
        mergeOcrCleanupStats(pageStats, normalizedRegions.stats);
        return {
          text: normalizedRegions.text,
          rawBrokenGlyphCount,
          rawReplacementGlyphCount,
          multiColumnDetected,
          headingCandidates: collectHeadingCandidates(orderedSegments),
          ocrCleanupStats: pageStats,
        };
      }
    }
  }

  if (!multiColumnDetected) {
    orderedSegments = [...segments].sort((a, b) =>
      Math.abs(b.y - a.y) > 2 ? b.y - a.y : a.minX - b.minX,
    );
  }

  const headingCandidates = collectHeadingCandidates(orderedSegments);
  const rawJoined = orderedSegments.map((seg) => seg.text).join('\n');
  const normalized = normalizeExtractedTextWithStats(rawJoined);
  mergeOcrCleanupStats(pageStats, normalized.stats);
  return {
    text: normalized.text,
    rawBrokenGlyphCount,
    rawReplacementGlyphCount,
    multiColumnDetected,
    headingCandidates,
    ocrCleanupStats: pageStats,
  };
}

interface PdfOutlineItemLike {
  title?: string;
  dest?: string | unknown[] | null;
  items?: PdfOutlineItemLike[];
}

async function resolveOutlinePageNumber(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  dest: string | unknown[] | null | undefined,
): Promise<number | null> {
  if (!dest) return null;
  let explicitDest: unknown[] | null = null;
  if (typeof dest === 'string') {
    const resolved = await pdfDoc.getDestination(dest);
    explicitDest = Array.isArray(resolved) ? resolved : null;
  } else if (Array.isArray(dest)) {
    explicitDest = dest;
  }
  if (!explicitDest || !explicitDest[0]) return null;
  try {
    const ref = explicitDest[0];
    if (typeof ref === 'number') {
      return ref + 1;
    }
    const pageIndex = await pdfDoc.getPageIndex(ref as Parameters<typeof pdfDoc.getPageIndex>[0]);
    return Number.isFinite(pageIndex) ? pageIndex + 1 : null;
  } catch {
    return null;
  }
}

async function extractOutlineEntries(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  startPage: number,
  endPage: number,
): Promise<PdfOutlineEntry[]> {
  try {
    const outline = (await pdfDoc.getOutline()) as PdfOutlineItemLike[] | null;
    if (!Array.isArray(outline) || outline.length === 0) return [];

    const results: PdfOutlineEntry[] = [];
    const seen = new Set<string>();
    const MAX_ENTRIES = 240;

    const walk = async (nodes: PdfOutlineItemLike[]) => {
      for (const node of nodes) {
        if (results.length >= MAX_ENTRIES) return;
        const rawTitle = typeof node.title === 'string' ? normalizeExtractedText(node.title).replace(/\n+/g, ' ').trim() : '';
        if (rawTitle.length >= 3 && node.dest) {
          const pageNumber = await resolveOutlinePageNumber(pdfDoc, node.dest);
          if (
            pageNumber !== null &&
            pageNumber >= startPage &&
            pageNumber <= endPage
          ) {
            const key = `${pageNumber}|${rawTitle.toLowerCase()}`;
            if (!seen.has(key)) {
              seen.add(key);
              results.push({ title: rawTitle.slice(0, 160), pageNumber });
            }
          }
        }
        if (Array.isArray(node.items) && node.items.length > 0) {
          await walk(node.items);
        }
      }
    };

    await walk(outline);
    return results.sort((a, b) => a.pageNumber - b.pageNumber);
  } catch {
    return [];
  }
}

function countMeaningfulChars(text: string): number {
  return text.replace(/[^\p{L}\p{N}]+/gu, '').length;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function isPageMeaningful(text: string): boolean {
  const meaningfulChars = countMeaningfulChars(text);
  if (meaningfulChars < 18) return false;
  const nonWs = text.replace(/\s+/g, '').length;
  if (nonWs === 0) return false;
  return meaningfulChars / nonWs >= 0.45;
}

export async function extractTextFromPdfFile(
  file: File,
  options?: {
    fromPage?: number;
    toPage?: number;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<PdfExtractionResult> {
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    return {
      status: 'invalid_file',
      message: 'Выберите файл формата PDF.',
    };
  }

  let data: ArrayBuffer;
  try {
    data = await file.arrayBuffer();
  } catch {
    return {
      status: 'invalid_file',
      message: 'Не удалось прочитать выбранный файл.',
    };
  }

  try {
    const loadingTask = pdfjsLib.getDocument({ data });
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;

    const start = Math.max(1, Math.min(options?.fromPage ?? 1, totalPages));
    const end = Math.max(start, Math.min(options?.toPage ?? totalPages, totalPages));
    const pagesToRead = Math.max(1, end - start + 1);

    const extractedPages: ExtractedPdfPage[] = [];
    const emptyPageNumbers: number[] = [];
    let meaningfulCharsTotal = 0;
    let totalWords = 0;

    for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const content = await page.getTextContent();
      const {
        text,
        rawBrokenGlyphCount,
        rawReplacementGlyphCount,
        multiColumnDetected,
        headingCandidates,
        ocrCleanupStats,
      } = reconstructPageText(content.items);
      const meaningfulChars = countMeaningfulChars(text);
      meaningfulCharsTotal += meaningfulChars;

      if (!isPageMeaningful(text)) {
        emptyPageNumbers.push(pageNumber);
      } else {
        extractedPages.push({
          pageNumber,
          text,
          rawBrokenGlyphCount,
          rawReplacementGlyphCount,
          multiColumnDetected,
          headingCandidates,
          ocrCleanupStats,
        });
        totalWords += countWords(text);
      }
      page.cleanup();
      options?.onProgress?.(pageNumber - start + 1, pagesToRead);
    }

    const outlineEntries = await extractOutlineEntries(pdfDoc, start, end);
    await loadingTask.destroy();

    const inspectedCount = end - start + 1;
    const avgMeaningfulPerPage = inspectedCount > 0 ? meaningfulCharsTotal / inspectedCount : 0;

    // Если текстовый слой отсутствует (скан PDF) или практически пуст — возвращаем предупреждение.
    if (extractedPages.length === 0 || meaningfulCharsTotal < 40 || avgMeaningfulPerPage < 15) {
      return {
        status: 'no_text_layer',
        totalPages,
        message:
          'В этом PDF не найден текстовый слой (похоже на скан или изображения страниц). Оригинальный PDF никуда не загружался. Скопируйте текст нужной темы вручную во вкладке «Вставить текст» или используйте PDF с распознанным текстом (OCR).',
      };
    }

    return {
      status: 'ok',
      totalPages,
      extractedPages,
      totalWords,
      emptyPageNumbers,
      outlineEntries,
    };
  } catch {
    return {
      status: 'invalid_file',
      message:
        'Не удалось разобрать PDF-файл. Возможно, он повреждён или защищён паролем. Попробуйте вставить текст темы вручную.',
    };
  }
}
