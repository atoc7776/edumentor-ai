import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { ParentDashboardSnapshot } from './types';

export type ReviewNoteSubject = 'general' | 'istorie' | 'limba_romana';

export interface ParentReviewNote {
  id: string;
  parentUid: string;
  subject: ReviewNoteSubject;
  text: string;
  createdAt: string;
}

const SUBJECT_LABEL_RU: Record<ReviewNoteSubject, string> = {
  general: 'Общее',
  istorie: 'История',
  limba_romana: 'Румынский язык',
};

function createNoteId(): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `note_${window.crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `note_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function listParentReviewNotes(parentUid: string | null): ParentReviewNote[] {
  const owner = parentUid ?? 'local';
  const stored = readStorage<ParentReviewNote[]>(STORAGE_KEYS.parentReviewNotes, []);
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((note) => note.parentUid === owner)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function addParentReviewNote(
  parentUid: string | null,
  subject: ReviewNoteSubject,
  rawText: string,
): ParentReviewNote[] {
  const owner = parentUid ?? 'local';
  const text = rawText.trim().slice(0, 600);
  if (!text) return listParentReviewNotes(parentUid);

  const stored = readStorage<ParentReviewNote[]>(STORAGE_KEYS.parentReviewNotes, []);
  const nextAll: ParentReviewNote[] = [
    {
      id: createNoteId(),
      parentUid: owner,
      subject,
      text,
      createdAt: new Date().toISOString(),
    },
    ...(Array.isArray(stored) ? stored : []),
  ].slice(0, 100);

  writeStorage(STORAGE_KEYS.parentReviewNotes, nextAll);
  return nextAll.filter((note) => note.parentUid === owner);
}

export function removeParentReviewNote(
  parentUid: string | null,
  noteId: string,
): ParentReviewNote[] {
  const owner = parentUid ?? 'local';
  const stored = readStorage<ParentReviewNote[]>(STORAGE_KEYS.parentReviewNotes, []);
  const nextAll = (Array.isArray(stored) ? stored : []).filter(
    (note) => !(note.id === noteId && note.parentUid === owner),
  );
  writeStorage(STORAGE_KEYS.parentReviewNotes, nextAll);
  return nextAll.filter((note) => note.parentUid === owner);
}

export function buildParentReviewReportText(params: {
  studentName: string;
  snapshot: ParentDashboardSnapshot;
  notes: ParentReviewNote[];
}): string {
  const { studentName, snapshot, notes } = params;
  const lines: string[] = [];
  const today = new Date().toISOString().slice(0, 10);

  lines.push(`EduMentor AI — отчёт проверки (${today})`);
  lines.push(`Ученик: ${studentName}`);
  lines.push(
    `Сводка: занятий ${snapshot.overall.sessionsCount}, время ${snapshot.overall.totalMinutes} мин, тестов ${snapshot.overall.quizAttemptsCount}, средняя точность ${
      snapshot.overall.averageAccuracyPercent === null
        ? '—'
        : `${snapshot.overall.averageAccuracyPercent}%`
    }`,
  );
  lines.push('');

  lines.push('Проблемные темы:');
  if (snapshot.problemTopics.length === 0) {
    lines.push('- Пока нет неразобранных тем.');
  } else {
    for (const topic of snapshot.problemTopics) {
      const subj = topic.subjectId === 'limba_romana' ? 'Румынский язык' : 'История';
      lines.push(`- ${subj} · ${topic.topicTitle}: ${topic.unresolvedErrorsCount} ош.`);
    }
  }
  lines.push('');

  lines.push('Открытые вопросы с ошибками:');
  const openErrors = snapshot.recentErrors.filter((e) => !e.resolved);
  if (openErrors.length === 0) {
    lines.push('- Нет открытых ошибок.');
  } else {
    for (const err of openErrors) {
      const subj = err.subjectId === 'limba_romana' ? 'Румынский язык' : 'История';
      lines.push(`- [${subj} · ${err.topicTitle} · ${err.category}] ${err.questionSummary}`);
      if (err.noteRu) {
        lines.push(`  Пояснение: ${err.noteRu}`);
      }
    }
  }
  lines.push('');

  lines.push('Заметки родителя:');
  if (notes.length === 0) {
    lines.push('- Заметок пока нет.');
  } else {
    for (const note of notes) {
      lines.push(`- [${SUBJECT_LABEL_RU[note.subject]} · ${note.createdAt.slice(0, 10)}] ${note.text}`);
    }
  }

  return lines.join('\n');
}
