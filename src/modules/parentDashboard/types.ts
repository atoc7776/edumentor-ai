import type {
  ErrorRecord,
  RecurringErrorGroup,
} from '@/src/modules/errorAnalysis';
import type {
  OverallProgressSummary,
  StudySessionRecord,
  SubjectProgressSummary,
} from '@/src/modules/progress';
import type { QuizAttempt } from '@/src/modules/quizzes';
import type { SubjectDefinition } from '@/src/modules/textbookBase';

import type { GradeLevel, UiLanguage } from '@/src/shared/types';

export interface ProblemTopicSummary {
  subjectId: string;
  topicTitle: string;
  unresolvedErrorsCount: number;
}

export interface TopicActivitySummary {
  subjectId: string;
  topicTitle: string;
  quizAttemptsCount: number;
  sessionsCount: number;
  latestAccuracyPercent: number | null;
  bestAccuracyPercent: number | null;
  unresolvedErrorsCount: number;
  totalErrorsCount: number;
  needsReview: boolean;
  lastActivityAt: string;
}

export type RecommendationTone = 'attention' | 'progress' | 'strength' | 'pace';

export interface ParentRecommendation {
  id: string;
  title: string;
  description: string;
  tone?: RecommendationTone;
  actionHint?: string;
}

export interface RecommendationsMeta {
  tier: 'empty' | 'initial' | 'detailed';
  evaluatedQuizzesCount: number;
  evaluatedSessionsCount: number;
  evaluatedErrorsCount: number;
  unresolvedErrorsCount: number;
  statusText: string;
  generatedAt: string;
}

export interface ParentDashboardSnapshotOptions {
  uiLang?: UiLanguage;
  studentName?: string;
  studentGrade?: GradeLevel;
}

export interface ParentDashboardSnapshot {
  profileId: string | null;
  overall: OverallProgressSummary;
  subjects: Array<{
    definition: SubjectDefinition;
    progress: SubjectProgressSummary;
    unitsCount: number;
    lessonsCount: number;
  }>;
  quizAttempts: QuizAttempt[];
  sessionHistory: StudySessionRecord[];
  problemTopics: ProblemTopicSummary[];
  topicSummaries: TopicActivitySummary[];
  recurringErrors: RecurringErrorGroup[];
  recentErrors: ErrorRecord[];
  recommendations: ParentRecommendation[];
  recommendationsMeta: RecommendationsMeta;
}
