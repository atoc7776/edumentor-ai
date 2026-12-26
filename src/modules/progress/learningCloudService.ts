import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '@/src/modules/auth';
import {
  listErrorRecords,
  saveErrorRecords,
  type ErrorCategory,
  type ErrorRecord,
} from '@/src/modules/errorAnalysis';
import {
  listQuizAttempts,
  saveQuizAttempts,
  type QuizAttempt,
} from '@/src/modules/quizzes';
import { sanitizeAcademicYear } from '@/src/shared/academicYear';
import { clampGradeLevel, type SubjectId } from '@/src/shared/types';
import { BLUEPRINT_LIMITS, isValidFirestoreId, isValidSubjectId } from '@/src/shared/validation';
import { listStudySessions, saveStudySessions } from './service';
import type { StudySessionRecord } from './types';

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

function asSubjectId(value: unknown): SubjectId {
  return isValidSubjectId(value) ? value : 'istorie';
}

function asErrorCategory(value: unknown): ErrorCategory {
  if (
    value === 'chronology' ||
    value === 'terminology' ||
    value === 'comprehension' ||
    value === 'carelessness' ||
    value === 'other'
  ) {
    return value;
  }
  return 'comprehension';
}

function asSessionKind(value: unknown): StudySessionRecord['kind'] {
  if (value === 'lesson' || value === 'task' || value === 'quiz' || value === 'review') {
    return value;
  }
  return 'lesson';
}

function clampText(value: string, maxLen: number, fallback = '—'): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback.slice(0, maxLen);
  return trimmed.slice(0, maxLen);
}


/**
 * Пересчитывает и обновляет агрегат progress/{subjectId} в Firestore (Spark-safe rollup).
 */
export async function syncSubjectProgressRollupToCloud(
  parentUid: string,
  studentId: string,
  subjectId: SubjectId,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;
  const sessions = listStudySessions(studentId).filter((s) => s.subjectId === subjectId);
  const attempts = listQuizAttempts(studentId).filter((a) => a.subjectId === subjectId);
  const errors = listErrorRecords(studentId).filter((e) => e.subjectId === subjectId && !e.resolved);

  const totalQuestions = attempts.reduce((sum, a) => sum + Math.max(0, a.totalQuestions), 0);
  const totalCorrect = Math.min(
    totalQuestions,
    attempts.reduce((sum, a) => sum + Math.max(0, Math.min(a.correctCount, a.totalQuestions)), 0),
  );
  const totalMinutes = sessions.reduce((sum, s) => sum + Math.max(0, Math.round(s.durationMinutes)), 0);

  const path = `parents/${parentUid}/students/${studentId}/progress/${subjectId}`;
  try {
    await setDoc(doc(db, 'parents', parentUid, 'students', studentId, 'progress', subjectId), {
      ownerUid: parentUid,
      studentId,
      subjectId,
      sessionsCount: sessions.length,
      totalMinutes,
      quizAttemptsCount: attempts.length,
      totalCorrect,
      totalQuestions,
      unresolvedErrorsCount: errors.length,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordStudySession(
  session: StudySessionRecord,
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ synced: boolean }> {
  const safeGrade = session.grade !== undefined ? clampGradeLevel(session.grade, 6) : undefined;
  const safeAcademicYear = sanitizeAcademicYear(session.academicYear, session.completedAt);
  const safeLanguage = session.language === 'ru' ? 'ru' : session.language === 'ro' ? 'ro' : undefined;
  const safeSession: StudySessionRecord = {
    ...session,
    ...(safeGrade !== undefined ? { grade: safeGrade } : {}),
    academicYear: safeAcademicYear,
    ...(safeLanguage ? { language: safeLanguage } : {}),
    topicTitle: clampText(session.topicTitle, BLUEPRINT_LIMITS.topicTitleMax, 'Lecție'),
    durationMinutes: Math.max(0, Math.min(600, Math.round(session.durationMinutes))),
  };
  saveStudySessions([safeSession, ...listStudySessions().filter((s) => s.id !== safeSession.id)]);

  if (
    options.syncCloud &&
    db &&
    options.parentUid &&
    isValidFirestoreId(options.parentUid) &&
    isValidFirestoreId(safeSession.profileId) &&
    isValidFirestoreId(safeSession.id)
  ) {
    const path = `parents/${options.parentUid}/students/${safeSession.profileId}/sessions/${safeSession.id}`;
    try {
      await setDoc(
        doc(db, 'parents', options.parentUid, 'students', safeSession.profileId, 'sessions', safeSession.id),
        {
          ownerUid: options.parentUid,
          studentId: safeSession.profileId,
          subjectId: safeSession.subjectId,
          ...(safeGrade !== undefined ? { grade: safeGrade } : {}),
          academicYear: safeAcademicYear,
          ...(safeLanguage ? { language: safeLanguage } : {}),
          topicTitle: safeSession.topicTitle,
          durationMinutes: safeSession.durationMinutes,
          kind: safeSession.kind,
          completedAt: serverTimestamp(),
        },
      );
      await syncSubjectProgressRollupToCloud(
        options.parentUid,
        safeSession.profileId,
        safeSession.subjectId,
      );
      return { synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  return { synced: false };
}

export async function recordQuizCompletion(
  payload: {
    attempt: QuizAttempt;
    session: StudySessionRecord;
    errorRecords: ErrorRecord[];
  },
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ synced: boolean }> {
  const safeTotalQuestions = Math.max(1, Math.min(200, Math.round(payload.attempt.totalQuestions)));
  const safeCorrectCount = Math.max(
    0,
    Math.min(safeTotalQuestions, Math.round(payload.attempt.correctCount)),
  );
  const safePercentage =
    typeof payload.attempt.percentage === 'number' && Number.isFinite(payload.attempt.percentage)
      ? Math.max(0, Math.min(100, Math.round(payload.attempt.percentage)))
      : Math.round((safeCorrectCount / safeTotalQuestions) * 100);
  const safeAcademicYear = sanitizeAcademicYear(
    payload.attempt.academicYear,
    payload.attempt.completedAt,
  );
  const safeAttemptGrade =
    payload.attempt.grade !== undefined ? clampGradeLevel(payload.attempt.grade, 6) : undefined;
  const derivedWeakTopics = Array.from(
    new Set(
      [
        ...(Array.isArray(payload.attempt.weakTopics) ? payload.attempt.weakTopics : []),
        ...payload.errorRecords.map((err) => err.topicTitle),
      ]
        .map((t) => clampText(t, BLUEPRINT_LIMITS.topicTitleMax, '').trim())
        .filter((t) => t.length > 0),
    ),
  ).slice(0, BLUEPRINT_LIMITS.weakTopicsMax);

  const safeAttempt: QuizAttempt = {
    ...payload.attempt,
    ...(safeAttemptGrade !== undefined ? { grade: safeAttemptGrade } : {}),
    academicYear: safeAcademicYear,
    percentage: safePercentage,
    weakTopics: derivedWeakTopics,
    topicTitle: clampText(payload.attempt.topicTitle, BLUEPRINT_LIMITS.topicTitleMax, 'Mini-test'),
    totalQuestions: safeTotalQuestions,
    correctCount: safeCorrectCount,
  };

  const safeSessionGrade =
    payload.session.grade !== undefined ? clampGradeLevel(payload.session.grade, 6) : safeAttemptGrade;
  const safeSessionLang =
    payload.session.language === 'ru'
      ? 'ru'
      : payload.session.language === 'ro'
        ? 'ro'
        : undefined;
  const safeSession: StudySessionRecord = {
    ...payload.session,
    ...(safeSessionGrade !== undefined ? { grade: safeSessionGrade } : {}),
    academicYear: sanitizeAcademicYear(payload.session.academicYear, payload.session.completedAt),
    ...(safeSessionLang ? { language: safeSessionLang } : {}),
    topicTitle: clampText(payload.session.topicTitle, BLUEPRINT_LIMITS.topicTitleMax, 'Mini-test'),
    durationMinutes: Math.max(0, Math.min(600, Math.round(payload.session.durationMinutes))),
  };

  const safeErrors: ErrorRecord[] = payload.errorRecords.map((err) => ({
    ...err,
    ...(err.grade !== undefined || safeAttemptGrade !== undefined
      ? { grade: clampGradeLevel(err.grade ?? safeAttemptGrade, 6) }
      : {}),
    academicYear: sanitizeAcademicYear(err.academicYear ?? safeAcademicYear, err.createdAt),
    topicTitle: clampText(err.topicTitle, BLUEPRINT_LIMITS.topicTitleMax, 'Temă'),
    questionSummary: clampText(err.questionSummary, BLUEPRINT_LIMITS.questionSummaryMax, 'Întrebare'),
    noteRo: err.noteRo.trim().slice(0, BLUEPRINT_LIMITS.errorNoteMax),
    noteRu: err.noteRu.trim().slice(0, BLUEPRINT_LIMITS.errorNoteMax),
  }));

  saveQuizAttempts([safeAttempt, ...listQuizAttempts().filter((a) => a.id !== safeAttempt.id)]);
  saveStudySessions([safeSession, ...listStudySessions().filter((s) => s.id !== safeSession.id)]);
  if (safeErrors.length > 0) {
    saveErrorRecords([...safeErrors, ...listErrorRecords()]);
  }

  if (
    options.syncCloud &&
    db &&
    options.parentUid &&
    isValidFirestoreId(options.parentUid) &&
    isValidFirestoreId(safeAttempt.profileId) &&
    isValidFirestoreId(safeAttempt.id) &&
    isValidFirestoreId(safeAttempt.quizId)
  ) {
    try {
      await setDoc(
        doc(
          db,
          'parents',
          options.parentUid,
          'students',
          safeAttempt.profileId,
          'quizAttempts',
          safeAttempt.id,
        ),
        {
          ownerUid: options.parentUid,
          studentId: safeAttempt.profileId,
          quizId: safeAttempt.quizId,
          subjectId: safeAttempt.subjectId,
          ...(safeAttemptGrade !== undefined ? { grade: safeAttemptGrade } : {}),
          academicYear: safeAcademicYear,
          percentage: safePercentage,
          weakTopics: derivedWeakTopics,
          topicTitle: safeAttempt.topicTitle,
          correctCount: safeAttempt.correctCount,
          totalQuestions: safeAttempt.totalQuestions,
          completedAt: serverTimestamp(),
        },
      );

      if (isValidFirestoreId(safeSession.id)) {
        await setDoc(
          doc(
            db,
            'parents',
            options.parentUid,
            'students',
            safeSession.profileId,
            'sessions',
            safeSession.id,
          ),
          {
            ownerUid: options.parentUid,
            studentId: safeSession.profileId,
            subjectId: safeSession.subjectId,
            ...(safeSessionGrade !== undefined ? { grade: safeSessionGrade } : {}),
            academicYear: safeSession.academicYear ?? safeAcademicYear,
            ...(safeSessionLang ? { language: safeSessionLang } : {}),
            topicTitle: safeSession.topicTitle,
            durationMinutes: safeSession.durationMinutes,
            kind: safeSession.kind,
            completedAt: serverTimestamp(),
          },
        );
      }

      for (const err of safeErrors) {
        if (!isValidFirestoreId(err.id)) continue;
        await setDoc(
          doc(db, 'parents', options.parentUid, 'students', err.profileId, 'errors', err.id),
          {
            ownerUid: options.parentUid,
            studentId: err.profileId,
            subjectId: err.subjectId,
            ...(err.grade !== undefined ? { grade: err.grade } : {}),
            academicYear: err.academicYear ?? safeAcademicYear,
            topicTitle: err.topicTitle,
            questionSummary: err.questionSummary,
            category: err.category,
            noteRo: err.noteRo,
            noteRu: err.noteRu,
            resolved: Boolean(err.resolved),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        );
      }

      await syncSubjectProgressRollupToCloud(
        options.parentUid,
        safeAttempt.profileId,
        safeAttempt.subjectId,
      );
      return { synced: true };
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `parents/${options.parentUid}/students/${safeAttempt.profileId}/quizAttempts`,
      );
    }
  }

  return { synced: false };
}

export async function markErrorResolved(
  errorRecord: ErrorRecord,
  resolved: boolean,
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ synced: boolean }> {
  const next = listErrorRecords().map((item) =>
    item.id === errorRecord.id ? { ...item, resolved } : item,
  );
  saveErrorRecords(next);

  if (
    options.syncCloud &&
    db &&
    options.parentUid &&
    isValidFirestoreId(options.parentUid) &&
    isValidFirestoreId(errorRecord.profileId) &&
    isValidFirestoreId(errorRecord.id)
  ) {
    const path = `parents/${options.parentUid}/students/${errorRecord.profileId}/errors/${errorRecord.id}`;
    try {
      await updateDoc(
        doc(db, 'parents', options.parentUid, 'students', errorRecord.profileId, 'errors', errorRecord.id),
        {
          resolved,
          updatedAt: serverTimestamp(),
        },
      );
      await syncSubjectProgressRollupToCloud(
        options.parentUid,
        errorRecord.profileId,
        errorRecord.subjectId,
      );
      return { synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return { synced: false };
}

export async function syncStudentLearningFromCloud(
  parentUid: string,
  studentId: string,
): Promise<void> {
  if (!db || !isValidFirestoreId(parentUid) || !isValidFirestoreId(studentId)) return;

  try {
    const [sessionsSnap, attemptsSnap, errorsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'parents', parentUid, 'students', studentId, 'sessions'),
          where('ownerUid', '==', parentUid),
          limit(100),
        ),
      ),
      getDocs(
        query(
          collection(db, 'parents', parentUid, 'students', studentId, 'quizAttempts'),
          where('ownerUid', '==', parentUid),
          limit(100),
        ),
      ),
      getDocs(
        query(
          collection(db, 'parents', parentUid, 'students', studentId, 'errors'),
          where('ownerUid', '==', parentUid),
          limit(150),
        ),
      ),
    ]);

    const cloudSessions: StudySessionRecord[] = sessionsSnap.docs.map((docSnap) => {
      const data = docSnap.data();
      const completedAt = timestampToIso(data.completedAt);
      const rawLang = data.language === 'ru' ? 'ru' : data.language === 'ro' ? 'ro' : undefined;
      return {
        id: docSnap.id,
        profileId: String(data.studentId ?? studentId),
        subjectId: asSubjectId(data.subjectId),
        ...(data.grade !== undefined ? { grade: clampGradeLevel(data.grade, 6) } : {}),
        academicYear: sanitizeAcademicYear(data.academicYear, completedAt),
        ...(rawLang ? { language: rawLang } : {}),
        topicTitle: String(data.topicTitle ?? ''),
        durationMinutes: Number(data.durationMinutes ?? 0),
        kind: asSessionKind(data.kind),
        completedAt,
      };
    });

    const cloudAttempts: QuizAttempt[] = attemptsSnap.docs.map((docSnap) => {
      const data = docSnap.data();
      const completedAt = timestampToIso(data.completedAt);
      const correctCount = Number(data.correctCount ?? 0);
      const totalQuestions = Math.max(1, Number(data.totalQuestions ?? 1));
      const percentage =
        typeof data.percentage === 'number' && Number.isFinite(data.percentage)
          ? Math.max(0, Math.min(100, Math.round(data.percentage)))
          : Math.round((correctCount / totalQuestions) * 100);
      const weakTopics = Array.isArray(data.weakTopics)
        ? data.weakTopics.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 20)
        : [];
      return {
        id: docSnap.id,
        profileId: String(data.studentId ?? studentId),
        quizId: String(data.quizId ?? ''),
        subjectId: asSubjectId(data.subjectId),
        ...(data.grade !== undefined ? { grade: clampGradeLevel(data.grade, 6) } : {}),
        academicYear: sanitizeAcademicYear(data.academicYear, completedAt),
        percentage,
        weakTopics,
        topicTitle: String(data.topicTitle ?? ''),
        correctCount,
        totalQuestions,
        completedAt,
      };
    });

    const cloudErrors: ErrorRecord[] = errorsSnap.docs.map((docSnap) => {
      const data = docSnap.data();
      const createdAt = timestampToIso(data.createdAt);
      return {
        id: docSnap.id,
        profileId: String(data.studentId ?? studentId),
        subjectId: asSubjectId(data.subjectId),
        ...(data.grade !== undefined ? { grade: clampGradeLevel(data.grade, 6) } : {}),
        academicYear: sanitizeAcademicYear(data.academicYear, createdAt),
        topicTitle: String(data.topicTitle ?? ''),
        questionSummary: String(data.questionSummary ?? ''),
        category: asErrorCategory(data.category),
        noteRo: String(data.noteRo ?? ''),
        noteRu: String(data.noteRu ?? ''),
        resolved: Boolean(data.resolved),
        createdAt,
      };
    });

    const otherSessions = listStudySessions().filter((item) => item.profileId !== studentId);
    const mergedSessions = [...otherSessions, ...cloudSessions].sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
    );
    saveStudySessions(mergedSessions);

    const otherAttempts = listQuizAttempts().filter((item) => item.profileId !== studentId);
    const mergedAttempts = [...otherAttempts, ...cloudAttempts].sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
    );
    saveQuizAttempts(mergedAttempts);

    const otherErrors = listErrorRecords().filter((item) => item.profileId !== studentId);
    const mergedErrors = [...otherErrors, ...cloudErrors].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    saveErrorRecords(mergedErrors);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.LIST,
      `parents/${parentUid}/students/${studentId}`,
    );
  }
}
