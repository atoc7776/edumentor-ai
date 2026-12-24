import type { ChunkSearchHit, TextbookChunkRecord } from './types';

export function normalizeForSearch(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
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

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 't',
  ч: 'c',
  ш: 's',
  щ: 's',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'iu',
  я: 'ia',
};

function hasCyrillic(value: string): boolean {
  return /[а-яё]/i.test(value);
}

function transliterateRuToLatin(word: string): string {
  let out = '';
  for (const ch of word.toLowerCase()) {
    out += CYRILLIC_TO_LATIN[ch] ?? ch;
  }
  return out.replace(/c([ei])/g, 'c$1').replace(/k([ei])/g, 'c$1');
}

// Двуязычные смысловые группы корней RU <-> RO для школьных предметов.
const BILINGUAL_ROOT_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ['гуман', 'umanism', 'umanist'],
  ['возрожд', 'renaster', 'renast'],
  ['ренессан', 'renaster', 'renast'],
  ['географ', 'geograf'],
  ['открыт', 'descoperir', 'descoperit'],
  ['войн', 'разбой', 'razboi'],
  ['мир', 'pace', 'pacii'],
  ['революц', 'revolut'],
  ['импер', 'imperi'],
  ['княз', 'правител', 'господар', 'domnitor', 'voievod'],
  ['корол', 'цар', 'rege', 'regel'],
  ['народ', 'popor', 'natiun'],
  ['государств', 'stat', 'tara', 'taril'],
  ['культур', 'cultur'],
  ['искусств', 'art', 'artei'],
  ['истори', 'istor'],
  ['хронолог', 'cronolog', 'data', 'datel'],
  ['эпитет', 'epitet'],
  ['метафор', 'metafor'],
  ['сравнен', 'comparat'],
  ['олицетвор', 'personific'],
  ['гипербол', 'hiperbol'],
  ['риторич', 'retoric'],
  ['античн', 'antic'],
  ['средневеков', 'evul', 'mediu', 'medieval'],
  ['литератур', 'literatur'],
  ['стихотвор', 'poez', 'poet', 'vers'],
  ['рифм', 'rima', 'rime'],
  ['строф', 'strof'],
  ['персонаж', 'геро', 'personaj'],
  ['автор', 'писател', 'autor', 'scriitor'],
  ['сюжет', 'subiect', 'actiu'],
  ['иде', 'тема', 'idee', 'tema'],
  ['рассказ', 'повест', 'povest', 'narati', 'text'],
  ['диалог', 'dialog'],
  ['существительн', 'substantiv'],
  ['прилагательн', 'adjectiv'],
  ['глагол', 'verb'],
  ['местоимен', 'pronum'],
  ['числительн', 'numeral'],
  ['наречи', 'adverb'],
  ['предлог', 'prepozit'],
  ['союз', 'conjunct'],
  ['подлежащ', 'subiect'],
  ['сказуем', 'predicat'],
  ['дополнен', 'complement'],
  ['определен', 'atribut', 'definit'],
  ['синоним', 'sinonim'],
  ['антоним', 'antonim'],
  ['падеж', 'caz'],
  ['склонен', 'declinar'],
  ['спряжен', 'conjugar'],
  ['орфограф', 'ortograf'],
  ['пунктуац', 'punctuat'],
  ['эминеск', 'eminesc'],
  ['крянг', 'creang'],
  ['штефан', 'stefan'],
  ['румын', 'roman'],
  ['молдов', 'moldov'],
  ['числ', 'дроб', 'numar', 'fract'],
  ['уравнен', 'ecuat'],
  ['неравенств', 'inecuat'],
  ['функци', 'funct'],
  ['треугольн', 'triungh'],
  ['окружн', 'круг', 'cerc'],
  ['площад', 'arie', 'aria'],
  ['периметр', 'perimetr'],
  ['угол', 'ungh'],
  ['процент', 'procent'],
  ['степен', 'puter'],
  ['корен', 'radical', 'radacin'],
  ['клетк', 'celul'],
  ['растен', 'plant'],
  ['животн', 'animal'],
  ['фотосинтез', 'fotosintez'],
  ['дыхан', 'respirat'],
  ['питан', 'nutrit'],
  ['энерг', 'energ'],
  ['сил', 'forta', 'forte'],
  ['скорост', 'vitez'],
  ['масс', 'masa'],
  ['атом', 'atom'],
  ['молекул', 'molecul'],
  ['кислот', 'acid'],
  ['алгоритм', 'algoritm'],
  ['переменн', 'variabil'],
  ['программ', 'program'],
  ['природ', 'natur'],
  ['климат', 'clima'],
  ['рек', 'rau', 'fluv'],
  ['гор', 'munt'],
  ['материк', 'continent'],
  ['океан', 'ocean'],
  ['карт', 'harta'],
  ['населен', 'populat'],
];

function lightStem(token: string): string {
  if (token.length <= 4) return token;
  // Отсекаем типовые окончания RU/RO для поиска по корню
  if (hasCyrillic(token)) {
    const stripped = token.replace(
      /(ами|ями|ого|его|ому|ему|ыми|ими|иям|иях|ием|ость|ение|ация|еск|ую|юю|ое|ее|ые|ие|ой|ей|ом|ем|ах|ях|ов|ев|а|я|у|ю|ы|и|е|о)$/u,
      '',
    );
    return stripped.length >= 4 ? stripped : token.slice(0, Math.min(5, token.length));
  }
  const stripped = token.replace(
    /(ului|ilor|elor|ului|atea|itate|iune|erea|arie|ment|ului|ile|ele|uri|lor|iei|ului|ul|ua|ii|ea|le|re|es|ei|ai|a|e|i|u|o)$/u,
    '',
  );
  return stripped.length >= 4 ? stripped : token.slice(0, Math.min(5, token.length));
}

function expandTermVariants(term: string): {
  exact: string[];
  stems: string[];
} {
  const exact = new Set<string>([term]);
  const stems = new Set<string>();

  const primaryStem = lightStem(term);
  if (primaryStem.length >= 4) stems.add(primaryStem);

  if (hasCyrillic(term)) {
    const translit = transliterateRuToLatin(term).trim();
    if (translit.length >= 3) {
      exact.add(translit);
      const tStem = lightStem(translit);
      if (tStem.length >= 4) stems.add(tStem);
    }
  }

  for (const group of BILINGUAL_ROOT_GROUPS) {
    const matchesGroup = group.some((root) => term.startsWith(root) || root.startsWith(term) && term.length >= 4);
    if (matchesGroup) {
      for (const root of group) {
        if (root.length >= 3) stems.add(root);
      }
    }
  }

  return {
    exact: Array.from(exact),
    stems: Array.from(stems).filter((s) => !exact.has(s)),
  };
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

function scoreVariantsInText(
  haystack: string,
  exactTerms: string[],
  stemTerms: string[],
): { exactHits: number; stemHits: number } {
  let exactHits = 0;
  for (const t of exactTerms) {
    exactHits += countOccurrences(haystack, t);
  }
  if (exactHits > 0) return { exactHits, stemHits: 0 };

  let stemHits = 0;
  for (const s of stemTerms) {
    if (s.length < 4) continue;
    stemHits += countOccurrences(haystack, s);
  }
  return { exactHits: 0, stemHits };
}

/**
 * Локальный двуязычный (RO/RU) поиск по ключевым словам, корням и транслитерации (без векторных БД).
 * Не требует совпадения языка вопроса и языка загруженного учебника.
 */
export function searchTextbookChunks(
  chunks: TextbookChunkRecord[],
  query: string,
): ChunkSearchHit[] {
  const terms = tokenizeSearchQuery(query);
  if (terms.length === 0) {
    return chunks.map((chunk) => ({ chunk, score: 0, matchedTerms: [] }));
  }

  const expanded = terms.map((term) => ({ term, ...expandTermVariants(term) }));
  const hits: ChunkSearchHit[] = [];

  for (const chunk of chunks) {
    const normTopic = normalizeForSearch(chunk.topic);
    const normChapter = normalizeForSearch(chunk.chapter);
    const normText = normalizeForSearch(chunk.text);

    let score = 0;
    const matchedTerms: string[] = [];

    for (const item of expanded) {
      const topicRes = scoreVariantsInText(normTopic, item.exact, item.stems);
      const chapterRes = scoreVariantsInText(normChapter, item.exact, item.stems);
      const textRes = scoreVariantsInText(normText, item.exact, item.stems);

      const hasExact = topicRes.exactHits > 0 || chapterRes.exactHits > 0 || textRes.exactHits > 0;
      const hasStem = topicRes.stemHits > 0 || chapterRes.stemHits > 0 || textRes.stemHits > 0;

      if (hasExact || hasStem) {
        matchedTerms.push(item.term);
        const exactScore =
          topicRes.exactHits * 6 + chapterRes.exactHits * 4 + Math.min(textRes.exactHits, 5) * 1.5;
        const stemScore =
          topicRes.stemHits * 4.5 + chapterRes.stemHits * 3 + Math.min(textRes.stemHits, 5) * 1.25;
        score += exactScore + (hasExact ? 0 : stemScore);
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
 * Выбор небольшого количества релевантных фрагментов для передачи в AI-репетитор.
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
