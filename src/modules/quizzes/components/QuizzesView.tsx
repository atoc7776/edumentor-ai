import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Paperclip,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  recordQuizCompletion,
  sanitizeSessionChecks,
  type SessionCheckRecord,
} from '@/src/modules/progress';
import {
  getSubjectApiLabels,
  listSubjects,
  resolveSubjectShortTitle,
  resolveSubjectTitle,
  type TextbookChunkRecord,
} from '@/src/modules/textbookBase';
import { getAcademicYearForDate } from '@/src/shared/academicYear';
import {
  MOLDOVA_CURRICULUM_LABEL,
  getLanguageBadgeLabel,
  getSuggestedTopicsForSubject,
} from '@/src/shared/curriculum';
import { resolveStudentGender, type StudentGender } from '@/src/shared/studentGender';
import {
  detectTopicGradeMismatch,
  formatCurriculumGrade,
  type QuizCurriculumScope,
} from '@/src/shared/curriculumAlignment';
import { DEMO_QUIZ_ATTEMPTS, getDemoQuizzes } from '@/src/shared/demoData';
import {
  compressImageFileForAi,
  type CompressedImageAttachment,
} from '@/src/shared/imageAttachment';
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
import {
  clampQuestionCountForGrade,
  formatAllowedCountsList,
  getAllowedQuestionCounts,
  getDefaultQuestionCountForGrade,
  type QuizQuestionCount,
} from '../questionCounts';
import type { QuizAnswerValue, QuizAttempt, QuizDefinition } from '../types';

interface QuizzesViewProps {
  profileId: string;
  studentName?: string;
  studentGender?: StudentGender;
  grade: GradeLevel;
  uiLang: UiLanguage;
  parentUid: string | null;
  syncCloud: boolean;
  subjectId: SubjectId;
  activeSubjectIds?: SubjectId[];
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
  studentName,
  studentGender,
  grade,
  uiLang,
  parentUid,
  syncCloud,
  subjectId,
  activeSubjectIds,
  isDemoMode = false,
  initialChunks,
  initialTopicTitle,
  onClearInitialChunks,
  onSelectSubject,
}: QuizzesViewProps) {
  const t = UI_TEXT[uiLang].quizzes;
  const demoText = UI_TEXT[uiLang].demo;
  const [tempGradeOverride, setTempGradeOverride] = useState<GradeLevel | null>(null);
  const effectiveGrade: GradeLevel = tempGradeOverride ?? grade;
  const gradeLabel = formatGradeLabel(effectiveGrade, uiLang);
  const profileGradeLabel = formatGradeLabel(grade, uiLang);
  const langBadge = getLanguageBadgeLabel(uiLang);
  const curriculumLabel = MOLDOVA_CURRICULUM_LABEL[uiLang];
  const effectiveParentUid = isDemoMode ? null : parentUid;
  const subjectTitle = resolveSubjectTitle(subjectId, uiLang, effectiveParentUid);
  const subjectShort = resolveSubjectShortTitle(subjectId, uiLang, effectiveParentUid);
  const allSubjects = useMemo(() => listSubjects(effectiveParentUid), [effectiveParentUid]);
  const suggestedTopics = useMemo(
    () => getSuggestedTopicsForSubject(subjectId, effectiveGrade, uiLang),
    [subjectId, effectiveGrade, uiLang],
  );

  const [topicInput, setTopicInput] = useState(initialTopicTitle ?? '');
  const [quizScope, setQuizScope] = useState<QuizCurriculumScope>('requested_topic');
  const [scopePromptOpen, setScopePromptOpen] = useState(false);
  const [highlightSuggestions, setHighlightSuggestions] = useState(false);
  const allowedQuestionCounts = useMemo(
    () => getAllowedQuestionCounts(effectiveGrade),
    [effectiveGrade],
  );
  const [questionCount, setQuestionCount] = useState<QuizQuestionCount>(() =>
    getDefaultQuestionCountForGrade(grade),
  );
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [optionalSnippet, setOptionalSnippet] = useState('');
  const [attachedImage, setAttachedImage] = useState<CompressedImageAttachment | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const suggestionsRef = useRef<HTMLDivElement | null>(null);

  const detectedMismatch = useMemo(
    () =>
      initialChunks && initialChunks.length > 0
        ? null
        : detectTopicGradeMismatch({
            subjectId,
            grade: effectiveGrade,
            topic: topicInput,
          }),
    [effectiveGrade, initialChunks, subjectId, topicInput],
  );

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
    setActiveQuiz(isDemoMode ? (nextSaved[0] ?? null) : null);
    setAnswers({});
    setGradingSummary(null);
    setGenError(null);
    setSaveNotice(null);
    if (initialTopicTitle) {
      setTopicInput(initialTopicTitle);
    } else {
      setTopicInput('');
    }
    setTempGradeOverride(null);
    setQuizScope('requested_topic');
    setScopePromptOpen(false);
    setHighlightSuggestions(false);
  }, [isDemoMode, profileId, subjectId, uiLang, initialTopicTitle]);

  useEffect(() => {
    setQuestionCount((prev) => clampQuestionCountForGrade(prev, effectiveGrade));
  }, [effectiveGrade]);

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
      allSubjects.filter((item) =>
        isDemoMode
          ? (BASE_SUBJECT_IDS as readonly SubjectId[]).includes(item.id)
          : allowedSubjectSet.has(item.id) || item.id === subjectId,
      ),
    [allSubjects, allowedSubjectSet, isDemoMode, subjectId],
  );

  const handleImagePick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAttachmentError(null);
    try {
      const compressed = await compressImageFileForAi(file);
      setAttachedImage(compressed);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'FILE_TOO_LARGE') {
        setAttachmentError(
          uiLang === 'ru'
            ? 'Файл слишком большой (максимум 15 МБ).'
            : 'Fișierul este prea mare (maxim 15 MB).',
        );
      } else {
        setAttachmentError(
          uiLang === 'ru'
            ? 'Не удалось загрузить изображение. Выберите JPG, PNG или WebP.'
            : 'Nu s-a putut încărca imaginea. Alege JPG, PNG sau WebP.',
        );
      }
    }
  };

  const canGenerate =
    !isDemoMode &&
    !isGenerating &&
    (topicInput.trim().length >= 2 ||
      optionalSnippet.trim().length >= 20 ||
      Boolean(attachedImage) ||
      Boolean(initialChunks && initialChunks.length > 0));

  const handleGenerateQuiz = async (options?: {
    scopeOverride?: QuizCurriculumScope;
    gradeOverride?: GradeLevel;
    bypassScopeConfirm?: boolean;
  }) => {
    if (!canGenerate) return;

    const targetGrade = options?.gradeOverride ?? effectiveGrade;
    const mismatchForTarget =
      initialChunks && initialChunks.length > 0
        ? null
        : detectTopicGradeMismatch({
            subjectId,
            grade: targetGrade,
            topic: topicInput,
          });

    // Always clarify before generating an out-of-grade quiz unless user already picked a choice
    if (mismatchForTarget && !options?.bypassScopeConfirm && !options?.scopeOverride) {
      setScopePromptOpen(true);
      return;
    }

    const chosenScope: QuizCurriculumScope = options?.scopeOverride ?? quizScope;
    setScopePromptOpen(false);
    setIsGenerating(true);
    setGenError(null);
    setSaveNotice(null);
    setGradingSummary(null);
    setAnswers({});

    try {
      const resolvedTopic = topicInput.trim() || initialTopicTitle?.trim() || subjectTitle;
      const subjectLabels = getSubjectApiLabels(subjectId, effectiveParentUid);
      const generated = await generateQuizApi({
        subjectId,
        subjectNameRu: subjectLabels.subjectNameRu,
        subjectNameRo: subjectLabels.subjectNameRo,
        grade: targetGrade,
        uiLang,
        questionCount,
        topicTitle: resolvedTopic,
        curriculum: 'moldova_mec',
        quizScope: chosenScope,
        optionalSnippet: optionalSnippet.trim() || undefined,
        imageBase64: attachedImage?.base64,
        imageMimeType: attachedImage?.mimeType,
        studentName,
        studentGender: resolveStudentGender(studentGender, studentName),
        chunks: initialChunks && initialChunks.length > 0 ? initialChunks : undefined,
      });

      const definition: QuizDefinition = {
        id: createId('quiz'),
        subjectId,
        grade: targetGrade,
        studentId: profileId,
        language: uiLang,
        title: generated.title || resolvedTopic,
        lessonId: null,
        sourceChunkIds: initialChunks ? initialChunks.map((c) => c.id) : [],
        requestedQuestionCount: questionCount,
        insufficientMaterial: generated.insufficientMaterial,
        materialNoteRo: generated.materialNoteRo,
        materialNoteRu: generated.materialNoteRu,
        curriculumAlignment: generated.curriculumAlignment,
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
      new Set(summary.errorRecords.map((e) => e.topicTitle.trim()).filter(Boolean)),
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

    const questionById = new Map(activeQuiz.questions.map((q) => [q.id, q]));
    const quizChecks: SessionCheckRecord[] = sanitizeSessionChecks(
      summary.results.map((r) => {
        const q = questionById.get(r.questionId);
        const explanation =
          uiLang === 'ru'
            ? r.explanationRu || r.explanationRo
            : r.explanationRo || r.explanationRu;
        const feedback = r.isCorrect
          ? explanation
          : uiLang === 'ru'
            ? `Верный ответ: ${r.expectedAnswerDisplay}. ${explanation}`.trim()
            : `Răspuns corect: ${r.expectedAnswerDisplay}. ${explanation}`.trim();
        const verdict: SessionCheckRecord['verdict'] = r.isCorrect
          ? 'correct'
          : r.matchedKeywords.length > 0
            ? 'partial'
            : 'incorrect';
        return {
          question: q?.prompt ?? r.expectedAnswerDisplay,
          childAnswer: r.studentAnswerDisplay || '—',
          verdict,
          feedback,
          timestamp: now,
        };
      }),
      now,
    );
    const quizStatusLabel =
      uiLang === 'ru'
        ? `Тест: ${summary.correctCount}/${summary.totalQuestions} (${summary.accuracyPercent}%)`
        : `Test: ${summary.correctCount}/${summary.totalQuestions} (${summary.accuracyPercent}%)`;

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
            language: activeQuiz.language ?? uiLang,
            topicTitle: activeQuiz.title.slice(0, 160),
            durationMinutes: elapsedMinutes,
            kind: 'quiz',
            completedAt: now,
            scoreCorrect: summary.correctCount,
            scoreTotal: summary.totalQuestions,
            statusLabel: quizStatusLabel,
            checks: quizChecks,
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
            {curriculumLabel} · {gradeLabel} · {langBadge}
          </p>
          <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
            {t.title}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
            {uiLang === 'ru'
              ? `Введи тему или выбери из списка — тест из ${formatAllowedCountsList(effectiveGrade, 'ru')} вопросов будет создан сразу по программе ${gradeLabel}.`
              : `Introdu tema sau alege din listă — un test de ${formatAllowedCountsList(effectiveGrade, 'ro')} întrebări va fi generat imediat conform programei pentru ${gradeLabel}.`}
          </p>
          {tempGradeOverride !== null && tempGradeOverride !== grade && (
            <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#BFD3DF] bg-[#E9F0F4] px-3 py-1.5 text-xs text-[#173E53]">
              <span>
                {uiLang === 'ru'
                  ? `Временный режим: ${gradeLabel} (в профиле: ${profileGradeLabel})`
                  : `Mod temporar: ${gradeLabel} (în profil: ${profileGradeLabel})`}
              </span>
              <button
                type="button"
                onClick={() => setTempGradeOverride(null)}
                className="font-semibold underline hover:text-[#141923]"
              >
                {uiLang === 'ru'
                  ? `Вернуться в ${grade} класс`
                  : `Înapoi la ${profileGradeLabel}`}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1">
          {subjectAvailability.map((definition) => {
            const active = definition.id === subjectId;
            return (
              <button
                key={definition.id}
                type="button"
                onClick={() => onSelectSubject(definition.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#141923] shadow-sm'
                    : 'text-[#526071] hover:text-[#141923]'
                }`}
              >
                {resolveSubjectShortTitle(definition.id, uiLang, effectiveParentUid)}
              </button>
            );
          })}
        </div>
      </div>

      {activeQuiz ? (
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
              {uiLang === 'ru' ? 'Новый тест по другой теме' : 'Test nou pe altă temă'}
            </button>
          </div>

          {activeQuiz.curriculumAlignment && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#E5C9A8] bg-[#FAF3EA] px-5 py-3.5 text-xs text-[#5C3409]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#8F4F0E]">
                  {uiLang === 'ru'
                    ? activeQuiz.curriculumAlignment.badgeRu
                    : activeQuiz.curriculumAlignment.badgeRo}
                  {' · '}
                  {uiLang === 'ru'
                    ? activeQuiz.curriculumAlignment.recommendedGradeLabelRu
                    : activeQuiz.curriculumAlignment.recommendedGradeLabelRo}
                </p>
                <p className="leading-relaxed">
                  {uiLang === 'ru'
                    ? activeQuiz.curriculumAlignment.messageRu
                    : activeQuiz.curriculumAlignment.messageRo}
                </p>
              </div>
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
                      {question.sourcePage && question.sourcePage > 0
                        ? ` · p. ${question.sourcePage}`
                        : ''}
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
                    <div className="grid max-w-md grid-cols-2 gap-3">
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
          <div className="space-y-5 rounded-2xl border border-[#E2E6EC] bg-white p-6 lg:col-span-2">
            <div className="space-y-1">
              <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                {uiLang === 'ru' ? 'Создать тест по теме' : 'Creează un test pe temă'}
              </h2>
              <p className="text-xs text-[#6E7C8E]">
                {uiLang === 'ru'
                  ? `Предмет: ${subjectTitle} · ${gradeLabel} · ${curriculumLabel}`
                  : `Materia: ${subjectTitle} · ${gradeLabel} · ${curriculumLabel}`}
              </p>
            </div>

            <div className="space-y-2.5">
              <label htmlFor="quiz-topic-input" className="block text-xs font-semibold text-[#526071]">
                {uiLang === 'ru' ? 'Тема теста' : 'Tema testului'}
              </label>
              <input
                id="quiz-topic-input"
                type="text"
                value={topicInput}
                maxLength={200}
                disabled={isGenerating || isDemoMode}
                onChange={(e) => setTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canGenerate) {
                    e.preventDefault();
                    void handleGenerateQuiz();
                  }
                }}
                placeholder={
                  uiLang === 'ru'
                    ? 'Например: Фотосинтез, Теорема Пифагора, Штефан чел Маре...'
                    : 'Ex.: Fotosinteza, Teorema lui Pitagora, Ștefan cel Mare...'
                }
                className="min-h-[46px] w-full rounded-xl border border-[#CBD2DC] bg-[#FAFBFC] px-4 py-2.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] focus:bg-white disabled:opacity-60"
              />

              <div
                ref={suggestionsRef}
                className={`space-y-1.5 rounded-xl transition-colors ${
                  highlightSuggestions ? 'border border-[#1E4E68]/40 bg-[#F4F8FA] p-2.5' : ''
                }`}
              >
                {highlightSuggestions && (
                  <p className="text-[11px] font-semibold text-[#1E4E68]">
                    {uiLang === 'ru'
                      ? `Темы курса ${gradeLabel}:`
                      : `Teme din programa pentru ${gradeLabel}:`}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {suggestedTopics.map((suggestion) => {
                    const selected = topicInput.trim() === suggestion;
                    return (
                      <button
                        key={suggestion}
                        type="button"
                        disabled={isGenerating || isDemoMode}
                        onClick={() => {
                          setTopicInput(suggestion);
                          setHighlightSuggestions(false);
                          setScopePromptOpen(false);
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-left text-xs font-medium transition-colors ${
                          selected
                            ? 'border-[#1E4E68] bg-[#E9F0F4] text-[#173E53]'
                            : 'border-[#E2E6EC] bg-[#FAFBFC] text-[#526071] hover:border-[#1E4E68]/50 hover:text-[#141923]'
                        }`}
                      >
                        {suggestion}
                      </button>
                    );
                  })}
                </div>
              </div>

              {detectedMismatch && (
                <div
                  role="status"
                  className={`space-y-3 rounded-xl border px-4 py-3.5 text-xs text-[#5C3409] transition-shadow ${
                    scopePromptOpen
                      ? 'border-[#8F4F0E] bg-[#FDF6EC] ring-2 ring-[#8F4F0E]/20'
                      : 'border-[#E5C9A8] bg-[#FAF3EA]'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#8F4F0E]">
                        {uiLang === 'ru' ? detectedMismatch.badgeRu : detectedMismatch.badgeRo}
                        {' · '}
                        {uiLang === 'ru'
                          ? detectedMismatch.recommendedGradeLabelRu
                          : detectedMismatch.recommendedGradeLabelRo}
                      </p>
                      <p className="leading-relaxed">
                        {scopePromptOpen
                          ? uiLang === 'ru'
                            ? 'Перед созданием теста выбери один из двух вариантов ниже:'
                            : 'Înainte de a genera testul, alege una dintre cele două opțiuni de mai jos:'
                          : uiLang === 'ru'
                            ? 'Уточни, для какого курса составить вопросы:'
                            : 'Clarifică pentru ce curs vrei să fie întrebările:'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={isGenerating || isDemoMode}
                      onClick={() => {
                        setQuizScope('requested_topic');
                        if (scopePromptOpen) {
                          void handleGenerateQuiz({
                            scopeOverride: 'requested_topic',
                            bypassScopeConfirm: true,
                          });
                        }
                      }}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        quizScope === 'requested_topic'
                          ? 'border-[#8F4F0E] bg-white font-semibold text-[#5C3409]'
                          : 'border-[#E5C9A8] bg-[#FDF6EC] text-[#5C3409] hover:bg-white'
                      }`}
                    >
                      <span className="block text-xs font-semibold">
                        {uiLang === 'ru' ? 'По теме из запроса' : 'Din tema cerută'}
                      </span>
                      <span className="block text-[11px] font-normal text-[#8F4F0E]">
                        {uiLang === 'ru'
                          ? `Кратко, с пометкой «вне программы ${effectiveGrade} класса»`
                          : `Accesibil, cu mențiunea „în afara programei”`}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isGenerating || isDemoMode}
                      onClick={() => {
                        setQuizScope('current_grade_course');
                        if (scopePromptOpen) {
                          void handleGenerateQuiz({
                            scopeOverride: 'current_grade_course',
                            bypassScopeConfirm: true,
                          });
                        }
                      }}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        quizScope === 'current_grade_course'
                          ? 'border-[#1E4E68] bg-white font-semibold text-[#173E53]'
                          : 'border-[#E5C9A8] bg-[#FDF6EC] text-[#5C3409] hover:bg-white'
                      }`}
                    >
                      <span className="block text-xs font-semibold">
                        {uiLang === 'ru'
                          ? `По курсу ${effectiveGrade} класса`
                          : `Din programa clasei (${effectiveGrade})`}
                      </span>
                      <span className="block text-[11px] font-normal text-[#6E7C8E]">
                        {uiLang === 'ru'
                          ? 'Актуальные темы MEC выбранного класса'
                          : 'Teme actuale MEC ale clasei selectate'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 pl-6">
                    {detectedMismatch.recommendedGrade !== null && (
                      <button
                        type="button"
                        disabled={isGenerating || isDemoMode}
                        onClick={() => {
                          setTempGradeOverride(detectedMismatch.recommendedGrade);
                          setQuizScope('requested_topic');
                          setScopePromptOpen(false);
                        }}
                        className="rounded-lg bg-[#8F4F0E] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#703D0A] disabled:opacity-50"
                      >
                        {uiLang === 'ru'
                          ? `Переключиться на ${formatCurriculumGrade(detectedMismatch.recommendedGrade, 'ru')}`
                          : `Treci la ${formatCurriculumGrade(detectedMismatch.recommendedGrade, 'ro')}`}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isGenerating || isDemoMode}
                      onClick={() => {
                        setTopicInput('');
                        setScopePromptOpen(false);
                        setHighlightSuggestions(true);
                        suggestionsRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'center',
                        });
                      }}
                      className="rounded-lg border border-[#8F4F0E]/30 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#5C3409] transition-colors hover:bg-[#FDF6EC] disabled:opacity-50"
                    >
                      {uiLang === 'ru'
                        ? `Выбрать тему ${effectiveGrade} класса`
                        : `Alege o temă pentru ${gradeLabel}`}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {!isDemoMode && (
              <div className="rounded-xl border border-[#E2E6EC] bg-[#F6F7F9]/70 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setAttachmentOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#1E4E68] hover:underline"
                >
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {uiLang === 'ru'
                      ? 'Добавить фрагмент / фото страницы (необязательно)'
                      : 'Adaugă fragment / poză de pagină (opțional)'}
                  </span>
                </button>

                {attachmentOpen && (
                  <div className="mt-3 space-y-3">
                    <textarea
                      rows={3}
                      value={optionalSnippet}
                      maxLength={8000}
                      onChange={(e) => setOptionalSnippet(e.target.value)}
                      placeholder={
                        uiLang === 'ru'
                          ? 'Вставьте текст параграфа или конспекта, чтобы вопросы опирались на него...'
                          : 'Lipește un scurt fragment sau notițele din lecție...'
                      }
                      className="w-full rounded-lg border border-[#CBD2DC] bg-white px-3 py-2 text-xs text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68]"
                    />

                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleImagePick(e)}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-[#CBD2DC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#E9F0F4]"
                      >
                        <ImagePlus className="h-3.5 w-3.5 text-[#1E4E68]" aria-hidden="true" />
                        <span>
                          {uiLang === 'ru' ? 'Прикрепить фото страницы' : 'Atașează poză pagină'}
                        </span>
                      </button>

                      {(optionalSnippet.trim() || attachedImage) && (
                        <button
                          type="button"
                          onClick={() => {
                            setOptionalSnippet('');
                            setAttachedImage(null);
                            setAttachmentError(null);
                          }}
                          className="text-xs font-medium text-[#9F2B2B] hover:underline"
                        >
                          {uiLang === 'ru' ? 'Очистить вложение' : 'Elimină atașamentul'}
                        </button>
                      )}
                    </div>

                    {attachmentError && (
                      <p className="text-xs text-[#9F2B2B]" role="alert">
                        {attachmentError}
                      </p>
                    )}

                    {attachedImage && (
                      <div className="flex items-center gap-3 rounded-lg border border-[#E2E6EC] bg-white p-2">
                        <img
                          src={attachedImage.previewUrl}
                          alt={attachedImage.fileName}
                          className="h-14 w-14 rounded-md border border-[#E2E6EC] object-cover"
                        />
                        <p className="min-w-0 flex-1 truncate text-xs font-medium text-[#141923]">
                          {attachedImage.fileName}
                        </p>
                        <button
                          type="button"
                          onClick={() => setAttachedImage(null)}
                          aria-label={uiLang === 'ru' ? 'Удалить фото' : 'Șterge poza'}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#526071] hover:bg-[#F6F7F9]"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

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
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#6E7C8E]">{t.questionsLabel}</span>
                {allowedQuestionCounts.map((count) => (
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
                disabled={!canGenerate}
                onClick={() => void handleGenerateQuiz()}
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
