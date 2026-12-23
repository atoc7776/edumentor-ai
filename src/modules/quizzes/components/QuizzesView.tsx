import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { InspectionNote } from '@/src/components/InspectionNote';
import { recordQuizCompletion } from '@/src/modules/progress';
import {
  getChunksForOwnerAndSubject,
  getSubjectById,
  listSubjects,
  type TextbookChunkRecord,
} from '@/src/modules/textbookBase';
import type { SubjectId } from '@/src/shared/types';
import { generateQuizApi } from '../api';
import { gradeQuiz, type QuizGradingSummary } from '../grader';
import {
  listQuizAttempts,
  listQuizDefinitions,
  saveQuizDefinitions,
} from '../service';
import type { QuizAnswerValue, QuizAttempt, QuizDefinition } from '../types';

interface QuizzesViewProps {
  profileId: string;
  parentUid: string | null;
  syncCloud: boolean;
  subjectId: SubjectId;
  testMode: boolean;
  initialChunks?: TextbookChunkRecord[] | null;
  initialTopicTitle?: string;
  onClearInitialChunks?: () => void;
  onSelectSubject: (subjectId: SubjectId) => void;
  onGoToLessons: () => void;
}

function createId(prefix: string): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `${prefix}_${window.crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

const QUESTION_TYPE_LABEL_RO: Record<string, string> = {
  multiple_choice: 'Alegere multiplă',
  true_false: 'Adevărat / Fals',
  short_answer: 'Răspuns scurt',
};

export function QuizzesView({
  profileId,
  parentUid,
  syncCloud,
  subjectId,
  testMode,
  initialChunks,
  initialTopicTitle,
  onClearInitialChunks,
  onSelectSubject,
  onGoToLessons,
}: QuizzesViewProps) {
  const subject = getSubjectById(subjectId);
  const allSubjects = listSubjects();
  const baseInfo = useMemo(
    () => getChunksForOwnerAndSubject(parentUid, subjectId),
    [parentUid, subjectId],
  );

  const [selectedChunkIds, setSelectedChunkIds] = useState<string[]>([]);
  const [questionCount, setQuestionCount] = useState<5 | 7 | 10>(7);
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<QuizDefinition | null>(null);
  const [answers, setAnswers] = useState<Record<string, QuizAnswerValue>>({});
  const [gradingSummary, setGradingSummary] = useState<QuizGradingSummary | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [quizStartMs, setQuizStartMs] = useState<number>(() => Date.now());

  const [savedQuizzes, setSavedQuizzes] = useState<QuizDefinition[]>(() =>
    listQuizDefinitions(subjectId),
  );
  const [attempts, setAttempts] = useState<QuizAttempt[]>(() =>
    listQuizAttempts(profileId).filter((a) => a.subjectId === subjectId),
  );

  useEffect(() => {
    setSavedQuizzes(listQuizDefinitions(subjectId));
    setAttempts(
      listQuizAttempts(profileId)
        .filter((a) => a.subjectId === subjectId)
        .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()),
    );
    setActiveQuiz(null);
    setAnswers({});
    setGradingSummary(null);
    setGenError(null);
    setSaveNotice(null);
  }, [profileId, subjectId]);

  useEffect(() => {
    if (initialChunks && initialChunks.length > 0) {
      setSelectedChunkIds(initialChunks.slice(0, 5).map((c) => c.id));
    } else if (baseInfo.cleanChunks.length > 0) {
      setSelectedChunkIds((prev) => {
        const stillValid = prev.filter((id) => baseInfo.cleanChunks.some((c) => c.id === id));
        return stillValid.length > 0 ? stillValid : [baseInfo.cleanChunks[0].id];
      });
    } else {
      setSelectedChunkIds([]);
    }
  }, [initialChunks, baseInfo.cleanChunks]);

  const subjectAvailability = useMemo(
    () =>
      allSubjects.map((item) => ({
        definition: item,
        cleanCount: getChunksForOwnerAndSubject(parentUid, item.id).cleanChunks.length,
      })),
    [allSubjects, parentUid],
  );

  const toggleChunkSelection = (chunkId: string) => {
    setSelectedChunkIds((prev) => {
      if (prev.includes(chunkId)) {
        return prev.filter((id) => id !== chunkId);
      }
      if (prev.length >= 5) {
        return [...prev.slice(1), chunkId];
      }
      return [...prev, chunkId];
    });
  };

  const handleGenerateQuiz = async () => {
    const chosenChunks = baseInfo.cleanChunks.filter((chunk) =>
      selectedChunkIds.includes(chunk.id),
    );
    if (chosenChunks.length === 0 || isGenerating) return;

    setIsGenerating(true);
    setGenError(null);
    setSaveNotice(null);
    setGradingSummary(null);
    setAnswers({});

    try {
      const topicTitle =
        initialTopicTitle ||
        chosenChunks[0].topic ||
        chosenChunks[0].chapter ||
        subject?.titleRo ||
        'Mini-test';

      const generated = await generateQuizApi({
        subjectId,
        chunks: chosenChunks,
        questionCount,
        topicTitle,
      });

      const definition: QuizDefinition = {
        id: createId('quiz'),
        subjectId,
        title: generated.title,
        lessonId: null,
        sourceChunkIds: chosenChunks.map((c) => c.id),
        requestedQuestionCount: questionCount,
        insufficientMaterial: generated.insufficientMaterial,
        materialNoteRo: generated.materialNoteRo,
        materialNoteRu: generated.materialNoteRu,
        questions: generated.questions,
        createdAt: new Date().toISOString(),
      };

      const allDefs = listQuizDefinitions();
      saveQuizDefinitions([definition, ...allDefs].slice(0, 30));
      setSavedQuizzes(listQuizDefinitions(subjectId));
      setActiveQuiz(definition);
      setQuizStartMs(Date.now());
      onClearInitialChunks?.();
    } catch (error) {
      setGenError(
        error instanceof Error
          ? error.message
          : 'Nu s-a putut genera testul în acest moment. Încearcă din nou.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleOpenSavedQuiz = (quiz: QuizDefinition) => {
    setActiveQuiz(quiz);
    setAnswers({});
    setGradingSummary(null);
    setSaveNotice(null);
    setQuizStartMs(Date.now());
  };

  const allQuestionsAnswered = activeQuiz
    ? activeQuiz.questions.every((q) => {
        const val = answers[q.id];
        if (!val) return false;
        if (q.type === 'true_false') return typeof val.booleanValue === 'boolean';
        if (q.type === 'short_answer') return (val.textValue ?? '').trim().length > 0;
        return typeof val.optionIndex === 'number';
      })
    : false;

  const handleSubmitQuiz = async () => {
    if (!activeQuiz || gradingSummary) return;

    const summary = gradeQuiz(activeQuiz, answers, profileId);
    setGradingSummary(summary);

    const elapsedMinutes = Math.max(1, Math.min(60, Math.round((Date.now() - quizStartMs) / 60000)));
    const now = new Date().toISOString();
    const attempt: QuizAttempt = {
      id: createId('att'),
      profileId,
      quizId: activeQuiz.id,
      subjectId: activeQuiz.subjectId,
      topicTitle: activeQuiz.title.slice(0, 160),
      correctCount: summary.correctCount,
      totalQuestions: summary.totalQuestions,
      completedAt: now,
    };

    try {
      const { synced } = await recordQuizCompletion(
        {
          attempt,
          session: {
            id: createId('sess'),
            profileId,
            subjectId: activeQuiz.subjectId,
            topicTitle: activeQuiz.title.slice(0, 160),
            durationMinutes: elapsedMinutes,
            kind: 'quiz',
            completedAt: now,
          },
          errorRecords: summary.errorRecords,
        },
        { parentUid, syncCloud },
      );

      setAttempts(
        listQuizAttempts(profileId)
          .filter((a) => a.subjectId === subjectId)
          .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()),
      );

      setSaveNotice(
        synced
          ? 'Rezultatul a fost salvat și sincronizat.'
          : 'Rezultatul a fost salvat în istoricul tău.',
      );
    } catch {
      setSaveNotice('Rezultatul a fost salvat local.');
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#6E7C8E]">
            Verificare · {subject?.titleRo ?? 'Istorie'} · Clasa a VI-a
          </p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
            Teste
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
            Generează un test (5, 7 sau 10 întrebări) strict din fragmentele curate ale manualului:
            alegere multiplă, adevărat/fals și 1–2 răspunsuri scurte.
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

      <InspectionNote enabled={testMode} title="Модуль quizzes (детерминированная проверка)">
        Вопросы генерируются через Gemini Flash (<code>gemini-helium</code>) только по выбранным
        чистым фрагментам. Проверка ответов выполняется программно (<code>grader.ts</code>): точное
        совпадение для закрытых вопросов и нормализованное сопоставление ключевых слов для{' '}
        <code>short_answer</code>. Сохранённых тестов: {savedQuizzes.length}, попыток:{' '}
        {attempts.length}.
      </InspectionNote>

      {baseInfo.cleanChunks.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          meta="0 fragmente disponibile · 0 încercări înregistrate"
          title="Niciun test disponibil momentan"
          description="Testele pot fi generate doar după ce fragmente curate din manual sunt încărcate."
          action={
            <button
              type="button"
              onClick={onGoToLessons}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
            >
              Înapoi la lecții
            </button>
          }
        />
      ) : activeQuiz ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E6EC] bg-white px-6 py-4">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                {activeQuiz.title}
              </h2>
              <p className="mt-0.5 text-xs text-[#6E7C8E] tabular-nums">
                {activeQuiz.questions.length}
                {activeQuiz.requestedQuestionCount &&
                activeQuiz.requestedQuestionCount > activeQuiz.questions.length
                  ? ` din ${activeQuiz.requestedQuestionCount}`
                  : ''}{' '}
                întrebări · {subject?.shortTitleRo}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveQuiz(null);
                setGradingSummary(null);
                setAnswers({});
                setSaveNotice(null);
              }}
              className="min-h-[40px] rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2 text-xs font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
            >
              Alege alte fragmente
            </button>
          </div>

          {activeQuiz.insufficientMaterial && (
            <div className="space-y-1.5 rounded-2xl border border-[#E2D4C0] bg-[#FAF3EA] px-5 py-3.5 text-xs leading-relaxed text-[#5C3409]">
              <p>
                {activeQuiz.materialNoteRo ||
                  `În fragmentele selectate au fost suficiente fapte pentru ${activeQuiz.questions.length} întrebări distincte. Pentru un test mai lung, roagă părintele să adauge mai multe fragmente la această temă.`}
              </p>
              {testMode && activeQuiz.materialNoteRu && (
                <p lang="ru" className="opacity-90">
                  Проверка (тест): {activeQuiz.materialNoteRu}
                </p>
              )}
            </div>
          )}

          {gradingSummary && (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#6E7C8E]">Rezultatul tău</p>
                  <p className="mt-1 font-editorial text-3xl font-semibold text-[#141923] tabular-nums">
                    {gradingSummary.correctCount} / {gradingSummary.totalQuestions}
                    <span className="ml-3 text-lg font-medium text-[#526071]">
                      {gradingSummary.accuracyPercent}%
                    </span>
                  </p>
                  {saveNotice && <p className="mt-1 text-xs text-[#6E7C8E]">{saveNotice}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAnswers({});
                    setGradingSummary(null);
                    setSaveNotice(null);
                    setQuizStartMs(Date.now());
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Încearcă din nou</span>
                </button>
              </div>
              {gradingSummary.errorRecords.length > 0 && (
                <p className="mt-3 border-t border-[#E2E6EC] pt-3 text-xs text-[#526071]">
                  {gradingSummary.errorRecords.length} întrebări au fost adăugate în secțiunea
                  „Repetare” pentru consolidare.
                </p>
              )}
            </div>
          )}

          <div className="space-y-4">
            {activeQuiz.questions.map((question, qIndex) => {
              const current = answers[question.id] ?? {};
              const graded = gradingSummary?.results.find((r) => r.questionId === question.id);

              return (
                <div
                  key={question.id}
                  className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E7C8E] tabular-nums">
                    <span>
                      Întrebarea {qIndex + 1} · {QUESTION_TYPE_LABEL_RO[question.type] ?? 'Întrebare'}
                      {question.sourcePage ? ` · p. ${question.sourcePage}` : ''}
                    </span>
                    {graded && (
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          graded.isCorrect ? 'text-[#1E6B4F]' : 'text-[#8C4A1C]'
                        }`}
                      >
                        {graded.isCorrect ? (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                        )}
                        {graded.isCorrect ? 'Corect' : 'De revăzut'}
                      </span>
                    )}
                  </div>

                  <p className="text-base font-medium leading-relaxed text-[#141923]">
                    {question.prompt}
                  </p>

                  {question.type === 'multiple_choice' && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {question.options.map((option, optIdx) => {
                        const selected = current.optionIndex === optIdx;
                        const isRight = graded && optIdx === question.correctOptionIndex;
                        const isWrongSelected = graded && selected && !isRight;

                        let styleClass =
                          'border-[#E2E6EC] bg-[#FAFBFC] text-[#141923] hover:border-[#CBD2DC]';
                        if (isRight) {
                          styleClass = 'border-[#1E6B4F] bg-[#EDF7F3] text-[#124532]';
                        } else if (isWrongSelected) {
                          styleClass = 'border-[#B86A35] bg-[#FAF3EA] text-[#5C3409]';
                        } else if (selected) {
                          styleClass = 'border-[#1E4E68] bg-[#E9F0F4] text-[#141923]';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={Boolean(gradingSummary)}
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [question.id]: { optionIndex: optIdx },
                              }))
                            }
                            className={`min-h-[44px] rounded-xl border px-4 py-2.5 text-left text-sm transition-colors ${styleClass}`}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {question.type === 'true_false' && (
                    <div className="grid grid-cols-2 gap-3 max-w-md">
                      {[true, false].map((boolVal) => {
                        const selected = current.booleanValue === boolVal;
                        const expectedBool =
                          typeof question.correctBoolean === 'boolean'
                            ? question.correctBoolean
                            : question.correctOptionIndex === 0;
                        const isRight = graded && boolVal === expectedBool;
                        const isWrongSelected = graded && selected && !isRight;

                        let styleClass =
                          'border-[#E2E6EC] bg-[#FAFBFC] text-[#141923] hover:border-[#CBD2DC]';
                        if (isRight) {
                          styleClass = 'border-[#1E6B4F] bg-[#EDF7F3] text-[#124532]';
                        } else if (isWrongSelected) {
                          styleClass = 'border-[#B86A35] bg-[#FAF3EA] text-[#5C3409]';
                        } else if (selected) {
                          styleClass = 'border-[#1E4E68] bg-[#E9F0F4] text-[#141923]';
                        }

                        return (
                          <button
                            key={String(boolVal)}
                            type="button"
                            disabled={Boolean(gradingSummary)}
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [question.id]: { booleanValue: boolVal },
                              }))
                            }
                            className={`min-h-[44px] rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${styleClass}`}
                          >
                            {boolVal ? 'Adevărat' : 'Fals'}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {question.type === 'short_answer' && (
                    <div className="space-y-2">
                      <label className="sr-only" htmlFor={`quiz-short-${question.id}`}>
                        Răspuns scurt
                      </label>
                      <input
                        id={`quiz-short-${question.id}`}
                        type="text"
                        disabled={Boolean(gradingSummary)}
                        value={current.textValue ?? ''}
                        onChange={(e) =>
                          setAnswers((prev) => ({
                            ...prev,
                            [question.id]: { textValue: e.target.value },
                          }))
                        }
                        maxLength={200}
                        placeholder="Scrie un răspuns scurt (1–5 cuvinte sau un an)..."
                        className="min-h-[44px] w-full max-w-lg rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-4 py-2.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68]"
                      />
                    </div>
                  )}

                  {graded && (
                    <div className="space-y-2 border-t border-[#E2E6EC] pt-3 text-sm">
                      {!graded.isCorrect && (
                        <p className="text-xs font-medium text-[#526071]">
                          Răspuns corect: <span className="text-[#141923]">{graded.expectedAnswerDisplay}</span>
                        </p>
                      )}
                      <p className="text-[#526071]">{graded.explanationRo}</p>
                      {testMode && (
                        <div
                          lang="ru"
                          className="space-y-1 rounded-xl bg-[#FAF3EA] px-3 py-2 text-xs text-[#5C3409]"
                        >
                          <p>Проверка (тест): {graded.explanationRu}</p>
                          {question.type === 'short_answer' && question.acceptedKeywords && (
                            <p className="font-mono text-[11px]">
                              Ключевые слова: [{question.acceptedKeywords.join(', ')}] · совпало: [
                              {graded.matchedKeywords.join(', ')}]
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {!gradingSummary && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!allQuestionsAnswered}
                onClick={handleSubmitQuiz}
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#1E4E68] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Verifică răspunsurile
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-6 lg:col-span-2">
            <div className="space-y-1">
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                Creează un test din manual
              </h2>
              <p className="text-xs text-[#6E7C8E] tabular-nums">
                Alege 1–5 fragmente curate ({selectedChunkIds.length} selectate) și numărul de
                întrebări (echilibru între alegere multiplă, adevărat/fals și 1–2 răspunsuri scurte).
              </p>
            </div>

            <div className="max-h-[320px] divide-y divide-[#E2E6EC] overflow-y-auto rounded-xl border border-[#E2E6EC]">
              {baseInfo.cleanChunks.map((chunk) => {
                const checked = selectedChunkIds.includes(chunk.id);
                return (
                  <label
                    key={chunk.id}
                    className={`flex cursor-pointer items-start gap-3 px-4 py-3 text-sm transition-colors ${
                      checked ? 'bg-[#E9F0F4]/60' : 'hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleChunkSelection(chunk.id)}
                      className="mt-1 h-4 w-4 accent-[#1E4E68]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-[#141923] tabular-nums">
                        {chunk.topic || chunk.chapter || 'Fragment'} · p. {chunk.page}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs text-[#6E7C8E]">{chunk.text}</p>
                    </div>
                  </label>
                );
              })}
            </div>

            {genError && (
              <div className="rounded-xl bg-[#FAF3EA] px-4 py-3 text-xs text-[#5C3409]">
                {genError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#6E7C8E]">Întrebări:</span>
                {([5, 7, 10] as const).map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setQuestionCount(count)}
                    className={`min-h-[40px] min-w-[44px] rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors ${
                      questionCount === count
                        ? 'border-[#1E4E68] bg-[#E9F0F4] text-[#1E4E68]'
                        : 'border-[#E2E6EC] bg-white text-[#526071] hover:border-[#CBD2DC]'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={selectedChunkIds.length === 0 || isGenerating}
                onClick={handleGenerateQuiz}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Se generează...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Generează test ({questionCount})</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-6">
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              Teste recente
            </h2>
            {savedQuizzes.length === 0 ? (
              <p className="text-sm text-[#526071]">
                Nu ai generat încă niciun mini-test la această materie.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E6EC]">
                {savedQuizzes.slice(0, 6).map((quiz) => (
                  <li key={quiz.id} className="py-3">
                    <button
                      type="button"
                      onClick={() => handleOpenSavedQuiz(quiz)}
                      className="w-full text-left hover:text-[#1E4E68]"
                    >
                      <p className="line-clamp-1 text-sm font-medium text-[#141923]">
                        {quiz.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[#6E7C8E] tabular-nums">
                        {quiz.questions.length} întrebări · reia testul
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {attempts.length > 0 && (
              <div className="border-t border-[#E2E6EC] pt-4">
                <p className="text-xs font-medium text-[#6E7C8E]">Ultimele încercări</p>
                <ul className="mt-2 space-y-2">
                  {attempts.slice(0, 4).map((att) => (
                    <li
                      key={att.id}
                      className="flex items-center justify-between gap-2 text-xs text-[#526071] tabular-nums"
                    >
                      <span className="line-clamp-1">{att.topicTitle}</span>
                      <span className="font-semibold text-[#141923] whitespace-nowrap shrink-0">
                        {att.correctCount}/{att.totalQuestions}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
