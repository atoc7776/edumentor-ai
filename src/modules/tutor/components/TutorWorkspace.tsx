import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  History,
  ImagePlus,
  Loader2,
  Paperclip,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  computeChecksTotals,
  extractFallbackMiniCheck,
  listStudySessions,
  recordStudySession,
  sanitizeSessionCheck,
  sanitizeSessionChecks,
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
  getCoreQuickSubjectIds,
  getGradeAppropriateSubjectIds,
  getLanguageBadgeLabel,
  getSuggestedTopicsForSubject,
} from '@/src/shared/curriculum';
import { resolveStudentGender, type StudentGender } from '@/src/shared/studentGender';
import {
  detectTopicGradeMismatch,
  formatCurriculumGrade,
  type CurriculumAlignment,
} from '@/src/shared/curriculumAlignment';
import { getDemoTutorSessions } from '@/src/shared/demoData';
import {
  compressImageFileForAi,
  type CompressedImageAttachment,
} from '@/src/shared/imageAttachment';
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
  studentName?: string;
  studentGender?: StudentGender;
  grade: GradeLevel;
  uiLang: UiLanguage;
  parentUid: string | null;
  syncCloud: boolean;
  subjectId: SubjectId;
  activeSubjectIds?: SubjectId[];
  isDemoMode?: boolean;
  initialTopic?: string;
  autoAskInitialTopic?: boolean;
  onClearInitialTopic?: () => void;
  onSelectSubject: (subjectId: SubjectId) => void;
  onStartQuizFromChunks: (
    subjectId: SubjectId,
    chunks: TextbookChunkRecord[],
    topicTitle: string,
  ) => void;
  onStartQuizForTopic?: (subjectId: SubjectId, topicTitle: string) => void;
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

function stripRedundantMismatchPrefix(
  content: string,
  alignment?: CurriculumAlignment,
): string {
  if (!alignment) return content;
  const trimmed = content.trim();
  const lines = trimmed.split(/\n{2,}/);
  if (lines.length >= 2) {
    const first = lines[0].toLowerCase();
    if (
      first.startsWith('пометка (') ||
      first.startsWith('notă (') ||
      first.includes('вне программы') ||
      first.includes('în afara programei')
    ) {
      return lines.slice(1).join('\n\n').trim();
    }
  }
  return trimmed;
}

const CLOSING_QUESTION_PATTERNS = [
  /(?:хочешь|хотите)\s+(?:ли\s+)?(?:перейти|продолжить|пройти\s+тест|разобрать|узнать\s+ещ[её]|попробовать)/iu,
  /(?:перейд[её]м|продолжим|попробуем\s+ещ[её]|начн[её]м\s+тест)/iu,
  /(?:есть|остались)\s+(?:ли\s+)?(?:ещ[её]\s+)?вопросы/iu,
  /(?:вс[её]\s+ли\s+понятно|понятно\s+ли|нужно\s+ли\s+(?:что-то\s+)?(?:уточнить|объяснить|повторить))/iu,
  /(?:vrei|dorești)\s+să\s+(?:trecem|continuăm|facem\s+un\s+test|aprofundăm|explic|încercăm)/iu,
  /(?:ai|aveți)\s+(?:și\s+)?(?:alte\s+)?întrebări/iu,
  /(?:e\s+clar|este\s+clar|ai\s+înțeles|trecem\s+la\s+următoarea|continuăm\s+cu)/iu,
];

function isMentorWaitingForAnswer(
  messages: TutorMessage[],
  verdictMessageId: string | null,
): boolean {
  if (messages.length === 0) return false;
  const last = messages[messages.length - 1];
  if (last.role !== 'mentor') return false;
  if (verdictMessageId && last.id === verdictMessageId) return false;

  const text = last.content.trim();
  if (!text) return false;

  const stripped = text.replace(/[\s"'»”’)\]]+$/u, '');
  if (!stripped.endsWith('?')) return false;

  const lastQuestionMatch = stripped.match(/[^.!?\n]*\?$/u);
  const lastQuestion = (lastQuestionMatch ? lastQuestionMatch[0] : stripped).trim().toLowerCase();
  if (lastQuestion.length < 8) return false;

  if (CLOSING_QUESTION_PATTERNS.some((re) => re.test(lastQuestion))) {
    return false;
  }

  return true;
}

export function TutorWorkspace({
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
  initialTopic = '',
  autoAskInitialTopic = false,
  onClearInitialTopic,
  onSelectSubject,
  onStartQuizForTopic,
}: TutorWorkspaceProps) {
  const t = UI_TEXT[uiLang].tutor;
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

  const [topicInput, setTopicInput] = useState(initialTopic);
  const [question, setQuestion] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [failedState, setFailedState] = useState<{
    question: string;
    topic?: string;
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

  // Optional single-question snippet or page photo (no bulk PDF import)
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [sessionsDrawerOpen, setSessionsDrawerOpen] = useState(false);
  const [optionalSnippet, setOptionalSnippet] = useState('');
  const [attachedImage, setAttachedImage] = useState<CompressedImageAttachment | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [highlightSuggestions, setHighlightSuggestions] = useState(false);
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const questionInputRef = useRef<HTMLInputElement | null>(null);
  const suggestionsRef = useRef<HTMLDivElement | null>(null);
  const autoAskedRef = useRef(false);
  const pendingKeepSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!sessionsDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSessionsDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sessionsDrawerOpen]);

  const topicPreviewMismatch = useMemo(
    () =>
      detectTopicGradeMismatch({
        subjectId,
        grade: effectiveGrade,
        topic: topicInput,
      }),
    [subjectId, effectiveGrade, topicInput],
  );

  const [verdictMessageId, setVerdictMessageId] = useState<string | null>(null);
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const isAwaitingMiniCheckAnswer = useMemo(
    () =>
      activeSession
        ? isMentorWaitingForAnswer(activeSession.messages, verdictMessageId)
        : false,
    [activeSession, verdictMessageId],
  );

  useEffect(() => {
    const scoped = isDemoMode
      ? getDemoTutorSessions(subjectId, uiLang)
      : listTutorSessions(profileId)
          .filter((item) => item.subjectId === subjectId && countAnsweredQuestions(item) > 0)
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    setSessions(scoped);

    const keepSessionId = pendingKeepSessionIdRef.current;
    if (keepSessionId && scoped.some((item) => item.id === keepSessionId)) {
      pendingKeepSessionIdRef.current = null;
      const kept = scoped.find((item) => item.id === keepSessionId);
      setActiveSessionId(keepSessionId);
      if (kept) setTopicInput(kept.topicTitle);
      setFailedState(null);
      setHighlightSuggestions(false);
      return;
    }
    pendingKeepSessionIdRef.current = null;

    setActiveSessionId(autoAskInitialTopic && initialTopic ? null : (scoped[0]?.id ?? null));
    if (initialTopic) {
      setTopicInput(initialTopic);
    } else {
      setTopicInput('');
    }
    setQuestion('');
    setFailedState(null);
    setTempGradeOverride(null);
    setHighlightSuggestions(false);
    setVerdictMessageId(null);
  }, [isDemoMode, profileId, subjectId, uiLang, grade, initialTopic, autoAskInitialTopic]);

  const preferredSubjectIds = useMemo(
    () =>
      isDemoMode
        ? [...BASE_SUBJECT_IDS]
        : activeSubjectIds && activeSubjectIds.length > 0
          ? activeSubjectIds
          : [...BASE_SUBJECT_IDS],
    [isDemoMode, activeSubjectIds],
  );

  const primarySubjectIds = useMemo(() => {
    if (isDemoMode) return [...BASE_SUBJECT_IDS];
    const order: SubjectId[] = [];
    const pushUnique = (id: SubjectId) => {
      if (!order.includes(id) && allSubjects.some((item) => item.id === id)) {
        order.push(id);
      }
    };
    preferredSubjectIds.forEach(pushUnique);
    getCoreQuickSubjectIds(effectiveGrade).forEach(pushUnique);
    pushUnique(subjectId);
    return order;
  }, [allSubjects, effectiveGrade, isDemoMode, preferredSubjectIds, subjectId]);

  const expandedSubjectIds = useMemo(() => {
    if (isDemoMode) return [...BASE_SUBJECT_IDS];
    const order: SubjectId[] = [...primarySubjectIds];
    getGradeAppropriateSubjectIds(effectiveGrade).forEach((id) => {
      if (!order.includes(id) && allSubjects.some((item) => item.id === id)) {
        order.push(id);
      }
    });
    allSubjects.forEach((item) => {
      if (!order.includes(item.id)) order.push(item.id);
    });
    return order;
  }, [allSubjects, effectiveGrade, isDemoMode, primarySubjectIds]);

  const subjectAvailability = useMemo(() => {
    const ids = showAllSubjects ? expandedSubjectIds : primarySubjectIds;
    return ids
      .map((id) => allSubjects.find((item) => item.id === id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [allSubjects, expandedSubjectIds, primarySubjectIds, showAllSubjects]);

  const hiddenSubjectsCount = isDemoMode
    ? 0
    : Math.max(0, expandedSubjectIds.length - primarySubjectIds.length);

  const persistSessionUpdate = useCallback(
    (nextSession: TutorSession) => {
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
    },
    [profileId, subjectId],
  );

  const runAsk = useCallback(
    async (
      rawQuestion: string,
      options?: {
        topicOverride?: string;
        forceNewSession?: boolean;
        gradeOverride?: GradeLevel;
      },
    ) => {
      if (isDemoMode) return;
      const trimmed = rawQuestion.trim();
      const resolvedTopic = (options?.topicOverride ?? topicInput).trim();
      const requestGrade = options?.gradeOverride ?? effectiveGrade;
      if (trimmed.length < 2 || isAsking) return;

      setFailedState(null);
      setIsAsking(true);

      const now = new Date().toISOString();
      const studentMessage: TutorMessage = {
        id: createId('msg'),
        role: 'student',
        content: trimmed,
        createdAt: now,
      };

      const targetSession = options?.forceNewSession ? null : activeSession;
      const historyPayload = targetSession
        ? targetSession.messages.slice(-6).map((m) => ({
            role: m.role,
            content: m.content.slice(0, 1200),
          }))
        : undefined;

      try {
        const subjectLabels = getSubjectApiLabels(subjectId, effectiveParentUid);
        const apiReply = await askTutorApi({
          subjectId,
          subjectNameRu: subjectLabels.subjectNameRu,
          subjectNameRo: subjectLabels.subjectNameRo,
          grade: requestGrade,
          uiLang,
          question: trimmed,
          topic: resolvedTopic || undefined,
          curriculum: 'moldova_mec',
          optionalSnippet: optionalSnippet.trim() || undefined,
          imageBase64: attachedImage?.base64,
          imageMimeType: attachedImage?.mimeType,
          history: historyPayload,
          studentName,
          studentGender: resolveStudentGender(studentGender, studentName),
        });

        const mentorMessage: TutorMessage = {
          id: createId('msg'),
          role: 'mentor',
          content: apiReply.answer,
          createdAt: new Date().toISOString(),
          notInBase: false,
          sources: apiReply.sources,
          noteRu: apiReply.noteRu,
          curriculumAlignment: apiReply.curriculumAlignment,
          subjectAlignment: apiReply.subjectAlignment,
        };

        const derivedTopic =
          targetSession?.topicTitle ||
          resolvedTopic ||
          trimmed.slice(0, 80);

        const nextSession: TutorSession = targetSession
          ? {
              ...targetSession,
              messages: [...targetSession.messages, studentMessage, mentorMessage],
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

        const sessionNow = new Date().toISOString();
        const studySessionId = `sess_${nextSession.id}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        const existingStudySession = listStudySessions(profileId).find(
          (item) => item.id === studySessionId,
        );
        const previousChecks = sanitizeSessionChecks(existingStudySession?.checks, sessionNow);

        // Find the last mentor message before this student reply (for fallback mini-check detection)
        const previousMentorMsg = targetSession
          ? [...targetSession.messages].reverse().find((m) => m.role === 'mentor')
          : undefined;

        let newCheck = null;
        if (apiReply.miniCheckEvaluation?.isMiniCheckAnswer) {
          newCheck = sanitizeSessionCheck(
            {
              question: apiReply.miniCheckEvaluation.question || previousMentorMsg?.content.slice(-300) || derivedTopic,
              childAnswer: trimmed,
              verdict: apiReply.miniCheckEvaluation.verdict,
              feedback: apiReply.miniCheckEvaluation.feedback || apiReply.answer,
              timestamp: sessionNow,
            },
            sessionNow,
          );
        } else if (previousMentorMsg) {
          newCheck = extractFallbackMiniCheck({
            previousMentorText: previousMentorMsg.content,
            studentAnswer: trimmed,
            mentorReplyText: apiReply.answer,
            timestamp: sessionNow,
          });
        }

        setVerdictMessageId(newCheck ? mentorMessage.id : null);

        const nextChecks = newCheck
          ? sanitizeSessionChecks([...previousChecks, newCheck], sessionNow)
          : previousChecks;
        const totals = computeChecksTotals(nextChecks);
        const statusLabel =
          totals.total > 0
            ? uiLang === 'ru'
              ? `Мини-проверок: ${totals.correct}/${totals.total}`
              : `Mini-verificări: ${totals.correct}/${totals.total}`
            : undefined;

        void recordStudySession(
          {
            id: studySessionId,
            profileId,
            subjectId,
            grade,
            academicYear: getAcademicYearForDate(sessionNow),
            language: uiLang,
            topicTitle: derivedTopic.slice(0, 160),
            durationMinutes: Math.min(600, (existingStudySession?.durationMinutes ?? 0) + 3),
            kind: 'lesson',
            completedAt: sessionNow,
            ...(nextChecks.length > 0
              ? {
                  checks: nextChecks,
                  scoreCorrect: totals.correct,
                  scoreTotal: totals.total,
                  statusLabel,
                }
              : {}),
          },
          { parentUid, syncCloud },
        ).catch(() => {});
      } catch (error) {
        if (error instanceof TutorApiError) {
          setFailedState({
            question: trimmed,
            topic: resolvedTopic || undefined,
            message: error.message,
            kind: error.kind,
          });
        } else {
          setFailedState({
            question: trimmed,
            topic: resolvedTopic || undefined,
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
    },
    [
      activeSession,
      attachedImage,
      effectiveGrade,
      effectiveParentUid,
      grade,
      isAsking,
      isDemoMode,
      optionalSnippet,
      parentUid,
      persistSessionUpdate,
      profileId,
      studentGender,
      studentName,
      subjectId,
      syncCloud,
      topicInput,
      uiLang,
    ],
  );

  // Auto-explain when navigated from Student Home with a topic
  useEffect(() => {
    if (!autoAskInitialTopic || !initialTopic.trim() || isDemoMode || autoAskedRef.current) return;
    autoAskedRef.current = true;
    const prompt =
      uiLang === 'ru'
        ? `Объясни понятно тему «${initialTopic.trim()}» по программе ${grade} класса.`
        : `Explică clar tema „${initialTopic.trim()}” conform programei pentru ${gradeLabel}.`;
    onClearInitialTopic?.();
    void runAsk(prompt, { topicOverride: initialTopic.trim(), forceNewSession: true });
  }, [autoAskInitialTopic, grade, gradeLabel, initialTopic, isDemoMode, onClearInitialTopic, runAsk, uiLang]);

  const handleExplainTopic = (topicOverride?: string, gradeOverride?: GradeLevel) => {
    const resolved = (topicOverride ?? topicInput).trim();
    const targetGrade = gradeOverride ?? effectiveGrade;
    const targetGradeLabel = formatGradeLabel(targetGrade, uiLang);
    if (!resolved || isAsking || isDemoMode) return;
    setTopicInput(resolved);
    setHighlightSuggestions(false);
    const prompt =
      uiLang === 'ru'
        ? `Объясни понятно тему «${resolved}» по программе ${targetGrade} класса.`
        : `Explică clar tema „${resolved}” conform programei pentru ${targetGradeLabel}.`;
    void runAsk(prompt, {
      topicOverride: resolved,
      forceNewSession: true,
      gradeOverride: targetGrade,
    });
  };

  const handleSwitchGradeForTopic = (targetGrade: GradeLevel, topicText?: string) => {
    setTempGradeOverride(targetGrade);
    setHighlightSuggestions(false);
    const resolved = (topicText ?? (topicInput.trim() || activeSession?.topicTitle || '')).trim();
    if (resolved && !isDemoMode) {
      handleExplainTopic(resolved, targetGrade);
    }
  };

  const handlePickCurrentGradeTopic = () => {
    setTopicInput('');
    setHighlightSuggestions(true);
    suggestionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSwitchSubjectFromPhoto = (targetSubjectId: SubjectId) => {
    if (isDemoMode || !targetSubjectId || targetSubjectId === subjectId) return;
    if (activeSession) {
      const movedAt = new Date().toISOString();
      const updatedSession: TutorSession = {
        ...activeSession,
        subjectId: targetSubjectId,
        updatedAt: movedAt,
      };
      const allStored = listTutorSessions();
      const updatedAll = [
        updatedSession,
        ...allStored.filter((item) => item.id !== updatedSession.id),
      ].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      saveTutorSessions(updatedAll);
      pendingKeepSessionIdRef.current = updatedSession.id;

      const studySessionId = `sess_${updatedSession.id}`
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 120);
      const existingStudySession = listStudySessions(profileId).find(
        (item) => item.id === studySessionId,
      );
      if (existingStudySession) {
        void recordStudySession(
          {
            ...existingStudySession,
            subjectId: targetSubjectId,
            completedAt: movedAt,
          },
          { parentUid, syncCloud },
        ).catch(() => {});
      }
    }
    onSelectSubject(targetSubjectId);
  };

  const handleAsk = (event: FormEvent) => {
    event.preventDefault();
    void runAsk(question);
  };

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

  const currentTopicForQuiz =
    activeSession?.topicTitle || topicInput.trim() || subjectTitle;

  const hasAttachment = Boolean(optionalSnippet.trim() || attachedImage);

  return (
    <section className="flex min-h-[calc(100dvh-48px-60px-env(safe-area-inset-bottom,0px)-8px)] flex-1 flex-col gap-2 sm:gap-3 lg:min-h-0 lg:gap-4">
      {/* Compact top header & subject pills */}
      <div className="flex shrink-0 flex-col gap-2 sm:gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="hidden text-xs font-medium text-[#6E7C8E] sm:block">
            {curriculumLabel} · {gradeLabel} · {langBadge}
          </p>
          <div className="flex items-baseline justify-between gap-2 sm:block">
            <h1 className="font-editorial truncate text-lg font-semibold tracking-tight text-[#141923] sm:text-2xl lg:text-3xl">
              {t.title}
            </h1>
            <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[#6E7C8E] sm:hidden">
              {gradeLabel} · {langBadge}
            </span>
          </div>
          <p className="hidden max-w-2xl text-sm leading-relaxed text-[#526071] sm:block">
            {uiLang === 'ru'
              ? `Выбери предмет и тему — объясню материал для ${gradeLabel}. При желании можно добавить фрагмент текста или фото страницы.`
              : `Alege materia și tema — explic materia pentru ${gradeLabel}. Opțional poți adăuga un fragment de text sau fotografia unei pagini.`}
          </p>
          {tempGradeOverride !== null && tempGradeOverride !== grade && (
            <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[#BFD3DF] bg-[#E9F0F4] px-2.5 py-1 text-[11px] text-[#173E53] sm:px-3 sm:py-1.5 sm:text-xs">
              <span>
                {uiLang === 'ru'
                  ? `Временный просмотр для ${gradeLabel} (в профиле: ${profileGradeLabel})`
                  : `Vizualizare temporară pentru ${gradeLabel} (în profil: ${profileGradeLabel})`}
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

        <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1 sm:flex-wrap sm:overflow-visible">
          {subjectAvailability.map((definition) => {
            const active = definition.id === subjectId;
            return (
              <button
                key={definition.id}
                type="button"
                onClick={() => onSelectSubject(definition.id)}
                className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:min-h-[36px] sm:px-3 sm:py-1.5 ${
                  active
                    ? 'bg-white text-[#141923] shadow-sm'
                    : 'text-[#526071] hover:text-[#141923]'
                }`}
              >
                {resolveSubjectShortTitle(definition.id, uiLang, effectiveParentUid)}
              </button>
            );
          })}
          {hiddenSubjectsCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllSubjects((prev) => !prev)}
              className="min-h-[32px] rounded-lg border border-dashed border-[#CBD2DC] bg-white/70 px-2.5 py-1 text-[11px] font-medium text-[#526071] transition-colors hover:border-[#1E4E68]/50 hover:text-[#1E4E68] whitespace-nowrap shrink-0 sm:min-h-[36px] sm:px-3 sm:text-xs"
            >
              {showAllSubjects
                ? uiLang === 'ru'
                  ? 'Свернуть'
                  : 'Restrânge'
                : uiLang === 'ru'
                  ? `Ещё (+${hiddenSubjectsCount})`
                  : `Mai multe (+${hiddenSubjectsCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Compact topic bar + Explain button */}
      <div className="shrink-0 space-y-2 rounded-2xl border border-[#E2E6EC] bg-white p-3 sm:space-y-3 sm:p-4">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={topicInput}
            maxLength={200}
            disabled={isAsking || isDemoMode}
            onChange={(e) => setTopicInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && topicInput.trim().length >= 2) {
                e.preventDefault();
                handleExplainTopic();
              }
            }}
            placeholder={
              uiLang === 'ru'
                ? `Введите тему по предмету «${subjectTitle}»...`
                : `Introdu tema la „${subjectTitle}”...`
            }
            className="min-h-[38px] min-w-0 flex-1 rounded-xl border border-[#CBD2DC] bg-[#FAFBFC] px-3 py-1.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] focus:bg-white disabled:opacity-60 sm:min-h-[42px] sm:px-4"
          />
          <button
            type="button"
            disabled={isAsking || isDemoMode || topicInput.trim().length < 2}
            onClick={() => handleExplainTopic()}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#1E4E68] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 sm:min-h-[42px] sm:gap-2 sm:px-4 sm:text-sm"
          >
            <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            <span>{uiLang === 'ru' ? 'Объяснить' : 'Explică'}</span>
          </button>
        </div>

        {topicPreviewMismatch && (
          <div
            role="status"
            className="space-y-2 rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] px-3.5 py-2.5 text-xs text-[#5C3409]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-semibold text-[#8F4F0E]">
                  {uiLang === 'ru' ? topicPreviewMismatch.badgeRu : topicPreviewMismatch.badgeRo}
                  {' · '}
                  {uiLang === 'ru'
                    ? topicPreviewMismatch.recommendedGradeLabelRu
                    : topicPreviewMismatch.recommendedGradeLabelRo}
                </p>
                <p className="leading-relaxed">
                  {uiLang === 'ru'
                    ? topicPreviewMismatch.messageRu
                    : topicPreviewMismatch.messageRo}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-6">
              {topicPreviewMismatch.recommendedGrade !== null && (
                <button
                  type="button"
                  disabled={isAsking || isDemoMode}
                  onClick={() =>
                    handleSwitchGradeForTopic(
                      topicPreviewMismatch.recommendedGrade!,
                      topicInput,
                    )
                  }
                  className="min-h-[30px] rounded-lg bg-[#8F4F0E] px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#703D0A] disabled:opacity-50"
                >
                  {uiLang === 'ru'
                    ? `Переключиться на ${formatCurriculumGrade(topicPreviewMismatch.recommendedGrade, 'ru')}`
                    : `Treci la ${formatCurriculumGrade(topicPreviewMismatch.recommendedGrade, 'ro')}`}
                </button>
              )}
              <button
                type="button"
                disabled={isAsking || isDemoMode}
                onClick={handlePickCurrentGradeTopic}
                className="min-h-[30px] rounded-lg border border-[#8F4F0E]/30 bg-white px-2.5 py-1 text-xs font-semibold text-[#5C3409] transition-colors hover:bg-[#FDF6EC] disabled:opacity-50"
              >
                {uiLang === 'ru'
                  ? `Выбрать тему ${effectiveGrade} класса`
                  : `Alege o temă pentru ${gradeLabel}`}
              </button>
            </div>
          </div>
        )}

        <div
          ref={suggestionsRef}
          className={`space-y-1.5 rounded-xl transition-colors ${
            highlightSuggestions ? 'border border-[#1E4E68]/40 bg-[#F4F8FA] p-2' : ''
          }`}
        >
          {highlightSuggestions && (
            <p className="text-[11px] font-semibold text-[#1E4E68]">
              {uiLang === 'ru'
                ? `Темы по программе ${gradeLabel}:`
                : `Teme conform programei pentru ${gradeLabel}:`}
            </p>
          )}
          <div
            className={`no-scrollbar flex gap-1.5 ${
              highlightSuggestions
                ? 'flex-wrap'
                : 'flex-nowrap overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible'
            }`}
          >
            {suggestedTopics.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={isAsking || isDemoMode}
                onClick={() => handleExplainTopic(suggestion)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-[#E2E6EC] bg-[#FAFBFC] px-2.5 py-1 text-[11px] font-medium text-[#526071] transition-colors hover:border-[#1E4E68]/50 hover:text-[#141923] disabled:opacity-50 sm:text-xs"
              >
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Chat card with sticky compact topic bar + seamless bottom dock */}
      <div className="flex flex-1 flex-col rounded-t-2xl border border-[#E2E6EC] bg-white lg:rounded-2xl">
        {/* Sticky compact lesson header: single-line topic + quick chips */}
        <div className="sticky top-12 z-20 flex flex-col gap-1.5 rounded-t-2xl border-b border-[#E2E6EC] bg-white/95 px-3 py-2 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-2.5 lg:top-16">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="min-w-0 flex-1 truncate text-xs font-semibold text-[#141923] sm:text-sm"
              title={activeSession?.topicTitle || topicInput.trim() || subjectTitle}
            >
              {activeSession?.topicTitle || topicInput.trim() || subjectTitle}
            </span>
            {hasAttachment && (
              <span className="shrink-0 rounded-md bg-[#E9F0F4] px-1.5 py-0.5 text-[10px] font-medium text-[#173E53] whitespace-nowrap sm:px-2 sm:text-[11px]">
                {attachedImage && optionalSnippet.trim()
                  ? uiLang === 'ru'
                    ? 'Фото + текст'
                    : 'Poză + text'
                  : attachedImage
                    ? uiLang === 'ru'
                      ? 'Фото'
                      : 'Poză'
                    : uiLang === 'ru'
                      ? 'Фрагмент'
                      : 'Fragment'}
              </span>
            )}
          </div>

          <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:shrink-0 sm:overflow-visible">
            <button
              type="button"
              onClick={() => setSessionsDrawerOpen(true)}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#E2E6EC] bg-[#FAFBFC] px-2 text-[11px] font-medium text-[#526071] transition-colors hover:border-[#1E4E68]/40 hover:text-[#141923] whitespace-nowrap shrink-0 sm:min-h-[32px] sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              <History className="h-3.5 w-3.5 shrink-0 text-[#1E4E68]" aria-hidden="true" />
              <span>{t.recentSessions}</span>
              {sessions.length > 0 && (
                <span className="tabular-nums text-[#6E7C8E]">({sessions.length})</span>
              )}
            </button>
            {!isDemoMode && onStartQuizForTopic && (
              <button
                type="button"
                onClick={() => onStartQuizForTopic(subjectId, currentTopicForQuiz)}
                className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[#1E4E68]/40 bg-[#F4F8FA] px-2 text-[11px] font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] whitespace-nowrap shrink-0 sm:min-h-[32px] sm:gap-1.5 sm:px-2.5 sm:text-xs"
              >
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{uiLang === 'ru' ? 'Пройти тест' : 'Fă un test'}</span>
              </button>
            )}
            {!isDemoMode && (
              <button
                type="button"
                onClick={() => {
                  setActiveSessionId(null);
                  setFailedState(null);
                  setQuestion('');
                  setVerdictMessageId(null);
                  questionInputRef.current?.focus();
                }}
                className="inline-flex min-h-[30px] items-center rounded-lg border border-[#E2E6EC] bg-white px-2 text-[11px] font-medium text-[#526071] transition-colors hover:border-[#1E4E68]/40 hover:text-[#1E4E68] whitespace-nowrap shrink-0 sm:min-h-[32px] sm:px-2.5 sm:text-xs"
              >
                {t.newQuestion}
              </button>
            )}
          </div>
        </div>

        {/* Chat messages stream (ends flush above sticky bottom dock) */}
        <div className="flex-1 space-y-3 px-3 py-3 sm:space-y-4 sm:px-5 sm:py-4 lg:max-h-[480px] lg:overflow-y-auto">
          {!activeSession || activeSession.messages.length === 0 ? (
            <div className="space-y-1.5 py-6 text-center sm:py-8">
              <p className="font-editorial text-base font-semibold text-[#141923] sm:text-lg">
                {t.startTitle}
              </p>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-[#526071] sm:text-sm">
                {uiLang === 'ru'
                  ? 'Выбери тему сверху, задай свой вопрос ниже или прикрепи фото задания/страницы.'
                  : 'Alege o temă mai sus, scrie întrebarea mai jos sau atașează fotografia exercițiului.'}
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
                  className={`max-w-[94%] space-y-2 rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[85%] sm:px-4 sm:py-3 ${
                    msg.role === 'student'
                      ? 'bg-[#1E4E68] text-white'
                      : 'border border-[#E2E6EC] bg-[#FAFBFC] text-[#141923]'
                  }`}
                >
                  {msg.role === 'mentor' && msg.curriculumAlignment && (
                    <div className="space-y-2 rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] px-3 py-2 text-xs text-[#5C3409]">
                      <div className="flex items-start gap-2">
                        <AlertTriangle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8F4F0E]"
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                          <p className="font-semibold text-[#8F4F0E]">
                            {uiLang === 'ru'
                              ? msg.curriculumAlignment.badgeRu
                              : msg.curriculumAlignment.badgeRo}
                            {' · '}
                            {uiLang === 'ru'
                              ? msg.curriculumAlignment.recommendedGradeLabelRu
                              : msg.curriculumAlignment.recommendedGradeLabelRo}
                          </p>
                          <p className="leading-relaxed">
                            {uiLang === 'ru'
                              ? msg.curriculumAlignment.messageRu
                              : msg.curriculumAlignment.messageRo}
                          </p>
                        </div>
                      </div>
                      {!isDemoMode && (
                        <div className="flex flex-wrap gap-2 pl-5">
                          {msg.curriculumAlignment.recommendedGrade !== null && (
                            <button
                              type="button"
                              disabled={isAsking}
                              onClick={() =>
                                handleSwitchGradeForTopic(
                                  msg.curriculumAlignment!.recommendedGrade!,
                                  activeSession?.topicTitle || topicInput,
                                )
                              }
                              className="rounded-md bg-[#8F4F0E] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#703D0A] disabled:opacity-50"
                            >
                              {uiLang === 'ru'
                                ? `Переключиться на ${formatCurriculumGrade(msg.curriculumAlignment.recommendedGrade, 'ru')}`
                                : `Treci la ${formatCurriculumGrade(msg.curriculumAlignment.recommendedGrade, 'ro')}`}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isAsking}
                            onClick={handlePickCurrentGradeTopic}
                            className="rounded-md border border-[#8F4F0E]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5C3409] transition-colors hover:bg-[#FDF6EC] disabled:opacity-50"
                          >
                            {uiLang === 'ru'
                              ? `Выбрать тему ${effectiveGrade} класса`
                              : `Alege tema clasei (${effectiveGrade})`}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {msg.role === 'mentor' &&
                    msg.subjectAlignment &&
                    msg.subjectAlignment.detectedSubjectId !== subjectId && (
                      <div
                        role="status"
                        className="flex flex-col gap-2 rounded-xl border border-[#BFD3DF] bg-[#E9F0F4] px-3 py-2 text-xs text-[#173E53] sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1E4E68]"
                            aria-hidden="true"
                          />
                          <p className="leading-relaxed">
                            {uiLang === 'ru'
                              ? msg.subjectAlignment.noteRu
                              : msg.subjectAlignment.noteRo}
                          </p>
                        </div>
                        {!isDemoMode && (
                          <button
                            type="button"
                            disabled={isAsking}
                            onClick={() =>
                              handleSwitchSubjectFromPhoto(msg.subjectAlignment!.detectedSubjectId)
                            }
                            className="inline-flex min-h-[32px] shrink-0 items-center justify-center rounded-lg bg-[#1E4E68] px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap"
                          >
                            {uiLang === 'ru'
                              ? `Переключиться на ${msg.subjectAlignment.labelRu}`
                              : `Treci la ${msg.subjectAlignment.labelRo}`}
                          </button>
                        )}
                      </div>
                    )}

                  <p className="whitespace-pre-line">
                    {msg.role === 'mentor'
                      ? stripRedundantMismatchPrefix(msg.content, msg.curriculumAlignment)
                      : msg.content}
                  </p>

                  {msg.role === 'mentor' && msg.sources && msg.sources.some((s) => s.page > 0) && (
                    <div className="border-t border-[#E2E6EC] pt-2 text-xs text-[#6E7C8E] tabular-nums">
                      {msg.sources
                        .filter((src) => src.page > 0)
                        .map((src, idx) => (
                          <p key={`${src.page}-${idx}`}>
                            {t.sourcePrefix}: {subjectShort}
                            {src.chapter ? ` · ${src.chapter}` : ''}
                            {src.topic ? ` · ${src.topic}` : ''}
                            {` · p. ${src.page}`}
                          </p>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {isAsking && (
            <div className="flex items-center gap-2 text-xs text-[#6E7C8E]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1E4E68]" aria-hidden="true" />
              <span>
                {uiLang === 'ru' ? 'Готовлю понятное объяснение...' : 'Pregătesc explicația...'}
              </span>
            </div>
          )}
        </div>

        {failedState && (
          <div
            role="alert"
            className="flex flex-col gap-2 border-t border-[#E5C9A8] bg-[#FAF3EA] px-3 py-2.5 text-xs text-[#5C3409] sm:flex-row sm:items-center sm:justify-between sm:px-5"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-[#8F4F0E]">
                {getErrorCauseLabel(failedState.kind, uiLang)}
              </p>
              <p className="leading-relaxed">{failedState.message}</p>
            </div>
            <button
              type="button"
              disabled={isAsking}
              onClick={() =>
                void runAsk(failedState.question, { topicOverride: failedState.topic })
              }
              className="inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-[#8F4F0E]/30 bg-white px-3 text-xs font-semibold text-[#8F4F0E] transition-colors hover:bg-[#FDF6EC] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{uiLang === 'ru' ? 'Повторить' : 'Reîncearcă'}</span>
            </button>
          </div>
        )}

        {isDemoMode && (
          <div className="border-t border-[#BFD3DF] bg-[#E9F0F4]/60 px-3 py-2 text-xs text-[#173E53] sm:px-5">
            {demoText.tutorDisabledHint}
          </div>
        )}

        {/* Compact sticky bottom dock: optional attachment + input + contextual button */}
        <div className="sticky bottom-[calc(60px+env(safe-area-inset-bottom,0px))] z-30 border-t border-[#E2E6EC] bg-white/95 px-2.5 py-1.5 backdrop-blur-md sm:px-4 sm:py-2 lg:bottom-0 lg:rounded-b-2xl">
          {!isDemoMode && (
            <div className="mb-1">
              <button
                type="button"
                onClick={() => setAttachmentOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 py-0.5 text-[11px] font-medium text-[#1E4E68] hover:underline sm:text-xs"
              >
                <Paperclip className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span>
                  {uiLang === 'ru'
                    ? 'Добавить фрагмент / фото страницы (необязательно)'
                    : 'Adaugă fragment / poză de pagină (opțional)'}
                </span>
              </button>

              {attachmentOpen && (
                <div className="mt-1.5 max-h-[42vh] space-y-2 overflow-y-auto rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] p-2.5 sm:p-3">
                  <textarea
                    rows={2}
                    value={optionalSnippet}
                    maxLength={8000}
                    onChange={(e) => setOptionalSnippet(e.target.value)}
                    placeholder={
                      uiLang === 'ru'
                        ? 'Вставьте условие задачи, абзац из учебника или цитату...'
                        : 'Lipește enunțul exercițiului, un paragraf sau un citat...'
                    }
                    className="w-full rounded-lg border border-[#CBD2DC] bg-white px-2.5 py-1.5 text-xs text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68]"
                  />

                  <div className="flex flex-wrap items-center gap-2">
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
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#CBD2DC] bg-white px-2.5 text-xs font-medium text-[#141923] hover:bg-[#E9F0F4]"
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
                    <div className="flex items-center gap-2.5 rounded-lg border border-[#E2E6EC] bg-white p-1.5">
                      <img
                        src={attachedImage.previewUrl}
                        alt={attachedImage.fileName}
                        className="h-12 w-12 rounded-md border border-[#E2E6EC] object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[#141923]">
                          {attachedImage.fileName}
                        </p>
                        <p className="text-[11px] text-[#6E7C8E]">
                          {uiLang === 'ru' ? 'Готово к разбору' : 'Gata pentru analiză'}
                        </p>
                      </div>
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

          <form onSubmit={handleAsk} className="flex items-center gap-2">
            <label className="sr-only" htmlFor="tutor-question-input">
              {isAwaitingMiniCheckAnswer
                ? uiLang === 'ru'
                  ? 'Ответ на мини-проверку'
                  : 'Răspuns la mini-verificare'
                : t.newQuestion}
            </label>
            <input
              ref={questionInputRef}
              id="tutor-question-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={600}
              disabled={isAsking || isDemoMode}
              placeholder={
                isDemoMode
                  ? demoText.readOnlyNotice
                  : isAwaitingMiniCheckAnswer
                    ? uiLang === 'ru'
                      ? 'Напишите ваш ответ...'
                      : 'Scrie răspunsul...'
                    : uiLang === 'ru'
                      ? `Задайте вопрос по теме или предмету «${subjectShort}»...`
                      : `Pune o întrebare pe temă sau la „${subjectShort}”...`
              }
              className="min-h-[40px] min-w-0 flex-1 rounded-xl border border-[#CBD2DC] bg-[#FAFBFC] px-3 py-1.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] focus:bg-white disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-[44px] sm:px-3.5 sm:py-2"
            />
            <button
              type="submit"
              disabled={isAsking || isDemoMode || question.trim().length < 2}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#1E4E68] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 sm:min-h-[44px] sm:gap-2 sm:px-5 sm:py-2"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isAwaitingMiniCheckAnswer
                  ? uiLang === 'ru'
                    ? 'Ответить'
                    : 'Răspunde'
                  : t.askBtn}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* Recent sessions drawer/modal (closed by default) */}
      {sessionsDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#141923]/35 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recent-sessions-drawer-title"
          onClick={() => setSessionsDrawerOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-2xl border border-[#E2E6EC] bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6 max-h-[80vh] flex flex-col"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E6EC] pb-3">
              <div className="flex items-center gap-2 text-[#141923]">
                <History className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
                <h2
                  id="recent-sessions-drawer-title"
                  className="font-editorial text-lg font-semibold"
                >
                  {t.recentSessions}
                </h2>
              </div>
              <button
                type="button"
                aria-label={uiLang === 'ru' ? 'Закрыть' : 'Închide'}
                onClick={() => setSessionsDrawerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F6F7F9] hover:text-[#141923]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 overflow-y-auto">
              {sessions.length === 0 ? (
                <p className="py-4 text-sm leading-relaxed text-[#526071]">{t.noSessions}</p>
              ) : (
                <ul className="divide-y divide-[#E2E6EC]">
                  {sessions.slice(0, 12).map((session) => {
                    const selected = session.id === activeSession?.id;
                    return (
                      <li key={session.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSessionId(session.id);
                            setTopicInput(session.topicTitle);
                            setSessionsDrawerOpen(false);
                          }}
                          className={`w-full py-3 text-left transition-colors ${
                            selected
                              ? 'text-[#1E4E68]'
                              : 'text-[#141923] hover:text-[#1E4E68]'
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
        </div>
      )}
    </section>
  );
}
