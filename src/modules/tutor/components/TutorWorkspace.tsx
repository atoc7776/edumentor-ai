import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpenCheck,
  ClipboardCheck,
  ListChecks,
  Loader2,
  Send,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { InspectionNote } from '@/src/components/InspectionNote';
import { recordStudySession } from '@/src/modules/progress';
import {
  getChunksForOwnerAndSubject,
  getSubjectApiLabels,
  listSubjects,
  listUniqueTopicsFromChunks,
  resolveSubjectShortTitle,
  resolveSubjectTitle,
  retrieveCleanChunksForStudent,
  type TextbookChunkRecord,
} from '@/src/modules/textbookBase';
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
import { askTutorApi } from '../api';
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
  onGoToSubjects: () => void;
  onStartQuizFromChunks: (subjectId: SubjectId, chunks: TextbookChunkRecord[], topicTitle: string) => void;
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
  onGoToSubjects,
  onStartQuizFromChunks,
}: TutorWorkspaceProps) {
  const t = UI_TEXT[uiLang].tutor;
  const demoText = UI_TEXT[uiLang].demo;
  const gradeLabel = formatGradeLabel(grade, uiLang);
  const effectiveParentUid = isDemoMode ? null : parentUid;
  const subjectTitle = resolveSubjectTitle(subjectId, uiLang, effectiveParentUid);
  const subjectShort = resolveSubjectShortTitle(subjectId, uiLang, effectiveParentUid);
  const allSubjects = useMemo(() => listSubjects(effectiveParentUid), [effectiveParentUid]);

  const baseInfo = useMemo(() => {
    if (isDemoMode) {
      const book = DEMO_TEXTBOOKS.find((b) => b.subjectId === subjectId) ?? null;
      return {
        cleanChunks: getDemoChunksForSubject(subjectId),
        excludedCount: 0,
        textbookTitle: book?.title ?? null,
      };
    }
    return getChunksForOwnerAndSubject(parentUid, subjectId, grade);
  }, [isDemoMode, parentUid, subjectId, grade]);
  const topics = useMemo(
    () => listUniqueTopicsFromChunks(baseInfo.cleanChunks),
    [baseInfo.cleanChunks],
  );

  const [selectedTopic, setSelectedTopic] = useState('');
  const [question, setQuestion] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessions, setSessions] = useState<TutorSession[]>(() =>
    isDemoMode
      ? getDemoTutorSessions(subjectId, uiLang)
      : listTutorSessions(profileId).filter((item) => item.subjectId === subjectId),
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [lastMatchedChunks, setLastMatchedChunks] = useState<TextbookChunkRecord[]>([]);
  const [lastTopicTitle, setLastTopicTitle] = useState('');

  useEffect(() => {
    const scoped = isDemoMode
      ? getDemoTutorSessions(subjectId, uiLang)
      : listTutorSessions(profileId)
          .filter((item) => item.subjectId === subjectId)
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    setSessions(scoped);
    setActiveSessionId(scoped[0]?.id ?? null);
    setSelectedTopic('');
    setErrorMessage(null);
    setLastMatchedChunks([]);
  }, [isDemoMode, profileId, subjectId, uiLang]);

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
            : getChunksForOwnerAndSubject(parentUid, item.id, grade).cleanChunks.length;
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
    [allSubjects, allowedSubjectSet, isDemoMode, parentUid, grade, subjectId],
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
    setErrorMessage(null);
  };

  const handleAsk = async (event: FormEvent) => {
    event.preventDefault();
    if (isDemoMode) return;
    const trimmed = question.trim();
    if (trimmed.length < 2 || isAsking) return;

    setErrorMessage(null);
    setIsAsking(true);

    const retrieval = retrieveCleanChunksForStudent({
      parentUid,
      subjectId,
      grade,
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
        mentorMessage = {
          id: createId('msg'),
          role: 'mentor',
          content:
            baseInfo.cleanChunks.length === 0
              ? interpolate(t.notInBaseNoChunks, { subject: subjectTitle, grade: gradeLabel })
              : interpolate(t.notInBaseNoMatch, { subject: subjectTitle, grade: gradeLabel }),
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
        void recordStudySession(
          {
            id: createId('sess'),
            profileId,
            subjectId,
            grade,
            topicTitle: derivedTopic.slice(0, 160),
            durationMinutes: 3,
            kind: 'lesson',
            completedAt: new Date().toISOString(),
          },
          { parentUid, syncCloud },
        ).catch(() => {});
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : uiLang === 'ru'
            ? 'Произошла ошибка при обращении к AI-репетитору. Попробуйте снова.'
            : 'A apărut o eroare la conectarea cu meditatorul AI. Încearcă din nou.',
      );
    } finally {
      setIsAsking(false);
    }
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

      <InspectionNote enabled={testMode} title="RAG (grades 5–12, no vector DB)">
        {uiLang === 'ru'
          ? `Поиск по textbookChunks (${parentUid ?? 'local'}, ${subjectId}, ${grade} кл.). Чистых: ${baseInfo.cleanChunks.length}, исключено: ${baseInfo.excludedCount}. Ответ AI: ${uiLang.toUpperCase()}.`
          : `Căutare în textbookChunks (${parentUid ?? 'local'}, ${subjectId}, ${gradeLabel}). Curate: ${baseInfo.cleanChunks.length}, excluse: ${baseInfo.excludedCount}. Răspuns AI: ${uiLang.toUpperCase()}.`}
      </InspectionNote>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {baseInfo.cleanChunks.length === 0 ? (
            <EmptyState
              icon={BookOpenCheck}
              meta={interpolate(t.emptyMeta, { grade: gradeLabel })}
              title={t.emptyTitle}
              description={interpolate(t.emptyDesc, { subject: subjectTitle, grade: gradeLabel })}
              action={
                <button
                  type="button"
                  onClick={onGoToSubjects}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
                >
                  {t.seeSubjects}
                </button>
              }
            />
          ) : (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E7C8E]">
                  <span>{baseInfo.textbookTitle ?? subjectTitle}</span>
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

              {errorMessage && (
                <div className="border-t border-[#E2E6EC] bg-[#FAF3EA] px-5 py-3 text-xs text-[#5C3409]">
                  {errorMessage}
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
                          count: Math.max(1, Math.floor(session.messages.length / 2)),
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
