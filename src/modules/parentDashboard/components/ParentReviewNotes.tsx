import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  NotebookPen,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  listActiveBooksForStudent,
  listSubjects,
  resolveSubjectShortTitle,
} from '@/src/modules/textbookBase';
import { getLanguageBadgeLabel } from '@/src/shared/curriculum';
import { DEMO_TEXTBOOKS } from '@/src/shared/demoData';
import { UI_TEXT, formatGradeLabel } from '@/src/shared/i18n';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import type { ParentDashboardSnapshot } from '../types';
import {
  addParentReviewNote,
  buildParentReviewReportText,
  buildTutorExportSummary,
  listParentReviewNotes,
  removeParentReviewNote,
  syncParentReviewNotesFromCloud,
  type ParentReviewNote,
  type ReviewNoteSubject,
} from '../reviewNotesService';

interface ParentReviewNotesProps {
  parentUid: string | null;
  studentId?: string | null;
  studentGrade?: GradeLevel | null;
  studentLanguage?: UiLanguage;
  activeSubjectIds?: SubjectId[];
  studentName: string;
  snapshot: ParentDashboardSnapshot;
  uiLang: UiLanguage;
  isDemoMode?: boolean;
  syncCloud?: boolean;
  defaultExpanded?: boolean;
}

export function ParentReviewNotes({
  parentUid,
  studentId = null,
  studentGrade = null,
  studentLanguage,
  activeSubjectIds,
  studentName,
  snapshot,
  uiLang,
  isDemoMode = false,
  syncCloud = false,
  defaultExpanded = false,
}: ParentReviewNotesProps) {
  const t = UI_TEXT[uiLang].reviewNotes;
  const demoText = UI_TEXT[uiLang].demo;
  const effectiveOwnerUid = isDemoMode ? null : parentUid;
  const effectiveStudentLang = studentLanguage ?? uiLang;

  const exportSummary = useMemo(() => buildTutorExportSummary(snapshot), [snapshot]);
  const hasWeakTopics = exportSummary.weakTopics.length > 0;

  // Honest subtitle: never promise a "list of weak topics" when none exist
  const dynamicSubtitle = useMemo(() => {
    if (hasWeakTopics) return t.subtitle;
    return uiLang === 'ru'
      ? 'Личные пометки родителя и выгрузка общей статистики для репетитора (слабые темы пока не выявлены).'
      : 'Note personale ale părintelui și exportul statisticilor generale pentru meditator (încă nu au fost identificate teme dificile).';
  }, [hasWeakTopics, t.subtitle, uiLang]);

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
    exportSummary.weakTopics.forEach((topic) => realIds.add(topic.subjectId));

    return allSubjects.filter((item) => realIds.has(item.id));
  }, [
    activeSubjectIds,
    effectiveOwnerUid,
    exportSummary.weakTopics,
    isDemoMode,
    parentUid,
    snapshot.problemTopics,
    snapshot.subjects,
    studentGrade,
    studentId,
  ]);

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [notes, setNotes] = useState<ParentReviewNote[]>(() =>
    isDemoMode ? [] : listParentReviewNotes(parentUid, studentId),
  );
  const [subject, setSubject] = useState<ReviewNoteSubject>('general');
  const [draft, setDraft] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isDemoMode) {
      setNotes([]);
      return;
    }
    setNotes(listParentReviewNotes(parentUid, studentId));
    if (syncCloud && parentUid && studentId) {
      let active = true;
      void syncParentReviewNotesFromCloud(parentUid, studentId).then(({ notes: syncedNotes }) => {
        if (active) setNotes(syncedNotes);
      });
      return () => {
        active = false;
      };
    }
  }, [isDemoMode, parentUid, studentId, syncCloud]);

  useEffect(() => {
    if (subject !== 'general' && !availableSubjects.some((item) => item.id === subject)) {
      setSubject('general');
    }
  }, [availableSubjects, subject]);

  const subjectLabel = (key: ReviewNoteSubject) =>
    key === 'general' ? t.general : resolveSubjectShortTitle(key, uiLang, effectiveOwnerUid);

  const showNotice = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage((prev) => (prev === msg ? null : prev)), 3500);
  };

  const handleAddNote = async (event: FormEvent) => {
    event.preventDefault();
    if (isDemoMode || !draft.trim()) return;
    const result = await addParentReviewNote(parentUid, studentId, subject, draft, syncCloud);
    setNotes(result.notes);
    setDraft('');
    showNotice(
      result.synced
        ? uiLang === 'ru'
          ? 'Заметка сохранена в облаке.'
          : 'Nota a fost salvată în cloud.'
        : t.savedNotice,
    );
  };

  const handleDeleteNote = async (noteId: string) => {
    if (isDemoMode) return;
    const updated = await removeParentReviewNote(parentUid, studentId, noteId, syncCloud);
    setNotes(updated);
  };

  const buildReport = () =>
    buildParentReviewReportText({
      studentName,
      studentGrade,
      studentLanguage: effectiveStudentLang,
      uiLang,
      snapshot,
      notes,
      parentUid: effectiveOwnerUid,
    });

  const handleCopyReport = async () => {
    const text = buildReport();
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
    const text = buildReport();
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
        className="flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left transition-colors hover:bg-[#FAFBFC]"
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
            <p className="text-xs leading-relaxed text-[#6E7C8E]">{dynamicSubtitle}</p>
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
          {/* Block 1: Personal parent notes (scoped to selected child) */}
          <div className="space-y-3 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC]/70 p-4">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#141923]">
                <NotebookPen className="h-3.5 w-3.5 text-[#1E4E68]" aria-hidden="true" />
                <span>{uiLang === 'ru' ? 'Заметки родителя' : 'Notele părintelui'}</span>
              </div>
              <p className="text-[11px] text-[#6E7C8E]">
                {uiLang === 'ru'
                  ? `Личные пометки для профиля «${studentName}».`
                  : `Note personale pentru profilul „${studentName}”.`}
              </p>
            </div>

            <form onSubmit={(e) => void handleAddNote(e)} className="flex flex-col gap-2.5 sm:flex-row">
              <select
                id="review-note-subject"
                aria-label={uiLang === 'ru' ? 'Предмет заметки' : 'Materia notei'}
                disabled={isDemoMode}
                value={subject}
                onChange={(e) => setSubject(e.target.value as ReviewNoteSubject)}
                className="min-h-[42px] rounded-xl border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] outline-none focus:border-[#1E4E68] disabled:cursor-not-allowed disabled:opacity-50"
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
                className="min-h-[42px] flex-1 rounded-xl border border-[#E2E6EC] bg-white px-3.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] disabled:cursor-not-allowed disabled:opacity-50"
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
              <ul className="divide-y divide-[#E2E6EC] rounded-xl border border-[#E2E6EC] bg-white px-3.5">
                {notes.map((note) => (
                  <li key={note.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] text-[#6E7C8E] tabular-nums">
                        {subjectLabel(note.subject)} · {note.createdAt.slice(0, 10)}
                      </p>
                      <p className="text-sm text-[#141923]">{note.text}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isDemoMode}
                      aria-label={t.deleteAria}
                      onClick={() => void handleDeleteNote(note.id)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6E7C8E] transition-colors hover:bg-[#F0F2F5] hover:text-[#9F2B2B] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Block 2: Honest summary export for a tutor/teacher */}
          <div className="space-y-3 rounded-xl border border-[#E2E6EC] bg-white p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#141923]">
                  <FileText className="h-3.5 w-3.5 text-[#1E4E68]" aria-hidden="true" />
                  <span>
                    {uiLang === 'ru' ? 'Выгрузка для репетитора' : 'Export pentru meditator'}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#526071] tabular-nums">
                  {studentName}
                  {' · '}
                  {studentGrade ? formatGradeLabel(studentGrade, uiLang) : '—'}
                  {' · '}
                  {getLanguageBadgeLabel(effectiveStudentLang)}
                  {' · '}
                  {uiLang === 'ru'
                    ? `${snapshot.overall.totalMinutes} мин · ответов: ${exportSummary.totalAnswers} · ошибок: ${exportSummary.totalErrors}`
                    : `${snapshot.overall.totalMinutes} min · răspunsuri: ${exportSummary.totalAnswers} · greșeli: ${exportSummary.totalErrors}`}
                </p>
                <p className="text-xs text-[#6E7C8E]">
                  {hasWeakTopics
                    ? uiLang === 'ru'
                      ? `Слабых тем в сводке: ${exportSummary.weakTopics.length}`
                      : `Teme dificile în rezumat: ${exportSummary.weakTopics.length}`
                    : uiLang === 'ru'
                      ? 'Слабые темы пока не выявлены'
                      : 'Încă nu au fost identificate teme dificile'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyReport()}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#1E4E68]/30 bg-[#F4F8FA] px-3.5 text-xs font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#1E6B4F]" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
