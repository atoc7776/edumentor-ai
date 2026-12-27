import {
  createEmptyOcrCleanupStats,
  mergeOcrCleanupStats,
  normalizeChapterTextForSave,
  parsePageRangeString,
} from './ocrCleanup';
import type {
  ExtractedPdfPage,
  ImportedTextbookMeta,
  PdfExtractionResult,
  PdfOutlineEntry,
} from './types';
import type { StudentLanguage } from '@/src/shared/types';

export type TextbookFileKind = 'pdf' | 'md' | 'txt' | 'json';

export const TEXTBOOK_FILE_ACCEPT =
  'application/pdf,.pdf,application/json,.json,text/markdown,text/x-markdown,.md,.markdown,text/plain,.txt';

const MD_EXT_RE = /\.(?:md|markdown)$/i;
const TXT_EXT_RE = /\.txt$/i;
const PDF_EXT_RE = /\.pdf$/i;
const JSON_EXT_RE = /\.json$/i;

export function getTextbookFileKind(file: File): TextbookFileKind | null {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();

  if (PDF_EXT_RE.test(name) || type === 'application/pdf') return 'pdf';
  if (JSON_EXT_RE.test(name) || type === 'application/json' || type === 'text/json') return 'json';
  if (MD_EXT_RE.test(name) || type === 'text/markdown' || type === 'text/x-markdown') return 'md';
  if (TXT_EXT_RE.test(name) || type === 'text/plain') return 'txt';
  return null;
}

export function isSupportedTextbookFile(file: File): boolean {
  return getTextbookFileKind(file) !== null;
}

export function stripTextbookFileExtension(filename: string): string {
  return filename.replace(/\.(?:pdf|json|md|markdown|txt)$/i, '');
}

// СТРОГОЕ правило для Markdown: режем главы ТОЛЬКО по строкам, начинающимся с «## »
const STRICT_H2_RE = /^##[ \t]+(.+)$/;
const FENCE_RE = /^(?:```|~~~)/;

function countMeaningfulChars(text: string): number {
  return text.replace(/[^\p{L}\p{N}]+/gu, '').length;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

interface RawStructuredChapter {
  title: string;
  pageStart: number;
  pageEnd: number;
  text: string;
}

/**
 * Разбирает Markdown ТОЛЬКО по строкам, начинающимся с «## ».
 * НЕ угадывает заголовки по обрывкам предложений, переносам, `#` или `###`.
 * Заголовки глав сохраняются дословно без переписывания.
 */
export function parseStrictMarkdownChapters(content: string): {
  chapters: RawStructuredChapter[];
  suggestedTitle?: string;
} {
  let source = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (source.startsWith('---\n')) {
    const endFrontmatter = source.indexOf('\n---\n', 4);
    if (endFrontmatter !== -1 && endFrontmatter < 2000) {
      source = source.slice(endFrontmatter + 5);
    }
  }

  const lines = source.split('\n');
  const chapters: RawStructuredChapter[] = [];
  let inFence = false;
  let suggestedTitle: string | undefined;
  let activeTitle = '';
  let activeLines: string[] = [];

  const flush = () => {
    const rawBody = activeLines.join('\n').trim();
    if (!rawBody) return;
    const nextPage = chapters.length + 1;
    chapters.push({
      title: activeTitle,
      pageStart: nextPage,
      pageEnd: nextPage,
      text: rawBody,
    });
  };

  for (const rawLine of lines) {
    const trimmedStart = rawLine.trimStart();

    if (FENCE_RE.test(trimmedStart)) {
      inFence = !inFence;
      activeLines.push(rawLine);
      continue;
    }

    if (!inFence) {
      // Запоминаем первый «# Заголовок» до первой главы как название книги, не создавая по нему отдельную главу
      if (!suggestedTitle && !activeTitle && chapters.length === 0 && /^#[ \t]+(.+)$/.test(rawLine)) {
        const m = rawLine.match(/^#[ \t]+(.+)$/);
        if (m && m[1].trim()) {
          suggestedTitle = m[1].trim();
          continue;
        }
      }

      // Единственное правило нарезки глав: строка начинается ровно с «## »
      const h2Match = rawLine.match(STRICT_H2_RE);
      if (h2Match) {
        const exactHeading = h2Match[1].trim();
        if (exactHeading.length > 0) {
          flush();
          activeTitle = exactHeading;
          activeLines = [];
          continue;
        }
      }
    }

    activeLines.push(rawLine);
  }

  flush();

  return { chapters, suggestedTitle };
}

function splitPlainTextIntoChapters(content: string): RawStructuredChapter[] {
  const source = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const paragraphs = source
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const chapters: RawStructuredChapter[] = [];
  let buffer: string[] = [];
  let bufferWords = 0;

  for (const para of paragraphs) {
    const words = countWords(para);
    if (buffer.length > 0 && bufferWords + words > 460) {
      const idx = chapters.length + 1;
      chapters.push({
        title: '',
        pageStart: idx,
        pageEnd: idx,
        text: buffer.join('\n\n'),
      });
      buffer = [];
      bufferWords = 0;
    }
    buffer.push(para);
    bufferWords += words;
  }

  if (buffer.length > 0) {
    const idx = chapters.length + 1;
    chapters.push({
      title: '',
      pageStart: idx,
      pageEnd: idx,
      text: buffer.join('\n\n'),
    });
  }

  return chapters;
}

function normalizeJsonLang(raw: unknown): StudentLanguage | undefined {
  if (typeof raw !== 'string') return undefined;
  const lower = raw.trim().toLowerCase();
  if (lower === 'ru' || lower.startsWith('ru-')) return 'ru';
  if (lower === 'ro' || lower.startsWith('ro-')) return 'ro';
  return undefined;
}

/**
 * Разбирает структурированный JSON учебника формата:
 * { title, subject, grade, lang, chapters: [{ title, pages, text }] }
 */
export function parseStructuredTextbookJson(rawJson: string):
  | {
      status: 'ok';
      meta: ImportedTextbookMeta;
      chapters: RawStructuredChapter[];
    }
  | {
      status: 'invalid';
      message: string;
    } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson.replace(/^\uFEFF/, ''));
  } catch {
    return {
      status: 'invalid',
      message:
        'Некорректный JSON-файл. Проверьте синтаксис и кодировку UTF-8. Ожидается формат: { title, subject, grade, lang, chapters: [{ title, pages, text }] }.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      status: 'invalid',
      message:
        'Неверная структура JSON: корневым элементом должен быть объект с полем chapters.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.chapters) || obj.chapters.length === 0) {
    return {
      status: 'invalid',
      message:
        'В JSON не найден непустой список глав (chapters). Ожидается: { title, subject, grade, lang, chapters: [{ title, pages, text }] }.',
    };
  }

  const chapters: RawStructuredChapter[] = [];
  for (let i = 0; i < obj.chapters.length; i += 1) {
    const item = obj.chapters[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {
        status: 'invalid',
        message: `Глава №${i + 1} в JSON имеет неверный формат (ожидается объект { title, pages, text }).`,
      };
    }
    const ch = item as Record<string, unknown>;
    const title = typeof ch.title === 'string' ? ch.title.trim() : '';
    const text = typeof ch.text === 'string' ? ch.text : '';
    if (!title) {
      return {
        status: 'invalid',
        message: `В главе №${i + 1} отсутствует название (поле title).`,
      };
    }
    if (!text.trim()) {
      return {
        status: 'invalid',
        message: `В главе «${title}» отсутствует текст (поле text).`,
      };
    }
    const { pageStart, pageEnd } = parsePageRangeString(
      ch.pages as string | number | undefined,
      i + 1,
    );
    chapters.push({
      title,
      pageStart,
      pageEnd,
      text,
    });
  }

  const meta: ImportedTextbookMeta = {};
  if (typeof obj.title === 'string' && obj.title.trim()) {
    meta.title = obj.title.trim();
  }
  if (typeof obj.subject === 'string' && obj.subject.trim()) {
    meta.subject = obj.subject.trim();
  }
  if (typeof obj.grade === 'number' && Number.isFinite(obj.grade) && obj.grade >= 1) {
    meta.grade = Math.min(12, Math.max(1, Math.round(obj.grade)));
  } else if (typeof obj.grade === 'string' && obj.grade.trim()) {
    const num = Number(obj.grade.trim());
    if (Number.isFinite(num) && num >= 1) {
      meta.grade = Math.min(12, Math.max(1, Math.round(num)));
    }
  }
  const lang = normalizeJsonLang(obj.lang);
  if (lang) {
    meta.lang = lang;
  }

  return { status: 'ok', meta, chapters };
}

/**
 * Полностью локально (0 запросов к Gemini API, без авто-угадывания глав) разбирает:
 * - .json формата { title, subject, grade, lang, chapters: [{ title, pages, text }] }
 * - .md (режет главы ТОЛЬКО по строкам, начинающимся с «## »)
 * - .txt (обычный текст с нормализацией переносов и удалением точных дублей абзацев)
 * Заголовки глав сохраняются дословно.
 */
export async function extractTextbookFromMarkdownOrText(
  file: File,
  options?: {
    fromPage?: number;
    toPage?: number;
    onProgress?: (current: number, total: number) => void;
  },
): Promise<PdfExtractionResult> {
  const kind = getTextbookFileKind(file);
  if (kind !== 'md' && kind !== 'txt' && kind !== 'json') {
    return {
      status: 'invalid_file',
      message: 'Поддерживаются файлы формата .pdf, .json, .md и .txt.',
    };
  }

  let rawContent: string;
  try {
    rawContent = await file.text();
  } catch {
    return {
      status: 'invalid_file',
      message: 'Не удалось прочитать выбранный файл.',
    };
  }

  let rawChapters: RawStructuredChapter[] = [];
  let importedMeta: ImportedTextbookMeta | undefined;

  if (kind === 'json') {
    const parsed = parseStructuredTextbookJson(rawContent);
    if (parsed.status === 'invalid') {
      return {
        status: 'invalid_file',
        message: parsed.message,
      };
    }
    rawChapters = parsed.chapters;
    importedMeta = parsed.meta;
  } else if (kind === 'md') {
    const parsed = parseStrictMarkdownChapters(rawContent);
    rawChapters = parsed.chapters;
    if (parsed.suggestedTitle) {
      importedMeta = { title: parsed.suggestedTitle };
    }
  } else {
    rawChapters = splitPlainTextIntoChapters(rawContent);
  }

  if (rawChapters.length === 0) {
    return {
      status: 'no_text_layer',
      totalPages: 0,
      message: 'Выбранный файл пуст. Добавьте текст или выберите другой файл (.json, .md, .txt, .pdf).',
    };
  }

  const totalItems = rawChapters.length;
  const start = Math.max(1, Math.min(options?.fromPage ?? 1, totalItems));
  const end = Math.max(start, Math.min(options?.toPage ?? totalItems, totalItems));
  const countToRead = Math.max(1, end - start + 1);

  const extractedPages: ExtractedPdfPage[] = [];
  const emptyPageNumbers: number[] = [];
  const outlineEntries: PdfOutlineEntry[] = [];
  let meaningfulCharsTotal = 0;
  let totalWords = 0;

  for (let idx = start; idx <= end; idx += 1) {
    const chapter = rawChapters[idx - 1];
    // Жёсткая нормализация переносов и удаление точных дублей абзацев БЕЗ изменения заголовка
    const normalized = normalizeChapterTextForSave(chapter.text);
    const cleanedStats = createEmptyOcrCleanupStats();
    mergeOcrCleanupStats(cleanedStats, {
      removedDuplicateLines: normalized.removedDuplicateParagraphs,
    });

    const text = normalized.text;
    const meaningful = countMeaningfulChars(text);
    meaningfulCharsTotal += meaningful;

    if (meaningful < 18) {
      emptyPageNumbers.push(chapter.pageStart);
    } else {
      const exactTitle = chapter.title.trim();
      const isStructured = kind === 'json' || kind === 'md';
      extractedPages.push({
        pageNumber: chapter.pageStart,
        text,
        rawBrokenGlyphCount: 0,
        rawReplacementGlyphCount: 0,
        multiColumnDetected: false,
        sectionChapter: isStructured ? exactTitle : undefined,
        sectionTopic: isStructured ? exactTitle : undefined,
        headingCandidates:
          isStructured && exactTitle
            ? [{ text: exactTitle, isLargeFont: true, isTopRegion: true }]
            : [],
        ocrCleanupStats: cleanedStats,
      });

      if (isStructured && exactTitle) {
        outlineEntries.push({
          title: exactTitle,
          pageNumber: chapter.pageStart,
        });
      }

      totalWords += countWords(text);
    }

    options?.onProgress?.(idx - start + 1, countToRead);
  }

  if (extractedPages.length === 0 || meaningfulCharsTotal < 25) {
    return {
      status: 'no_text_layer',
      totalPages: totalItems,
      message:
        'После локальной очистки в файле не осталось связного текста. Проверьте содержимое файла.',
    };
  }

  return {
    status: 'ok',
    totalPages: totalItems,
    extractedPages,
    totalWords,
    emptyPageNumbers,
    outlineEntries,
    importedMeta,
  };
}
