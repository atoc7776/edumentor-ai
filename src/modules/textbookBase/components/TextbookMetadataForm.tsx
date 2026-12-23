import { useEffect, useState } from 'react';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import type { SubjectId } from '@/src/shared/types';
import type { TextbookMetadataInput, TextbookRecord } from '../types';

interface TextbookMetadataFormProps {
  subjectId: SubjectId;
  subjectTitleRu: string;
  subjectTitleRo: string;
  existing: TextbookRecord | null;
  busy: boolean;
  onSave: (input: TextbookMetadataInput) => Promise<void>;
  onCancel?: () => void;
}

export function TextbookMetadataForm({
  subjectId,
  subjectTitleRu,
  subjectTitleRo,
  existing,
  busy,
  onSave,
  onCancel,
}: TextbookMetadataFormProps) {
  const [title, setTitle] = useState(existing?.title ?? '');
  const [authors, setAuthors] = useState(existing?.authors ?? '');
  const [publisher, setPublisher] = useState(existing?.publisher ?? '');
  const [year, setYear] = useState(existing ? String(existing.year) : '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(existing?.title ?? '');
    setAuthors(existing?.authors ?? '');
    setPublisher(existing?.publisher ?? '');
    setYear(existing ? String(existing.year) : '');
    setError(null);
  }, [existing, subjectId]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Укажите реальное название учебника.');
      return;
    }

    const parsedYear = Number(year);
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < BLUEPRINT_LIMITS.textbookYearMin ||
      parsedYear > BLUEPRINT_LIMITS.textbookYearMax
    ) {
      setError(
        `Укажите год издания в диапазоне ${BLUEPRINT_LIMITS.textbookYearMin}–${BLUEPRINT_LIMITS.textbookYearMax}.`,
      );
      return;
    }

    await onSave({
      subjectId,
      title: trimmedTitle,
      authors: authors.trim(),
      publisher: publisher.trim(),
      year: parsedYear,
    });
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-5"
    >
      <div className="space-y-1">
        <p className="text-xs font-medium text-[#6E7C8E]">
          {subjectTitleRo} · {subjectTitleRu} · 6 класс · Румынский язык
        </p>
        <h3 className="font-editorial text-xl font-semibold text-[#141923]">
          {existing ? 'Редактировать метаданные учебника' : 'Добавить метаданные учебника'}
        </h3>
        <p className="text-sm text-[#526071]">
          Заполните данные реального печатного или PDF-учебника. Оригинальный PDF никуда не
          загружается — в коллекцию <code>textbooks</code> сохраняются только эти поля.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="tb-title" className="block text-sm font-medium text-[#141923]">
            Название учебника *
          </label>
          <input
            id="tb-title"
            type="text"
            maxLength={BLUEPRINT_LIMITS.textbookTitleMax}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Например, название с обложки вашего учебника"
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <label htmlFor="tb-authors" className="block text-sm font-medium text-[#141923]">
            Авторы
          </label>
          <input
            id="tb-authors"
            type="text"
            maxLength={BLUEPRINT_LIMITS.textbookAuthorsMax}
            value={authors}
            onChange={(event) => setAuthors(event.target.value)}
            placeholder="Укажите авторов с титульной страницы"
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tb-publisher" className="block text-sm font-medium text-[#141923]">
            Издательство
          </label>
          <input
            id="tb-publisher"
            type="text"
            maxLength={BLUEPRINT_LIMITS.textbookPublisherMax}
            value={publisher}
            onChange={(event) => setPublisher(event.target.value)}
            placeholder="Название издательства"
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="tb-year" className="block text-sm font-medium text-[#141923]">
            Год издания *
          </label>
          <input
            id="tb-year"
            type="number"
            inputMode="numeric"
            min={BLUEPRINT_LIMITS.textbookYearMin}
            max={BLUEPRINT_LIMITS.textbookYearMax}
            value={year}
            onChange={(event) => setYear(event.target.value)}
            placeholder="ГГГГ"
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] tabular-nums placeholder:text-[#6E7C8E] focus:bg-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#F6F7F9] px-4 py-3 text-xs text-[#526071]">
        <div>
          <span className="text-[#6E7C8E]">Предмет:</span>{' '}
          <span className="font-medium text-[#141923]">{subjectTitleRo}</span>
        </div>
        <div>
          <span className="text-[#6E7C8E]">Класс:</span>{' '}
          <span className="font-medium text-[#141923]">6</span>
        </div>
        <div>
          <span className="text-[#6E7C8E]">Язык:</span>{' '}
          <span className="font-medium text-[#141923]">ro</span>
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
          {busy ? 'Сохранение...' : existing ? 'Сохранить изменения' : 'Сохранить учебник'}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 py-2.5 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
          >
            Отмена
          </button>
        )}
      </div>
    </form>
  );
}
