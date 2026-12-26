import type { UiLanguage } from './types';

/**
 * Возвращает ключ учебного года вида "2025-2026" (сентябрь–декабрь -> год-(год+1),
 * январь–август -> (год-1)-год). Подходит для школ Молдовы, Румынии и СНГ.
 */
export function getAcademicYearForDate(value?: string | Date | null): string {
  const date =
    value instanceof Date
      ? value
      : typeof value === 'string' && value.trim()
        ? new Date(value)
        : new Date();
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const year = validDate.getUTCFullYear();
  const month = validDate.getUTCMonth(); // 0 = Jan, 8 = Sep
  const startYear = month >= 8 ? year : year - 1;
  return `${startYear}-${startYear + 1}`;
}

export function getCurrentAcademicYear(): string {
  return getAcademicYearForDate(new Date());
}

export function sanitizeAcademicYear(raw: unknown, fallbackDate?: string | null): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/[–—]/g, '-');
    if (/^\d{4}-\d{4}$/.test(trimmed) || /^\d{4}$/.test(trimmed)) {
      return trimmed.slice(0, 16);
    }
  }
  return getAcademicYearForDate(fallbackDate);
}

export function formatAcademicYearLabel(yearKey: string, uiLang: UiLanguage): string {
  const normalized = yearKey.replace('-', '–');
  if (uiLang === 'ro') {
    return `an școlar ${normalized}`;
  }
  return `${normalized} уч. год`;
}

export function formatAcademicYearShort(yearKey: string): string {
  return yearKey.replace('-', '–');
}

export function compareAcademicYearsDesc(a: string, b: string): number {
  const numA = parseInt(a.slice(0, 4), 10) || 0;
  const numB = parseInt(b.slice(0, 4), 10) || 0;
  return numB - numA;
}
