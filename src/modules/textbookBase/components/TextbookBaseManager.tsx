import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Clock3, FileUp, RefreshCw } from 'lucide-react';
import { isFirebaseConfigured, type ParentAuthUser } from '@/src/modules/auth';
import type { SubjectId } from '@/src/shared/types';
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
}

type ManagerTab = 'import' | 'chunks' | 'metadata';

export function TextbookBaseManager({ parentUser }: TextbookBaseManagerProps) {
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
    textbooks.find((item) => item.subjectId === selectedSubjectId) ?? null;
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
      // Обновляем строго кэш текущего parentUid, не затрагивая и не подмешивая записи других аккаунтов.
      const otherBooks = listLocalTextbooks().filter((item) => item.parentUid !== parentUser.uid);
      const otherChunks = listLocalTextbookChunks().filter(
        (item) => item.parentUid !== parentUser.uid,
      );
      saveLocalTextbooks([...otherBooks, ...cloudBooks]);
      saveLocalTextbookChunks([...otherChunks, ...cloudChunks]);
      setTextbooks(cloudBooks);
      setChunks(cloudChunks);
      setFeedback(
        `Синхронизация завершена: учебников ${cloudBooks.length}, фрагментов ${cloudChunks.length}.`,
      );
    } catch {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setError(
        offline
          ? 'Нет подключения к интернету. Показаны сохранённые локально данные.'
          : 'Не удалось загрузить учебную базу из Firestore. Проверьте подтверждение email и правила безопасности.',
      );
    } finally {
      setBusy(false);
    }
  }, [canSyncCloud, parentUser]);

  useEffect(() => {
    if (canSyncCloud) {
      void syncFromCloud();
    }
  }, [canSyncCloud, syncFromCloud]);

  const handleCardPdfPick = (subjectId: SubjectId, file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Выберите файл формата .pdf.');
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
      const { record, synced } = await saveTextbookMetadata(input, {
        existing: selectedTextbook,
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
      });
      setTextbooks(listLocalTextbooks().filter((item) => item.parentUid === ownerUid));
      setFeedback(
        synced
          ? `Учебник «${record.title}» сохранён в Firestore (коллекция textbooks).`
          : `Учебник «${record.title}» сохранён локально.`,
      );
      if (!selectedTextbook) {
        setTab('import');
      }
    } catch {
      setError('Ошибка сохранения метаданных учебника. Проверьте интернет, подтверждение email и правила.');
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
          setError('Сначала сохраните метаданные учебника.');
          return;
        }
        const { record } = await saveTextbookMetadata(
          {
            subjectId: selectedSubject.id,
            title: quickTextbookMeta.title,
            authors: '',
            publisher: '',
            year: quickTextbookMeta.year,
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
          ? `Сохранено фрагментов: ${saved.length} в Firestore (коллекция textbookChunks).`
          : `Сохранено локально: ${saved.length} фрагментов. После входа родителя и подтверждения email сохранение будет выполняться в Firestore.`,
      );
      setTab('chunks');
    } catch {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setError(
        offline
          ? 'Нет подключения к интернету. Фрагменты сохранены локально, повторите синхронизацию позже.'
          : 'Ошибка записи фрагментов в Firestore. Проверьте подтверждение email и квоту Spark.',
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
      setFeedback(synced ? 'Фрагмент обновлён в Firestore.' : 'Фрагмент обновлён локально.');
    } catch {
      setError('Ошибка обновления фрагмента. Проверьте сеть и права доступа.');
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
      setFeedback(synced ? 'Фрагмент удалён из Firestore.' : 'Фрагмент удалён локально.');
    } catch {
      setError('Ошибка удаления фрагмента. Проверьте сеть и права доступа.');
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
          ? `Удалено фрагментов: ${deletedCount} (из Firestore и локального кэша).`
          : `Удалено фрагментов: ${deletedCount} (локально).`,
      );
    } catch {
      setError('Ошибка при массовом удалении фрагментов.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6" lang="ru">
      {/* Режим хранения и ручная синхронизация */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E2E6EC] bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-[#526071]">
          {canSyncCloud
            ? 'Хранение: Firestore (коллекции textbooks и textbookChunks) + локальный кэш. Оригинальные PDF остаются в браузере.'
            : 'Хранение: локально в браузере (localStorage). После подключения VITE_FIREBASE_*, входа родителя и подтверждения email фрагменты записываются в Firestore.'}
        </p>
        {canSyncCloud && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void syncFromCloud()}
            className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 text-xs font-medium text-[#141923] hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Обновить из Firestore</span>
          </button>
        )}
      </div>

      {/* Карточки двух учебников с прямой загрузкой PDF и drag-and-drop */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {subjects.map((subject) => {
          const book = textbooks.find((item) => item.subjectId === subject.id) ?? null;
          const count = book ? chunks.filter((c) => c.textbookId === book.id).length : 0;
          const isSelected = subject.id === selectedSubjectId;
          const isActiveSubject = subject.status === 'active';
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
                    {isActiveSubject ? 'Активный предмет' : 'Готов к загрузке'}
                  </span>
                </div>

                <div className="space-y-1">
                  <h2 className="font-editorial text-lg font-semibold text-[#141923]">
                    {subject.titleRo} (clasa a VI-a)
                  </h2>
                  <p className="text-xs text-[#6E7C8E]">{subject.titleRu}</p>
                </div>

                {book ? (
                  <div className="space-y-0.5 text-sm text-[#526071]">
                    <p className="font-medium text-[#141923]">{book.title}</p>
                    <p className="text-xs text-[#6E7C8E]">
                      {[book.authors, book.publisher, book.year].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-[#6E7C8E]">
                    Перетащите PDF прямо на карточку или нажмите «Загрузить PDF».
                  </p>
                )}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E6EC] pt-3">
                <span className="text-xs text-[#526071] tabular-nums">{count} фрагментов</span>
                <button
                  type="button"
                  onClick={() => cardInputRefs.current[subject.id]?.click()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1E4E68] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#173E53] whitespace-nowrap shrink-0"
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Загрузить PDF</span>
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

      {/* Вкладки управления выбранным учебником — все доступны сразу */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1 w-full sm:w-fit">
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'import' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
            }`}
          >
            Импорт PDF / текста
          </button>
          <button
            type="button"
            onClick={() => setTab('chunks')}
            className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'chunks' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
            }`}
          >
            Фрагменты и поиск ({selectedChunks.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('metadata')}
            className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'metadata' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
            }`}
          >
            Метаданные
          </button>
        </div>

        {tab === 'import' && (
          <ChunkImportForm
            subjectTitleRo={selectedSubject.titleRo}
            textbook={selectedTextbook}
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
            onUpdateChunk={handleUpdateChunk}
            onDeleteChunk={handleDeleteChunk}
            onDeleteChunksBatch={handleDeleteChunksBatch}
          />
        )}

        {tab === 'metadata' && (
          <TextbookMetadataForm
            subjectId={selectedSubject.id}
            subjectTitleRo={selectedSubject.titleRo}
            subjectTitleRu={selectedSubject.titleRu}
            existing={selectedTextbook}
            busy={busy}
            onSave={handleSaveMetadata}
          />
        )}
      </div>
    </div>
  );
}
