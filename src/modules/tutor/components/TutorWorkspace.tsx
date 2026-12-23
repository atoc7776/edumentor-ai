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
  getSubjectById,
  listSubjects,
  listUniqueTopicsFromChunks,
  retrieveCleanChunksForStudent,
  type TextbookChunkRecord,
} from '@/src/modules/textbookBase';
import type { SubjectId } from '@/src/shared/types';
import { askTutorApi } from '../api';
import { listTutorSessions, saveTutorSessions } from '../service';
import type { TutorMessage, TutorSession } from '../types';

interface TutorWorkspaceProps {
  profileId: string;
  parentUid: string | null;
  syncCloud: boolean;
  subjectId: SubjectId;
  testMode: boolean;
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
  parentUid,
  syncCloud,
  subjectId,
  testMode,
  onSelectSubject,
  onGoToSubjects,
  onStartQuizFromChunks,
}: TutorWorkspaceProps) {
  const subject = getSubjectById(subjectId);
  const allSubjects = listSubjects();
  const baseInfo = useMemo(
    () => getChunksForOwnerAndSubject(parentUid, subjectId),
    [parentUid, subjectId],
  );
  const topics = useMemo(
    () => listUniqueTopicsFromChunks(baseInfo.cleanChunks),
    [baseInfo.cleanChunks],
  );

  const [selectedTopic, setSelectedTopic] = useState('');
  const [question, setQuestion] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sessions, setSessions] = useState<TutorSession[]>(() =>
    listTutorSessions(profileId).filter((item) => item.subjectId === subjectId),
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [lastMatchedChunks, setLastMatchedChunks] = useState<TextbookChunkRecord[]>([]);
  const [lastTopicTitle, setLastTopicTitle] = useState('');

  useEffect(() => {
    const scoped = listTutorSessions(profileId)
      .filter((item) => item.subjectId === subjectId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    setSessions(scoped);
    setActiveSessionId(scoped[0]?.id ?? null);
    setSelectedTopic('');
    setErrorMessage(null);
    setLastMatchedChunks([]);
  }, [profileId, subjectId]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  const subjectAvailability = useMemo(
    () =>
      allSubjects.map((item) => ({
        definition: item,
        cleanCount: getChunksForOwnerAndSubject(parentUid, item.id).cleanChunks.length,
      })),
    [allSubjects, parentUid],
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
    const trimmed = question.trim();
    if (trimmed.length < 2 || isAsking) return;

    setErrorMessage(null);
    setIsAsking(true);

    const retrieval = retrieveCleanChunksForStudent({
      parentUid,
      subjectId,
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
              ? `În baza de manuale încărcată pentru ${subject?.titleRo ?? 'această materie'} nu există încă lecții verificate. Cere părintelui să adauge fragmente din manual.`
              : `Nu am găsit această temă în fragmentele încărcate din manualul de ${subject?.titleRo ?? 'studiu'}. Nu inventez informații care lipsesc din manual. Încearcă alte cuvinte-cheie sau alege o temă din listă.`,
          createdAt: new Date().toISOString(),
          notInBase: true,
          sources: [],
          noteRu: `Чистых фрагментов в базе: ${retrieval.cleanBaseCount} (исключено бракованных/needsReview: ${retrieval.excludedCount}). Совпадений по запросу нет — вызов Gemini не выполнялся.`,
          matchedChunkIds: [],
          matchedScores: [],
        };
      } else {
        const matchedChunks = retrieval.matchedHits.map((hit) => hit.chunk);
        const apiReply = await askTutorApi({
          subjectId,
          question: trimmed,
          chunks: matchedChunks,
          testMode,
        });

        if (!apiReply.notInBase) {
          setLastMatchedChunks(matchedChunks);
          setLastTopicTitle(
            matchedChunks[0].topic || matchedChunks[0].chapter || subject?.titleRo || 'Lecție',
          );
        } else {
          setLastMatchedChunks([]);
        }

        mentorMessage = {
          id: createId('msg'),
          role: 'mentor',
          content: apiReply.answerRo,
          createdAt: new Date().toISOString(),
          notInBase: apiReply.notInBase,
          sources: apiReply.sources,
          noteRu:
            apiReply.noteRu ||
            `Использовано фрагментов: ${matchedChunks.length} (исключено брака: ${retrieval.excludedCount}).`,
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
            {subject?.titleRo ?? 'Istorie'} · Clasa a VI-a · {baseInfo.cleanChunks.length} fragmente curate
          </p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
            Lecții și întrebări
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
            Pune o întrebare din lecție. Răspunsurile se bazează strict pe fragmentele verificate
            din manualul încărcat, cu indicarea paginii.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1">
          {subjectAvailability.map(({ definition, cleanCount }) => {
            const active = definition.id === subjectId;
            const enabled = definition.id === 'istorie' || cleanCount > 0;
            return (
              <button
                key={definition.id}
                type="button"
                disabled={!enabled}
                onClick={() => onSelectSubject(definition.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#141923] shadow-sm'
                    : enabled
                      ? 'text-[#526071] hover:text-[#141923]'
                      : 'cursor-not-allowed text-[#9AA4B2]'
                }`}
              >
                {definition.shortTitleRo}
              </button>
            );
          })}
        </div>
      </div>

      <InspectionNote enabled={testMode} title="Модуль tutor (RAG без векторной БД)">
        Поиск идёт по <code>textbookChunks</code> владельца <code>{parentUid ?? 'local'}</code> и
        предмету <code>{subjectId}</code>. Чистых фрагментов: {baseInfo.cleanChunks.length},
        исключено с <code>needsReview: true</code> или битыми символами: {baseInfo.excludedCount}.
        В обычном режиме ученик не видит русские заметки и кнопки редактирования базы.
      </InspectionNote>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {baseInfo.cleanChunks.length === 0 ? (
            <EmptyState
              icon={BookOpenCheck}
              meta="Bază curentă · 0 fragmente disponibile"
              title="Încă nu există fragmente încărcate"
              description={`Pentru a primi răspunsuri la ${subject?.titleRo ?? 'această materie'}, adaugă mai întâi lecții curate în baza de manuale.`}
              action={
                <button
                  type="button"
                  onClick={onGoToSubjects}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
                >
                  Vezi materiile
                </button>
              }
            />
          ) : (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E7C8E]">
                  <span>{baseInfo.textbookTitle ?? subject?.titleRo}</span>
                  {topics.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <label className="sr-only" htmlFor="tutor-topic-filter">
                        Filtrează după temă
                      </label>
                      <select
                        id="tutor-topic-filter"
                        value={selectedTopic}
                        onChange={(e) => setSelectedTopic(e.target.value)}
                        className="rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-2.5 py-1 text-xs font-medium text-[#141923] outline-none focus:border-[#1E4E68]"
                      >
                        <option value="">Toate temele</option>
                        {topics.map((topic) => (
                          <option key={topic} value={topic}>
                            {topic}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>

                {activeSession && (
                  <button
                    type="button"
                    onClick={handleNewConversation}
                    className="min-h-[36px] text-xs font-medium text-[#1E4E68] hover:underline whitespace-nowrap shrink-0"
                  >
                    Întrebare nouă
                  </button>
                )}
              </div>

              <div className="max-h-[460px] space-y-4 overflow-y-auto px-5 py-5">
                {!activeSession || activeSession.messages.length === 0 ? (
                  <div className="space-y-2 py-6 text-center">
                    <p className="font-editorial text-lg font-semibold text-[#141923]">
                      Cu ce întrebare începem?
                    </p>
                    <p className="mx-auto max-w-md text-sm leading-relaxed text-[#526071]">
                      Scrie un an, un concept, o personalitate sau o întrebare din lecție. Răspunsul
                      va cita direct pagina din manual.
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
                                Sursă: {subject?.shortTitleRo ?? subjectId}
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
                    <span>Caut în fragmentele manualului...</span>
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
                    {lastMatchedChunks.length} fragmente relevante găsite · poți exersa imediat
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onStartQuizFromChunks(
                        subjectId,
                        lastMatchedChunks,
                        lastTopicTitle || subject?.titleRo || 'Mini-test',
                      )
                    }
                    className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-[#1E4E68] bg-white px-4 py-2 text-xs font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Generează un mini-test</span>
                  </button>
                </div>
              )}

              <form
                onSubmit={handleAsk}
                className="flex flex-col gap-2.5 border-t border-[#E2E6EC] p-4 sm:flex-row"
              >
                <label className="sr-only" htmlFor="tutor-question-input">
                  Întrebarea ta
                </label>
                <input
                  id="tutor-question-input"
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={600}
                  disabled={isAsking}
                  placeholder={
                    subjectId === 'limba_romana'
                      ? 'Ex.: Care este ideea principală a textului?'
                      : 'Ex.: Explică pe scurt cauzele evenimentului din manual...'
                  }
                  className="min-h-[44px] flex-1 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-4 py-2.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68]"
                />
                <button
                  type="submit"
                  disabled={isAsking || question.trim().length < 2}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Întreabă</span>
                </button>
              </form>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
          <div className="flex items-center gap-2.5 text-[#141923]">
            <ListChecks className="h-5 w-5 text-[#1E4E68]" aria-hidden="true" />
            <h2 className="font-editorial text-lg font-semibold">Sesiuni recente</h2>
          </div>
          {sessions.length === 0 ? (
            <p className="mt-3 text-sm leading-relaxed text-[#526071]">
              Nu ai început încă nicio sesiune de lucru la această materie.
            </p>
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
                        {session.updatedAt.slice(0, 10)} · {Math.max(1, Math.floor(session.messages.length / 2))} întrebări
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
