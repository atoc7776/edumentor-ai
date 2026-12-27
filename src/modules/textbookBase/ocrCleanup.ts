export interface OcrCleanupStats {
  removedDuplicateLines: number;
  removedDuplicatePhrases: number;
  cleanedOcrArtifacts: number;
  maskedOcrArtifacts: number;
}

export function createEmptyOcrCleanupStats(): OcrCleanupStats {
  return {
    removedDuplicateLines: 0,
    removedDuplicatePhrases: 0,
    cleanedOcrArtifacts: 0,
    maskedOcrArtifacts: 0,
  };
}

export function mergeOcrCleanupStats(
  target: OcrCleanupStats,
  delta: Partial<OcrCleanupStats>,
): OcrCleanupStats {
  target.removedDuplicateLines += delta.removedDuplicateLines ?? 0;
  target.removedDuplicatePhrases += delta.removedDuplicatePhrases ?? 0;
  target.cleanedOcrArtifacts += delta.cleanedOcrArtifacts ?? 0;
  target.maskedOcrArtifacts += delta.maskedOcrArtifacts ?? 0;
  return target;
}

export const OCR_MASK_TOKEN = '[…]';

// Символы замены, блочные/графические глифы, PUA (кроме уже переведённых буллитов) и редкие мусорные знаки OCR
const INLINE_BROKEN_GLYPH_RE =
  /[\uFFFD\u2580-\u259F\u25A2-\u25FF\uE000-\uF8FF\u00A4\u00A6\u00A8\u00AF\u00B8\u00BF\u00A1]/g;

// Типичные обрывки mojibake (UTF-8, прочитанный как Win-1252/Latin-1)
const MOJIBAKE_TOKEN_RE =
  /^(?:ï»¿|Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]|â€[\u0080-\u2122]|Ð[\u0080-\u00BF]|Ñ[\u0080-\u00BF]){1,}$/;

// Одиночные «мусорные» вставки из спецсимволов без букв и цифр (не трогаем стандартные математические знаки и пунктуацию)
const PURE_SYMBOL_JUNK_RE =
  /^(?:[|~^`\\@#$&_]{1,}|[|¦¤•·~^`\\]{2,}|\?(?:\s*\?){1,}|={4,}|-{4,}|\*{3,}|#{2,}|\/{3,}|_{2,})$/;

// Математические операторы — при их наличии не схлопываем повторы (например, 2 + 2 или x + x)
const MATH_OPERATOR_RE = /[=+×÷≤≥≠≈√^<>*/]/;

const MATH_FUNCTION_NAMES = new Set([
  'sin',
  'cos',
  'tan',
  'ctg',
  'cot',
  'sec',
  'csc',
  'log',
  'exp',
  'lim',
  'mod',
  'max',
  'min',
  'abs',
  'sgn',
  'sqr',
  'sqrt',
  'arcsin',
  'arccos',
  'arctan',
  'arcctg',
  'sinh',
  'cosh',
  'tanh',
]);

// Выделение маркера списка в начале строки (чтобы не считать "1. ..." и "2. ..." дублями)
const LIST_MARKER_RE = /^\s*(?:(\d{1,3})[.)]|([a-zа-яёăâîșț])[.)])\s+/i;

const ROMANIAN_DIACRITICS_RE = /[ăâîșțĂÂÎȘȚ]/g;

const NON_WORD_CHAR_RE = /[^\p{L}\p{N}]+/gu;

const ABBREVIATIONS_WITH_DOT_RE =
  /(?:^|[\s(])(?:т\.д|т\.п|и\s+т\.д|и\s+т\.п|др|пр|гг|вв|стр|рис|табл|см|ср|см\.рис|d\.Hr|î\.Hr|etc|pag|fig|nr|vol|ex|sec|cap|art|prof|acad|a\.a|î\.a|л\.с)\.$/i;

function normalizeCompareKey(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(NON_WORD_CHAR_RE, ' ')
    .trim();
}

function compactCompareKey(text: string): string {
  return normalizeCompareKey(text).replace(/\s+/g, '');
}

function extractDigitSignature(text: string): string {
  return (text.match(/\d+/g) ?? []).join('|');
}

function extractListMarker(text: string): string | null {
  const m = text.match(LIST_MARKER_RE);
  if (!m) return null;
  return (m[1] ?? m[2] ?? '').toLowerCase();
}

function countCharsMatching(text: string, re: RegExp): number {
  const matches = text.match(re);
  return matches ? matches.length : 0;
}

function countMeaningfulChars(text: string): number {
  return text.replace(OCR_MASK_TOKEN, '').replace(NON_WORD_CHAR_RE, '').length;
}

function chooseCleanerText(a: string, b: string): 'a' | 'b' {
  const aMasks = countCharsMatching(a, /\[\u2026\]/g);
  const bMasks = countCharsMatching(b, /\[\u2026\]/g);
  if (aMasks !== bMasks) return aMasks < bMasks ? 'a' : 'b';

  const aBroken = countCharsMatching(a, INLINE_BROKEN_GLYPH_RE);
  const bBroken = countCharsMatching(b, INLINE_BROKEN_GLYPH_RE);
  if (aBroken !== bBroken) return aBroken < bBroken ? 'a' : 'b';

  const aDia = countCharsMatching(a, ROMANIAN_DIACRITICS_RE);
  const bDia = countCharsMatching(b, ROMANIAN_DIACRITICS_RE);
  if (aDia !== bDia) return aDia > bDia ? 'a' : 'b';

  const aLen = countMeaningfulChars(a);
  const bLen = countMeaningfulChars(b);
  if (aLen !== bLen) return aLen > bLen ? 'a' : 'b';

  return 'a';
}

function bigramDice(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;

  const counts = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }

  let overlap = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const c = counts.get(bg) ?? 0;
    if (c > 0) {
      overlap += 1;
      counts.set(bg, c - 1);
    }
  }

  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

function wordOverlapRatio(aWords: string[], bWords: string[]): number {
  if (aWords.length === 0 || bWords.length === 0) return 0;
  const setA = new Set(aWords);
  const setB = new Set(bWords);
  let shared = 0;
  for (const w of setA) {
    if (setB.has(w)) shared += 1;
  }
  const union = setA.size + setB.size - shared;
  return union === 0 ? 0 : shared / union;
}

/**
 * Проверяет, повторяют ли две строки или предложения друг друга (точное совпадение,
 * близкий дубль после OCR с учётом диакритики или обрезанное «эхо»).
 */
export function areTextsEchoes(
  a: string,
  b: string,
): { isEcho: boolean; prefer: 'a' | 'b' } {
  const trimmedA = a.trim();
  const trimmedB = b.trim();
  if (!trimmedA || !trimmedB) return { isEcho: false, prefer: 'a' };

  const keyA = normalizeCompareKey(trimmedA);
  const keyB = normalizeCompareKey(trimmedB);
  if (!keyA || !keyB) return { isEcho: false, prefer: 'a' };

  // Разные маркеры пунктов списка ("1." vs "2.", "a)" vs "b)") — не дубли
  const markerA = extractListMarker(trimmedA);
  const markerB = extractListMarker(trimmedB);
  if (markerA && markerB && markerA !== markerB) {
    return { isEcho: false, prefer: 'a' };
  }

  // Точное совпадение (с учётом регистр/пунктуация/диакритики)
  if (keyA === keyB) {
    return { isEcho: true, prefer: chooseCleanerText(trimmedA, trimmedB) };
  }

  const compactA = keyA.replace(/\s+/g, '');
  const compactB = keyB.replace(/\s+/g, '');
  if (compactA === compactB && compactA.length >= 2) {
    return { isEcho: true, prefer: chooseCleanerText(trimmedA, trimmedB) };
  }

  // Короткие строки/выражения не сравниваем нечётко
  const minCompact = Math.min(compactA.length, compactB.length);
  const maxCompact = Math.max(compactA.length, compactB.length);
  if (minCompact < 10) {
    return { isEcho: false, prefer: 'a' };
  }

  // Защита дат и формул: разные числа в строках (1918 vs 1919, x = 2 vs x = 3)
  const digitsA = extractDigitSignature(trimmedA);
  const digitsB = extractDigitSignature(trimmedB);
  if (digitsA !== digitsB && (minCompact < 55 || digitsA.length + digitsB.length > 0)) {
    return { isEcho: false, prefer: 'a' };
  }

  const lengthRatio = minCompact / maxCompact;

  // Обрезанное «эхо» одной строки внутри другой
  if (minCompact >= 14 && lengthRatio >= 0.62) {
    if (compactA.includes(compactB)) {
      return { isEcho: true, prefer: chooseCleanerText(trimmedA, trimmedB) === 'b' && compactB.length === compactA.length ? 'b' : 'a' };
    }
    if (compactB.includes(compactA)) {
      return { isEcho: true, prefer: chooseCleanerText(trimmedA, trimmedB) === 'a' && compactA.length === compactB.length ? 'a' : 'b' };
    }
  }

  if (lengthRatio < 0.72) {
    return { isEcho: false, prefer: 'a' };
  }

  const wordsA = keyA.split(/\s+/).filter(Boolean);
  const wordsB = keyB.split(/\s+/).filter(Boolean);
  const jaccard =
    wordsA.length >= 2 && wordsB.length >= 2 ? wordOverlapRatio(wordsA, wordsB) : 0;

  const dice = bigramDice(compactA, compactB);
  if (dice >= 0.92) {
    return { isEcho: true, prefer: chooseCleanerText(trimmedA, trimmedB) };
  }
  if (dice >= 0.85 && jaccard >= 0.75) {
    return { isEcho: true, prefer: chooseCleanerText(trimmedA, trimmedB) };
  }

  if (wordsA.length >= 3 && wordsB.length >= 3 && lengthRatio >= 0.8 && jaccard >= 0.85) {
    return { isEcho: true, prefer: chooseCleanerText(trimmedA, trimmedB) };
  }

  return { isEcho: false, prefer: 'a' };
}

/**
 * Убирает дублирующиеся спаны, лежащие почти в одной и той же точке PDF (характерно для двойного OCR-слоя и faux-bold).
 */
export function deduplicateDuplicateSpans<
  T extends { str: string; x: number; endX: number; y: number; fontSize: number },
>(spans: T[]): { spans: T[]; removedCount: number } {
  if (spans.length <= 1) return { spans, removedCount: 0 };

  const kept: T[] = [];
  let removedCount = 0;

  for (const span of spans) {
    const spanText = span.str.trim();
    if (!spanText) {
      kept.push(span);
      continue;
    }
    const spanKey = compactCompareKey(spanText);

    const isStackedDuplicate = kept.some((prev) => {
      const prevText = prev.str.trim();
      if (!prevText) return false;
      const yTol = Math.max(prev.fontSize, span.fontSize) * 0.45;
      const xTol = Math.max(3, Math.max(prev.fontSize, span.fontSize) * 0.6);
      if (Math.abs(prev.y - span.y) > yTol) return false;
      if (Math.abs(prev.x - span.x) > xTol) return false;
      if (prevText === spanText) return true;
      if (spanKey.length >= 3 && spanKey === compactCompareKey(prevText)) return true;
      return false;
    });

    if (isStackedDuplicate) {
      removedCount += 1;
    } else {
      kept.push(span);
    }
  }

  return { spans: kept, removedCount };
}

/**
 * Чистит одиночные «мусорные» OCR-вставки внутри абзаца, не удаляя весь абзац/раздел целиком:
 * - полностью нечитаемые символьные вставки (|||, ~~~, ???, ) аккуратно удаляются;
 * - слова с преобладающим количеством нечитаемых глифов заменяются на компактный маркер […].
 */
export function cleanInlineOcrArtifactsInText(text: string): {
  text: string;
  cleanedCount: number;
  maskedCount: number;
} {
  if (!text) return { text: '', cleanedCount: 0, maskedCount: 0 };

  let cleanedCount = 0;
  let maskedCount = 0;

  const lines = text.split('\n').map((rawLine) => {
    if (!rawLine.trim()) return '';
    // Быстрый путь: если в строке нет явных подозрительных символов, возвращаем как есть
    const hasCandidate =
      /[\uFFFD\u2580-\u259F\u25A2-\u25FF\uE000-\uF8FF\u00A4\u00A6\u00A8\u00AF\u00B8\u00BF\u00A1|~^`\\@#$&_?=/]/.test(
        rawLine,
      ) || /(?:ï»¿|Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]|â€|Ð[\u0080-\u00BF]|Ñ[\u0080-\u00BF])/.test(rawLine);
    if (!hasCandidate) return rawLine;

    const tokens = rawLine.split(/[ \t]+/);
    const out: string[] = [];

    for (const token of tokens) {
      if (!token) continue;

      // Уже поставленный маркер не трогаем и не дублируем подряд
      if (token === OCR_MASK_TOKEN) {
        if (out[out.length - 1] !== OCR_MASK_TOKEN) {
          out.push(OCR_MASK_TOKEN);
        }
        continue;
      }

      // Чисто символьный OCR-мусор (|||, ~~~, ???, одиночный |, ### и т.п.)
      if (PURE_SYMBOL_JUNK_RE.test(token)) {
        // Если внутри были символы подмены или несколько «?», проверяем, не потеряно ли слово
        if (token.length >= 2 && out.length > 0 && /\?/.test(token)) {
          cleanedCount += 1;
        } else {
          cleanedCount += 1;
        }
        continue;
      }

      // Одиночный mojibake-токен
      if (MOJIBAKE_TOKEN_RE.test(token)) {
        if (out[out.length - 1] !== OCR_MASK_TOKEN) {
          out.push(OCR_MASK_TOKEN);
        }
        maskedCount += 1;
        continue;
      }

      const brokenMatches = token.match(INLINE_BROKEN_GLYPH_RE);
      if (brokenMatches && brokenMatches.length > 0) {
        const brokenCount = brokenMatches.length;
        const stripped = token.replace(INLINE_BROKEN_GLYPH_RE, '');
        const lettersRemaining = (stripped.match(/\p{L}/gu) ?? []).length;
        const alnumRemaining = (stripped.match(/[\p{L}\p{N}]/gu) ?? []).length;
        const totalRelevant = alnumRemaining + brokenCount;

        if (alnumRemaining === 0) {
          // Полностью битый глифовый мусор внутри строки
          cleanedCount += 1;
          continue;
        }

        if (lettersRemaining >= 2 && brokenCount / Math.max(1, totalRelevant) < 0.5) {
          // Внутри обычного слова застрял 1 битый глиф — убираем его без потери слова
          out.push(stripped);
          cleanedCount += 1;
          continue;
        }

        // Сильно повреждённая вставка — помечаем компактно […], сохраняя весь абзац
        const trailingPunct = stripped.match(/[.,;:!?)]+$/)?.[0] ?? '';
        const leadingPunct = stripped.match(/^[("]+/)?.[0] ?? '';
        if (out[out.length - 1] !== OCR_MASK_TOKEN) {
          out.push(`${leadingPunct}${OCR_MASK_TOKEN}${trailingPunct}`);
        } else if (trailingPunct) {
          out[out.length - 1] = `${out[out.length - 1]}${trailingPunct}`;
        }
        maskedCount += 1;
        continue;
      }

      // Внутренние кластеры из 3+ знаков вопроса внутри смешанного токена (например, "сло???во")
      if (/\?{3,}/.test(token)) {
        const lettersOnly = (token.match(/\p{L}/gu) ?? []).length;
        if (lettersOnly === 0) {
          cleanedCount += 1;
          continue;
        }
        const replaced = token.replace(/\?{2,}/g, OCR_MASK_TOKEN);
        out.push(replaced);
        maskedCount += 1;
        continue;
      }

      // Случайный одиночный символ `|`/`~`/`^`/`\` в конце/начале нормального слова (артефакт рамки/скана)
      const trimmedEdgeJunk = token.replace(/^[|~^\\]+(?=\p{L})/u, '').replace(/(?<=[.,;:!?\p{L}\p{N}])[|~^\\]+$/u, '');
      if (trimmedEdgeJunk !== token && trimmedEdgeJunk.length > 0) {
        out.push(trimmedEdgeJunk);
        cleanedCount += 1;
        continue;
      }

      out.push(token);
    }

    return out.join(' ');
  });

  return {
    text: lines.join('\n'),
    cleanedCount,
    maskedCount,
  };
}

/**
 * Убирает склеенные повторы внутри одной строки:
 * - «фразаАфразаА» -> «фразаА»
 * - «Рим и варварыРим и варвары» -> «Рим и варвары»
 * - «А Б А Б» -> «А Б»
 * - «в Древнем Риме в Древнем Риме» -> «в Древнем Риме»
 */
export function collapseGluedAndPhraseEchoes(rawLine: string): {
  text: string;
  removedCount: number;
} {
  if (!rawLine || rawLine.length < 4) return { text: rawLine, removedCount: 0 };

  let text = rawLine;
  let removedCount = 0;

  // 1) Склеенные дубли с пробелами внутри повторяющегося блока (напр. "Рим и варварыРим и варвары")
  const spacedGluedRe = /([^\n]{6,120}?)\1+/gu;
  for (let pass = 0; pass < 2; pass += 1) {
    let changed = false;
    text = text.replace(spacedGluedRe, (fullMatch, unit: string) => {
      if (!/\s/.test(unit)) return fullMatch;
      if (MATH_OPERATOR_RE.test(unit)) return fullMatch;
      const letters = (unit.match(/\p{L}/gu) ?? []).length;
      if (letters < 4) return fullMatch;
      changed = true;
      removedCount += 1;
      return unit;
    });
    if (!changed) break;
  }

  // 2) Склеенные дубли без пробела (напр. "фразаАфразаА", "Глава1Глава1", "CapitolulCapitolul")
  const wordGluedRe = /([\p{L}\p{N}]{5,60})\1+/gu;
  text = text.replace(wordGluedRe, (fullMatch, unit: string) => {
    // Пропускаем чисто числовые повторы вроде "1919" / "2020" / "100100"
    if (/^\d+$/.test(unit)) return fullMatch;
    // Для коротких однословных повторов требуем явный шов (смена регистра или цифра внутри),
    // чтобы не затронуть нормальные слова вроде "баба", "мама", "хаха"
    const hasInternalSeam =
      /\p{Ll}\p{Lu}/u.test(unit) || /\p{Lu}\p{Ll}/u.test(unit.slice(1)) || /\d/.test(unit);
    if (!hasInternalSeam && unit.length < 8) return fullMatch;
    // Защита от искусственных повторов одной-двух букв ("ахахах")
    const uniqueChars = new Set(unit.toLowerCase()).size;
    if (uniqueChars < 3) return fullMatch;

    removedCount += 1;
    return unit;
  });

  // 3) Точные повторы соседних групп слов ("А Б А Б", "A B C A B C", "история история")
  for (let pass = 0; pass < 2; pass += 1) {
    const words = text.split(/[ \t]+/).filter(Boolean);
    if (words.length < 2) break;

    const maxK = Math.min(18, Math.floor(words.length / 2));
    const result: string[] = [];
    let i = 0;
    let passChanged = false;

    while (i < words.length) {
      let matchedK = 0;

      for (let k = Math.min(maxK, Math.floor((words.length - i) / 2)); k >= 2; k -= 1) {
        let same = true;
        let hasMath = false;
        let letterTotal = 0;
        let boundaryPunct = false;

        for (let j = 0; j < k; j += 1) {
          const w1 = words[i + j];
          const w2 = words[i + k + j];
          if (MATH_OPERATOR_RE.test(w1) || MATH_OPERATOR_RE.test(w2)) {
            hasMath = true;
            break;
          }
          // Не склеиваем перечисления через запятую/точку с запятой
          if (j === k - 1 && /[,;:]$/.test(w1)) {
            boundaryPunct = true;
            break;
          }
          const key1 = compactCompareKey(w1);
          const key2 = compactCompareKey(w2);
          if (!key1 || key1 !== key2) {
            same = false;
            break;
          }
          letterTotal += (w1.match(/\p{L}/gu) ?? []).length;
        }

        if (same && !hasMath && !boundaryPunct && letterTotal >= 2) {
          matchedK = k;
          break;
        }
      }

      if (matchedK > 0) {
        const firstSlice = words.slice(i, i + matchedK);
        const secondSlice = words.slice(i + matchedK, i + matchedK * 2);
        const keepSecond = chooseCleanerText(firstSlice.join(' '), secondSlice.join(' ')) === 'b';
        result.push(...(keepSecond ? secondSlice : firstSlice));
        i += matchedK * 2;
        removedCount += 1;
        passChanged = true;
        continue;
      }

      // Одиночное подряд продублированное слово без пунктуации (напр. "учебник учебник")
      if (i + 1 < words.length) {
        const w1 = words[i];
        const w2 = words[i + 1];
        const isPureWord1 = /^[\p{L}]{4,}$/u.test(w1);
        const isPureWord2 = /^[\p{L}]{4,}$/u.test(w2);
        if (isPureWord1 && isPureWord2 && compactCompareKey(w1) === compactCompareKey(w2)) {
          const keepSecond = chooseCleanerText(w1, w2) === 'b';
          result.push(keepSecond ? w2 : w1);
          i += 2;
          removedCount += 1;
          passChanged = true;
          continue;
        }
      }

      result.push(words[i]);
      i += 1;
    }

    text = result.join(' ');
    if (!passChanged) break;
  }

  return { text, removedCount };
}

/**
 * Убирает повторяющиеся или почти идентичные соседние предложения внутри одной строки/абзаца.
 */
export function deduplicateAdjacentSentences(line: string): {
  text: string;
  removedCount: number;
} {
  if (!line || line.length < 24) return { text: line, removedCount: 0 };

  // Разделяем на предложения, сохраняя завершающий знак препинания
  const parts = line.match(/[^.!?…]+(?:[.!?…]+|$)/g);
  if (!parts || parts.length <= 1) return { text: line, removedCount: 0 };

  const kept: string[] = [];
  let removedCount = 0;

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (kept.length === 0) {
      kept.push(part);
      continue;
    }

    const prev = kept[kept.length - 1];
    // Не трогаем сокращения вроде "т. д." или "d. Hr."
    if (prev.length < 10 || ABBREVIATIONS_WITH_DOT_RE.test(prev)) {
      kept.push(part);
      continue;
    }

    const check = areTextsEchoes(prev, part);
    if (check.isEcho) {
      if (check.prefer === 'b') {
        kept[kept.length - 1] = part;
      }
      removedCount += 1;
    } else {
      kept.push(part);
    }
  }

  if (removedCount === 0) return { text: line, removedCount: 0 };
  return { text: kept.join(' '), removedCount };
}

/**
 * Отбрасывает строки, которые полностью или почти полностью повторяют предыдущую строку
 * (а также 2-строчное «эхо» вида A, B, A, B при двойном проходе OCR).
 */
export function deduplicateAdjacentLines(lines: string[]): {
  lines: string[];
  removedCount: number;
} {
  if (lines.length <= 1) return { lines, removedCount: 0 };

  const kept: string[] = [];
  let removedCount = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (kept.length === 0) {
      kept.push(line);
      continue;
    }

    const prev1 = kept[kept.length - 1];
    const check1 = areTextsEchoes(prev1, line);
    if (check1.isEcho) {
      if (check1.prefer === 'b') {
        kept[kept.length - 1] = line;
      }
      removedCount += 1;
      continue;
    }

    // Проверка «эха через одну строку» (A, B, A, B) только для достаточно длинных строк
    if (kept.length >= 2 && compactCompareKey(line).length >= 18) {
      const prev2 = kept[kept.length - 2];
      const check2 = areTextsEchoes(prev2, line);
      if (check2.isEcho) {
        if (check2.prefer === 'b') {
          kept[kept.length - 2] = line;
        }
        removedCount += 1;
        continue;
      }
    }

    kept.push(line);
  }

  return { lines: kept, removedCount };
}

/**
 * Убирает повторяющиеся строки на стыке соседних страниц (например, эхо последней строки стр. N в начале стр. N+1).
 */
export function deduplicateOverlappingLinesBetweenPages(
  prevPageText: string,
  nextPageText: string,
): { text: string; removedCount: number } {
  const prevLines = prevPageText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const nextLines = nextPageText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (prevLines.length === 0 || nextLines.length === 0) {
    return { text: nextPageText, removedCount: 0 };
  }

  const tailWindow = prevLines.slice(-2);
  let startIdx = 0;
  let removedCount = 0;

  // Проверяем только первые 1–2 строки следующей страницы
  while (startIdx < Math.min(2, nextLines.length)) {
    const candidate = nextLines[startIdx];
    const isEcho = tailWindow.some((tail) => areTextsEchoes(tail, candidate).isEcho);
    if (isEcho) {
      startIdx += 1;
      removedCount += 1;
    } else {
      break;
    }
  }

  if (removedCount === 0) return { text: nextPageText, removedCount: 0 };
  return { text: nextLines.slice(startIdx).join('\n'), removedCount };
}

/**
 * Нормализует пробелы вокруг знаков препинания и скобок, не ломая дроби, время, формулы и сокращения.
 */
export function normalizePunctuationAndBrackets(raw: string): string {
  let text = raw
    // Убираем пробелы перед закрывающими знаками препинания и скобками
    .replace(/[ \t]+([.,;:!?…)\]\}])/g, '$1')
    // Убираем пробелы сразу после открывающих скобок
    .replace(/([(\[{])[ \t]+/g, '$1')
    // Ставим пробел перед "(", если перед ним обычное слово >= 3 букв или знак препинания (сохраняем f(x), sin(x), P(A))
    .replace(/([\p{L}]{3,})\(/gu, (fullMatch, word: string) => {
      if (MATH_FUNCTION_NAMES.has(word.toLowerCase())) {
        return fullMatch;
      }
      return `${word} (`;
    })
    .replace(/([,;:!?])\(/g, '$1 (')
    // Ставим пробел после ")", если сразу идёт буква (но не знак препинания или степень/оператор)
    .replace(/\)([\p{L}])/gu, ') $1')
    // Ставим пробел после [,;:!?] перед буквой (сохраняем 1,5 и 12:30)
    .replace(/([,;:!?])([\p{L}])/gu, '$1 $2')
    // Ставим пробел после точки, когда за ней сразу идёт новое предложение (не трогаем 3.14, т.д., А.С., d.Hr.)
    .replace(/([\p{L}]{3,})\.([\p{Lu}])/gu, (fullMatch, left: string, right: string) => {
      if (ABBREVIATIONS_WITH_DOT_RE.test(`${left}.`)) {
        return fullMatch;
      }
      return `${left}. ${right}`;
    })
    // Выравниваем пробелы вокруг длинного тире "–" в тексте (числовые диапазоны 12–14 не трогаем)
    .replace(/([\p{L}])–[ \t]+/gu, '$1 – ')
    .replace(/([\p{L}])[ \t]+–([\p{L}])/gu, '$1 – $2')
    // Схлопываем двойные и более пробелы/табы
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n');

  return text;
}
