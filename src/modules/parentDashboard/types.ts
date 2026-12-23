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

export interface ProblemTopicSummary {
  subjectId: string;
  topicTitle: string;
  unresolvedErrorsCount: number;
}

export interface ParentRecommendation {
  id: string;
  title: string;
  description: string;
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
  recurringErrors: RecurringErrorGroup[];
  recentErrors: ErrorRecord[];
  recommendations: ParentRecommendation[];
}
