import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '@/src/modules/auth';
import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import { clampGradeLevel, type GradeLevel, type SubjectId } from '@/src/shared/types';
import { BLUEPRINT_LIMITS, isValidFirestoreId, isValidSubjectId } from '@/src/shared/validation';
import { countWords } from './chunker';
import { normalizeChapterTextForSave } from './ocrCleanup';
import type {
  ChunkDraft,
  TextbookChunkRecord,
  TextbookMetadataInput,
  TextbookRecord,
} from './types';

function createDocId(prefix: string): string {
  if (typeof window !== 'undefined' && window.crypto?.randomUUID) {
    return `${prefix}_${window.crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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

function clampYear(year: number): number {
  if (!Number.isFinite(year)) return new Date().getFullYear();
  return Math.max(
    BLUEPRINT_LIMITS.textbookYearMin,
    Math.min(Math.round(year), BLUEPRINT_LIMITS.textbookYearMax),
  );
}

function clampPage(page: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.max(1, Math.min(Math.round(page), BLUEPRINT_LIMITS.chunkPageMax));
}

// -----------------------------------------------------------------------------
// LocalStorage cache & offline fallback
// -----------------------------------------------------------------------------
export function listLocalTextbooks(): TextbookRecord[] {
  const stored = readStorage<TextbookRecord[]>(STORAGE_KEYS.textbooks, []);
  return Array.isArray(stored) ? stored : [];
}

export function saveLocalTextbooks(items: TextbookRecord[]): TextbookRecord[] {
  writeStorage(STORAGE_KEYS.textbooks, items);
  return items;
}

export function listLocalTextbookChunks(textbookId?: string): TextbookChunkRecord[] {
  const stored = readStorage<TextbookChunkRecord[]>(STORAGE_KEYS.textbookChunks, []);
  const list = Array.isArray(stored) ? stored : [];
  if (!textbookId) return list;
  return list
    .filter((chunk) => chunk.textbookId === textbookId)
    .sort((a, b) => (a.page !== b.page ? a.page - b.page : a.chunkIndex - b.chunkIndex));
}

export function saveLocalTextbookChunks(items: TextbookChunkRecord[]): TextbookChunkRecord[] {
  writeStorage(STORAGE_KEYS.textbookChunks, items);
  return items;
}

// -----------------------------------------------------------------------------
// Firestore CRUD (owner-scoped, Spark free-tier safe)
// -----------------------------------------------------------------------------
export async function fetchCloudTextbooks(parentUid: string): Promise<TextbookRecord[]> {
  if (!db || !isValidFirestoreId(parentUid)) return [];
  const path = 'textbooks';
  try {
    const q = query(
      collection(db, 'textbooks'),
      where('parentUid', '==', parentUid),
      limit(20),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const data = docSnap.data();
      const rawStudentId = typeof data.studentId === 'string' && data.studentId.trim()
        ? data.studentId.trim()
        : undefined;
      return {
        id: docSnap.id,
        parentUid: String(data.parentUid ?? parentUid),
        ...(rawStudentId ? { studentId: rawStudentId } : {}),
        archived: Boolean(data.archived),
        subjectId: isValidSubjectId(data.subjectId) ? data.subjectId : 'istorie',
        title: String(data.title ?? ''),
        authors: String(data.authors ?? ''),
        publisher: String(data.publisher ?? ''),
        year: Number(data.year ?? new Date().getFullYear()),
        grade: clampGradeLevel(data.grade, 6),
        language: data.language === 'ru' ? 'ru' : 'ro',
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCloudTextbookChunks(
  parentUid: string,
  textbookId?: string,
): Promise<TextbookChunkRecord[]> {
  if (!db || !isValidFirestoreId(parentUid)) return [];
  const path = 'textbookChunks';
  try {
    const constraints = textbookId && isValidFirestoreId(textbookId)
      ? [where('parentUid', '==', parentUid), where('textbookId', '==', textbookId), limit(500)]
      : [where('parentUid', '==', parentUid), limit(500)];
    const q = query(collection(db, 'textbookChunks'), ...constraints);
    const snapshot = await getDocs(q);
    return snapshot.docs
      .map((docSnap) => {
        const data = docSnap.data();
        const text = String(data.text ?? '');
        return {
          id: docSnap.id,
          parentUid: String(data.parentUid ?? parentUid),
          textbookId: String(data.textbookId ?? ''),
          chapter: String(data.chapter ?? ''),
          topic: String(data.topic ?? ''),
          page: Number(data.page ?? 1),
          text,
          wordCount: Number(data.wordCount ?? countWords(text)),
          chunkIndex: Number(data.chunkIndex ?? 0),
          needsReview: Boolean(data.needsReview),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      })
      .sort((a, b) => (a.page !== b.page ? a.page - b.page : a.chunkIndex - b.chunkIndex));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function buildLocalTextbookRecord(
  parentUid: string,
  input: TextbookMetadataInput,
  existingId?: string,
): TextbookRecord {
  const now = new Date().toISOString();
  const safeStudentId =
    typeof input.studentId === 'string' && input.studentId.trim()
      ? input.studentId.trim()
      : undefined;
  return {
    id: existingId ?? createDocId('tb'),
    parentUid,
    ...(safeStudentId ? { studentId: safeStudentId } : {}),
    archived: Boolean(input.archived),
    subjectId: input.subjectId,
    title: input.title.trim().slice(0, BLUEPRINT_LIMITS.textbookTitleMax),
    authors: input.authors.trim().slice(0, BLUEPRINT_LIMITS.textbookAuthorsMax),
    publisher: input.publisher.trim().slice(0, BLUEPRINT_LIMITS.textbookPublisherMax),
    year: clampYear(input.year),
    grade: clampGradeLevel(input.grade, 6),
    language: input.language === 'ru' ? 'ru' : 'ro',
    createdAt: now,
    updatedAt: now,
  };
}

export async function saveTextbookMetadata(
  input: TextbookMetadataInput,
  options: {
    existing?: TextbookRecord | null;
    parentUid: string | null;
    syncCloud: boolean;
  },
): Promise<{ record: TextbookRecord; synced: boolean }> {
  const ownerId = options.parentUid ?? 'local';
  const existing = options.existing ?? null;
  const now = new Date().toISOString();
  const safeGrade = clampGradeLevel(input.grade, existing?.grade ?? 6);
  const safeLanguage = input.language === 'ru' ? 'ru' : input.language === 'ro' ? 'ro' : (existing?.language ?? 'ro');
  const safeStudentId =
    typeof input.studentId === 'string' && input.studentId.trim()
      ? input.studentId.trim()
      : existing?.studentId;
  const safeArchived = typeof input.archived === 'boolean' ? input.archived : Boolean(existing?.archived);

  const record: TextbookRecord = existing
    ? {
        ...existing,
        ...(safeStudentId ? { studentId: safeStudentId } : {}),
        archived: safeArchived,
        title: input.title.trim().slice(0, BLUEPRINT_LIMITS.textbookTitleMax),
        authors: input.authors.trim().slice(0, BLUEPRINT_LIMITS.textbookAuthorsMax),
        publisher: input.publisher.trim().slice(0, BLUEPRINT_LIMITS.textbookPublisherMax),
        year: clampYear(input.year),
        grade: safeGrade,
        language: safeLanguage,
        updatedAt: now,
      }
    : buildLocalTextbookRecord(ownerId, {
        ...input,
        studentId: safeStudentId,
        archived: safeArchived,
        grade: safeGrade,
        language: safeLanguage,
      });

  // Каждая книга хранится как отдельная папка со своим ID — никогда не перезаписываем другие книги по предмету/классу
  const currentList = listLocalTextbooks();
  const nextList = existing
    ? currentList.map((item) => (item.id === record.id ? record : item))
    : [...currentList.filter((item) => item.id !== record.id), record];
  saveLocalTextbooks(nextList);

  if (options.syncCloud && db && options.parentUid && isValidFirestoreId(options.parentUid)) {
    const path = `textbooks/${record.id}`;
    const ref = doc(db, 'textbooks', record.id);
    try {
      if (existing) {
        const updatePayload: Record<string, unknown> = {
          title: record.title,
          authors: record.authors,
          publisher: record.publisher,
          year: record.year,
          grade: record.grade,
          language: record.language,
          archived: Boolean(record.archived),
          updatedAt: serverTimestamp(),
        };
        if (record.studentId && isValidFirestoreId(record.studentId) && record.studentId !== existing.studentId) {
          updatePayload.studentId = record.studentId;
        }
        await updateDoc(ref, updatePayload);
      } else {
        await setDoc(ref, {
          parentUid: options.parentUid,
          ...(record.studentId && isValidFirestoreId(record.studentId)
            ? { studentId: record.studentId }
            : {}),
          archived: Boolean(record.archived),
          subjectId: record.subjectId,
          title: record.title,
          authors: record.authors,
          publisher: record.publisher,
          year: record.year,
          grade: record.grade,
          language: record.language,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return { record, synced: true };
    } catch (error) {
      handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  }

  return { record, synced: false };
}

export interface PendingImportDraft {
  textbookId: string;
  parentUid: string;
  pendingChunkIds: string[];
  savedAt: string;
}

export function getPendingImportDraft(parentUid: string | null): PendingImportDraft | null {
  if (!parentUid) return null;
  const draft = readStorage<PendingImportDraft | null>(STORAGE_KEYS.pendingImportDraft, null);
  if (!draft || draft.parentUid !== parentUid || !Array.isArray(draft.pendingChunkIds) || draft.pendingChunkIds.length === 0) {
    return null;
  }
  return draft;
}

export function savePendingImportDraft(draft: PendingImportDraft | null): void {
  if (!draft || draft.pendingChunkIds.length === 0) {
    writeStorage(STORAGE_KEYS.pendingImportDraft, null);
    return;
  }
  writeStorage(STORAGE_KEYS.pendingImportDraft, draft);
}

export interface AddBatchResult {
  saved: TextbookChunkRecord[];
  synced: boolean;
  cloudCommittedCount: number;
  unsyncedIds: string[];
  partialError?: boolean;
  removedDuplicateParagraphsCount?: number;
  skippedDuplicateChunksCount?: number;
}

function buildChunkDuplicateKey(chapter: string, topic: string, page: number, text: string): string {
  const compactText = text.replace(/\s+/g, ' ').trim();
  return `${chapter}\u0000${topic}\u0000${page}\u0000${compactText}`;
}

export async function addTextbookChunksBatch(
  textbookId: string,
  drafts: ChunkDraft[],
  options: {
    parentUid: string | null;
    syncCloud: boolean;
    startingChunkIndex?: number;
    onProgress?: (savedCount: number, totalCount: number) => void;
    onBatchCommitted?: (batchRecords: TextbookChunkRecord[], committedTotal: number, totalCount: number) => void;
  },
): Promise<AddBatchResult> {
  const ownerId = options.parentUid ?? 'local';
  const existingChunks = listLocalTextbookChunks();
  const bookExistingChunks = existingChunks.filter((c) => c.textbookId === textbookId);
  const baseIndex =
    typeof options.startingChunkIndex === 'number'
      ? options.startingChunkIndex
      : bookExistingChunks.length;
  const now = new Date().toISOString();

  // Жёсткая защита от точных дублей при записи (не изменяя названия глав, заданные пользователем/JSON)
  const seenKeys = new Set<string>(
    bookExistingChunks.map((item) =>
      buildChunkDuplicateKey(
        item.chapter.trim(),
        item.topic.trim(),
        clampPage(item.page),
        normalizeChapterTextForSave(item.text).text,
      ),
    ),
  );

  let removedDuplicateParagraphsCount = 0;
  let skippedDuplicateChunksCount = 0;
  const records: TextbookChunkRecord[] = [];

  for (const draft of drafts) {
    const normalized = normalizeChapterTextForSave(draft.text);
    removedDuplicateParagraphsCount += normalized.removedDuplicateParagraphs;
    const safeText = normalized.text.slice(0, BLUEPRINT_LIMITS.chunkTextMax);
    if (safeText.length === 0) continue;

    const exactChapter = draft.chapter.trim().slice(0, BLUEPRINT_LIMITS.chunkChapterMax);
    const exactTopic = draft.topic.trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax);
    const safePage = clampPage(draft.page);
    const dedupKey = buildChunkDuplicateKey(exactChapter, exactTopic, safePage, safeText);

    if (seenKeys.has(dedupKey)) {
      skippedDuplicateChunksCount += 1;
      continue;
    }
    seenKeys.add(dedupKey);

    const wordCount = Math.max(1, Math.min(countWords(safeText), 2500));
    records.push({
      id: createDocId('ch'),
      parentUid: ownerId,
      textbookId,
      chapter: exactChapter,
      topic: exactTopic,
      page: safePage,
      text: safeText,
      wordCount,
      chunkIndex: baseIndex + records.length,
      needsReview: Boolean(draft.needsReview),
      createdAt: now,
      updatedAt: now,
    });
  }

  if (records.length === 0) {
    return {
      saved: [],
      synced: false,
      cloudCommittedCount: 0,
      unsyncedIds: [],
      removedDuplicateParagraphsCount,
      skippedDuplicateChunksCount,
    };
  }

  // Сначала всегда сохраняем черновик локально — ничего не потеряется при обрыве связи или закрытии вкладки
  saveLocalTextbookChunks([...existingChunks, ...records]);

  if (options.syncCloud && db && options.parentUid && isValidFirestoreId(options.parentUid)) {
    const batchSize = 30;
    let committedCount = 0;
    for (let offset = 0; offset < records.length; offset += batchSize) {
      const slice = records.slice(offset, offset + batchSize);
      try {
        const batch = writeBatch(db);
        for (const item of slice) {
          const ref = doc(db, 'textbookChunks', item.id);
          batch.set(ref, {
            parentUid: options.parentUid,
            textbookId: item.textbookId,
            chapter: item.chapter,
            topic: item.topic,
            page: item.page,
            text: item.text,
            wordCount: item.wordCount,
            chunkIndex: item.chunkIndex,
            needsReview: Boolean(item.needsReview),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        committedCount += slice.length;
        options.onBatchCommitted?.(slice, committedCount, records.length);
        options.onProgress?.(committedCount, records.length);
      } catch {
        // Не теряем уже записанные и оставшиеся части: сохраняем список несинхронизированных ID в черновик
        const unsyncedIds = records.slice(committedCount).map((item) => item.id);
        const existingDraft = getPendingImportDraft(options.parentUid);
        const mergedIds = Array.from(
          new Set([
            ...(existingDraft && existingDraft.textbookId === textbookId
              ? existingDraft.pendingChunkIds
              : []),
            ...unsyncedIds,
          ]),
        );
        savePendingImportDraft({
          textbookId,
          parentUid: options.parentUid,
          pendingChunkIds: mergedIds,
          savedAt: new Date().toISOString(),
        });
        return {
          saved: records,
          synced: false,
          cloudCommittedCount: committedCount,
          unsyncedIds,
          partialError: true,
          removedDuplicateParagraphsCount,
          skippedDuplicateChunksCount,
        };
      }
    }
    return {
      saved: records,
      synced: true,
      cloudCommittedCount: committedCount,
      unsyncedIds: [],
      removedDuplicateParagraphsCount,
      skippedDuplicateChunksCount,
    };
  }

  options.onProgress?.(records.length, records.length);
  return {
    saved: records,
    synced: false,
    cloudCommittedCount: 0,
    unsyncedIds: records.map((item) => item.id),
    removedDuplicateParagraphsCount,
    skippedDuplicateChunksCount,
  };
}

export async function syncPendingDraftChunksToCloud(
  parentUid: string,
  options?: {
    onProgress?: (syncedCount: number, totalCount: number) => void;
  },
): Promise<{ syncedCount: number; remainingCount: number }> {
  const draft = getPendingImportDraft(parentUid);
  if (!draft || !db || !isValidFirestoreId(parentUid)) {
    return { syncedCount: 0, remainingCount: draft?.pendingChunkIds.length ?? 0 };
  }

  const pendingSet = new Set(draft.pendingChunkIds);
  const localRecords = listLocalTextbookChunks(draft.textbookId).filter(
    (item) => item.parentUid === parentUid && pendingSet.has(item.id),
  );

  if (localRecords.length === 0) {
    savePendingImportDraft(null);
    return { syncedCount: 0, remainingCount: 0 };
  }

  const batchSize = 30;
  let syncedCount = 0;
  for (let offset = 0; offset < localRecords.length; offset += batchSize) {
    const slice = localRecords.slice(offset, offset + batchSize);
    try {
      const batch = writeBatch(db);
      for (const item of slice) {
        const ref = doc(db, 'textbookChunks', item.id);
        batch.set(ref, {
          parentUid,
          textbookId: item.textbookId,
          chapter: item.chapter,
          topic: item.topic,
          page: item.page,
          text: item.text,
          wordCount: item.wordCount,
          chunkIndex: item.chunkIndex,
          needsReview: Boolean(item.needsReview),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      syncedCount += slice.length;
      options?.onProgress?.(syncedCount, localRecords.length);
    } catch {
      const remainingIds = localRecords.slice(syncedCount).map((item) => item.id);
      savePendingImportDraft({
        textbookId: draft.textbookId,
        parentUid,
        pendingChunkIds: remainingIds,
        savedAt: new Date().toISOString(),
      });
      return { syncedCount, remainingCount: remainingIds.length };
    }
  }

  savePendingImportDraft(null);
  return { syncedCount, remainingCount: 0 };
}

export async function updateTextbookChunk(
  chunk: TextbookChunkRecord,
  patch: { chapter: string; topic: string; page: number; text: string; needsReview?: boolean },
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ updated: TextbookChunkRecord; synced: boolean }> {
  const safeText = patch.text.trim().slice(0, BLUEPRINT_LIMITS.chunkTextMax);
  const wordCount = Math.max(1, Math.min(countWords(safeText), 2500));
  const needsReview =
    typeof patch.needsReview === 'boolean' ? patch.needsReview : Boolean(chunk.needsReview);
  const updated: TextbookChunkRecord = {
    ...chunk,
    chapter: patch.chapter.trim().slice(0, BLUEPRINT_LIMITS.chunkChapterMax),
    topic: patch.topic.trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax),
    page: clampPage(patch.page),
    text: safeText,
    wordCount,
    needsReview,
    updatedAt: new Date().toISOString(),
  };

  const next = listLocalTextbookChunks().map((item) => (item.id === updated.id ? updated : item));
  saveLocalTextbookChunks(next);

  if (options.syncCloud && db && options.parentUid && isValidFirestoreId(options.parentUid)) {
    const path = `textbookChunks/${updated.id}`;
    const ref = doc(db, 'textbookChunks', updated.id);
    try {
      await updateDoc(ref, {
        chapter: updated.chapter,
        topic: updated.topic,
        page: updated.page,
        text: updated.text,
        wordCount: updated.wordCount,
        chunkIndex: updated.chunkIndex,
        needsReview: Boolean(updated.needsReview),
        updatedAt: serverTimestamp(),
      });
      return { updated, synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return { updated, synced: false };
}

export async function updateTextbookChunksBatch(
  updates: Array<{
    chunk: TextbookChunkRecord;
    patch: { chapter?: string; topic?: string; page?: number; text?: string; needsReview?: boolean };
  }>,
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ updatedRecords: TextbookChunkRecord[]; synced: boolean }> {
  if (updates.length === 0) return { updatedRecords: [], synced: false };

  const nowIso = new Date().toISOString();
  const updatedById = new Map<string, TextbookChunkRecord>();

  for (const { chunk, patch } of updates) {
    const safeText = (patch.text ?? chunk.text).trim().slice(0, BLUEPRINT_LIMITS.chunkTextMax);
    if (!safeText) continue;
    const wordCount = Math.max(1, Math.min(countWords(safeText), 2500));
    const record: TextbookChunkRecord = {
      ...chunk,
      chapter: (patch.chapter ?? chunk.chapter).trim().slice(0, BLUEPRINT_LIMITS.chunkChapterMax),
      topic: (patch.topic ?? chunk.topic).trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax),
      page: clampPage(patch.page ?? chunk.page),
      text: safeText,
      wordCount,
      needsReview: typeof patch.needsReview === 'boolean' ? patch.needsReview : Boolean(chunk.needsReview),
      updatedAt: nowIso,
    };
    updatedById.set(record.id, record);
  }

  const updatedRecords = Array.from(updatedById.values());
  if (updatedRecords.length === 0) return { updatedRecords: [], synced: false };

  const nextLocal = listLocalTextbookChunks().map((item) => updatedById.get(item.id) ?? item);
  saveLocalTextbookChunks(nextLocal);

  if (options.syncCloud && db && options.parentUid && isValidFirestoreId(options.parentUid)) {
    const path = 'textbookChunks';
    try {
      const batchSize = 40;
      for (let offset = 0; offset < updatedRecords.length; offset += batchSize) {
        const batch = writeBatch(db);
        const slice = updatedRecords.slice(offset, offset + batchSize);
        for (const item of slice) {
          if (item.parentUid !== options.parentUid || !isValidFirestoreId(item.id)) continue;
          const ref = doc(db, 'textbookChunks', item.id);
          batch.update(ref, {
            chapter: item.chapter,
            topic: item.topic,
            page: item.page,
            text: item.text,
            wordCount: item.wordCount,
            chunkIndex: item.chunkIndex,
            needsReview: Boolean(item.needsReview),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      }
      return { updatedRecords, synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return { updatedRecords, synced: false };
}

export async function removeTextbookChunk(
  chunkId: string,
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ synced: boolean }> {
  const next = listLocalTextbookChunks().filter((item) => item.id !== chunkId);
  saveLocalTextbookChunks(next);

  if (options.syncCloud && db && options.parentUid && isValidFirestoreId(options.parentUid)) {
    const path = `textbookChunks/${chunkId}`;
    try {
      await deleteDoc(doc(db, 'textbookChunks', chunkId));
      return { synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  return { synced: false };
}

export async function removeTextbookChunksBatch(
  chunkIds: string[],
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ deletedCount: number; synced: boolean }> {
  if (chunkIds.length === 0) return { deletedCount: 0, synced: false };
  const idSet = new Set(chunkIds);
  const current = listLocalTextbookChunks();
  const next = current.filter((item) => !idSet.has(item.id));
  saveLocalTextbookChunks(next);

  if (options.syncCloud && db && options.parentUid && isValidFirestoreId(options.parentUid)) {
    const path = 'textbookChunks';
    try {
      const batchSize = 40;
      for (let offset = 0; offset < chunkIds.length; offset += batchSize) {
        const batch = writeBatch(db);
        const slice = chunkIds.slice(offset, offset + batchSize);
        for (const id of slice) {
          if (isValidFirestoreId(id)) {
            batch.delete(doc(db, 'textbookChunks', id));
          }
        }
        await batch.commit();
      }
      return { deletedCount: current.length - next.length, synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  return { deletedCount: current.length - next.length, synced: false };
}

export function getLocalTextbookBySubject(
  subjectId: SubjectId,
  grade?: GradeLevel,
  studentId?: string,
): TextbookRecord | null {
  return (
    listLocalTextbooks().find(
      (item) =>
        item.subjectId === subjectId &&
        !item.archived &&
        (grade === undefined || clampGradeLevel(item.grade, 6) === grade) &&
        (studentId === undefined || item.studentId === studentId),
    ) ?? null
  );
}

/**
 * Архивирует или возвращает из архива конкретный учебник без удаления фрагментов и статистики.
 */
export async function setTextbookArchived(
  textbookId: string,
  archived: boolean,
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ synced: boolean }> {
  const now = new Date().toISOString();
  const next = listLocalTextbooks().map((item) =>
    item.id === textbookId ? { ...item, archived, updatedAt: now } : item,
  );
  saveLocalTextbooks(next);

  if (
    options.syncCloud &&
    db &&
    options.parentUid &&
    isValidFirestoreId(options.parentUid) &&
    isValidFirestoreId(textbookId)
  ) {
    const path = `textbooks/${textbookId}`;
    try {
      await updateDoc(doc(db, 'textbooks', textbookId), {
        archived,
        updatedAt: serverTimestamp(),
      });
      return { synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
  return { synced: false };
}

/**
 * Привязывает старый архивный учебник (без studentId) к конкретному ребёнку, классу и языку.
 */
export async function assignTextbookToStudent(
  textbookId: string,
  studentId: string,
  grade: GradeLevel,
  language: 'ru' | 'ro',
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ synced: boolean }> {
  const now = new Date().toISOString();
  const safeGrade = clampGradeLevel(grade, 6);
  const next = listLocalTextbooks().map((item) =>
    item.id === textbookId
      ? { ...item, studentId, grade: safeGrade, language, archived: false, updatedAt: now }
      : item,
  );
  saveLocalTextbooks(next);

  if (
    options.syncCloud &&
    db &&
    options.parentUid &&
    isValidFirestoreId(options.parentUid) &&
    isValidFirestoreId(textbookId) &&
    isValidFirestoreId(studentId)
  ) {
    const path = `textbooks/${textbookId}`;
    try {
      await updateDoc(doc(db, 'textbooks', textbookId), {
        studentId,
        grade: safeGrade,
        language,
        archived: false,
        updatedAt: serverTimestamp(),
      });
      return { synced: true };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
  return { synced: false };
}

function purgeQuizDefinitionsForTextbook(textbookId: string, chunkIds: Set<string>): void {
  const stored = readStorage<Array<Record<string, unknown>>>(STORAGE_KEYS.quizDefinitions, []);
  if (!Array.isArray(stored) || stored.length === 0) return;
  const filtered = stored.filter((def) => {
    if (def?.textbookId === textbookId) return false;
    const sources = Array.isArray(def?.sourceChunkIds) ? def.sourceChunkIds : [];
    if (sources.some((id) => typeof id === 'string' && chunkIds.has(id))) return false;
    return true;
  });
  if (filtered.length !== stored.length) {
    writeStorage(STORAGE_KEYS.quizDefinitions, filtered);
  }
}

/**
 * Удаляет учебник, все его темы/фрагменты, локальные черновики импорта и заготовки тестов по этой книге.
 * Краткие сводки пройденных тестов, сессий и ошибок (многолетняя статистика) НЕ удаляются.
 */
export async function deleteTextbookAndChunks(
  textbookId: string,
  options: { parentUid: string | null; syncCloud: boolean },
): Promise<{ deletedChunksCount: number; synced: boolean }> {
  const localChunks = listLocalTextbookChunks();
  const targetChunkIds = localChunks
    .filter((c) => c.textbookId === textbookId)
    .map((c) => c.id);
  const targetChunkIdSet = new Set(targetChunkIds);

  // Удаляем локально книгу, её фрагменты, связанные черновики и заготовки тестов
  saveLocalTextbooks(listLocalTextbooks().filter((item) => item.id !== textbookId));
  saveLocalTextbookChunks(localChunks.filter((c) => c.textbookId !== textbookId));
  purgeQuizDefinitionsForTextbook(textbookId, targetChunkIdSet);

  if (options.parentUid) {
    const pending = getPendingImportDraft(options.parentUid);
    if (pending && pending.textbookId === textbookId) {
      savePendingImportDraft(null);
    }
  }

  let synced = false;
  let totalDeletedChunks = targetChunkIds.length;

  if (
    options.syncCloud &&
    db &&
    options.parentUid &&
    isValidFirestoreId(options.parentUid) &&
    isValidFirestoreId(textbookId)
  ) {
    // 1. Удаляем все фрагменты этой книги из Firestore (включая те, которых могло не быть в локальном кэше)
    const chunksPath = 'textbookChunks';
    try {
      let cloudDeleted = 0;
      const batchSize = 40;
      while (true) {
        const snap = await getDocs(
          query(
            collection(db, 'textbookChunks'),
            where('parentUid', '==', options.parentUid),
            where('textbookId', '==', textbookId),
            limit(batchSize),
          ),
        );
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
        cloudDeleted += snap.docs.length;
        if (snap.docs.length < batchSize) break;
      }
      totalDeletedChunks = Math.max(totalDeletedChunks, cloudDeleted);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, chunksPath);
    }

    // 2. Удаляем документ самого учебника
    const bookPath = `textbooks/${textbookId}`;
    try {
      await deleteDoc(doc(db, 'textbooks', textbookId));
      synced = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, bookPath);
    }
  }

  return { deletedChunksCount: totalDeletedChunks, synced };
}

/**
 * Массово архивирует учебники указанного класса для конкретного ребёнка.
 */
export async function archiveTextbooksForGrade(
  parentUid: string | null,
  grade: GradeLevel,
  studentId: string | undefined,
  options: { syncCloud: boolean },
): Promise<{ archivedCount: number; synced: boolean }> {
  const ownerId = parentUid ?? 'local';
  const safeGrade = clampGradeLevel(grade, 6);
  const targets = listLocalTextbooks().filter(
    (tb) =>
      tb.parentUid === ownerId &&
      !tb.archived &&
      clampGradeLevel(tb.grade, 6) === safeGrade &&
      (studentId ? tb.studentId === studentId : true),
  );
  if (targets.length === 0) return { archivedCount: 0, synced: true };

  let allSynced = true;
  for (const book of targets) {
    const res = await setTextbookArchived(book.id, true, {
      parentUid,
      syncCloud: options.syncCloud,
    });
    if (!res.synced) allSynced = false;
  }
  return { archivedCount: targets.length, synced: allSynced };
}

/**
 * Массово удаляет учебники (и все их фрагменты) за указанный класс для ребёнка (или по всему аккаунту).
 * Многолетняя статистика тестов и занятий не затрагивается.
 */
export async function deleteTextbooksForGrade(
  parentUid: string | null,
  grade: GradeLevel,
  options: { studentId?: string; includeArchived?: boolean; syncCloud: boolean },
): Promise<{ deletedBooksCount: number; deletedChunksCount: number; synced: boolean }> {
  const ownerId = parentUid ?? 'local';
  const safeGrade = clampGradeLevel(grade, 6);
  const targets = listLocalTextbooks().filter(
    (tb) =>
      tb.parentUid === ownerId &&
      clampGradeLevel(tb.grade, 6) === safeGrade &&
      (options.studentId ? tb.studentId === options.studentId : true) &&
      (options.includeArchived || !tb.archived),
  );
  if (targets.length === 0) {
    return { deletedBooksCount: 0, deletedChunksCount: 0, synced: true };
  }

  let deletedChunksCount = 0;
  let allSynced = true;
  for (const book of targets) {
    const res = await deleteTextbookAndChunks(book.id, {
      parentUid,
      syncCloud: options.syncCloud,
    });
    deletedChunksCount += res.deletedChunksCount;
    if (!res.synced) allSynced = false;
  }
  return {
    deletedBooksCount: targets.length,
    deletedChunksCount,
    synced: allSynced,
  };
}

/**
 * Безопасно удаляет все старые загруженные учебники и любые оставшиеся фрагменты (textbookChunks)
 * текущего родителя из localStorage и Firestore.
 * Профили детей, история тестов, сессий, ошибок и многолетняя статистика НЕ затрагиваются.
 */
export async function deleteAllTextbooksAndChunksForParent(
  parentUid: string | null,
  options: { syncCloud: boolean },
): Promise<{ deletedBooksCount: number; deletedChunksCount: number; synced: boolean }> {
  const ownerId = parentUid ?? 'local';
  const allBooks = listLocalTextbooks();
  const targetBooks = allBooks.filter((tb) => tb.parentUid === ownerId);
  const targetBookIds = new Set(targetBooks.map((tb) => tb.id));

  const allChunks = listLocalTextbookChunks();
  const targetChunks = allChunks.filter(
    (chunk) => chunk.parentUid === ownerId || targetBookIds.has(chunk.textbookId),
  );
  const targetChunkIds = new Set(targetChunks.map((chunk) => chunk.id));

  saveLocalTextbooks(allBooks.filter((tb) => tb.parentUid !== ownerId));
  saveLocalTextbookChunks(
    allChunks.filter((chunk) => chunk.parentUid !== ownerId && !targetBookIds.has(chunk.textbookId)),
  );
  for (const bookId of targetBookIds) {
    purgeQuizDefinitionsForTextbook(bookId, targetChunkIds);
  }
  if (parentUid) {
    savePendingImportDraft(null);
  }

  let deletedBooksCount = targetBooks.length;
  let deletedChunksCount = targetChunks.length;
  let synced = false;

  if (options.syncCloud && db && parentUid && isValidFirestoreId(parentUid)) {
    const batchSize = 40;
    try {
      let cloudChunksDeleted = 0;
      while (true) {
        const snap = await getDocs(
          query(
            collection(db, 'textbookChunks'),
            where('parentUid', '==', parentUid),
            limit(batchSize),
          ),
        );
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
        cloudChunksDeleted += snap.docs.length;
        if (snap.docs.length < batchSize) break;
      }
      deletedChunksCount = Math.max(deletedChunksCount, cloudChunksDeleted);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'textbookChunks');
    }

    try {
      let cloudBooksDeleted = 0;
      while (true) {
        const snap = await getDocs(
          query(
            collection(db, 'textbooks'),
            where('parentUid', '==', parentUid),
            limit(batchSize),
          ),
        );
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
        cloudBooksDeleted += snap.docs.length;
        if (snap.docs.length < batchSize) break;
      }
      deletedBooksCount = Math.max(deletedBooksCount, cloudBooksDeleted);
      synced = true;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'textbooks');
    }
  }

  return {
    deletedBooksCount,
    deletedChunksCount,
    synced,
  };
}

