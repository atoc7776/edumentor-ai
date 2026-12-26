import { useEffect, useState } from 'react';
import { UI_TEXT, formatGradeLabel, interpolate } from '@/src/shared/i18n';
import { GRADE_LEVELS, type GradeLevel, type SubjectId, type UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { listSubjects, resolveSubjectTitle } from '../service';
import type { SubjectDefinition, TextbookMetadataInput, TextbookRecord } from '../types';

interface TextbookMetadataFormProps {
  subjectId: SubjectId;
  subjects?: SubjectDefinition[];
  students?: Array<{ id: string; displayName: string; grade: GradeLevel; language: 'ru' | 'ro' }>;
  defaultStudentId?: string;
  ownerUid?: string | null;
  defaultGrade: GradeLevel;
  defaultLanguage?: 'ru' | 'ro';
  uiLang: UiLanguage;
  existing: TextbookRecord | null;
  busy: boolean;
  onChangeSubject?: (subjectId: SubjectId) => void;
  onSave: (input: TextbookMetadataInput) => Promise<void>;
  onCancel?: () => void;
}

export function TextbookMetadataForm({
  subjectId,
  subjects,
  students = [],
  defaultStudentId,
  ownerUid = null,
  defaultGrade,
  defaultLanguage = 'ro',
  uiLang,
  existing,
  busy,
  onChangeSubject,
  onSave,
  onCancel,
}: TextbookMetadataFormProps) {
  const availableSubjects = subjects ?? listSubjects(ownerUid);
  const t = UI_TEXT[uiLang].textbookMeta;
  const c = UI_TEXT[uiLang].common;

  const [title, setTitle] = useState(existing?.title ?? '');
  const [authors, setAuthors] = useState(existing?.authors ?? '');
  const [publisher, setPublisher] = useState(existing?.publisher ?? '');
  const [year, setYear] = useState(existing ? String(existing.year) : '');
  const [grade, setGrade] = useState<GradeLevel>(existing?.grade ?? defaultGrade);
  const [language, setLanguage] = useState<UiLanguage>(existing?.language ?? defaultLanguage);
  const [studentId, setStudentId] = useState<string>(existing?.studentId ?? defaultStudentId ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(existing?.title ?? '');
    setAuthors(existing?.authors ?? '');
    setPublisher(existing?.publisher ?? '');
    setYear(existing ? String(existing.year) : '');
    setGrade(existing?.grade ?? defaultGrade);
    setLanguage(existing?.language ?? defaultLanguage);
    setStudentId(existing?.studentId ?? defaultStudentId ?? '');
    setError(null);
  }, [existing, subjectId, defaultGrade, defaultLanguage, defaultStudentId]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError(t.errTitle);
      return;
    }

    const parsedYear = Number(year);
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < BLUEPRINT_LIMITS.textbookYearMin ||
      parsedYear > BLUEPRINT_LIMITS.textbookYearMax
    ) {
      setError(
        interpolate(t.errYear, {
          min: BLUEPRINT_LIMITS.textbookYearMin,
          max: BLUEPRINT_LIMITS.textbookYearMax,
        }),
      );
      return;
    }

    await onSave({
      subjectId,
      ...(studentId ? { studentId } : {}),
      title: trimmedTitle,
      authors: authors.trim(),
      publisher: publisher.trim(),
      year: parsedYear,
      grade,
      language,
    });
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-5"
    >
      <div className="space-y-1">
        <p className="text-xs font-medium text-[#6E7C8E]">
          {resolveSubjectTitle(subjectId, uiLang, ownerUid)} · {formatGradeLabel(grade, uiLang)} ·{' '}
          {language.toUpperCase()}
        </p>
        <h3 className="font-editorial text-xl font-semibold text-[#141923]">
          {existing ? t.editTitle : t.addTitle}
        </h3>
        <p className="text-sm text-[#526071]">{t.desc}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {students.length > 0 && (
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="tb-meta-student" className="block text-sm font-medium text-[#141923]">
              {uiLang === 'ru' ? 'Профиль ребёнка' : 'Profilul copilului'}
            </label>
            <select
              id="tb-meta-student"
              value={studentId}
              onChange={(event) => {
                const nextId = event.target.value;
                setStudentId(nextId);
                const found = students.find((s) => s.id === nextId);
                if (found && !existing) {
                  setGrade(found.grade);
                  setLanguage(found.language);
                }
              }}
              className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923] focus:bg-white"
            >
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.displayName} ({formatGradeLabel(st.grade, uiLang)} · {st.language.toUpperCase()})
                </option>
              ))}
            </select>
          </div>
        )}
        {onChangeSubject && (
          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="tb-meta-subject" className="block text-sm font-medium text-[#141923]">
              {uiLang === 'ru' ? 'Предмет' : 'Materia'}
            </label>
            <select
              id="tb-meta-subject"
              value={subjectId}
              onChange={(event) => onChangeSubject(event.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923] focus:bg-white"
            >
              {availableSubjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {resolveSubjectTitle(subj.id, uiLang, ownerUid)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="tb-title" className="block text-sm font-medium text-[#141923]">
            {t.titleLabel}
          </label>
          <input
            id="tb-title"
            type="text"
            maxLength={BLUEPRINT_LIMITS.textbookTitleMax}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={t.titlePlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="tb-authors" className="block text-sm font-medium text-[#141923]">
            {t.authorsLabel}
          </label>
          <input
            id="tb-authors"
            type="text"
            maxLength={BLUEPRINT_LIMITS.textbookAuthorsMax}
            value={authors}
            onChange={(event) => setAuthors(event.target.value)}
            placeholder={t.authorsPlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tb-publisher" className="block text-sm font-medium text-[#141923]">
            {t.publisherLabel}
          </label>
          <input
            id="tb-publisher"
            type="text"
            maxLength={BLUEPRINT_LIMITS.textbookPublisherMax}
            value={publisher}
            onChange={(event) => setPublisher(event.target.value)}
            placeholder={t.publisherPlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tb-year" className="block text-sm font-medium text-[#141923]">
            {t.yearLabel}
          </label>
          <input
            id="tb-year"
            type="number"
            inputMode="numeric"
            min={BLUEPRINT_LIMITS.textbookYearMin}
            max={BLUEPRINT_LIMITS.textbookYearMax}
            value={year}
            onChange={(event) => setYear(event.target.value)}
            placeholder={uiLang === 'ru' ? 'ГГГГ' : 'AAAA'}
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] tabular-nums placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tb-grade" className="block text-sm font-medium text-[#141923]">
            {t.gradeLabel}
          </label>
          <select
            id="tb-grade"
            value={grade}
            onChange={(event) => setGrade(Number(event.target.value) as GradeLevel)}
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923] focus:bg-white"
          >
            {GRADE_LEVELS.map((g) => (
              <option key={g} value={g}>
                {formatGradeLabel(g, uiLang)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tb-language" className="block text-sm font-medium text-[#141923]">
            {t.langLabel}
          </label>
          <select
            id="tb-language"
            value={language}
            onChange={(event) => setLanguage(event.target.value === 'ru' ? 'ru' : 'ro')}
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923] focus:bg-white"
          >
            <option value="ro">Română (RO)</option>
            <option value="ru">Русский (RU)</option>
          </select>
        </div>
      </div>

      {error && (
        <p className="rounded-xl bg-[#FDF2F2] px-4 py-2.5 text-sm text-[#9F2B2B]" role="alert">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {busy ? t.saving : existing ? c.saveChanges : t.saveCreate}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2.5 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
          >
            {c.cancel}
          </button>
        )}
      </div>
    </form>
  );
}
