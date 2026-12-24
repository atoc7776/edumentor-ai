import type { IncomingMessage } from 'node:http';
import { GoogleGenAI } from '@google/genai';

export type SubjectId = string;
export type UiLanguage = 'ru' | 'ro';
export type GradeLevel = 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type ErrorCategory = 'chronology' | 'terminology' | 'comprehension' | 'carelessness' | 'other';
export type QuizQuestionType = 'multiple_choice' | 'true_false' | 'short_answer';

export interface HttpRequestLike {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  on?: IncomingMessage['on'];
}

export interface HttpResponseLike {
  statusCode?: number;
  setHeader?: (name: string, value: string | number | readonly string[]) => unknown;
  end?: (chunk?: unknown) => unknown;
  status?: (code: number) => HttpResponseLike;
  json?: (payload: unknown) => unknown;
}

interface InputChunk {
  id: string;
  chapter: string;
  topic: string;
  page: number;
  text: string;
}

interface CleanSourceRef {
  chapter: string;
  topic: string;
  page: number;
}

const MODEL_NAME = 'gemini-helium';
const MAX_CHUNKS_PER_REQUEST = 6;
const MAX_CHUNK_TEXT_LENGTH = 9000;
const MAX_QUESTION_LENGTH = 600;
const MAX_BODY_BYTES = 1_500_000;
const BROKEN_GLYPH_RE = /[\uFFFD\u25A0-\u25FF\uE000-\uF8FF]/g;
const QUESTION_GARBAGE_RE = /\?(?:\s*\?){2,}/;

const ROMAN_GRADE: Record<GradeLevel, string> = {
  5: 'V',
  6: 'VI',
  7: 'VII',
  8: 'VIII',
  9: 'IX',
  10: 'X',
  11: 'XI',
  12: 'XII',
};

const STANDARD_SUBJECT_LABELS: Record<string, { ru: string; ro: string }> = {
  istorie: { ru: 'История', ro: 'Istorie' },
  limba_romana: { ru: 'Румынский язык и литература', ro: 'Limba și literatura română' },
  matematica: { ru: 'Математика', ro: 'Matematică' },
  geografia: { ru: 'География', ro: 'Geografie' },
  biologia: { ru: 'Биология', ro: 'Biologie' },
  informatica: { ru: 'Информатика', ro: 'Informatică' },
  fizica: { ru: 'Физика', ro: 'Fizică' },
  chimia: { ru: 'Химия', ro: 'Chimie' },
  limba_engleza: { ru: 'Английский язык', ro: 'Limba engleză' },
};

const VALID_ERROR_CATEGORIES: ErrorCategory[] = [
  'chronology',
  'terminology',
  'comprehension',
  'carelessness',
  'other',
];

function sendJson(res: HttpResponseLike, statusCode: number, payload: unknown): void {
  if (typeof res.setHeader === 'function') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
  }
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const next = res.status(statusCode);
    if (next && typeof next.json === 'function') {
      next.json(payload);
      return;
    }
    res.json(payload);
    return;
  }
  res.statusCode = statusCode;
  if (typeof res.end === 'function') {
    res.end(JSON.stringify(payload));
  }
}

async function readJsonBody(req: HttpRequestLike): Promise<Record<string, unknown> | null> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return req.body as Record<string, unknown>;
    }
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  // Fallback for runtimes where request body isn't pre-parsed
  const onEvent = req.on;
  if (typeof onEvent !== 'function') {
    return {};
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (value: Record<string, unknown> | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    onEvent.call(req, 'data', (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        finish(null);
        return;
      }
      chunks.push(buf);
    });

    onEvent.call(req, 'end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        finish({});
        return;
      }
      try {
        const parsed = JSON.parse(text);
        finish(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        finish(null);
      }
    });

    onEvent.call(req, 'error', () => finish(null));
  });
}

function ensurePostMethod(req: HttpRequestLike, res: HttpResponseLike): boolean {
  const method = (req.method ?? 'POST').toUpperCase();
  if (method === 'OPTIONS') {
    if (typeof res.setHeader === 'function') {
      res.setHeader('Allow', 'POST, OPTIONS');
    }
    res.statusCode = 204;
    if (typeof res.status === 'function') {
      res.status(204);
    }
    if (typeof res.end === 'function') {
      res.end();
    }
    return false;
  }
  if (method !== 'POST') {
    if (typeof res.setHeader === 'function') {
      res.setHeader('Allow', 'POST, OPTIONS');
    }
    sendJson(res, 405, {
      error: 'Method Not Allowed. Use POST.',
      code: 'METHOD_NOT_ALLOWED',
    });
    return false;
  }
  return true;
}

function clampGrade(value: unknown): GradeLevel {
  const num = Math.round(Number(value));
  if (Number.isFinite(num) && num >= 5 && num <= 12) {
    return num as GradeLevel;
  }
  return 6;
}

function normalizeUiLang(value: unknown): UiLanguage {
  return value === 'ru' ? 'ru' : 'ro';
}

function sanitizeSubjectName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').replace(BROKEN_GLYPH_RE, '').trim().slice(0, 100);
}

function resolveSubjectDisplayName(
  subjectId: SubjectId,
  lang: UiLanguage,
  customNameRu?: string,
  customNameRo?: string,
): string {
  const std = STANDARD_SUBJECT_LABELS[subjectId];
  if (std) return std[lang];
  if (lang === 'ru' && customNameRu) return customNameRu;
  if (lang === 'ro' && customNameRo) return customNameRo;
  if (customNameRu) return customNameRu;
  if (customNameRo) return customNameRo;
  return subjectId.replace(/^custom_/, '').replace(/_/g, ' ');
}

function formatSubjectLabel(
  subjectId: SubjectId,
  grade: GradeLevel,
  lang: UiLanguage,
  customNameRu?: string,
  customNameRo?: string,
): string {
  const name = resolveSubjectDisplayName(subjectId, lang, customNameRu, customNameRo);
  if (lang === 'ru') {
    return `${name} (${grade} класс)`;
  }
  return `${name} (clasa a ${ROMAN_GRADE[grade]}-a)`;
}

function getGradeAdaptationGuide(grade: GradeLevel, lang: UiLanguage): string {
  if (lang === 'ru') {
    if (grade <= 6) {
      return `Уровень: ${grade} класс (10–12 лет). Объясняй просто, спокойно, с понятными примерами из текста учебника, без перегруженных академических терминов и без детского сюсюканья.`;
    }
    if (grade <= 8) {
      return `Уровень: ${grade} класс (12–14 лет). Давай чёткие причинно-следственные связи, используй стандартную школьную терминологию по предмету и аккуратную структуру ответа.`;
    }
    return `Уровень: ${grade} класс (14–18 лет). Объясняй аналитически и аргументированно, с точной академической терминологией и глубиной уровня старшей школы/лицея (строго опираясь на загруженные фрагменты).`;
  }
  if (grade <= 6) {
    return `Nivel: clasa a ${ROMAN_GRADE[grade]}-a (10–12 ani). Explică simplu, calm, cu exemple concrete din fragment, fără termeni excesiv de dificili și fără ton infantil.`;
  }
  if (grade <= 8) {
    return `Nivel: clasa a ${ROMAN_GRADE[grade]}-a (12–14 ani). Explică clar relațiile de cauză–efect, folosește terminologia școlară standard și o structură logică.`;
  }
  return `Nivel: clasa a ${ROMAN_GRADE[grade]}-a (14–18 ani). Folosește un stil analitic, argumentat, cu terminologie de liceu și profunzime conceptuală (strict în limitele fragmentelor din manual).`;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isSubjectId(value: unknown): value is SubjectId {
  return (
    typeof value === 'string' &&
    value.length >= 2 &&
    value.length <= 64 &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

function sanitizeOutputText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(BROKEN_GLYPH_RE, '')
    .replace(/\u015F/g, 'ș')
    .replace(/\u015E/g, 'Ș')
    .replace(/\u0163/g, 'ț')
    .replace(/\u0162/g, 'Ț')
    .trim()
    .slice(0, maxLen);
}

function hasBrokenGlyphs(text: string): boolean {
  BROKEN_GLYPH_RE.lastIndex = 0;
  return BROKEN_GLYPH_RE.test(text) || QUESTION_GARBAGE_RE.test(text);
}

function sanitizeIncomingChunks(raw: unknown): InputChunk[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: InputChunk[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    if (candidate.needsReview === true) continue;

    const text = typeof candidate.text === 'string' ? candidate.text.trim() : '';
    if (text.length < 30 || hasBrokenGlyphs(text)) continue;

    const id =
      typeof candidate.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(candidate.id)
        ? candidate.id
        : `chunk_${cleaned.length + 1}`;
    const chapter =
      typeof candidate.chapter === 'string' ? candidate.chapter.trim().slice(0, 200) : '';
    const topic = typeof candidate.topic === 'string' ? candidate.topic.trim().slice(0, 200) : '';
    const rawPage = Number(candidate.page);
    const page = Number.isFinite(rawPage) ? Math.max(1, Math.min(2000, Math.round(rawPage))) : 1;

    cleaned.push({
      id,
      chapter,
      topic,
      page,
      text: text.slice(0, MAX_CHUNK_TEXT_LENGTH),
    });

    if (cleaned.length >= MAX_CHUNKS_PER_REQUEST) break;
  }

  return cleaned;
}

function formatChunksForPrompt(chunks: InputChunk[]): string {
  return chunks
    .map((chunk, idx) => {
      const header = [
        `Fragment ${idx + 1}`,
        chunk.chapter ? `Capitol: ${chunk.chapter}` : null,
        chunk.topic ? `Tema: ${chunk.topic}` : null,
        `Pagina: ${chunk.page}`,
      ]
        .filter(Boolean)
        .join(' | ');
      return `[${header}]\n${chunk.text}`;
    })
    .join('\n\n---\n\n');
}

function buildNotInBaseResponse(
  subjectId: SubjectId,
  grade: GradeLevel,
  uiLang: UiLanguage,
  reasonRu: string,
  customNameRu?: string,
  customNameRo?: string,
) {
  const label = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const answer =
    uiLang === 'ru'
      ? `В загруженной базе учебников для «${label}» пока нет подходящих чистых фрагментов по этому вопросу. Я не буду выдумывать факты, которых нет в учебнике. Попробуйте переформулировать вопрос или попросите родителя загрузить нужную тему.`
      : `În baza de manuale încărcată pentru ${label} nu există încă fragmente relevante și curate pentru această întrebare. Nu pot inventa informații care lipsesc din manual. Încearcă să reformulezi întrebarea sau roagă părintele să adauge tema în baza de manuale.`;
  return {
    answer,
    answerRo: answer,
    sources: [] as CleanSourceRef[],
    notInBase: true,
    noteRu: reasonRu,
  };
}

function extractHttpStatusAndMessage(
  error: unknown,
  uiLang: UiLanguage,
): { status: number; message: string; code: string } {
  const errObj = error as { status?: number; code?: string | number; message?: string } | null;
  const rawMessage = errObj?.message ?? '';
  const lowerMessage = rawMessage.toLowerCase();
  const statusCandidate = Number(errObj?.status ?? errObj?.code);

  if (statusCandidate === 429 || lowerMessage.includes('quota') || rawMessage.includes('429')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message:
        uiLang === 'ru'
          ? 'Сервис AI временно перегружен (лимит запросов). Пожалуйста, попробуйте снова через несколько секунд.'
          : 'Serviciul AI este temporar ocupat (limită de cereri). Te rugăm să încerci din nou peste câteva secunde.',
    };
  }
  if (
    statusCandidate === 401 ||
    statusCandidate === 403 ||
    lowerMessage.includes('api key') ||
    lowerMessage.includes('api_key_invalid') ||
    lowerMessage.includes('permission_denied')
  ) {
    return {
      status: 503,
      code: 'AI_AUTH_ERROR',
      message:
        uiLang === 'ru'
          ? 'Ключ GEMINI_API_KEY на сервере настроен неверно или не имеет доступа.'
          : 'Cheia GEMINI_API_KEY de pe server nu este configurată corect sau nu are permisiuni.',
    };
  }
  if (statusCandidate === 404 || lowerMessage.includes('not_found')) {
    return {
      status: 502,
      code: 'AI_MODEL_NOT_FOUND',
      message:
        uiLang === 'ru'
          ? `Выбранная модель AI (${MODEL_NAME}) не найдена на стороне сервиса.`
          : `Modelul AI selectat (${MODEL_NAME}) nu a fost găsit pe serverul AI.`,
    };
  }
  return {
    status: 502,
    code: 'AI_UPSTREAM_ERROR',
    message:
      uiLang === 'ru'
        ? 'Не удалось получить ответ AI в данный момент. Попробуйте снова.'
        : 'Nu s-a putut genera răspunsul AI în acest moment. Încearcă din nou.',
  };
}

function getTutorSubjectGuidance(
  subjectId: SubjectId,
  subjectLabel: string,
  uiLang: UiLanguage,
): string {
  const isStem =
    subjectId === 'matematica' ||
    subjectId === 'fizica' ||
    subjectId === 'chimia' ||
    subjectId === 'informatica';
  const isLanguage = subjectId === 'limba_romana' || subjectId === 'limba_engleza';
  const isNaturalOrGeo = subjectId === 'biologia' || subjectId === 'geografia';

  if (uiLang === 'ru') {
    if (subjectId === 'istorie') {
      return `Для предмета ${subjectLabel}: опирайся строго на даты, события, исторические личности и термины из переданных фрагментов.`;
    }
    if (isLanguage) {
      return `Для предмета ${subjectLabel}: бережно сохраняй оригинальные цитаты, названия произведений, правила, имена авторов и термины на языке учебника (включая румынские диакритики ă, â, î, ș, ț). Не искажай цитаты при объяснении на русском.`;
    }
    if (isStem) {
      return `Для предмета ${subjectLabel}: точно сохраняй формулы, единицы измерения, обозначения, алгоритмы и шаги решения строго из переданных фрагментов. Объясняй логику шагов понятно и без пропусков.`;
    }
    if (isNaturalOrGeo) {
      return `Для предмета ${subjectLabel}: чётко опирайся на понятия, процессы, классификации, природные объекты и термины из переданных фрагментов учебника.`;
    }
    return `Для предмета ${subjectLabel}: строго опирайся на термины, определения, примеры и факты из переданных фрагментов учебника, сохраняя оригинальное написание терминов (включая ă, â, î, ș, ț).`;
  }

  if (subjectId === 'istorie') {
    return `Pentru ${subjectLabel}: sprijină-te strict pe datele, evenimentele, personalitățile și termenii din fragmentele oferite. Nu adăuga informații externe neprezente în text.`;
  }
  if (isLanguage) {
    return `Pentru ${subjectLabel}: păstrează cu grijă toate diacriticele românești (ă, â, î, ș, ț), regulile și citatele exacte din text. Ajută elevul să înțeleagă lecția folosind strict fragmentele oferite.`;
  }
  if (isStem) {
    return `Pentru ${subjectLabel}: păstrează exact formulele, unitățile de măsură, algoritmii și pașii de rezolvare din fragmentele oferite. Explică fiecare etapă clar și logic.`;
  }
  if (isNaturalOrGeo) {
    return `Pentru ${subjectLabel}: sprijină-te clar pe conceptele, procesele, clasificările și termenii din fragmentele manualului.`;
  }
  return `Pentru ${subjectLabel}: bazează-te strict pe termenii, definițiile, exemplele și faptele din fragmentele oferite, păstrând diacriticele corecte (ă, â, î, ș, ț).`;
}

function getQuizSubjectGuidance(
  subjectId: SubjectId,
  subjectLabel: string,
  uiLang: UiLanguage,
): string {
  const isStem =
    subjectId === 'matematica' ||
    subjectId === 'fizica' ||
    subjectId === 'chimia' ||
    subjectId === 'informatica';
  const isLanguage = subjectId === 'limba_romana' || subjectId === 'limba_engleza';

  if (uiLang === 'ru') {
    if (subjectId === 'istorie') {
      return `Предмет ${subjectLabel}. Используй категории: chronology (даты/порядок), terminology (термины), comprehension (причины/факты) или carelessness.`;
    }
    if (isLanguage) {
      return `Предмет ${subjectLabel}. Обязательно сохраняй точные цитаты, названия произведений, правила и термины из учебника (ă, â, î, ș, ț). Используй категории: comprehension, terminology или carelessness.`;
    }
    if (isStem) {
      return `Предмет ${subjectLabel}. Проверяй формулы, определения, единицы измерения, шаги/алгоритмы строго по фрагментам. Используй категории: terminology, comprehension, carelessness или other.`;
    }
    return `Предмет ${subjectLabel}. Сохраняй точные термины и факты из фрагментов (включая диакритики ă, â, î, ș, ț). Используй категории: terminology, comprehension, carelessness или other.`;
  }

  if (subjectId === 'istorie') {
    return `Materia ${subjectLabel}. Folosește categorii potrivite: chronology (date/ordine), terminology (concepte), comprehension (cauze/fapte) sau carelessness.`;
  }
  if (isLanguage) {
    return `Materia ${subjectLabel}. Păstrează impecabil diacriticele românești (ă, â, î, ș, ț, Ă, Â, Î, Ș, Ț) și citatele exacte din text. Folosește categorii potrivite: comprehension, terminology sau carelessness.`;
  }
  if (isStem) {
    return `Materia ${subjectLabel}. Verifică formulele, definițiile, unitățile și pașii de rezolvare strict din fragmente. Folosește categorii potrivite: terminology, comprehension, carelessness sau other.`;
  }
  return `Materia ${subjectLabel}. Păstrează exact termenii și faptele din fragmente (inclusiv diacriticele ă, â, î, ș, ț). Folosește categorii potrivite: terminology, comprehension, carelessness sau other.`;
}

function buildTutorSystemInstruction(
  subjectId: SubjectId,
  grade: GradeLevel,
  uiLang: UiLanguage,
  customNameRu?: string,
  customNameRo?: string,
): string {
  const gradeGuide = getGradeAdaptationGuide(grade, uiLang);
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const subjectGuidance = getTutorSubjectGuidance(subjectId, subjectLabel, uiLang);

  if (uiLang === 'ru') {
    return [
      `Ты — EduMentor AI, спокойный и терпеливый репетитор для ученика ${grade} класса.`,
      gradeGuide,
      'Обязательные правила:',
      '1. Отвечай СТРОГО на основе переданных фрагментов учебника (вопрос ученика и текст учебника могут быть на разных языках — RU или RO).',
      '2. Если фрагменты НЕ содержат ответа на вопрос, установи notInBase=true, sources=[] и честно напиши на русском, что этой информации пока нет в загруженных фрагментах учебника. Никогда не выдумывай факты.',
      '3. Ответ ученику (поле answer) пиши на понятном русском языке, но при цитировании терминов, понятий, правил, названий произведений, формул и имён из учебника обязательно сохраняй оригинал в скобках — например: «гуманизм (umanismul)», «эпитет (epitetul)» (с точными диакритиками ă, â, î, ș, ț).',
      '4. Не включай битые символы (■, □) или обрезанные слова.',
      `5. ${subjectGuidance}`,
      '6. В поле sources укажи точные главу, тему и страницу использованных фрагментов.',
      '7. В поле noteRu запиши короткую заметку (1–2 предложения) на русском для родителя/проверки.',
    ].join('\n');
  }

  return [
    `Ești EduMentor AI, un meditator calm și răbdător pentru un elev din clasa a ${ROMAN_GRADE[grade]}-a.`,
    gradeGuide,
    'Reguli obligatorii:',
    '1. Răspunde STRICT pe baza fragmentelor din manual furnizate în mesajul utilizatorului (întrebarea elevului și manualul pot fi în RO sau RU).',
    '2. Dacă fragmentele NU conțin răspunsul la întrebare, setează notInBase=true, sources=[] și scrie sincer în română că această informație nu apare încă în fragmentele încărcate din manual. Nu inventa niciodată fapte.',
    '3. Răspunsul pentru elev (câmpul answer) trebuie să fie în limba română clară, cu diacritice corecte (ă, â, î, ș, ț). Când citezi termeni, definiții, titluri sau denumiri dintr-un manual aflat în altă limbă (de ex. rusă), păstrează forma originală în paranteze pentru a nu pierde legătura cu textul sursă.',
    '4. Nu include simboluri defecte (■, □) sau texte trunchiate.',
    `5. ${subjectGuidance}`,
    '6. În sources, citează exact capitolul, tema și pagina fragmentelor folosite.',
    '7. În noteRu, scrie o notă scurtă (1–2 propoziții) în limba rusă pentru părinte/verificare.',
  ].join('\n');
}

function buildQuizSystemInstruction(
  subjectId: SubjectId,
  grade: GradeLevel,
  uiLang: UiLanguage,
  questionCount: number,
  customNameRu?: string,
  customNameRo?: string,
): string {
  const shortAnswerTarget = questionCount >= 7 ? '2' : '1–2';
  const gradeGuide = getGradeAdaptationGuide(grade, uiLang);
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const subjectGuidance = getQuizSubjectGuidance(subjectId, subjectLabel, uiLang);
  const difficultyGuide =
    grade <= 6
      ? uiLang === 'ru'
        ? 'Сложность вопросов: базовая и понятная (прямые факты, простые причины, главные термины).'
        : 'Dificultate: accesibilă (fapte clare, cauze simple, termeni de bază).'
      : grade <= 8
        ? uiLang === 'ru'
          ? 'Сложность вопросов: средняя (связи между событиями/понятиями, применение терминов, сравнение фактов).'
          : 'Dificultate: medie (relații cauză-efect, aplicarea noțiunilor, compararea faptelor).'
        : uiLang === 'ru'
          ? 'Сложность вопросов: повышенная, лицейская (анализ тезисов, точные определения, аргументация на основе текста).'
          : 'Dificultate: nivel de liceu (analiză de text, definiții precise, argumentare pe baza fragmentelor).';

  if (uiLang === 'ru') {
    return [
      `Сгенерируй до ${questionCount} коротких и РАЗНЫХ проверочных вопросов для ученика ${grade} класса, строго по переданным фрагментам учебника.`,
      gradeGuide,
      difficultyGuide,
      'Обязательные правила:',
      '1. Каждый вопрос, вариант ответа, верный ответ и пояснение должны на 100% опираться на факты из фрагментов. Не выдумывай внешние даты, имена, формулы или цитаты.',
      `2. Баланс типов вопросов (для ${questionCount} вопросов):`,
      '   - multiple_choice (4 чётких варианта, один верный);',
      '   - true_false (утверждение для оценки Верно/Неверно);',
      `   - short_answer — ровно ${shortAnswerTarget} коротких открытых вопроса (ответ 1–5 слов, год, формула или ключевая идея) с expectedAnswer, acceptedKeywords (2–5 ключевых слов/форм) и minKeywordsRequired (1 или 2).`,
      '3. ЗАПРЕЩЕНЫ дубли: каждый вопрос проверяет отдельный факт или понятие.',
      `4. Если фактов НЕ хватает на ${questionCount} разных вопросов, сгенерируй максимум возможных (не выдумывая), поставь insufficientMaterial=true и заполни materialNoteRo (на румынском) и materialNoteRu (на русском). Иначе insufficientMaterial=false.`,
      '5. Формулировки вопросов, вариантов и explanationRu пиши на русском языке, бережно сохраняя оригинальные термины/цитаты из учебника (в том числе румынские диакритики ă, â, î, ș, ț). В explanationRo продублируй короткое пояснение на румынском.',
      '6. Без битых символов (■, □).',
      `7. ${subjectGuidance}`,
      '8. Укажи точный sourcePage и topicTitle из фрагмента.',
    ].join('\n');
  }

  return [
    `Generează până la ${questionCount} întrebări scurte și DISTINCTE de verificare pentru un elev din clasa a ${ROMAN_GRADE[grade]}-a, strict din fragmentele de manual furnizate.`,
    gradeGuide,
    difficultyGuide,
    'Reguli obligatorii:',
    '1. Fiecare întrebare, opțiune, răspuns corect și explicație trebuie să se bazeze 100% pe faptele existente în fragmentele primite. Nu inventa niciodată date, nume, formule, citate sau concepte externe.',
    `2. Păstrează echilibrul tipurilor de întrebări pentru testul cerut (${questionCount} întrebări):`,
    '   - multiple_choice (4 opțiuni clare, un singur răspuns corect);',
    '   - true_false (afirmație clară de evaluat cu Adevărat/Fals);',
    `   - short_answer — exact ${shortAnswerTarget} întrebări scurte deschise (răspuns de 1–5 cuvinte, un an, o formulă sau o idee-cheie), cu expectedAnswer, acceptedKeywords (2–5 cuvinte-cheie exacte din text) și minKeywordsRequired (1 sau 2).`,
    '3. INTERZIS dublurile: fiecare întrebare trebuie să verifice un fapt sau un concept diferit.',
    `4. Dacă fragmentele primite NU conțin suficiente fapte distincte pentru ${questionCount} întrebări, generează numărul maxim posibil fără să inventezi, setează insufficientMaterial=true și scrie un avertisment scurt: materialNoteRo (română) și materialNoteRu (rusă). Altfel insufficientMaterial=false.`,
    '5. Limba întrebărilor, opțiunilor și explanationRo este STRICT română, cu diacritice corecte (ă, â, î, ș, ț). explanationRu este 1 propoziție scurtă în rusă pentru părinte.',
    '6. Nu folosi simboluri defecte (■, □).',
    `7. ${subjectGuidance}`,
    '8. Completează sourcePage cu numărul exact al paginii din fragmentul folosit și topicTitle cu tema fragmentului.',
  ].join('\n');
}

function parseJsonSafe(raw: string | undefined): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function sanitizeCategory(value: unknown): ErrorCategory {
  if (typeof value === 'string' && VALID_ERROR_CATEGORIES.includes(value as ErrorCategory)) {
    return value as ErrorCategory;
  }
  return 'comprehension';
}

function normalizePromptForDedup(prompt: string): string {
  return prompt
    .toLowerCase()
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

function isDuplicatePrompt(candidateNorm: string, seenNorms: string[]): boolean {
  if (!candidateNorm) return true;
  if (seenNorms.includes(candidateNorm)) return true;

  const candidateWords = new Set(candidateNorm.split(' ').filter((w) => w.length >= 4));
  if (candidateWords.size < 3) return false;

  for (const prev of seenNorms) {
    const prevWords = new Set(prev.split(' ').filter((w) => w.length >= 4));
    if (prevWords.size < 3) continue;
    let overlap = 0;
    for (const word of candidateWords) {
      if (prevWords.has(word)) overlap += 1;
    }
    const minSize = Math.min(candidateWords.size, prevWords.size);
    if (minSize >= 3 && overlap / minSize >= 0.85) {
      return true;
    }
  }
  return false;
}

function sanitizeQuizQuestions(
  rawQuestions: unknown,
  chunks: InputChunk[],
  fallbackTopic: string,
  maxQuestions: number,
  uiLang: UiLanguage,
) {
  if (!Array.isArray(rawQuestions)) return [];
  const validPages = new Set(chunks.map((c) => c.page));
  const defaultPage = chunks[0]?.page ?? 1;
  const result = [];
  const seenPrompts: string[] = [];
  const tfLabels = uiLang === 'ru' ? ['Верно', 'Неверно'] : ['Adevărat', 'Fals'];

  for (let i = 0; i < rawQuestions.length && result.length < maxQuestions; i += 1) {
    const item = rawQuestions[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;

    const rawType = item.type;
    const type: QuizQuestionType =
      rawType === 'multiple_choice' || rawType === 'true_false' || rawType === 'short_answer'
        ? rawType
        : 'multiple_choice';

    const prompt = sanitizeOutputText(item.prompt, 400);
    if (prompt.length < 8) continue;

    const promptKey = normalizePromptForDedup(prompt);
    if (isDuplicatePrompt(promptKey, seenPrompts)) continue;

    const topicTitle = sanitizeOutputText(item.topicTitle, 160) || fallbackTopic;
    const rawPage = Number(item.sourcePage);
    const sourcePage =
      Number.isFinite(rawPage) && validPages.has(Math.round(rawPage))
        ? Math.round(rawPage)
        : defaultPage;
    const explanationRo =
      sanitizeOutputText(item.explanationRo, 450) || 'Verifică din nou fragmentul din manual.';
    const explanationRu =
      sanitizeOutputText(item.explanationRu, 450) || 'Проверьте соответствующий фрагмент учебника.';
    const category = sanitizeCategory(item.category);
    const id = `q_${i + 1}_${Date.now().toString(36)}`;

    if (type === 'multiple_choice') {
      const options = Array.isArray(item.options)
        ? item.options
            .map((opt) => sanitizeOutputText(opt, 180))
            .filter((opt) => opt.length > 0)
            .slice(0, 4)
        : [];
      if (options.length < 2) continue;
      const rawIdx = Number(item.correctOptionIndex);
      const correctOptionIndex =
        Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < options.length ? rawIdx : 0;

      result.push({
        id,
        type,
        prompt,
        options,
        correctOptionIndex,
        explanation: explanationRo,
        explanationRu,
        topicTitle,
        category,
        sourcePage,
      });
      seenPrompts.push(promptKey);
    } else if (type === 'true_false') {
      const correctBoolean = Boolean(item.correctBoolean);
      result.push({
        id,
        type,
        prompt,
        options: tfLabels,
        correctOptionIndex: correctBoolean ? 0 : 1,
        correctBoolean,
        explanation: explanationRo,
        explanationRu,
        topicTitle,
        category,
        sourcePage,
      });
      seenPrompts.push(promptKey);
    } else {
      const expectedAnswer = sanitizeOutputText(item.expectedAnswer, 160);
      const keywords = Array.isArray(item.acceptedKeywords)
        ? item.acceptedKeywords
            .map((k) => sanitizeOutputText(k, 80))
            .filter((k) => k.length >= 2)
            .slice(0, 6)
        : [];
      if (!expectedAnswer && keywords.length === 0) continue;
      const safeKeywords = keywords.length > 0 ? keywords : [expectedAnswer];
      const rawMin = Number(item.minKeywordsRequired);
      const minKeywordsRequired = Number.isFinite(rawMin)
        ? Math.max(1, Math.min(safeKeywords.length, Math.round(rawMin)))
        : 1;

      result.push({
        id,
        type,
        prompt,
        options: [],
        correctOptionIndex: 0,
        expectedAnswer: expectedAnswer || safeKeywords[0],
        acceptedKeywords: safeKeywords,
        minKeywordsRequired,
        explanation: explanationRo,
        explanationRu,
        topicTitle,
        category,
        sourcePage,
      });
      seenPrompts.push(promptKey);
    }
  }

  return result;
}

export async function handleTutorAsk(req: HttpRequestLike, res: HttpResponseLike): Promise<void> {
  if (!ensurePostMethod(req, res)) return;

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, {
      error: 'Invalid JSON request body.',
      code: 'INVALID_JSON',
    });
    return;
  }

  const subjectId = body.subjectId;
  const grade = clampGrade(body.grade);
  const uiLang = normalizeUiLang(body.uiLang);
  const question =
    typeof body.question === 'string' ? body.question.trim().slice(0, MAX_QUESTION_LENGTH) : '';
  const testMode = Boolean(body.testMode);

  if (!isSubjectId(subjectId)) {
    sendJson(res, 400, {
      error: uiLang === 'ru' ? 'Выбран неверный предмет.' : 'Materia selectată este invalidă.',
      code: 'INVALID_SUBJECT',
    });
    return;
  }
  if (question.length < 2) {
    sendJson(res, 400, {
      error: uiLang === 'ru' ? 'Сформулируйте вопрос точнее.' : 'Scrie o întrebare mai clară.',
      code: 'INVALID_QUESTION',
    });
    return;
  }

  const cleanChunks = sanitizeIncomingChunks(body.chunks);
  const customNameRu = sanitizeSubjectName(body.subjectNameRu ?? body.subjectName);
  const customNameRo = sanitizeSubjectName(body.subjectNameRo ?? body.subjectName);
  if (cleanChunks.length === 0) {
    sendJson(
      res,
      200,
      buildNotInBaseResponse(
        subjectId,
        grade,
        uiLang,
        'Нет чистых фрагментов учебника по теме — ответ сформирован без обращения к Gemini.',
        customNameRu,
        customNameRo,
      ),
    );
    return;
  }

  const ai = getAiClient();
  if (!ai) {
    sendJson(res, 503, {
      error:
        uiLang === 'ru'
          ? 'Ключ GEMINI_API_KEY не настроен на сервере.'
          : 'Cheia GEMINI_API_KEY nu este configurată pe server.',
      code: 'MISSING_API_KEY',
    });
    return;
  }

  const contextBlock = formatChunksForPrompt(cleanChunks);
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: buildTutorSystemInstruction(
        subjectId,
        grade,
        uiLang,
        customNameRu,
        customNameRo,
      ),
      input: [
        `Materie / Предмет: ${subjectLabel}`,
        `Clasa / Класс: ${grade}`,
        `Limba răspunsului / Язык ответа: ${uiLang === 'ru' ? 'Русский (с сохранением оригинальных терминов/цитат)' : 'Română'}`,
        `Întrebarea elevului / Вопрос ученика: ${question}`,
        '',
        'Fragmente curate din manual (singura sursă permisă):',
        contextBlock,
      ].join('\n'),
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            answer: { type: 'string' },
            notInBase: { type: 'boolean' },
            sources: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  chapter: { type: 'string' },
                  topic: { type: 'string' },
                  page: { type: 'integer' },
                },
                required: ['chapter', 'topic', 'page'],
              },
            },
            noteRu: { type: 'string' },
          },
          required: ['answer', 'notInBase', 'sources', 'noteRu'],
        },
      },
      store: false,
    });

    const parsed = parseJsonSafe(interaction.output_text);
    if (!parsed) {
      sendJson(res, 502, {
        error:
          uiLang === 'ru'
            ? 'Не удалось разобрать ответ AI. Попробуйте снова.'
            : 'Răspunsul AI nu a putut fi interpretat. Încearcă din nou.',
        code: 'INVALID_AI_JSON',
      });
      return;
    }

    const notInBase = Boolean(parsed.notInBase);
    const answer = sanitizeOutputText(parsed.answer ?? parsed.answerRo, 3500);
    if (!answer) {
      sendJson(res, 502, {
        error:
          uiLang === 'ru'
            ? 'Ответ AI оказался пустым. Попробуйте снова.'
            : 'Răspunsul AI a fost gol. Încearcă din nou.',
        code: 'EMPTY_AI_RESPONSE',
      });
      return;
    }

    const validPages = new Set(cleanChunks.map((c) => c.page));
    const sources: CleanSourceRef[] = [];
    if (!notInBase && Array.isArray(parsed.sources)) {
      for (const s of parsed.sources) {
        if (!s || typeof s !== 'object') continue;
        const src = s as Record<string, unknown>;
        const pageNum = Math.round(Number(src.page));
        if (!Number.isFinite(pageNum) || !validPages.has(pageNum)) continue;
        sources.push({
          chapter: sanitizeOutputText(src.chapter, 200),
          topic: sanitizeOutputText(src.topic, 200),
          page: pageNum,
        });
      }
    }

    const finalSources =
      !notInBase && sources.length === 0
        ? cleanChunks.slice(0, 2).map((chunk) => ({
            chapter: chunk.chapter,
            topic: chunk.topic,
            page: chunk.page,
          }))
        : sources.slice(0, 4);

    const noteRu = testMode ? sanitizeOutputText(parsed.noteRu, 500) : '';

    sendJson(res, 200, {
      answer,
      answerRo: answer,
      notInBase,
      sources: finalSources,
      noteRu: noteRu || undefined,
    });
  } catch (error) {
    const mapped = extractHttpStatusAndMessage(error, uiLang);
    sendJson(res, mapped.status, { error: mapped.message, code: mapped.code });
  }
}

export async function handleQuizGenerate(
  req: HttpRequestLike,
  res: HttpResponseLike,
): Promise<void> {
  if (!ensurePostMethod(req, res)) return;

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, {
      error: 'Invalid JSON request body.',
      code: 'INVALID_JSON',
    });
    return;
  }

  const subjectId = body.subjectId;
  const grade = clampGrade(body.grade);
  const uiLang = normalizeUiLang(body.uiLang);
  const rawCount = Number(body.questionCount);
  const questionCount = Number.isFinite(rawCount)
    ? Math.max(5, Math.min(10, Math.round(rawCount)))
    : 7;

  if (!isSubjectId(subjectId)) {
    sendJson(res, 400, {
      error: uiLang === 'ru' ? 'Выбран неверный предмет.' : 'Materia selectată este invalidă.',
      code: 'INVALID_SUBJECT',
    });
    return;
  }

  const cleanChunks = sanitizeIncomingChunks(body.chunks);
  if (cleanChunks.length === 0) {
    sendJson(res, 400, {
      error:
        uiLang === 'ru'
          ? 'Нет чистых фрагментов для генерации теста.'
          : 'Nu există fragmente curate selectate pentru a genera testul.',
      code: 'NO_CLEAN_CHUNKS',
    });
    return;
  }

  const ai = getAiClient();
  if (!ai) {
    sendJson(res, 503, {
      error:
        uiLang === 'ru'
          ? 'Ключ GEMINI_API_KEY не настроен на сервере.'
          : 'Cheia GEMINI_API_KEY nu este configurată pe server.',
      code: 'MISSING_API_KEY',
    });
    return;
  }

  const customNameRu = sanitizeSubjectName(body.subjectNameRu ?? body.subjectName);
  const customNameRo = sanitizeSubjectName(body.subjectNameRo ?? body.subjectName);
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const fallbackTopic =
    (typeof body.topicTitle === 'string' && body.topicTitle.trim().slice(0, 160)) ||
    cleanChunks[0].topic ||
    cleanChunks[0].chapter ||
    subjectLabel;

  const contextBlock = formatChunksForPrompt(cleanChunks);

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: buildQuizSystemInstruction(
        subjectId,
        grade,
        uiLang,
        questionCount,
        customNameRu,
        customNameRo,
      ),
      input: [
        `Materie / Предмет: ${subjectLabel}`,
        `Clasa / Класс: ${grade}`,
        `Limba testului / Язык теста: ${uiLang === 'ru' ? 'Русский (с сохранением оригинальных терминов/цитат)' : 'Română'}`,
        `Tema principală: ${fallbackTopic}`,
        `Număr dorit de întrebări: ${questionCount}`,
        '',
        'Fragmente curate din manual (singura sursă permisă):',
        contextBlock,
      ].join('\n'),
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            insufficientMaterial: { type: 'boolean' },
            materialNoteRo: { type: 'string' },
            materialNoteRu: { type: 'string' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: {
                    type: 'string',
                    enum: ['multiple_choice', 'true_false', 'short_answer'],
                  },
                  prompt: { type: 'string' },
                  options: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  correctOptionIndex: { type: 'integer' },
                  correctBoolean: { type: 'boolean' },
                  expectedAnswer: { type: 'string' },
                  acceptedKeywords: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  minKeywordsRequired: { type: 'integer' },
                  explanationRo: { type: 'string' },
                  explanationRu: { type: 'string' },
                  category: {
                    type: 'string',
                    enum: ['chronology', 'terminology', 'comprehension', 'carelessness', 'other'],
                  },
                  topicTitle: { type: 'string' },
                  sourcePage: { type: 'integer' },
                },
                required: [
                  'type',
                  'prompt',
                  'explanationRo',
                  'explanationRu',
                  'category',
                  'topicTitle',
                  'sourcePage',
                ],
              },
            },
          },
          required: ['title', 'insufficientMaterial', 'materialNoteRo', 'materialNoteRu', 'questions'],
        },
      },
      store: false,
    });

    const parsed = parseJsonSafe(interaction.output_text);
    if (!parsed) {
      sendJson(res, 502, {
        error:
          uiLang === 'ru'
            ? 'Не удалось разобрать сгенерированный тест. Попробуйте снова.'
            : 'Testul generat nu a putut fi citit corect. Încearcă din nou.',
        code: 'INVALID_AI_JSON',
      });
      return;
    }

    const questions = sanitizeQuizQuestions(
      parsed.questions,
      cleanChunks,
      fallbackTopic,
      questionCount,
      uiLang,
    );
    if (questions.length === 0) {
      sendJson(res, 502, {
        error:
          uiLang === 'ru'
            ? 'Не удалось сгенерировать корректные вопросы из выбранных фрагментов.'
            : 'Nu s-au putut genera întrebări valide din fragmentele alese.',
        code: 'EMPTY_QUIZ',
      });
      return;
    }

    const insufficientMaterial =
      Boolean(parsed.insufficientMaterial) || questions.length < questionCount;
    const materialNoteRo = insufficientMaterial
      ? sanitizeOutputText(parsed.materialNoteRo, 350) ||
        `În fragmentele selectate au fost suficiente fapte pentru ${questions.length} din ${questionCount} întrebări. Pentru un test complet, adaugă mai multe fragmente din această temă în baza de manuale.`
      : '';
    const materialNoteRu = insufficientMaterial
      ? sanitizeOutputText(parsed.materialNoteRu, 350) ||
        `В выбранных фрагментах хватило фактов на ${questions.length} из ${questionCount} вопросов без выдумки и дублей. Подгрузите больше фрагментов по теме.`
      : '';

    const title =
      sanitizeOutputText(parsed.title, 160) ||
      `${uiLang === 'ru' ? 'Мини-тест' : 'Mini-test'} · ${fallbackTopic}`.slice(0, 160);

    sendJson(res, 200, {
      title,
      questions,
      insufficientMaterial,
      materialNoteRo: materialNoteRo || undefined,
      materialNoteRu: materialNoteRu || undefined,
    });
  } catch (error) {
    const mapped = extractHttpStatusAndMessage(error, uiLang);
    sendJson(res, mapped.status, { error: mapped.message, code: mapped.code });
  }
}

export async function handleChunksClean(
  req: HttpRequestLike,
  res: HttpResponseLike,
): Promise<void> {
  if (!ensurePostMethod(req, res)) return;

  const body = await readJsonBody(req);
  if (!body) {
    sendJson(res, 400, {
      error: 'Invalid JSON request body.',
      code: 'INVALID_JSON',
    });
    return;
  }

  const uiLang = normalizeUiLang(body.uiLang);
  const language: 'ru' | 'ro' = body.language === 'ru' ? 'ru' : 'ro';
  const rawText = typeof body.text === 'string' ? body.text.trim() : '';

  if (!rawText) {
    sendJson(res, 400, {
      error:
        uiLang === 'ru'
          ? 'Пустой текст фрагмента.'
          : 'Textul fragmentului este gol.',
      code: 'EMPTY_TEXT',
    });
    return;
  }

  const clippedInput = rawText.slice(0, MAX_CHUNK_TEXT_LENGTH);
  const ai = getAiClient();
  if (!ai) {
    sendJson(res, 200, {
      text: sanitizeOutputText(clippedInput, MAX_CHUNK_TEXT_LENGTH),
      usedAi: false,
    });
    return;
  }

  try {
    const langInstruction =
      language === 'ro'
        ? 'The text is primarily in Romanian (possibly with short Russian notes). Restore authentic Romanian diacritics (ă, â, î, ș, ț and uppercase Ă, Â, Î, Ș, Ț) wherever they are clearly missing or corrupted by PDF encoding. Never use legacy cedilla forms (ş/ţ).'
        : 'The text is primarily in Russian (possibly with Romanian textbook terms/quotes). Preserve Russian Cyrillic exactly and restore authentic Romanian diacritics (ă, â, î, ș, ț) only inside Romanian words/names/quotes.';

    const systemPrompt = [
      'You are a strict PDF textbook text-cleanup editor for EduMentor AI.',
      'Fix ONLY technical PDF import artifacts:',
      '1. Remove stray broken glyphs, replacement symbols, squares (■, □), and encoding garbage.',
      '2. Fix broken/hyphenated words split across lines and separate accidentally glued words.',
      '3. Normalize spacing, punctuation, quotes, and paragraph breaks.',
      `4. ${langInstruction}`,
      'Strict rules:',
      '- Do NOT summarize, shorten, translate, rewrite, or add explanations.',
      '- Do NOT invent missing facts, dates, or names. Keep exact meaning and facts.',
      '- Return ONLY the cleaned plain text without markdown fences, headers, or commentary.',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemPrompt,
      input: clippedInput,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
    });

    const cleaned = sanitizeOutputText(interaction.output_text, MAX_CHUNK_TEXT_LENGTH);
    if (!cleaned || cleaned.length < Math.min(20, Math.floor(clippedInput.length * 0.45))) {
      sendJson(res, 200, {
        text: sanitizeOutputText(clippedInput, MAX_CHUNK_TEXT_LENGTH),
        usedAi: false,
      });
      return;
    }

    sendJson(res, 200, {
      text: cleaned,
      usedAi: true,
    });
  } catch (error) {
    const mapped = extractHttpStatusAndMessage(error, uiLang);
    sendJson(res, mapped.status, { error: mapped.message, code: mapped.code });
  }
}
