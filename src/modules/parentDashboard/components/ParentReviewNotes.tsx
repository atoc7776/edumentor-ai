import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Download, Plus, Trash2 } from 'lucide-react';
import type { ParentDashboardSnapshot } from '../types';
import {
  addParentReviewNote,
  buildParentReviewReportText,
  listParentReviewNotes,
  removeParentReviewNote,
  type ParentReviewNote,
  type ReviewNoteSubject,
} from '../reviewNotesService';

interface ParentReviewNotesProps {
  parentUid: string | null;
  studentName: string;
  snapshot: ParentDashboardSnapshot;
}

const SUBJECT_LABEL_RU: Record<ReviewNoteSubject, string> = {
  general: 'Общее',
  limba_romana: 'Румынский язык',
  istorie: 'История',
};

export function ParentReviewNotes({
  parentUid,
  studentName,
  snapshot,
}: ParentReviewNotesProps) {
  const [notes, setNotes] = useState<ParentReviewNote[]>(() => listParentReviewNotes(parentUid));
  const [subject, setSubject] = useState<ReviewNoteSubject>('limba_romana');
  const [draft, setDraft] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setNotes(listParentReviewNotes(parentUid));
  }, [parentUid]);

  const showNotice = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage((prev) => (prev === msg ? null : prev)), 3000);
  };

  const handleAddNote = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    setNotes(addParentReviewNote(parentUid, subject, draft));
    setDraft('');
    showNotice('Заметка сохранена локально.');
  };

  const handleDeleteNote = (noteId: string) => {
    setNotes(removeParentReviewNote(parentUid, noteId));
  };

  const handleCopyReport = async () => {
    const text = buildParentReviewReportText({ studentName, snapshot, notes });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const helper = document.createElement('textarea');
        helper.value = text;
        helper.setAttribute('readonly', 'true');
        helper.style.position = 'fixed';
        helper.style.left = '-9999px';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
      setCopied(true);
      showNotice('Сводка скопирована в буфер обмена.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showNotice('Не удалось скопировать. Используйте кнопку «Скачать .txt».');
    }
  };

  const handleDownloadReport = () => {
    const text = buildParentReviewReportText({ studentName, snapshot, notes });
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `edumentor-review-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotice('Файл сводки (.txt) скачан.');
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-6" lang="ru">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-[#141923]">Заметки проверки</h2>
          <p className="mt-0.5 text-xs text-[#6E7C8E]">
            Фиксируйте замечания по румынскому языку и истории, копируйте или выгружайте список
            проблемных тем и вопросов из тестов.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 text-xs font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#1E6B4F]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#526071]" aria-hidden="true" />
            )}
            <span>{copied ? 'Скопировано' : 'Копировать сводку'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadReport}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 text-xs font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-[#526071]" aria-hidden="true" />
            <span>Скачать .txt</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleAddNote} className="flex flex-col gap-2.5 sm:flex-row">
        <label className="sr-only" htmlFor="review-note-subject">
          Предмет заметки
        </label>
        <select
          id="review-note-subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value as ReviewNoteSubject)}
          className="min-h-[42px] rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-3 text-xs font-medium text-[#141923] outline-none focus:border-[#1E4E68]"
        >
          <option value="limba_romana">Румынский язык</option>
          <option value="istorie">История</option>
          <option value="general">Общее</option>
        </select>

        <label className="sr-only" htmlFor="review-note-input">
          Текст заметки
        </label>
        <input
          id="review-note-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={600}
          placeholder="Например: перепроверить диакритики на стр. 24 или добавить фрагмент темы..."
          className="min-h-[42px] flex-1 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-3.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68]"
        />

        <button
          type="submit"
          disabled={!draft.trim()}
          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Добавить</span>
        </button>
      </form>

      {statusMessage && <p className="text-xs font-medium text-[#1E4E68]">{statusMessage}</p>}

      {notes.length === 0 ? (
        <p className="text-xs text-[#6E7C8E]">
          Заметок пока нет. Здесь удобно хранить короткие пометки при проверке ответов и тестов.
        </p>
      ) : (
        <ul className="divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
          {notes.map((note) => (
            <li key={note.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs text-[#6E7C8E] tabular-nums">
                  {SUBJECT_LABEL_RU[note.subject]} · {note.createdAt.slice(0, 10)}
                </p>
                <p className="text-sm text-[#141923]">{note.text}</p>
              </div>
              <button
                type="button"
                aria-label="Удалить заметку"
                onClick={() => handleDeleteNote(note.id)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6E7C8E] transition-colors hover:bg-[#F0F2F5] hover:text-[#9F2B2B]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
