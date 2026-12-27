import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import type { UiLanguage } from '@/src/shared/types';
import { buildTextbookChunksFromPages } from './chunker';
import type {
  ChunkDraft,
  ExtractedPdfPage,
  PdfOutlineEntry,
  TextbookChunkRecord,
} from './types';

export interface TopicPart {
  id: string;
  chunk: TextbookChunkRecord;
  partNumber: number;
  partCount: number;
  partLabel: string;
  displayTitle: string;
  pageStart: number;
  pageEnd: number;
  pageRangeLabel: string;
}

export interface TopicGroup {
  key: string;
  title: string;
  chapter: string;
  isFallbackTitle: boolean;
  pageStart: number;
  pageEnd: number;
  pageRangeLabel: string;
  totalWords: number;
  needsReviewCount: number;
  parts: TopicPart[];
  chunks: TextbookChunkRecord[];
}

const FALLBACK_CLUSTER_SIZE = 3;

const CHAPTER_HEADING_RE =
  /^(?:unitatea(?:\s+de\s+[îi]nv[ăa][țt]are)?|capitolul|modulul|глава|раздел|модуль)\b[\s.:–—-]*\S/i;

const TOPIC_HEADING_RE =
  /^(?:tema|lec[țt]ia|lec[țt]ie|subtema|paragraful|§|тема|параграф|урок)\b[\s.:–—-]*\S/i;

const NUMBERED_HEADING_RE =
  /^(?:[IVXLC]{1,5}\.|[1-9]\d{0,2}(?:\.[1-9]\d{0,2}){0,2}[.)]?)\s+([\p{Lu}][\p{L}\p{N}\s,;:'"()–—-]{2,88})$/u;

const TOC_HEADER_RE =
  /^(?:cuprins|sumar|tabla de materii|содержание|оглавление)\s*:?$/i;

const TOC_LINE_RE =
  /^(.{4,105}?)(?:\s*[._·•…]{2,}\s*|\s{2,})(\d{1,4})\s*$/;

const IGNORED_HEADING_RE =
  /^(?:exerci[țt]ii|aplica[țt]ii|[îi]ntreb[ăa]ri|evaluare|re[țt]ine|dic[țt]ionar|vocabular|observ[ăa]|analizeaz[ăa]|r[ăa]spunde|descoper[ăa]|tem[ăa]\s+pentru\s+acas[ăa]|studiu\s+de\s+caz|fig\.?|figura|tabelul|tab\.?|schema|sursa|вопросы|задания|упражнения|запомни|словарь|выводы|проверь\s+себя|домашнее\s+задание|рис\.?|рисунок|таблица|схема|диаграмма|ответьте|назовите|объясните|сравните|перечислите|определите|выполните|заполните|рассчитайте|решите|прочитайте|подумайте|вспомните|повторите|выберите|подчеркните|запишите|isbn|copyright|http|www\.|cuprins|sumar|содержание|оглавление|ministerul|editura)(?=$|[:!.,\s–—-])/i;

// Ссылки на рисунки/схемы/таблицы в скобках внутри заголовка — явный признак вырванного куска текста
const PAREN_FIGURE_REF_RE =
  /\(\s*(?:см\.?\s*)?(?:рис|рисунок|схема|схеме|схемы|табл|таблица|диагр|фото|fig|figura|schema|tabelul)\b[^)]*\)/i;

// Обрывки фраз, начинающиеся с союза/предлога/наречия-хвоста
const DANGLING_START_WORD_RE =
  /^(?:и|а|но|или|что|чтобы|который|которая|которое|которые|поэтому|также|только|после|перед|между|через|если|когда|хотя|потому|где|куда|откуда|при\s+этом|в\s+том\s+числе|și|si|sau|dar|că|ca|care|numai|doar|după|dupa|înainte|în|între|prin|dacă|daca|când|cand|deși|unde|astfel|de\s+asemenea)\s+/i;

const TRAILING_SENTENCE_RE = /[;?!,…]$/;

function hasBalancedParens(text: string): boolean {
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function normalizeKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function cleanHeadingTitle(raw: string): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/[._·•…]{2,}\s*\d*\s*$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s–—\-•·]+/, '')
    .replace(/[\s–—\-•·,;:]+$/, '')
    .trim();
  return cleaned.slice(0, BLUEPRINT_LIMITS.chunkTopicMax);
}

export function isPlausibleHeading(raw: string): boolean {
  const trimmedRaw = raw.trim();
  if (!trimmedRaw) return false;
  // Отсекаем строки, начинающиеся с оторванной пунктуации или многоточия
  if (/^[….,;:)\]]/.test(trimmedRaw)) return false;

  const title = cleanHeadingTitle(trimmedRaw);
  if (title.length < 4 || title.length > 105) return false;
  if (TRAILING_SENTENCE_RE.test(title)) return false;
  if (!hasBalancedParens(title)) return false;
  if (title.includes('…') || title.includes('[…]')) return false;
  // Заголовки не должны содержать вырванные ссылки вида «(схема 1.2)», «(рис. 3)»
  if (PAREN_FIGURE_REF_RE.test(title)) return false;

  // Отсекаем строки со строчной буквы (оторванные хвосты слов/фраз вроде «мическую обработку»)
  if (/^\p{Ll}/u.test(title)) return false;

  // Отсекаем фразы, заканчивающиеся точкой, кроме коротких явных «Глава N. ...» / «Тема N. ...»
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.length > 11) return false;
  if (title.endsWith('.') && !TOPIC_HEADING_RE.test(title) && !CHAPTER_HEADING_RE.test(title)) {
    return false;
  }

  // Отсекаем оторванные хвосты, начинающиеся с «только ...», «после ...», «и ...», «что ...»
  if (
    DANGLING_START_WORD_RE.test(title) &&
    !TOPIC_HEADING_RE.test(title) &&
    !CHAPTER_HEADING_RE.test(title)
  ) {
    return false;
  }

  const letters = title.match(/\p{L}/gu) ?? [];
  if (letters.length < 3) return false;
  const digits = title.match(/\d/g) ?? [];
  if (digits.length > letters.length) return false;
  if (IGNORED_HEADING_RE.test(title)) return false;
  const withoutNumPrefix = title.replace(/^(?:[IVXLC]{1,5}\.|[1-9]\d{0,2}(?:\.[1-9]\d{0,2}){0,2}[.)]?)\s+/u, '');
  if (withoutNumPrefix !== title && IGNORED_HEADING_RE.test(withoutNumPrefix)) return false;
  if (/^\d+\s*[./–-]\s*\d+$/.test(title)) return false;
  return true;
}

function classifyHeadingLine(
  line: string,
  options?: { isLargeFont?: boolean; isTopRegion?: boolean },
): { kind: 'chapter' | 'topic'; title: string } | null {
  const cleaned = cleanHeadingTitle(line);
  if (!isPlausibleHeading(cleaned)) return null;

  if (CHAPTER_HEADING_RE.test(cleaned)) {
    return { kind: 'chapter', title: cleaned.slice(0, BLUEPRINT_LIMITS.chunkChapterMax) };
  }

  if (TOPIC_HEADING_RE.test(cleaned)) {
    return { kind: 'topic', title: cleaned };
  }

  const numberedMatch = cleaned.match(NUMBERED_HEADING_RE);
  if (numberedMatch) {
    // Строка вида "1.2. Roma și barbarii" — не берём короткие обрывки упражнений
    const rest = numberedMatch[1].trim();
    if (rest.length >= 4 && !rest.endsWith('.') && !IGNORED_HEADING_RE.test(rest)) {
      return { kind: 'topic', title: cleaned };
    }
  }

  if (options?.isLargeFont) {
    // Крупный шрифт на странице — очень сильный признак настоящего заголовка
    const isAllCapsNoise = cleaned.length > 70 && cleaned === cleaned.toUpperCase();
    if (!isAllCapsNoise && !cleaned.endsWith('.')) {
      return { kind: 'topic', title: cleaned };
    }
  }

  if (options?.isTopRegion) {
    const words = cleaned.split(/\s+/).filter(Boolean);
    const isTitleCaseOrCaps =
      cleaned === cleaned.toUpperCase() || /^\p{Lu}/u.test(cleaned);
    if (
      isTitleCaseOrCaps &&
      words.length >= 2 &&
      words.length <= 9 &&
      !cleaned.endsWith('.') &&
      !cleaned.includes(':')
    ) {
      return { kind: 'topic', title: cleaned };
    }
  }

  return null;
}

export function formatPageRange(
  pageStart: number,
  pageEnd: number,
  uiLang: UiLanguage,
): string {
  const start = Math.max(1, Math.round(pageStart));
  const end = Math.max(start, Math.round(pageEnd));
  const prefix = uiLang === 'ru' ? 'стр.' : 'pag.';
  return start === end ? `${prefix} ${start}` : `${prefix} ${start}–${end}`;
}

export function buildFallbackTopicTitle(
  pageStart: number,
  pageEnd: number,
  uiLang: UiLanguage,
): string {
  const prefix = uiLang === 'ru' ? 'Раздел' : 'Secțiune';
  return `${prefix} (${formatPageRange(pageStart, pageEnd, uiLang)})`;
}

/**
 * Пробует локально извлечь оглавление (Cuprins / Содержание) из первых 12 страниц PDF.
 * Если удаётся найти совпадение заголовка со страницей текста, автоматически вычисляет сдвиг нумерации.
 */
export function parseTextTableOfContents(pages: ExtractedPdfPage[]): PdfOutlineEntry[] {
  const scanPages = pages.slice(0, 12);
  const rawEntries: Array<{ title: string; printedPage: number }> = [];
  let inToc = false;
  let tocPagesSeen = 0;

  for (const page of scanPages) {
    const lines = page.text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    let matchedOnPage = 0;
    for (const line of lines) {
      if (TOC_HEADER_RE.test(line)) {
        inToc = true;
        continue;
      }
      if (!inToc) continue;

      const match = line.match(TOC_LINE_RE);
      if (match) {
        const title = cleanHeadingTitle(match[1]);
        const printedPage = Number(match[2]);
        if (
          Number.isInteger(printedPage) &&
          printedPage >= 1 &&
          printedPage <= BLUEPRINT_LIMITS.chunkPageMax &&
          isPlausibleHeading(title)
        ) {
          rawEntries.push({ title, printedPage });
          matchedOnPage += 1;
        }
      }
    }

    if (inToc && matchedOnPage > 0) {
      tocPagesSeen += 1;
      if (tocPagesSeen >= 3) break;
    } else if (inToc && tocPagesSeen > 0) {
      break;
    }
  }

  if (rawEntries.length < 2) return [];

  // Пробуем определить смещение (pdfPageNumber - printedPage) по первым нескольким совпадениям
  const offsetVotes = new Map<number, number>();
  for (const entry of rawEntries.slice(0, 12)) {
    const needle = normalizeKey(entry.title);
    if (needle.length < 6) continue;
    for (const page of pages) {
      const pageHead = normalizeKey(page.text.slice(0, 600));
      if (pageHead.includes(needle)) {
        const offset = page.pageNumber - entry.printedPage;
        if (offset >= -5 && offset <= 25) {
          offsetVotes.set(offset, (offsetVotes.get(offset) ?? 0) + 1);
        }
        break;
      }
    }
  }

  let bestOffset = 0;
  let bestVotes = 0;
  for (const [offset, votes] of offsetVotes.entries()) {
    if (votes > bestVotes) {
      bestVotes = votes;
      bestOffset = offset;
    }
  }

  const maxPage = pages[pages.length - 1]?.pageNumber ?? BLUEPRINT_LIMITS.chunkPageMax;
  const dedup = new Set<string>();
  const resolved: PdfOutlineEntry[] = [];

  for (const entry of rawEntries) {
    const pdfPage = Math.max(1, Math.min(maxPage, entry.printedPage + bestOffset));
    const key = `${pdfPage}|${normalizeKey(entry.title)}`;
    if (dedup.has(key)) continue;
    dedup.add(key);
    resolved.push({ title: entry.title, pageNumber: pdfPage });
  }

  return resolved.sort((a, b) => a.pageNumber - b.pageNumber);
}

interface ResolvedPageSection {
  chapter: string;
  topic: string;
  pages: ExtractedPdfPage[];
}

function detectPageHeading(page: ExtractedPdfPage): { chapter?: string; topic?: string } {
  let detectedChapter: string | undefined;
  let detectedTopic: string | undefined;

  if (page.headingCandidates && page.headingCandidates.length > 0) {
    for (const candidate of page.headingCandidates) {
      const match = classifyHeadingLine(candidate.text, {
        isLargeFont: candidate.isLargeFont,
        isTopRegion: candidate.isTopRegion,
      });
      if (!match) continue;
      if (match.kind === 'chapter' && !detectedChapter) {
        detectedChapter = match.title;
      } else if (match.kind === 'topic' && !detectedTopic) {
        detectedTopic = match.title;
      }
      if (detectedChapter && detectedTopic) break;
    }
  }

  if (!detectedChapter || !detectedTopic) {
    const lines = page.text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 12);

    for (let i = 0; i < lines.length; i += 1) {
      const match = classifyHeadingLine(lines[i], {
        isLargeFont: false,
        isTopRegion: i < 2,
      });
      if (!match) continue;
      if (match.kind === 'chapter' && !detectedChapter) {
        detectedChapter = match.title;
      } else if (match.kind === 'topic' && !detectedTopic) {
        // Не перезаписываем более точный крупный заголовок слабым top-region
        detectedTopic = match.title;
      }
      if (detectedChapter && detectedTopic) break;
    }
  }

  return { chapter: detectedChapter, topic: detectedTopic };
}

/**
 * Локально (без вызовов Gemini API) определяет темы/главы по оглавлению PDF,
 * текстовому оглавлению и заголовкам страниц, затем нарезает страницы на фрагменты
 * внутри каждой темы, сохраняя точный диапазон страниц (pageStart–pageEnd).
 */
export function buildTopicAwareChunksFromPages(
  pages: ExtractedPdfPage[],
  options: {
    outlineEntries?: PdfOutlineEntry[];
    chapterOverride?: string;
    topicOverride?: string;
    targetWords?: number;
    minWords?: number;
    maxWords?: number;
    overlapWords?: number;
    alreadyNormalized?: boolean;
  },
): ChunkDraft[] {
  if (pages.length === 0) return [];

  const manualChapter = options.chapterOverride?.trim() ?? '';
  const manualTopic = options.topicOverride?.trim() ?? '';
  const targetWords = options.targetWords ?? 420;
  const minWords = options.minWords ?? 350;
  const maxWords = options.maxWords ?? 500;
  const overlapWords = options.overlapWords ?? 50;
  const alreadyNormalized = options.alreadyNormalized ?? true;

  // Если родитель сам вручную задал тему — не перезаписываем её автоопределением
  if (manualTopic) {
    const drafts = buildTextbookChunksFromPages(pages, {
      chapter: manualChapter,
      topic: manualTopic,
      targetWords,
      minWords,
      maxWords,
      overlapWords,
      alreadyNormalized,
    });
    return attachPageEnds(drafts, pages);
  }

  // Приоритет 1: встроенное оглавление PDF (outline), если оно содержательное
  const cleanOutline = (options.outlineEntries ?? [])
    .filter((entry) => entry.pageNumber >= 1 && isPlausibleHeading(entry.title))
    .map((entry) => ({
      title: cleanHeadingTitle(entry.title),
      pageNumber: entry.pageNumber,
    }))
    .sort((a, b) => a.pageNumber - b.pageNumber);

  const tocEntries =
    cleanOutline.length >= 2 ? cleanOutline : parseTextTableOfContents(pages);

  const outlineByPage = new Map<number, { chapter?: string; topic?: string }>();
  for (const entry of tocEntries) {
    const current = outlineByPage.get(entry.pageNumber) ?? {};
    if (CHAPTER_HEADING_RE.test(entry.title)) {
      if (!current.chapter) current.chapter = entry.title.slice(0, BLUEPRINT_LIMITS.chunkChapterMax);
    } else if (!current.topic) {
      current.topic = entry.title;
    }
    outlineByPage.set(entry.pageNumber, current);
  }

  // Собираем непрерывные тематические секции по страницам
  const sections: ResolvedPageSection[] = [];
  let activeChapter = manualChapter;
  let activeTopic = '';

  for (const page of pages) {
    const hasExplicitSection =
      page.sectionChapter !== undefined || page.sectionTopic !== undefined;
    const outlineHit = hasExplicitSection ? undefined : outlineByPage.get(page.pageNumber);
    const inlineHit = hasExplicitSection
      ? {}
      : tocEntries.length >= 2 && !outlineHit
        ? {}
        : detectPageHeading(page);

    if (hasExplicitSection) {
      activeChapter = manualChapter || page.sectionChapter?.trim() || '';
      activeTopic = page.sectionTopic?.trim() || '';
    } else {
      const nextChapter = manualChapter || outlineHit?.chapter || inlineHit.chapter || '';
      const nextTopic = outlineHit?.topic || inlineHit.topic || '';

      if (nextChapter && nextChapter !== activeChapter) {
        activeChapter = nextChapter;
        // Новая глава без явной подтемы сбрасывает старую тему
        if (!nextTopic) {
          activeTopic = '';
        }
      }
      if (nextTopic) {
        activeTopic = nextTopic;
      }
    }

    const lastSection = sections[sections.length - 1];
    if (
      lastSection &&
      normalizeKey(lastSection.chapter) === normalizeKey(activeChapter) &&
      normalizeKey(lastSection.topic) === normalizeKey(activeTopic)
    ) {
      lastSection.pages.push(page);
    } else {
      sections.push({
        chapter: activeChapter,
        topic: activeTopic,
        pages: [page],
      });
    }
  }

  const allDrafts: ChunkDraft[] = [];
  let runningChunkIndex = 0;

  for (const section of sections) {
    const sectionDrafts = buildTextbookChunksFromPages(section.pages, {
      chapter: section.chapter,
      topic: section.topic,
      targetWords,
      minWords,
      maxWords,
      overlapWords,
      alreadyNormalized,
    });
    const withRanges = attachPageEnds(sectionDrafts, section.pages);
    for (const draft of withRanges) {
      allDrafts.push({
        ...draft,
        chunkIndex: runningChunkIndex,
      });
      runningChunkIndex += 1;
    }
  }

  return allDrafts;
}

function attachPageEnds(drafts: ChunkDraft[], pages: ExtractedPdfPage[]): ChunkDraft[] {
  if (drafts.length === 0) return [];
  const maxPage = pages[pages.length - 1]?.pageNumber ?? drafts[drafts.length - 1].page;
  return drafts.map((draft, idx) => {
    const next = drafts[idx + 1];
    const pageEnd = next ? Math.max(draft.page, next.page) : Math.max(draft.page, maxPage);
    return {
      ...draft,
      pageEnd,
    };
  });
}

/**
 * Считает число распознанных тем (или кластеров, если заголовки не нашлись).
 */
export function countUniqueTopicLabels(
  items: Array<{ chapter: string; topic: string; page: number; chunkIndex: number }>,
): { namedTopics: number; unnamedChunks: number } {
  const seen = new Set<string>();
  let unnamedChunks = 0;
  for (const item of items) {
    const label = item.topic.trim() || item.chapter.trim();
    if (label) {
      seen.add(normalizeKey(label));
    } else {
      unnamedChunks += 1;
    }
  }
  return { namedTopics: seen.size, unnamedChunks };
}

/**
 * Группирует сохранённые чанки учебника в понятные пользователю темы и части («Часть 1», «Часть 2»...)
 * с корректным диапазоном страниц (pageStart–pageEnd).
 * Полностью работает для старых записей без изменения схемы Firestore.
 */
export function groupChunksByTopic(
  chunks: TextbookChunkRecord[],
  uiLang: UiLanguage,
): TopicGroup[] {
  if (chunks.length === 0) return [];

  const sorted = [...chunks].sort((a, b) =>
    a.page !== b.page ? a.page - b.page : a.chunkIndex - b.chunkIndex,
  );

  // Вычисляем реальный диапазон страниц для каждого чанка
  const chunkRanges = sorted.map((chunk, idx) => {
    const next = sorted[idx + 1];
    const pageStart = Math.max(1, Math.round(chunk.page));
    // Ограничиваем оценку pageEnd, чтобы один чанк перед пропуском страниц не «растягивался» на 20 страниц
    const rawNextPage = next ? Math.max(pageStart, Math.round(next.page)) : pageStart;
    const pageEnd = rawNextPage - pageStart <= 4 ? rawNextPage : pageStart;
    return { chunk, pageStart, pageEnd };
  });

  // Группируем последовательные чанки с одной и той же темой (или по 3 чанка, если тема не распознана)
  const rawGroups: Array<{
    baseTitle: string;
    chapter: string;
    isFallbackTitle: boolean;
    entries: typeof chunkRanges;
  }> = [];

  for (const entry of chunkRanges) {
    const rawTopic = entry.chunk.topic.trim();
    const rawChapter = entry.chunk.chapter.trim();
    // Если глава задана явно (JSON / «## » Markdown / ручной конструктор: chapter === topic), сохраняем её дословно
    const isExplicitExactChapter = rawChapter.length > 0 && rawChapter === rawTopic;
    const explicitTopic = isExplicitExactChapter
      ? rawTopic
      : isPlausibleHeading(rawTopic)
        ? rawTopic
        : '';
    const explicitChapter = isExplicitExactChapter
      ? rawChapter
      : isPlausibleHeading(rawChapter)
        ? rawChapter
        : '';
    const displayLabel = explicitTopic || explicitChapter;
    const isFallbackTitle = displayLabel.length === 0;
    const last = rawGroups[rawGroups.length - 1];

    if (!isFallbackTitle) {
      if (
        last &&
        !last.isFallbackTitle &&
        normalizeKey(last.baseTitle) === normalizeKey(displayLabel)
      ) {
        last.entries.push(entry);
        if (!last.chapter && explicitChapter) last.chapter = explicitChapter;
      } else {
        rawGroups.push({
          baseTitle: displayLabel,
          chapter: explicitTopic ? explicitChapter : '',
          isFallbackTitle: false,
          entries: [entry],
        });
      }
    } else if (
      last &&
      last.isFallbackTitle &&
      last.entries.length < FALLBACK_CLUSTER_SIZE &&
      entry.pageStart - last.entries[last.entries.length - 1].pageEnd <= 3
    ) {
      last.entries.push(entry);
    } else {
      rawGroups.push({
        baseTitle: '',
        chapter: '',
        isFallbackTitle: true,
        entries: [entry],
      });
    }
  }

  const partWord = uiLang === 'ru' ? 'Часть' : 'Partea';

  return rawGroups.map((group, groupIdx) => {
    const pageStart = Math.min(...group.entries.map((e) => e.pageStart));
    const pageEnd = Math.max(...group.entries.map((e) => e.pageEnd));
    const pageRangeLabel = formatPageRange(pageStart, pageEnd, uiLang);
    const title = group.isFallbackTitle
      ? buildFallbackTopicTitle(pageStart, pageEnd, uiLang)
      : group.baseTitle;
    const partCount = group.entries.length;
    const totalWords = group.entries.reduce((sum, e) => sum + (e.chunk.wordCount || 0), 0);
    const needsReviewCount = group.entries.filter((e) => Boolean(e.chunk.needsReview)).length;

    const parts: TopicPart[] = group.entries.map((entry, idx) => {
      const partNumber = idx + 1;
      const partRangeLabel = formatPageRange(entry.pageStart, entry.pageEnd, uiLang);
      const partLabel = `${partWord} ${partNumber}`;
      const displayTitle =
        partCount > 1
          ? `${title} — ${partLabel} (${partRangeLabel})`
          : group.isFallbackTitle
            ? title
            : `${title} (${partRangeLabel})`;

      return {
        id: entry.chunk.id,
        chunk: entry.chunk,
        partNumber,
        partCount,
        partLabel,
        displayTitle,
        pageStart: entry.pageStart,
        pageEnd: entry.pageEnd,
        pageRangeLabel: partRangeLabel,
      };
    });

    const firstId = group.entries[0].chunk.id;
    return {
      key: `${group.isFallbackTitle ? 'sec' : 'top'}_${groupIdx}_${firstId}`,
      title,
      chapter: group.chapter,
      isFallbackTitle: group.isFallbackTitle,
      pageStart,
      pageEnd,
      pageRangeLabel,
      totalWords,
      needsReviewCount,
      parts,
      chunks: group.entries.map((e) => e.chunk),
    };
  });
}
