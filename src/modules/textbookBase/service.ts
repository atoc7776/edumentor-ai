import { formatGradeLabel } from '@/src/shared/i18n';
import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS, isValidSubjectId } from '@/src/shared/validation';
import { SUBJECTS } from './subjects';
import type {
  CustomSubjectRecord,
  LessonEntry,
  SubjectDefinition,
  TextbookUnit,
} from './types';

function slugifySubjectBase(raw: string): string {
  const normalized = raw
    .toLowerCase()
    .replace(/ă/g, 'a')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/[șş]/g, 's')
    .replace(/[țţ]/g, 't')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const ascii = normalized
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);

  return ascii || 'item';
}

export function generateCustomSubjectId(titleRo: string, titleRu: string): SubjectId {
  const slug = slugifySubjectBase(titleRo || titleRu);
  const suffix = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6) || '1';
  const candidate = `custom_${slug}_${suffix}`.slice(0, BLUEPRINT_LIMITS.subjectIdMax);
  return isValidSubjectId(candidate) ? candidate : `custom_${Date.now()}`;
}

export function toSubjectDefinition(record: CustomSubjectRecord): SubjectDefinition {
  return {
    id: record.id,
    grade: 6,
    titleRo: record.titleRo,
    shortTitleRo: record.shortTitleRo || record.titleRo.slice(0, 18),
    titleRu: record.titleRu,
    shortTitleRu: record.shortTitleRu || record.titleRu.slice(0, 18),
    descriptionRo: 'Materie adăugată de părinte · manual și fragmente personale.',
    descriptionRu: 'Предмет, добавленный родителем · личные учебники и фрагменты.',
    status: 'active',
    statusLabelRo: 'Personalizat',
    statusLabelRu: 'Свой предмет',
    isCustom: true,
    parentUid: record.parentUid,
  };
}

function readAllCustomSubjectsRaw(): CustomSubjectRecord[] {
  const stored = readStorage<CustomSubjectRecord[]>(STORAGE_KEYS.customSubjects, []);
  if (!Array.isArray(stored)) return [];
  return stored.filter(
    (item) =>
      item &&
      isValidSubjectId(item.id) &&
      typeof item.parentUid === 'string' &&
      item.parentUid.length > 0 &&
      typeof item.titleRu === 'string' &&
      typeof item.titleRo === 'string',
  );
}

export function listCustomSubjects(parentUid?: string | null): CustomSubjectRecord[] {
  const all = readAllCustomSubjectsRaw();
  if (!parentUid || parentUid === 'demo') return [];
  return all.filter((item) => item.parentUid === parentUid);
}

export function addCustomSubject(
  parentUid: string,
  input: { titleRu: string; titleRo: string; shortTitleRu?: string; shortTitleRo?: string },
): CustomSubjectRecord | null {
  if (!parentUid || parentUid === 'local' || parentUid === 'demo') return null;

  const titleRu = input.titleRu.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax);
  const titleRo = input.titleRo.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax);
  const effectiveRu = titleRu || titleRo;
  const effectiveRo = titleRo || titleRu;
  if (!effectiveRu || !effectiveRo) return null;

  const shortTitleRu = (input.shortTitleRu?.trim() || effectiveRu).slice(0, 20);
  const shortTitleRo = (input.shortTitleRo?.trim() || effectiveRo).slice(0, 20);

  const existing = readAllCustomSubjectsRaw();
  const duplicate = existing.find(
    (item) =>
      item.parentUid === parentUid &&
      (item.titleRu.toLowerCase() === effectiveRu.toLowerCase() ||
        item.titleRo.toLowerCase() === effectiveRo.toLowerCase()),
  );
  if (duplicate) return duplicate;

  let id = generateCustomSubjectId(effectiveRo, effectiveRu);
  let attempts = 0;
  while (
    (SUBJECTS.some((s) => s.id === id) || existing.some((s) => s.id === id)) &&
    attempts < 8
  ) {
    id = generateCustomSubjectId(effectiveRo, effectiveRu);
    attempts += 1;
  }

  const record: CustomSubjectRecord = {
    id,
    parentUid,
    titleRu: effectiveRu,
    titleRo: effectiveRo,
    shortTitleRu,
    shortTitleRo,
    createdAt: new Date().toISOString(),
  };

  writeStorage(STORAGE_KEYS.customSubjects, [...existing, record]);
  return record;
}

export function removeCustomSubject(parentUid: string, subjectId: SubjectId): boolean {
  if (!parentUid || parentUid === 'local' || parentUid === 'demo') return false;
  if (SUBJECTS.some((s) => s.id === subjectId)) return false;

  const all = readAllCustomSubjectsRaw();
  const next = all.filter((item) => !(item.parentUid === parentUid && item.id === subjectId));
  if (next.length === all.length) return false;
  writeStorage(STORAGE_KEYS.customSubjects, next);
  return true;
}

export function renameCustomSubject(
  parentUid: string,
  subjectId: SubjectId,
  input: { titleRu: string; titleRo: string },
): CustomSubjectRecord | null {
  if (!parentUid || parentUid === 'local' || parentUid === 'demo') return null;
  const titleRu = input.titleRu.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax);
  const titleRo = input.titleRo.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax);
  const effectiveRu = titleRu || titleRo;
  const effectiveRo = titleRo || titleRu;
  if (!effectiveRu || !effectiveRo) return null;

  const all = readAllCustomSubjectsRaw();
  const idx = all.findIndex((item) => item.parentUid === parentUid && item.id === subjectId);
  if (idx === -1) return null;

  const updated: CustomSubjectRecord = {
    ...all[idx],
    titleRu: effectiveRu,
    titleRo: effectiveRo,
    shortTitleRu: effectiveRu.slice(0, 20),
    shortTitleRo: effectiveRo.slice(0, 20),
  };
  const next = [...all];
  next[idx] = updated;
  writeStorage(STORAGE_KEYS.customSubjects, next);
  return updated;
}

export function hydrateCustomSubjectsFromCloud(
  parentUid: string,
  items: Array<{ id: string; titleRu: string; titleRo: string }>,
): void {
  if (!parentUid || parentUid === 'local' || parentUid === 'demo' || items.length === 0) return;
  const existing = readAllCustomSubjectsRaw();
  const byKey = new Map<string, CustomSubjectRecord>();
  for (const item of existing) {
    byKey.set(`${item.parentUid}::${item.id}`, item);
  }
  let changed = false;
  for (const cloudItem of items) {
    if (!isValidSubjectId(cloudItem.id)) continue;
    const titleRu = cloudItem.titleRu.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax);
    const titleRo = cloudItem.titleRo.trim().slice(0, BLUEPRINT_LIMITS.subjectTitleMax);
    if (!titleRu && !titleRo) continue;
    const key = `${parentUid}::${cloudItem.id}`;
    const prev = byKey.get(key);
    const nextRu = titleRu || titleRo;
    const nextRo = titleRo || titleRu;
    if (!prev || prev.titleRu !== nextRu || prev.titleRo !== nextRo) {
      byKey.set(key, {
        id: cloudItem.id,
        parentUid,
        titleRu: nextRu,
        titleRo: nextRo,
        shortTitleRu: nextRu.slice(0, 20),
        shortTitleRo: nextRo.slice(0, 20),
        createdAt: prev?.createdAt ?? new Date().toISOString(),
      });
      changed = true;
    }
  }
  if (changed) {
    writeStorage(STORAGE_KEYS.customSubjects, Array.from(byKey.values()));
  }
}

export function listSubjects(parentUid?: string | null): SubjectDefinition[] {
  const custom = listCustomSubjects(parentUid).map(toSubjectDefinition);
  return [...SUBJECTS, ...custom];
}

export function listAllSubjects(parentUid?: string | null): SubjectDefinition[] {
  return listSubjects(parentUid);
}

export function getSubjectById(
  subjectId: SubjectId,
  parentUid?: string | null,
): SubjectDefinition | undefined {
  const standard = SUBJECTS.find((subject) => subject.id === subjectId);
  if (standard) return standard;
  if (parentUid) {
    const custom = listCustomSubjects(parentUid).find((item) => item.id === subjectId);
    if (custom) return toSubjectDefinition(custom);
  }
  return undefined;
}

export function resolveSubjectTitle(
  subjectId: SubjectId,
  lang: UiLanguage,
  parentUid?: string | null,
): string {
  const found = getSubjectById(subjectId, parentUid);
  if (found) {
    return lang === 'ro' ? found.titleRo : found.titleRu;
  }
  return subjectId.replace(/^custom_/, '').replace(/_/g, ' ');
}

export function resolveSubjectShortTitle(
  subjectId: SubjectId,
  lang: UiLanguage,
  parentUid?: string | null,
): string {
  const found = getSubjectById(subjectId, parentUid);
  if (found) {
    return lang === 'ro' ? found.shortTitleRo : found.shortTitleRu ?? found.titleRu;
  }
  return subjectId.replace(/^custom_/, '').replace(/_/g, ' ').slice(0, 18);
}

export function resolveSubjectDescription(
  subjectId: SubjectId,
  grade: GradeLevel,
  lang: UiLanguage,
  parentUid?: string | null,
): string {
  const g = formatGradeLabel(grade, lang);
  const found = getSubjectById(subjectId, parentUid);
  if (found?.isCustom) {
    return lang === 'ro'
      ? `${g} · Materie adăugată de părinte, pregătită pentru manual și fragmente.`
      : `${g} · Предмет, добавленный родителем, готов к загрузке учебника и тем.`;
  }
  if (found) {
    const raw = lang === 'ro' ? found.descriptionRo : found.descriptionRu;
    return raw.replace(/^(Clasele (?:I|V)–XII|(?:1|5)–12 классы)/, g);
  }
  return lang === 'ro'
    ? `${g} · Materie pregătită pentru manual și fragmente.`
    : `${g} · Предмет, готовый к загрузке учебника и тем.`;
}

export function getSubjectApiLabels(
  subjectId: SubjectId,
  parentUid?: string | null,
): { subjectNameRu: string; subjectNameRo: string } {
  const found = getSubjectById(subjectId, parentUid);
  if (found) {
    return {
      subjectNameRu: found.titleRu,
      subjectNameRo: found.titleRo,
    };
  }
  const fallback = subjectId.replace(/^custom_/, '').replace(/_/g, ' ');
  return { subjectNameRu: fallback, subjectNameRo: fallback };
}

export function listTextbookUnits(subjectId?: SubjectId): TextbookUnit[] {
  const units = readStorage<TextbookUnit[]>(STORAGE_KEYS.textbookUnits, []);
  if (!subjectId) return units;
  return units.filter((unit) => unit.subjectId === subjectId);
}

export function listLessons(subjectId?: SubjectId): LessonEntry[] {
  const lessons = readStorage<LessonEntry[]>(STORAGE_KEYS.lessons, []);
  if (!subjectId) return lessons;
  return lessons.filter((lesson) => lesson.subjectId === subjectId);
}

export function saveTextbookUnits(units: TextbookUnit[]): void {
  writeStorage(STORAGE_KEYS.textbookUnits, units);
}

export function saveLessons(lessons: LessonEntry[]): void {
  writeStorage(STORAGE_KEYS.lessons, lessons);
}

export function getTextbookCounts(subjectId: SubjectId): {
  unitsCount: number;
  lessonsCount: number;
} {
  return {
    unitsCount: listTextbookUnits(subjectId).length,
    lessonsCount: listLessons(subjectId).length,
  };
}
