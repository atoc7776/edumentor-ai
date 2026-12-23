import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { SubjectId } from '@/src/shared/types';
import { SUBJECTS } from './subjects';
import type { LessonEntry, SubjectDefinition, TextbookUnit } from './types';

export function listSubjects(): SubjectDefinition[] {
  return SUBJECTS;
}

export function getSubjectById(subjectId: SubjectId): SubjectDefinition | undefined {
  return SUBJECTS.find((subject) => subject.id === subjectId);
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
