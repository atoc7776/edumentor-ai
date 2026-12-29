import {
  addTextbookChunksBatch,
  listLocalTextbookChunks,
  listLocalTextbooks,
  saveLocalTextbookChunks,
  saveLocalTextbooks,
  saveTextbookMetadata,
  type TextbookChunkRecord,
  type TextbookRecord,
} from '@/src/modules/textbookBase';
import { clampGradeLevel, resolveStudentLanguage } from '@/src/shared/types';
import {
  BLUEPRINT_LIMITS,
  isValidFirestoreId,
  isValidSubjectId,
  sanitizeDisplayName,
} from '@/src/shared/validation';
import { createCloudStudentProfile } from './cloudService';
import {
  getSessionLanguageFallback,
  listProfilesForOwner,
  listStudentProfiles,
  saveStudentProfiles,
} from './service';
import { MAX_STUDENT_PROFILES, type StudentProfile } from './types';

export interface LegacyLocalDraftSummary {
  profiles: StudentProfile[];
  textbooks: TextbookRecord[];
  chunks: TextbookChunkRecord[];
  hasDrafts: boolean;
}

/**
 * Находит старые локальные черновики без владельца (без ownerUid или с parentUid === 'local').
 * Никогда не привязывает их автоматически к аккаунту родителя.
 */
export function detectLegacyLocalDrafts(): LegacyLocalDraftSummary {
  const profiles = listStudentProfiles().filter(
    (p) => !p.ownerUid || p.ownerUid === 'local',
  );
  const textbooks = listLocalTextbooks().filter(
    (t) => !t.parentUid || t.parentUid === 'local',
  );
  const textbookIds = new Set(textbooks.map((t) => t.id));
  const chunks = listLocalTextbookChunks().filter(
    (c) => !c.parentUid || c.parentUid === 'local' || textbookIds.has(c.textbookId),
  );

  return {
    profiles,
    textbooks,
    chunks,
    hasDrafts: profiles.length > 0 || textbooks.length > 0 || chunks.length > 0,
  };
}

export function discardLegacyLocalDrafts(): void {
  const keptProfiles = listStudentProfiles().filter(
    (p) => Boolean(p.ownerUid) && p.ownerUid !== 'local',
  );
  saveStudentProfiles(keptProfiles);

  const keptBooks = listLocalTextbooks().filter(
    (t) => Boolean(t.parentUid) && t.parentUid !== 'local',
  );
  saveLocalTextbooks(keptBooks);

  const keptChunks = listLocalTextbookChunks().filter(
    (c) => Boolean(c.parentUid) && c.parentUid !== 'local',
  );
  saveLocalTextbookChunks(keptChunks);
}

export interface ImportLegacyResult {
  importedProfiles: number;
  importedTextbooks: number;
  importedChunks: number;
  skippedProfiles: number;
  syncedCloud: boolean;
}

/**
 * Явный перенос локального черновика в аккаунт авторизованного родителя.
 * Проверяет ограничения firestore.rules (имя, класс 1–12, язык ro/ru, год, размер текста и кол-во профилей <= 2).
 */
export async function importLegacyDraftsToParent(
  parentUid: string,
  options: { syncCloud: boolean },
): Promise<ImportLegacyResult> {
  if (!isValidFirestoreId(parentUid)) {
    throw new Error('INVALID_PARENT_UID');
  }

  const draft = detectLegacyLocalDrafts();
  const existingOwned = listProfilesForOwner(parentUid);
  const remainingSlots = Math.max(0, MAX_STUDENT_PROFILES - existingOwned.length);

  let importedProfiles = 0;
  let skippedProfiles = 0;
  const importedProfileRecords: StudentProfile[] = [];

  for (const rawProfile of draft.profiles) {
    if (importedProfiles >= remainingSlots) {
      skippedProfiles += 1;
      continue;
    }
    const safeName = sanitizeDisplayName(rawProfile.displayName);
    if (safeName.length < BLUEPRINT_LIMITS.displayNameMin) {
      skippedProfiles += 1;
      continue;
    }
    const validId = isValidFirestoreId(rawProfile.id)
      ? rawProfile.id
      : `stu_${Date.now()}_${importedProfiles}`;
    const stamped: StudentProfile = {
      ...rawProfile,
      id: validId,
      ownerUid: parentUid,
      displayName: safeName,
      grade: clampGradeLevel(rawProfile.grade, 6),
      language: resolveStudentLanguage(rawProfile.language, getSessionLanguageFallback()),
    };
    if (options.syncCloud) {
      await createCloudStudentProfile(parentUid, stamped);
    }
    importedProfileRecords.push(stamped);
    importedProfiles += 1;
  }

  // Сохраняем перенесённые профили и убираем старые unowned записи
  const otherOwnedProfiles = listStudentProfiles().filter(
    (p) => Boolean(p.ownerUid) && p.ownerUid !== 'local',
  );
  saveStudentProfiles([...otherOwnedProfiles, ...importedProfileRecords]);

  // Переносим учебники и привязанные к ним фрагменты
  const bookIdMap = new Map<string, string>();
  let importedTextbooks = 0;
  let importedChunks = 0;

  for (const rawBook of draft.textbooks) {
    const safeTitle = rawBook.title.trim().slice(0, BLUEPRINT_LIMITS.textbookTitleMax);
    if (!safeTitle) continue;
    const safeYear =
      Number.isInteger(rawBook.year) &&
      rawBook.year >= BLUEPRINT_LIMITS.textbookYearMin &&
      rawBook.year <= BLUEPRINT_LIMITS.textbookYearMax
        ? rawBook.year
        : new Date().getFullYear();

    const { record } = await saveTextbookMetadata(
      {
        subjectId: isValidSubjectId(rawBook.subjectId) ? rawBook.subjectId : 'istorie',
        title: safeTitle,
        authors: rawBook.authors.trim().slice(0, BLUEPRINT_LIMITS.textbookAuthorsMax),
        publisher: rawBook.publisher.trim().slice(0, BLUEPRINT_LIMITS.textbookPublisherMax),
        year: safeYear,
        grade: clampGradeLevel(rawBook.grade, 6),
        language: rawBook.language === 'ru' ? 'ru' : 'ro',
      },
      {
        existing: null,
        parentUid,
        syncCloud: options.syncCloud,
      },
    );
    bookIdMap.set(rawBook.id, record.id);
    importedTextbooks += 1;
  }

  for (const [oldBookId, newBookId] of bookIdMap.entries()) {
    const relatedDrafts = draft.chunks
      .filter((c) => c.textbookId === oldBookId && c.text.trim().length > 0)
      .map((c, idx) => ({
        chapter: c.chapter.trim().slice(0, BLUEPRINT_LIMITS.chunkChapterMax),
        topic: c.topic.trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax),
        page: Math.max(1, Math.min(Math.round(c.page || 1), BLUEPRINT_LIMITS.chunkPageMax)),
        text: c.text.trim().slice(0, BLUEPRINT_LIMITS.chunkTextMax),
        wordCount: Math.max(1, Math.min(c.wordCount || 1, 2500)),
        chunkIndex: idx,
        needsReview: Boolean(c.needsReview),
      }));

    if (relatedDrafts.length > 0) {
      const { saved } = await addTextbookChunksBatch(newBookId, relatedDrafts, {
        parentUid,
        syncCloud: options.syncCloud,
      });
      importedChunks += saved.length;
    }
  }

  // Удаляем старые черновики без владельца после успешного переноса
  discardLegacyLocalDrafts();

  return {
    importedProfiles,
    importedTextbooks,
    importedChunks,
    skippedProfiles,
    syncedCloud: options.syncCloud,
  };
}
