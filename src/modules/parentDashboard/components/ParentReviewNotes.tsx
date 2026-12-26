import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Download, NotebookPen, Plus, Trash2 } from 'lucide-react';
import {
  listActiveBooksForStudent,
  listSubjects,
  resolveSubjectShortTitle,
} from '@/src/modules/textbookBase';
import { DEMO_TEXTBOOKS } from '@/src/shared/demoData';
import { UI_TEXT } from '@/src/shared/i18n';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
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
  studentId?: string | null;
  studentGrade?: GradeLevel | null;
  activeSubjectIds?: SubjectId[];
  studentName: string;
  snapshot: ParentDashboardSnapshot;
  uiLang: UiLanguage;
  isDemoMode?: boolean;
  defaultExpanded?: boolean;
}

export function ParentReviewNotes({
  parentUid,
  studentId = null,
  studentGrade = null,
  activeSubjectIds,
  studentName,
  snapshot,
  uiLang,
  isDemoMode = false,
  defaultExpanded = false,
}: ParentReviewNotesProps) {
  const t = UI_TEXT[uiLang].reviewNotes;
  const demoText = UI_TEXT[uiLang].demo;
  const effectiveOwnerUid = isDemoMode ? null : parentUid;

  // Только реальные предметы выбранного ребёнка (из его профиля, загруженных учебников и истории)
  const availableSubjects = useMemo(() => {
    const allSubjects = listSubjects(effectiveOwnerUid);
    if (isDemoMode) {
      const demoIds = new Set<SubjectId>(DEMO_TEXTBOOKS.map((book) => book.subjectId));
      return allSubjects.filter((item) => demoIds.has(item.id));
    }

    const realIds = new Set<SubjectId>();
    if (activeSubjectIds) {
      activeSubjectIds.forEach((id) => realIds.add(id));
    }
    if (studentId) {
      const books = listActiveBooksForStudent(parentUid, {
        studentId,
        grade: studentGrade ?? undefined,
      });
      books.forEach((book) => realIds.add(book.subjectId));
    }
    snapshot.subjects.forEach((entry) => {
      if (
        entry.progress.sessionsCount > 0 ||
        entry.progress.quizAttemptsCount > 0 ||
        entry.progress.unresolvedErrorsCount > 0
      ) {
        realIds.add(entry.definition.id);
      }
    });
    snapshot.problemTopics.forEach((topic) => realIds.add(topic.subjectId));

    return allSubjects.filter((item) => realIds.has(item.id));
  }, [activeSubjectIds, effectiveOwnerUid, isDemoMode, parentUid, snapshot.problemTopics, snapshot.subjects, studentGrade, studentId]);

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [notes, setNotes] = useState<ParentReviewNote[]>(() =>
    isDemoMode ? [] : listParentReviewNotes(parentUid),
  );
  const [subject, setSubject] = useState<ReviewNoteSubject>('general');
  const [draft, setDraft] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setNotes(isDemoMode ? [] : listParentReviewNotes(parentUid));
  }, [isDemoMode, parentUid]);

  useEffect(() => {
    if (subject !== 'general' && !availableSubjects.some((item) => item.id === subject)) {
      setSubject('general');
    }
  }, [availableSubjects, subject]);

  const subjectLabel = (key: ReviewNoteSubject) =>
    key === 'general' ? t.general : resolveSubjectShortTitle(key, uiLang, effectiveOwnerUid);

  const showNotice = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage((prev) => (prev === msg ? null : prev)), 3000);
  };

  const handleAddNote = (event: FormEvent) => {
    event.preventDefault();
    if (isDemoMode || !draft.trim()) return;
    setNotes(addParentReviewNote(parentUid, subject, draft));
    setDraft('');
    showNotice(t.savedNotice);
  };

  const handleDeleteNote = (noteId: string) => {
    if (isDemoMode) return;
    setNotes(removeParentReviewNote(parentUid, noteId));
  };

  const handleCopyReport = async () => {
    const text = buildParentReviewReportText({ studentName, snapshot, notes, parentUid: effectiveOwnerUid });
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
      showNotice(t.copiedNotice);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showNotice(t.copyFailNotice);
    }
  };

  const handleDownloadReport = () => {
    const text = buildParentReviewReportText({ studentName, snapshot, notes, parentUid: effectiveOwnerUid });
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `edumentor-tutor-summary-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotice(t.downloadNotice);
  };

  return (
    <div className="rounded-2xl border border-[#E2E6EC] bg-white" lang={uiLang}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[#FAFBFC] rounded-2xl"
      >
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F0F2F5] text-[#1E4E68]">
            <NotebookPen className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-editorial text-base font-semibold text-[#141923]">
              {t.title}
              {notes.length > 0 ? (
                <span className="ml-2 font-sans text-xs font-medium text-[#6E7C8E] tabular-nums">
                  ({notes.length})
                </span>
              ) : null}
            </h2>
            <p className="text-xs leading-relaxed text-[#6E7C8E]">{t.subtitle}</p>
          </div>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#526071]">
          {expanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-[#E2E6EC] px-5 pb-5 pt-4">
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
              <span>{copied ? t.copied : t.copyBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadReport}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 text-xs font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-[#526071]" aria-hidden="true" />
              <span>{t.downloadBtn}</span>
            </button>
          </div>

          <form onSubmit={handleAddNote} className="flex flex-col gap-2.5 sm:flex-row">
            <select
              id="review-note-subject"
              aria-label={t.title}
              disabled={isDemoMode}
              value={subject}
              onChange={(e) => setSubject(e.target.value as ReviewNoteSubject)}
              className="min-h-[42px] rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-3 text-xs font-medium text-[#141923] outline-none focus:border-[#1E4E68] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="general">{t.general}</option>
              {availableSubjects.map((item) => (
                <option key={item.id} value={item.id}>
                  {uiLang === 'ro' ? item.shortTitleRo : item.shortTitleRu ?? item.titleRu}
                </option>
              ))}
            </select>

            <input
              id="review-note-input"
              type="text"
              disabled={isDemoMode}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={600}
              placeholder={isDemoMode ? demoText.notesReadOnly : t.placeholder}
              className="min-h-[42px] flex-1 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-3.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] disabled:cursor-not-allowed disabled:opacity-50"
            />

            <button
              type="submit"
              disabled={isDemoMode || !draft.trim()}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.addBtn}</span>
            </button>
          </form>

          {statusMessage && <p className="text-xs font-medium text-[#1E4E68]">{statusMessage}</p>}

          {notes.length === 0 ? (
            <p className="text-xs text-[#6E7C8E]">{t.empty}</p>
          ) : (
            <ul className="divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
              {notes.map((note) => (
                <li key={note.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs text-[#6E7C8E] tabular-nums">
                      {subjectLabel(note.subject)} · {note.createdAt.slice(0, 10)}
                    </p>
                    <p className="text-sm text-[#141923]">{note.text}</p>
                  </div>
                  <button
                    type="button"
                    disabled={isDemoMode}
                    aria-label={t.deleteAria}
                    onClick={() => handleDeleteNote(note.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6E7C8E] transition-colors hover:bg-[#F0F2F5] hover:text-[#9F2B2B] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
