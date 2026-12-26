import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpenCheck,
  ClipboardCheck,
  ListChecks,
  Loader2,
  RotateCcw,
  Send,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { InspectionNote } from '@/src/components/InspectionNote';
import { recordStudySession } from '@/src/modules/progress';
import {
  getChunksForOwnerAndSubject,
  getSubjectApiLabels,
  listActiveBooksForStudent,
  listLoadedTextbooksSummaryForGrade,
  listSubjects,
  listUniqueTopicsFromChunks,
  resolveSubjectShortTitle,
  resolveSubjectTitle,
  retrieveCleanChunksForStudent,
  type TextbookChunkRecord,
} from '@/src/modules/textbookBase';
import { getAcademicYearForDate } from '@/src/shared/academicYear';
import {
  DEMO_TEXTBOOKS,
  getDemoChunksForSubject,
  getDemoTutorSessions,
} from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeLabel,
  interpolate,
} from '@/src/shared/i18n';
import {
  BASE_SUBJECT_IDS,
  type GradeLevel,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';
import { askTutorApi, TutorApiError, type TutorErrorKind } from '../api';
import { listTutorSessions, saveTutorSessions } from '../service';
import type { TutorMessage, TutorSession } from '../types';

interface TutorWorkspaceProps {
  profileId: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  parentUid: string | null;
  syncCloud: boolean;
  subjectId: SubjectId;
  activeSubjectIds?: SubjectId[];
  testMode: boolean;
  isDemoMode?: boolean;
  onSelectSubject: (subjectId: SubjectId) => void;
  onStartQuizFromChunks: (subjectId: SubjectId, chunks: TextbookChunkRecord[], topicTitle: string) => void;
}

function countAnsweredQuestions(session: TutorSession): number {
  let count = 0;
  for (let i = 0; i < session.messages.length - 1; i += 1) {
    const cur = session.messages[i];
    const next = session.messages[i + 1];
    if (cur.role === 'student' && next.role === 'mentor' && next.content.trim().length > 0) {
      count += 1;
      i += 1;
    }
  }
  return count;
}

function getErrorCauseLabel(kind: TutorErrorKind, lang: UiLanguage): string {
  if (lang === 'ru') {
    if (kind === 'network') return 'Ошибка сети';
    if (kind === 'timeout') return 'Таймаут сети';
    if (kind === 'rate_limit') return 'Лимит AI';
    if (kind === 'auth_key') return 'Ошибка ключа API';
    return 'Ошибка сервиса';
  }
  if (kind === 'network') return 'Eroare de rețea';
  if (kind === 'timeout') return 'Timp expirat';
  if (kind === 'rate_limit') return 'Limită AI';
  if (kind === 'auth_key') return 'Eroare cheie API';
  return 'Eroare serviciu';
}

function createId(prefix: string): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `${prefix}_${window.crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function TutorWorkspace({
  profileId,
  grade,
  uiLang,
  parentUid,
  syncCloud,
  subjectId,
  activeSubjectIds,
  testMode,
  isDemoMode = false,
  onSelectSubject,
  onStartQuizFromChunks,
}: TutorWorkspaceProps) {
  const t = UI_TEXT[uiLang].tutor;
  const demoText = UI_TEXT[uiLang].demo;
  const gradeLabel = formatGradeLabel(grade, uiLang);
  const effectiveParentUid = isDemoMode ? null : parentUid;
  const subjectTitle = resolveSubjectTitle(subjectId, uiLang, effectiveParentUid);
  const subjectShort = resolveSubjectShortTitle(subjectId, uiLang, effectiveParentUid);
  const allSubjects = useMemo(() => listSubjects(effectiveParentUid), [effectiveParentUid]);

  const availableBooks = useMemo(
    () =>
      isDemoMode
        ? DEMO_TEXTBOOKS.filter((b) => b.subjectId === subjectId)
        : listActiveBooksForStudent(parentUid, {
            studentId: profileId,
            grade,
            subjectId,
          }),
    [isDemoMode, parentUid, profileId, grade, subjectId],
  );

  const [selectedTextbookId, setSelectedTextbookId] = useState<string>('');

  useEffect(() => {
    setSelectedTextbookId((prev) => {
      if (prev && availableBooks.some((b) => b.id === prev)) return prev;
      const preferred = availableBooks.find((b) => b.language === uiLang);
      return preferred?.id ?? availableBooks[0]?.id ?? '';
    });
  }, [availableBooks, uiLang]);

  const selectedBook = useMemo(
    () =>
      availableBooks.find((b) => b.id === selectedTextbookId) ??
      availableBooks.find((b) => b.language === uiLang) ??
      availableBooks[0] ??
      null,
    [availableBooks, selectedTextbookId, uiLang],
  );

  const baseInfo = useMemo(() => {
    if (isDemoMode) {
      const book = DEMO_TEXTBOOKS.find((b) => b.subjectId === subjectId) ?? null;
      return {
        cleanChunks: getDemoChunksForSubject(subjectId),
        excludedCount: 0,
        textbookTitle: book?.title ?? null,
        textbookLanguage: book?.language ?? null,
        books: book ? [book] : [],
      };
    }
    if (!selectedBook) {
      return {
        cleanChunks: [] as TextbookChunkRecord[],
        excludedCount: 0,
        textbookTitle: null,
        textbookLanguage: null,
        books: [],
      };
    }
    return getChunksForOwnerAndSubject(parentUid, subjectId, grade, {
      studentId: profileId,
      textbookId: selectedBook.id,
      language: selectedBook.language,
    });
  }, [isDemoMode, parentUid, profileId, subjectId, grade, selectedBook]);
  const topics = useMemo(
    () => listUniqueTopicsFromChunks(baseInfo.cleanChunks),
    [baseInfo.cleanChunks],
  );

  const loadedForGrade = useMemo(
    () =>
      isDemoMode
        ? DEMO_TEXTBOOKS.map((book) => {
            const chunks = getDemoChunksForSubject(book.subjectId);
            return {
              subjectId: book.subjectId,
              textbookId: book.id,
              title: book.title,
              language: book.language,
              cleanCount: chunks.length,
              topics: listUniqueTopicsFromChunks(chunks).slice(0, 4),
            };
          }).filter((item) => item.cleanCount > 0)
        : listLoadedTextbooksSummaryForGrade(parentUid, grade, { studentId: profileId }),
    [isDemoMode, parentUid, profileId, grade],
  );

  const [selectedTopic, setSelectedTopic] = useState('');
  const [question, setQuestion] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [failedState, setFailedState] = useState<{
    question: string;
    message: string;
    kind: TutorErrorKind;
  } | null>(null);
  const [sessions, setSessions] = useState<TutorSession[]>(() =>
    isDemoMode
      ? getDemoTutorSessions(subjectId, uiLang)
      : listTutorSessions(profileId).filter(
          (item) => item.subjectId === subjectId && countAnsweredQuestions(item) > 0,
        ),
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [lastMatchedChunks, setLastMatchedChunks] = useState<TextbookChunkRecord[]>([]);
  const [lastTopicTitle, setLastTopicTitle] = useState('');

  useEffect(() => {
    const scoped = isDemoMode
      ? getDemoTutorSessions(subjectId, uiLang)
      : listTutorSessions(profileId)
          .filter((item) => item.subjectId === subjectId && countAnsweredQuestions(item) > 0)
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    setSessions(scoped);
    setActiveSessionId(scoped[0]?.id ?? null);
    setSelectedTopic('');
    setQuestion('');
    setFailedState(null);
    setLastMatchedChunks([]);
    setLastTopicTitle('');
  }, [isDemoMode, profileId, subjectId, uiLang, grade]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  const allowedSubjectSet = useMemo(
    () =>
      new Set<SubjectId>(
        isDemoMode
          ? BASE_SUBJECT_IDS
          : activeSubjectIds && activeSubjectIds.length > 0
            ? activeSubjectIds
            : BASE_SUBJECT_IDS,
      ),
    [isDemoMode, activeSubjectIds],
  );

  const subjectAvailability = useMemo(
    () =>
      allSubjects
        .map((item) => {
          const cleanCount = isDemoMode
            ? getDemoChunksForSubject(item.id).length
            : getChunksForOwnerAndSubject(parentUid, item.id, grade, {
                studentId: profileId,
              }).cleanChunks.length;
          return {
            definition: item,
            cleanCount,
            enabled: isDemoMode
              ? (BASE_SUBJECT_IDS as readonly SubjectId[]).includes(item.id)
              : allowedSubjectSet.has(item.id) || cleanCount > 0,
          };
        })
        .filter((entry) =>
          isDemoMode
            ? (BASE_SUBJECT_IDS as readonly SubjectId[]).includes(entry.definition.id)
            : entry.enabled || entry.definition.id === subjectId,
        ),
    [allSubjects, allowedSubjectSet, isDemoMode, parentUid, profileId, grade, subjectId],
  );

  const persistSessionUpdate = (nextSession: TutorSession) => {
    const allStored = listTutorSessions();
    const updatedAll = [
      nextSession,
      ...allStored.filter((item) => item.id !== nextSession.id),
    ].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    saveTutorSessions(updatedAll);
    setSessions(
      updatedAll.filter((item) => item.profileId === profileId && item.subjectId === subjectId),
    );
    setActiveSessionId(nextSession.id);
  };

  const handleNewConversation = () => {
    setActiveSessionId(null);
    setLastMatchedChunks([]);
    setLastTopicTitle('');
    setFailedState(null);
    setQuestion('');
  };

  const runAsk = async (rawQuestion: string) => {
    if (isDemoMode) return;
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 2 || isAsking) return;

    setFailedState(null);
    setIsAsking(true);

    const retrieval = retrieveCleanChunksForStudent({
      parentUid,
      subjectId,
      grade,
      studentId: profileId,
      textbookId: selectedBook?.id,
      language: selectedBook?.language,
      query: trimmed,
      topicFilter: selectedTopic,
      maxResults: 4,
    });

    const now = new Date().toISOString();
    const studentMessage: TutorMessage = {
      id: createId('msg'),
      role: 'student',
      content: trimmed,
      createdAt: now,
    };

    try {
      let mentorMessage: TutorMessage;

      if (retrieval.matchedHits.length === 0) {
        setLastMatchedChunks([]);
        const loadedSummaryLines =
          loadedForGrade.length > 0
            ? loadedForGrade
                .map((item) => {
                  const sTitle = resolveSubjectTitle(item.subjectId, uiLang, effectiveParentUid);
                  const topicsText =
                    item.topics.length > 0
                      ? ` (${item.topics.join(', ')})`
                      : '';
                  return `• ${sTitle}: «${item.title}» — ${item.cleanCount} фр.${topicsText}`;
                })
                .join('\n')
            : '';

        const baseNoMatch =
          baseInfo.cleanChunks.length === 0
            ? interpolate(t.notInBaseNoChunks, { subject: subjectTitle, grade: gradeLabel })
            : interpolate(t.notInBaseNoMatch, { subject: subjectTitle, grade: gradeLabel });

        const extraTopicsHint =
          topics.length > 0
            ? uiLang === 'ru'
              ? `\n\nДоступные темы в этом учебнике: ${topics.slice(0, 6).join(', ')}.`
              : `\n\nTemele disponibile în acest manual: ${topics.slice(0, 6).join(', ')}.`
            : '';

        const otherBooksHint = loadedSummaryLines
          ? uiLang === 'ru'
            ? `\n\nСейчас для ${gradeLabel} загружены учебники:\n${loadedSummaryLines}`
            : `\n\nManualele încărcate acum pentru ${gradeLabel}:\n${loadedSummaryLines.replace(/ фр\./g, ' fragm.')}`
          : '';

        mentorMessage = {
          id: createId('msg'),
          role: 'mentor',
          content: `${baseNoMatch}${extraTopicsHint}${otherBooksHint}`,
          createdAt: new Date().toISOString(),
          notInBase: true,
          sources: [],
          noteRu: `Чистых фрагментов в базе (${grade} кл.): ${retrieval.cleanBaseCount} (исключено бракованных/needsReview: ${retrieval.excludedCount}). Совпадений по запросу нет — вызов Gemini не выполнялся.`,
          matchedChunkIds: [],
          matchedScores: [],
        };
      } else {
        const matchedChunks = retrieval.matchedHits.map((hit) => hit.chunk);
        const subjectLabels = getSubjectApiLabels(subjectId, effectiveParentUid);
        const apiReply = await askTutorApi({
          subjectId,
          subjectNameRu: subjectLabels.subjectNameRu,
          subjectNameRo: subjectLabels.subjectNameRo,
          grade,
          uiLang,
          question: trimmed,
          chunks: matchedChunks,
          testMode,
        });

        if (!apiReply.notInBase) {
          setLastMatchedChunks(matchedChunks);
          setLastTopicTitle(
            matchedChunks[0].topic || matchedChunks[0].chapter || subjectTitle,
          );
        } else {
          setLastMatchedChunks([]);
        }

        mentorMessage = {
          id: createId('msg'),
          role: 'mentor',
          content: apiReply.answer,
          createdAt: new Date().toISOString(),
          notInBase: apiReply.notInBase,
          sources: apiReply.sources,
          noteRu:
            apiReply.noteRu ||
            `Использовано фрагментов (${grade} кл., ${uiLang}): ${matchedChunks.length} (исключено брака: ${retrieval.excludedCount}).`,
          matchedChunkIds: matchedChunks.map((c) => c.id),
          matchedScores: retrieval.matchedHits.map((h) => ({
            id: h.chunk.id,
            page: h.chunk.page,
            score: Number(h.score.toFixed(1)),
            terms: h.matchedTerms,
          })),
        };
      }

      const derivedTopic =
        activeSession?.topicTitle ||
        retrieval.matchedHits[0]?.chunk.topic ||
        retrieval.matchedHits[0]?.chunk.chapter ||
        selectedTopic ||
        trimmed.slice(0, 60);

      const nextSession: TutorSession = activeSession
        ? {
            ...activeSession,
            messages: [...activeSession.messages, studentMessage, mentorMessage],
            updatedAt: new Date().toISOString(),
          }
        : {
            id: createId('ts'),
            profileId,
            subjectId,
            lessonId: null,
            topicTitle: derivedTopic.slice(0, 120),
            messages: [studentMessage, mentorMessage],
            updatedAt: new Date().toISOString(),
          };

      persistSessionUpdate(nextSession);
      setQuestion('');

      if (retrieval.matchedHits.length > 0 && !mentorMessage.notInBase) {
        const sessionNow = new Date().toISOString();
        void recordStudySession(
          {
            id: createId('sess'),
            profileId,
            subjectId,
            grade,
            academicYear: getAcademicYearForDate(sessionNow),
            language: selectedBook?.language ?? uiLang,
            topicTitle: derivedTopic.slice(0, 160),
            durationMinutes: 3,
            kind: 'lesson',
            completedAt: sessionNow,
          },
          { parentUid, syncCloud },
        ).catch(() => {});
      }
    } catch (error) {
      if (error instanceof TutorApiError) {
        setFailedState({
          question: trimmed,
          message: error.message,
          kind: error.kind,
        });
      } else {
        setFailedState({
          question: trimmed,
          message:
            error instanceof Error
              ? error.message
              : uiLang === 'ru'
                ? 'Произошла ошибка при обращении к AI-репетитору. Попробуйте снова.'
                : 'A apărut o eroare la conectarea cu meditatorul AI. Încearcă din nou.',
          kind: 'server',
        });
      }
    } finally {
      setIsAsking(false);
    }
  };

  const handleAsk = (event: FormEvent) => {
    event.preventDefault();
    void runAsk(question);
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#6E7C8E] tabular-nums">
            {interpolate(t.eyebrow, {
              subject: subjectTitle,
              grade: gradeLabel,
              count: baseInfo.cleanChunks.length,
            })}
          </p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
            {t.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
            {interpolate(t.subtitle, { grade: gradeLabel })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-[36px] items-center rounded-xl border border-[#E2E6EC] bg-white px-3 text-xs font-semibold text-[#1E4E68] whitespace-nowrap shrink-0">
            {gradeLabel}
          </span>
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1">
            {subjectAvailability.map(({ definition, enabled }) => {
              const active = definition.id === subjectId;
              return (
                <button
                  key={definition.id}
                  type="button"
                  disabled={!enabled && !active}
                  onClick={() => onSelectSubject(definition.id)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#141923] shadow-sm'
                      : enabled
                        ? 'text-[#526071] hover:text-[#141923]'
                        : 'cursor-not-allowed text-[#9AA4B2]'
                  }`}
                >
                  {resolveSubjectShortTitle(definition.id, uiLang, effectiveParentUid)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <InspectionNote enabled={testMode} title="RAG (grades 5–12, no vector DB)">
        {uiLang === 'ru'
          ? `Поиск по textbookChunks (${parentUid ?? 'local'}, ${subjectId}, ${grade} кл.). Чистых: ${baseInfo.cleanChunks.length}, исключено: ${baseInfo.excludedCount}. Ответ AI: ${uiLang.toUpperCase()}.`
          : `Căutare în textbookChunks (${parentUid ?? 'local'}, ${subjectId}, ${gradeLabel}). Curate: ${baseInfo.cleanChunks.length}, excluse: ${baseInfo.excludedCount}. Răspuns AI: ${uiLang.toUpperCase()}.`}
      </InspectionNote>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {baseInfo.cleanChunks.length === 0 ? (
            <div className="space-y-4">
              <EmptyState
                icon={BookOpenCheck}
                meta={interpolate(t.emptyMeta, { grade: gradeLabel })}
                title={t.emptyTitle}
                description={interpolate(t.emptyDesc, { subject: subjectTitle, grade: gradeLabel })}
              />
              {loadedForGrade.length > 0 && (
                <div className="rounded-2xl border border-[#E2E6EC] bg-white p-5 space-y-3">
                  <p className="text-xs font-semibold text-[#141923]">
                    {uiLang === 'ru'
                      ? `Загруженные учебники для ${gradeLabel}:`
                      : `Manuale încărcate pentru ${gradeLabel}:`}
                  </p>
                  <div className="flex flex-col gap-2">
                    {loadedForGrade.map((book) => {
                      const sTitle = resolveSubjectTitle(book.subjectId, uiLang, effectiveParentUid);
                      return (
                        <button
                          key={book.textbookId}
                          type="button"
                          onClick={() => onSelectSubject(book.subjectId)}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2.5 text-left text-xs transition-colors hover:border-[#1E4E68] hover:bg-[#E9F0F4]/60"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#141923]">
                              {sTitle} — «{book.title}»
                            </p>
                            {book.topics.length > 0 && (
                              <p className="mt-0.5 truncate text-[#526071]">
                                {book.topics.join(' · ')}
                              </p>
                            )}
                          </div>
                          <span className="font-medium text-[#1E4E68] whitespace-nowrap shrink-0">
                            {uiLang === 'ru'
                              ? `Перейти (${book.cleanCount})`
                              : `Deschide (${book.cleanCount})`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E7C8E]">
                  {availableBooks.length > 1 && selectedBook ? (
                    <select
                      aria-label={uiLang === 'ru' ? 'Учебник' : 'Manual'}
                      value={selectedBook.id}
                      onChange={(e) => {
                        setSelectedTextbookId(e.target.value);
                        setSelectedTopic('');
                      }}
                      className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-1 text-xs font-medium text-[#141923] outline-none focus:border-[#1E4E68]"
                    >
                      {availableBooks.map((book) => (
                        <option key={book.id} value={book.id}>
                          {book.title} ({book.language.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>
                      {baseInfo.textbookTitle ?? subjectTitle}
                      {selectedBook ? ` · ${selectedBook.language.toUpperCase()}` : ''}
                    </span>
                  )}
                  {topics.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <select
                        id="tutor-topic-filter"
                        aria-label={t.allTopics}
                        value={selectedTopic}
                        onChange={(e) => setSelectedTopic(e.target.value)}
                        className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-1 text-xs font-medium text-[#141923] outline-none focus:border-[#1E4E68]"
                      >
                        <option value="">{t.allTopics}</option>
                        {topics.map((topic) => (
                          <option key={topic} value={topic}>
                            {topic}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>

                {activeSession && !isDemoMode && (
                  <button
                    type="button"
                    onClick={handleNewConversation}
                    className="min-h-[36px] text-xs font-medium text-[#1E4E68] hover:underline whitespace-nowrap shrink-0"
                  >
                    {t.newQuestion}
                  </button>
                )}
              </div>

              <div className="max-h-[460px] space-y-4 overflow-y-auto px-5 py-5">
                {!activeSession || activeSession.messages.length === 0 ? (
                  <div className="space-y-2 py-6 text-center">
                    <p className="font-editorial text-lg font-semibold text-[#141923]">
                      {t.startTitle}
                    </p>
                    <p className="mx-auto max-w-md text-sm leading-relaxed text-[#526071]">
                      {t.startDesc}
                    </p>
                  </div>
                ) : (
                  activeSession.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === 'student' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[92%] space-y-2 rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[85%] ${
                          msg.role === 'student'
                            ? 'bg-[#1E4E68] text-white'
                            : msg.notInBase
                              ? 'border border-[#E2E6EC] bg-[#F6F7F9] text-[#526071]'
                              : 'border border-[#E2E6EC] bg-[#FAFBFC] text-[#141923]'
                        }`}
                      >
                        <p className="whitespace-pre-line">{msg.content}</p>

                        {msg.role === 'mentor' && msg.sources && msg.sources.length > 0 && (
                          <div className="border-t border-[#E2E6EC] pt-2 text-xs text-[#6E7C8E] tabular-nums">
                            {msg.sources.map((src, idx) => (
                              <p key={`${src.page}-${idx}`}>
                                {t.sourcePrefix}: {subjectShort}
                                {src.chapter ? ` · ${src.chapter}` : ''}
                                {src.topic ? ` · ${src.topic}` : ''}
                                {` · p. ${src.page}`}
                              </p>
                            ))}
                          </div>
                        )}

                        {testMode && msg.role === 'mentor' && (msg.noteRu || (msg.matchedScores && msg.matchedScores.length > 0)) && (
                          <div
                            lang="ru"
                            className="space-y-1 rounded-xl bg-[#FAF3EA] px-3 py-2 text-xs text-[#5C3409]"
                          >
                            {msg.noteRu && <p>{msg.noteRu}</p>}
                            {msg.matchedScores && msg.matchedScores.length > 0 && (
                              <p className="font-mono text-[11px] opacity-90">
                                RAG hits:{' '}
                                {msg.matchedScores
                                  .map(
                                    (hit) =>
                                      `p.${hit.page} (${hit.id.slice(0, 10)}, score=${hit.score}, terms=[${hit.terms.join(',')}])`,
                                  )
                                  .join(' | ')}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
                {isAsking && (
                  <div className="flex items-center gap-2 text-xs text-[#6E7C8E]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#1E4E68]" aria-hidden="true" />
                    <span>{t.searching}</span>
                  </div>
                )}
              </div>

              {failedState && (
                <div
                  role="alert"
                  className="flex flex-col gap-3 border-t border-[#E5C9A8] bg-[#FAF3EA] px-5 py-3.5 text-xs text-[#5C3409] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-[#8F4F0E]">
                      {getErrorCauseLabel(failedState.kind, uiLang)}
                    </p>
                    <p className="leading-relaxed">{failedState.message}</p>
                  </div>
                  <button
                    type="button"
                    disabled={isAsking}
                    onClick={() => void runAsk(failedState.question)}
                    className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#8F4F0E]/30 bg-white px-3.5 text-xs font-semibold text-[#8F4F0E] transition-colors hover:bg-[#FDF6EC] disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{uiLang === 'ru' ? 'Повторить' : 'Reîncearcă'}</span>
                  </button>
                </div>
              )}

              {lastMatchedChunks.length > 0 && !isAsking && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E6EC] bg-[#F6F7F9] px-5 py-3">
                  <p className="text-xs text-[#526071] tabular-nums">
                    {interpolate(t.foundReady, { count: lastMatchedChunks.length })}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onStartQuizFromChunks(
                        subjectId,
                        lastMatchedChunks,
                        lastTopicTitle || subjectTitle,
                      )
                    }
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-[#1E4E68] bg-white px-4 py-2 text-xs font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    <span>{t.generateQuizBtn}</span>
                  </button>
                </div>
              )}

              {isDemoMode && (
                <div className="border-t border-[#BFD3DF] bg-[#E9F0F4]/60 px-5 py-2.5 text-xs text-[#173E53]">
                  {demoText.tutorDisabledHint}
                </div>
              )}

              <form
                onSubmit={handleAsk}
                className="flex flex-col gap-2.5 border-t border-[#E2E6EC] p-4 sm:flex-row"
              >
                <label className="sr-only" htmlFor="tutor-question-input">
                  {t.newQuestion}
                </label>
                <input
                  id="tutor-question-input"
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={600}
                  disabled={isAsking || isDemoMode}
                  placeholder={
                    isDemoMode
                      ? demoText.readOnlyNotice
                      : subjectId === 'limba_romana'
                        ? t.placeholderRomana
                        : subjectId === 'istorie'
                          ? t.placeholderIstorie
                          : uiLang === 'ru'
                            ? `Задайте вопрос по предмету «${subjectShort}»...`
                            : `Pune o întrebare la materia „${subjectShort}”...`
                  }
                  className="min-h-[44px] flex-1 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-4 py-2.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] disabled:cursor-not-allowed disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={isAsking || isDemoMode || question.trim().length < 2}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{t.askBtn}</span>
                </button>
              </form>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
          <div className="flex items-center gap-2.5 text-[#141923]">
            <ListChecks className="h-5 w-5 text-[#1E4E68]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold">{t.recentSessions}</h2>
          </div>
          {sessions.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-[#526071]">{t.noSessions}</p>
          ) : (
            <ul className="mt-4 divide-y divide-[#E2E6EC]">
              {sessions.slice(0, 8).map((session) => {
                const selected = session.id === activeSession?.id;
                return (
                  <li key={session.id}>
                    <button
                      type="button"
                      onClick={() => setActiveSessionId(session.id)}
                      className={`w-full py-3 text-left transition-colors ${
                        selected ? 'text-[#1E4E68]' : 'text-[#141923] hover:text-[#1E4E68]'
                      }`}
                    >
                      <p className="line-clamp-1 text-sm font-medium">{session.topicTitle}</p>
                      <p className="mt-0.5 text-xs text-[#6E7C8E] tabular-nums">
                        {session.updatedAt.slice(0, 10)} ·{' '}
                        {interpolate(t.questionsCount, {
                          count: countAnsweredQuestions(session),
                        })}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
