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
  getSubjectApiLabels,
  groupChunksByTopic,
  listActiveBooksForStudent,
  listSubjects,
  resolveSubjectShortTitle,
  resolveSubjectTitle,
  type TextbookChunkRecord,
  type TopicGroup,
} from '@/src/modules/textbookBase';
import { getAcademicYearForDate } from '@/src/shared/academicYear';
import {
  DEMO_QUIZ_ATTEMPTS,
  DEMO_TEXTBOOKS,
  getDemoChunksForSubject,
  getDemoQuizzes,
} from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeLabel,
  formatGradeShort,
  getQuestionTypeLabel,
  interpolate,
} from '@/src/shared/i18n';
import {
  BASE_SUBJECT_IDS,
  type GradeLevel,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';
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
  grade: GradeLevel;
  uiLang: UiLanguage;
  parentUid: string | null;
  syncCloud: boolean;
  subjectId: SubjectId;
  activeSubjectIds?: SubjectId[];
  testMode: boolean;
  isDemoMode?: boolean;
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

export function QuizzesView({
  profileId,
  grade,
  uiLang,
  parentUid,
  syncCloud,
  subjectId,
  activeSubjectIds,
  testMode,
  isDemoMode = false,
  initialChunks,
  initialTopicTitle,
  onClearInitialChunks,
  onSelectSubject,
  onGoToLessons,
}: QuizzesViewProps) {
  const t = UI_TEXT[uiLang].quizzes;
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

  const topicGroups = useMemo(
    () => groupChunksByTopic(baseInfo.cleanChunks, uiLang),
    [baseInfo.cleanChunks, uiLang],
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
    isDemoMode
      ? getDemoQuizzes(uiLang).filter((q) => q.subjectId === subjectId)
      : listQuizDefinitions(subjectId).filter((q) => q.studentId === profileId),
  );
  const [attempts, setAttempts] = useState<QuizAttempt[]>(() =>
    isDemoMode
      ? DEMO_QUIZ_ATTEMPTS.filter((a) => a.subjectId === subjectId)
      : listQuizAttempts(profileId).filter((a) => a.subjectId === subjectId),
  );

  useEffect(() => {
    const nextSaved = isDemoMode
      ? getDemoQuizzes(uiLang).filter((q) => q.subjectId === subjectId)
      : listQuizDefinitions(subjectId).filter((q) => q.studentId === profileId);
    setSavedQuizzes(nextSaved);
    setAttempts(
      isDemoMode
        ? DEMO_QUIZ_ATTEMPTS.filter((a) => a.subjectId === subjectId)
        : listQuizAttempts(profileId)
            .filter((a) => a.subjectId === subjectId)
            .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()),
    );
    setActiveQuiz(isDemoMode ? nextSaved[0] ?? null : null);
    setAnswers({});
    setGradingSummary(null);
    setGenError(null);
    setSaveNotice(null);
  }, [isDemoMode, profileId, subjectId, uiLang]);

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

  const toggleTopicSelection = (group: TopicGroup) => {
    const groupIds = group.chunks.map((c) => c.id);
    setSelectedChunkIds((prev) => {
      const hasAnyFromGroup = groupIds.some((id) => prev.includes(id));
      const allFromGroupSelected =
        groupIds.length > 0 && groupIds.every((id) => prev.includes(id));
      if (allFromGroupSelected || (groupIds.length > 5 && hasAnyFromGroup)) {
        return prev.filter((id) => !groupIds.includes(id));
      }
      const nextWithoutGroup = prev.filter((id) => !groupIds.includes(id));
      const merged = [...nextWithoutGroup, ...groupIds];
      return merged.slice(-5);
    });
  };

  const handleGenerateQuiz = async () => {
    if (isDemoMode) return;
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
      const matchingGroups = topicGroups.filter((group) =>
        group.chunks.some((c) => selectedChunkIds.includes(c.id)),
      );
      let resolvedTopicTitle = initialTopicTitle || '';
      if (!resolvedTopicTitle && matchingGroups.length === 1) {
        const onlyGroup = matchingGroups[0];
        const selectedParts = onlyGroup.parts.filter((p) => selectedChunkIds.includes(p.id));
        resolvedTopicTitle =
          selectedParts.length === 1 && onlyGroup.parts.length > 1
            ? `${onlyGroup.title} — ${selectedParts[0].partLabel}`
            : onlyGroup.title;
      }
      const topicTitle =
        resolvedTopicTitle ||
        chosenChunks[0].topic ||
        chosenChunks[0].chapter ||
        subjectTitle;

      const subjectLabels = getSubjectApiLabels(subjectId, effectiveParentUid);
      const generated = await generateQuizApi({
        subjectId,
        subjectNameRu: subjectLabels.subjectNameRu,
        subjectNameRo: subjectLabels.subjectNameRo,
        grade,
        uiLang,
        chunks: chosenChunks,
        questionCount,
        topicTitle,
      });

      const definition: QuizDefinition = {
        id: createId('quiz'),
        subjectId,
        grade,
        studentId: profileId,
        textbookId: selectedBook?.id,
        language: selectedBook?.language ?? uiLang,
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
      setSavedQuizzes(listQuizDefinitions(subjectId).filter((q) => q.studentId === profileId));
      setActiveQuiz(definition);
      setQuizStartMs(Date.now());
      onClearInitialChunks?.();
    } catch (error) {
      setGenError(
        error instanceof Error
          ? error.message
          : uiLang === 'ru'
            ? 'Не удалось сгенерировать тест сейчас. Попробуйте снова.'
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

    const summary = gradeQuiz(activeQuiz, answers, profileId, uiLang);
    setGradingSummary(summary);

    if (isDemoMode) {
      setSaveNotice(demoText.quizNotSaved);
      return;
    }

    const elapsedMinutes = Math.max(1, Math.min(60, Math.round((Date.now() - quizStartMs) / 60000)));
    const now = new Date().toISOString();
    const attemptGrade = activeQuiz.grade ?? grade;
    const academicYear = getAcademicYearForDate(now);
    const weakTopics = Array.from(
      new Set(
        summary.errorRecords
          .map((e) => e.topicTitle.trim())
          .filter(Boolean),
      ),
    ).slice(0, 12);
    const attempt: QuizAttempt = {
      id: createId('att'),
      profileId,
      quizId: activeQuiz.id,
      subjectId: activeQuiz.subjectId,
      grade: attemptGrade,
      academicYear,
      percentage: summary.accuracyPercent,
      weakTopics,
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
            grade: attemptGrade,
            academicYear,
            language: activeQuiz.language ?? selectedBook?.language ?? uiLang,
            topicTitle: activeQuiz.title.slice(0, 160),
            durationMinutes: elapsedMinutes,
            kind: 'quiz',
            completedAt: now,
          },
          errorRecords: summary.errorRecords.map((err) => ({
            ...err,
            grade: attemptGrade,
            academicYear,
          })),
        },
        { parentUid, syncCloud },
      );

      setAttempts(
        listQuizAttempts(profileId)
          .filter((a) => a.subjectId === subjectId)
          .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()),
      );

      setSaveNotice(synced ? t.savedSynced : t.savedLocal);
    } catch {
      setSaveNotice(t.savedLocal);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#6E7C8E]">
            {interpolate(t.eyebrow, { subject: subjectTitle, grade: gradeLabel })}
          </p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
            {t.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">{t.subtitle}</p>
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

      <InspectionNote enabled={testMode} title={uiLang === 'ru' ? 'Модуль тестов (5–12 кл.)' : 'Modul teste (clasele V–XII)'}>
        {uiLang === 'ru'
          ? `Вопросы генерируются через Gemini Flash-Lite строго по выбранным фрагментам для «${gradeLabel}». Язык: ${uiLang.toUpperCase()}. Проверка выполняется в коде (grader.ts).`
          : `Întrebările sunt generate prin Gemini Flash-Lite strict din fragmentele pentru ${gradeLabel}. Limbă: ${uiLang.toUpperCase()}. Verificarea este deterministă în cod (grader.ts).`}
      </InspectionNote>

      {baseInfo.cleanChunks.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          meta={t.emptyMeta}
          title={t.emptyTitle}
          description={interpolate(t.emptyDesc, { grade: gradeLabel })}
          action={
            <button
              type="button"
              onClick={onGoToLessons}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0"
            >
              {t.backToLessons}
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
                {activeQuiz.requestedQuestionCount &&
                activeQuiz.requestedQuestionCount > activeQuiz.questions.length
                  ? interpolate(t.questionsOf, {
                      count: activeQuiz.questions.length,
                      total: activeQuiz.requestedQuestionCount,
                    })
                  : interpolate(t.questionsSimple, { count: activeQuiz.questions.length })}
                {' · '}
                {subjectShort}
                {' · '}
                {formatGradeShort(activeQuiz.grade ?? grade, uiLang)}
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
              {t.chooseOtherChunks}
            </button>
          </div>

          {activeQuiz.insufficientMaterial && (
            <div className="space-y-1.5 rounded-2xl border border-[#E2D4C0] bg-[#FAF3EA] px-5 py-3.5 text-xs leading-relaxed text-[#5C3409]">
              <p>
                {(uiLang === 'ru' ? activeQuiz.materialNoteRu : activeQuiz.materialNoteRo) ||
                  interpolate(t.insufficientFallback, { count: activeQuiz.questions.length })}
              </p>
            </div>
          )}

          {gradingSummary && (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#6E7C8E]">{t.yourResult}</p>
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
                  <span>{t.retryBtn}</span>
                </button>
              </div>
              {gradingSummary.errorRecords.length > 0 && !isDemoMode && (
                <p className="mt-3 border-t border-[#E2E6EC] pt-3 text-xs text-[#526071]">
                  {interpolate(t.addedToReview, { count: gradingSummary.errorRecords.length })}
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
                      {interpolate(t.questionIndex, { index: qIndex + 1 })} ·{' '}
                      {getQuestionTypeLabel(question.type, uiLang)}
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
                        {graded.isCorrect ? t.correct : t.needsReview}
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
                            {boolVal ? t.trueLabel : t.falseLabel}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {question.type === 'short_answer' && (
                    <div className="space-y-2">
                      <label className="sr-only" htmlFor={`quiz-short-${question.id}`}>
                        {getQuestionTypeLabel('short_answer', uiLang)}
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
                        placeholder={t.shortPlaceholder}
                        className="min-h-[44px] w-full max-w-lg rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-4 py-2.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68]"
                      />
                    </div>
                  )}

                  {graded && (
                    <div className="space-y-2 border-t border-[#E2E6EC] pt-3 text-sm">
                      {!graded.isCorrect && (
                        <p className="text-xs font-medium text-[#526071]">
                          {t.correctAnswerLabel}{' '}
                          <span className="text-[#141923]">{graded.expectedAnswerDisplay}</span>
                        </p>
                      )}
                      <p className="text-[#526071]">
                        {uiLang === 'ru' ? graded.explanationRu : graded.explanationRo}
                      </p>
                      {testMode && (
                        <div
                          lang="ru"
                          className="space-y-1 rounded-xl bg-[#FAF3EA] px-3 py-2 text-xs text-[#5C3409]"
                        >
                          <p>
                            {uiLang === 'ru' ? `RO: ${graded.explanationRo}` : `RU: ${graded.explanationRu}`}
                          </p>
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
                {t.checkAnswers}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-6 lg:col-span-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                  {t.createTitle}
                </h2>
                <p className="text-xs text-[#6E7C8E] tabular-nums">
                  {interpolate(t.createDesc, { selected: selectedChunkIds.length })}
                </p>
              </div>
              {selectedBook && (
                availableBooks.length > 1 ? (
                  <select
                    aria-label={uiLang === 'ru' ? 'Учебник' : 'Manual'}
                    value={selectedBook.id}
                    onChange={(e) => setSelectedTextbookId(e.target.value)}
                    className="rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3 py-1.5 text-xs font-medium text-[#141923] outline-none focus:border-[#1E4E68]"
                  >
                    {availableBooks.map((book) => (
                      <option key={book.id} value={book.id}>
                        {book.title} ({book.language.toUpperCase()})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3 py-1.5 text-xs font-medium text-[#526071] max-w-full truncate">
                    {selectedBook.title} · {selectedBook.language.toUpperCase()}
                  </span>
                )
              )}
            </div>

            <div className="max-h-[380px] divide-y divide-[#E2E6EC] overflow-y-auto rounded-xl border border-[#E2E6EC]">
              {topicGroups.map((group) => {
                const groupIds = group.chunks.map((c) => c.id);
                const selectedInGroup = groupIds.filter((id) => selectedChunkIds.includes(id)).length;
                const allSelected = selectedInGroup === groupIds.length && groupIds.length > 0;
                const partiallySelected = selectedInGroup > 0 && !allSelected;

                return (
                  <div
                    key={group.key}
                    className={`px-4 py-3.5 transition-colors ${
                      selectedInGroup > 0 ? 'bg-[#E9F0F4]/50' : 'hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = partiallySelected;
                        }}
                        onChange={() => toggleTopicSelection(group)}
                        className="mt-1 h-4 w-4 shrink-0 accent-[#1E4E68]"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold text-[#141923]">
                            {group.title}
                          </span>
                          {!group.isFallbackTitle && (
                            <span className="text-xs font-medium text-[#526071] tabular-nums">
                              ({group.pageRangeLabel})
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#6E7C8E] tabular-nums">
                          {group.chapter ? `${group.chapter} · ` : ''}
                          {group.parts.length > 1
                            ? uiLang === 'ru'
                              ? `${group.parts.length} ${group.parts.length <= 4 ? 'части' : 'частей'}`
                              : `${group.parts.length} părți`
                            : `${group.totalWords} ${uiLang === 'ru' ? 'слов' : 'cuv.'}`}
                        </p>
                      </div>
                    </label>

                    {group.parts.length > 1 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 pl-7">
                        {group.parts.map((part) => {
                          const partChecked = selectedChunkIds.includes(part.id);
                          return (
                            <button
                              key={part.id}
                              type="button"
                              onClick={() => toggleChunkSelection(part.id)}
                              className={`inline-flex min-h-[30px] items-center rounded-lg border px-2.5 text-xs font-medium tabular-nums transition-colors ${
                                partChecked
                                  ? 'border-[#1E4E68] bg-[#1E4E68] text-white'
                                  : 'border-[#CBD2DC] bg-white text-[#526071] hover:border-[#1E4E68] hover:text-[#141923]'
                              }`}
                            >
                              {part.partLabel} ({part.pageRangeLabel})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {genError && (
              <div className="rounded-xl bg-[#FAF3EA] px-4 py-3 text-xs text-[#5C3409]">
                {genError}
              </div>
            )}

            {isDemoMode && (
              <div className="rounded-xl border border-[#BFD3DF] bg-[#E9F0F4]/60 px-4 py-3 text-xs text-[#173E53]">
                {demoText.quizGenerateDisabled}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#6E7C8E]">{t.questionsLabel}</span>
                {([5, 7, 10] as const).map((count) => (
                  <button
                    key={count}
                    type="button"
                    disabled={isDemoMode}
                    onClick={() => setQuestionCount(count)}
                    className={`min-h-[40px] min-w-[44px] rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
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
                disabled={isDemoMode || selectedChunkIds.length === 0 || isGenerating}
                onClick={handleGenerateQuiz}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{t.generating}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>{interpolate(t.generateBtn, { count: questionCount })}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-6">
            <h2 className="font-editorial text-lg font-semibold text-[#141923]">
              {t.recentQuizzes}
            </h2>
            {savedQuizzes.length === 0 ? (
              <p className="text-sm text-[#526071]">{t.noQuizzes}</p>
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
                        {interpolate(t.questionsSimple, { count: quiz.questions.length })} ·{' '}
                        {formatGradeShort(quiz.grade ?? grade, uiLang)} · {t.resumeQuiz}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {attempts.length > 0 && (
              <div className="border-t border-[#E2E6EC] pt-4">
                <p className="text-xs font-medium text-[#6E7C8E]">{t.recentAttempts}</p>
                <ul className="mt-2 space-y-2">
                  {attempts.slice(0, 4).map((att) => (
                    <li
                      key={att.id}
                      className="flex items-center justify-between gap-2 text-xs text-[#526071] tabular-nums"
                    >
                      <span className="line-clamp-1">
                        {att.topicTitle} ({formatGradeShort(att.grade ?? grade, uiLang)})
                      </span>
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
