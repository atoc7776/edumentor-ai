import type { IncomingMessage } from 'node:http';
import { GoogleGenAI } from '@google/genai';
import {
  detectTopicGradeMismatch,
  ensureMismatchPrefixInAnswer,
  sanitizeAiCurriculumAlignment,
  type CurriculumAlignment,
  type QuizCurriculumScope,
} from '../src/shared/curriculumAlignment.ts';
import {
  resolveStudentGender,
  type StudentGender,
} from '../src/shared/studentGender.ts';

export type SubjectId = string;
export type UiLanguage = 'ru' | 'ro';
export type GradeLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type AgeGroup = '1-4' | '5-8' | '9-12';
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

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
const MAX_CHUNKS_PER_REQUEST = 6;
const MAX_CHUNK_TEXT_LENGTH = 9000;
const MAX_SNIPPET_LENGTH = 8000;
const MAX_TOPIC_LENGTH = 200;
const MAX_QUESTION_LENGTH = 600;
const MAX_IMAGE_BASE64_LENGTH = 5_500_000;
const MAX_BODY_BYTES = 6_200_000;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BROKEN_GLYPH_RE = /[\uFFFD\u25A0-\u25FF\uE000-\uF8FF]/g;
const QUESTION_GARBAGE_RE = /\?(?:\s*\?){2,}/;
const MIN_GEMINI_GAP_MS = 650;
const MAX_GEMINI_RETRIES = 2;

let lastGeminiCallMs = 0;
let geminiQueue: Promise<void> = Promise.resolve();

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error: unknown): boolean {
  const errObj = error as { status?: number; code?: string | number; message?: string } | null;
  const rawMessage = errObj?.message ?? '';
  const lowerMessage = rawMessage.toLowerCase();
  const statusCandidate = Number(errObj?.status ?? errObj?.code);
  return (
    statusCandidate === 429 ||
    lowerMessage.includes('quota') ||
    lowerMessage.includes('resource_exhausted') ||
    rawMessage.includes('429')
  );
}

async function callGeminiWithBackoff<T>(fn: () => Promise<T>): Promise<T> {
  const runTask = async (): Promise<T> => {
    const elapsed = Date.now() - lastGeminiCallMs;
    if (elapsed < MIN_GEMINI_GAP_MS) {
      await delayMs(MIN_GEMINI_GAP_MS - elapsed);
    }
    let attempt = 0;
    while (true) {
      lastGeminiCallMs = Date.now();
      try {
        return await fn();
      } catch (error) {
        if (!isRateLimitError(error) || attempt >= MAX_GEMINI_RETRIES) {
          throw error;
        }
        const waitMs = 2_500 * Math.pow(2, attempt) + Math.floor(Math.random() * 400);
        attempt += 1;
        await delayMs(waitMs);
      }
    }
  };

  const resultPromise = geminiQueue.then(runTask, runTask);
  geminiQueue = resultPromise.then(
    () => undefined,
    () => undefined,
  );
  return resultPromise;
}

const ROMAN_GRADE: Record<GradeLevel, string> = {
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

const STANDARD_SUBJECT_LABELS: Record<string, { ru: string; ro: string }> = {
  istorie: { ru: 'История', ro: 'Istorie' },
  limba_romana: { ru: 'Румынский язык и литература', ro: 'Limba și literatura română' },
  limba_rusa: { ru: 'Русский язык', ro: 'Limba rusă' },
  matematica: { ru: 'Математика', ro: 'Matematică' },
  geografia: { ru: 'География', ro: 'Geografie' },
  biologia: { ru: 'Биология', ro: 'Biologie' },
  informatica: { ru: 'Информатика', ro: 'Informatică' },
  fizica: { ru: 'Физика', ro: 'Fizică' },
  chimia: { ru: 'Химия', ro: 'Chimie' },
  limba_engleza: { ru: 'Английский язык', ro: 'Limba engleză' },
  limba_franceza: { ru: 'Французский язык', ro: 'Limba franceză' },
  stiinte: { ru: 'Познание мира', ro: 'Științe' },
  educatie_digitala: { ru: 'Цифровое образование', ro: 'Educația digitală' },
  educatie_plastica: { ru: 'Изобразительное искусство', ro: 'Educația plastică' },
  educatie_muzicala: { ru: 'Музыка', ro: 'Educația muzicală' },
  educatie_fizica: { ru: 'Физкультура', ro: 'Educația fizică' },
  educatie_civica: { ru: 'Обществознание', ro: 'Educație pentru societate' },
  other: { ru: 'Другое', ro: 'Altele' },
};

const PHOTO_DETECTABLE_SUBJECT_IDS = [
  'istorie',
  'limba_romana',
  'limba_rusa',
  'matematica',
  'stiinte',
  'educatie_digitala',
  'educatie_plastica',
  'educatie_muzicala',
  'educatie_fizica',
  'educatie_civica',
  'geografia',
  'biologia',
  'informatica',
  'fizica',
  'chimia',
  'limba_engleza',
  'limba_franceza',
  'other',
] as const;

interface PhotoSubjectAlignment {
  detectedSubjectId: string;
  labelRu: string;
  labelRo: string;
  noteRu: string;
  noteRo: string;
}

function sanitizePhotoSubjectAlignment(
  raw: unknown,
  currentSubjectId: SubjectId,
  hasImage: boolean,
): PhotoSubjectAlignment | undefined {
  if (!hasImage || !raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const detected =
    typeof obj.detectedSubjectId === 'string' ? obj.detectedSubjectId.trim() : '';
  if (!detected || detected === currentSubjectId || detected === 'other') return undefined;
  const labels = STANDARD_SUBJECT_LABELS[detected];
  if (!labels) return undefined;
  if (obj.isDifferentSubject === false) return undefined;

  const fallbackRu = `Похоже, это фото по предмету «${labels.ru}». Задача разобрана по изображению.`;
  const fallbackRo = `Se pare că fotografia este la «${labels.ro}». Exercițiul a fost rezolvat după imagine.`;
  const noteRu = sanitizeOutputText(obj.noteRu, 260) || fallbackRu;
  const noteRo = sanitizeOutputText(obj.noteRo, 260) || fallbackRo;

  return {
    detectedSubjectId: detected,
    labelRu: labels.ru,
    labelRo: labels.ro,
    noteRu,
    noteRo,
  };
}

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
  if (Number.isFinite(num) && num >= 1 && num <= 12) {
    return num as GradeLevel;
  }
  return 6;
}

function resolveAgeGroup(grade: GradeLevel, raw?: unknown): AgeGroup {
  if (grade <= 4) return '1-4';
  if (grade <= 8) return '5-8';
  if (grade >= 9) return '9-12';
  if (raw === '1-4' || raw === '5-8' || raw === '9-12') return raw;
  return '5-8';
}

function getAgeGroupMiniCheckGuide(ageGroup: AgeGroup, lang: UiLanguage): string {
  if (lang === 'ru') {
    const strictEnd =
      ' Не вводи «призрачную» мини-проверку: НИКОГДА не пиши «теперь попробуй ответить на мини-проверку» или «давай проверим твоё понимание», если прямо в этом же сообщении нет конкретного вопроса. Если вопрос есть — он должен быть самым последним предложением и заканчиваться знаком вопроса «?».';
    if (ageGroup === '1-4') {
      return `Мини-проверка (1–4 кл.): задавай в конце 1 очень короткий и простой вопрос в дружелюбном тоне, который легко понять с первого раза и на который можно ответить одним словом, числом или короткой фразой.${strictEnd}`;
    }
    if (ageGroup === '5-8') {
      return `Мини-проверка (5–8 кл.): задавай 1 живой вопрос на понимание связи «почему → что получилось». Если ребёнок ошибается, мягко подскажи направление вместо сухого «неверно».${strictEnd}`;
    }
    return `Мини-проверка (9–12 кл.): задавай 1 точный вопрос в формате теста/экзамена на логику, аргумент или ключевую формулировку без воды.${strictEnd}`;
  }
  const strictEndRo =
    ' Nu introduce o mini-verificare „fantomă”: NU scrie niciodată „încearcă să răspunzi la mini-verificare” sau „hai să verificăm înțelegerea” dacă în același mesaj nu există direct o întrebare concretă. Dacă pui o întrebare, ea trebuie să fie ultima propoziție și să se termine cu semnul întrebării „?”.';
  if (ageGroup === '1-4') {
    return `Mini-verificare (cl. I–IV): pune la final o singură întrebare foarte scurtă și simplă, prietenoasă, la care elevul poate răspunde cu un cuvânt, un număr sau o propoziție scurtă.${strictEndRo}`;
  }
  if (ageGroup === '5-8') {
    return `Mini-verificare (cl. V–VIII): pune o întrebare firească de tip „de ce → ce a rezultat”. Dacă elevul greșește, oferă un indiciu blând în loc de un sec „greșit”.${strictEndRo}`;
  }
  return `Mini-verificare (cl. IX–XII): pune o întrebare concisă în stil de test/examen, axată pe logică, argumentare sau formulare exactă, fără umplutură.${strictEndRo}`;
}

function buildPhotoAnalysisRules(
  subjectLabel: string,
  uiLang: UiLanguage,
): string {
  if (uiLang === 'ru') {
    return [
      'ТОЧНЫЙ РАЗБОР ФОТО СТРАНИЦЫ (ОБЯЗАТЕЛЬНО):',
      '- ШАГ 1 (СНАЧАЛА ВЫПИШИ УСЛОВИЕ): начни основной разбор с короткого блока «Условие на фото:», куда дословно выпиши ВСЕ числа, знаки, формулы, условия и графические подсказки с картинки (включая кружочки или рамки со знаками «+» и «−» рядом с примерами, звёздочки «*», пропуски, стрелки, знаки «<», «>», «=»).',
      '- ШАГ 2 (РЕШЕНИЕ И ПРОВЕРКА): только ПОСЛЕ выписывания условия переходи к решению и проверке ответа. НЕ подменяй условие задачи и НЕ спорь с учебником: если в примере уже стоит знак сравнения (например, «84 * 31 < 84»), нельзя додумывать, что там сложение, и называть запись ошибкой — подбери такую операцию вместо «*», чтобы неравенство стало верным (здесь: 84 − 31 < 84, так как 53 < 84).',
      '- Перед отправкой ответа обязательно мысленно перепроверь всю арифметику и каждое неравенство/равенство.',
      `- КОНФЛИКТ ПРЕДМЕТА: определи предмет, к которому относится фото. Если фото явно относится к другому предмету, а сейчас выбран «${subjectLabel}», НЕ держи старый контекст «вслепую»: в самом начале кратко предупреди об этом, предложи переключиться на нужный предмет и всё равно выполни разбор строго по содержимому фото. Обязательно заполни поле photoSubjectCheck (detectedSubjectId, isDifferentSubject, noteRu, noteRo).`,
    ].join('\n');
  }
  return [
    'ANALIZĂ EXACTĂ A FOTOGRAFIEI (OBLIGATORIU):',
    '- PASUL 1 (TRANSCRIE ÎNTÂI ENUNȚUL): începe rezolvarea cu un bloc scurt «Enunțul din poză:», unde transcrii fidel TOATE cifrele, semnele, formulele, cerințele și indiciile tipărite pe imagine (inclusiv cerculețe sau căsuțe cu «+» și «−» lângă exercițiu, simboluri «*», spații libere, săgeți și semne «<», «>», «=»).',
    '- PASUL 2 (REZOLVARE ȘI VERIFICARE): abia DUPĂ transcrierea enunțului treci la rezolvare și verificarea răspunsului. NU modifica enunțul și NU contrazice manualul: dacă într-un exercițiu apare deja semnul de comparație (de ex., «84 * 31 < 84»), nu presupune că acolo este adunare și nu declara exercițiul greșit — alege operația potrivită în locul lui «*» ca inegalitatea să devină adevărată (aici: 84 − 31 < 84, deoarece 53 < 84).',
    '- Înainte de a răspunde, verifică mental toate calculele și fiecare egalitate/inegalitate.',
    `- CONFLICT DE MATERIE: identifică materia căreia îi aparține fotografia. Dacă imaginea aparține clar altei materii decât cea selectată acum («${subjectLabel}»), NU păstra orbește contextul vechi: avertizează scurt la început, sugerează trecerea la materia potrivită și rezolvă totuși exercițiul strict după imagine. Completează obligatoriu câmpul photoSubjectCheck (detectedSubjectId, isDifferentSubject, noteRu, noteRo).`,
  ].join('\n');
}

const GHOST_MINI_CHECK_LEAD_IN_RE =
  /(?:^|\n+)\s*(?:(?:а\s+)?теперь\s+попробуй\s+ответить\s+на\s+мини-?проверк\p{L}*|(?:давай|попробуем)\s+проверим\s+(?:тво[её]\s+понимание|как\s+ты\s+понял\p{L}*)|(?:короткая\s+|небольшая\s+)?мини-?проверка\s*:?|(?:și\s+)?acum\s+încearcă\s+să\s+răspunzi\s+la\s+mini-?verific\p{L}*|hai\s+să\s+verificăm\s+(?:cum\s+ai\s+înțeles|înțelegerea)|mini-?verificare\s*:?)[^\n?!]*[.!:—–-]*\s*$/iu;

function stripGhostMiniCheckLeadIn(answer: string): string {
  const trimmed = answer.trim();
  if (!trimmed) return trimmed;
  const endsWithQuestion = /\?[\s"'»”’)\]]*$/u.test(trimmed);
  if (endsWithQuestion) return trimmed;
  const cleaned = trimmed.replace(GHOST_MINI_CHECK_LEAD_IN_RE, '').trim();
  return cleaned || trimmed;
}

function normalizeUiLang(value: unknown): UiLanguage {
  return value === 'ru' ? 'ru' : 'ro';
}

function sanitizeSubjectName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').replace(BROKEN_GLYPH_RE, '').trim().slice(0, 100);
}

function sanitizeStudentName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').replace(BROKEN_GLYPH_RE, '').trim().slice(0, 60);
}

function getStudentGenderRule(
  gender: StudentGender,
  studentName: string,
  uiLang: UiLanguage,
): string {
  const nameNoteRu = studentName ? ` (ученик: ${studentName})` : '';
  const nameNoteRo = studentName ? ` (elev: ${studentName})` : '';
  if (uiLang === 'ru') {
    if (gender === 'female') {
      return `СОГЛАСОВАНИЕ ПО РОДУ${nameNoteRu}: обращайся к ученице СТРОГО в женском роде (например: «ты отлично справилась», «молодец, ты сама разобралась», «ты правильно поняла», «попробуй решить сама»). Никогда не используй мужской род по отношению к ученице.`;
    }
    if (gender === 'male') {
      return `СОГЛАСОВАНИЕ ПО РОДУ${nameNoteRu}: обращайся к ученику СТРОГО в мужском роде (например: «ты отлично справился», «молодец, ты сам разобрался», «ты правильно понял», «попробуй решить сам»). Никогда не используй женский род по отношению к ученику.`;
    }
    return `СОГЛАСОВАНИЕ ПО РОДУ${nameNoteRu}: пол ученика не указан. Используй ТОЛЬКО нейтральные формулировки без угадывания рода (например: «отличный ответ», «верно, получилось разобраться», «хороший ход мысли», «проверим вместе»). Не используй глаголы прошедшего времени в мужском или женском роде по отношению к ученику.`;
  }
  if (gender === 'female') {
    return `ACORD DE GEN${nameNoteRo}: adresează-te elevei STRICT la feminin (de exemplu: „ai reușit excelent”, „bravo, te-ai descurcat singură”, „ai fost foarte atentă”, „ești pregătită”). Nu folosi niciodată forme masculine când te adresezi elevei.`;
  }
  if (gender === 'male') {
    return `ACORD DE GEN${nameNoteRo}: adresează-te elevului STRICT la masculin (de exemplu: „ai reușit excelent”, „bravo, te-ai descurcat singur”, „ai fost foarte atent”, „ești pregătit”). Nu folosi niciodată forme feminine când te adresezi elevului.`;
  }
  return `ACORD DE GEN${nameNoteRo}: genul elevului nu este specificat. Folosește DOAR formulări neutre, fără a ghici genul (de exemplu: „răspuns excelent”, „ai rezolvat corect”, „idee foarte bună”, „hai să verificăm”). Evită adjectivele marcate ca „singur/singură” sau „atent/atentă”.`;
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

function getGradeAdaptationGuide(grade: GradeLevel, lang: UiLanguage, ageGroup?: AgeGroup): string {
  const resolved = ageGroup ?? resolveAgeGroup(grade);
  if (lang === 'ru') {
    if (resolved === '1-4') {
      return `Возрастная группа: 1–4 классы (сейчас ${grade} класс). Говори дружелюбно, простыми словами, с короткими предложениями и примерами из повседневной жизни (игрушки, магазин, двор, семья). Без канцелярита, без сложных терминов без пояснения и без сюсюканья. Мини-проверки делай короткими и понятными.`;
    }
    if (resolved === '5-8') {
      return `Возрастная группа: 5–8 классы (сейчас ${grade} класс). Живой разговорный тон без канцелярита и заумных фраз. Объясняй через понятные причинно-следственные связи («почему это произошло и к чему привело»). Если ученик ошибается или путается — мягко давай подсказку, а не сухой упрёк.`;
    }
    return `Возрастная группа: 9–12 классы (сейчас ${grade} класс). Уважительный, деловой и лаконичный тон без воды и поучений. Делай акцент на логике, аргументах, точных терминах и формулировках, которые реально встречаются на тестах и экзаменах (в том числе BAC).`;
  }
  if (resolved === '1-4') {
    return `Grupa de vârstă: clasele I–IV (clasa a ${ROMAN_GRADE[grade]}-a). Vorbește prietenos, cu cuvinte simple, propoziții scurte și exemple din viața de zi cu zi (jucării, magazin, curte, familie). Fără limbaj de lemn, fără termeni complicați neexplicați și fără ton infantil. Mini-verificările să fie scurte și ușor de înțeles.`;
  }
  if (resolved === '5-8') {
    return `Grupa de vârstă: clasele V–VIII (clasa a ${ROMAN_GRADE[grade]}-a). Ton viu, firesc, fără limbaj birocratic sau prețios. Explică limpede legăturile de cauză–efect („de ce s-a întâmplat și ce a urmat”). Dacă elevul greșește, oferă un indiciu prietenos, nu un reproș sec.`;
  }
  return `Grupa de vârstă: clasele IX–XII (clasa a ${ROMAN_GRADE[grade]}-a). Ton respectuos, clar și la obiect, fără umplutură. Pune accent pe logică, argumente, termeni preciși și formulări utile la teste și examene (inclusiv BAC).`;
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

interface SanitizedImageInput {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  data: string;
}

function sanitizeImageInput(body: Record<string, unknown>): SanitizedImageInput | null {
  const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  if (!rawBase64) return null;
  let mimeRaw = typeof body.imageMimeType === 'string' ? body.imageMimeType.trim().toLowerCase() : '';
  let data = rawBase64;
  const dataUrlMatch = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(rawBase64);
  if (dataUrlMatch) {
    mimeRaw = dataUrlMatch[1].toLowerCase();
    data = dataUrlMatch[2].replace(/\s+/g, '');
  } else {
    data = rawBase64.replace(/\s+/g, '');
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeRaw)) return null;
  if (data.length < 100 || data.length > MAX_IMAGE_BASE64_LENGTH) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(data)) return null;
  return {
    mimeType: mimeRaw as 'image/jpeg' | 'image/png' | 'image/webp',
    data,
  };
}

function sanitizeSnippet(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(BROKEN_GLYPH_RE, '').trim().slice(0, MAX_SNIPPET_LENGTH);
}

function sanitizeTopic(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').replace(BROKEN_GLYPH_RE, '').trim().slice(0, MAX_TOPIC_LENGTH);
}

function sanitizeHistory(raw: unknown): Array<{ role: 'student' | 'mentor'; content: string }> {
  if (!Array.isArray(raw)) return [];
  const list: Array<{ role: 'student' | 'mentor'; content: string }> = [];
  for (const item of raw.slice(-6)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const role = obj.role === 'mentor' ? 'mentor' : obj.role === 'student' ? 'student' : null;
    const content = typeof obj.content === 'string' ? obj.content.trim().slice(0, 1200) : '';
    if (!role || !content) continue;
    list.push({ role, content });
  }
  return list;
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
          ? `Выбранная модель AI (${GEMINI_MODEL}) не найдена на стороне сервиса.`
          : `Modelul AI selectat (${GEMINI_MODEL}) nu a fost găsit pe serverul AI.`,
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

function getStrictLanguageRule(uiLang: UiLanguage, kind: 'tutor' | 'quiz'): string {
  if (uiLang === 'ru') {
    const scope =
      kind === 'tutor'
        ? 'Отвечай исключительно на русском языке (включая само объяснение, примеры и вопрос мини-проверки).'
        : 'Пиши формулировки вопросов, варианты ответов, ожидаемые ответы и пояснения (explanationRu) исключительно на русском языке.';
    return [
      scope,
      'СТРОГИЙ ЗАПРЕТ СМЕШЕНИЯ ЯЗЫКОВ: Отвечай исключительно на языке интерфейса (RU или RO). Не добавляй переводы, глоссарии и слова в скобках на другом языке (запрещены вставки вроде «дубом (stejar)», «господарём (domnitor)», «гуманизм (umanismul)» и любая транслитерация в скобках).',
      'Для имён собственных, топонимов и исторических названий в русском режиме используй привычную русскую передачу кириллицей без румынской графики и диакритик, если иное явно не задано в вопросе самого ученика.',
    ].join(' ');
  }
  const scope =
    kind === 'tutor'
      ? 'Răspunde exclusiv în limba română corectă, cu diacritice (ă, â, î, ș, ț, Ă, Â, Î, Ș, Ț), inclusiv explicația, exemplele și mini-verificarea.'
      : 'Scrie întrebările, opțiunile, răspunsurile așteptate și explicațiile (explanationRo) exclusiv în limba română corectă, cu diacritice (ă, â, î, ș, ț).';
  return [
    scope,
    'INTERDICȚIE STRICTĂ DE AMESTEC AL LIMBILOR: Răspunde exclusiv în limba interfeței (RU sau RO). Nu adăuga traduceri, glosare și cuvinte în paranteze în altă limbă (fără inserții sau explicații în rusă în modul română).',
  ].join(' ');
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
      return `Для предмета ${subjectLabel}: опирайся строго на даты, события, исторические личности и термины из переданных фрагментов, излагая их по-русски без вставок и переводов в скобках на другом языке.`;
    }
    if (isLanguage) {
      return `Для предмета ${subjectLabel}: объясняй правила и задания понятно на русском языке; не вставляй лишние переводы и слова в скобках на другом языке, если ученик сам об этом не спросил.`;
    }
    if (isStem) {
      return `Для предмета ${subjectLabel}: точно сохраняй формулы, единицы измерения, обозначения, алгоритмы и шаги решения строго из переданных фрагментов. Объясняй логику шагов понятно и без пропусков на русском языке.`;
    }
    if (isNaturalOrGeo) {
      return `Для предмета ${subjectLabel}: чётко опирайся на понятия, процессы, классификации и природные объекты из переданных фрагментов учебника, используя только русский язык.`;
    }
    return `Для предмета ${subjectLabel}: строго опирайся на термины, определения, примеры и факты из переданных фрагментов учебника, излагая их исключительно на русском языке без слов в скобках на другом языке.`;
  }

  if (subjectId === 'istorie') {
    return `Pentru ${subjectLabel}: sprijină-te strict pe datele, evenimentele, personalitățile și termenii din fragmentele oferite, exclusiv în limba română.`;
  }
  if (isLanguage) {
    return `Pentru ${subjectLabel}: păstrează cu grijă toate diacriticele românești (ă, â, î, ș, ț), regulile și exemplele exclusiv în limba română.`;
  }
  if (isStem) {
    return `Pentru ${subjectLabel}: păstrează exact formulele, unitățile de măsură, algoritmii și pașii de rezolvare din fragmentele oferite. Explică fiecare etapă clar și logic în română.`;
  }
  if (isNaturalOrGeo) {
    return `Pentru ${subjectLabel}: sprijină-te clar pe conceptele, procesele, clasificările și termenii din fragmentele manualului, exclusiv în română.`;
  }
  return `Pentru ${subjectLabel}: bazează-te strict pe termenii, definițiile, exemplele și faptele din fragmentele oferite, exclusiv în limba română cu diacritice corecte (ă, â, î, ș, ț).`;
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
      return `Предмет ${subjectLabel}. Формулируй вопросы и пояснения строго на русском языке без лишних переводов и слов в скобках на другом языке. Используй категории: comprehension, terminology или carelessness.`;
    }
    if (isStem) {
      return `Предмет ${subjectLabel}. Проверяй формулы, определения, единицы измерения, шаги/алгоритмы строго по фрагментам. Используй категории: terminology, comprehension, carelessness или other.`;
    }
    return `Предмет ${subjectLabel}. Пиши строго на русском языке без слов в скобках на другом языке. Используй категории: terminology, comprehension, carelessness или other.`;
  }

  if (subjectId === 'istorie') {
    return `Materia ${subjectLabel}. Folosește categorii potrivite: chronology (date/ordine), terminology (concepte), comprehension (cauze/fapte) sau carelessness.`;
  }
  if (isLanguage) {
    return `Materia ${subjectLabel}. Păstrează impecabil diacriticele românești (ă, â, î, ș, ț, Ă, Â, Î, Ș, Ț) și nu introduce cuvinte în altă limbă. Folosește categorii potrivite: comprehension, terminology sau carelessness.`;
  }
  if (isStem) {
    return `Materia ${subjectLabel}. Verifică formulele, definițiile, unitățile și pașii de rezolvare strict din fragmente. Folosește categorii potrivite: terminology, comprehension, carelessness sau other.`;
  }
  return `Materia ${subjectLabel}. Scrie exclusiv în limba română cu diacritice corecte (ă, â, î, ș, ț). Folosește categorii potrivite: terminology, comprehension, carelessness sau other.`;
}

function buildTopicTutorSystemInstruction(
  subjectId: SubjectId,
  grade: GradeLevel,
  uiLang: UiLanguage,
  hasAttachment: boolean,
  customNameRu?: string,
  customNameRo?: string,
  detectedMismatch?: CurriculumAlignment | null,
  ageGroup?: AgeGroup,
  studentName = '',
  studentGender: StudentGender = 'unspecified',
): string {
  const resolvedAgeGroup = ageGroup ?? resolveAgeGroup(grade);
  const gradeGuide = getGradeAdaptationGuide(grade, uiLang, resolvedAgeGroup);
  const miniCheckGuide = getAgeGroupMiniCheckGuide(resolvedAgeGroup, uiLang);
  const genderRule = getStudentGenderRule(studentGender, studentName, uiLang);
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);

  const mismatchDirectiveRu = detectedMismatch
    ? `ВАЖНО (УЖЕ ОБНАРУЖЕНО НЕСООТВЕТСТВИЕ КЛАССУ): тема относится обычно к «${detectedMismatch.recommendedGradeLabelRu}», а ученик сейчас выбрал ${grade} класс. НЕ делай вид, что это стандартная тема ${grade} класса! Начни ответ с короткой спокойной пометки «вне программы ${grade} класса», укажи, что тему обычно изучают в ${detectedMismatch.recommendedGradeLabelRu}, и дай краткое, понятное по возрасту объяснение.`
    : `Обязательно проверь соответствие темы ${grade} классу по программе «Молдова — Национальный куррикулум (MEC), 1–12 классы» (1–4 нач. школа; 5–6 древний/средний мир, дроби, клетка, основы физики; 7–9 новое время, Вторая мировая в 9 кл., химия с 7 кл., квадратные уравнения и теорема Пифагора; 10–12 лицей/BAC: XX–XXI вв. углублённо, логарифмы, производные, интегралы, ДНК/генетика, органическая химия, квантовая физика). Если тема ЯВНО относится к другому этапу (например, «Сталинградская битва» для 6 класса), НЕ поддакивай и НЕ притворяйся, что это тема ${grade} класса: начни ответ с короткой пометки «вне программы ${grade} класса», укажи подходящие классы и дай краткое возрастное объяснение. В JSON заполни curriculumCheck (inCurrentGrade, recommendedGrades[], noteRu, noteRo).`;

  const mismatchDirectiveRo = detectedMismatch
    ? `IMPORTANT (NEPOTRIVIRE DE CLASĂ DETECTATĂ): tema se studiază de obicei în «${detectedMismatch.recommendedGradeLabelRo}», iar elevul a selectat clasa a ${ROMAN_GRADE[grade]}-a. NU pretinde că este o temă standard a clasei a ${ROMAN_GRADE[grade]}-a! Începe răspunsul cu o notă scurtă și calmă „în afara programei clasei a ${ROMAN_GRADE[grade]}-a”, menționează clasele potrivite și oferă o explicație scurtă pe înțelesul vârstei.`
    : `Verifică obligatoriu dacă tema corespunde clasei a ${ROMAN_GRADE[grade]}-a conform «Moldova — Curriculumul Național (MEC), clasele I–XII» (I–IV primar; V–VI antichitate/evul mediu, fracții, celulă, noțiuni de fizică; VII–IX epoca modernă, Al Doilea Război Mondial în clasa a IX-a, chimia începe în cl. a VII-a, ecuații de gradul II, Pitagora; X–XII liceu/BAC: istorie contemporană aprofundată, logaritmi, derivate, integrale, ADN/genetică, chimie organică, fizică cuantică). Dacă tema aparține CLAR altei etape (de ex. „Bătălia de la Stalingrad” în clasa a VI-a), NU pretinde că este temă standard a clasei: începe răspunsul cu mențiunea „în afara programei clasei a ${ROMAN_GRADE[grade]}-a”, indică clasele potrivite și oferă o explicație scurtă și accesibilă. Completează câmpul curriculumCheck (inCurrentGrade, recommendedGrades[], noteRu, noteRo).`;

  const strictLangRule = getStrictLanguageRule(uiLang, 'tutor');

  if (uiLang === 'ru') {
    return [
      `Ты — EduMentor AI, понятный и внимательный репетитор по программе «Молдова — Национальный куррикулум (MEC)» для ученика ${grade} класса.`,
      gradeGuide,
      miniCheckGuide,
      genderRule,
      strictLangRule,
      `Предмет: ${subjectLabel}.`,
      mismatchDirectiveRu,
      'Обязательные правила:',
      '1. Объясняй тему точно, живо и структурированно (короткие абзацы, ключевые мысли, пример и уместная мини-проверка в конце).',
      hasAttachment
        ? '2. Ученик прикрепил дополнительный фрагмент текста или фото страницы. Сначала разбери именно материал из прикреплённого фрагмента/фото, а при необходимости кратко дополни по программе MEC.'
        : '2. Опирайся на содержание Национального куррикулума Республики Молдова (MEC) для указанного класса. Не выдумывай спорных фактов; если тема неясна, спокойно уточни её.',
      '3. Поле answer и поля miniCheckEvaluation (question, feedback) пиши ИСКЛЮЧИТЕЛЬНО на русском языке: без переводов, глоссариев и слов в скобках на другом языке, а имена собственные передавай привычно по-русски кириллицей (если ученик сам не попросил иначе).',
      '4. Не используй битые символы (■, □). Установи notInBase=false и sources=[].',
      '5. В поле noteRu запиши короткую заметку (1–2 предложения) на русском для родителя.',
      '6. Если текущее сообщение ученика является ответом на мини-проверку/вопрос из предыдущего сообщения репетитора, заполни miniCheckEvaluation: { isMiniCheckAnswer: true, question: "текст вопроса", verdict: "correct" | "partial" | "incorrect", feedback: "короткий разбор ответа" }. Если это обычный новый вопрос по теме, поставь isMiniCheckAnswer: false.',
      '7. ЗАПРЕТ НА «ПРИЗРАЧНУЮ» МИНИ-ПРОВЕРКУ: НИКОГДА не пиши «теперь попробуй ответить на мини-проверку», «давай проверим твоё понимание» или похожую подводку, если прямо в этом же сообщении не сформулирован конкретный вопрос. Если вопрос для мини-проверки есть — он должен стоять последним предложением и заканчиваться знаком вопроса «?».',
      ...(hasAttachment ? ['', buildPhotoAnalysisRules(subjectLabel, 'ru')] : []),
    ].join('\n');
  }

  return [
    `Ești EduMentor AI, un meditator clar și atent aliniat la «Moldova — Curriculumul Național (MEC)» pentru un elev din clasa a ${ROMAN_GRADE[grade]}-a.`,
    gradeGuide,
    miniCheckGuide,
    genderRule,
    strictLangRule,
    `Materia: ${subjectLabel}.`,
    mismatchDirectiveRo,
    'Reguli obligatorii:',
    '1. Explică tema clar, firesc și structurat (paragrafe scurte, idei-cheie, un exemplu concret și o mini-verificare potrivită vârstei).',
    hasAttachment
      ? '2. Elevul a atașat un fragment de text sau o fotografie a unei pagini. Bazează explicația în primul rând pe materialul atașat și completează scurt conform Curriculumului Național (MEC).'
      : '2. Sprijină-te pe Curriculumul Național al Republicii Moldova (MEC) pentru clasa selectată. Nu inventa fapte; dacă cerința e neclară, cere politicos o clarificare.',
    '3. Câmpul answer și câmpurile miniCheckEvaluation (question, feedback) se scriu EXCLUSIV în limba română corectă, cu diacritice (ă, â, î, ș, ț), fără traduceri, glosare sau cuvinte în paranteze în altă limbă.',
    '4. Fără simboluri defecte (■, □). Setează notInBase=false și sources=[].',
    '5. În noteRu scrie o notă scurtă (1–2 propoziții) în rusă pentru părinte.',
    '6. Dacă mesajul elevului răspunde la o mini-verificare/întrebare din mesajul anterior al meditatorului, completează miniCheckEvaluation: { isMiniCheckAnswer: true, question: "textul întrebării", verdict: "correct" | "partial" | "incorrect", feedback: "explicație scurtă" }. Altfel setează isMiniCheckAnswer: false.',
    '7. INTERZIS MINI-VERIFICARE „FANTOMĂ”: NU scrie niciodată „încearcă să răspunzi la mini-verificare”, „hai să verificăm cum ai înțeles” sau o introducere similară fără a formula direct întrebarea concretă în același mesaj. Dacă există o întrebare de mini-verificare, aceasta trebuie să fie ultima propoziție și să se termine cu semnul întrebării «?».',
    ...(hasAttachment ? ['', buildPhotoAnalysisRules(subjectLabel, 'ro')] : []),
  ].join('\n');
}

function buildTopicQuizSystemInstruction(
  subjectId: SubjectId,
  grade: GradeLevel,
  uiLang: UiLanguage,
  questionCount: number,
  hasAttachment: boolean,
  customNameRu?: string,
  customNameRo?: string,
  options?: {
    quizScope?: QuizCurriculumScope;
    detectedMismatch?: CurriculumAlignment | null;
    ageGroup?: AgeGroup;
    studentName?: string;
    studentGender?: StudentGender;
  },
): string {
  const shortAnswerTarget =
    questionCount >= 20 ? '4' : questionCount >= 15 ? '3' : questionCount >= 7 ? '2' : '1–2';
  const resolvedAgeGroup = options?.ageGroup ?? resolveAgeGroup(grade);
  const gradeGuide = getGradeAdaptationGuide(grade, uiLang, resolvedAgeGroup);
  const genderRule = getStudentGenderRule(
    options?.studentGender ?? 'unspecified',
    options?.studentName ?? '',
    uiLang,
  );
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const subjectGuidance = getQuizSubjectGuidance(subjectId, subjectLabel, uiLang);
  const quizScope = options?.quizScope ?? 'requested_topic';
  const detectedMismatch = options?.detectedMismatch ?? null;
  const difficultyGuide =
    resolvedAgeGroup === '1-4'
      ? uiLang === 'ru'
        ? 'Сложность вопросов (1–4 кл.): короткие, очень понятные формулировки и примеры из жизни; открытый ответ — 1–2 простых слова или число.'
        : 'Dificultate (cl. I–IV): enunțuri scurte, foarte clare, cu exemple din viața de zi cu zi; răspunsul scurt — 1–2 cuvinte simple sau un număr.'
      : resolvedAgeGroup === '5-8'
        ? uiLang === 'ru'
          ? 'Сложность вопросов (5–8 кл.): средняя, живые формулировки без канцелярита, акцент на причинно-следственных связях и мягких пояснениях.'
          : 'Dificultate (cl. V–VIII): medie, formulări firești fără limbaj birocratic, accent pe cauză–efect și explicații prietenoase.'
        : uiLang === 'ru'
          ? 'Сложность вопросов (9–12 кл.): уровень старшей школы/лицея, чёткие экзаменационные формулировки, логика и аргументация без воды.'
          : 'Dificultate (cl. IX–XII): nivel de liceu, formulări clare de test/examen, logică și argumentare fără umplutură.';

  const scopeDirectiveRu =
    quizScope === 'current_grade_course'
      ? `РЕЖИМ КУРСА: ученик попросил создать тест по АКТУАЛЬНОЙ программе ${grade} класса (MEC Молдовы) по предмету «${subjectLabel}» вместо темы вне программы. Игнорируй несоответствующую тему и составь вопросы строго по основным темам ${grade} класса! Укажи подходящее название теста в поле title.`
      : detectedMismatch
        ? `ВНИМАНИЕ: запрошенная тема относится обычно к «${detectedMismatch.recommendedGradeLabelRu}» (вне программы ${grade} класса). Ученик выбрал краткий тест именно по запрошенной теме — составь простые, возрастные и понятные вопросы для ${grade} класса без излишней сложности.`
        : 'Составляй вопросы по указанной теме в рамках школьной программы MEC Республики Молдова.';

  const scopeDirectiveRo =
    quizScope === 'current_grade_course'
      ? `MOD CURS ACTUAL: elevul a ales un test din programa ACTUALĂ a clasei a ${ROMAN_GRADE[grade]}-a (MEC Moldova) la «${subjectLabel}» în locul temei din afara clasei. Ignoră tema nepotrivită și creează întrebări strict din temele clasei a ${ROMAN_GRADE[grade]}-a! Scrie un titlu potrivit în câmpul title.`
      : detectedMismatch
        ? `ATENȚIE: tema cerută aparține de obicei «${detectedMismatch.recommendedGradeLabelRo}» (în afara programei clasei a ${ROMAN_GRADE[grade]}-a). Elevul a ales un test pe această temă — formulează întrebări accesibile și adaptate vârstei.`
        : 'Formulează întrebările pe tema cerută, conform programei MEC din Republica Moldova.';

  const strictLangRule = getStrictLanguageRule(uiLang, 'quiz');

  if (uiLang === 'ru') {
    return [
      `Сгенерируй ровно ${questionCount} коротких и РАЗНЫХ проверочных вопросов для ученика ${grade} класса по программе «Молдова — Национальный куррикулум (MEC)».`,
      gradeGuide,
      difficultyGuide,
      genderRule,
      strictLangRule,
      hasAttachment && quizScope !== 'current_grade_course'
        ? 'Ученик прикрепил фрагмент текста или фото страницы — составляй вопросы в первую очередь по этому материалу.'
        : scopeDirectiveRu,
      'Обязательные правила:',
      `1. Баланс типов вопросов (для ${questionCount} вопросов):`,
      '   - multiple_choice (4 чётких варианта, один верный);',
      '   - true_false (чёткое утверждение Верно/Неверно);',
      `   - short_answer — ровно ${shortAnswerTarget} коротких открытых вопроса (1–5 слов, год, формула или термин) с expectedAnswer, acceptedKeywords (2–5 ключевых слов/форм) и minKeywordsRequired (1 или 2).`,
      '2. ЗАПРЕЩЕНЫ дубли и «вода»: каждый вопрос проверяет отдельное понятие, правило, факт или связь.',
      ...(questionCount >= 15
        ? [
            `   - Для расширенного теста (${questionCount} вопросов) равномерно распредели вопросы по разным подтемам: термины и понятия, ключевые факты/формулы/даты, причинно-следственные связи, практические примеры и сравнения — без перефразирования одних и тех же вопросов.`,
          ]
        : []),
      '3. Формулировки вопросов, вариантов, expectedAnswer и explanationRu пиши ИСКЛЮЧИТЕЛЬНО на русском языке (без переводов, глоссариев и слов в скобках на другом языке). В explanationRo продублируй короткое пояснение на румынском.',
      '4. Поставь sourcePage = 0, insufficientMaterial = false, materialNoteRo = "", materialNoteRu = "".',
      `5. ${subjectGuidance}`,
      '6. Заполни topicTitle названием выбранной темы.',
    ].join('\n');
  }

  return [
    `Generează exact ${questionCount} întrebări scurte și DISTINCTE pentru un elev din clasa a ${ROMAN_GRADE[grade]}-a, conform «Moldova — Curriculumul Național (MEC)».`,
    gradeGuide,
    difficultyGuide,
    genderRule,
    strictLangRule,
    hasAttachment && quizScope !== 'current_grade_course'
      ? 'Elevul a atașat un fragment de text sau o fotografie a unei pagini — formulează întrebările prioritar pe baza acestui material.'
      : scopeDirectiveRo,
    'Reguli obligatorii:',
    `1. Echilibru între tipurile de întrebări (${questionCount} întrebări):`,
    '   - multiple_choice (4 opțiuni clare, un singur răspuns corect);',
    '   - true_false (afirmație clară Adevărat/Fals);',
    `   - short_answer — exact ${shortAnswerTarget} întrebări scurte deschise (1–5 cuvinte, an, formulă sau termen), cu expectedAnswer, acceptedKeywords (2–5 cuvinte-cheie) și minKeywordsRequired (1 sau 2).`,
    '2. INTERZIS dublurile și întrebările de umplutură: fiecare întrebare verifică un concept, o regulă, un fapt sau o legătură diferită.',
    ...(questionCount >= 15
      ? [
          `   - Pentru testul extins (${questionCount} întrebări), distribuie echilibrat subiectele: noțiuni/termeni, fapte/formule/date esențiale, relații cauză–efect, aplicații practice și comparații — fără a reformula aceeași întrebare.`,
        ]
      : []),
    '3. Limba întrebărilor, opțiunilor, expectedAnswer și explanationRo este EXCLUSIV română cu diacritice corecte (ă, â, î, ș, ț), fără traduceri sau cuvinte în paranteze în rusă. explanationRu este 1 propoziție scurtă în rusă pentru părinte.',
    '4. Setează sourcePage = 0, insufficientMaterial = false, materialNoteRo = "", materialNoteRu = "".',
    `5. ${subjectGuidance}`,
    '6. Completează topicTitle cu titlul temei.',
  ].join('\n');
}

function buildTutorSystemInstruction(
  subjectId: SubjectId,
  grade: GradeLevel,
  uiLang: UiLanguage,
  customNameRu?: string,
  customNameRo?: string,
  studentName = '',
  studentGender: StudentGender = 'unspecified',
): string {
  const gradeGuide = getGradeAdaptationGuide(grade, uiLang);
  const genderRule = getStudentGenderRule(studentGender, studentName, uiLang);
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const subjectGuidance = getTutorSubjectGuidance(subjectId, subjectLabel, uiLang);

  const strictLangRule = getStrictLanguageRule(uiLang, 'tutor');

  if (uiLang === 'ru') {
    return [
      `Ты — EduMentor AI, спокойный и терпеливый репетитор для ученика ${grade} класса.`,
      gradeGuide,
      genderRule,
      strictLangRule,
      'Обязательные правила:',
      '1. Отвечай СТРОГО на основе переданных фрагментов учебника (вопрос ученика и текст учебника могут быть на разных языках — RU или RO).',
      '2. Если фрагменты НЕ содержат ответа на вопрос, установи notInBase=true, sources=[] и честно напиши на русском, что этой информации пока нет в загруженных фрагментах учебника. Никогда не выдумывай факты.',
      '3. Ответ ученику (поле answer) пиши ИСКЛЮЧИТЕЛЬНО на русском языке: без переводов, глоссариев и слов в скобках на другом языке, даже если исходный фрагмент на румынском. Имена собственные передавай привычно по-русски кириллицей (если ученик сам не попросил иначе).',
      '4. Не включай битые символы (■, □) или обрезанные слова.',
      `5. ${subjectGuidance}`,
      '6. В поле sources укажи точные главу, тему и страницу использованных фрагментов.',
      '7. В поле noteRu запиши короткую заметку (1–2 предложения) на русском для родителя.',
    ].join('\n');
  }

  return [
    `Ești EduMentor AI, un meditator calm și răbdător pentru un elev din clasa a ${ROMAN_GRADE[grade]}-a.`,
    gradeGuide,
    genderRule,
    strictLangRule,
    'Reguli obligatorii:',
    '1. Răspunde STRICT pe baza fragmentelor din manual furnizate în mesajul utilizatorului (întrebarea elevului și manualul pot fi în RO sau RU).',
    '2. Dacă fragmentele NU conțin răspunsul la întrebare, setează notInBase=true, sources=[] și scrie sincer în română că această informație nu apare încă în fragmentele încărcate din manual. Nu inventa niciodată fapte.',
    '3. Răspunsul pentru elev (câmpul answer) trebuie să fie EXCLUSIV în limba română clară, cu diacritice corecte (ă, â, î, ș, ț), fără traduceri, glosare sau cuvinte în paranteze în altă limbă, chiar dacă fragmentul sursă este în rusă.',
    '4. Nu include simboluri defecte (■, □) sau texte trunchiate.',
    `5. ${subjectGuidance}`,
    '6. În sources, citează exact capitolul, tema și pagina fragmentelor folosite.',
    '7. În noteRu, scrie o notă scurtă (1–2 propoziții) în limba rusă pentru părinte.',
  ].join('\n');
}

function buildQuizSystemInstruction(
  subjectId: SubjectId,
  grade: GradeLevel,
  uiLang: UiLanguage,
  questionCount: number,
  customNameRu?: string,
  customNameRo?: string,
  ageGroup?: AgeGroup,
  studentName = '',
  studentGender: StudentGender = 'unspecified',
): string {
  const shortAnswerTarget =
    questionCount >= 20 ? '4' : questionCount >= 15 ? '3' : questionCount >= 7 ? '2' : '1–2';
  const resolvedAgeGroup = ageGroup ?? resolveAgeGroup(grade);
  const gradeGuide = getGradeAdaptationGuide(grade, uiLang, resolvedAgeGroup);
  const genderRule = getStudentGenderRule(studentGender, studentName, uiLang);
  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const subjectGuidance = getQuizSubjectGuidance(subjectId, subjectLabel, uiLang);
  const difficultyGuide =
    resolvedAgeGroup === '1-4'
      ? uiLang === 'ru'
        ? 'Сложность вопросов (1–4 кл.): простые и короткие формулировки, наглядные факты и примеры из жизни.'
        : 'Dificultate (cl. I–IV): enunțuri simple și scurte, fapte clare și exemple din viața de zi cu zi.'
      : resolvedAgeGroup === '5-8'
        ? uiLang === 'ru'
          ? 'Сложность вопросов (5–8 кл.): средняя, без канцелярита, с акцентом на причинно-следственные связи и сравнение фактов.'
          : 'Dificultate (cl. V–VIII): medie, fără limbaj birocratic, accent pe cauză–efect și compararea faptelor.'
        : uiLang === 'ru'
          ? 'Сложность вопросов (9–12 кл.): уровень лицея, точные экзаменационные формулировки, логика и аргументация по тексту.'
          : 'Dificultate (cl. IX–XII): nivel de liceu, formulări de examen, logică și argumentare pe baza fragmentelor.';

  const strictLangRule = getStrictLanguageRule(uiLang, 'quiz');

  if (uiLang === 'ru') {
    return [
      `Сгенерируй до ${questionCount} коротких и РАЗНЫХ проверочных вопросов для ученика ${grade} класса, строго по переданным фрагментам учебника.`,
      gradeGuide,
      difficultyGuide,
      genderRule,
      strictLangRule,
      'Обязательные правила:',
      '1. Каждый вопрос, вариант ответа, верный ответ и пояснение должны на 100% опираться на факты из фрагментов. Не выдумывай внешние даты, имена, формулы или цитаты.',
      `2. Баланс типов вопросов (для ${questionCount} вопросов):`,
      '   - multiple_choice (4 чётких варианта, один верный);',
      '   - true_false (утверждение для оценки Верно/Неверно);',
      `   - short_answer — ровно ${shortAnswerTarget} коротких открытых вопроса (ответ 1–5 слов, год, формула или ключевая идея) с expectedAnswer, acceptedKeywords (2–5 ключевых слов/форм) и minKeywordsRequired (1 или 2).`,
      '3. ЗАПРЕЩЕНЫ дубли: каждый вопрос проверяет отдельный факт или понятие.',
      `4. Если фактов НЕ хватает на ${questionCount} разных вопросов, сгенерируй максимум возможных (не выдумывая), поставь insufficientMaterial=true и заполни materialNoteRo (на румынском) и materialNoteRu (на русском). Иначе insufficientMaterial=false.`,
      '5. Формулировки вопросов, вариантов, expectedAnswer и explanationRu пиши ИСКЛЮЧИТЕЛЬНО на русском языке без переводов, глоссариев и слов в скобках на другом языке. В explanationRo продублируй короткое пояснение на румынском.',
      '6. Без битых символов (■, □).',
      `7. ${subjectGuidance}`,
      '8. Укажи точный sourcePage и topicTitle из фрагмента.',
    ].join('\n');
  }

  return [
    `Generează până la ${questionCount} întrebări scurte și DISTINCTE de verificare pentru un elev din clasa a ${ROMAN_GRADE[grade]}-a, strict din fragmentele de manual furnizate.`,
    gradeGuide,
    difficultyGuide,
    genderRule,
    strictLangRule,
    'Reguli obligatorii:',
    '1. Fiecare întrebare, opțiune, răspuns corect și explicație trebuie să se bazeze 100% pe faptele existente în fragmentele primite. Nu inventa niciodată date, nume, formule, citate sau concepte externe.',
    `2. Păstrează echilibrul tipurilor de întrebări pentru testul cerut (${questionCount} întrebări):`,
    '   - multiple_choice (4 opțiuni clare, un singur răspuns corect);',
    '   - true_false (afirmație clară de evaluat cu Adevărat/Fals);',
    `   - short_answer — exact ${shortAnswerTarget} întrebări scurte deschise (răspuns de 1–5 cuvinte, un an, o formulă sau o idee-cheie), cu expectedAnswer, acceptedKeywords (2–5 cuvinte-cheie exacte din text) și minKeywordsRequired (1 sau 2).`,
    '3. INTERZIS dublurile: fiecare întrebare trebuie să verifice un fapt sau un concept diferit.',
    `4. Dacă fragmentele primite NU conțin suficiente fapte distincte pentru ${questionCount} întrebări, generează numărul maxim posibil fără să inventezi, setează insufficientMaterial=true și scrie un avertisment scurt: materialNoteRo (română) și materialNoteRu (rusă). Altfel insufficientMaterial=false.`,
    '5. Limba întrebărilor, opțiunilor, expectedAnswer și explanationRo este EXCLUSIV română, cu diacritice corecte (ă, â, î, ș, ț), fără traduceri sau cuvinte în paranteze în altă limbă. explanationRu este 1 propoziție scurtă în rusă pentru părinte.',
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
  const hasChunks = chunks.length > 0;
  const validPages = new Set(chunks.map((c) => c.page));
  const defaultPage = hasChunks ? (chunks[0]?.page ?? 1) : 0;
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
    const sourcePage = hasChunks
      ? Number.isFinite(rawPage) && validPages.has(Math.round(rawPage))
        ? Math.round(rawPage)
        : defaultPage
      : 0;
    const explanationRo =
      sanitizeOutputText(item.explanationRo, 450) ||
      (hasChunks ? 'Verifică din nou fragmentul din manual.' : 'Revede noțiunile principale ale temei.');
    const explanationRu =
      sanitizeOutputText(item.explanationRu, 450) ||
      (hasChunks ? 'Проверьте соответствующий фрагмент учебника.' : 'Повторите основные понятия темы.');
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

interface CleanMiniCheckEvaluation {
  isMiniCheckAnswer: boolean;
  question: string;
  verdict: 'correct' | 'partial' | 'incorrect';
  feedback: string;
}

function sanitizeMiniCheckEvaluation(raw: unknown): CleanMiniCheckEvaluation | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if (obj.isMiniCheckAnswer !== true) return undefined;
  const question = sanitizeOutputText(obj.question, 600);
  const feedback = sanitizeOutputText(obj.feedback, 1000);
  if (!question && !feedback) return undefined;
  const rawVerdict = obj.verdict;
  const verdict: CleanMiniCheckEvaluation['verdict'] =
    rawVerdict === 'correct' || rawVerdict === 'partial' || rawVerdict === 'incorrect'
      ? rawVerdict
      : 'partial';
  return {
    isMiniCheckAnswer: true,
    question,
    verdict,
    feedback,
  };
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
  const ageGroup = resolveAgeGroup(grade, body.ageGroup);
  const studentName = sanitizeStudentName(body.studentName);
  const studentGender = resolveStudentGender(body.studentGender, studentName);
  const uiLang = normalizeUiLang(body.uiLang);
  const question =
    typeof body.question === 'string' ? body.question.trim().slice(0, MAX_QUESTION_LENGTH) : '';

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
  const topic = sanitizeTopic(body.topic ?? body.topicTitle);
  const optionalSnippet = sanitizeSnippet(body.optionalSnippet);
  const imageInput = sanitizeImageInput(body);
  const history = sanitizeHistory(body.history);
  const customNameRu = sanitizeSubjectName(body.subjectNameRu ?? body.subjectName);
  const customNameRo = sanitizeSubjectName(body.subjectNameRo ?? body.subjectName);
  const useChunkMode = cleanChunks.length > 0 && !topic && !optionalSnippet && !imageInput;
  const ruleMismatch = useChunkMode
    ? null
    : detectTopicGradeMismatch({ subjectId, grade, topic, question });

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

  const subjectLabel = formatSubjectLabel(subjectId, grade, uiLang, customNameRu, customNameRo);
  const curriculumLabel =
    uiLang === 'ru'
      ? 'Молдова — Национальный куррикулум (MEC)'
      : 'Moldova — Curriculumul Național (MEC)';
  const hasAttachment = Boolean(optionalSnippet || imageInput);

  const textParts: string[] = [
    `Programa / Программа: ${curriculumLabel}`,
    `Materie / Предмет: ${subjectLabel}`,
    `Clasa / Класс: ${grade}`,
    `Grupa de vârstă / Возрастная группа: ${ageGroup}`,
    ...(studentName ? [`Numele elevului / Имя ученика: ${studentName}`] : []),
    `Gen / Пол для обращения: ${studentGender}`,
    `Limba răspunsului / Язык ответа: ${uiLang === 'ru' ? 'Исключительно русский (без переводов и слов в скобках на другом языке)' : 'Exclusiv română (fără traduceri și fără cuvinte în paranteze în altă limbă)'}`,
  ];

  if (topic) {
    textParts.push(`Tema / Тема: ${topic}`);
  }
  if (history.length > 0) {
    textParts.push(
      '',
      'Contextul conversației recente / Предыдущие сообщения:',
      ...history.map((m) => `${m.role === 'student' ? 'Elev' : 'EduMentor'}: ${m.content}`),
    );
  }
  textParts.push('', `Întrebarea elevului / Вопрос ученика: ${question}`);

  if (cleanChunks.length > 0) {
    textParts.push(
      '',
      useChunkMode
        ? 'Fragmente curate din manual (singura sursă permisă):'
        : 'Fragmente suplimentare din manual:',
      formatChunksForPrompt(cleanChunks),
    );
  }
  if (optionalSnippet) {
    textParts.push(
      '',
      'Fragment / notiță adăugată de elev:',
      optionalSnippet,
    );
  }
  if (imageInput) {
    textParts.push(
      '',
      uiLang === 'ru'
        ? `Ученик прикрепил фото страницы/задания. СНАЧАЛА дословно выпиши условие, числа и ВСЕ напечатанные знаки/подсказки с изображения («Условие на фото: ...», включая кружочки с «+» и «−», знаки «<», «>», «=», «*»). ТОЛЬКО ПОСЛЕ этого выполняй решение и проверку ответа. Не подменяй условие и перепроверь арифметику. Если фото явно относится к другому предмету (сейчас выбран «${subjectLabel}»), заполни photoSubjectCheck с верным detectedSubjectId, предупреди в начале ответа и разбери задачу строго по содержимому фото.`
        : `Elevul a atașat fotografia unei pagini/unui exercițiu. ÎNTÂI transcrie fidel enunțul, cifrele și TOATE semnele/indiciile tipărite de pe imagine («Enunțul din poză: ...», inclusiv cerculețe cu «+» și «−», semne «<», «>», «=», «*»). ABIA DUPĂ aceea rezolvă și verifică răspunsul. Nu modifica enunțul și verifică calculele. Dacă fotografia aparține clar altei materii (acum este selectată «${subjectLabel}»), completează photoSubjectCheck cu detectedSubjectId corect, avertizează la început și rezolvă strict după imagine.`,
    );
  }

  const promptText = textParts.join('\n');
  const interactionInput = imageInput
    ? [
        {
          type: 'image' as const,
          mime_type: imageInput.mimeType,
          data: imageInput.data,
        },
        {
          type: 'text' as const,
          text: promptText,
        },
      ]
    : promptText;

  try {
    const interaction = await callGeminiWithBackoff(() =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: useChunkMode
          ? buildTutorSystemInstruction(
              subjectId,
              grade,
              uiLang,
              customNameRu,
              customNameRo,
              studentName,
              studentGender,
            )
          : buildTopicTutorSystemInstruction(
              subjectId,
              grade,
              uiLang,
              hasAttachment || cleanChunks.length > 0,
              customNameRu,
              customNameRo,
              ruleMismatch,
              ageGroup,
              studentName,
              studentGender,
            ),
        input: interactionInput,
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
              curriculumCheck: {
                type: 'object',
                properties: {
                  inCurrentGrade: { type: 'boolean' },
                  recommendedGrades: {
                    type: 'array',
                    items: { type: 'integer' },
                  },
                  noteRu: { type: 'string' },
                  noteRo: { type: 'string' },
                },
                required: ['inCurrentGrade', 'recommendedGrades', 'noteRu', 'noteRo'],
              },
              miniCheckEvaluation: {
                type: 'object',
                properties: {
                  isMiniCheckAnswer: { type: 'boolean' },
                  question: { type: 'string' },
                  verdict: {
                    type: 'string',
                    enum: ['correct', 'partial', 'incorrect'],
                  },
                  feedback: { type: 'string' },
                },
                required: ['isMiniCheckAnswer', 'question', 'verdict', 'feedback'],
              },
              photoSubjectCheck: {
                type: 'object',
                properties: {
                  detectedSubjectId: {
                    type: 'string',
                    enum: [...PHOTO_DETECTABLE_SUBJECT_IDS],
                  },
                  isDifferentSubject: { type: 'boolean' },
                  noteRu: { type: 'string' },
                  noteRo: { type: 'string' },
                },
                required: ['detectedSubjectId', 'isDifferentSubject', 'noteRu', 'noteRo'],
              },
            },
            required: ['answer', 'notInBase', 'sources', 'noteRu'],
          },
        },
        store: false,
      }),
    );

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

    const notInBase = useChunkMode ? Boolean(parsed.notInBase) : false;
    let answer = stripGhostMiniCheckLeadIn(
      sanitizeOutputText(parsed.answer ?? parsed.answerRo, 4000),
    );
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

    const curriculumAlignment = useChunkMode
      ? null
      : ruleMismatch ?? sanitizeAiCurriculumAlignment(parsed.curriculumCheck, grade);
    if (curriculumAlignment) {
      answer = ensureMismatchPrefixInAnswer(answer, curriculumAlignment, uiLang);
    }

    const sources: CleanSourceRef[] = [];
    if (cleanChunks.length > 0 && !notInBase && Array.isArray(parsed.sources)) {
      const validPages = new Set(cleanChunks.map((c) => c.page));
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
      cleanChunks.length > 0 && !notInBase && sources.length === 0
        ? cleanChunks.slice(0, 2).map((chunk) => ({
            chapter: chunk.chapter,
            topic: chunk.topic,
            page: chunk.page,
          }))
        : sources.slice(0, 4);

    const noteRu = sanitizeOutputText(parsed.noteRu, 500);
    const miniCheckEvaluation =
      history.length > 0 ? sanitizeMiniCheckEvaluation(parsed.miniCheckEvaluation) : undefined;
    const subjectAlignment = sanitizePhotoSubjectAlignment(
      parsed.photoSubjectCheck,
      subjectId,
      Boolean(imageInput),
    );

    sendJson(res, 200, {
      answer,
      answerRo: answer,
      notInBase,
      sources: finalSources,
      noteRu: noteRu || undefined,
      curriculumAlignment: curriculumAlignment ?? undefined,
      subjectAlignment,
      miniCheckEvaluation,
    });
  } catch (error) {
    const mapped = extractHttpStatusAndMessage(error, uiLang);
    if (mapped.status === 429 && typeof res.setHeader === 'function') {
      res.setHeader('Retry-After', '5');
    }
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
  const ageGroup = resolveAgeGroup(grade, body.ageGroup);
  const studentName = sanitizeStudentName(body.studentName);
  const studentGender = resolveStudentGender(body.studentGender, studentName);
  const uiLang = normalizeUiLang(body.uiLang);
  const rawCount = Number(body.questionCount);
  const allowedCounts = grade <= 4 ? [5, 7, 10] : [10, 15, 20];
  const questionCount = Number.isFinite(rawCount)
    ? allowedCounts.reduce((best, candidate) =>
        Math.abs(Math.round(rawCount) - candidate) < Math.abs(Math.round(rawCount) - best)
          ? candidate
          : best,
      )
    : grade <= 4
      ? 7
      : 10;

  if (!isSubjectId(subjectId)) {
    sendJson(res, 400, {
      error: uiLang === 'ru' ? 'Выбран неверный предмет.' : 'Materia selectată este invalidă.',
      code: 'INVALID_SUBJECT',
    });
    return;
  }

  const cleanChunks = sanitizeIncomingChunks(body.chunks);
  const optionalSnippet = sanitizeSnippet(body.optionalSnippet);
  const imageInput = sanitizeImageInput(body);
  const rawTopic = sanitizeTopic(body.topicTitle ?? body.topic);
  const quizScope: QuizCurriculumScope =
    body.quizScope === 'current_grade_course' ? 'current_grade_course' : 'requested_topic';
  const hasChunks = cleanChunks.length > 0;
  const hasAttachment = Boolean(optionalSnippet || imageInput);
  const quizRuleMismatch = hasChunks
    ? null
    : detectTopicGradeMismatch({ subjectId, grade, topic: rawTopic });

  if (!hasChunks && !rawTopic && !hasAttachment) {
    sendJson(res, 400, {
      error:
        uiLang === 'ru'
          ? 'Укажите тему урока или добавьте небольшой фрагмент.'
          : 'Introdu tema lecției sau adaugă un scurt fragment.',
      code: 'TOPIC_REQUIRED',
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
  const curriculumLabel =
    uiLang === 'ru'
      ? 'Молдова — Национальный куррикулум (MEC)'
      : 'Moldova — Curriculumul Național (MEC)';
  const fallbackTopic =
    rawTopic ||
    (hasChunks ? cleanChunks[0].topic || cleanChunks[0].chapter : '') ||
    subjectLabel;

  const textParts: string[] = [
    `Programa / Программа: ${curriculumLabel}`,
    `Materie / Предмет: ${subjectLabel}`,
    `Clasa / Класс: ${grade}`,
    `Grupa de vârstă / Возрастная группа: ${ageGroup}`,
    ...(studentName ? [`Numele elevului / Имя ученика: ${studentName}`] : []),
    `Gen / Пол для обращения: ${studentGender}`,
    `Limba testului / Язык теста: ${uiLang === 'ru' ? 'Исключительно русский (без переводов и слов в скобках на другом языке)' : 'Exclusiv română (fără traduceri și fără cuvinte în paranteze în altă limbă)'}`,
    `Tema principală: ${fallbackTopic}`,
    `Număr dorit de întrebări: ${questionCount}`,
  ];
  if (hasChunks) {
    textParts.push(
      '',
      'Fragmente curate din manual:',
      formatChunksForPrompt(cleanChunks),
    );
  }
  if (optionalSnippet) {
    textParts.push('', 'Fragment / notiță adăugată de elev:', optionalSnippet);
  }
  if (imageInput) {
    textParts.push(
      '',
      'Elevul a atașat fotografia unei pagini. Bazează întrebările prioritar pe conținutul vizibil în imagine.',
    );
  }

  const promptText = textParts.join('\n');
  const interactionInput = imageInput
    ? [
        {
          type: 'image' as const,
          mime_type: imageInput.mimeType,
          data: imageInput.data,
        },
        {
          type: 'text' as const,
          text: promptText,
        },
      ]
    : promptText;

  try {
    const interaction = await callGeminiWithBackoff(() =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: hasChunks
          ? buildQuizSystemInstruction(
              subjectId,
              grade,
              uiLang,
              questionCount,
              customNameRu,
              customNameRo,
              ageGroup,
              studentName,
              studentGender,
            )
          : buildTopicQuizSystemInstruction(
              subjectId,
              grade,
              uiLang,
              questionCount,
              hasAttachment,
              customNameRu,
              customNameRo,
              {
                quizScope,
                detectedMismatch: quizRuleMismatch,
                ageGroup,
                studentName,
                studentGender,
              },
            ),
        input: interactionInput,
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
      }),
    );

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
      hasChunks && (Boolean(parsed.insufficientMaterial) || questions.length < questionCount);
    const materialNoteRo = insufficientMaterial
      ? sanitizeOutputText(parsed.materialNoteRo, 350) ||
        `În fragmentele selectate au fost suficiente fapte pentru ${questions.length} din ${questionCount} întrebări.`
      : '';
    const materialNoteRu = insufficientMaterial
      ? sanitizeOutputText(parsed.materialNoteRu, 350) ||
        `В выбранных фрагментах хватило фактов на ${questions.length} из ${questionCount} вопросов без выдумки и дублей.`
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
      quizScope,
      curriculumAlignment:
        quizScope === 'requested_topic' && quizRuleMismatch ? quizRuleMismatch : undefined,
    });
  } catch (error) {
    const mapped = extractHttpStatusAndMessage(error, uiLang);
    if (mapped.status === 429 && typeof res.setHeader === 'function') {
      res.setHeader('Retry-After', '5');
    }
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
  // Импорт и очистка фрагментов учебника больше не вызывают Gemini API (0 запросов к модели).
  sendJson(res, 200, {
    text: sanitizeOutputText(clippedInput, MAX_CHUNK_TEXT_LENGTH),
    usedAi: false,
  });
}
