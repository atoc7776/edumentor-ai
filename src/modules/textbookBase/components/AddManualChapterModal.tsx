import { useEffect, useState } from 'react';
import { BookPlus, Loader2, X } from 'lucide-react';
import type { UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { countWords } from '../chunker';
import { normalizeChapterTextForSave, parsePageRangeString } from '../ocrCleanup';
import type { AddBatchResult } from '../repository';
import type { ChunkDraft, TextbookRecord } from '../types';

interface AddManualChapterModalProps {
  book: TextbookRecord;
  uiLang: UiLanguage;
  busy: boolean;
  onClose: () => void;
  onSaveChapter: (bookId: string, drafts: ChunkDraft[]) => Promise<AddBatchResult | null>;
}

/**
 * Разбивает большой текст главы на части строго по границам абзацев,
 * чтобы каждая часть помещалась в лимит документа Firestore, НЕ меняя название главы.
 */
function splitChapterTextByMaxChars(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const paragraphs = text.split(/\n{2,}/);
  const parts: string[] = [];
  let buffer = '';

  const pushOversizedParagraph = (para: string) => {
    let cursor = 0;
    while (cursor < para.length) {
      if (para.length - cursor <= maxChars) {
        parts.push(para.slice(cursor).trim());
        break;
      }
      let cut = para.lastIndexOf('\n', cursor + maxChars);
      if (cut <= cursor + Math.floor(maxChars * 0.5)) {
        cut = para.lastIndexOf(' ', cursor + maxChars);
      }
      if (cut <= cursor + Math.floor(maxChars * 0.5)) {
        cut = cursor + maxChars;
      }
      const chunk = para.slice(cursor, cut).trim();
      if (chunk) parts.push(chunk);
      cursor = cut;
      while (cursor < para.length && /\s/.test(para[cursor])) cursor += 1;
    }
  };

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;

    if (!buffer) {
      if (trimmed.length <= maxChars) {
        buffer = trimmed;
      } else {
        pushOversizedParagraph(trimmed);
      }
      continue;
    }

    if (buffer.length + 2 + trimmed.length <= maxChars) {
      buffer = `${buffer}\n\n${trimmed}`;
    } else {
      parts.push(buffer);
      if (trimmed.length <= maxChars) {
        buffer = trimmed;
      } else {
        buffer = '';
        pushOversizedParagraph(trimmed);
      }
    }
  }

  if (buffer) parts.push(buffer);
  return parts.filter(Boolean);
}

export function AddManualChapterModal({
  book,
  uiLang,
  busy,
  onClose,
  onSaveChapter,
}: AddManualChapterModalProps) {
  const [chapterTitle, setChapterTitle] = useState('');
  const [pagesInput, setPagesInput] = useState('');
  const [chapterText, setChapterText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setChapterTitle('');
    setPagesInput('');
    setChapterText('');
    setFormError(null);
  }, [book.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;

    const exactTitle = chapterTitle.trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax);
    if (!exactTitle) {
      setFormError(
        uiLang === 'ru'
          ? 'Укажите название главы.'
          : 'Introdu titlul capitolului.',
      );
      return;
    }

    const normalized = normalizeChapterTextForSave(chapterText);
    if (!normalized.text) {
      setFormError(
        uiLang === 'ru'
          ? 'Вставьте текст или конспект главы.'
          : 'Inserează textul sau conspectul capitolului.',
      );
      return;
    }

    setFormError(null);
    const { pageStart, pageEnd } = parsePageRangeString(pagesInput, 1);
    const safeStart = Math.max(1, Math.min(pageStart, BLUEPRINT_LIMITS.chunkPageMax));
    const safeEnd = Math.max(safeStart, Math.min(pageEnd, BLUEPRINT_LIMITS.chunkPageMax));
    const parts = splitChapterTextByMaxChars(normalized.text, BLUEPRINT_LIMITS.chunkTextMax);

    const drafts: ChunkDraft[] = parts.map((partText, idx) => {
      const interpolatedPage =
        parts.length > 1 && safeEnd > safeStart
          ? Math.round(safeStart + ((safeEnd - safeStart) * idx) / (parts.length - 1))
          : safeStart;

      return {
        // Одинаковое значение chapter === topic служит явным признаком главы пользователя и сохраняется дословно
        chapter: exactTitle.slice(0, BLUEPRINT_LIMITS.chunkChapterMax),
        topic: exactTitle.slice(0, BLUEPRINT_LIMITS.chunkTopicMax),
        page: interpolatedPage,
        pageEnd: parts.length === 1 ? safeEnd : undefined,
        text: partText,
        wordCount: Math.max(1, Math.min(countWords(partText), 2500)),
        chunkIndex: idx,
        needsReview: false,
      };
    });

    const result = await onSaveChapter(book.id, drafts);
    if (result && (result.saved.length > 0 || (result.skippedDuplicateChunksCount ?? 0) > 0)) {
      onClose();
    }
  };

  const wordPreview = countWords(chapterText);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141923]/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-chapter-modal-title"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E6EC] px-6 py-4">
          <div className="min-w-0 space-y-0.5">
            <h3
              id="manual-chapter-modal-title"
              className="flex items-center gap-2 font-editorial text-lg font-semibold text-[#141923]"
            >
              <BookPlus className="h-5 w-5 shrink-0 text-[#1E4E68]" aria-hidden="true" />
              <span>
                {uiLang === 'ru' ? 'Добавить главу вручную' : 'Adaugă capitol manual'}
              </span>
            </h3>
            <p className="truncate text-xs text-[#6E7C8E]">{book.title}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={uiLang === 'ru' ? 'Закрыть' : 'Închide'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6E7C8E] hover:bg-[#F0F2F5] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <p className="rounded-xl bg-[#F4F8FA] px-3.5 py-2.5 text-xs leading-relaxed text-[#3F4D5E]">
            {uiLang === 'ru'
              ? 'Название главы сохраняется дословно и будет использоваться при привязке тестов. Перед сохранением убираются только точные дубли абзацев и лишние переносы (0 запросов к Gemini API).'
              : 'Titlul capitolului se păstrează exact și va fi folosit la legarea testelor. Înainte de salvare se elimină doar paragrafele identice duplicate și rândurile goale în exces (0 cereri Gemini API).'}
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
            <div className="space-y-1.5">
              <label
                htmlFor="manual-chapter-title"
                className="block text-xs font-medium text-[#141923]"
              >
                {uiLang === 'ru' ? 'Название главы *' : 'Titlul capitolului *'}
              </label>
              <input
                id="manual-chapter-title"
                type="text"
                autoFocus
                maxLength={BLUEPRINT_LIMITS.chunkTopicMax}
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                placeholder={
                  uiLang === 'ru'
                    ? 'Например: § 1. Питание и здоровье'
                    : 'De exemplu: § 1. Alimentația și sănătatea'
                }
                className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3.5 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:border-[#1E4E68] focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="manual-chapter-pages"
                className="block text-xs font-medium text-[#141923]"
              >
                {uiLang === 'ru' ? 'Страницы (опц.)' : 'Pagini (opț.)'}
              </label>
              <input
                id="manual-chapter-pages"
                type="text"
                maxLength={32}
                value={pagesInput}
                onChange={(e) => setPagesInput(e.target.value)}
                placeholder={uiLang === 'ru' ? '12–15' : '12–15'}
                className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3.5 text-sm tabular-nums text-[#141923] placeholder:text-[#6E7C8E] focus:border-[#1E4E68] focus:bg-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="manual-chapter-text"
                className="block text-xs font-medium text-[#141923]"
              >
                {uiLang === 'ru' ? 'Текст или конспект главы *' : 'Textul sau conspectul capitolului *'}
              </label>
              <span className="text-[11px] text-[#6E7C8E] tabular-nums">
                {wordPreview} {uiLang === 'ru' ? 'слов' : 'cuv.'}
              </span>
            </div>
            <textarea
              id="manual-chapter-text"
              rows={9}
              value={chapterText}
              onChange={(e) => setChapterText(e.target.value)}
              placeholder={
                uiLang === 'ru'
                  ? 'Вставьте текст главы или ваш конспект...'
                  : 'Inserează textul capitolului sau conspectul...'
              }
              className="w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] p-3.5 text-sm leading-relaxed text-[#141923] placeholder:text-[#6E7C8E] focus:border-[#1E4E68] focus:bg-white"
            />
          </div>

          {formError && (
            <p className="rounded-xl bg-[#FDF2F2] px-3.5 py-2.5 text-xs text-[#9F2B2B]" role="alert">
              {formError}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2E6EC] px-6 py-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-[#E2E6EC] bg-white px-4 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9] disabled:opacity-50"
          >
            {uiLang === 'ru' ? 'Отмена' : 'Anulează'}
          </button>
          <button
            type="submit"
            disabled={busy || !chapterTitle.trim() || !chapterText.trim()}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 text-xs font-semibold text-white hover:bg-[#173E53] disabled:opacity-50"
          >
            {busy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>{uiLang === 'ru' ? 'Сохранение…' : 'Se salvează…'}</span>
              </>
            ) : (
              <span>{uiLang === 'ru' ? 'Сохранить главу' : 'Salvează capitolul'}</span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
