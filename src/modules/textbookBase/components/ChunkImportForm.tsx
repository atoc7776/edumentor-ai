import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  Loader2,
  Pencil,
  Scissors,
  SlidersHorizontal,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { UI_TEXT, formatGradeLabel, interpolate } from '@/src/shared/i18n';
import type { GradeLevel, StudentLanguage, UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { cleanChunkTextLocally } from '../cleanApi';
import {
  analyzeChunkQuality,
  buildTextbookChunksFromRawText,
  countWords,
} from '../chunker';
import {
  TEXTBOOK_FILE_ACCEPT,
  extractTextbookFromMarkdownOrText,
  getTextbookFileKind,
  isSupportedTextbookFile,
  stripTextbookFileExtension,
  type TextbookFileKind,
} from '../markdownExtractor';
import { countBrokenGlyphs, extractTextFromPdfFile, normalizeExtractedText } from '../pdfExtractor';
import type { AddBatchResult } from '../repository';
import { buildTopicAwareChunksFromPages, countUniqueTopicLabels } from '../topicGrouper';
import type { ChunkDraft, TextbookChunkRecord, TextbookRecord } from '../types';

interface ChunkImportFormProps {
  subjectTitleRo: string;
  grade?: GradeLevel;
  textbook: TextbookRecord | null;
  textbookLanguage?: StudentLanguage;
  uiLang?: UiLanguage;
  incomingPdfFile?: File | null;
  onIncomingPdfConsumed?: () => void;
  canSyncCloud: boolean;
  busy: boolean;
  onCommitChunks: (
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
  ) => Promise<AddBatchResult | null>;
  onUpdateChunksBatch?: (
    updates: Array<{
      chunk: TextbookChunkRecord;
      patch: { text: string; needsReview: boolean };
    }>,
  ) => Promise<void>;
  onOpenChunksTab?: () => void;
}

interface PreviewDraftItem {
  id: string;
  draft: ChunkDraft;
  selected: boolean;
  reviewed: boolean;
}

type ImportMode = 'pdf' | 'text';
type PipelineStage = 'reading' | 'cleaning' | 'saving';

interface PipelineProgress {
  stage: PipelineStage;
  percent: number;
  detail: string;
}

interface QuickImportSummary {
  fileName: string;
  textbookTitle: string;
  pagesRead: number;
  totalPages: number;
  savedCount: number;
  cloudCommittedCount: number;
  unsyncedDraftCount: number;
  topicsDetected: number;
  synced: boolean;
  multiColPages: number;
  skippedPages: number;
  flaggedCount: number;
  removedDuplicatesCount: number;
  skippedDuplicatesCount: number;
  cleanedArtifactsCount: number;
  fileKind: TextbookFileKind;
}

const SAVE_WAVE_SIZE = 25;

function createPreviewItems(drafts: ChunkDraft[]): PreviewDraftItem[] {
  const stamp = Date.now();
  return drafts.map((draft, idx) => ({
    id: `prev_${stamp}_${idx}_${draft.page}`,
    draft,
    selected: !draft.needsReview,
    reviewed: false,
  }));
}

function cleanFilenameToTitle(filename: string): string {
  const withoutExt = stripTextbookFileExtension(filename);
  const normalized = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\.+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return '';
  const capitalized = normalized.charAt(0).toUpperCase() + normalized.slice(1);
  return capitalized.slice(0, BLUEPRINT_LIMITS.textbookTitleMax);
}

export function ChunkImportForm({
  subjectTitleRo,
  grade = 6,
  textbook,
  textbookLanguage = 'ro',
  uiLang = 'ru',
  incomingPdfFile,
  onIncomingPdfConsumed,
  canSyncCloud,
  busy,
  onCommitChunks,
  onUpdateChunksBatch,
  onOpenChunksTab,
}: ChunkImportFormProps) {
  const bText = UI_TEXT[uiLang].bulkChunks;
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);
  const advFileInputRef = useRef<HTMLInputElement | null>(null);
  const bulkAbortRef = useRef<AbortController | null>(null);
  const autoFilledTitleRef = useRef<string | null>(null);
  const lastIncomingPdfRef = useRef<File | null>(null);

  // Простой режим (по умолчанию)
  const [quickDragging, setQuickDragging] = useState(false);
  const [pipelineProgress, setPipelineProgress] = useState<PipelineProgress | null>(null);
  const [quickSummary, setQuickSummary] = useState<QuickImportSummary | null>(null);

  // Расширенный импорт (свёрнут по умолчанию)
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [mode, setMode] = useState<ImportMode>('pdf');
  const [chapter, setChapter] = useState('');
  const [topic, setTopic] = useState('');
  const [pageNumber, setPageNumber] = useState('1');
  const [fromPage, setFromPage] = useState('');
  const [toPage, setToPage] = useState('');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [targetWords, setTargetWords] = useState(420);
  const [isDragging, setIsDragging] = useState(false);

  const [quickTitle, setQuickTitle] = useState('');
  const [quickYear, setQuickYear] = useState('');

  const [parsing, setParsing] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [previewItems, setPreviewItems] = useState<PreviewDraftItem[]>([]);
  const [editingPreviewId, setEditingPreviewId] = useState<string | null>(null);
  const [bulkFixProgress, setBulkFixProgress] = useState<{
    current: number;
    total: number;
    activeId: string | null;
  } | null>(null);

  useEffect(() => {
    return () => {
      bulkAbortRef.current?.abort();
    };
  }, []);

  const isRunningQuick = pipelineProgress !== null;

  // Защита от случайного закрытия вкладки во время сохранения учебника
  useEffect(() => {
    if (!isRunningQuick) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isRunningQuick]);

  const selectedCount = useMemo(
    () => previewItems.filter((item) => item.selected).length,
    [previewItems],
  );
  const flaggedCount = useMemo(
    () => previewItems.filter((item) => Boolean(item.draft.needsReview) && !item.reviewed).length,
    [previewItems],
  );
  const blockedUnselectedCount = useMemo(
    () =>
      previewItems.filter(
        (item) => Boolean(item.draft.needsReview) && !item.reviewed && !item.selected,
      ).length,
    [previewItems],
  );

  // ---------------------------------------------------------------------------
  // БЫСТРЫЙ ИМПОРТ ВСЕГО PDF В ОДИН КЛИК:
  // Шаг 1: Чтение PDF (локально) → Шаг 2: Быстрая очистка (regex) → Шаг 3: writeBatch в базу
  // Gemini API НЕ вызывается во время загрузки!
  // ---------------------------------------------------------------------------
  const runQuickPdfImport = useCallback(
    async (file: File) => {
      const fileKind = getTextbookFileKind(file);
      if (!fileKind) {
        setError(
          uiLang === 'ru'
            ? 'Поддерживаются файлы формата .pdf, .json, .md и .txt.'
            : 'Sunt acceptate fișierele .pdf, .json, .md și .txt.',
        );
        return;
      }

      setWarning(null);
      setError(null);
      setInfo(null);
      setQuickSummary(null);
      setSelectedFile(file);

      let resolvedTitle =
        textbook?.title ||
        cleanFilenameToTitle(file.name) ||
        `${subjectTitleRo} (${formatGradeLabel(grade, uiLang)})`;
      const resolvedYear = textbook?.year ?? new Date().getFullYear();

      try {
        // Шаг 1: Локальное чтение PDF / JSON / MD / TXT
        setPipelineProgress({
          stage: 'reading',
          percent: 5,
          detail: uiLang === 'ru' ? `Открытие «${file.name}»…` : `Se deschide „${file.name}”…`,
        });

        const extractOptions = {
          onProgress: (current: number, total: number) => {
            const pct = Math.min(100, Math.round((current / Math.max(1, total)) * 100));
            setPipelineProgress({
              stage: 'reading',
              percent: pct,
              detail:
                fileKind === 'pdf'
                  ? uiLang === 'ru'
                    ? `Стр. ${current} из ${total}`
                    : `Pag. ${current} din ${total}`
                  : fileKind === 'json' || fileKind === 'md'
                    ? uiLang === 'ru'
                      ? `Глава ${current} из ${total}`
                      : `Capitolul ${current} din ${total}`
                    : uiLang === 'ru'
                      ? `Раздел ${current} из ${total}`
                      : `Secțiunea ${current} din ${total}`,
            });
          },
        };

        const result =
          fileKind === 'pdf'
            ? await extractTextFromPdfFile(file, extractOptions)
            : await extractTextbookFromMarkdownOrText(file, extractOptions);

        if (result.status === 'no_text_layer') {
          setWarning(result.message);
          return;
        }
        if (result.status === 'invalid_file') {
          setError(result.message);
          return;
        }

        if (!textbook && result.importedMeta?.title) {
          resolvedTitle = result.importedMeta.title.slice(0, BLUEPRINT_LIMITS.textbookTitleMax);
        }

        // Шаг 2: Мгновенная локальная очистка регулярками и нарезка на фрагменты
        setPipelineProgress({
          stage: 'cleaning',
          percent: 45,
          detail:
            uiLang === 'ru'
              ? `Обработка ${result.extractedPages.length} ${fileKind === 'json' || fileKind === 'md' ? 'глав' : 'стр.'} в браузере…`
              : `Curățare rapidă pentru ${result.extractedPages.length} ${fileKind === 'json' || fileKind === 'md' ? 'capitole' : 'pagini'}…`,
        });
        // Даём браузеру отрисовать смену этапа перед синхронной нарезкой
        await new Promise((resolve) => window.setTimeout(resolve, 16));

        const drafts = buildTopicAwareChunksFromPages(result.extractedPages, {
          outlineEntries: result.outlineEntries,
          targetWords: 420,
          minWords: 350,
          maxWords: 500,
          overlapWords: 50,
          alreadyNormalized: true,
        });

        if (drafts.length === 0) {
          setWarning(
            uiLang === 'ru'
              ? 'После быстрой очистки не осталось связных фрагментов. Попробуйте вставить текст вручную в расширенном импорте.'
              : 'Nu au rămas fragmente coerente după curățare. Încearcă inserarea manuală din importul avansat.',
          );
          return;
        }

        setPipelineProgress({
          stage: 'cleaning',
          percent: 100,
          detail:
            uiLang === 'ru'
              ? `Подготовлено фрагментов: ${drafts.length}`
              : `Fragmente pregătite: ${drafts.length}`,
        });

        // Шаг 3: Инкрементальное пакетное сохранение в Firestore (writeBatch волнами по 25 частей)
        // + обязательное локальное сохранение черновика при любом сбое сети
        let totalSaved = 0;
        let totalCloudCommitted = 0;
        let totalUnsynced = 0;
        let totalRemovedDupParagraphs = 0;
        let totalSkippedDupChunks = 0;
        let flaggedTotal = 0;
        let anyPartialError = false;
        let hasCreatedTextbook = Boolean(textbook);

        setPipelineProgress({
          stage: 'saving',
          percent: 5,
          detail:
            uiLang === 'ru'
              ? `Сохранение пакета 1 (всего частей: ${drafts.length})…`
              : `Salvare lot 1 (total părți: ${drafts.length})…`,
        });

        for (let offset = 0; offset < drafts.length; offset += SAVE_WAVE_SIZE) {
          const wave = drafts.slice(offset, offset + SAVE_WAVE_SIZE);
          flaggedTotal += wave.filter((d) => Boolean(d.needsReview)).length;

          const waveResult = await onCommitChunks(
            wave,
            hasCreatedTextbook
              ? undefined
              : {
                  title: resolvedTitle,
                  year: resolvedYear,
                  subject: result.importedMeta?.subject,
                  grade: result.importedMeta?.grade,
                  lang: result.importedMeta?.lang,
                },
            {
              skipTabSwitch: true,
              silentFeedback: true,
              onProgress: (savedInWave) => {
                const done = Math.min(drafts.length, offset + savedInWave);
                const pct = Math.min(100, Math.round((done / Math.max(1, drafts.length)) * 100));
                setPipelineProgress({
                  stage: 'saving',
                  percent: pct,
                  detail:
                    uiLang === 'ru'
                      ? `Сохранено ${done} из ${drafts.length} частей…`
                      : `Salvate ${done} din ${drafts.length} părți…`,
                });
              },
            },
          );

          if (!waveResult) {
            anyPartialError = true;
            break;
          }

          hasCreatedTextbook = true;
          totalSaved += waveResult.saved.length;
          totalCloudCommitted += waveResult.cloudCommittedCount;
          totalUnsynced += waveResult.unsyncedIds.length;
          totalRemovedDupParagraphs += waveResult.removedDuplicateParagraphsCount ?? 0;
          totalSkippedDupChunks += waveResult.skippedDuplicateChunksCount ?? 0;
          if (waveResult.partialError) {
            anyPartialError = true;
          }

          const done = Math.min(drafts.length, offset + wave.length);
          const pct = Math.min(100, Math.round((done / Math.max(1, drafts.length)) * 100));
          setPipelineProgress({
            stage: 'saving',
            percent: pct,
            detail:
              uiLang === 'ru'
                ? `Сохранено ${done} из ${drafts.length} частей…`
                : `Salvate ${done} din ${drafts.length} părți…`,
          });
        }

        const multiColPages = result.extractedPages.filter((p) => p.multiColumnDetected).length;
        const topicStats = countUniqueTopicLabels(drafts);
        let removedDuplicatesCount = totalRemovedDupParagraphs;
        let cleanedArtifactsCount = 0;
        for (const page of result.extractedPages) {
          removedDuplicatesCount +=
            (page.ocrCleanupStats?.removedDuplicateLines ?? 0) +
            (page.ocrCleanupStats?.removedDuplicatePhrases ?? 0);
          cleanedArtifactsCount +=
            (page.ocrCleanupStats?.cleanedOcrArtifacts ?? 0) +
            (page.ocrCleanupStats?.maskedOcrArtifacts ?? 0);
        }

        setQuickSummary({
          fileName: file.name,
          textbookTitle: resolvedTitle,
          pagesRead: result.extractedPages.length,
          totalPages: result.totalPages,
          savedCount: totalSaved,
          cloudCommittedCount: totalCloudCommitted,
          unsyncedDraftCount: totalUnsynced,
          topicsDetected: topicStats.namedTopics,
          synced: canSyncCloud && !anyPartialError && totalUnsynced === 0,
          multiColPages,
          skippedPages: result.emptyPageNumbers.length,
          flaggedCount: flaggedTotal,
          removedDuplicatesCount,
          skippedDuplicatesCount: totalSkippedDupChunks,
          cleanedArtifactsCount,
          fileKind,
        });
      } finally {
        setPipelineProgress(null);
      }
    },
    [canSyncCloud, grade, onCommitChunks, subjectTitleRo, textbook, uiLang],
  );

  // Обработка PDF, переданного с карточки учебника или верхней кнопки «Загрузить PDF»
  useEffect(() => {
    if (!incomingPdfFile || lastIncomingPdfRef.current === incomingPdfFile) return;
    lastIncomingPdfRef.current = incomingPdfFile;
    void runQuickPdfImport(incomingPdfFile);
    onIncomingPdfConsumed?.();
  }, [incomingPdfFile, onIncomingPdfConsumed, runQuickPdfImport]);

  // ---------------------------------------------------------------------------
  // РАСШИРЕННЫЙ ИМПОРТ (для ручной настройки, свёрнут по умолчанию)
  // ---------------------------------------------------------------------------
  const runBulkFixQueue = useCallback(
    async (queue: PreviewDraftItem[]) => {
      if (queue.length === 0) return;
      const total = queue.length;
      setEditingPreviewId(null);
      setBulkFixProgress({ current: 0, total, activeId: null });

      const targetIds = new Set(queue.map((q) => q.id));
      try {
        setPreviewItems((prev) =>
          prev.map((item) => {
            if (!targetIds.has(item.id)) return item;
            const cleanedText = cleanChunkTextLocally(item.draft.text);
            const remainingBroken = countBrokenGlyphs(cleanedText);
            const report = analyzeChunkQuality(cleanedText, {
              multiColumnDetected: item.draft.multiColumnDetected,
            });
            const resolvedOk = remainingBroken === 0 && !report.tooShort && !report.lowTextRatio;
            return {
              ...item,
              draft: {
                ...item.draft,
                text: cleanedText,
                wordCount: countWords(cleanedText),
                brokenGlyphCount: remainingBroken,
                needsReview: !resolvedOk,
                reviewReasons: resolvedOk ? [] : report.reasons,
              },
              reviewed: resolvedOk,
              selected: resolvedOk ? true : item.selected,
            };
          }),
        );
      } finally {
        setBulkFixProgress(null);
      }

      setInfo(
        uiLang === 'ru'
          ? `Локальная очистка выполнена для ${total} фрагм. (0 запросов к Gemini API).`
          : `Curățare locală efectuată pentru ${total} fragm. (0 cereri Gemini API).`,
      );
    },
    [uiLang],
  );

  const applyPdfMetadataDefaults = useCallback(
    (file: File) => {
      if (textbook) return;
      const derivedTitle = cleanFilenameToTitle(file.name);
      setQuickTitle((prev) => {
        if (!prev.trim() || prev === autoFilledTitleRef.current) {
          autoFilledTitleRef.current = derivedTitle;
          return derivedTitle;
        }
        return prev;
      });
      setQuickYear((prev) => (prev.trim() ? prev : String(new Date().getFullYear())));
    },
    [textbook],
  );

  const runAdvancedPdfExtraction = useCallback(
    async (file: File) => {
      setWarning(null);
      setError(null);
      setInfo(null);

      const rawFrom = fromPage.trim();
      const rawTo = toPage.trim();
      const parsedFrom = rawFrom ? Number(rawFrom) : undefined;
      const parsedTo = rawTo ? Number(rawTo) : undefined;

      if (
        (parsedFrom !== undefined && (!Number.isInteger(parsedFrom) || parsedFrom < 1)) ||
        (parsedTo !== undefined && (!Number.isInteger(parsedTo) || parsedTo < 1))
      ) {
        setError('Номера страниц должны быть целыми положительными числами.');
        return;
      }

      const fileKind = getTextbookFileKind(file);
      if (!fileKind) {
        setError('Поддерживаются файлы формата .pdf, .json, .md и .txt.');
        return;
      }

      setParsing(true);
      try {
        const result =
          fileKind === 'pdf'
            ? await extractTextFromPdfFile(file, {
                fromPage: parsedFrom,
                toPage: parsedTo,
              })
            : await extractTextbookFromMarkdownOrText(file, {
                fromPage: parsedFrom,
                toPage: parsedTo,
              });

        if (result.status === 'no_text_layer') {
          setPreviewItems([]);
          setWarning(result.message);
          return;
        }

        if (result.status === 'invalid_file') {
          setPreviewItems([]);
          setError(result.message);
          return;
        }

        const drafts = buildTopicAwareChunksFromPages(result.extractedPages, {
          outlineEntries: result.outlineEntries,
          chapterOverride: chapter,
          topicOverride: topic,
          targetWords,
          minWords: 350,
          maxWords: 500,
          overlapWords: 50,
          alreadyNormalized: true,
        });

        if (drafts.length === 0) {
          setPreviewItems([]);
          setWarning(
            'После быстрой очистки не осталось связных фрагментов. Попробуйте вставить текст вручную.',
          );
          return;
        }

        const items = createPreviewItems(drafts);
        const multiColPages = result.extractedPages.filter((p) => p.multiColumnDetected).length;
        setPreviewItems(items);
        setEditingPreviewId(null);

        if (!textbook && result.importedMeta?.title) {
          autoFilledTitleRef.current = result.importedMeta.title.slice(
            0,
            BLUEPRINT_LIMITS.textbookTitleMax,
          );
          setQuickTitle(autoFilledTitleRef.current);
        }

        const unitLabel =
          fileKind === 'pdf' ? 'стр.' : fileKind === 'json' || fileKind === 'md' ? 'глав' : 'разд.';
        const skippedNote =
          result.emptyPageNumbers.length > 0
            ? ` Пропущено пустых ${unitLabel}: ${result.emptyPageNumbers.length}.`
            : '';
        const multiColNote =
          multiColPages > 0 ? ` Многоколоночных стр.: ${multiColPages}.` : '';
        const topicStats = countUniqueTopicLabels(drafts);
        const topicNote =
          topicStats.namedTopics > 0
            ? ` Распознано глав/тем: ${topicStats.namedTopics}.`
            : ' Заголовки не распознаны — разделы сгруппированы по страницам (можно переименовать).';

        setInfo(
          `Извлечено локально (0 запросов к Gemini): ${result.extractedPages.length} из ${result.totalPages} ${unitLabel}, ~${result.totalWords} слов.${topicNote}${multiColNote}${skippedNote}`,
        );
      } finally {
        setParsing(false);
      }
    },
    [chapter, fromPage, targetWords, toPage, topic],
  );

  const handleAdvancedFileChosen = (file: File | null) => {
    if (!file) return;
    if (!isSupportedTextbookFile(file)) {
      setError('Поддерживаются файлы формата .pdf, .json, .md и .txt.');
      return;
    }
    setSelectedFile(file);
    applyPdfMetadataDefaults(file);
    void runAdvancedPdfExtraction(file);
  };

  const handleAdvancedDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    handleAdvancedFileChosen(file);
  };

  const handleSplitText = () => {
    setWarning(null);
    setError(null);
    setInfo(null);

    if (!rawText.trim()) {
      setError('Вставьте текст темы или параграфа из учебника.');
      return;
    }

    const parsedPage = Number(pageNumber);
    if (!Number.isInteger(parsedPage) || parsedPage < 1 || parsedPage > BLUEPRINT_LIMITS.chunkPageMax) {
      setError(`Укажите корректный номер страницы (1–${BLUEPRINT_LIMITS.chunkPageMax}).`);
      return;
    }

    const drafts = buildTextbookChunksFromRawText(rawText, parsedPage, {
      chapter,
      topic,
      targetWords,
      minWords: 350,
      maxWords: 500,
      overlapWords: 50,
    });

    if (drafts.length === 0) {
      setError(
        'После чистки не удалось сформировать связные фрагменты (отсеиваются куски короче 50 символов и мусор без текста).',
      );
      return;
    }

    const items = createPreviewItems(drafts);
    const flagged = items.filter((item) => item.draft.needsReview).length;
    setPreviewItems(items);
    setEditingPreviewId(null);
    setInfo(
      `Подготовлено фрагментов для предпросмотра: ${drafts.length}.${
        flagged > 0 ? ` Требуют проверки: ${flagged}.` : ''
      }`,
    );
  };

  const handleSavePreview = async () => {
    const selectedItems = previewItems.filter((item) => item.selected);
    if (selectedItems.length === 0) {
      setError('Отметьте хотя бы один фрагмент для сохранения.');
      return;
    }
    setError(null);

    const finalizedDrafts: ChunkDraft[] = selectedItems
      .map((item) => {
        const cleanText = item.draft.text.trim();
        const remainingBroken = countBrokenGlyphs(cleanText);
        const stillNeedsReview =
          remainingBroken > 0 || (Boolean(item.draft.needsReview) && !item.reviewed);
        return {
          ...item.draft,
          text: cleanText,
          wordCount: countWords(cleanText),
          chapter: (item.draft.chapter || chapter).trim().slice(0, BLUEPRINT_LIMITS.chunkChapterMax),
          topic: (item.draft.topic || topic).trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax),
          needsReview: stillNeedsReview,
        };
      })
      .filter((draft) => draft.text.length > 0);

    if (finalizedDrafts.length === 0) {
      setError('Все выбранные фрагменты оказались пустыми. Добавьте текст перед сохранением.');
      return;
    }

    if (!textbook) {
      const trimmedTitle = quickTitle.trim();
      const parsedYear = Number(quickYear);
      if (!trimmedTitle) {
        setError('Укажите название учебника перед сохранением фрагментов.');
        return;
      }
      if (
        !Number.isInteger(parsedYear) ||
        parsedYear < BLUEPRINT_LIMITS.textbookYearMin ||
        parsedYear > BLUEPRINT_LIMITS.textbookYearMax
      ) {
        setError(
          `Укажите год издания (${BLUEPRINT_LIMITS.textbookYearMin}–${BLUEPRINT_LIMITS.textbookYearMax}).`,
        );
        return;
      }
      const res = await onCommitChunks(finalizedDrafts, { title: trimmedTitle, year: parsedYear });
      if (!res) return;
    } else {
      const res = await onCommitChunks(finalizedDrafts);
      if (!res) return;
    }

    const savedIdSet = new Set(selectedItems.map((item) => item.id));
    const remainingItems = previewItems.filter((item) => !savedIdSet.has(item.id));
    setEditingPreviewId(null);

    if (remainingItems.length > 0) {
      setPreviewItems(remainingItems);
      setInfo(
        `Сохранено фрагментов: ${finalizedDrafts.length}. Оставлены в предпросмотре: ${remainingItems.length}.`,
      );
    } else {
      setPreviewItems([]);
      setRawText('');
      setSelectedFile(null);
      setQuickTitle('');
      setQuickYear('');
      autoFilledTitleRef.current = null;
      setInfo(null);
    }
  };

  const handleRemovePreview = (itemId: string) => {
    setEditingPreviewId((prev) => (prev === itemId ? null : prev));
    setPreviewItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const toggleItemSelected = (itemId: string) => {
    setPreviewItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, selected: !item.selected } : item)),
    );
  };

  const updatePreviewField = (
    itemId: string,
    patch: Partial<Pick<ChunkDraft, 'chapter' | 'topic' | 'page'>>,
  ) => {
    setPreviewItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, draft: { ...item.draft, ...patch } } : item,
      ),
    );
  };

  const updatePreviewText = (itemId: string, nextText: string) => {
    const clamped = nextText.slice(0, BLUEPRINT_LIMITS.chunkTextMax);
    setPreviewItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const report = analyzeChunkQuality(clamped, {
          multiColumnDetected: item.draft.multiColumnDetected,
        });
        return {
          ...item,
          draft: {
            ...item.draft,
            text: clamped,
            wordCount: countWords(clamped),
            brokenGlyphCount: report.brokenGlyphCount,
            needsReview: report.needsReview,
            reviewReasons: report.reasons,
          },
          reviewed: false,
        };
      }),
    );
  };

  const handleCleanSingleDraft = (itemId: string) => {
    setPreviewItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const cleaned = normalizeExtractedText(item.draft.text).slice(
          0,
          BLUEPRINT_LIMITS.chunkTextMax,
        );
        const report = analyzeChunkQuality(cleaned, {
          multiColumnDetected: item.draft.multiColumnDetected,
        });
        return {
          ...item,
          draft: {
            ...item.draft,
            text: cleaned,
            wordCount: countWords(cleaned),
            brokenGlyphCount: report.brokenGlyphCount,
            needsReview: report.needsReview,
            reviewReasons: report.reasons,
          },
          reviewed: !report.needsReview,
          selected: !report.needsReview ? true : item.selected,
        };
      }),
    );
  };

  const handleFinishEditingDraft = (itemId: string) => {
    setPreviewItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const remainingBroken = countBrokenGlyphs(item.draft.text);
        const report = analyzeChunkQuality(item.draft.text, {
          multiColumnDetected: item.draft.multiColumnDetected,
        });
        const cleared = remainingBroken === 0 && !report.tooShort && !report.lowTextRatio;
        return {
          ...item,
          draft: {
            ...item.draft,
            brokenGlyphCount: remainingBroken,
            needsReview: cleared ? false : true,
            reviewReasons: cleared ? [] : report.reasons,
          },
          reviewed: cleared,
          selected: cleared ? true : item.selected,
        };
      }),
    );
    setEditingPreviewId(null);
  };

  const handleCancelBulkFix = () => {
    bulkAbortRef.current?.abort();
  };

  const handleBulkFixProblems = async () => {
    if (previewItems.length === 0 || bulkFixProgress) return;
    setError(null);
    setInfo(null);

    const flaggedTargets = previewItems.filter(
      (item) => Boolean(item.draft.needsReview) && !item.reviewed,
    );
    const queue = flaggedTargets.length > 0 ? flaggedTargets : previewItems;
    await runBulkFixQueue(queue);
  };

  const handleAcceptAllAndSave = async () => {
    if (previewItems.length === 0 || busy || bulkFixProgress) return;
    setError(null);
    setInfo(null);

    if (!textbook) {
      const trimmedTitle = quickTitle.trim();
      const parsedYear = Number(quickYear);
      if (!trimmedTitle) {
        setError('Укажите название учебника перед сохранением фрагментов.');
        return;
      }
      if (
        !Number.isInteger(parsedYear) ||
        parsedYear < BLUEPRINT_LIMITS.textbookYearMin ||
        parsedYear > BLUEPRINT_LIMITS.textbookYearMax
      ) {
        setError(
          `Укажите год издания (${BLUEPRINT_LIMITS.textbookYearMin}–${BLUEPRINT_LIMITS.textbookYearMax}).`,
        );
        return;
      }
    }

    const acceptedItems: PreviewDraftItem[] = [];
    const remainingItems: PreviewDraftItem[] = [];

    for (const item of previewItems) {
      const cleanText = item.draft.text.trim().slice(0, BLUEPRINT_LIMITS.chunkTextMax);
      const remainingBroken = countBrokenGlyphs(cleanText);
      if (cleanText.length > 0 && remainingBroken === 0) {
        acceptedItems.push({
          ...item,
          draft: {
            ...item.draft,
            text: cleanText,
            wordCount: Math.max(1, Math.min(countWords(cleanText), 2500)),
            chapter: (item.draft.chapter || chapter).trim().slice(0, BLUEPRINT_LIMITS.chunkChapterMax),
            topic: (item.draft.topic || topic).trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax),
            brokenGlyphCount: 0,
            needsReview: false,
            reviewReasons: [],
          },
          reviewed: true,
          selected: true,
        });
      } else {
        remainingItems.push(item);
      }
    }

    if (acceptedItems.length === 0) {
      setError(bText.acceptNoneClean);
      return;
    }

    const draftsToSave = acceptedItems.map((item) => item.draft);
    const res = !textbook
      ? await onCommitChunks(draftsToSave, {
          title: quickTitle.trim(),
          year: Number(quickYear),
        })
      : await onCommitChunks(draftsToSave);

    if (!res) return;

    setEditingPreviewId(null);
    if (remainingItems.length > 0) {
      setPreviewItems(remainingItems);
      setInfo(
        interpolate(bText.acceptBlocked, {
          saved: draftsToSave.length,
          remaining: remainingItems.length,
        }),
      );
    } else {
      setPreviewItems([]);
      setRawText('');
      setSelectedFile(null);
      setQuickTitle('');
      setQuickYear('');
      autoFilledTitleRef.current = null;
      setInfo(interpolate(bText.acceptAllDone, { count: draftsToSave.length }));
    }
  };

  const stageSteps: Array<{ id: PipelineStage; label: string }> = [
    { id: 'reading', label: uiLang === 'ru' ? 'Чтение файла' : 'Citire fișier' },
    { id: 'cleaning', label: uiLang === 'ru' ? 'Локальная очистка' : 'Curățare locală' },
    { id: 'saving', label: uiLang === 'ru' ? 'Сохранение в базу' : 'Salvare în bază' },
  ];

  const activeStageIdx = pipelineProgress
    ? stageSteps.findIndex((step) => step.id === pipelineProgress.stage)
    : -1;

  return (
    <div className="space-y-4">
      {/* ГЛАВНЫЙ ПРОСТОЙ ЭКРАН ЗАГРУЗКИ PDF ДЛЯ РОДИТЕЛЕЙ */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#6E7C8E]">
            {textbook ? textbook.title : `${subjectTitleRo} (${formatGradeLabel(grade, uiLang)})`} ·{' '}
            {canSyncCloud ? 'Firestore (writeBatch)' : 'localStorage'}
          </p>
          <h3 className="font-editorial text-xl font-semibold text-[#141923]">
            {uiLang === 'ru'
              ? 'Быстрая загрузка учебника (PDF / JSON / MD / TXT)'
              : 'Încărcare rapidă manual (PDF / JSON / MD / TXT)'}
          </h3>
          <p className="text-sm text-[#526071]">
            {uiLang === 'ru'
              ? 'Загрузите .json с жёсткой структурой глав { title, subject, grade, lang, chapters: [{ title, pages, text }] }, Markdown (главы строго по строкам «## »), .txt или .pdf.'
              : 'Încarcă .json cu structură strictă { title, subject, grade, lang, chapters: [{ title, pages, text }] }, Markdown (capitole strict după „## ”), .txt sau .pdf.'}
          </p>
        </div>

        {/* Основная зона быстрой загрузки */}
        <div
          onDragEnter={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!isRunningQuick) setQuickDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!isRunningQuick && !quickDragging) setQuickDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setQuickDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setQuickDragging(false);
            if (isRunningQuick || busy) return;
            const file = event.dataTransfer.files?.[0] ?? null;
            if (file) void runQuickPdfImport(file);
          }}
          className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
            quickDragging
              ? 'border-[#1E4E68] bg-[#E9F0F4]/60'
              : 'border-[#CBD2DC] bg-[#F6F7F9]'
          }`}
        >
          <input
            ref={quickFileInputRef}
            id="quick-pdf-upload"
            type="file"
            accept={TEXTBOOK_FILE_ACCEPT}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] ?? null;
              event.target.value = '';
              if (file) void runQuickPdfImport(file);
            }}
          />

          <div className="mx-auto flex max-w-md flex-col items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E2E6EC] bg-white text-[#1E4E68]">
              {isRunningQuick ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-5 w-5" aria-hidden="true" />
              )}
            </span>

            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-[#141923]">
                {isRunningQuick
                  ? selectedFile?.name || (uiLang === 'ru' ? 'Обработка учебника…' : 'Se procesează manualul…')
                  : uiLang === 'ru'
                    ? 'Перетащите файл .pdf, .json, .md или .txt сюда или нажмите кнопку ниже'
                    : 'Trage fișierul .pdf, .json, .md sau .txt aici sau apasă butonul de mai jos'}
              </p>
              <p className="text-xs font-medium text-[#3F4D5E]">
                {uiLang === 'ru'
                  ? 'PDF может содержать ошибки распознавания; очищенный Markdown загружается стабильнее.'
                  : 'PDF-ul poate conține erori de recunoaștere; Markdown curățat se încarcă mai stabil.'}
              </p>
              <p className="text-xs text-[#6E7C8E]">
                {uiLang === 'ru'
                  ? 'Файл обрабатывается полностью локально в браузере (0 запросов к Gemini API) и сохраняется в базу пакетами.'
                  : 'Fișierul se procesează complet local în browser (0 cereri Gemini API) și se salvează în bază pe loturi.'}
              </p>
            </div>

            <button
              type="button"
              disabled={isRunningQuick || busy}
              onClick={() => quickFileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>
                {isRunningQuick
                  ? stageSteps[activeStageIdx]?.label ?? '…'
                  : uiLang === 'ru'
                    ? 'Загрузить учебник (.pdf, .json, .md, .txt)'
                    : 'Încarcă manual (.pdf, .json, .md, .txt)'}
              </span>
            </button>
          </div>
        </div>

        {/* Честный 3-этапный прогресс-бар: Чтение PDF → Быстрая очистка → Сохранение в базу */}
        {pipelineProgress && (
          <div className="rounded-xl border border-[#BFD3DF] bg-[#F4F8FA] p-4 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {stageSteps.map((step, idx) => {
                const done = idx < activeStageIdx;
                const active = idx === activeStageIdx;
                return (
                  <div
                    key={step.id}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium ${
                      active
                        ? 'bg-[#1E4E68] text-white'
                        : done
                          ? 'bg-[#E2EDF3] text-[#173E53]'
                          : 'bg-white/70 text-[#6E7C8E]'
                    }`}
                  >
                    {done ? (
                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : active ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 text-center tabular-nums">{idx + 1}</span>
                    )}
                    <span className="truncate">{step.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#173E53] tabular-nums">
                <span className="truncate">{pipelineProgress.detail}</span>
                <span>{pipelineProgress.percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#DCE6EC]">
                <div
                  className="h-full rounded-full bg-[#1E4E68] transition-all duration-200"
                  style={{ width: `${Math.max(3, Math.min(100, pipelineProgress.percent))}%` }}
                />
              </div>
              <p className="pt-1 text-xs font-medium text-[#8F4F0E]">
                {uiLang === 'ru'
                  ? 'Идёт сохранение, не закрывайте вкладку — прогресс записывается пакетами.'
                  : 'Se salvează, nu închideți fila — datele se scriu pe loturi.'}
              </p>
            </div>
          </div>
        )}

        {/* Итог быстрой локальной загрузки учебника */}
        {quickSummary && (
          <div className="rounded-xl border border-[#C6DFD2] bg-[#F2F9F5] p-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-2.5 text-[#184E3A]">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1E6B52]" aria-hidden="true" />
                <div className="space-y-1 text-xs leading-relaxed">
                  <p className="text-sm font-semibold text-[#143E2F]">
                    {uiLang === 'ru'
                      ? `Учебник «${quickSummary.textbookTitle}» сохранён!`
                      : `Manualul „${quickSummary.textbookTitle}” a fost salvat!`}
                  </p>
                  <p className="tabular-nums">
                    {uiLang === 'ru'
                      ? `Прочитано ${quickSummary.pagesRead} из ${quickSummary.totalPages} ${
                          quickSummary.fileKind === 'pdf'
                            ? 'стр.'
                            : quickSummary.fileKind === 'json' || quickSummary.fileKind === 'md'
                              ? 'глав'
                              : 'разд.'
                        } · ${
                          quickSummary.topicsDetected > 0
                            ? `Глав/тем: ${quickSummary.topicsDetected}`
                            : 'Разделы сгруппированы по страницам (можно переименовать)'
                        } · Сохранено частей: ${quickSummary.savedCount} (${
                          quickSummary.synced
                            ? 'Firestore'
                            : quickSummary.cloudCommittedCount > 0
                              ? `в облаке: ${quickSummary.cloudCommittedCount}, в черновике: ${quickSummary.unsyncedDraftCount}`
                              : 'локально'
                        }).`
                      : `Citite ${quickSummary.pagesRead} din ${quickSummary.totalPages} ${
                          quickSummary.fileKind === 'pdf'
                            ? 'pag.'
                            : quickSummary.fileKind === 'json' || quickSummary.fileKind === 'md'
                              ? 'capitole'
                              : 'secțiuni'
                        } · ${
                          quickSummary.topicsDetected > 0
                            ? `Capitole/teme: ${quickSummary.topicsDetected}`
                            : 'Secțiuni grupate pe pagini (pot fi redenumite)'
                        } · Părți salvate: ${quickSummary.savedCount} (${
                          quickSummary.synced
                            ? 'Firestore'
                            : quickSummary.cloudCommittedCount > 0
                              ? `în cloud: ${quickSummary.cloudCommittedCount}, în ciornă: ${quickSummary.unsyncedDraftCount}`
                              : 'local'
                        }).`}
                    {quickSummary.skippedPages > 0 &&
                      (uiLang === 'ru'
                        ? ` Пустых ${
                            quickSummary.fileKind === 'pdf'
                              ? 'стр.'
                              : quickSummary.fileKind === 'json' || quickSummary.fileKind === 'md'
                                ? 'глав'
                                : 'разд.'
                          } пропущено: ${quickSummary.skippedPages}.`
                        : ` ${
                            quickSummary.fileKind === 'pdf'
                              ? 'Pagini'
                              : quickSummary.fileKind === 'json' || quickSummary.fileKind === 'md'
                                ? 'Capitole'
                                : 'Secțiuni'
                          } goale sărite: ${quickSummary.skippedPages}.`)}
                  </p>
                  {quickSummary.unsyncedDraftCount > 0 && canSyncCloud && (
                    <p className="font-medium text-[#8F4F0E]">
                      {uiLang === 'ru'
                        ? `Часть учебника (${quickSummary.unsyncedDraftCount}) сохранена как локальный черновик. Нажмите «Догрузить в Firestore» выше, чтобы завершить синхронизацию.`
                        : `O parte din manual (${quickSummary.unsyncedDraftCount}) este păstrată ca ciornă locală. Apasă „Încarcă în Firestore” mai sus pentru a finaliza.`}
                    </p>
                  )}
                  {(quickSummary.removedDuplicatesCount > 0 ||
                    quickSummary.skippedDuplicatesCount > 0 ||
                    quickSummary.cleanedArtifactsCount > 0) && (
                    <p className="text-[#2B5A47] tabular-nums">
                      {uiLang === 'ru'
                        ? `Локальная очистка: ${[
                            quickSummary.removedDuplicatesCount > 0
                              ? `удалено повторов: ${quickSummary.removedDuplicatesCount}`
                              : null,
                            quickSummary.skippedDuplicatesCount > 0
                              ? `пропущено дублей: ${quickSummary.skippedDuplicatesCount}`
                              : null,
                            quickSummary.cleanedArtifactsCount > 0
                              ? `очищено/скрыто артефактов: ${quickSummary.cleanedArtifactsCount}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}.`
                        : `Curățare locală: ${[
                            quickSummary.removedDuplicatesCount > 0
                              ? `dubluri eliminate: ${quickSummary.removedDuplicatesCount}`
                              : null,
                            quickSummary.skippedDuplicatesCount > 0
                              ? `dubluri sărite: ${quickSummary.skippedDuplicatesCount}`
                              : null,
                            quickSummary.cleanedArtifactsCount > 0
                              ? `artefacte curățate/ascunse: ${quickSummary.cleanedArtifactsCount}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}.`}
                    </p>
                  )}
                  {quickSummary.flaggedCount > 0 && (
                    <p className="text-[#5C3409]">
                      {uiLang === 'ru'
                        ? `Обработано без Gemini API (0 запросов). Частей, которые можно проверить вручную: ${quickSummary.flaggedCount}.`
                        : `Procesat fără Gemini API (0 cereri). Părți de verificat manual: ${quickSummary.flaggedCount}.`}
                    </p>
                  )}
                </div>
              </div>

              {onOpenChunksTab && (
                <button
                  type="button"
                  onClick={onOpenChunksTab}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-[#1E6B52]/30 bg-white px-4 text-xs font-medium text-[#184E3A] hover:bg-[#E7F3EC] whitespace-nowrap shrink-0 self-start"
                >
                  {uiLang === 'ru' ? 'Открыть темы' : 'Vezi temele'}
                </button>
              )}
            </div>
          </div>
        )}

        {warning && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] p-4 text-sm text-[#5C3409] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold text-[#8F4F0E]">
                  {uiLang === 'ru' ? 'Проверка импорта' : 'Verificare import'}
                </p>
                <p className="leading-relaxed">{warning}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAdvancedOpen(true);
                setMode('text');
                setWarning(null);
              }}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#8F4F0E] px-4 text-xs font-medium text-white hover:bg-[#75400B] whitespace-nowrap shrink-0"
            >
              {uiLang === 'ru' ? 'Вставить текст вручную' : 'Inserează text manual'}
            </button>
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-[#FDF2F2] px-4 py-3 text-sm text-[#9F2B2B]" role="alert">
            {error}
          </p>
        )}
      </div>

      {/* СВЁРНУТЫЙ ПО УМОЛЧАНИЮ БЛОК: «Расширенный импорт (для ручной настройки)» */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => setAdvancedOpen((prev) => !prev)}
          aria-expanded={advancedOpen}
          className="flex min-h-[52px] w-full items-center justify-between gap-3 px-6 py-3.5 text-left transition-colors hover:bg-[#F6F7F9]"
        >
          <span className="inline-flex items-center gap-2.5 text-sm font-medium text-[#526071]">
            <SlidersHorizontal className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
            <span>
              {uiLang === 'ru'
                ? 'Расширенный импорт (для ручной настройки)'
                : 'Import avansat (configurare manuală)'}
            </span>
          </span>
          {advancedOpen ? (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#6E7C8E]" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-[#6E7C8E]" aria-hidden="true" />
          )}
        </button>

        {advancedOpen && (
          <div className="border-t border-[#E2E6EC] p-6 space-y-5">
            <div className="space-y-1">
              <p className="text-xs text-[#6E7C8E]">
                {uiLang === 'ru'
                  ? 'Ручной выбор диапазона страниц, указание главы/темы, вставка текста из буфера и предпросмотр перед сохранением.'
                  : 'Selectare manuală a paginilor, capitol/temă, inserare text din clipboard și previzualizare înainte de salvare.'}
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1 w-full sm:w-fit">
              <button
                type="button"
                onClick={() => {
                  setMode('pdf');
                  setWarning(null);
                  setError(null);
                }}
                className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:flex-none ${
                  mode === 'pdf' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{uiLang === 'ru' ? 'Файл (PDF / JSON / MD / TXT)' : 'Fișier (PDF / JSON / MD / TXT)'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('text');
                  setWarning(null);
                  setError(null);
                }}
                className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:flex-none ${
                  mode === 'text' ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071]'
                }`}
              >
                <Type className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{uiLang === 'ru' ? 'Вставить текст' : 'Inserează text'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="imp-chapter" className="block text-sm font-medium text-[#141923]">
                  Глава / раздел
                </label>
                <input
                  id="imp-chapter"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.chunkChapterMax}
                  value={chapter}
                  onChange={(event) => setChapter(event.target.value)}
                  placeholder="Название главы из оглавления"
                  className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="imp-topic" className="block text-sm font-medium text-[#141923]">
                  Тема / параграф
                </label>
                <input
                  id="imp-topic"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.chunkTopicMax}
                  value={topic}
                  onChange={(event) => setTopic(event.target.value)}
                  placeholder="Название темы или урока"
                  className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                />
              </div>
            </div>

            {mode === 'pdf' ? (
              <div className="space-y-4">
                <div
                  onDragEnter={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setIsDragging(true);
                  }}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!isDragging) setIsDragging(true);
                  }}
                  onDragLeave={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setIsDragging(false);
                  }}
                  onDrop={handleAdvancedDrop}
                  className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
                    isDragging
                      ? 'border-[#1E4E68] bg-[#E9F0F4]/60'
                      : 'border-[#CBD2DC] bg-[#F6F7F9]'
                  }`}
                >
                  <input
                    ref={advFileInputRef}
                    id="imp-pdf"
                    type="file"
                    accept={TEXTBOOK_FILE_ACCEPT}
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      event.target.value = '';
                      handleAdvancedFileChosen(file);
                    }}
                    className="sr-only"
                  />
                  <div className="flex flex-col items-center gap-2.5 sm:flex-row sm:justify-between">
                    <div className="text-left space-y-0.5 min-w-0">
                      <p className="text-xs text-[#526071] truncate">
                        {selectedFile
                          ? `${selectedFile.name} (${Math.max(1, Math.round(selectedFile.size / 1024))} КБ)`
                          : uiLang === 'ru'
                            ? 'Перетащите .pdf, .json, .md или .txt для ручной нарезки'
                            : 'Trage un fișier .pdf, .json, .md sau .txt pentru previzualizare'}
                      </p>
                      <p className="text-[11px] text-[#6E7C8E]">
                        {uiLang === 'ru'
                          ? 'PDF может содержать ошибки распознавания; очищенный Markdown («## ») или JSON загружаются стабильнее.'
                          : 'PDF-ul poate conține erori de recunoaștere; Markdown curățat („## ”) sau JSON se încarcă mai stabil.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={parsing}
                      onClick={() => advFileInputRef.current?.click()}
                      className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-[#1E4E68] bg-white px-4 text-xs font-medium text-[#1E4E68] hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {parsing
                          ? uiLang === 'ru'
                            ? 'Чтение файла…'
                            : 'Citire…'
                          : selectedFile
                            ? uiLang === 'ru'
                              ? 'Другой файл'
                              : 'Alt fișier'
                            : uiLang === 'ru'
                              ? 'Выбрать файл'
                              : 'Alege fișier'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <label htmlFor="imp-from" className="block text-xs font-medium text-[#526071]">
                      Страница PDF «с» (опц.)
                    </label>
                    <input
                      id="imp-from"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={fromPage}
                      onChange={(event) => setFromPage(event.target.value)}
                      placeholder="1"
                      className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm tabular-nums focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="imp-to" className="block text-xs font-medium text-[#526071]">
                      Страница PDF «по» (опц.)
                    </label>
                    <input
                      id="imp-to"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={toPage}
                      onChange={(event) => setToPage(event.target.value)}
                      placeholder="конец"
                      className="min-h-[42px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm tabular-nums focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1.5 col-span-2 sm:col-span-1">
                    <label htmlFor="imp-target-pdf" className="block text-xs font-medium text-[#526071]">
                      Размер (350–500): <span className="font-mono text-[#141923]">{targetWords}</span>
                    </label>
                    <input
                      id="imp-target-pdf"
                      type="range"
                      min={350}
                      max={500}
                      step={25}
                      value={targetWords}
                      onChange={(event) => setTargetWords(Number(event.target.value))}
                      className="mt-2 w-full accent-[#1E4E68]"
                    />
                  </div>
                </div>

                {selectedFile && (
                  <button
                    type="button"
                    disabled={parsing}
                    onClick={() => void runAdvancedPdfExtraction(selectedFile)}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#CBD2DC] bg-white px-4 text-xs font-medium text-[#141923] hover:bg-[#F0F2F5] disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{parsing ? 'Извлечение…' : 'Нарезать для предпросмотра'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="imp-page" className="block text-sm font-medium text-[#141923]">
                      Номер страницы *
                    </label>
                    <input
                      id="imp-page"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={BLUEPRINT_LIMITS.chunkPageMax}
                      value={pageNumber}
                      onChange={(event) => setPageNumber(event.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm tabular-nums focus:bg-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="imp-target-text" className="block text-sm font-medium text-[#141923]">
                      Целевой размер: <span className="font-mono">{targetWords} слов</span>
                    </label>
                    <input
                      id="imp-target-text"
                      type="range"
                      min={350}
                      max={500}
                      step={25}
                      value={targetWords}
                      onChange={(event) => setTargetWords(Number(event.target.value))}
                      className="mt-3 w-full accent-[#1E4E68]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="imp-raw-text" className="block text-sm font-medium text-[#141923]">
                    Текст темы / параграфа
                  </label>
                  <textarea
                    id="imp-raw-text"
                    rows={7}
                    value={rawText}
                    onChange={(event) => setRawText(event.target.value)}
                    placeholder="Вставьте скопированный текст из учебника..."
                    className="w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] p-4 text-sm leading-relaxed text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSplitText}
                  disabled={!rawText.trim()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  <Scissors className="h-4 w-4" aria-hidden="true" />
                  <span>Нарезать на фрагменты</span>
                </button>
              </div>
            )}

            {info && (
              <p className="rounded-xl bg-[#E9F0F4] px-4 py-3 text-sm text-[#1E4E68]">{info}</p>
            )}

            {/* Предпросмотр нарезанных вручную фрагментов */}
            {previewItems.length > 0 && (
              <div className="space-y-4 border-t border-[#E2E6EC] pt-5">
                <div className="rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] p-4 space-y-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <h4 className="font-editorial text-lg font-semibold text-[#141923] tabular-nums">
                        Предпросмотр фрагментов ({previewItems.length})
                      </h4>
                      <p className="text-xs text-[#6E7C8E] tabular-nums">
                        Выбрано: {selectedCount} из {previewItems.length}
                        {flaggedCount > 0 && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-medium text-[#8F4F0E]">
                              требуют проверки: {flaggedCount}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {bulkFixProgress ? (
                        <button
                          type="button"
                          onClick={handleCancelBulkFix}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#E8C6C6] bg-[#FDF2F2] px-4 py-2 text-xs font-semibold text-[#9F2B2B] hover:bg-[#F9E4E4] whitespace-nowrap shrink-0"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{bText.cancelFix}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || previewItems.length === 0}
                          onClick={() => void handleBulkFixProblems()}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#1E4E68] bg-white px-4 py-2 text-xs font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                        >
                          <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {uiLang === 'ru'
                              ? flaggedCount > 0
                                ? `Очистить локально (${flaggedCount})`
                                : 'Очистить локально'
                              : flaggedCount > 0
                                ? `Curăță local (${flaggedCount})`
                                : 'Curăță local'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busy || bulkFixProgress !== null || previewItems.length === 0}
                        onClick={() => void handleAcceptAllAndSave()}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#1E4E68] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                      >
                        <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{busy ? bText.accepting : bText.acceptAll}</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy || bulkFixProgress !== null || selectedCount === 0}
                        onClick={() => void handleSavePreview()}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#CBD2DC] bg-white px-3.5 py-2 text-xs font-medium text-[#141923] hover:bg-[#F0F2F5] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                      >
                        {busy ? 'Сохранение…' : `Сохранить выбранные (${selectedCount})`}
                      </button>

                      <button
                        type="button"
                        disabled={bulkFixProgress !== null}
                        onClick={() => {
                          setPreviewItems([]);
                          setEditingPreviewId(null);
                        }}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-3.5 py-2 text-xs font-medium text-[#526071] hover:bg-[#F0F2F5] disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        Очистить
                      </button>
                    </div>
                  </div>

                  {bulkFixProgress && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#1E4E68] tabular-nums">
                        <span className="inline-flex items-center gap-2">
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                          <span>
                            {interpolate(bText.progressTitle, {
                              current: bulkFixProgress.current,
                              total: bulkFixProgress.total,
                            })}
                          </span>
                        </span>
                        <span>
                          {Math.round((bulkFixProgress.current / Math.max(1, bulkFixProgress.total)) * 100)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE4EC]">
                        <div
                          className="h-full rounded-full bg-[#1E4E68] transition-all duration-300"
                          style={{
                            width: `${Math.min(100, Math.round((bulkFixProgress.current / Math.max(1, bulkFixProgress.total)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {blockedUnselectedCount > 0 && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-[#E5C9A8] bg-[#FDF7F0] px-4 py-3 text-xs leading-relaxed text-[#5C3409]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
                    <span>
                      {uiLang === 'ru'
                        ? `Подозрительные части (${blockedUnselectedCount}) сняты с автосохранения. Нажмите «Очистить локально» (без запросов к Gemini) или отметьте галочку вручную.`
                        : `Părțile suspecte (${blockedUnselectedCount}) nu sunt bifate automat. Apasă „Curăță local” (fără cereri Gemini) sau bifează manual.`}
                    </span>
                  </div>
                )}

                {!textbook && (
                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] p-4 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <label htmlFor="quick-tb-title" className="block text-xs font-medium text-[#526071]">
                        Название учебника *
                      </label>
                      <input
                        id="quick-tb-title"
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.textbookTitleMax}
                        value={quickTitle}
                        onChange={(event) => {
                          autoFilledTitleRef.current = null;
                          setQuickTitle(event.target.value);
                        }}
                        placeholder="Укажите название учебника"
                        className="min-h-[40px] w-full rounded-lg border border-[#CBD2DC] bg-white px-3 text-sm text-[#141923]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="quick-tb-year" className="block text-xs font-medium text-[#526071]">
                        Год издания *
                      </label>
                      <input
                        id="quick-tb-year"
                        type="number"
                        inputMode="numeric"
                        min={BLUEPRINT_LIMITS.textbookYearMin}
                        max={BLUEPRINT_LIMITS.textbookYearMax}
                        value={quickYear}
                        onChange={(event) => setQuickYear(event.target.value)}
                        placeholder="ГГГГ"
                        className="min-h-[40px] w-full rounded-lg border border-[#CBD2DC] bg-white px-3 text-sm tabular-nums text-[#141923]"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {previewItems.map((item, index) => {
                    const { draft } = item;
                    const isEditing = editingPreviewId === item.id;
                    const isFlagged = Boolean(draft.needsReview) && !item.reviewed;
                    const remainingBroken = draft.brokenGlyphCount ?? countBrokenGlyphs(draft.text);

                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-4 space-y-3 transition-colors ${
                          isFlagged ? 'border-[#E5C9A8] bg-[#FDF7F0]' : 'border-[#E2E6EC] bg-white'
                        }`}
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6E7C8E] tabular-nums">
                            <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-2 pr-1">
                              <input
                                type="checkbox"
                                checked={item.selected}
                                onChange={() => toggleItemSelected(item.id)}
                                className="h-4 w-4 rounded border-[#CBD2DC] accent-[#1E4E68]"
                              />
                              <span className="font-semibold text-[#141923]">Фрагмент {index + 1}</span>
                            </label>
                            <span aria-hidden="true">·</span>
                            <span>{draft.wordCount} слов</span>
                            <span aria-hidden="true">·</span>
                            <label className="inline-flex items-center gap-1">
                              <span>Стр.</span>
                              <input
                                type="number"
                                min={1}
                                max={BLUEPRINT_LIMITS.chunkPageMax}
                                value={draft.page}
                                onChange={(event) =>
                                  updatePreviewField(item.id, {
                                    page: Math.max(1, Number(event.target.value) || 1),
                                  })
                                }
                                className="w-16 rounded border border-[#CBD2DC] bg-white px-1.5 py-0.5 text-xs text-[#141923] tabular-nums"
                              />
                            </label>
                            {remainingBroken > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-[#9F2B2B]">
                                  битых символов: {remainingBroken}
                                </span>
                              </>
                            )}
                            {isFlagged && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-[#8F4F0E]">Требует проверки</span>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-auto">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCleanSingleDraft(item.id)}
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#CBD2DC] bg-white px-3 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                                >
                                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{uiLang === 'ru' ? 'Очистить' : 'Curăță'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleFinishEditingDraft(item.id)}
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#1E4E68] px-3 text-xs font-medium text-white hover:bg-[#173E53] whitespace-nowrap shrink-0"
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Готово</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setEditingPreviewId(item.id)}
                                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>{isFlagged ? 'Исправить' : 'Править'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemovePreview(item.id)}
                              aria-label={`Убрать фрагмент ${index + 1}`}
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6E7C8E] hover:bg-[#FDF2F2] hover:text-[#9F2B2B]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {isFlagged && draft.reviewReasons && draft.reviewReasons.length > 0 && (
                          <p className="text-xs leading-relaxed text-[#8F4F0E]">
                            {draft.reviewReasons.join('; ')}.
                          </p>
                        )}

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            maxLength={BLUEPRINT_LIMITS.chunkChapterMax}
                            value={draft.chapter}
                            onChange={(event) =>
                              updatePreviewField(item.id, { chapter: event.target.value })
                            }
                            placeholder="Глава"
                            className="min-h-[36px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs text-[#141923]"
                          />
                          <input
                            type="text"
                            maxLength={BLUEPRINT_LIMITS.chunkTopicMax}
                            value={draft.topic}
                            onChange={(event) =>
                              updatePreviewField(item.id, { topic: event.target.value })
                            }
                            placeholder="Тема"
                            className="min-h-[36px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs text-[#141923]"
                          />
                        </div>

                        {isEditing ? (
                          <textarea
                            rows={7}
                            maxLength={BLUEPRINT_LIMITS.chunkTextMax}
                            value={draft.text}
                            onChange={(event) => updatePreviewText(item.id, event.target.value)}
                            className="w-full rounded-xl border border-[#CBD2DC] bg-white p-3.5 text-sm leading-relaxed text-[#141923]"
                          />
                        ) : (
                          <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#2F3A4A] line-clamp-4">
                            {draft.text}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
