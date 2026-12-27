import type { ErrorCategory } from '@/src/modules/errorAnalysis';
import type { CurriculumAlignment } from '@/src/shared/curriculumAlignment';
import type { GradeLevel, SubjectId } from '@/src/shared/types';

export type QuizQuestionType = 'multiple_choice' | 'true_false' | 'short_answer';

export interface QuizQuestion {
  id: string;
  type: QuizQuestionType;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  correctBoolean?: boolean;
  expectedAnswer?: string;
  acceptedKeywords?: string[];
  minKeywordsRequired?: number;
  explanation: string;
  explanationRu?: string;
  topicTitle: string;
  category?: ErrorCategory;
  sourcePage?: number;
}

export interface QuizDefinition {
  id: string;
  studentId?: string;
  textbookId?: string;
  language?: 'ru' | 'ro';
  subjectId: SubjectId;
  grade?: GradeLevel;
  title: string;
  lessonId: string | null;
  sourceChunkIds?: string[];
  requestedQuestionCount?: number;
  insufficientMaterial?: boolean;
  materialNoteRo?: string;
  materialNoteRu?: string;
  curriculumAlignment?: CurriculumAlignment;
  questions: QuizQuestion[];
  createdAt: string;
}

export interface QuizAttempt {
  id: string;
  profileId: string;
  quizId: string;
  subjectId: SubjectId;
  grade?: GradeLevel;
  academicYear?: string;
  percentage?: number;
  weakTopics?: string[];
  topicTitle: string;
  correctCount: number;
  totalQuestions: number;
  completedAt: string;
}

export interface QuizAnswerValue {
  optionIndex?: number | null;
  booleanValue?: boolean | null;
  textValue?: string;
}

export interface GradedQuestionResult {
  questionId: string;
  isCorrect: boolean;
  studentAnswerDisplay: string;
  expectedAnswerDisplay: string;
  matchedKeywords: string[];
  explanationRo: string;
  explanationRu: string;
  category: ErrorCategory;
  topicTitle: string;
  sourcePage?: number;
}
