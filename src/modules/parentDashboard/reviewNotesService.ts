import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from '@/src/modules/auth';
import { resolveSubjectTitle } from '@/src/modules/textbookBase';
import { getLanguageBadgeLabel } from '@/src/shared/curriculum';
import { formatGradeLabel } from '@/src/shared/i18n';
import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import { isValidFirestoreId } from '@/src/shared/validation';
import type { ParentDashboardSnapshot } from './types';

export type ReviewNoteSubject = 'general' | SubjectId;

export interface ParentReviewNote {
  id: string;
  parentUid: string;
  studentId?: string;
  subject: ReviewNoteSubject;
  text: string;
  createdAt: string;
}

export interface WeakTopicExportItem {
  subjectId: SubjectId;
  topicTitle: string;
  errorCount: number;
  sources: Array<'errors' | 'quiz' | 'checks'>;
}

export interface TutorExportCheckIssue {
  subjectId: SubjectId;
  topicTitle: string;
  question: string;
  childAnswer: string;
  verdict: 'partial' | 'incorrect';
  timestamp: string;
}

export interface TutorExportSummary {
  totalAnswers: number;
  totalErrors: number;
  quizAnswersCount: number;
  quizErrorsCount: number;
  lessonChecksCount: number;
  lessonCheckIssuesCount: number;
  unresolvedErrorRecordsCount: number;
  weakTopics: WeakTopicExportItem[];
  checkIssues: TutorExportCheckIssue[];
}

function getReviewSubjectLabel(
  subject: ReviewNoteSubject,
  lang: UiLanguage,
  parentUid: string | null,
): string {
  if (subject === 'general') return lang === 'ru' ? 'Все предметы' : 'Toate materiile';
  return resolveSubjectTitle(subject, lang, parentUid);
}

function createNoteId(): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `note_${window.crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `note_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function timestampToIso(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as Timestamp).toDate === 'function'
  ) {
    return (value as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string };
  const code = String(err.code ?? '').toLowerCase();
  const message = String(err.message ?? '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    message.includes('permission-denied') ||
    message.includes('missing or insufficient permissions')
  );
}

function normalizeTopicKey(topic: string): string {
  return topic.trim().toLowerCase().replace(/\s+/g, ' ');
}

function filterNotesForScope(
  all: ParentReviewNote[],
  owner: string,
  studentId?: string | null,
): ParentReviewNote[] {
  return all
    .filter((note) => {
      if (note.parentUid !== owner) return false;
      if (!studentId) return true;
      // Preserve legacy notes written before per-child scoping
      return !note.studentId || note.studentId === studentId;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function listParentReviewNotes(
  parentUid: string | null,
  studentId?: string | null,
): ParentReviewNote[] {
  const owner = parentUid ?? 'local';
  const stored = readStorage<ParentReviewNote[]>(STORAGE_KEYS.parentReviewNotes, []);
  if (!Array.isArray(stored)) return [];
  return filterNotesForScope(stored, owner, studentId);
}

export async function syncParentReviewNotesFromCloud(
  parentUid: string | null,
  studentId: string | null,
): Promise<{ notes: ParentReviewNote[]; cloudSynced: boolean }> {
  const localNotes = listParentReviewNotes(parentUid, studentId);
  if (
    !db ||
    !isFirebaseConfigured ||
    !parentUid ||
    !studentId ||
    !isValidFirestoreId(parentUid) ||
    !isValidFirestoreId(studentId)
  ) {
    return { notes: localNotes, cloudSynced: false };
  }

  try {
    const snap = await getDocs(
      query(
        collection(db, 'parents', parentUid, 'students', studentId, 'reviewNotes'),
        where('ownerUid', '==', parentUid),
        limit(100),
      ),
    );
    const cloudNotes: ParentReviewNote[] = snap.docs
      .map((docSnap): ParentReviewNote | null => {
        const data = docSnap.data();
        const text = typeof data.text === 'string' ? data.text.trim().slice(0, 600) : '';
        if (!text) return null;
        return {
          id: docSnap.id,
          parentUid,
          studentId: String(data.studentId ?? studentId),
          subject: (typeof data.subject === 'string' ? data.subject : 'general') as ReviewNoteSubject,
          text,
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .filter((item): item is ParentReviewNote => item !== null);

    const stored = readStorage<ParentReviewNote[]>(STORAGE_KEYS.parentReviewNotes, []);
    const existingAll = Array.isArray(stored) ? stored : [];
    const cloudIds = new Set(cloudNotes.map((n) => n.id));
    // Keep notes belonging to other parents/students plus any unsynced local notes
    const kept = existingAll.filter(
      (n) =>
        !(n.parentUid === parentUid && n.studentId === studentId) ||
        !cloudIds.has(n.id),
    );
    const mergedMap = new Map<string, ParentReviewNote>();
    for (const item of [...cloudNotes, ...kept]) {
      mergedMap.set(item.id, item);
    }
    const mergedAll = Array.from(mergedMap.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 200);
    writeStorage(STORAGE_KEYS.parentReviewNotes, mergedAll);
    return { notes: filterNotesForScope(mergedAll, parentUid, studentId), cloudSynced: true };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return { notes: localNotes, cloudSynced: false };
    }
    return { notes: localNotes, cloudSynced: false };
  }
}

export async function addParentReviewNote(
  parentUid: string | null,
  studentId: string | null,
  subject: ReviewNoteSubject,
  rawText: string,
  syncCloud = false,
): Promise<{ notes: ParentReviewNote[]; synced: boolean }> {
  const owner = parentUid ?? 'local';
  const text = rawText.trim().slice(0, 600);
  if (!text) return { notes: listParentReviewNotes(parentUid, studentId), synced: false };

  const note: ParentReviewNote = {
    id: createNoteId(),
    parentUid: owner,
    ...(studentId ? { studentId } : {}),
    subject,
    text,
    createdAt: new Date().toISOString(),
  };

  const stored = readStorage<ParentReviewNote[]>(STORAGE_KEYS.parentReviewNotes, []);
  const nextAll: ParentReviewNote[] = [
    note,
    ...(Array.isArray(stored) ? stored : []),
  ].slice(0, 200);
  writeStorage(STORAGE_KEYS.parentReviewNotes, nextAll);

  let synced = false;
  if (
    syncCloud &&
    db &&
    isFirebaseConfigured &&
    parentUid &&
    studentId &&
    isValidFirestoreId(parentUid) &&
    isValidFirestoreId(studentId)
  ) {
    try {
      await setDoc(doc(db, 'parents', parentUid, 'students', studentId, 'reviewNotes', note.id), {
        ownerUid: parentUid,
        studentId,
        subject,
        text,
        createdAt: serverTimestamp(),
      });
      synced = true;
    } catch {
      synced = false;
    }
  }

  return { notes: filterNotesForScope(nextAll, owner, studentId), synced };
}

export async function removeParentReviewNote(
  parentUid: string | null,
  studentId: string | null,
  noteId: string,
  syncCloud = false,
): Promise<ParentReviewNote[]> {
  const owner = parentUid ?? 'local';
  const stored = readStorage<ParentReviewNote[]>(STORAGE_KEYS.parentReviewNotes, []);
  const nextAll = (Array.isArray(stored) ? stored : []).filter(
    (note) => !(note.id === noteId && note.parentUid === owner),
  );
  writeStorage(STORAGE_KEYS.parentReviewNotes, nextAll);

  if (
    syncCloud &&
    db &&
    isFirebaseConfigured &&
    parentUid &&
    studentId &&
    isValidFirestoreId(parentUid) &&
    isValidFirestoreId(studentId) &&
    isValidFirestoreId(noteId)
  ) {
    try {
      await deleteDoc(doc(db, 'parents', parentUid, 'students', studentId, 'reviewNotes', noteId));
    } catch {
      // Keep local deletion intact
    }
  }

  return filterNotesForScope(nextAll, owner, studentId);
}

/**
 * Aggregates real weak topics and answer/error counts from:
 * - Firestore `errors` (unresolved error records)
 * - Firestore `quizAttempts` (`weakTopics`, `correctCount`, `totalQuestions`)
 * - Firestore `sessions[].checks` (mini-checks with verdict `partial` | `incorrect`)
 */
export function buildTutorExportSummary(snapshot: ParentDashboardSnapshot): TutorExportSummary {
  const weakMap = new Map<string, WeakTopicExportItem>();
  const addWeakTopic = (
    subjectId: SubjectId,
    topicTitle: string,
    countDelta: number,
    source: 'errors' | 'quiz' | 'checks',
  ) => {
    const clean = topicTitle.trim();
    if (!clean) return;
    const key = `${subjectId}::${normalizeTopicKey(clean)}`;
    const existing = weakMap.get(key);
    if (existing) {
      existing.errorCount += countDelta;
      if (!existing.sources.includes(source)) {
        existing.sources.push(source);
      }
    } else {
      weakMap.set(key, {
        subjectId,
        topicTitle: clean,
        errorCount: countDelta,
        sources: [source],
      });
    }
  };

  // 1) Quiz attempts (answers + mistakes + weakTopics)
  let quizAnswersCount = 0;
  let quizErrorsCount = 0;
  for (const attempt of snapshot.quizAttempts) {
    const total = Math.max(0, attempt.totalQuestions);
    const correct = Math.max(0, Math.min(attempt.correctCount, total));
    const wrong = total - correct;
    quizAnswersCount += total;
    quizErrorsCount += wrong;

    if (Array.isArray(attempt.weakTopics) && attempt.weakTopics.length > 0) {
      for (const topic of attempt.weakTopics) {
        addWeakTopic(attempt.subjectId, topic, 0, 'quiz');
      }
    } else if (wrong > 0 && (attempt.percentage ?? (total > 0 ? Math.round((correct / total) * 100) : 100)) < 75) {
      addWeakTopic(attempt.subjectId, attempt.topicTitle, 0, 'quiz');
    }
  }

  // 2) Unresolved error records (real concrete error items)
  const openErrors = snapshot.recentErrors.filter((e) => !e.resolved);
  for (const topic of snapshot.problemTopics) {
    addWeakTopic(topic.subjectId, topic.topicTitle, topic.unresolvedErrorsCount, 'errors');
  }

  // 3) Mini-checks stored in sessions[].checks (avoid double-counting kind === 'quiz')
  let lessonChecksCount = 0;
  let lessonCheckIssuesCount = 0;
  const checkIssues: TutorExportCheckIssue[] = [];

  for (const session of snapshot.sessionHistory) {
    const checks = Array.isArray(session.checks) ? session.checks : [];
    if (checks.length === 0) continue;

    if (session.kind !== 'quiz') {
      lessonChecksCount += checks.length;
    }

    for (const check of checks) {
      if ((check.verdict === 'incorrect' || check.verdict === 'partial') && session.kind !== 'quiz') {
        lessonCheckIssuesCount += 1;
        addWeakTopic(session.subjectId, session.topicTitle, 1, 'checks');
        checkIssues.push({
          subjectId: session.subjectId,
          topicTitle: session.topicTitle,
          question: check.question,
          childAnswer: check.childAnswer,
          verdict: check.verdict,
          timestamp: check.timestamp,
        });
      }
    }
  }

  const weakTopics = Array.from(weakMap.values())
    .map((item) => ({
      ...item,
      errorCount: Math.max(item.errorCount, 0),
    }))
    .sort((a, b) => b.errorCount - a.errorCount);

  const totalAnswers = quizAnswersCount + lessonChecksCount;
  const totalErrors = Math.max(
    openErrors.length,
    quizErrorsCount + lessonCheckIssuesCount,
  );

  return {
    totalAnswers,
    totalErrors,
    quizAnswersCount,
    quizErrorsCount,
    lessonChecksCount,
    lessonCheckIssuesCount,
    unresolvedErrorRecordsCount: openErrors.length,
    weakTopics,
    checkIssues: checkIssues.slice(0, 12),
  };
}

export function buildParentReviewReportText(params: {
  studentName: string;
  studentGrade?: GradeLevel | null;
  studentLanguage?: UiLanguage;
  uiLang?: UiLanguage;
  snapshot: ParentDashboardSnapshot;
  notes: ParentReviewNote[];
  parentUid?: string | null;
}): string {
  const {
    studentName,
    studentGrade = null,
    studentLanguage,
    uiLang = 'ru',
    snapshot,
    notes,
    parentUid = null,
  } = params;
  const summary = buildTutorExportSummary(snapshot);
  const lines: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  const resolvedLang = studentLanguage ?? uiLang;
  const langLabel = getLanguageBadgeLabel(resolvedLang);
  const gradeText = studentGrade ? formatGradeLabel(studentGrade, uiLang) : '—';
  const accuracyText =
    snapshot.overall.averageAccuracyPercent === null
      ? '—'
      : `${snapshot.overall.averageAccuracyPercent}%`;

  if (uiLang === 'ru') {
    lines.push(`EduMentor AI — сводка для репетитора (${today})`);
    lines.push(`Ученик: ${studentName}`);
    lines.push(`Класс: ${gradeText}`);
    lines.push(`Язык обучения: ${langLabel}`);
    lines.push(`Время в приложении: ${snapshot.overall.totalMinutes} мин`);
    lines.push(
      `Статистика: всего ответов ${summary.totalAnswers} (тестов: ${snapshot.overall.quizAttemptsCount}, мини-проверок: ${summary.lessonChecksCount}), ошибок ${summary.totalErrors}, средняя точность ${accuracyText}`,
    );
    lines.push('');

    lines.push('Слабые темы / темы с ошибками:');
    if (summary.weakTopics.length === 0) {
      lines.push('- Слабые темы пока не выявлены.');
    } else {
      for (const topic of summary.weakTopics) {
        const subj = getReviewSubjectLabel(topic.subjectId, 'ru', parentUid);
        const countSuffix = topic.errorCount > 0 ? `: ${topic.errorCount} ош.` : '';
        lines.push(`- ${subj} · ${topic.topicTitle}${countSuffix}`);
      }
    }
    lines.push('');

    const openErrors = snapshot.recentErrors.filter((e) => !e.resolved);
    if (openErrors.length > 0) {
      lines.push('Открытые ошибки из тестов:');
      for (const err of openErrors) {
        const subj = getReviewSubjectLabel(err.subjectId, 'ru', parentUid);
        lines.push(`- [${subj} · ${err.topicTitle} · ${err.category}] ${err.questionSummary}`);
        if (err.noteRu) lines.push(`  Пояснение: ${err.noteRu}`);
      }
      lines.push('');
    }

    if (summary.checkIssues.length > 0) {
      lines.push('Ошибки в мини-проверках на уроках:');
      for (const item of summary.checkIssues.slice(0, 6)) {
        const subj = getReviewSubjectLabel(item.subjectId, 'ru', parentUid);
        const verdictLabel = item.verdict === 'incorrect' ? 'неверно' : 'частично';
        lines.push(`- [${subj} · ${item.topicTitle}] ${item.question} — ответ: ${item.childAnswer} (${verdictLabel})`);
      }
      lines.push('');
    }

    lines.push('Заметки родителя:');
    if (notes.length === 0) {
      lines.push('- Заметок пока нет.');
    } else {
      for (const note of notes) {
        lines.push(
          `- [${getReviewSubjectLabel(note.subject, 'ru', parentUid)} · ${note.createdAt.slice(0, 10)}] ${note.text}`,
        );
      }
    }

    return lines.join('\n');
  }

  lines.push(`EduMentor AI — rezumat pentru meditator (${today})`);
  lines.push(`Elev: ${studentName}`);
  lines.push(`Clasa: ${gradeText}`);
  lines.push(`Limba de studiu: ${langLabel}`);
  lines.push(`Timp în aplicație: ${snapshot.overall.totalMinutes} min`);
  lines.push(
    `Statistici: total răspunsuri ${summary.totalAnswers} (teste: ${snapshot.overall.quizAttemptsCount}, mini-verificări: ${summary.lessonChecksCount}), greșeli ${summary.totalErrors}, acuratețe medie ${accuracyText}`,
  );
  lines.push('');

  lines.push('Teme dificile / cu erori:');
  if (summary.weakTopics.length === 0) {
    lines.push('- Încă nu au fost identificate teme dificile.');
  } else {
    for (const topic of summary.weakTopics) {
      const subj = getReviewSubjectLabel(topic.subjectId, 'ro', parentUid);
      const countSuffix = topic.errorCount > 0 ? `: ${topic.errorCount} erori` : '';
      lines.push(`- ${subj} · ${topic.topicTitle}${countSuffix}`);
    }
  }
  lines.push('');

  const openErrors = snapshot.recentErrors.filter((e) => !e.resolved);
  if (openErrors.length > 0) {
    lines.push('Greșeli deschise din teste:');
    for (const err of openErrors) {
      const subj = getReviewSubjectLabel(err.subjectId, 'ro', parentUid);
      lines.push(`- [${subj} · ${err.topicTitle} · ${err.category}] ${err.questionSummary}`);
      if (err.noteRo || err.noteRu) lines.push(`  Notă: ${err.noteRo || err.noteRu}`);
    }
    lines.push('');
  }

  if (summary.checkIssues.length > 0) {
    lines.push('Greșeli la mini-verificările din lecții:');
    for (const item of summary.checkIssues.slice(0, 6)) {
      const subj = getReviewSubjectLabel(item.subjectId, 'ro', parentUid);
      const verdictLabel = item.verdict === 'incorrect' ? 'incorect' : 'parțial';
      lines.push(`- [${subj} · ${item.topicTitle}] ${item.question} — răspuns: ${item.childAnswer} (${verdictLabel})`);
    }
    lines.push('');
  }

  lines.push('Notele părintelui:');
  if (notes.length === 0) {
    lines.push('- Nu există încă note.');
  } else {
    for (const note of notes) {
      lines.push(
        `- [${getReviewSubjectLabel(note.subject, 'ro', parentUid)} · ${note.createdAt.slice(0, 10)}] ${note.text}`,
      );
    }
  }

  return lines.join('\n');
}
