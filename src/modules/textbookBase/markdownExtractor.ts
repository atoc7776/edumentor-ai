import { normalizeExtractedTextWithStats } from './pdfExtractor';
import { createEmptyOcrCleanupStats, mergeOcrCleanupStats } from './ocrCleanup';
import type { ExtractedPdfPage, PdfExtractionResult, PdfOutlineEntry } from './types';

export type TextbookFileKind = 'pdf' | 'md' | 'txt';

export const TEXTBOOK_FILE_ACCEPT =
  'application/pdf,.pdf,text/markdown,text/x-markdown,.md,.markdown,text/plain,.txt';

const MD_EXT_RE = /\.(?:md|markdown)$/i;
const TXT_EXT_RE = /\.txt$/i;
const PDF_EXT_RE = /\.pdf$/i;

export function getTextbookFileKind(file: File): TextbookFileKind | null {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();

  if (PDF_EXT_RE.test(name) || type === 'application/pdf') return 'pdf';
  if (MD_EXT_RE.test(name) || type === 'text/markdown' || type === 'text/x-markdown') return 'md';
  if (TXT_EXT_RE.test(name) || type === 'text/plain') return 'txt';
  return null;
}

export function isSupportedTextbookFile(file: File): boolean {
  return getTextbookFileKind(file) !== null;
}

export function stripTextbookFileExtension(filename: string): string {
  return filename.replace(/\.(?:pdf|md|markdown|txt)$/i, '');
}

const HEADING_RE = /^(#{1,3})[ \t]+(.+?)[ \t]*#*$/;
const SUB_HEADING_RE = /^(#{4,6})[ \t]+(.+?)[ \t]*#*$/;
const FENCE_RE = /^(?:```|~~~)/;
const HR_RE = /^(?:[-*_]\s*){3,}$/;
const TABLE_SEP_RE = /^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/;

function cleanHeadingMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/, '')
    .trim();
}

function stripInlineMarkdown(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';
  if (HR_RE.test(trimmed) || TABLE_SEP_RE.test(trimmed)) return '';

  // Простые Markdown-таблицы: «| Белки | 20 г |» -> «Белки — 20 г»
  let out = line;
  if (/^\|.*\|$/.test(trimmed)) {
    const cells = trimmed
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim())
      .filter(Boolean);
    out = cells.join(' – ');
  }

  return out
    // Картинки с подписью оставляем как текст подписи, без URL
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt.trim() ? alt.trim() : ''))
    // Ссылки [текст](url) -> текст
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Блок-цитаты
    .replace(/^[ \t]*>+[ \t]*/, '')
    // Маркеры списков * / + -> -
    .replace(/^[ \t]*[*+][ \t]+/, '- ')
    // Жирный / курсив / inline code
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(?=\S)(.*?)(?<=\S)\1/g, '$2')
    .replace(/`([^`]+)`/g, '$1');
}

function countMeaningfulChars(text: string): number {
  return text.replace(/[^\p{L}\p{N}]+/gu, '').length;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

interface RawMarkdownSection {
  chapter: string;
  topic: string;
  lines: string[];
}

function parseMarkdownSections(content: string): RawMarkdownSection[] {
  // Срезаем YAML frontmatter (--- ... ---) в начале файла, если есть
  let source = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (source.startsWith('---\n')) {
    const endFrontmatter = source.indexOf('\n---\n', 4);
    if (endFrontmatter !== -1 && endFrontmatter < 2000) {
      source = source.slice(endFrontmatter + 5);
    }
  }

  const lines = source.split('\n');
  const sections: RawMarkdownSection[] = [];
  let inFence = false;
  let activeChapter = '';
  let activeH2 = '';
  let activeTopic = '';
  let current: RawMarkdownSection = { chapter: '', topic: '', lines: [] };

  const flushCurrent = () => {
    const hasContent = current.lines.some((l) => l.trim().length > 0);
    if (hasContent) {
      sections.push(current);
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (FENCE_RE.test(trimmed)) {
      inFence = !inFence;
      continue;
    }

    if (!inFence) {
      const headingMatch = trimmed.match(HEADING_RE);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const headingTitle = cleanHeadingMarkdown(headingMatch[2]);
        if (headingTitle.length >= 2) {
          flushCurrent();
          if (level === 1) {
            activeChapter = headingTitle;
            activeH2 = '';
            activeTopic = '';
            current = { chapter: activeChapter, topic: headingTitle, lines: [] };
          } else if (level === 2) {
            activeH2 = headingTitle;
            activeTopic = headingTitle;
            current = { chapter: activeChapter, topic: activeTopic, lines: [] };
          } else {
            // level === 3: сохраняем контекст главы/H2, а ### становится отдельной темой/разделом
            const chapterForH3 = activeChapter || activeH2;
            activeTopic = headingTitle;
            current = { chapter: chapterForH3, topic: headingTitle, lines: [] };
          }
          continue;
        }
      }

      const subHeadingMatch = trimmed.match(SUB_HEADING_RE);
      if (subHeadingMatch) {
        const subTitle = cleanHeadingMarkdown(subHeadingMatch[2]);
        if (subTitle) {
          current.lines.push(subTitle);
        }
        continue;
      }
    }

    const cleanedLine = inFence ? rawLine : stripInlineMarkdown(rawLine);
    current.lines.push(cleanedLine);
  }

  flushCurrent();

  // Если в Markdown не было заголовков — возвращаем единый раздел
  if (sections.length === 0) {
    return [{ chapter: activeChapter, topic: activeTopic, lines: lines.map((l) => stripInlineMarkdown(l)) }];
  }

  return sections;
}

function splitPlainTextIntoSections(content: string): RawMarkdownSection[] {
  const source = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const paragraphs = source
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const sections: RawMarkdownSection[] = [];
  let buffer: string[] = [];
  let bufferWords = 0;

  for (const para of paragraphs) {
    const words = countWords(para);
    if (buffer.length > 0 && bufferWords + words > 460) {
      sections.push({ chapter: '', topic: '', lines: buffer });
      buffer = [];
      bufferWords = 0;
    }
    buffer.push(para);
    bufferWords += words;
  }

  if (buffer.length > 0) {
    sections.push({ chapter: '', topic: '', lines: buffer });
  }

  return sections;
}

/**
 * Полностью локально (0 запросов к Gemini API) разбирает .md / .markdown / .txt учебник:
 * - Markdown разбивает на темы/разделы по заголовкам (#, ##, ###) с сохранением привязки;
 * - прогоняет ту же локальную очистку (лишние пустые строки, дубли строк/фраз, пунктуация, OCR-артефакты);
 * - возвращает PdfExtractionResult, совместимый с текущим конвейером chunker/topicGrouper/writeBatch.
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
  if (kind !== 'md' && kind !== 'txt') {
    return {
      status: 'invalid_file',
      message: 'Поддерживаются файлы формата .pdf, .md и .txt.',
    };
  }

  let rawContent: string;
  try {
    rawContent = await file.text();
  } catch {
    return {
      status: 'invalid_file',
      message: 'Не удалось прочитать выбранный текстовый файл.',
    };
  }

  const rawSections =
    kind === 'md' ? parseMarkdownSections(rawContent) : splitPlainTextIntoSections(rawContent);

  if (rawSections.length === 0) {
    return {
      status: 'no_text_layer',
      totalPages: 0,
      message: 'Выбранный файл пуст. Добавьте текст или выберите другой файл (.md, .txt, .pdf).',
    };
  }

  const totalPages = rawSections.length;
  const start = Math.max(1, Math.min(options?.fromPage ?? 1, totalPages));
  const end = Math.max(start, Math.min(options?.toPage ?? totalPages, totalPages));
  const pagesToRead = Math.max(1, end - start + 1);

  const extractedPages: ExtractedPdfPage[] = [];
  const emptyPageNumbers: number[] = [];
  const outlineEntries: PdfOutlineEntry[] = [];
  let meaningfulCharsTotal = 0;
  let totalWords = 0;

  for (let pageNumber = start; pageNumber <= end; pageNumber += 1) {
    const section = rawSections[pageNumber - 1];
    const joinedBody = section.lines
      .join('\n')
      // Убираем лишние пустые строки ещё до финальной очистки
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    const normalized = normalizeExtractedTextWithStats(joinedBody);
    const cleanedStats = createEmptyOcrCleanupStats();
    mergeOcrCleanupStats(cleanedStats, normalized.stats);

    const text = normalized.text;
    const meaningful = countMeaningfulChars(text);
    meaningfulCharsTotal += meaningful;

    if (meaningful < 18) {
      emptyPageNumbers.push(pageNumber);
    } else {
      const safeTopic = section.topic.trim();
      const safeChapter = section.chapter.trim();
      extractedPages.push({
        pageNumber,
        text,
        rawBrokenGlyphCount: 0,
        rawReplacementGlyphCount: 0,
        multiColumnDetected: false,
        sectionChapter: kind === 'md' ? safeChapter : undefined,
        sectionTopic: kind === 'md' ? safeTopic : undefined,
        headingCandidates:
          kind === 'md' && safeTopic
            ? [{ text: safeTopic, isLargeFont: true, isTopRegion: true }]
            : [],
        ocrCleanupStats: cleanedStats,
      });

      if (kind === 'md' && (safeTopic || safeChapter)) {
        outlineEntries.push({
          title: safeTopic || safeChapter,
          pageNumber,
        });
      }

      totalWords += countWords(text);
    }

    options?.onProgress?.(pageNumber - start + 1, pagesToRead);
  }

  if (extractedPages.length === 0 || meaningfulCharsTotal < 25) {
    return {
      status: 'no_text_layer',
      totalPages,
      message:
        'После локальной очистки в файле не осталось связного текста. Проверьте содержимое файла.',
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
}
