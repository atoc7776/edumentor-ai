import type { CurriculumAlignment } from '@/src/shared/curriculumAlignment';
import type { SubjectId } from '@/src/shared/types';

export interface TutorSourceRef {
  chapter: string;
  topic: string;
  page: number;
}

export interface SubjectAlignment {
  detectedSubjectId: SubjectId;
  labelRu: string;
  labelRo: string;
  noteRu: string;
  noteRo: string;
}

export interface TutorMessage {
  id: string;
  role: 'student' | 'mentor';
  content: string;
  createdAt: string;
  sources?: TutorSourceRef[];
  notInBase?: boolean;
  noteRu?: string;
  curriculumAlignment?: CurriculumAlignment;
  subjectAlignment?: SubjectAlignment;
  matchedChunkIds?: string[];
  matchedScores?: Array<{ id: string; page: number; score: number; terms: string[] }>;
}

export interface TutorSession {
  id: string;
  profileId: string;
  subjectId: SubjectId;
  lessonId: string | null;
  topicTitle: string;
  messages: TutorMessage[];
  updatedAt: string;
}

export interface LessonContinuation {
  subjectId: SubjectId;
  lessonId: string | null;
  topicTitle: string;
  updatedAt: string;
}
