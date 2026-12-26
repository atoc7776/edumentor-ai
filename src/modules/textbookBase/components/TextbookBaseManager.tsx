import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Clock3, FileUp, Lock, Plus, RefreshCw } from 'lucide-react';
import { isFirebaseConfigured, type ParentAuthUser } from '@/src/modules/auth';
import { DEMO_CHUNKS, DEMO_TEXTBOOKS } from '@/src/shared/demoData';
import {
  UI_TEXT,
  formatGradeLabel,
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
  getPendingImportDraft,
  listLocalTextbookChunks,
  listLocalTextbooks,
  removeTextbookChunk,
  removeTextbookChunksBatch,
  saveLocalTextbookChunks,
  saveLocalTextbooks,
  saveTextbookMetadata,
  syncPendingDraftChunksToCloud,
  updateTextbookChunk,
  updateTextbookChunksBatch,
  type AddBatchResult,
  type PendingImportDraft,
} from '../repository';
import {
  addCustomSubject,
  listSubjects,
  resolveSubjectTitle,
} from '../service';
import { groupChunksByTopic } from '../topicGrouper';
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
  isDemoMode?: boolean;
  onOpenParentAuth?: () => void;
  onSubjectsChanged?: () => void;
}

type ManagerTab = 'import' | 'chunks' | 'metadata';

export function TextbookBaseManager({
  parentUser,
  defaultGrade = 6,
  uiLang,
  isDemoMode = false,
  onOpenParentAuth,
  onSubjectsChanged,
}: TextbookBaseManagerProps) {
  const t = UI_TEXT[uiLang].textbookManager;
  const sText = UI_TEXT[uiLang].settings;
  const demoText = UI_TEXT[uiLang].demo;
  const ownerUid = parentUser?.uid ?? null;
  const [localSubjectsTick, setLocalSubjectsTick] = useState(0);
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [customRu, setCustomRu] = useState('');
  const [customRo, setCustomRo] = useState('');
  void localSubjectsTick;
  const subjects = isDemoMode ? listSubjects(null) : listSubjects(ownerUid);
  const cardInputRefs = useRef<Partial<Record<SubjectId, HTMLInputElement | null>>>({});
  const quickPdfInputRef = useRef<HTMLInputElement | null>(null);
  const canSyncCloud = Boolean(!isDemoMode && isFirebaseConfigured && parentUser?.emailVerified);

  const [textbooks, setTextbooks] = useState<TextbookRecord[]>(() =>
    isDemoMode
      ? DEMO_TEXTBOOKS
      : ownerUid
        ? listLocalTextbooks().filter((item) => item.parentUid === ownerUid)
        : [],
  );
  const [chunks, setChunks] = useState<TextbookChunkRecord[]>(() =>
    isDemoMode
      ? DEMO_CHUNKS
      : ownerUid
        ? listLocalTextbookChunks().filter((item) => item.parentUid === ownerUid)
        : [],
  );
  const [selectedGrade, setSelectedGrade] = useState<GradeLevel>(
    isDemoMode ? 6 : clampGradeLevel(defaultGrade, 6),
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId>('istorie');
  const [tab, setTab] = useState<ManagerTab>(isDemoMode ? 'chunks' : 'import');
  const [incomingPdf, setIncomingPdf] = useState<{ subjectId: SubjectId; file: File } | null>(null);
  const [dragSubjectId, setDragSubjectId] = useState<SubjectId | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<PendingImportDraft | null>(() =>
    isDemoMode ? null : getPendingImportDraft(ownerUid),
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reloadOwnerCache = useCallback(() => {
    if (isDemoMode) {
      setTextbooks(DEMO_TEXTBOOKS);
      setChunks(DEMO_CHUNKS);
      return;
    }
    if (!ownerUid) {
      setTextbooks([]);
      setChunks([]);
      return;
    }
    setTextbooks(listLocalTextbooks().filter((item) => item.parentUid === ownerUid));
    setChunks(listLocalTextbookChunks().filter((item) => item.parentUid === ownerUid));
    setPendingDraft(getPendingImportDraft(ownerUid));
  }, [isDemoMode, ownerUid]);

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

  const handleQuickAddSubject = (event: React.FormEvent) => {
    event.preventDefault();
    if (isDemoMode || !parentUser) return;
    const ru = customRu.trim();
    const ro = customRo.trim();
    if (!ru && !ro) return;
    const created = addCustomSubject(parentUser.uid, { titleRu: ru, titleRo: ro });
    if (!created) return;
    setCustomRu('');
    setCustomRo('');
    setShowAddSubject(false);
    setLocalSubjectsTick((v) => v + 1);
    setSelectedSubjectId(created.id);
    onSubjectsChanged?.();
    setFeedback(
      interpolate(sText.customSubjectAdded, {
        name: uiLang === 'ro' ? created.titleRo : created.titleRu,
      }),
    );
  };

  const handleCardPdfPick = (subjectId: SubjectId, file: File | null) => {
    if (isDemoMode || !parentUser || !file) return;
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
    if (isDemoMode || !parentUser) return;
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

  const handleSyncPendingDraft = async () => {
    if (isDemoMode || !parentUser || !canSyncCloud || busy) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { syncedCount, remainingCount } = await syncPendingDraftChunksToCloud(parentUser.uid);
      reloadOwnerCache();
      if (remainingCount === 0) {
        setFeedback(
          uiLang === 'ru'
            ? `Черновик полностью догружен в Firestore: ${syncedCount} частей.`
            : `Ciorna a fost sincronizată complet în Firestore: ${syncedCount} părți.`,
        );
      } else {
        setError(
          uiLang === 'ru'
            ? `Догружено в Firestore: ${syncedCount}. Осталось локально: ${remainingCount}. Проверьте интернет и повторите.`
            : `Sincronizate în Firestore: ${syncedCount}. Rămase local: ${remainingCount}. Verifică rețeaua și încearcă din nou.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCommitChunks = async (
    drafts: ChunkDraft[],
    quickTextbookMeta?: { title: string; year: number },
    commitOptions?: {
      onProgress?: (savedCount: number, totalCount: number) => void;
      skipTabSwitch?: boolean;
      silentFeedback?: boolean;
    },
  ): Promise<AddBatchResult | null> => {
    if (isDemoMode || !parentUser) return null;
    setBusy(true);
    setError(null);
    if (!commitOptions?.silentFeedback) setFeedback(null);
    try {
      let targetTextbook = selectedTextbook;
      if (!targetTextbook) {
        if (!quickTextbookMeta) {
          setError(
            uiLang === 'ru'
              ? 'Сначала сохраните метаданные учебника.'
              : 'Salvează mai întâi metadatele manualului.',
          );
          return null;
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

      const result = await addTextbookChunksBatch(targetTextbook.id, drafts, {
        parentUid: parentUser?.uid ?? null,
        syncCloud: canSyncCloud,
        onProgress: commitOptions?.onProgress,
      });
      reloadOwnerCache();

      if (result.partialError) {
        setError(
          uiLang === 'ru'
            ? `Связь с Firestore прервалась: в облаке сохранено ${result.cloudCommittedCount} из ${result.saved.length}. Оставшиеся ${result.unsyncedIds.length} сохранены как локальный черновик (не потеряны).`
            : `Conexiunea cu Firestore s-a întrerupt: în cloud s-au salvat ${result.cloudCommittedCount} din ${result.saved.length}. Restul de ${result.unsyncedIds.length} sunt păstrate local ca ciornă.`,
        );
      } else if (!commitOptions?.silentFeedback) {
        setFeedback(
          result.synced
            ? uiLang === 'ru'
              ? `Сохранено в Firestore: ${result.saved.length} частей.`
              : `Salvate în Firestore: ${result.saved.length} părți.`
            : uiLang === 'ru'
              ? `Сохранено локально: ${result.saved.length} частей.`
              : `Salvate local: ${result.saved.length} părți.`,
        );
      }
      if (!commitOptions?.skipTabSwitch && !result.partialError) {
        setTab('chunks');
      }
      return result;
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
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateChunk = async (
    chunk: TextbookChunkRecord,
    patch: { chapter: string; topic: string; page: number; text: string; needsReview?: boolean },
  ) => {
    if (isDemoMode || !parentUser) return;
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
      patch: { chapter?: string; topic?: string; page?: number; text?: string; needsReview?: boolean };
    }>,
  ) => {
    if (isDemoMode || !parentUser || updates.length === 0) return;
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
    if (isDemoMode || !parentUser) return;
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
    if (isDemoMode || !parentUser || chunkIds.length === 0) return;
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
      {isDemoMode && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#BFD3DF] bg-[#E9F0F4] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm text-[#173E53]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">{demoText.pdfBlockedTitle}</p>
              <p className="text-xs leading-relaxed opacity-90">{demoText.pdfBlockedDesc}</p>
            </div>
          </div>
          {onOpenParentAuth && (
            <button
              type="button"
              onClick={onOpenParentAuth}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white hover:bg-[#173E53] whitespace-nowrap shrink-0"
            >
              {demoText.signInBtn}
            </button>
          )}
        </div>
      )}

      {/* Панель выбора предмета, класса и загрузки учебника */}
      <div className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[#141923]">
              {uiLang === 'ru'
                ? 'Выберите предмет и класс для загрузки учебника'
                : 'Alege materia și clasa pentru a încărca manualul'}
            </h2>
            <p className="text-xs leading-relaxed text-[#526071]">
              {isDemoMode ? demoText.readOnlyNotice : canSyncCloud ? t.storageCloud : t.storageLocal}
            </p>
          </div>
          {canSyncCloud && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void syncFromCloud()}
              className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 text-xs font-medium text-[#141923] hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.refreshCloud}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_180px_auto_auto] md:items-end">
          <div className="space-y-1">
            <label htmlFor="tb-subject-picker" className="block text-xs font-medium text-[#526071]">
              {uiLang === 'ru' ? 'Предмет' : 'Materia'}
            </label>
            <select
              id="tb-subject-picker"
              value={selectedSubject.id}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                setFeedback(null);
                setError(null);
              }}
              className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm font-medium text-[#141923] focus:border-[#1E4E68] focus:bg-white"
            >
              {subjects.map((subject) => {
                const book = textbooks.find(
                  (item) =>
                    item.subjectId === subject.id &&
                    clampGradeLevel(item.grade, 6) === selectedGrade,
                );
                const count = book ? chunks.filter((c) => c.textbookId === book.id).length : 0;
                const label = resolveSubjectTitle(subject.id, uiLang, isDemoMode ? null : ownerUid);
                return (
                  <option key={subject.id} value={subject.id}>
                    {label} ({count})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="tb-grade-filter" className="block text-xs font-medium text-[#526071]">
              {t.gradeFilter}
            </label>
            <select
              id="tb-grade-filter"
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(Number(e.target.value) as GradeLevel)}
              className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm font-medium text-[#141923] focus:border-[#1E4E68] focus:bg-white"
            >
              {GRADE_LEVELS.map((g) => (
                <option key={g} value={g}>
                  {formatGradeLabel(g, uiLang)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <input
              ref={quickPdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(event) => {
                const picked = event.target.files?.[0] ?? null;
                event.target.value = '';
                handleCardPdfPick(selectedSubject.id, picked);
              }}
            />
            <button
              type="button"
              disabled={isDemoMode || !parentUser}
              title={isDemoMode ? demoText.readOnlyNotice : undefined}
              onClick={() => quickPdfInputRef.current?.click()}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 md:w-auto"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span>{t.uploadPdf}</span>
            </button>
          </div>

          {!isDemoMode && parentUser && (
            <button
              type="button"
              onClick={() => setShowAddSubject((prev) => !prev)}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#1E4E68]/30 bg-[#E9F0F4] px-4 text-xs font-medium text-[#173E53] hover:bg-[#DCE7EE] whitespace-nowrap shrink-0 md:w-auto"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{sText.customSubjectAddBtn}</span>
            </button>
          )}
        </div>
      </div>

      {showAddSubject && !isDemoMode && parentUser && (
        <form
          onSubmit={handleQuickAddSubject}
          className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#BFD3DF] bg-[#F6F9FB] p-4 sm:grid-cols-[1fr_1fr_auto]"
        >
          <input
            type="text"
            value={customRu}
            maxLength={100}
            onChange={(e) => setCustomRu(e.target.value)}
            placeholder={sText.customSubjectRuPlaceholder}
            className="min-h-[40px] rounded-xl border border-[#CBD2DC] bg-white px-3.5 text-sm text-[#141923] placeholder:text-[#6E7C8E]"
          />
          <input
            type="text"
            value={customRo}
            maxLength={100}
            onChange={(e) => setCustomRo(e.target.value)}
            placeholder={sText.customSubjectRoPlaceholder}
            className="min-h-[40px] rounded-xl border border-[#CBD2DC] bg-white px-3.5 text-sm text-[#141923] placeholder:text-[#6E7C8E]"
          />
          <button
            type="submit"
            disabled={!customRu.trim() && !customRo.trim()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sText.customSubjectAddBtn}</span>
          </button>
        </form>
      )}

      {/* Карточки учебников для выбранного класса (5–12) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                if (isDemoMode) return;
                event.preventDefault();
                setDragSubjectId(subject.id);
              }}
              onDragOver={(event) => {
                if (isDemoMode) return;
                event.preventDefault();
                if (dragSubjectId !== subject.id) setDragSubjectId(subject.id);
              }}
              onDragLeave={(event) => {
                if (isDemoMode) return;
                event.preventDefault();
                if (event.currentTarget.contains(event.relatedTarget as Node)) return;
                setDragSubjectId(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDragSubjectId(null);
                if (isDemoMode) return;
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
                    {resolveSubjectTitle(subject.id, uiLang, ownerUid)} ({formatGradeLabel(selectedGrade, uiLang)})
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
                  disabled={isDemoMode}
                  title={isDemoMode ? demoText.readOnlyNotice : undefined}
                  onClick={() => cardInputRefs.current[subject.id]?.click()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#1E4E68] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.uploadPdf}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {pendingDraft && !isDemoMode && canSyncCloud && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#E5C9A8] bg-[#FDF7F0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5 text-sm text-[#5C3409]">
            <p className="font-semibold">
              {uiLang === 'ru'
                ? `Есть локальный черновик учебника (${pendingDraft.pendingChunkIds.length} несинхронизированных частей)`
                : `Există o ciornă locală (${pendingDraft.pendingChunkIds.length} părți nesincronizate)`}
            </p>
            <p className="text-xs leading-relaxed">
              {uiLang === 'ru'
                ? 'Текст надёжно сохранён в браузере. Нажмите кнопку справа, чтобы догрузить его в Firestore.'
                : 'Textul este păstrat în siguranță în browser. Apasă butonul pentru a-l trimite în Firestore.'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSyncPendingDraft()}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 text-xs font-semibold text-white hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{uiLang === 'ru' ? 'Догрузить в Firestore' : 'Încarcă în Firestore'}</span>
          </button>
        </div>
      )}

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
          isDemoMode ? (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-2">
              <p className="font-editorial text-lg font-semibold text-[#141923]">
                {demoText.pdfBlockedTitle}
              </p>
              <p className="text-sm leading-relaxed text-[#526071]">{demoText.pdfBlockedDesc}</p>
            </div>
          ) : (
            <ChunkImportForm
              subjectTitleRo={selectedSubject.titleRo}
              grade={selectedGrade}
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
              onUpdateChunksBatch={handleUpdateChunksBatch}
              onOpenChunksTab={() => setTab('chunks')}
            />
          )
        )}

        {tab === 'chunks' && (
          isDemoMode ? (
            <div className="space-y-3 rounded-2xl border border-[#E2E6EC] bg-white p-6">
              <p className="text-xs font-medium text-[#6E7C8E]">{demoText.readOnlyNotice}</p>
              {selectedChunks.length === 0 ? (
                <p className="text-sm text-[#526071]">{demoText.pdfBlockedDesc}</p>
              ) : (
                <ul className="divide-y divide-[#E2E6EC]">
                  {groupChunksByTopic(selectedChunks, uiLang).map((group) => (
                    <li key={group.key} className="space-y-2 py-4 first:pt-1 last:pb-1">
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#141923]">
                          {group.title}
                        </p>
                        <p className="text-xs font-medium text-[#6E7C8E] tabular-nums">
                          {group.chapter ? `${group.chapter} · ` : ''}
                          {group.pageRangeLabel}
                          {group.parts.length > 1
                            ? ` · ${group.parts.length} ${uiLang === 'ru' ? 'ч.' : 'p.'}`
                            : ''}
                        </p>
                      </div>
                      <p className="line-clamp-3 text-sm leading-relaxed text-[#526071]">
                        {group.chunks[0]?.text}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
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
          )
        )}

        {tab === 'metadata' && (
          isDemoMode ? (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-2">
              <p className="font-editorial text-lg font-semibold text-[#141923]">
                {selectedTextbook?.title ?? resolveSubjectTitle(selectedSubject.id, uiLang, ownerUid)}
              </p>
              <p className="text-xs text-[#6E7C8E]">{demoText.readOnlyNotice}</p>
            </div>
          ) : (
            <TextbookMetadataForm
              subjectId={selectedSubject.id}
              subjects={subjects}
              ownerUid={ownerUid}
              defaultGrade={selectedGrade}
              uiLang={uiLang}
              existing={selectedTextbook}
              busy={busy}
              onChangeSubject={(nextSubjectId) => {
                setSelectedSubjectId(nextSubjectId);
                setFeedback(null);
                setError(null);
              }}
              onSave={handleSaveMetadata}
            />
          )
        )}
      </div>
    </div>
  );
}
