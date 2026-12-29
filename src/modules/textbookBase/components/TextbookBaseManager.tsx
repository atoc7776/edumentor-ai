import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  BookPlus,
  ChevronDown,
  ChevronRight,
  FileUp,
  FolderOpen,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { isFirebaseConfigured, type ParentAuthUser } from '@/src/modules/auth';
import type { StudentProfile } from '@/src/modules/profiles';
import { DEMO_CHUNKS, DEMO_TEXTBOOKS } from '@/src/shared/demoData';
import { UI_TEXT, formatGradeLabel, formatGradeShort, interpolate } from '@/src/shared/i18n';
import {
  GRADE_LEVELS,
  clampGradeLevel,
  resolveStudentLanguage,
  type GradeLevel,
  type StudentLanguage,
  type SubjectId,
  type UiLanguage,
} from '@/src/shared/types';
import {
  addTextbookChunksBatch,
  archiveTextbooksForGrade,
  assignTextbookToStudent,
  deleteTextbookAndChunks,
  deleteTextbooksForGrade,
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
  setTextbookArchived,
  syncPendingDraftChunksToCloud,
  updateTextbookChunk,
  updateTextbookChunksBatch,
  type AddBatchResult,
  type PendingImportDraft,
} from '../repository';
import { TEXTBOOK_FILE_ACCEPT, isSupportedTextbookFile } from '../markdownExtractor';
import { addCustomSubject, listSubjects, resolveSubjectTitle } from '../service';
import { groupChunksByTopic } from '../topicGrouper';
import type {
  ChunkDraft,
  TextbookChunkRecord,
  TextbookMetadataInput,
  TextbookRecord,
} from '../types';
import { AddManualChapterModal } from './AddManualChapterModal';
import { ChunkImportForm } from './ChunkImportForm';
import { TextbookChunksList } from './TextbookChunksList';
import { TextbookMetadataForm } from './TextbookMetadataForm';

interface TextbookBaseManagerProps {
  parentUser: ParentAuthUser | null;
  profiles?: StudentProfile[];
  selectedProfileId?: string | null;
  onSelectProfileId?: (profileId: string | null) => void;
  defaultGrade?: GradeLevel;
  uiLang: UiLanguage;
  isDemoMode?: boolean;
  onOpenParentAuth?: () => void;
  onSubjectsChanged?: () => void;
}

type ManagerTab = 'import' | 'chunks' | 'metadata';

export function TextbookBaseManager({
  parentUser,
  profiles = [],
  selectedProfileId,
  onSelectProfileId,
  defaultGrade = 6,
  uiLang,
  isDemoMode = false,
  onOpenParentAuth,
  onSubjectsChanged,
}: TextbookBaseManagerProps) {
  const t = UI_TEXT[uiLang].textbookManager;
  const sText = UI_TEXT[uiLang].settings;
  const cText = UI_TEXT[uiLang].common;
  const demoText = UI_TEXT[uiLang].demo;
  const ownerUid = parentUser?.uid ?? null;
  const canSyncCloud = Boolean(!isDemoMode && isFirebaseConfigured && parentUser?.emailVerified);

  const [localSubjectsTick, setLocalSubjectsTick] = useState(0);
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [customRu, setCustomRu] = useState('');
  const [customRo, setCustomRo] = useState('');
  void localSubjectsTick;
  const subjects = isDemoMode ? listSubjects(null) : listSubjects(ownerUid);
  const quickPdfInputRef = useRef<HTMLInputElement | null>(null);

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

  const activeProfile =
    (selectedProfileId ? profiles.find((p) => p.id === selectedProfileId) : null) ??
    profiles[0] ??
    null;

  // Целевые параметры для нового учебника (автоматически подставляются из выбранного ребёнка, но можно менять до сохранения)
  const [targetStudentId, setTargetStudentId] = useState<string>(activeProfile?.id ?? '');
  const [targetGrade, setTargetGrade] = useState<GradeLevel>(
    isDemoMode ? 6 : clampGradeLevel(activeProfile?.grade ?? defaultGrade, 6),
  );
  const [targetLanguage, setTargetLanguage] = useState<StudentLanguage>(
    resolveStudentLanguage(activeProfile?.language, uiLang),
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<SubjectId>('istorie');
  const [gradeViewFilter, setGradeViewFilter] = useState<'student_grade' | 'all'>('all');

  // Текущая открытая «папка» учебника (null = создаём новую книгу при импорте)
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [tab, setTab] = useState<ManagerTab>(isDemoMode ? 'chunks' : 'import');
  const [incomingPdf, setIncomingPdf] = useState<{ subjectId: SubjectId; file: File } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<PendingImportDraft | null>(() =>
    isDemoMode ? null : getPendingImportDraft(ownerUid),
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Подтверждение удаления одного учебника и массовой очистки по классу
  const [deleteBookTarget, setDeleteBookTarget] = useState<TextbookRecord | null>(null);
  const [manualChapterBook, setManualChapterBook] = useState<TextbookRecord | null>(null);
  const [bulkCleanupOpen, setBulkCleanupOpen] = useState(false);
  const [bulkCleanupGrade, setBulkCleanupGrade] = useState<GradeLevel>(
    activeProfile && activeProfile.grade > 1 ? ((activeProfile.grade - 1) as GradeLevel) : 6,
  );
  const [bulkCleanupMode, setBulkCleanupMode] = useState<'delete' | 'archive'>('delete');
  const [showArchiveBlock, setShowArchiveBlock] = useState(false);
  const [showLegacyBlock, setShowLegacyBlock] = useState(false);

  // При переключении профиля ребёнка автоматически подставляем его класс и язык
  useEffect(() => {
    if (isDemoMode || !activeProfile) return;
    setTargetStudentId(activeProfile.id);
    setTargetGrade(clampGradeLevel(activeProfile.grade, 6));
    setTargetLanguage(resolveStudentLanguage(activeProfile.language, uiLang));
    if (activeProfile.grade > 1) {
      setBulkCleanupGrade((activeProfile.grade - 1) as GradeLevel);
    }
    setActiveBookId(null);
  }, [activeProfile?.id, activeProfile?.grade, activeProfile?.language, isDemoMode]);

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
          ? `Синхронизация завершена: учебников ${cloudBooks.length}, частей ${cloudChunks.length}.`
          : `Sincronizare finalizată: ${cloudBooks.length} manuale, ${cloudChunks.length} părți.`,
      );
    } catch {
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setError(
        offline
          ? uiLang === 'ru'
            ? 'Нет подключения к интернету. Показаны сохранённые локально данные.'
            : 'Nu există conexiune la internet. Sunt afișate datele salvate local.'
          : uiLang === 'ru'
            ? 'Не удалось загрузить учебную базу из Firestore. Проверьте подтверждение email и правила.'
            : 'Nu s-a putut încărca baza de manuale din Firestore. Verifică emailul și regulile.',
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

  // Разделение учебников: (1) активные книги выбранного ребёнка, (2) архив этого ребёнка, (3) старые без привязки
  const activeBooks = useMemo(() => {
    if (isDemoMode) return textbooks;
    return textbooks.filter((tb) => {
      if (!tb.studentId || tb.archived) return false;
      if (targetStudentId && tb.studentId !== targetStudentId) return false;
      if (gradeViewFilter === 'student_grade' && activeProfile) {
        return clampGradeLevel(tb.grade, 6) === activeProfile.grade;
      }
      return true;
    });
  }, [isDemoMode, textbooks, targetStudentId, gradeViewFilter, activeProfile]);

  const archivedBooksForChild = useMemo(() => {
    if (isDemoMode) return [];
    return textbooks.filter(
      (tb) => Boolean(tb.studentId) && Boolean(tb.archived) && (!targetStudentId || tb.studentId === targetStudentId),
    );
  }, [isDemoMode, textbooks, targetStudentId]);

  const legacyUnboundBooks = useMemo(() => {
    if (isDemoMode) return [];
    return textbooks.filter((tb) => !tb.studentId);
  }, [isDemoMode, textbooks]);

  const selectedBook = useMemo(
    () => (activeBookId ? textbooks.find((b) => b.id === activeBookId) ?? null : null),
    [activeBookId, textbooks],
  );

  // В демо-режиме автоматически открываем первую книгу
  useEffect(() => {
    if (isDemoMode && !activeBookId && activeBooks.length > 0) {
      setActiveBookId(activeBooks[0].id);
    }
  }, [isDemoMode, activeBookId, activeBooks]);

  const selectedSubject =
    subjects.find((s) => s.id === (selectedBook?.subjectId ?? selectedSubjectId)) ?? subjects[0];

  const selectedChunks = useMemo(
    () =>
      selectedBook
        ? chunks
            .filter((item) => item.textbookId === selectedBook.id)
            .sort((a, b) => (a.page !== b.page ? a.page - b.page : a.chunkIndex - b.chunkIndex))
        : [],
    [chunks, selectedBook],
  );

  const countTopicsAndPages = useCallback(
    (bookId: string) => {
      const bookChunks = chunks.filter((c) => c.textbookId === bookId);
      const topics = groupChunksByTopic(bookChunks, uiLang);
      const pages = bookChunks.map((c) => c.page);
      const minPage = pages.length > 0 ? Math.min(...pages) : 0;
      const maxPage = pages.length > 0 ? Math.max(...pages) : 0;
      return {
        partsCount: bookChunks.length,
        topicsCount: topics.length,
        pageSpan:
          pages.length > 0 ? (minPage === maxPage ? `${minPage}` : `${minPage}–${maxPage}`) : '—',
      };
    },
    [chunks, uiLang],
  );

  const bulkCleanupTargetBooks = useMemo(() => {
    if (isDemoMode) return [];
    return textbooks.filter(
      (tb) =>
        clampGradeLevel(tb.grade, 6) === bulkCleanupGrade &&
        (!targetStudentId || !tb.studentId || tb.studentId === targetStudentId),
    );
  }, [isDemoMode, textbooks, bulkCleanupGrade, targetStudentId]);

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

  const handleStartNewBookUpload = (file: File | null) => {
    if (isDemoMode || !parentUser || !file) return;
    if (!isSupportedTextbookFile(file)) {
      setError(
        uiLang === 'ru'
          ? 'Выберите файл формата .pdf, .json, .md или .txt.'
          : 'Selectează un fișier .pdf, .json, .md sau .txt.',
      );
      return;
    }
    setError(null);
    setFeedback(null);
    setActiveBookId(null); // Всегда создаём отдельную новую книгу при новой загрузке
    setTab('import');
    setIncomingPdf({ subjectId: selectedSubjectId, file });
  };

  const handleSaveMetadata = async (input: TextbookMetadataInput) => {
    if (isDemoMode || !parentUser) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const boundStudentId = input.studentId || targetStudentId || activeProfile?.id || undefined;
      const { record, synced } = await saveTextbookMetadata(
        { ...input, studentId: boundStudentId },
        {
          existing: selectedBook,
          parentUid: parentUser.uid,
          syncCloud: canSyncCloud,
        },
      );
      reloadOwnerCache();
      setActiveBookId(record.id);
      setSelectedSubjectId(record.subjectId);
      setTargetGrade(record.grade);
      setTargetLanguage(record.language);
      setFeedback(
        synced
          ? uiLang === 'ru'
            ? `Учебник «${record.title}» (${formatGradeLabel(record.grade, uiLang)}, ${record.language.toUpperCase()}) сохранён в Firestore.`
            : `Manualul „${record.title}” (${formatGradeLabel(record.grade, uiLang)}, ${record.language.toUpperCase()}) a fost salvat în Firestore.`
          : uiLang === 'ru'
            ? `Учебник «${record.title}» сохранён локально.`
            : `Manualul „${record.title}” a fost salvat local.`,
      );
      if (!selectedBook) setTab('import');
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка сохранения метаданных учебника. Проверьте интернет и правила.'
          : 'Eroare la salvarea metadatelor manualului.',
      );
    } finally {
      setBusy(false);
    }
  };

  const resolveImportedSubjectId = useCallback(
    (rawSubject?: string): SubjectId => {
      if (!rawSubject || !rawSubject.trim()) return selectedSubjectId;
      const needle = rawSubject.trim().toLowerCase();
      const matched = subjects.find(
        (s) =>
          s.id.toLowerCase() === needle ||
          s.titleRo.toLowerCase() === needle ||
          s.titleRu.toLowerCase() === needle ||
          s.titleRo.toLowerCase().includes(needle) ||
          s.titleRu.toLowerCase().includes(needle),
      );
      return matched?.id ?? selectedSubjectId;
    },
    [selectedSubjectId, subjects],
  );

  const handleCommitChunks = async (
    drafts: ChunkDraft[],
    quickTextbookMeta?: {
      title: string;
      year: number;
      subject?: string;
      grade?: number;
      lang?: StudentLanguage;
    },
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
      let targetTextbook = selectedBook;
      if (!targetTextbook) {
        if (!quickTextbookMeta) {
          setError(
            uiLang === 'ru'
              ? 'Сначала выберите или создайте учебник.'
              : 'Selectează sau creează mai întâi manualul.',
          );
          return null;
        }
        const boundStudentId = targetStudentId || activeProfile?.id || undefined;
        if (!boundStudentId && profiles.length > 0) {
          setError(
            uiLang === 'ru'
              ? 'Выберите профиль ребёнка, чтобы привязать учебник.'
              : 'Selectează profilul copilului pentru a lega manualul.',
          );
          return null;
        }
        const resolvedSubjectId = resolveImportedSubjectId(quickTextbookMeta.subject);
        const resolvedGrade =
          typeof quickTextbookMeta.grade === 'number'
            ? clampGradeLevel(quickTextbookMeta.grade, targetGrade)
            : targetGrade;
        const resolvedLang: StudentLanguage =
          quickTextbookMeta.lang === 'ru' || quickTextbookMeta.lang === 'ro'
            ? quickTextbookMeta.lang
            : targetLanguage;

        const { record } = await saveTextbookMetadata(
          {
            subjectId: resolvedSubjectId,
            studentId: boundStudentId,
            archived: false,
            title: quickTextbookMeta.title,
            authors: '',
            publisher: '',
            year: quickTextbookMeta.year,
            grade: resolvedGrade,
            language: resolvedLang,
          },
          {
            existing: null,
            parentUid: parentUser.uid,
            syncCloud: canSyncCloud,
          },
        );
        targetTextbook = record;
        setActiveBookId(record.id);
        setSelectedSubjectId(resolvedSubjectId);
        setTargetGrade(resolvedGrade);
        setTargetLanguage(resolvedLang);
        reloadOwnerCache();
      }

      const result = await addTextbookChunksBatch(targetTextbook.id, drafts, {
        parentUid: parentUser.uid,
        syncCloud: canSyncCloud,
        onProgress: commitOptions?.onProgress,
      });
      reloadOwnerCache();

      if (result.partialError) {
        setError(
          uiLang === 'ru'
            ? `Связь с Firestore прервалась: в облаке ${result.cloudCommittedCount} из ${result.saved.length}. Оставшиеся ${result.unsyncedIds.length} сохранены в локальном черновике.`
            : `Conexiunea cu Firestore s-a întrerupt: în cloud ${result.cloudCommittedCount} din ${result.saved.length}. Restul de ${result.unsyncedIds.length} sunt păstrate local ca ciornă.`,
        );
      } else if (!commitOptions?.silentFeedback) {
        const dupNoteParts: string[] = [];
        if ((result.removedDuplicateParagraphsCount ?? 0) > 0) {
          dupNoteParts.push(
            uiLang === 'ru'
              ? `удалено дублей абзацев: ${result.removedDuplicateParagraphsCount}`
              : `paragrafe duplicate eliminate: ${result.removedDuplicateParagraphsCount}`,
          );
        }
        if ((result.skippedDuplicateChunksCount ?? 0) > 0) {
          dupNoteParts.push(
            uiLang === 'ru'
              ? `пропущено дублей частей: ${result.skippedDuplicateChunksCount}`
              : `părți duplicate sărite: ${result.skippedDuplicateChunksCount}`,
          );
        }
        const dupSuffix = dupNoteParts.length > 0 ? ` (${dupNoteParts.join(', ')})` : '';
        if (result.saved.length === 0 && (result.skippedDuplicateChunksCount ?? 0) > 0) {
          setFeedback(
            uiLang === 'ru'
              ? 'Эти фрагменты уже сохранены в учебнике — точные дубли пропущены.'
              : 'Aceste fragmente există deja în manual — dublurile exacte au fost sărite.',
          );
        } else {
          setFeedback(
            result.synced
              ? uiLang === 'ru'
                ? `Сохранено в Firestore: ${result.saved.length} частей.${dupSuffix}`
                : `Salvate în Firestore: ${result.saved.length} părți.${dupSuffix}`
              : uiLang === 'ru'
                ? `Сохранено локально: ${result.saved.length} частей.${dupSuffix}`
                : `Salvate local: ${result.saved.length} părți.${dupSuffix}`,
          );
        }
      }
      if (!commitOptions?.skipTabSwitch && !result.partialError) {
        setTab('chunks');
      }
      return result;
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка записи фрагментов в Firestore. Данные сохранены локально.'
          : 'Eroare la scrierea fragmentelor în Firestore. Datele sunt salvate local.',
      );
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleSaveManualChapter = async (
    bookId: string,
    drafts: ChunkDraft[],
  ): Promise<AddBatchResult | null> => {
    if (isDemoMode || !parentUser) return null;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await addTextbookChunksBatch(bookId, drafts, {
        parentUid: parentUser.uid,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setActiveBookId(bookId);
      setTab('chunks');

      if (result.partialError) {
        setError(
          uiLang === 'ru'
            ? `Глава сохранена локально (${result.saved.length} ч.), но связь с Firestore прервалась.`
            : `Capitolul a fost salvat local (${result.saved.length} p.), dar conexiunea cu Firestore s-a întrerupt.`,
        );
      } else if (result.saved.length === 0 && (result.skippedDuplicateChunksCount ?? 0) > 0) {
        setFeedback(
          uiLang === 'ru'
            ? 'Эта глава с таким же текстом уже есть в учебнике — дубликат пропущен.'
            : 'Acest capitol cu același text există deja în manual — dublura a fost sărită.',
        );
      } else {
        const dupParts: string[] = [];
        if ((result.removedDuplicateParagraphsCount ?? 0) > 0) {
          dupParts.push(
            uiLang === 'ru'
              ? `удалено дублей абзацев: ${result.removedDuplicateParagraphsCount}`
              : `paragrafe duplicate eliminate: ${result.removedDuplicateParagraphsCount}`,
          );
        }
        if ((result.skippedDuplicateChunksCount ?? 0) > 0) {
          dupParts.push(
            uiLang === 'ru'
              ? `пропущено дублей: ${result.skippedDuplicateChunksCount}`
              : `dubluri sărite: ${result.skippedDuplicateChunksCount}`,
          );
        }
        const suffix = dupParts.length > 0 ? ` (${dupParts.join(', ')})` : '';
        const chapterName = drafts[0]?.topic ?? '';
        setFeedback(
          uiLang === 'ru'
            ? `Глава «${chapterName}» добавлена${result.synced ? ' в Firestore' : ' локально'}.${suffix}`
            : `Capitolul „${chapterName}” a fost adăugat${result.synced ? ' în Firestore' : ' local'}.${suffix}`,
        );
      }
      return result;
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка сохранения главы. Данные сохранены локально.'
          : 'Eroare la salvarea capitolului. Datele sunt păstrate local.',
      );
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteBook = async (book: TextbookRecord) => {
    if (isDemoMode || !parentUser || busy) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const { deletedChunksCount, synced } = await deleteTextbookAndChunks(book.id, {
        parentUid: parentUser.uid,
        syncCloud: canSyncCloud,
      });
      if (activeBookId === book.id) {
        setActiveBookId(null);
      }
      setDeleteBookTarget(null);
      reloadOwnerCache();
      setFeedback(
        uiLang === 'ru'
          ? `Учебник «${book.title}» удалён (частей: ${deletedChunksCount}${synced ? ', из Firestore' : ', локально'}). Статистика тестов сохранена.`
          : `Manualul „${book.title}” a fost șters (părți: ${deletedChunksCount}${synced ? ', din Firestore' : ', local'}). Statistica testelor s-a păstrat.`,
      );
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Не удалось полностью удалить учебник. Проверьте интернет и попробуйте снова.'
          : 'Nu s-a putut șterge complet manualul. Verifică rețeaua și încearcă din nou.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleArchiveBook = async (book: TextbookRecord, archived: boolean) => {
    if (isDemoMode || !parentUser || busy) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await setTextbookArchived(book.id, archived, {
        parentUid: parentUser.uid,
        syncCloud: canSyncCloud,
      });
      if (archived && activeBookId === book.id) {
        setActiveBookId(null);
      }
      reloadOwnerCache();
      setFeedback(
        archived
          ? uiLang === 'ru'
            ? `Учебник «${book.title}» перенесён в архив (скрыт у ученика, статистика сохранена).`
            : `Manualul „${book.title}” a fost mutat în arhivă.`
          : uiLang === 'ru'
            ? `Учебник «${book.title}» возвращён в активные.`
            : `Manualul „${book.title}” a fost restaurat.`,
      );
    } catch {
      setError(
        uiLang === 'ru' ? 'Ошибка изменения статуса архива.' : 'Eroare la actualizarea arhivei.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAssignLegacyBook = async (book: TextbookRecord, studentId: string) => {
    if (isDemoMode || !parentUser || busy) return;
    const student = profiles.find((p) => p.id === studentId);
    if (!student) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await assignTextbookToStudent(book.id, student.id, book.grade, book.language, {
        parentUid: parentUser.uid,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        uiLang === 'ru'
          ? `Учебник «${book.title}» привязан к профилю «${student.displayName}».`
          : `Manualul „${book.title}” a fost legat de profilul „${student.displayName}”.`,
      );
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Не удалось привязать архивный учебник.'
          : 'Nu s-a putut atribui manualul din arhivă.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRunBulkCleanup = async () => {
    if (isDemoMode || !parentUser || busy) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      if (bulkCleanupMode === 'archive') {
        const res = await archiveTextbooksForGrade(
          parentUser.uid,
          bulkCleanupGrade,
          targetStudentId || undefined,
          { syncCloud: canSyncCloud },
        );
        setBulkCleanupOpen(false);
        reloadOwnerCache();
        setFeedback(
          uiLang === 'ru'
            ? `В архив перенесено учебников за ${formatGradeLabel(bulkCleanupGrade, uiLang)}: ${res.archivedCount}. Статистика сохранена.`
            : `Manuale arhivate pentru ${formatGradeLabel(bulkCleanupGrade, uiLang)}: ${res.archivedCount}. Statistica se păstrează.`,
        );
      } else {
        const res = await deleteTextbooksForGrade(parentUser.uid, bulkCleanupGrade, {
          studentId: targetStudentId || undefined,
          includeArchived: true,
          syncCloud: canSyncCloud,
        });
        if (selectedBook && clampGradeLevel(selectedBook.grade, 6) === bulkCleanupGrade) {
          setActiveBookId(null);
        }
        setBulkCleanupOpen(false);
        reloadOwnerCache();
        setFeedback(
          uiLang === 'ru'
            ? `Удалено учебников за ${formatGradeLabel(bulkCleanupGrade, uiLang)}: ${res.deletedBooksCount} (частей: ${res.deletedChunksCount}). Многолетняя статистика сохранена.`
            : `Manuale șterse pentru ${formatGradeLabel(bulkCleanupGrade, uiLang)}: ${res.deletedBooksCount} (părți: ${res.deletedChunksCount}). Statistica multianuală s-a păstrat.`,
        );
      }
    } catch {
      setError(
        uiLang === 'ru'
          ? 'Ошибка массовой очистки. Проверьте сеть и попробуйте снова.'
          : 'Eroare la curățarea în lot. Verifică rețeaua și încearcă din nou.',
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
            ? `Догружено: ${syncedCount}. Осталось локально: ${remainingCount}.`
            : `Sincronizate: ${syncedCount}. Rămase local: ${remainingCount}.`,
        );
      }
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
    try {
      await updateTextbookChunk(chunk, patch, { parentUid: parentUser.uid, syncCloud: canSyncCloud });
      reloadOwnerCache();
      setFeedback(uiLang === 'ru' ? 'Фрагмент обновлён.' : 'Fragment actualizat.');
    } catch {
      setError(uiLang === 'ru' ? 'Ошибка обновления.' : 'Eroare la actualizare.');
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
    try {
      const { updatedRecords } = await updateTextbookChunksBatch(updates, {
        parentUid: parentUser.uid,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        uiLang === 'ru'
          ? `Обновлено частей: ${updatedRecords.length}.`
          : `Părți actualizate: ${updatedRecords.length}.`,
      );
    } catch {
      setError(uiLang === 'ru' ? 'Ошибка пакетного обновления.' : 'Eroare la actualizare în lot.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChunk = async (chunkId: string) => {
    if (isDemoMode || !parentUser) return;
    setBusy(true);
    setError(null);
    try {
      await removeTextbookChunk(chunkId, { parentUid: parentUser.uid, syncCloud: canSyncCloud });
      reloadOwnerCache();
      setFeedback(uiLang === 'ru' ? 'Часть удалена.' : 'Partea a fost ștearsă.');
    } catch {
      setError(uiLang === 'ru' ? 'Ошибка удаления.' : 'Eroare la ștergere.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChunksBatch = async (chunkIds: string[]) => {
    if (isDemoMode || !parentUser || chunkIds.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const { deletedCount } = await removeTextbookChunksBatch(chunkIds, {
        parentUid: parentUser.uid,
        syncCloud: canSyncCloud,
      });
      reloadOwnerCache();
      setFeedback(
        uiLang === 'ru' ? `Удалено частей: ${deletedCount}.` : `Părți șterse: ${deletedCount}.`,
      );
    } catch {
      setError(uiLang === 'ru' ? 'Ошибка массового удаления.' : 'Eroare la ștergere multiplă.');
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

      {/* Выбор ребёнка + параметры новой загрузки (автоподстановка с возможностью изменения) */}
      <div className="space-y-4 rounded-2xl border border-[#E2E6EC] bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-[#141923]">
              {uiLang === 'ru'
                ? 'Параметры учебника и привязка к ребёнку'
                : 'Parametrii manualului și legătura cu copilul'}
            </h2>
            <p className="text-xs leading-relaxed text-[#526071]">
              {uiLang === 'ru'
                ? 'Каждый учебник сохраняется отдельной книгой строго для выбранного ребёнка, класса и языка.'
                : 'Fiecare manual se salvează ca o carte separată strict pentru copilul, clasa și limba aleasă.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isDemoMode && parentUser && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setBulkCleanupOpen(true)}
                className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#8C4A1C] hover:bg-[#FAF3EA] disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {uiLang === 'ru' ? 'Очистить прошлый класс' : 'Curăță clasa anterioară'}
                </span>
              </button>
            )}
            {canSyncCloud && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void syncFromCloud()}
                className="inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-3 text-xs font-medium text-[#141923] hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.refreshCloud}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_130px_110px_auto] lg:items-end">
          {profiles.length > 0 && (
            <div className="space-y-1">
              <label htmlFor="tb-student-picker" className="block text-xs font-medium text-[#526071]">
                {uiLang === 'ru' ? 'Ребёнок' : 'Copil'}
              </label>
              <select
                id="tb-student-picker"
                value={targetStudentId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setTargetStudentId(nextId);
                  onSelectProfileId?.(nextId || null);
                  const found = profiles.find((p) => p.id === nextId);
                  if (found) {
                    setTargetGrade(clampGradeLevel(found.grade, 6));
                    setTargetLanguage(resolveStudentLanguage(found.language, uiLang));
                  }
                  setActiveBookId(null);
                }}
                className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm font-medium text-[#141923] focus:border-[#1E4E68] focus:bg-white"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName} ({formatGradeShort(p.grade, uiLang)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="tb-subject-picker" className="block text-xs font-medium text-[#526071]">
              {uiLang === 'ru' ? 'Предмет' : 'Materia'}
            </label>
            <select
              id="tb-subject-picker"
              value={selectedSubjectId}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                setFeedback(null);
                setError(null);
              }}
              className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm font-medium text-[#141923] focus:border-[#1E4E68] focus:bg-white"
            >
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {resolveSubjectTitle(subject.id, uiLang, isDemoMode ? null : ownerUid)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="tb-grade-filter" className="block text-xs font-medium text-[#526071]">
              {t.gradeFilter}
            </label>
            <select
              id="tb-grade-filter"
              value={targetGrade}
              onChange={(e) => setTargetGrade(Number(e.target.value) as GradeLevel)}
              className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm font-medium text-[#141923] focus:border-[#1E4E68] focus:bg-white"
            >
              {GRADE_LEVELS.map((g) => (
                <option key={g} value={g}>
                  {formatGradeLabel(g, uiLang)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="tb-lang-picker" className="block text-xs font-medium text-[#526071]">
              {uiLang === 'ru' ? 'Язык книги' : 'Limba cărții'}
            </label>
            <select
              id="tb-lang-picker"
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value === 'ru' ? 'ru' : 'ro')}
              className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm font-medium text-[#141923] focus:border-[#1E4E68] focus:bg-white"
            >
              <option value="ro">RO</option>
              <option value="ru">RU</option>
            </select>
          </div>

          <div>
            <input
              ref={quickPdfInputRef}
              type="file"
              accept={TEXTBOOK_FILE_ACCEPT}
              className="sr-only"
              onChange={(event) => {
                const picked = event.target.files?.[0] ?? null;
                event.target.value = '';
                handleStartNewBookUpload(picked);
              }}
            />
            <button
              type="button"
              disabled={isDemoMode || !parentUser}
              onClick={() => quickPdfInputRef.current?.click()}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white transition-colors hover:bg-[#173E53] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 lg:w-auto"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              <span>
                {uiLang === 'ru'
                  ? 'Новый учебник (PDF / JSON / MD / TXT)'
                  : 'Manual nou (PDF / JSON / MD / TXT)'}
              </span>
            </button>
          </div>
        </div>

        {!isDemoMode && parentUser && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1 rounded-lg bg-[#F0F2F5] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setGradeViewFilter('all')}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  gradeViewFilter === 'all' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
                }`}
              >
                {uiLang === 'ru' ? 'Все классы ребёнка' : 'Toate clasele'}
              </button>
              {activeProfile && (
                <button
                  type="button"
                  onClick={() => setGradeViewFilter('student_grade')}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    gradeViewFilter === 'student_grade'
                      ? 'bg-white text-[#141923] shadow-sm'
                      : 'text-[#526071]'
                  }`}
                >
                  {formatGradeLabel(activeProfile.grade, uiLang)}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowAddSubject((prev) => !prev)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#1E4E68]/30 bg-[#E9F0F4] px-3 text-xs font-medium text-[#173E53] hover:bg-[#DCE7EE]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{sText.customSubjectAddBtn}</span>
            </button>
          </div>
        )}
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
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#1E4E68] px-4 text-xs font-medium text-white hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sText.customSubjectAddBtn}</span>
          </button>
        </form>
      )}

      {/* Отдельные папки-учебники выбранного ребёнка */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#141923]">
            {activeProfile
              ? uiLang === 'ru'
                ? `Учебники профиля «${activeProfile.displayName}» (${activeBooks.length})`
                : `Manualele profilului „${activeProfile.displayName}” (${activeBooks.length})`
              : uiLang === 'ru'
                ? `Загруженные учебники (${activeBooks.length})`
                : `Manuale încărcate (${activeBooks.length})`}
          </h3>
          {!isDemoMode && parentUser && selectedBook && (
            <button
              type="button"
              onClick={() => {
                setActiveBookId(null);
                setTab('import');
              }}
              className="text-xs font-medium text-[#1E4E68] hover:underline"
            >
              {uiLang === 'ru' ? '+ Добавить ещё одну книгу' : '+ Adaugă încă o carte'}
            </button>
          )}
        </div>

        {activeBooks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#CBD2DC] bg-white p-6 text-center space-y-1.5">
            <BookOpen className="mx-auto h-6 w-6 text-[#6E7C8E]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#141923]">
              {uiLang === 'ru'
                ? 'Для этого ребёнка пока нет активных учебников'
                : 'Nu există încă manuale active pentru acest copil'}
            </p>
            <p className="text-xs text-[#6E7C8E]">
              {uiLang === 'ru'
                ? 'Нажмите «Новый учебник (PDF / JSON / MD / TXT)» выше — файл обработается локально без вызовов Gemini API.'
                : 'Apasă „Manual nou (PDF / JSON / MD / TXT)” mai sus — fișierul va fi procesat local fără apeluri Gemini API.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeBooks.map((book) => {
              const stats = countTopicsAndPages(book.id);
              const isSelected = book.id === activeBookId;
              return (
                <div
                  key={book.id}
                  className={`flex h-full flex-col justify-between gap-4 rounded-2xl border p-5 transition-colors ${
                    isSelected
                      ? 'border-[#1E4E68] bg-white shadow-sm'
                      : 'border-[#E2E6EC] bg-white hover:border-[#CBD2DC]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveBookId(book.id);
                      setSelectedSubjectId(book.subjectId);
                      setTab('chunks');
                    }}
                    className="space-y-2.5 text-left"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isSelected ? 'bg-[#1E4E68] text-white' : 'bg-[#E9F0F4] text-[#1E4E68]'
                        }`}
                      >
                        <FolderOpen className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="rounded-md bg-[#F0F2F5] px-2 py-0.5 text-[11px] font-semibold text-[#526071] tabular-nums">
                        {formatGradeShort(book.grade, uiLang)} · {book.language.toUpperCase()}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <p className="text-[11px] font-medium text-[#1E4E68]">
                        {resolveSubjectTitle(book.subjectId, uiLang, isDemoMode ? null : ownerUid)}
                      </p>
                      <h4 className="line-clamp-2 font-editorial text-base font-semibold text-[#141923]">
                        {book.title}
                      </h4>
                      {(book.authors || book.year) && (
                        <p className="line-clamp-1 text-xs text-[#6E7C8E]">
                          {[book.authors, book.year].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>

                    <p className="text-xs text-[#526071] tabular-nums">
                      {uiLang === 'ru'
                        ? `Тем: ${stats.topicsCount} · частей: ${stats.partsCount} · стр. ${stats.pageSpan}`
                        : `Teme: ${stats.topicsCount} · părți: ${stats.partsCount} · pag. ${stats.pageSpan}`}
                    </p>
                  </button>

                  {!isDemoMode && parentUser && (
                    <div className="space-y-2.5 border-t border-[#E2E6EC] pt-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setManualChapterBook(book)}
                        className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#1E4E68]/30 bg-[#F4F8FA] px-3 text-xs font-medium text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] disabled:opacity-50"
                      >
                        <BookPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {uiLang === 'ru' ? 'Добавить главу вручную' : 'Adaugă capitol manual'}
                        </span>
                      </button>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBookId(book.id);
                            setSelectedSubjectId(book.subjectId);
                            setTab('chunks');
                          }}
                          className="text-xs font-medium text-[#1E4E68] hover:underline"
                        >
                          {uiLang === 'ru' ? 'Открыть темы' : 'Deschide teme'}
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            title={uiLang === 'ru' ? 'В архив' : 'Arhivează'}
                            onClick={() => void handleToggleArchiveBook(book, true)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E6EC] text-[#526071] hover:bg-[#F6F7F9] disabled:opacity-50"
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            title={uiLang === 'ru' ? 'Удалить учебник' : 'Șterge manualul'}
                            onClick={() => setDeleteBookTarget(book)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E6EC] text-[#9F2B2B] hover:bg-[#FDF2F2] disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {pendingDraft && !isDemoMode && canSyncCloud && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#E5C9A8] bg-[#FDF7F0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5 text-sm text-[#5C3409]">
            <p className="font-semibold">
              {uiLang === 'ru'
                ? `Есть локальный черновик (${pendingDraft.pendingChunkIds.length} несинхронизированных частей)`
                : `Există o ciornă locală (${pendingDraft.pendingChunkIds.length} părți nesincronizate)`}
            </p>
            <p className="text-xs leading-relaxed">
              {uiLang === 'ru'
                ? 'Текст сохранён в браузере. Нажмите кнопку, чтобы догрузить его в Firestore.'
                : 'Textul este păstrat în browser. Apasă butonul pentru a-l trimite în Firestore.'}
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

      {/* Вкладки работы с выбранной книгой или новой загрузкой */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1 w-full sm:w-fit">
            <button
              type="button"
              onClick={() => setTab('import')}
              className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === 'import' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
              }`}
            >
              {selectedBook
                ? uiLang === 'ru'
                  ? 'Добавить PDF в книгу'
                  : 'Adaugă PDF în carte'
                : t.tabImport}
            </button>
            <button
              type="button"
              disabled={!selectedBook}
              onClick={() => setTab('chunks')}
              className={`min-h-[38px] rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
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
              {selectedBook ? t.tabMetadata : uiLang === 'ru' ? 'Создать вручную' : 'Creează manual'}
            </button>
          </div>

          {selectedBook && (
            <p className="text-xs font-medium text-[#526071]">
              {uiLang === 'ru' ? 'Открыта книга:' : 'Carte deschisă:'}{' '}
              <span className="font-semibold text-[#141923]">{selectedBook.title}</span> (
              {formatGradeShort(selectedBook.grade, uiLang)} · {selectedBook.language.toUpperCase()})
            </p>
          )}
        </div>

        {tab === 'import' &&
          (isDemoMode ? (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-2">
              <p className="font-editorial text-lg font-semibold text-[#141923]">
                {demoText.pdfBlockedTitle}
              </p>
              <p className="text-sm leading-relaxed text-[#526071]">{demoText.pdfBlockedDesc}</p>
            </div>
          ) : (
            <ChunkImportForm
              subjectTitleRo={selectedSubject.titleRo}
              grade={selectedBook?.grade ?? targetGrade}
              textbook={selectedBook}
              textbookLanguage={selectedBook?.language ?? targetLanguage}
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
          ))}

        {tab === 'chunks' &&
          (isDemoMode ? (
            <div className="space-y-3 rounded-2xl border border-[#E2E6EC] bg-white p-6">
              <p className="text-xs font-medium text-[#6E7C8E]">{demoText.readOnlyNotice}</p>
              <ul className="divide-y divide-[#E2E6EC]">
                {groupChunksByTopic(selectedChunks, uiLang).map((group) => (
                  <li key={group.key} className="space-y-2 py-4 first:pt-1 last:pb-1">
                    <p className="text-sm font-semibold text-[#141923]">{group.title}</p>
                    <p className="text-xs text-[#6E7C8E]">{group.pageRangeLabel}</p>
                    <p className="line-clamp-3 text-sm text-[#526071]">{group.chunks[0]?.text}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <TextbookChunksList
              chunks={selectedChunks}
              busy={busy}
              uiLang={uiLang}
              textbookLanguage={selectedBook?.language ?? targetLanguage}
              onUpdateChunk={handleUpdateChunk}
              onUpdateChunksBatch={handleUpdateChunksBatch}
              onDeleteChunk={handleDeleteChunk}
              onDeleteChunksBatch={handleDeleteChunksBatch}
            />
          ))}

        {tab === 'metadata' &&
          (isDemoMode ? (
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-2">
              <p className="font-editorial text-lg font-semibold text-[#141923]">
                {selectedBook?.title ?? resolveSubjectTitle(selectedSubject.id, uiLang, ownerUid)}
              </p>
              <p className="text-xs text-[#6E7C8E]">{demoText.readOnlyNotice}</p>
            </div>
          ) : (
            <TextbookMetadataForm
              subjectId={selectedBook?.subjectId ?? selectedSubjectId}
              subjects={subjects}
              students={profiles.map((p) => ({
                id: p.id,
                displayName: p.displayName,
                grade: p.grade,
                language: p.language,
              }))}
              defaultStudentId={targetStudentId}
              ownerUid={ownerUid}
              defaultGrade={targetGrade}
              defaultLanguage={targetLanguage}
              uiLang={uiLang}
              existing={selectedBook}
              busy={busy}
              onChangeSubject={(nextSubjectId) => {
                setSelectedSubjectId(nextSubjectId);
                setFeedback(null);
                setError(null);
              }}
              onSave={handleSaveMetadata}
            />
          ))}
      </div>

      {/* Архив прошлых классов и старые записи без привязки к ребёнку */}
      {!isDemoMode && (archivedBooksForChild.length > 0 || legacyUnboundBooks.length > 0) && (
        <div className="space-y-3 pt-2">
          {archivedBooksForChild.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-[#E2E6EC] bg-white">
              <button
                type="button"
                onClick={() => setShowArchiveBlock((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[#FAFBFC]"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-[#526071]">
                  <Archive className="h-4 w-4 text-[#6E7C8E]" aria-hidden="true" />
                  <span>
                    {uiLang === 'ru'
                      ? `Архив прошлых классов (${archivedBooksForChild.length})`
                      : `Arhiva claselor anterioare (${archivedBooksForChild.length})`}
                  </span>
                </div>
                {showArchiveBlock ? (
                  <ChevronDown className="h-4 w-4 text-[#6E7C8E]" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-[#6E7C8E]" />
                )}
              </button>
              {showArchiveBlock && (
                <div className="divide-y divide-[#E2E6EC] border-t border-[#E2E6EC]">
                  {archivedBooksForChild.map((book) => {
                    const stats = countTopicsAndPages(book.id);
                    return (
                      <div
                        key={book.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#141923]">{book.title}</p>
                          <p className="text-[#6E7C8E]">
                            {resolveSubjectTitle(book.subjectId, uiLang, ownerUid)} ·{' '}
                            {formatGradeLabel(book.grade, uiLang)} · {book.language.toUpperCase()} ·{' '}
                            {stats.partsCount} {uiLang === 'ru' ? 'ч.' : 'p.'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleArchiveBook(book, false)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#CBD2DC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9]"
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{uiLang === 'ru' ? 'Вернуть' : 'Restaurează'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setDeleteBookTarget(book)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#9F2B2B] hover:bg-[#FDF2F2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{cText.delete}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {legacyUnboundBooks.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-[#E5C9A8] bg-[#FFFBF5]">
              <button
                type="button"
                onClick={() => setShowLegacyBlock((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-[#FAF3EA]"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-[#5C3409]">
                    {uiLang === 'ru'
                      ? `Старый архив без привязки к ребёнку (${legacyUnboundBooks.length})`
                      : `Arhivă veche fără copil atribuit (${legacyUnboundBooks.length})`}
                  </p>
                  <p className="text-xs text-[#8F4F0E]">
                    {uiLang === 'ru'
                      ? 'Скрыто от учеников: эти учебники не смешиваются с новыми загрузками.'
                      : 'Ascuns de elevi: aceste manuale nu se amestecă cu încărcările noi.'}
                  </p>
                </div>
                {showLegacyBlock ? (
                  <ChevronDown className="h-4 w-4 text-[#8F4F0E]" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-[#8F4F0E]" />
                )}
              </button>
              {showLegacyBlock && (
                <div className="divide-y divide-[#E5C9A8]/60 border-t border-[#E5C9A8]">
                  {legacyUnboundBooks.map((book) => {
                    const stats = countTopicsAndPages(book.id);
                    return (
                      <div
                        key={book.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#141923]">{book.title}</p>
                          <p className="text-[#6E7C8E]">
                            {resolveSubjectTitle(book.subjectId, uiLang, ownerUid)} ·{' '}
                            {formatGradeLabel(book.grade, uiLang)} · {book.language.toUpperCase()} ·{' '}
                            {stats.partsCount} {uiLang === 'ru' ? 'ч.' : 'p.'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {profiles.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAssignLegacyBook(book, st.id)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#1E4E68]/30 bg-white px-2.5 text-xs font-medium text-[#1E4E68] hover:bg-[#E9F0F4]"
                            >
                              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{st.displayName}</span>
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setDeleteBookTarget(book)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2E6EC] bg-white px-2.5 text-xs font-medium text-[#9F2B2B] hover:bg-[#FDF2F2]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{cText.delete}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Модальное окно подтверждения удаления одного учебника */}
      {deleteBookTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141923]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-editorial text-lg font-semibold text-[#141923]">
                {uiLang === 'ru' ? 'Удалить учебник?' : 'Ștergi manualul?'}
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteBookTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6E7C8E] hover:bg-[#F0F2F5]"
                aria-label={cText.cancel}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#526071]">
              {uiLang === 'ru'
                ? `Учебник «${deleteBookTarget.title}» (${formatGradeLabel(deleteBookTarget.grade, uiLang)}), все его темы, фрагменты и черновики будут удалены. Краткая статистика пройденных тестов сохранится.`
                : `Manualul „${deleteBookTarget.title}” (${formatGradeLabel(deleteBookTarget.grade, uiLang)}), toate temele, fragmentele și ciornele vor fi șterse. Statistica testelor se păstrează.`}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDeleteBookTarget(null)}
                className="min-h-[40px] rounded-xl border border-[#E2E6EC] bg-white px-4 text-xs font-medium text-[#526071]"
              >
                {cText.cancel}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteBook(deleteBookTarget)}
                className="min-h-[40px] rounded-xl bg-[#9F2B2B] px-4 text-xs font-semibold text-white hover:bg-[#822121] disabled:opacity-50"
              >
                {busy
                  ? cText.loading
                  : uiLang === 'ru'
                    ? 'Удалить учебник'
                    : 'Șterge manualul'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модальное окно массовой очистки / архивации по классу */}
      {bulkCleanupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141923]/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-editorial text-lg font-semibold text-[#141923]">
                {uiLang === 'ru'
                  ? 'Очистка учебников за прошлый класс'
                  : 'Curățarea manualelor din clasa anterioară'}
              </h3>
              <button
                type="button"
                disabled={busy}
                onClick={() => setBulkCleanupOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6E7C8E] hover:bg-[#F0F2F5]"
                aria-label={cText.cancel}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="bulk-grade-select" className="block text-xs font-medium text-[#526071]">
                  {uiLang === 'ru' ? 'Выберите класс для очистки' : 'Alege clasa de curățat'}
                </label>
                <select
                  id="bulk-grade-select"
                  value={bulkCleanupGrade}
                  onChange={(e) => setBulkCleanupGrade(Number(e.target.value) as GradeLevel)}
                  className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923]"
                >
                  {GRADE_LEVELS.map((g) => (
                    <option key={g} value={g}>
                      {formatGradeLabel(g, uiLang)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 text-xs text-[#526071]">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E2E6EC] p-3">
                  <input
                    type="radio"
                    name="bulkCleanupMode"
                    checked={bulkCleanupMode === 'archive'}
                    onChange={() => setBulkCleanupMode('archive')}
                    className="mt-0.5 accent-[#1E4E68]"
                  />
                  <span>
                    <strong className="text-[#141923]">
                      {uiLang === 'ru' ? 'Отправить в архив' : 'Mută în arhivă'}
                    </strong>
                    <br />
                    {uiLang === 'ru'
                      ? 'Скроет учебники у ученика, но оставит в архиве родителя.'
                      : 'Ascunde manualele de elev, păstrându-le în arhiva părintelui.'}
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E2E6EC] p-3">
                  <input
                    type="radio"
                    name="bulkCleanupMode"
                    checked={bulkCleanupMode === 'delete'}
                    onChange={() => setBulkCleanupMode('delete')}
                    className="mt-0.5 accent-[#9F2B2B]"
                  />
                  <span>
                    <strong className="text-[#9F2B2B]">
                      {uiLang === 'ru' ? 'Удалить полностью' : 'Șterge definitiv'}
                    </strong>
                    <br />
                    {uiLang === 'ru'
                      ? 'Освободит место (удалит PDF-фрагменты). Статистика тестов сохранится!'
                      : 'Eliberează spațiul (șterge fragmentele PDF). Statistica testelor se păstrează!'}
                  </span>
                </label>
              </div>

              <p className="rounded-xl bg-[#F6F7F9] px-3.5 py-2.5 text-xs text-[#526071]">
                {uiLang === 'ru'
                  ? `Будет затронуто учебников за ${formatGradeLabel(bulkCleanupGrade, uiLang)}: ${bulkCleanupTargetBooks.length}.`
                  : `Manuale afectate pentru ${formatGradeLabel(bulkCleanupGrade, uiLang)}: ${bulkCleanupTargetBooks.length}.`}
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setBulkCleanupOpen(false)}
                className="min-h-[40px] rounded-xl border border-[#E2E6EC] bg-white px-4 text-xs font-medium text-[#526071]"
              >
                {cText.cancel}
              </button>
              <button
                type="button"
                disabled={busy || bulkCleanupTargetBooks.length === 0}
                onClick={() => void handleRunBulkCleanup()}
                className={`min-h-[40px] rounded-xl px-4 text-xs font-semibold text-white disabled:opacity-45 ${
                  bulkCleanupMode === 'delete'
                    ? 'bg-[#9F2B2B] hover:bg-[#822121]'
                    : 'bg-[#1E4E68] hover:bg-[#173E53]'
                }`}
              >
                {busy
                  ? cText.loading
                  : bulkCleanupMode === 'delete'
                    ? uiLang === 'ru'
                      ? 'Удалить старые учебники'
                      : 'Șterge manualele vechi'
                    : uiLang === 'ru'
                      ? 'Отправить в архив'
                      : 'Mută în arhivă'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Модальное окно ручного добавления главы в учебник */}
      {manualChapterBook && (
        <AddManualChapterModal
          book={manualChapterBook}
          uiLang={uiLang}
          busy={busy}
          onClose={() => setManualChapterBook(null)}
          onSaveChapter={handleSaveManualChapter}
        />
      )}
    </div>
  );
}
