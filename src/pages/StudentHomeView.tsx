import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { getOverallProgress } from '@/src/modules/progress';
import { getProfileActiveSubjectIds, type StudentProfile } from '@/src/modules/profiles';
import { listSubjects, resolveSubjectTitle } from '@/src/modules/textbookBase';
import { getLatestLessonContinuation } from '@/src/modules/tutor';
import {
  MOLDOVA_CURRICULUM_LABEL,
  getCoreQuickSubjectIds,
  getGradeAppropriateSubjectIds,
  getLanguageBadgeLabel,
  getSuggestedTopicsForSubject,
} from '@/src/shared/curriculum';
import {
  DEMO_ERROR_RECORDS,
  DEMO_QUIZ_ATTEMPTS,
  DEMO_STUDY_SESSIONS,
} from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeLabel,
  interpolate,
} from '@/src/shared/i18n';
import {
  BASE_SUBJECT_IDS,
  type StudentTabId,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';

interface StudentHomeViewProps {
  profile: StudentProfile;
  parentUid: string | null;
  uiLang: UiLanguage;
  isDemoMode?: boolean;
  onNavigate: (tab: StudentTabId) => void;
  onOpenSubject: (subjectId: SubjectId) => void;
  onStartTopicLesson: (subjectId: SubjectId, topic: string) => void;
  onStartTopicQuiz: (subjectId: SubjectId, topic: string) => void;
}

export function StudentHomeView({
  profile,
  parentUid,
  uiLang,
  isDemoMode = false,
  onNavigate,
  onOpenSubject,
  onStartTopicLesson,
  onStartTopicQuiz,
}: StudentHomeViewProps) {
  const t = UI_TEXT[uiLang].studentHome;
  const gradeLabel = formatGradeLabel(profile.grade, uiLang);
  const langBadge = getLanguageBadgeLabel(uiLang);
  const curriculumLabel = MOLDOVA_CURRICULUM_LABEL[uiLang];
  const effectiveParentUid = isDemoMode ? null : parentUid;

  const allSubjects = useMemo(() => listSubjects(effectiveParentUid), [effectiveParentUid]);
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const pinnedIds = useMemo(
    () => (isDemoMode ? [...BASE_SUBJECT_IDS] : getProfileActiveSubjectIds(profile)),
    [isDemoMode, profile],
  );
  const gradeSubjectIds = useMemo(
    () => getGradeAppropriateSubjectIds(profile.grade),
    [profile.grade],
  );
  const primarySubjectIds = useMemo(() => {
    if (isDemoMode) return [...BASE_SUBJECT_IDS];
    const order: SubjectId[] = [];
    const pushUnique = (id: SubjectId) => {
      if (!order.includes(id) && allSubjects.some((s) => s.id === id)) {
        order.push(id);
      }
    };
    pinnedIds.forEach(pushUnique);
    getCoreQuickSubjectIds(profile.grade).forEach(pushUnique);
    return order;
  }, [allSubjects, isDemoMode, pinnedIds, profile.grade]);

  const expandedSubjectIds = useMemo(() => {
    if (isDemoMode) return [...BASE_SUBJECT_IDS];
    const order: SubjectId[] = [...primarySubjectIds];
    gradeSubjectIds.forEach((id) => {
      if (!order.includes(id) && allSubjects.some((s) => s.id === id)) {
        order.push(id);
      }
    });
    allSubjects.forEach((s) => {
      if (!order.includes(s.id)) order.push(s.id);
    });
    return order;
  }, [allSubjects, gradeSubjectIds, isDemoMode, primarySubjectIds]);

  const visibleSubjects = useMemo(() => {
    const ids = showAllSubjects ? expandedSubjectIds : primarySubjectIds;
    return ids
      .map((id) => allSubjects.find((subject) => subject.id === id))
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [allSubjects, expandedSubjectIds, primarySubjectIds, showAllSubjects]);
  const hasMoreSubjects = !isDemoMode && expandedSubjectIds.length > primarySubjectIds.length;

  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId>(
    () => visibleSubjects[0]?.id ?? 'matematica',
  );
  const [topicInput, setTopicInput] = useState('');

  const safeSubjectId = allSubjects.some((s) => s.id === selectedSubjectId)
    ? selectedSubjectId
    : (visibleSubjects[0]?.id ?? 'matematica');

  const suggestedTopics = useMemo(
    () => getSuggestedTopicsForSubject(safeSubjectId, profile.grade, uiLang),
    [safeSubjectId, profile.grade, uiLang],
  );

  const continuation = isDemoMode
    ? { topicTitle: 'Umanismul și Renașterea' }
    : getLatestLessonContinuation(profile.id);
  const progress = isDemoMode
    ? {
        sessionsCount: DEMO_STUDY_SESSIONS.length,
        totalMinutes: DEMO_STUDY_SESSIONS.reduce((sum, s) => sum + s.durationMinutes, 0),
        quizAttemptsCount: DEMO_QUIZ_ATTEMPTS.length,
        averageAccuracyPercent: 67,
        unresolvedErrorsCount: DEMO_ERROR_RECORDS.filter((e) => !e.resolved).length,
      }
    : getOverallProgress(profile.id);

  const activeTopic = topicInput.trim();

  const handleExplain = () => {
    if (activeTopic) {
      onStartTopicLesson(safeSubjectId, activeTopic);
    } else {
      onOpenSubject(safeSubjectId);
    }
  };

  const handleStartQuiz = () => {
    onStartTopicQuiz(safeSubjectId, activeTopic);
  };

  return (
    <section className="space-y-8">
      <div className="space-y-2.5">
        <div className="inline-flex flex-wrap items-center gap-2 text-xs font-medium text-[#1E4E68]">
          <GraduationCap className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{curriculumLabel}</span>
          <span className="text-[#CBD2DC]" aria-hidden="true">·</span>
          <span className="text-[#526071]">{gradeLabel}</span>
          <span className="text-[#CBD2DC]" aria-hidden="true">·</span>
          <span className="text-[#526071]">{langBadge}</span>
        </div>
        <h1 className="font-editorial text-2xl font-semibold tracking-tight text-[#141923] sm:text-3xl">
          {interpolate(t.greeting, { name: profile.displayName })}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#526071]">
          {uiLang === 'ru'
            ? 'Выбери предмет и введи тему урока — объяснение и тест готовы сразу.'
            : 'Alege materia și introdu tema lecției — explicația și testul sunt gata imediat.'}
        </p>
      </div>

      {/* Main topic-based learning launcher */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 sm:p-7 space-y-6">
        {/* 1. Выбрать предмет */}
        <div className="space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#6E7C8E]">
            {uiLang === 'ru' ? '1. Выбрать предмет' : '1. Alege materia'}
          </p>
          <div className="flex flex-wrap gap-2">
            {visibleSubjects.map((subject) => {
              const selected = subject.id === safeSubjectId;
              return (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => {
                    setSelectedSubjectId(subject.id);
                    setTopicInput('');
                  }}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors ${
                    selected
                      ? 'border-[#1E4E68] bg-[#1E4E68] text-white'
                      : 'border-[#E2E6EC] bg-[#FAFBFC] text-[#141923] hover:border-[#1E4E68]/50 hover:bg-[#E9F0F4]/60'
                  }`}
                >
                  <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{resolveSubjectTitle(subject.id, uiLang, effectiveParentUid)}</span>
                </button>
              );
            })}
            {hasMoreSubjects && (
              <button
                type="button"
                onClick={() => setShowAllSubjects((prev) => !prev)}
                className="inline-flex min-h-[42px] items-center rounded-xl border border-dashed border-[#CBD2DC] bg-white px-3.5 py-2 text-xs font-medium text-[#526071] transition-colors hover:border-[#1E4E68]/50 hover:text-[#1E4E68]"
              >
                {showAllSubjects
                  ? uiLang === 'ru'
                    ? 'Свернуть'
                    : 'Restrânge'
                  : uiLang === 'ru'
                    ? `Ещё (+${expandedSubjectIds.length - primarySubjectIds.length})`
                    : `Mai multe (+${expandedSubjectIds.length - primarySubjectIds.length})`}
              </button>
            )}
          </div>
        </div>

        {/* 2. Ввести тему */}
        <div className="space-y-2.5">
          <label
            htmlFor="student-home-topic"
            className="block text-xs font-semibold uppercase tracking-wide text-[#6E7C8E]"
          >
            {uiLang === 'ru'
              ? '2. Ввести тему (или выбрать ниже)'
              : '2. Introdu tema (sau alege mai jos)'}
          </label>
          <input
            id="student-home-topic"
            type="text"
            value={topicInput}
            maxLength={200}
            onChange={(e) => setTopicInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && activeTopic) {
                e.preventDefault();
                handleExplain();
              }
            }}
            placeholder={
              uiLang === 'ru'
                ? 'Например: Фотосинтез, Квадратные уравнения, Штефан чел Маре...'
                : 'Ex.: Fotosinteza, Ecuații de gradul II, Ștefan cel Mare...'
            }
            className="min-h-[48px] w-full rounded-xl border border-[#CBD2DC] bg-[#FAFBFC] px-4 py-2.5 text-sm text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] focus:bg-white"
          />

          <div className="flex flex-wrap gap-2 pt-0.5">
            {suggestedTopics.map((suggestion) => {
              const isSelected = topicInput.trim() === suggestion;
              return (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setTopicInput(suggestion)}
                  className={`rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                    isSelected
                      ? 'border-[#1E4E68] bg-[#E9F0F4] text-[#173E53]'
                      : 'border-[#E2E6EC] bg-white text-[#526071] hover:border-[#1E4E68]/50 hover:text-[#141923]'
                  }`}
                >
                  {suggestion}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3–5. Главные действия */}
        <div className="grid grid-cols-1 gap-3 border-t border-[#E2E6EC] pt-5 sm:grid-cols-3">
          <button
            type="button"
            onClick={handleExplain}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#173E53]"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{uiLang === 'ru' ? 'Объяснить тему' : 'Explică tema'}</span>
          </button>

          <button
            type="button"
            onClick={handleStartQuiz}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#1E4E68] bg-white px-5 py-3 text-sm font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4]"
          >
            <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{uiLang === 'ru' ? 'Пройти тест' : 'Fă un test'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('errors')}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-5 py-3 text-sm font-semibold text-[#141923] transition-colors hover:border-[#CBD2DC] hover:bg-[#F0F2F5]"
          >
            <RotateCcw className="h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
            <span>
              {uiLang === 'ru' ? 'Разобрать ошибки' : 'Revizuiește greșelile'}
              {progress.unresolvedErrorsCount > 0 ? ` (${progress.unresolvedErrorsCount})` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* Continuation & Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onNavigate('tutor')}
          className="flex items-center justify-between gap-4 rounded-2xl border border-[#E2E6EC] bg-white p-5 text-left transition-colors hover:border-[#CBD2DC]"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-[#6E7C8E]">{t.continuationEyebrow}</p>
            <p className="truncate text-sm font-semibold text-[#141923]">
              {continuation ? continuation.topicTitle : t.readyTitle}
            </p>
            <p className="text-xs text-[#526071]">
              {continuation
                ? t.continuationResume
                : uiLang === 'ru'
                  ? 'Открой диалог с репетитором или прикрепи фото страницы.'
                  : 'Deschide lecția cu meditatorul sau atașează fotografia unei pagini.'}
            </p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#6E7C8E]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('progress')}
          className="flex items-center justify-between gap-4 rounded-2xl border border-[#E2E6EC] bg-white p-5 text-left transition-colors hover:border-[#CBD2DC]"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-[#6E7C8E]">
              {uiLang === 'ru' ? 'Мой прогресс' : 'Progresul meu'}
            </p>
            <p className="text-sm font-semibold text-[#141923] tabular-nums">
              {interpolate(t.quizzesCompleted, { count: progress.quizAttemptsCount })}
              {progress.averageAccuracyPercent !== null
                ? ` · ${progress.averageAccuracyPercent}%`
                : ''}
            </p>
            <p className="text-xs text-[#526071] tabular-nums">
              {interpolate(t.errorsOpen, { count: progress.unresolvedErrorsCount })}
            </p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#6E7C8E]" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
