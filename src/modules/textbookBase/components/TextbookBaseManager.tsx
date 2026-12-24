import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Clock3, FileUp, RefreshCw } from 'lucide-react';
import { isFirebaseConfigured, type ParentAuthUser } from '@/src/modules/auth';
import {
  UI_TEXT,
  formatGradeLabel,
  getSubjectTitle,
  interpolate,
} from '@/src/shared/i18n';
import {
  GRADE_LEVELS,
  clampGradeLevel,
  type GradeLevel,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';
import {
  addTextbookChunksBatch,
  fetchCloudTextbookChunks,
  fetchCloudTextbooks,
  listLocalTextbookChunks,
  listLocalTextbooks,
  removeTextbookChunk,
  removeTextbookChunksBatch,
  saveLocalTextbookChunks,
  saveLocalTextbooks,
  saveTextbookMetadata,
  updateTextbookChunk,
  updateTextbookChunksBatch,
} from '../repository';
import { listSubjects } from '../service';
import type {
  ChunkDraft,
  TextbookChunkRecord,
  TextbookMetadataInput,
  TextbookRecord,
} from '../types';
import { ChunkImportForm } from './ChunkImportForm';
import { TextbookChunksList } from './TextbookChunksList';
import { TextbookMetadataForm } from './TextbookMetadataForm';

interface TextbookBaseManagerProps {
  parentUser: ParentAuthUser | null;
  defaultGrade?: GradeLevel;
  uiLang: UiLanguage;
}

type ManagerTab = 'import' | 'chunks' | 'metadata';

export function TextbookBaseManager({
  parentUser,
  defaultGrade = 6,
  uiLang,
}: TextbookBaseManagerProps) {
  const t = UI_TEXT[uiLang].textbookManager;
  const subjects = listSubjects();
  const cardInputRefs = useRef<Partial<Record<SubjectId, HTMLInputElement | null>>>({});

  const ownerUid = parentUser?.uid ?? 'local';
  const canSyncCloud = Boolean(isFirebaseConfigured && parentUser?.emailVerified);

  const [textbooks, setTextbooks] = useState<TextbookRecord[]>(() =>
    listLocalTextbooks().filter((item) => item.parentUid === ownerUid),
  );
  const [chunks, setChunks] = useState<TextbookChunkRecord[]>(() =>
    listLocalTextbookChunks().filter((item) => item.parentUid === ownerUid),
  );
  const [selectedGrade, setSelectedGrade] = useState<GradeLevel>(clampGradeLevel(defaultGrade, 6));
  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId>('istorie');
  const [tab, setTab] = useState<ManagerTab>('import');
  const [incomingPdf, setIncomingPdf] = useState<{ subjectId: SubjectId; file: File } | null>(null);
  const [dragSubjectId, setDragSubjectId] = useState<SubjectId | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reloadOwnerCache = useCallback(() => {
    setTextbooks(listLocalTextbooks().filter((item) => item.parentUid === ownerUid));
    setChunks(listLocalTextbookChunks().filter((item) => item.parentUid === ownerUid));
  }, [ownerUid]);

  useEffect(() => {
    reloadOwnerCache();
  }, [reloadOwnerCache]);

  const selectedSubject = subjects.find((s) => s.id === selectedSubjectId) ?? subjects[0];
  const selectedTextbook =
    textbooks.find(
      (item) =>
        item.subjectId === selectedSubjectId &&
        clampGradeLevel(item.grade, 6) === selectedGrade,
    ) ?? null;
  const selectedChunks = selectedTextbook
    ? chunks
        .filter((item) => item.textbookId === selectedTextbook.id)
        .sort((a, b) => (a.page !== b.page ? a.page - b.page : a.chunkIndex - b.chunkIndex))
    : [];

  const syncFromCloud = useCallback(async () => {
    if (!canSyncCloud || !parentUser) return;
    setBusy(true);
    setError(null);
    try {
      const [cloudBooks, cloudChunks] = await Promise.all([
        fetchCloudTextbooks(parentUser.uid),
        fetchCloudTextbookChunks(parentUser.uid),
      ]);
      const otherBooks = listLocalTextbooks().filter((item) => item.parentUid !== parentUser.uid);
      const otherChunks = listLocalTextbookChunks().filter(
        (item) => item.parentUid !== parentUser.uid,
      );
      saveLocalTextbooks([...otherBooks, ...cloudBooks]);
      saveLocalTextbookChunks([...otherChunks, ...cloudChunks]);
      setTextbooks(cloudBooks);
      setChunks(cloudChunks);
      setFeedback(
        uiLang === 'ru'
          ? `Синхронизация завершена: учебников ${cloudBooks.length}, фрагментов ${cloudChunks.length}.`
          : `Sincronizare finalizată: ${cloudBooks.length} manuale, ${cloudChunks.length} fragmente.`,
      );
    } catch {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setError(
        offline
          ? uiLang === 'ru'
            ? 'Нет подключения к интернету. Показаны сохранённые локально данные.'
            : 'Nu există conexiune la internet. Sunt afișate datele salvate local.'
          : uiLang === 'ru'
            ? 'Не удалось загрузить учебную базу из Firestore. Проверьте подтверждение email и правила безопасности.'
            : 'Nu s-a putut încărca baza de manuale din Firestore. Verifică emailul și regulile de securitate.',
      );
    } finally {
      setBusy(false);
    }
  }, [canSyncCloud, parentUser, uiLang]);

  useEffect(() => {
    if (canSyncCloud) {
      void syncFromCloud();
    }
  }, [canSyncCloud, syncFromCloud]);

  const handleCardPdfPick = (subjectId: SubjectId, file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError(uiLang === 'ru' ? 'Выберите файл формата .pdf.' : 'Selectează un fișier .pdf.');
      return;
    }
    setError(null);
    setFeedback(null);
    setSelectedSubjectId(subjectId);
    setTab('import');
    setIncomingPdf({ subjectId, file });
  };

  const handleSaveMetadata = async (input: TextbookMetadataInput) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const targetExisting =
        textbooks.find(
          (item) =>
            item.subjectId === input.subjectId &&
            clampGradeLevel(item.grade, 6) === input.grade,
        ) ?? selectedTextbook;
      const { record, synced } = await saveTextbookMetadata(input, {
        existing: targetExisting,
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
      });
      setSelectedGrade(record.grade);
      setTextbooks(listLocalTextbooks().filter((item) => item.parentUid === ownerUid));
      setFeedback(
        synced
          ? uiLang === 'ru'
            ? `Учебник «${record.title}» (${formatGradeLabel(record.grade, uiLang)}) сохранён в Firestore.`
            : `Manualul „${record.title}” (${formatGradeLabel(record.grade, uiLang)}) a fost salvat în Firestore.`
          : uiLang === 'ru'
            ? `Учебник «${record.title}» (${formatGradeLabel(record.grade, uiLang)}) сохранён локально.`
            : `Manualul „${record.title}” (${formatGradeLabel(record.grade, uiLang)}) a fost salvat local.`,
      );
      if (!targetExisting) {
        setTab('import');
      }
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка сохранения метаданных учебника. Проверьте интернет, подтверждение email и правила.'
          : 'Eroare la salvarea metadatelor manualului. Verifică rețeaua și regulile.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCommitChunks = async (
    drafts: ChunkDraft[],
    quickTextbookMeta?: { title: string; year: number },
  ) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      let targetTextbook = selectedTextbook;
      if (!targetTextbook) {
        if (!quickTextbookMeta) {
          setError(
            uiLang === 'ru'
              ? 'Сначала сохраните метаданные учебника.'
              : 'Salvează mai întâi metadatele manualului.',
          );
          return;
        }
        const { record } = await saveTextbookMetadata(
          {
            subjectId: selectedSubject.id,
            title: quickTextbookMeta.title,
            authors: '',
            publisher: '',
            year: quickTextbookMeta.year,
            grade: selectedGrade,
            language: 'ro',
          },
          {
            existing: null,
            parentUid: parentUser?.uid ?? null,
            syncCloud: canSyncCloud,
          },
        );
        targetTextbook = record;
        reloadOwnerCache();
      }

      const { saved, synced } = await addTextbookChunksBatch(targetTextbook.id, drafts, {
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        synced
          ? uiLang === 'ru'
            ? `Сохранено фрагментов: ${saved.length} в Firestore (textbookChunks).`
            : `Fragmente salvate: ${saved.length} în Firestore (textbookChunks).`
          : uiLang === 'ru'
            ? `Сохранено локально: ${saved.length} фрагментов.`
            : `Fragmente salvate local: ${saved.length}.`,
      );
      setTab('chunks');
    } catch {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setError(
        offline
          ? uiLang === 'ru'
            ? 'Нет подключения к интернету. Фрагменты сохранены локально.'
            : 'Nu există conexiune la internet. Fragmentele au fost salvate local.'
          : uiLang === 'ru'
            ? 'Ошибка записи фрагментов в Firestore. Проверьте подтверждение email и квоту Spark.'
            : 'Eroare la scrierea fragmentelor în Firestore. Verifică emailul și cota Spark.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateChunk = async (
    chunk: TextbookChunkRecord,
    patch: { chapter: string; topic: string; page: number; text: string; needsReview?: boolean },
  ) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { synced } = await updateTextbookChunk(chunk, patch, {
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        synced
          ? uiLang === 'ru'
            ? 'Фрагмент обновлён в Firestore.'
            : 'Fragment actualizat în Firestore.'
          : uiLang === 'ru'
            ? 'Фрагмент обновлён локально.'
            : 'Fragment actualizat local.',
      );
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка обновления фрагмента. Проверьте сеть и права доступа.'
          : 'Eroare la actualizarea fragmentului.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateChunksBatch = async (
    updates: Array<{
      chunk: TextbookChunkRecord;
      patch: { text: string; needsReview: boolean };
    }>,
  ) => {
    if (updates.length === 0) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { updatedRecords, synced } = await updateTextbookChunksBatch(updates, {
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        synced
          ? uiLang === 'ru'
            ? `Обновлено фрагментов в Firestore: ${updatedRecords.length}.`
            : `Fragmente actualizate în Firestore: ${updatedRecords.length}.`
          : uiLang === 'ru'
            ? `Обновлено фрагментов локально: ${updatedRecords.length}.`
            : `Fragmente actualizate local: ${updatedRecords.length}.`,
      );
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка при пакетном обновлении фрагментов. Проверьте сеть и права доступа.'
          : 'Eroare la actualizarea în lot a fragmentelor.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChunk = async (chunkId: string) => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { synced } = await removeTextbookChunk(chunkId, {
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        synced
          ? uiLang === 'ru'
            ? 'Фрагмент удалён из Firestore.'
            : 'Fragment șters din Firestore.'
          : uiLang === 'ru'
            ? 'Фрагмент удалён локально.'
            : 'Fragment șters local.',
      );
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка удаления фрагмента. Проверьте сеть и права доступа.'
          : 'Eroare la ștergerea fragmentului.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChunksBatch = async (chunkIds: string[]) => {
    if (chunkIds.length === 0) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { deletedCount, synced } = await removeTextbookChunksBatch(chunkIds, {
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        synced
          ? uiLang === 'ru'
            ? `Удалено фрагментов: ${deletedCount} (из Firestore и локального кэша).`
            : `Fragmente șterse: ${deletedCount} (din Firestore și local).`
          : uiLang === 'ru'
            ? `Удалено фрагментов: ${deletedCount} (локально).`
            : `Fragmente șterse: ${deletedCount} (local).`,
      );
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка при массовом удалении фрагментов.'
          : 'Eroare la ștergerea multiplă a fragmentelor.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6" lang={uiLang}>
      {/* Режим хранения, фильтр класса и синхронизация */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E6EC] bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-[#526071]">
          {canSyncCloud ? t.storageCloud : t.storageLocal}
        </p>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label htmlFor="tb-grade-filter" className="text-xs font-medium text-[#526071]">
            {t.gradeFilter}
          </label>
          <select
            id="tb-grade-filter"
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(Number(e.target.value) as GradeLevel)}
            className="min-h-[38px] rounded-lg border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-xs font-semibold text-[#141923] focus:bg-white"
          >
            {GRADE_LEVELS.map((g) => (
              <option key={g} value={g}>
                {formatGradeLabel(g, uiLang)}
              </option>
            ))}
          </select>
          {canSyncCloud && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void syncFromCloud()}
              className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 text-xs font-medium text-[#141923] hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.refreshCloud}</span>
            </button>
          )}
        </div>
      </div>

      {/* Карточки учебников для выбранного класса (5–12) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {subjects.map((subject) => {
          const book =
            textbooks.find(
              (item) =>
                item.subjectId === subject.id &&
                clampGradeLevel(item.grade, 6) === selectedGrade,
            ) ?? null;
          const count = book ? chunks.filter((c) => c.textbookId === book.id).length : 0;
          const isSelected = subject.id === selectedSubjectId;
          const isActiveSubject = subject.status === 'active' || count > 0;
          const isDraggingOver = dragSubjectId === subject.id;

          return (
            <div
              key={subject.id}
              onDragEnter={(event) => {
                event.preventDefault();
                setDragSubjectId(subject.id);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                if (dragSubjectId !== subject.id) setDragSubjectId(subject.id);
              }}
              onDragLeave={(event) => {
                event.preventDefault();
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                setDragSubjectId(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragSubjectId(null);
                const dropped = event.dataTransfer.files?.[0] ?? null;
                handleCardPdfPick(subject.id, dropped);
              }}
              className={`flex h-full flex-col justify-between gap-4 rounded-2xl border p-6 transition-colors ${
                isDraggingOver
                  ? 'border-dashed border-2 border-[#1E4E68] bg-[#E9F0F4]/60'
                  : isSelected
                    ? 'border-[#1E4E68] bg-white'
                    : 'border-[#E2E6EC] bg-white hover:border-[#CBD2DC]'
              }`}
            >
              <input
                ref={(el) => {
                  cardInputRefs.current[subject.id] = el;
                }}
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(event) => {
                  const picked = event.target.files?.[0] ?? null;
                  event.target.value = '';
                  handleCardPdfPick(subject.id, picked);
                }}
              />

              <button
                type="button"
                onClick={() => {
                  setSelectedSubjectId(subject.id);
                  setFeedback(null);
                  setError(null);
                }}
                className="w-full space-y-3 text-left"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      isActiveSubject ? 'bg-[#E9F0F4] text-[#1E4E68]' : 'bg-[#F0F2F5] text-[#526071]'
                    }`}
                  >
                    {isActiveSubject ? (
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <Clock3 className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-xs font-medium text-[#526071] whitespace-nowrap shrink-0">
                    {isActiveSubject ? t.activeSubject : t.readyToUpload}
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                    {getSubjectTitle(subject.id, uiLang)} ({formatGradeLabel(selectedGrade, uiLang)})
                  </h2>
                  <p className="text-xs text-[#6E7C8E]">
                    {book ? book.language.toUpperCase() : 'RO / RU'}
                  </p>
                </div>

                {book ? (
                  <div className="space-y-0.5 text-sm text-[#526071]">
                    <p className="font-medium text-[#141923]">{book.title}</p>
                    <p className="text-xs text-[#6E7C8E]">
                      {[book.authors, book.publisher, book.year].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-[#6E7C8E]">{t.dropHint}</p>
                )}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E6EC] pt-3">
                <span className="text-xs text-[#526071] tabular-nums">
                  {interpolate(t.chunksCount, { count })}
                </span>
                <button
                  type="button"
                  onClick={() => cardInputRefs.current[subject.id]?.click()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1E4E68] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#173E53] whitespace-nowrap shrink-0"
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.uploadPdf}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {feedback && (
        <p className="rounded-xl bg-[#E9F0F4] px-4 py-3 text-sm text-[#1E4E68]">{feedback}</p>
      )}

      {error && (
        <p className="rounded-xl bg-[#FDF2F2] px-4 py-3 text-sm text-[#9F2B2B]" role="alert">
          {error}
        </p>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1 w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'import' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
            }`}
          >
            {t.tabImport}
          </button>
          <button
            type="button"
            onClick={() => setTab('chunks')}
            className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'chunks' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
            }`}
          >
            {interpolate(t.tabChunks, { count: selectedChunks.length })}
          </button>
          <button
            type="button"
            onClick={() => setTab('metadata')}
            className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'metadata' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
            }`}
          >
            {t.tabMetadata}
          </button>
        </div>

        {tab === 'import' && (
          <ChunkImportForm
            subjectTitleRo={selectedSubject.titleRo}
            textbook={selectedTextbook}
            textbookLanguage={selectedTextbook?.language ?? 'ro'}
            uiLang={uiLang}
            incomingPdfFile={
              incomingPdf?.subjectId === selectedSubjectId ? incomingPdf.file : null
            }
            onIncomingPdfConsumed={() => setIncomingPdf(null)}
            canSyncCloud={canSyncCloud}
            busy={busy}
            onCommitChunks={handleCommitChunks}
          />
        )}

        {tab === 'chunks' && (
          <TextbookChunksList
            chunks={selectedChunks}
            busy={busy}
            uiLang={uiLang}
            textbookLanguage={selectedTextbook?.language ?? 'ro'}
            onUpdateChunk={handleUpdateChunk}
            onUpdateChunksBatch={handleUpdateChunksBatch}
            onDeleteChunk={handleDeleteChunk}
            onDeleteChunksBatch={handleDeleteChunksBatch}
          />
        )}

        {tab === 'metadata' && (
          <TextbookMetadataForm
            subjectId={selectedSubject.id}
            defaultGrade={selectedGrade}
            uiLang={uiLang}
            existing={selectedTextbook}
            busy={busy}
            onSave={handleSaveMetadata}
          />
        )}
      </div>
    </div>
  );
}
