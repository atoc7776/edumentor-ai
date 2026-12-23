import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { LessonContinuation, TutorSession } from './types';

export function listTutorSessions(profileId?: string): TutorSession[] {
  const sessions = readStorage<TutorSession[]>(STORAGE_KEYS.tutorSessions, []);
  if (!profileId) return sessions;
  return sessions.filter((session) => session.profileId === profileId);
}

export function getLatestLessonContinuation(profileId: string): LessonContinuation | null {
  const sessions = listTutorSessions(profileId);
  if (sessions.length === 0) return null;
  const sorted = [...sessions].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  const latest = sorted[0];
  return {
    subjectId: latest.subjectId,
    lessonId: latest.lessonId,
    topicTitle: latest.topicTitle,
    updatedAt: latest.updatedAt,
  };
}

export function saveTutorSessions(sessions: TutorSession[]): void {
  writeStorage(STORAGE_KEYS.tutorSessions, sessions);
}
