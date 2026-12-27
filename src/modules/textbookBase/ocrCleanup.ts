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

// Известные научные/технологические слова и бренды со смешанным регистром, которые нельзя «выравнивать»
const SAFE_MIXED_CASE_WORDS = new Set([
  'ph',
  'mrna',
  'trna',
  'rrna',
  'cdna',
  'kwh',
  'mah',
  'kcal',
  'iphone',
  'ipad',
  'ipod',
  'macos',
  'ios',
  'ebay',
  'ebook',
  'email',
  'youtube',
  'javascript',
  'typescript',
  'powerpoint',
  'linkedin',
  'macbook',
  'playstation',
  'photoshop',
  'biotech',
  'onedrive',
  'wikipedia',
  'github',
  'wordpress',
  'geogebra',
  'libreoffice',
  'edumentor',
  'mcdonald',
  'mcdonalds',
  'phd',
  'ghz',
  'mhz',
  'khz',
  'dbm',
]);

// Распространённые единицы измерения (RU/RO/Lat) для чистки артефактов вида «200г% – 200 г»
const UNIT_TOKENS_PATTERN =
  'ккал|кдж|ммоль|мкг|кгц|мгц|квт|мвт|мин|сек|моль|кал|дж|гц|дб|вт|кг|мг|мл|см|мм|км|мкм|нм|гр|шт|ед|г|л|ч|с|м|kcal|cal|kj|kw|mw|khz|mhz|mol|min|sec|kg|mg|ml|cm|mm|km|gr|hz|db|°c|°с';

// Единицы, перед которыми можно безопасно добавить пробел после числа даже без дубля (кроме одиночных лат. букв типа 5m)
const SPACE_SAFE_UNITS = new Set([
  'ккал',
  'кдж',
  'ммоль',
  'мкг',
  'кгц',
  'мгц',
  'квт',
  'мвт',
  'мин',
  'сек',
  'моль',
  'кал',
  'дж',
  'гц',
  'дб',
  'вт',
  'кг',
  'мг',
  'мл',
  'см',
  'мм',
  'км',
  'мкм',
  'нм',
  'гр',
  'г',
  'л',
  'ч',
  'kcal',
  'cal',
  'kj',
  'kw',
  'mw',
  'khz',
  'mhz',
  'mol',
  'min',
  'sec',
  'kg',
  'mg',
  'ml',
  'cm',
  'mm',
  'km',
  'gr',
  'hz',
  'db',
]);

// Частицы/местоимения/предлоги, после которых слитый дефис к длинной основе (достаточ-вы) — почти наверняка разрыв OCR
const BROKEN_HYPHEN_RIGHT_STANDALONE_WORDS = new Set([
  'вы',
  'мы',
  'ты',
  'он',
  'она',
  'они',
  'оно',
  'не',
  'ни',
  'на',
  'по',
  'из',
  'от',
  'до',
  'за',
  'во',
  'со',
  'об',
  'ко',
  'же',
  'ли',
  'бы',
  'но',
  'да',
  'pe',
  'de',
  'la',
  'cu',
  'în',
  'in',
  'din',
  'nu',
  'și',
  'si',
  'se',
  'ce',
  'că',
  'eu',
  'tu',
  'el',
  'ea',
  'ei',
  'vă',
  'va',
]);

// Слова слева от дефиса, которые образуют законные составные конструкции и не должны разрываться
const VALID_HYPHEN_LEFT_WORDS = new Set([
  'какой',
  'какая',
  'какое',
  'какие',
  'какого',
  'какому',
  'каком',
  'какую',
  'каких',
  'каким',
  'какими',
  'кто',
  'что',
  'кого',
  'кому',
  'чему',
  'чего',
  'где',
  'когда',
  'куда',
  'откуда',
  'как',
  'чуть',
  'едва',
  'один',
  'друг',
  'все',
  'всё',
  'таки',
  'давным',
  'крест',
  'пол',
  'полу',
  'мини',
  'макси',
  'микро',
  'макро',
  'мульти',
  'анти',
  'ультра',
  'супер',
  'мега',
  'гипер',
  'экс',
  'вице',
  'контр',
  'обер',
  'штаб',
  'веб',
  'онлайн',
  'офлайн',
  'интернет',
  'бизнес',
  'мастер',
  'экспресс',
  'пресс',
  'блок',
  'видео',
  'аудио',
  'фото',
  'авто',
  'био',
  'гео',
  'эко',
  'техно',
  'теле',
  'радио',
  'кино',
  'аэро',
  'агро',
  'истр',
  'древне',
  'старо',
  'ново',
  'двух',
  'трёх',
  'трех',
  'четырёх',
  'четырех',
  'много',
  'мало',
  'полу',
  'северо',
  'юго',
  'западно',
  'восточно',
  'într',
  'dintr',
  'printr',
  'prim',
  'după',
  'dupa',
  'floarea',
  'bună',
  'buna',
  'sud',
  'nord',
  'est',
  'vest',
  'socio',
  'psyho',
  'româno',
  'romano',
  'moldo',
  'franco',
  'anglo',
  'ruso',
]);

// Безопасные дефисные приставки/соединительные окончания (научно-, учебно-, социально-, светло-)
const VALID_HYPHEN_CONNECTOR_END_RE = /(?:о|е|ико|ово|ско|цко|ьно|шно|чно|вно|тно|дно|зно|рно|лно|мной)$/i;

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

  // 2) Склеенные дубли без пробела (напр. "фразаАфразаА", "следуетследует", "Глава1Глава1", "CapitolulCapitolul")
  const wordGluedRe = /([\p{L}\p{N}]{5,60})\1+/gu;
  text = text.replace(wordGluedRe, (fullMatch, unit: string) => {
    // Пропускаем чисто числовые повторы вроде "1919" / "2020" / "100100"
    if (/^\d+$/.test(unit)) return fullMatch;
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

function isUpperChar(ch: string): boolean {
  return /\p{Lu}/u.test(ch);
}

function isLowerChar(ch: string): boolean {
  return /\p{Ll}/u.test(ch);
}

function isCyrillicText(text: string): boolean {
  return /[а-яёА-ЯЁ]/.test(text);
}

function countCaseTransitions(str: string): number {
  let transitions = 0;
  let prev: 'u' | 'l' | null = null;
  for (const ch of str) {
    const kind = isUpperChar(ch) ? 'u' : isLowerChar(ch) ? 'l' : null;
    if (!kind) continue;
    if (prev && prev !== kind) {
      transitions += 1;
    }
    prev = kind;
  }
  return transitions;
}

function countUpperChars(str: string): number {
  let count = 0;
  for (const ch of str) {
    if (isUpperChar(ch)) count += 1;
  }
  return count;
}

function normalizeSingleWordOcrGlitch(word: string): { word: string; changed: boolean } {
  if (word.length < 4) return { word, changed: false };
  if (SAFE_MIXED_CASE_WORDS.has(word.toLowerCase())) return { word, changed: false };
  // Пропускаем чисто заглавные аббревиатуры (СССР, ДНК, РНК, ЮНЕСКО, ADN, SUA)
  if (/^[\p{Lu}]{2,}$/u.test(word)) return { word, changed: false };
  // Пропускаем чисто строчные слова
  if (/^[\p{Ll}]+$/u.test(word)) return { word, changed: false };
  // Пропускаем слова с цифрами (например, 5А, B12, CO2)
  if (/\d/.test(word)) return { word, changed: false };
  // Пропускаем нормальные слова с одной заглавной в начале (Пищевая, Ужин, România)
  if (/^\p{Lu}\p{Ll}+$/u.test(word)) return { word, changed: false };

  // 1) Прилипшая одиночная строчная буква перед словом с заглавной («пПищевая» -> «Пищевая»)
  const strayLeadMatch = word.match(/^(\p{Ll})(\p{Lu}\p{Ll}{2,})$/u);
  if (strayLeadMatch) {
    return { word: strayLeadMatch[2], changed: true };
  }

  // 2) Эхо окончания со сломанным регистром («УжинжиН» -> «Ужин», «ОбедбеД» -> «Обед»)
  for (let headLen = word.length - 2; headLen >= 3; headLen -= 1) {
    const head = word.slice(0, headLen);
    const tail = word.slice(headLen);
    if (!/^\p{Lu}?\p{Ll}{2,}$/u.test(head)) continue;
    if (tail.length < 2 || tail.length > Math.min(head.length, 6)) continue;
    if (countUpperChars(tail) === 0) continue;

    const headLower = head.toLowerCase();
    const tailLower = tail.toLowerCase();
    if (headLower.endsWith(tailLower) || (tailLower.length >= 3 && headLower.slice(1).includes(tailLower))) {
      return { word: head, changed: true };
    }
  }

  // 3) Хаотичный мусорный хвост в смешанном регистре («перекусУЕеЛШо» -> «перекус», «перекусАБВГ» -> «перекус»)
  const mixedTailMatch = word.match(/^(\p{Lu}?\p{Ll}{3,})(\p{Lu}[\p{L}]{2,})$/u);
  if (mixedTailMatch) {
    const head = mixedTailMatch[1];
    const tail = mixedTailMatch[2];
    const upperInTail = countUpperChars(tail);
    const transitionsInTail = countCaseTransitions(tail);
    const isAllUpperTail = /^[\p{Lu}]{3,}$/u.test(tail);
    const isChaoticMixedTail = upperInTail >= 2 && transitionsInTail >= 2;
    const isGluedAllCapsTail =
      isAllUpperTail && head.length >= 4 && !isUpperChar(head[0]);

    if (isChaoticMixedTail || isGluedAllCapsTail) {
      return { word: head, changed: true };
    }
  }

  // 4) Одиночная прилипшая заглавная буква в конце слова («ужинН» -> «ужин», «белокК» -> «белок», «ПищеваяА» -> «Пищевая»)
  const strayTailMatch = word.match(/^(\p{Lu}?\p{Ll}{3,})(\p{Lu})$/u);
  if (strayTailMatch) {
    const head = strayTailMatch[1];
    const tail = strayTailMatch[2];
    const lastHeadChar = head[head.length - 1];
    const sameLetterEcho = lastHeadChar.toLowerCase() === tail.toLowerCase();
    const isCyrillicPair = isCyrillicText(head) && isCyrillicText(tail);
    const isLatinVitaminLike = /^[ABCDEKPMNXYZ]$/u.test(tail) && !isCyrillicText(tail);
    if (sameLetterEcho || (head.length >= 5 && isCyrillicPair) || (head.length >= 6 && !isLatinVitaminLike)) {
      return { word: head, changed: true };
    }
  }

  // 5) Одиночная сбитая заглавная буква внутри кириллического/румынского слова («ПищЕвая» -> «Пищевая»)
  const internalCapMatch = word.match(/^(\p{Lu}?\p{Ll}{2,})(\p{Lu})(\p{Ll}{2,})$/u);
  if (internalCapMatch) {
    const [, left, mid, right] = internalCapMatch;
    if (isCyrillicText(word) || ROMANIAN_DIACRITICS_RE.test(word)) {
      return { word: `${left}${mid.toLowerCase()}${right}`, changed: true };
    }
  }

  return { word, changed: false };
}

/**
 * Правило 1: Убирает случайные одиночные «прилипшие» буквы в начале/конце слов и выравнивает регистр
 * («пПищевая» -> «Пищевая», «УжинжиН» -> «Ужин», «перекусУЕеЛШо» -> «перекус»),
 * сохраняя аббревиатуры и корректные имена собственные.
 */
export function normalizeWordGlitchesAndCase(rawLine: string): {
  text: string;
  cleanedCount: number;
} {
  if (!rawLine) return { text: rawLine, cleanedCount: 0 };

  let cleanedCount = 0;
  const text = rawLine.replace(/[\p{L}\d]+/gu, (token) => {
    const res = normalizeSingleWordOcrGlitch(token);
    if (res.changed) {
      cleanedCount += 1;
      return res.word;
    }
    return token;
  });

  return { text, cleanedCount };
}

/**
 * Правило 2: Убирает повторы слов, фраз и подписей через разделители (: – — - / ;) или скобки,
 * например:
 * - «(рис. 1.12) : рис. 1.12) :» -> «(рис. 1.12)»
 * - «Завтрак: Завтрак» -> «Завтрак»
 * - «белки (белки)» -> «белки»
 */
export function deduplicateDelimiterEchoes(rawLine: string): {
  text: string;
  removedCount: number;
} {
  if (!rawLine || rawLine.length < 6) return { text: rawLine, removedCount: 0 };

  let text = rawLine;
  let removedCount = 0;

  // 1) Повторяющиеся подписи/ссылки вида «(рис. 1.12) : рис. 1.12) :», «(fig. 2.3) – fig. 2.3)»
  const captionRe =
    /(\(\s*(?:рис|табл|схема|диагр|фото|илл|fig|tab|tabelul|schema)\.?\s*\d+(?:[.,–-]\d+)*\s*\))(?:\s*[:;–—\-/]+\s*\(?\s*(?:рис|табл|схема|диагр|фото|илл|fig|tab|tabelul|schema)\.?\s*\d+(?:[.,–-]\d+)*\s*\)?\s*[:;–—\-/]*)+/giu;

  text = text.replace(captionRe, (fullMatch, firstCap: string) => {
    const firstKey = compactCompareKey(firstCap);
    // Проверяем, что после первой подписи действительно идёт повтор той же подписи (с теми же цифрами)
    const rest = fullMatch.slice(firstCap.length);
    const digitsFirst = extractDigitSignature(firstCap);
    const digitsRest = extractDigitSignature(rest);
    if (!digitsFirst || !digitsRest.startsWith(digitsFirst)) {
      return fullMatch;
    }
    const restNormalized = compactCompareKey(rest);
    if (restNormalized.includes(firstKey)) {
      removedCount += 1;
      return firstCap;
    }
    return fullMatch;
  });

  // 2) Повторы одной и той же фразы/слова через двоеточие, тире, точку с запятой, слэш или пробельный дефис
  // Не трогаем плотные дефисы вроде «едва-едва» или «чуть-чуть», а также математические выражения
  const sepEchoRe =
    /([^\n:;–—()[\]{}]{3,60}?)\s*(?:[:;–—/]|(?:\s-\s))\s*\1(?=\s*(?:$|[,.;:!?()[\]{}–—-]))/giu;

  for (let pass = 0; pass < 2; pass += 1) {
    let changed = false;
    text = text.replace(sepEchoRe, (fullMatch, rawUnit: string) => {
      const unit = rawUnit.trim();
      if (!unit || MATH_OPERATOR_RE.test(unit)) return fullMatch;
      const letters = (unit.match(/\p{L}/gu) ?? []).length;
      if (letters < 3) return fullMatch;
      // Не схлопываем числовые диапазоны и дроби (напр. 1 : 1, 2/2)
      if (/^\d+(?:[.,]\d+)?$/.test(unit)) return fullMatch;
      changed = true;
      removedCount += 1;
      return unit;
    });
    if (!changed) break;
  }

  // 3) Дублирование слова/фразы прямо внутри скобок сразу после себя: «белки (белки)» -> «белки»
  const parenEchoRe = /([\p{L}]{4,}(?:[ \t]+[\p{L}]{2,}){0,3})\s*\(\s*\1\s*\)/giu;
  text = text.replace(parenEchoRe, (fullMatch, unit: string) => {
    if (MATH_OPERATOR_RE.test(unit)) return fullMatch;
    removedCount += 1;
    return unit;
  });

  return { text, removedCount };
}

/**
 * Правило 3: Чистит артефакты единиц измерения и битых дефисных разрывов после OCR:
 * - «200г% – 200 г» -> «200 г»
 * - «150мл%» -> «150 мл»
 * - «200г» -> «200 г»
 * - «достаточ-вы думасте» -> «достаточ… вы думасте» (без потери смысла)
 */
export function cleanUnitAndPunctuationArtifacts(raw: string): {
  text: string;
  cleanedCount: number;
} {
  if (!raw) return { text: raw, cleanedCount: 0 };

  let text = raw;
  let cleanedCount = 0;

  // 1) Битый повтор значения с единицей и артефактом вроде «200г% – 200 г», «150 мл% — 150 мл», «50кг* : 50 кг»
  const unitDupRe = new RegExp(
    `(\\d+(?:[.,]\\d+)?)\\s*(${UNIT_TOKENS_PATTERN})(?:\\s*[%°*~^|?]+)?\\s*[–—\\-:;=/]+\\s*\\1\\s*\\2(?:\\s*[%°*~^|?]+)?(?![\\p{L}\\p{N}])`,
    'giu',
  );
  text = text.replace(unitDupRe, (_fullMatch, num: string, unit: string) => {
    cleanedCount += 1;
    return `${num} ${unit}`;
  });

  // 2) Одиночная единица измерения с прилипшим мусорным «%»/«*»/«^»/«~» («200г%» -> «200 г»)
  const unitNoiseRe = new RegExp(
    `(\\d+(?:[.,]\\d+)?)\\s*(${UNIT_TOKENS_PATTERN})\\s*[%*~^|]+(?![\\p{L}\\p{N}])`,
    'giu',
  );
  text = text.replace(unitNoiseRe, (_fullMatch, num: string, unit: string) => {
    cleanedCount += 1;
    return `${num} ${unit}`;
  });

  // 3) Выравниваем слитные число+единица для безопасных единиц («200г» -> «200 г», «150мл» -> «150 мл»)
  const compactUnitRe = new RegExp(
    `(\\d+(?:[.,]\\d+)?)(${UNIT_TOKENS_PATTERN})(?![\\p{L}\\p{N}])`,
    'giu',
  );
  text = text.replace(compactUnitRe, (fullMatch, num: string, unit: string) => {
    if (!SPACE_SAFE_UNITS.has(unit.toLowerCase())) {
      return fullMatch;
    }
    cleanedCount += 1;
    return `${num} ${unit}`;
  });

  // 4) Сглаживаем разорванные дефисом слова, прилипшие к отдельному местоимению/предлогу («достаточ-вы думасте» -> «достаточ… вы думасте»)
  const brokenHyphenRe = /([\p{L}]{4,})-([\p{Ll}]{1,3})(?![\p{L}\p{N}])/gu;
  text = text.replace(brokenHyphenRe, (fullMatch, left: string, right: string) => {
    const leftLower = left.toLowerCase();
    const rightLower = right.toLowerCase();
    if (!BROKEN_HYPHEN_RIGHT_STANDALONE_WORDS.has(rightLower)) return fullMatch;
    if (VALID_HYPHEN_LEFT_WORDS.has(leftLower)) return fullMatch;
    if (VALID_HYPHEN_CONNECTOR_END_RE.test(leftLower)) return fullMatch;
    // Не трогаем румынские клитики и формы на дефисе (напр. «spune-mi», «dându-vă», «făcând-o», «ducându-se»)
    if (/^(?:se|vă|va|nu|ne|le|eu|tu|el|ea|ei|cu|la|de|pe|in|în|si|și|ce|că|din)$/i.test(rightLower) && !isCyrillicText(left)) {
      return fullMatch;
    }
    cleanedCount += 1;
    return `${left}… ${right}`;
  });

  return { text, cleanedCount };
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
    // Схлопываем случайные двойные знаки препинания после чистки дублей (": :", ", .", "; .")
    .replace(/([:;])\s*\1+/g, '$1')
    .replace(/[,;:]\s*([.!?])/g, '$1')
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

// Начало подписи к схеме/рисунку/таблице (RU/RO)
const CAPTION_START_RE =
  /^(?:схема|рис\.?|рисунок|табл\.?|таблица|диагр\.?|диаграмма|фото|илл\.?|fig\.?|figura|tabelul|tab\.?|schema|diagrama)\s*(?:№\s*)?\d+/i;

// Начало тематической вставки / учебного блока (RU/RO)
const THEMATIC_CALLOUT_START_RE =
  /^(?:важно|запомните|обратите\s+внимание|знаете\s+ли\s+вы|интересный\s+факт|совет|правило|определение|пример|вывод(?:ы)?|словарь|вопросы(?:\s+и\s+задания)?|задания|упражнения|подумайте|проверь\s+себя|домашнее\s+задание|источник|reține|dicționar|vocabular|observă|analizează|răspunde|descoperă|aplicații|exerciții|studiu\s+de\s+caz|știai\s+că|exemplu|definiție|important|atenție|evaluare|sursa)(?:$|[:!.,\s–—-])/i;

// Внутристрочный разрыв перед «Схема 1.2», «Рис. 3», «Табл. 1», «Fig. 2» и т.д. (после конца предложения/фразы или «; »)
const INLINE_CAPTION_SPLIT_RE =
  /([.!?;…:])[ \t]+((?:Схема|Рис\.?|Рисунок|Табл\.?|Таблица|Диагр\.?|Диаграмма|Фото|Илл\.?|Fig\.?|Figura|Tabelul|Schema|Diagrama)\s*(?:№\s*)?\d+(?:[.,–-]\d+)*(?=$|[\s.,;:!?()–—-]))/gu;

// Внутристрочный разрыв через точку с запятой перед новым тематическим блоком с заглавной буквы
const INLINE_SEMICOLON_BLOCK_SPLIT_RE =
  /;[ \t]+((?:Важно|Запомните|Обратите\s+внимание|Знаете\s+ли\s+вы|Интересный\s+факт|Совет|Правило|Определение|Пример|Вывод(?:ы)?|Словарь|Вопросы|Задания|Упражнения|Подумайте|Проверь\s+себя|Домашнее\s+задание|Reține|Dicționar|Vocabular|Observă|Analizează|Răspunde|Descoperă|Aplicații|Exerciții|Studiu\s+de\s+caz|Știai\s+că|Exemplu|Definiție|Important|Atenție|Evaluare)(?=$|[:!.,\s–—-]))/gu;

// Предлоги/ссылки перед «рис.»/«схема», при которых нельзя разрывать строку (напр. «см. рис. 1.2», «на рис. 1.2»)
const INLINE_REF_PREFIX_RE =
  /(?:^|[\s(])(?:см|ср|на|в|к|по|из|с|vezi|în|la|din|cu)\.?$/i;

function isStandaloneBlockLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return CAPTION_START_RE.test(trimmed) || THEMATIC_CALLOUT_START_RE.test(trimmed);
}

/**
 * Разделяет склеенные смысловые блоки, подписи к схемам/рисункам и тематические вставки:
 * - не склеивает через «;» подписи/схемы и новые блоки;
 * - принудительно выносит «Схема ...», «Рис. ...», «Табл. ...» и учебные вставки на отдельную строку с пустым отступом.
 */
export function separateBlocksAndCaptions(raw: string): string {
  if (!raw) return raw;

  let text = raw
    // Выносим внутристрочные «. Схема 1.2», «; Рис. 3» на отдельный абзац (не ломая «см. рис. 1.2» или «(рис. 1.2)»)
    .replace(INLINE_CAPTION_SPLIT_RE, (fullMatch, punct: string, caption: string, offset: number, source: string) => {
      const before = source.slice(Math.max(0, offset - 12), offset);
      if (punct === '.' && INLINE_REF_PREFIX_RE.test(before)) {
        return fullMatch;
      }
      if (punct === ';' || punct === ':') {
        return `\n\n${caption}`;
      }
      return `${punct}\n\n${caption}`;
    })
    // Выносим тематические вставки, приклеенные через «; »
    .replace(INLINE_SEMICOLON_BLOCK_SPLIT_RE, '\n\n$1');

  const lines = text.split('\n');
  const out: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      // Сохраняем не более одной пустой строки подряд
      if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
      continue;
    }

    const isBlock = isStandaloneBlockLine(trimmed);
    const prevNonEmpty =
      out.length > 0 && out[out.length - 1] === '' ? out[out.length - 2] : out[out.length - 1];
    const prevWasCaption =
      typeof prevNonEmpty === 'string' && CAPTION_START_RE.test(prevNonEmpty);

    // Перед «Схема ...», «Рис. ...» и новыми тематическими вставками всегда оставляем пустую строку
    if (isBlock && out.length > 0 && out[out.length - 1] !== '') {
      out.push('');
    } else if (
      prevWasCaption &&
      !isBlock &&
      out.length > 0 &&
      out[out.length - 1] !== '' &&
      trimmed.length > 50
    ) {
      // После подписи к схеме/рисунку отделяем следующий абзац основного текста пустой строкой
      out.push('');
    }

    out.push(trimmed);
  }

  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface NormalizedChapterSaveResult {
  text: string;
  removedDuplicateParagraphs: number;
}

/**
 * Жёсткая нормализация текста главы перед записью в localStorage/Firestore:
 * - нормализует переносы строк (\r\n/\r -> \n) и убирает невидимые символы/BOM;
 * - удаляет точные дубли абзацев, сохраняя первое вхождение и порядок;
 * - НЕ переписывает слова и НЕ трогает заголовки глав, заданные пользователем/JSON.
 */
export function normalizeChapterTextForSave(raw: string): NormalizedChapterSaveResult {
  if (!raw) {
    return { text: '', removedDuplicateParagraphs: 0 };
  }

  const normalizedLines = raw
    .replace(/^\uFEFF/, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\u2028|\u2029/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim());

  const collapsed = normalizedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!collapsed) {
    return { text: '', removedDuplicateParagraphs: 0 };
  }

  const paragraphs = collapsed.split(/\n{2,}/);
  const seenParagraphs = new Set<string>();
  const keptParagraphs: string[] = [];
  let removedDuplicateParagraphs = 0;

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    // Для сравнения точного дубля абзаца убираем только лишние пробелы/переносы внутри него
    const exactKey = trimmed.replace(/\s+/g, ' ');
    if (seenParagraphs.has(exactKey)) {
      removedDuplicateParagraphs += 1;
      continue;
    }
    seenParagraphs.add(exactKey);
    keptParagraphs.push(trimmed);
  }

  return {
    text: keptParagraphs.join('\n\n'),
    removedDuplicateParagraphs,
  };
}

/**
 * Разбирает строку страниц вроде «12–15», «12-15», «стр. 12–15» или число 12 в { pageStart, pageEnd }.
 */
export function parsePageRangeString(
  raw: string | number | undefined | null,
  fallbackPage = 1,
): { pageStart: number; pageEnd: number } {
  const safeFallback = Math.max(1, Math.round(fallbackPage));
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    const p = Math.round(raw);
    return { pageStart: p, pageEnd: p };
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    return { pageStart: safeFallback, pageEnd: safeFallback };
  }
  const nums = raw.match(/\d+/g)?.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1) ?? [];
  if (nums.length === 0) {
    return { pageStart: safeFallback, pageEnd: safeFallback };
  }
  const start = Math.round(nums[0]);
  const end = nums.length >= 2 ? Math.max(start, Math.round(nums[1])) : start;
  return { pageStart: start, pageEnd: end };
}
