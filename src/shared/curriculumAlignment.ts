import type { GradeLevel, SubjectId, UiLanguage } from './types';

export type AlignmentStatus =
  | 'aligned'
  | 'out_of_grade_higher'
  | 'out_of_grade_lower'
  | 'cross_stage';

export type QuizCurriculumScope = 'requested_topic' | 'current_grade_course';

export interface CurriculumAlignment {
  inCurrentGrade: boolean;
  status: AlignmentStatus;
  currentGrade: number;
  recommendedGrades: number[];
  recommendedGrade: GradeLevel | null;
  recommendedGradeLabelRu: string;
  recommendedGradeLabelRo: string;
  badgeRu: string;
  badgeRo: string;
  messageRu: string;
  messageRo: string;
  detectedBy: 'rules' | 'ai';
}

interface CurriculumRule {
  subjects?: string[]; // omit to match any subject (e.g. unmistakable history events)
  minGrade: number;
  maxGrade: number;
  recommendedGrades: number[]; // exact grades or [start, end] range
  isRange?: boolean; // true renders e.g. "10–12 классы" instead of "10 и 12 классы"
  patterns: RegExp[];
}

const ROMAN_ALL: Record<number, string> = {
  1: 'I',
  2: 'II',
  3: 'III',
  4: 'IV',
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
  11: 'XI',
  12: 'XII',
};

function clampToSupportedGrade(value: number): GradeLevel | null {
  const rounded = Math.round(value);
  if (Number.isFinite(rounded) && rounded >= 1 && rounded <= 12) {
    return rounded as GradeLevel;
  }
  return null;
}

export function formatCurriculumGrade(grade: number, lang: UiLanguage): string {
  const safe = Math.max(1, Math.min(12, Math.round(grade)));
  if (lang === 'ro') {
    return `clasa a ${ROMAN_ALL[safe]}-a`;
  }
  return `${safe} класс`;
}

export function formatGradeSetLabel(
  grades: number[],
  lang: UiLanguage,
  isRange = false,
): string {
  const clean = Array.from(
    new Set(
      grades
        .map((g) => Math.round(Number(g)))
        .filter((g) => Number.isFinite(g) && g >= 1 && g <= 12),
    ),
  ).sort((a, b) => a - b);

  if (clean.length === 0) {
    return lang === 'ro' ? 'alte clase' : 'другие классы';
  }
  if (clean.length === 1) {
    return formatCurriculumGrade(clean[0], lang);
  }
  if (isRange || (clean.length === 2 && clean[1] - clean[0] >= 2 && clean[1] - clean[0] <= 3 && !(clean[0] === 9 && clean[1] === 12))) {
    const start = clean[0];
    const end = clean[clean.length - 1];
    return lang === 'ro'
      ? `clasele ${ROMAN_ALL[start]}–${ROMAN_ALL[end]}`
      : `${start}–${end} классы`;
  }
  if (clean.length === 2) {
    return lang === 'ro'
      ? `clasele a ${ROMAN_ALL[clean[0]]}-a și a ${ROMAN_ALL[clean[1]]}-a`
      : `${clean[0]} и ${clean[1]} классы`;
  }
  const start = clean[0];
  const end = clean[clean.length - 1];
  return lang === 'ro'
    ? `clasele ${ROMAN_ALL[start]}–${ROMAN_ALL[end]}`
    : `${start}–${end} классы`;
}

export function buildCurriculumAlignment(params: {
  currentGrade: number;
  recommendedGrades: number[];
  isRange?: boolean;
  detectedBy: 'rules' | 'ai';
  customNoteRu?: string;
  customNoteRo?: string;
}): CurriculumAlignment {
  const current = Math.max(1, Math.min(12, Math.round(params.currentGrade)));
  const recClean = Array.from(
    new Set(
      params.recommendedGrades
        .map((g) => Math.round(Number(g)))
        .filter((g) => Number.isFinite(g) && g >= 1 && g <= 12),
    ),
  ).sort((a, b) => a - b);

  const minRec = recClean[0] ?? current;
  const maxRec = recClean[recClean.length - 1] ?? current;

  let status: AlignmentStatus = 'aligned';
  if (recClean.length > 0) {
    if (current < minRec) {
      status = 'out_of_grade_higher';
    } else if (current > maxRec) {
      status = 'out_of_grade_lower';
    } else if (recClean.every((g) => g !== current) && !params.isRange) {
      status = 'cross_stage';
    }
  }

  const inCurrentGrade = status === 'aligned';
  const recommendedGradeLabelRu = formatGradeSetLabel(recClean, 'ru', params.isRange);
  const recommendedGradeLabelRo = formatGradeSetLabel(recClean, 'ro', params.isRange);

  const rawTarget =
    status === 'out_of_grade_higher'
      ? recClean.find((g) => g >= 1 && g <= 12) ?? null
      : status === 'out_of_grade_lower'
        ? [...recClean].reverse().find((g) => g >= 1 && g <= 12) ?? null
        : minRec;
  const preferredTarget: GradeLevel | null =
    rawTarget === null ? null : clampToSupportedGrade(rawTarget);

  const badgeRu = `Вне программы ${current} класса`;
  const badgeRo = `În afara programei clasei a ${ROMAN_ALL[current]}-a`;

  const defaultMessageRu =
    status === 'out_of_grade_higher'
      ? `Эта тема обычно изучается в более старших классах (${recommendedGradeLabelRu}) по программе «Молдова — Национальный куррикулум (MEC)». Ниже дано краткое и понятное объяснение с пометкой «вне программы ${current} класса».`
      : status === 'out_of_grade_lower'
        ? `Эта тема обычно относится к более младшим классам (${recommendedGradeLabelRu}) по программе «Молдова — Национальный куррикулум (MEC)». Ниже дано краткое напоминание, или можно перейти к темам ${current} класса.`
        : `Эта тема обычно изучается на другом этапе курса (${recommendedGradeLabelRu}) по программе «Молдова — Национальный куррикулум (MEC)».`;

  const defaultMessageRo =
    status === 'out_of_grade_higher'
      ? `Această temă se studiază de obicei în clasele mai mari (${recommendedGradeLabelRo}) conform «Moldova — Curriculumul Național (MEC)». Mai jos găsești o explicație scurtă și accesibilă, cu mențiunea „în afara programei clasei a ${ROMAN_ALL[current]}-a”.`
      : status === 'out_of_grade_lower'
        ? `Această temă aparține de obicei claselor mai mici (${recommendedGradeLabelRo}) conform «Moldova — Curriculumul Național (MEC)». Mai jos ai o recapitulare scurtă, sau poți alege o temă din clasa a ${ROMAN_ALL[current]}-a.`
        : `Această temă se studiază de obicei în altă etapă a cursului (${recommendedGradeLabelRo}) conform «Moldova — Curriculumul Național (MEC)».`;

  const messageRu = params.customNoteRu?.trim() || defaultMessageRu;
  const messageRo = params.customNoteRo?.trim() || defaultMessageRo;

  return {
    inCurrentGrade,
    status,
    currentGrade: current,
    recommendedGrades: recClean,
    recommendedGrade: inCurrentGrade ? null : preferredTarget,
    recommendedGradeLabelRu,
    recommendedGradeLabelRo,
    badgeRu,
    badgeRo,
    messageRu,
    messageRo,
    detectedBy: params.detectedBy,
  };
}

/**
 * Strips diacritics and lowercases RU/RO text so matching is resilient to
 * missing Romanian diacritics or varied letter casing.
 */
function normalizeMatchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ș|ş/g, 's')
    .replace(/ț|ţ/g, 't')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Moldova — National Curriculum (MEC), grades 1–12 anchor rules.
 * Only includes unambiguous, well-known topics where pretending it belongs
 * to a distant grade would mislead the student.
 */
const CURRICULUM_RULES: CurriculumRule[] = [
  // --- HISTORY (XX–XXI c. — taught in grades 9 & 12) ---
  {
    subjects: ['istorie'],
    minGrade: 9,
    maxGrade: 12,
    recommendedGrades: [9, 12],
    patterns: [
      /сталинград/,
      /stalingrad/,
      /втор\p{L}*\s+миров/u,
      /al\s+doilea\s+razboi\s+mondial/,
      /2[\s-]*я\s+миров/u,
      /холокост/,
      /holocaust/,
      /перв\p{L}*\s+миров/u,
      /primul\s+razboi\s+mondial/,
      /барбаросс/,
      /barbarossa/,
      /курск\p{L}*\s+битв/u,
      /batalia\s+de\s+la\s+kursk/,
      /битв\p{L}*\s+за\s+берлин/u,
      /batalia\s+(?:de\s+la\s+)?berlin/,
      /освенцим|аушвиц|auschwitz/,
      /холодн\p{L}*\s+войн/u,
      /razboiul\s+rece/,
      /берлинск\p{L}*\s+стен/u,
      /zidul\s+berlinului/,
      /распад\s+ссср|destramarea\s+urss/,
      /молото[вв]\p{L}*\s*[—–-]\s*риббентроп|molotov\s*[—–-]\s*ribbentrop/u,
      /независимост\p{L}*\s+(?:республики\s+)?молдов|independenta\s+(?:republicii\s+)?moldova/u,
      /чернобыл|cernobil/,
      /депортаци\p{L}*|deportari/u,
      /голод\s*1946|foametea\s*1946/,
      /велик\p{L}*\s+депресси|marea\s+criza\s+economica/u,
      /сталинизм|нацизм|тоталитаризм|totalitarism|nazism|stalinism/,
      /лига\s+наций|liga\s+natiunilor/,
      /ялт\p{L}*\s+конференци|conferinta\s+de\s+la\s+ialta/u,
      /потсдам\p{L}*\s+конференци|conferinta\s+de\s+la\s+potsdam/u,
      /нападени\p{L}*\s+на\s+ссср|великая\s+отечественн/u,
    ],
  },
  // --- HISTORY (XIX c. — taught primarily in grade 8 & 11) ---
  {
    subjects: ['istorie'],
    minGrade: 8,
    maxGrade: 12,
    recommendedGrades: [8, 11],
    patterns: [
      /объединени\p{L}*\s+княжеств|unirea\s+principatelor|\b1859\b/u,
      /наполеон\p{L}*\s+войн|razboaiele\s+napoleoniene/u,
      /гражданск\p{L}*\s+войн\p{L}*\s+в\s+сша|razboiul\s+civil\s+american/u,
      /крымск\p{L}*\s+войн|razboiul\s+crimeii/u,
      /революци\p{L}*\s*1848|revolutia\s+de\s+la\s+1848/u,
      /войн\p{L}*\s+за\s+независимост\p{L}*\s+румын|razboiul\s+de\s+independenta\s+1877/u,
    ],
  },
  // --- HISTORY (Global unmistakable WWII topics even if wrong subject selected) ---
  {
    minGrade: 9,
    maxGrade: 12,
    recommendedGrades: [9, 12],
    patterns: [
      /сталинградск\p{L}*\s+битв/u,
      /batalia\s+de\s+la\s+stalingrad/,
      /пакт\s+молотова/,
      /pactul\s+molotov/,
    ],
  },

  // --- MATHEMATICS (Lyceum 10–12) ---
  {
    subjects: ['matematica'],
    minGrade: 10,
    maxGrade: 12,
    recommendedGrades: [10, 12],
    isRange: true,
    patterns: [
      /логарифм|logaritm/,
      /производн\p{L}*|derivata|derivatele/u,
      /интеграл|integrala|integralele/,
      /первообразн|primitiva/,
      /предел\s+функци|limita\s+functiei/,
      /показательн\p{L}*\s+(?:функци|уравнени|неравенств)|functia\s+exponentiala|ecuatii\s+exponentiale/u,
      /матриц\p{L}*|определител\p{L}*|matrice\s+si\s+determinanti|determinantul/u,
      /комплексн\p{L}*\s+числ|numere\s+complexe/u,
      /комбинаторик|binomul\s+lui\s+newton|бином\s+ньютона|combinatoric/,
      /стереометри|stereometri/,
      /тригонометрическ\p{L}*\s+уравнени|ecuatii\s+trigonometrice/u,
    ],
  },
  // --- MATHEMATICS (Upper gymnasium 8–9) ---
  {
    subjects: ['matematica'],
    minGrade: 8,
    maxGrade: 9,
    recommendedGrades: [8, 9],
    isRange: true,
    patterns: [
      /квадратн\p{L}*\s+уравнени|дискриминант|теорема\s+виета|ecua\p{L}*\s+de\s+gradul\s+(?:al\s+)?(?:ii|2)|relatiile\s+lui\s+viete/u,
      /теорема\s+пифагор|teorema\s+lui\s+pitagora/,
      /квадратн\p{L}*\s+корен|radicali|радикал/u,
    ],
  },
  // --- MATHEMATICS (Primary 1–4 asked in 6–12) ---
  {
    subjects: ['matematica'],
    minGrade: 1,
    maxGrade: 5,
    recommendedGrades: [1, 4],
    isRange: true,
    patterns: [
      /таблиц\p{L}*\s+умножени|tabla\s+inmultirii/u,
      /сложени\p{L}*\s+(?:и\s+вычитани\p{L}*\s+)?(?:в\s+пределах|до)\s*(?:10|20|100)\b/u,
      /adunarea\s+si\s+scaderea\s+pana\s+la\s*(?:10|20|100)\b/,
      /счет\s+до\s*(?:10|20|100)\b/,
    ],
  },

  // --- BIOLOGY (Lyceum 10–12) ---
  {
    subjects: ['biologia'],
    minGrade: 10,
    maxGrade: 12,
    recommendedGrades: [10, 12],
    isRange: true,
    patterns: [
      /(?:^|[^\p{L}])(?:днк|рнк|adn|arn)(?:$|[^\p{L}])/u,
      /синтез\s+белка|sinteza\s+proteinelor/,
      /транскрипци|трансляци|репликаци\p{L}*\s+днк|transcripti|translati|replicarea\s+adn/u,
      /закон\p{L}*\s+мендел|legile\s+lui\s+mendel/u,
      /генотип|фенотип|аллел|моногибрид|дигибрид|genotip|fenotip|alele/,
      /мутаци\p{L}*|mutatii/u,
      /естественн\p{L}*\s+отбор|теория\s+эволюци|selectia\s+naturala|evolutionism/u,
    ],
  },
  // --- BIOLOGY (Grade 9 — mitosis/meiosis) ---
  {
    subjects: ['biologia'],
    minGrade: 9,
    maxGrade: 12,
    recommendedGrades: [9, 10],
    patterns: [/митоз|мейоз|mitoza|meioza/],
  },

  // --- PHYSICS (Lyceum 10–12) ---
  {
    subjects: ['fizica'],
    minGrade: 10,
    maxGrade: 12,
    recommendedGrades: [10, 12],
    isRange: true,
    patterns: [
      /электромагнитн\p{L}*\s+индукци|inductia\s+electromagnetica/u,
      /квантов\p{L}*\s+физик|фотоэффект|efectul?\s+fotoelectric|fizica\s+cuantica/u,
      /ядерн\p{L}*\s+физик|радиоактивност|fizica\s+nucleara|radioactivitate/u,
      /теори\p{L}*\s+относительност|teoria\s+relativitatii/u,
      /переменн\p{L}*\s+ток|curent\s+alternativ/u,
      /термодинамик|энтропи|termodinamica|entropie/,
      /уравнени\p{L}*\s+максвелл|ecuatiile\s+lui\s+maxwell/u,
      /колебательн\p{L}*\s+контур|circuit\s+oscilant/u,
    ],
  },
  // --- PHYSICS (Grade 8–9) ---
  {
    subjects: ['fizica'],
    minGrade: 8,
    maxGrade: 12,
    recommendedGrades: [8, 9],
    isRange: true,
    patterns: [/закон\s+ома|legea\s+lui\s+ohm/, /преломлени\p{L}*\s+свет|refractia\s+luminii/u],
  },

  // --- CHEMISTRY (Starts in grade 7 in Moldova; Organic chemistry in 10–12) ---
  {
    subjects: ['chimia'],
    minGrade: 10,
    maxGrade: 12,
    recommendedGrades: [10, 12],
    isRange: true,
    patterns: [
      /органическ\p{L}*\s+хими|chimie\s+organica/u,
      /углеводород|алкан|алкен|алкин|арены|бензол|hidrocarbur|alcani|alchene|alchine|benzen/,
      /карбонов\p{L}*\s+кислот|сложн\p{L}*\s+эфир|acizi\s+carboxilici|esteri/u,
      /химическ\p{L}*\s+равновеси|ле\s+шателье|echilibrul?\s+chimic|le\s+chatelier/u,
      /электролиз|electroliza/,
      /аминокислот|полимер|aminoacizi|polimeri/,
    ],
  },
  {
    subjects: ['chimia'],
    minGrade: 7,
    maxGrade: 12,
    recommendedGrades: [7, 9],
    isRange: true,
    patterns: [/валентност|валентность|молярн\p{L}*\s+масс|valenta|masa\s+molara|таблиц\p{L}*\s+менделеев|tabelul\s+periodic/u],
  },

  // --- ROMANIAN (Lyceum / BAC) ---
  {
    subjects: ['limba_romana'],
    minGrade: 10,
    maxGrade: 12,
    recommendedGrades: [10, 12],
    isRange: true,
    patterns: [
      /\bbac\b|бакалавр/,
      /bacovia|arghezi|camil\s+petrescu|rebreanu|marin\s+preda|ion\s+barbu/,
      /функциональн\p{L}*\s+стил|stilurile\s+functionale/u,
      /символизм|постмодернизм|символизма|simbolism|postmodernism/,
    ],
  },

  // --- INFORMATICS (Lyceum 10–12) ---
  {
    subjects: ['informatica'],
    minGrade: 10,
    maxGrade: 12,
    recommendedGrades: [10, 12],
    isRange: true,
    patterns: [
      /рекурси|recursivitate/,
      /\bsql\b|реляционн\p{L}*\s+баз|baze\s+de\s+date\s+relationale/u,
      /алгоритм\p{L}*\s+граф|teoria\s+grafurilor|граф\p{L}*\s+в\s+информатике|grafuri/u,
      /backtracking|динамическ\p{L}*\s+программировани|programare\s+dinamica/u,
    ],
  },

  // --- GEOGRAPHY (Lyceum 10–12) ---
  {
    subjects: ['geografia'],
    minGrade: 10,
    maxGrade: 12,
    recommendedGrades: [10, 12],
    isRange: true,
    patterns: [
      /урбанизаци|urbanizare/,
      /устойчив\p{L}*\s+развити|dezvoltare\s+durabila/u,
      /экономик\p{L}*\s+(?:республики\s+)?молдов|economia\s+(?:republicii\s+)?moldova/u,
      /глобализаци|globalizare/,
    ],
  },
];

export function detectTopicGradeMismatch(params: {
  subjectId: SubjectId;
  grade: number;
  topic?: string;
  question?: string;
}): CurriculumAlignment | null {
  const combined = normalizeMatchText(
    [params.topic ?? '', params.question ?? ''].filter(Boolean).join(' '),
  );
  if (combined.length < 3) return null;

  const currentGrade = Math.max(1, Math.min(12, Math.round(params.grade)));

  for (const rule of CURRICULUM_RULES) {
    if (rule.subjects && !rule.subjects.includes(params.subjectId)) {
      continue;
    }
    const matched = rule.patterns.some((re) => re.test(combined));
    if (!matched) continue;

    if (currentGrade < rule.minGrade || currentGrade > rule.maxGrade) {
      return buildCurriculumAlignment({
        currentGrade,
        recommendedGrades: rule.recommendedGrades,
        isRange: rule.isRange,
        detectedBy: 'rules',
      });
    }
  }

  return null;
}

export function sanitizeAiCurriculumAlignment(
  raw: unknown,
  currentGrade: number,
): CurriculumAlignment | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const inCurrent = obj.inCurrentGrade;
  if (inCurrent !== false) return null;

  const rawGrades = Array.isArray(obj.recommendedGrades)
    ? obj.recommendedGrades
        .map((g) => Math.round(Number(g)))
        .filter((g) => Number.isFinite(g) && g >= 1 && g <= 12)
    : [];

  if (rawGrades.length === 0) return null;

  const customNoteRu =
    typeof obj.noteRu === 'string' && obj.noteRu.trim().length > 0
      ? obj.noteRu.trim().slice(0, 360)
      : undefined;
  const customNoteRo =
    typeof obj.noteRo === 'string' && obj.noteRo.trim().length > 0
      ? obj.noteRo.trim().slice(0, 360)
      : undefined;

  const alignment = buildCurriculumAlignment({
    currentGrade,
    recommendedGrades: rawGrades,
    detectedBy: 'ai',
    customNoteRu,
    customNoteRo,
  });

  return alignment.inCurrentGrade ? null : alignment;
}

export function ensureMismatchPrefixInAnswer(
  answer: string,
  alignment: CurriculumAlignment,
  uiLang: UiLanguage,
): string {
  const trimmed = answer.trim();
  const norm = normalizeMatchText(trimmed);
  const hasRuTag =
    norm.includes('вне программы') ||
    norm.includes('старших класс') ||
    norm.includes('младших класс');
  const hasRoTag =
    norm.includes('in afara programei') ||
    norm.includes('clasele mai mari') ||
    norm.includes('clasele mai mici');

  if ((uiLang === 'ru' && hasRuTag) || (uiLang === 'ro' && hasRoTag)) {
    return trimmed;
  }

  const prefix =
    uiLang === 'ru'
      ? `Пометка (${alignment.badgeRu}): ${alignment.messageRu}`
      : `Notă (${alignment.badgeRo}): ${alignment.messageRo}`;
  return `${prefix}\n\n${trimmed}`;
}
