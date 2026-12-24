import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  FileText,
  Loader2,
  Pencil,
  Scissors,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { UI_TEXT, formatGradeLabel, interpolate } from '@/src/shared/i18n';
import type { GradeLevel, StudentLanguage, UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { cleanChunkTextWithFallback } from '../cleanApi';
import {
  analyzeChunkQuality,
  buildTextbookChunksFromPages,
  buildTextbookChunksFromRawText,
  countWords,
} from '../chunker';
import { countBrokenGlyphs, extractTextFromPdfFile, normalizeExtractedText } from '../pdfExtractor';
import type { ChunkDraft, TextbookRecord } from '../types';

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
    quickTextbookMeta?: { title: string; year: number },
  ) => Promise<void>;
}

interface PreviewDraftItem {
  id: string;
  draft: ChunkDraft;
  selected: boolean;
  reviewed: boolean;
}

type ImportMode = 'pdf' | 'text';

function createPreviewItems(drafts: ChunkDraft[]): PreviewDraftItem[] {
  const stamp = Date.now();
  return drafts.map((draft, idx) => ({
    id: `prev_${stamp}_${idx}_${draft.page}`,
    draft,
    // Подозрительные фрагменты блокируются от автоматического массового сохранения
    selected: !draft.needsReview,
    reviewed: false,
  }));
}

function cleanFilenameToTitle(filename: string): string {
  const withoutExt = filename.replace(/\.pdf$/i, '');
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
}: ChunkImportFormProps) {
  const bText = UI_TEXT[uiLang].bulkChunks;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bulkAbortRef = useRef<AbortController | null>(null);
  const autoFilledTitleRef = useRef<string | null>(null);
  const lastIncomingPdfRef = useRef<File | null>(null);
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

  // Если учебник ещё не сохранён — позволяем указать минимум прямо здесь перед сохранением фрагментов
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

  const runBulkFixQueue = useCallback(
    async (queue: PreviewDraftItem[], options?: { auto?: boolean; baseInfo?: string }) => {
      if (queue.length === 0) return;
      if (bulkAbortRef.current) {
        bulkAbortRef.current.abort();
      }
      const total = queue.length;
      const controller = new AbortController();
      bulkAbortRef.current = controller;
      setEditingPreviewId(null);

      let processed = 0;
      let aiCount = 0;
      let localCount = 0;
      let cancelled = false;
      const effectiveLang: StudentLanguage = textbook?.language ?? textbookLanguage;

      try {
        for (let i = 0; i < queue.length; i += 1) {
          const target = queue[i];
          if (controller.signal.aborted) {
            cancelled = true;
            break;
          }
          setBulkFixProgress({ current: i + 1, total, activeId: target.id });

          try {
            const result = await cleanChunkTextWithFallback(target.draft.text, {
              language: effectiveLang,
              uiLang,
              signal: controller.signal,
            });
            if (controller.signal.aborted) {
              cancelled = true;
              break;
            }
            if (result.usedAi) aiCount += 1;
            else localCount += 1;

            const cleanedText = result.text.slice(0, BLUEPRINT_LIMITS.chunkTextMax);
            const remainingBroken = countBrokenGlyphs(cleanedText);
            const report = analyzeChunkQuality(cleanedText, {
              multiColumnDetected: target.draft.multiColumnDetected,
            });
            const resolvedOk = remainingBroken === 0 && !report.tooShort && !report.lowTextRatio;

            setPreviewItems((prev) =>
              prev.map((item) => {
                if (item.id !== target.id) return item;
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
            processed += 1;
          } catch {
            cancelled = true;
            break;
          }
        }
      } finally {
        if (bulkAbortRef.current === controller) {
          bulkAbortRef.current = null;
          setBulkFixProgress(null);
        }
      }

      if (controller.signal.aborted && !cancelled) return;

      const prefix = options?.baseInfo ? `${options.baseInfo} ` : '';
      if (cancelled) {
        setInfo(`${prefix}${interpolate(bText.doneCancelled, { done: processed, total })}`);
      } else if (localCount > 0 && aiCount > 0) {
        setInfo(
          `${prefix}${interpolate(bText.doneWithFallback, {
            count: processed,
            ai: aiCount,
            local: localCount,
          })}`,
        );
      } else if (localCount > 0 && aiCount === 0) {
        setInfo(
          `${prefix}${interpolate(bText.doneWithFallback, {
            count: processed,
            ai: 0,
            local: localCount,
          })}`,
        );
      } else {
        setInfo(`${prefix}${interpolate(bText.doneAll, { count: processed })}`);
      }
    },
    [bText.doneAll, bText.doneCancelled, bText.doneWithFallback, textbook?.language, textbookLanguage, uiLang],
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

  const runPdfExtraction = useCallback(
    async (
      file: File,
      overrides?: { fromPage?: string; toPage?: string; chapter?: string; topic?: string; target?: number },
    ) => {
      setWarning(null);
      setError(null);
      setInfo(null);

      const rawFrom = (overrides?.fromPage ?? fromPage).trim();
      const rawTo = (overrides?.toPage ?? toPage).trim();
      const parsedFrom = rawFrom ? Number(rawFrom) : undefined;
      const parsedTo = rawTo ? Number(rawTo) : undefined;

      if (
        (parsedFrom !== undefined && (!Number.isInteger(parsedFrom) || parsedFrom < 1)) ||
        (parsedTo !== undefined && (!Number.isInteger(parsedTo) || parsedTo < 1))
      ) {
        setError('Номера страниц должны быть целыми положительными числами.');
        return;
      }

      setParsing(true);
      try {
        const result = await extractTextFromPdfFile(file, {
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

        const effectiveTarget = overrides?.target ?? targetWords;
        const drafts = buildTextbookChunksFromPages(result.extractedPages, {
          chapter: overrides?.chapter ?? chapter,
          topic: overrides?.topic ?? topic,
          targetWords: effectiveTarget,
          minWords: 350,
          maxWords: 500,
          overlapWords: 50,
          alreadyNormalized: true,
        });

        if (drafts.length === 0) {
          setPreviewItems([]);
          setWarning(
            'После чистки не осталось связных фрагментов (отсеяны куски короче 50 символов и мусорные блоки). Попробуйте вставить текст вручную.',
          );
          return;
        }

        const items = createPreviewItems(drafts);
        const multiColPages = result.extractedPages.filter((p) => p.multiColumnDetected).length;
        setPreviewItems(items);
        setEditingPreviewId(null);

        const skippedNote =
          result.emptyPageNumbers.length > 0
            ? ` Пустых/мусорных страниц пропущено: ${result.emptyPageNumbers.length}.`
            : '';
        const multiColNote =
          multiColPages > 0 ? ` Обнаружена многоколоночная вёрстка: ${multiColPages} стр.` : '';
        const baseSummary = `Извлечено локально: ${result.extractedPages.length} из ${result.totalPages} стр., ~${result.totalWords} слов. Фрагментов: ${drafts.length}.${multiColNote}${skippedNote}`;

        setInfo(`${baseSummary} ${uiLang === 'ru' ? 'Запущена автоочистка текста…' : 'Curățarea automată a textului a pornit…'}`);
        setParsing(false);
        void runBulkFixQueue(items, { auto: true, baseInfo: baseSummary });
      } finally {
        setParsing(false);
      }
    },
    [chapter, fromPage, runBulkFixQueue, targetWords, toPage, topic, uiLang],
  );

  // Обработка PDF, переданного напрямую с карточки учебника (клик или drag-and-drop на карточку)
  useEffect(() => {
    if (!incomingPdfFile || lastIncomingPdfRef.current === incomingPdfFile) return;
    lastIncomingPdfRef.current = incomingPdfFile;
    setMode('pdf');
    setSelectedFile(incomingPdfFile);
    applyPdfMetadataDefaults(incomingPdfFile);
    void runPdfExtraction(incomingPdfFile);
    onIncomingPdfConsumed?.();
  }, [applyPdfMetadataDefaults, incomingPdfFile, onIncomingPdfConsumed, runPdfExtraction]);

  const handleFileChosen = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Поддерживаются только файлы формата .pdf.');
      return;
    }
    setSelectedFile(file);
    applyPdfMetadataDefaults(file);
    void runPdfExtraction(file);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] ?? null;
    handleFileChosen(file);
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
        flagged > 0 ? ` Подозрительных (сняты с автосохранения): ${flagged}.` : ''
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

    // Если родитель заполнил главу/тему уже после нарезки — подставляем их в пустые поля черновиков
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
      await onCommitChunks(finalizedDrafts, { title: trimmedTitle, year: parsedYear });
    } else {
      await onCommitChunks(finalizedDrafts);
    }

    const savedIdSet = new Set(selectedItems.map((item) => item.id));
    const remainingItems = previewItems.filter((item) => !savedIdSet.has(item.id));
    setEditingPreviewId(null);

    if (remainingItems.length > 0) {
      setPreviewItems(remainingItems);
      setInfo(
        `Сохранено фрагментов: ${finalizedDrafts.length}. Оставлены в предпросмотре для проверки: ${remainingItems.length}.`,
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

  const handleBulkFixAll = async () => {
    if (previewItems.length === 0 || bulkFixProgress) return;
    setError(null);
    setInfo(null);

    const targets = previewItems.filter(
      (item) => Boolean(item.draft.needsReview) && !item.reviewed,
    );
    const queue = targets.length > 0 ? targets : previewItems;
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
    if (!textbook) {
      await onCommitChunks(draftsToSave, {
        title: quickTitle.trim(),
        year: Number(quickYear),
      });
    } else {
      await onCommitChunks(draftsToSave);
    }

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

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-5">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#6E7C8E]">
            {textbook ? textbook.title : `${subjectTitleRo} (${formatGradeLabel(grade, uiLang)})`} · Обработка только в
            браузере (без Firebase Storage и Blaze)
          </p>
          <h3 className="font-editorial text-xl font-semibold text-[#141923]">
            Импорт PDF и нарезка на фрагменты
          </h3>
          <p className="text-sm text-[#526071]">
            Текст извлекается с учётом колонок PDF, очищается один раз при импорте (с полным
            сохранением румынских диакритик ă, â, î, ș, ț) и делится примерно по 350–500 слов.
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
            <span>Загрузить PDF</span>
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
            <span>Вставить текст</span>
          </button>
        </div>

        {/* Общие поля привязки: глава и тема */}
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
            {/* Drag-and-drop зона загрузки PDF */}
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
              onDrop={handleDrop}
              className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                isDragging
                  ? 'border-[#1E4E68] bg-[#E9F0F4]/60'
                  : 'border-[#CBD2DC] bg-[#F6F7F9]'
              }`}
            >
              <input
                ref={fileInputRef}
                id="imp-pdf"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  event.target.value = '';
                  handleFileChosen(file);
                }}
                className="sr-only"
              />

              <div className="mx-auto flex max-w-md flex-col items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-[#1E4E68] border border-[#E2E6EC]">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#141923]">
                    {selectedFile
                      ? selectedFile.name
                      : 'Перетащите PDF-файл сюда или выберите с устройства'}
                  </p>
                  <p className="text-xs text-[#6E7C8E]">
                    {selectedFile
                      ? `${Math.max(1, Math.round(selectedFile.size / 1024))} КБ · локальное чтение без отправки в облако`
                      : 'Поддерживается только текстовый PDF (не скан). Файл остаётся в вашем браузере.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <span>{parsing ? 'Чтение PDF...' : selectedFile ? 'Выбрать другой PDF' : 'Выбрать .pdf файл'}</span>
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
                onClick={() => void runPdfExtraction(selectedFile)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#CBD2DC] bg-white px-5 py-2.5 text-sm font-medium text-[#141923] transition-colors hover:bg-[#F0F2F5] disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Scissors className="h-4 w-4" aria-hidden="true" />
                <span>{parsing ? 'Извлечение...' : 'Перенарезать с новыми параметрами'}</span>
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

        {warning && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-[#E5C9A8] bg-[#FAF3EA] p-4 text-sm text-[#5C3409] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold text-[#8F4F0E]">Проверка импорта</p>
                <p className="leading-relaxed">{warning}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setMode('text');
                setWarning(null);
              }}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[#8F4F0E] px-4 text-xs font-medium text-white hover:bg-[#75400B] whitespace-nowrap shrink-0"
            >
              Вставить текст вручную
            </button>
          </div>
        )}

        {error && (
          <p className="rounded-xl bg-[#FDF2F2] px-4 py-3 text-sm text-[#9F2B2B]" role="alert">
            {error}
          </p>
        )}

        {info && (
          <p className="rounded-xl bg-[#E9F0F4] px-4 py-3 text-sm text-[#1E4E68]">{info}</p>
        )}
      </div>

      {/* Предпросмотр нарезанных фрагментов перед сохранением */}
      {previewItems.length > 0 && (
        <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 space-y-5">
          {/* Панель массовых действий */}
          <div className="rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] p-4 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <h4 className="font-editorial text-lg font-semibold text-[#141923] tabular-nums">
                  Предпросмотр фрагментов ({previewItems.length})
                </h4>
                <p className="text-xs text-[#6E7C8E] tabular-nums">
                  Выбрано к сохранению: {selectedCount} из {previewItems.length}
                  {flaggedCount > 0 && (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span className="font-medium text-[#8F4F0E]">
                        требуют проверки: {flaggedCount}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true"> · </span>
                  {canSyncCloud ? 'запись в textbookChunks (Firestore)' : 'локально (localStorage)'}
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
                    onClick={() => void handleBulkFixAll()}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#1E4E68] bg-white px-4 py-2 text-xs font-semibold text-[#1E4E68] transition-colors hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {flaggedCount > 0
                        ? interpolate(bText.fixFlagged, { count: flaggedCount })
                        : bText.fixAll}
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
                  {busy ? 'Сохранение...' : `Сохранить выбранные (${selectedCount})`}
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

            {bulkFixProgress ? (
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
                    {Math.round((bulkFixProgress.current / bulkFixProgress.total) * 100)}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE4EC]">
                  <div
                    className="h-full rounded-full bg-[#1E4E68] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((bulkFixProgress.current / bulkFixProgress.total) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-[11px] leading-relaxed text-[#526071]">{bText.fixHint}</p>
            )}
          </div>

          {blockedUnselectedCount > 0 && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-[#E5C9A8] bg-[#FDF7F0] px-4 py-3 text-xs leading-relaxed text-[#5C3409]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#8F4F0E]" aria-hidden="true" />
              <span>
                Подозрительные фрагменты ({blockedUnselectedCount}) автоматически сняты с массового
                сохранения. Нажмите «Исправить», проверьте текст и нажмите «Готово», либо отметьте
                галочку вручную (сохранится с флагом <code>needsReview: true</code>).
              </span>
            </div>
          )}

          {!textbook && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] p-4 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="quick-tb-title" className="block text-xs font-medium text-[#526071]">
                  Название учебника (нужно для привязки textbookId) *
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
                  placeholder="Укажите название с обложки учебника"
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
              const cleanedFromSource = Math.max(
                0,
                (draft.sourceBrokenGlyphCount ?? 0) - remainingBroken,
              );

              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    isFlagged
                      ? 'border-[#E5C9A8] bg-[#FDF7F0]'
                      : 'border-[#E2E6EC] bg-white'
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
                      <span aria-hidden="true">·</span>
                      <span className={remainingBroken > 0 ? 'font-medium text-[#9F2B2B]' : ''}>
                        Битых символов: {remainingBroken}
                      </span>
                      {cleanedFromSource > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>очищено из PDF: {cleanedFromSource}</span>
                        </>
                      )}
                      {draft.multiColumnDetected && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>2 колонки</span>
                        </>
                      )}
                      {isFlagged && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#8F4F0E]">Требует проверки</span>
                        </>
                      )}
                      {item.reviewed && !isFlagged && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#1E4E68]">Проверено</span>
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
                            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Дочистить</span>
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
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium whitespace-nowrap shrink-0 ${
                            isFlagged
                              ? 'border border-[#E5C9A8] bg-white text-[#8F4F0E] hover:bg-[#F9EDDE]'
                              : 'border border-[#E2E6EC] bg-white text-[#141923] hover:bg-[#F6F7F9]'
                          }`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isFlagged ? 'Исправить' : 'Править текст'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemovePreview(item.id)}
                        aria-label={`Убрать фрагмент ${index + 1} из предпросмотра`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6E7C8E] hover:bg-[#FDF2F2] hover:text-[#9F2B2B]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {isFlagged && draft.reviewReasons && draft.reviewReasons.length > 0 && (
                    <p className="text-xs leading-relaxed text-[#8F4F0E]">
                      Проверка качества: {draft.reviewReasons.join('; ')}.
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
                    <div className="space-y-1.5">
                      <textarea
                        rows={8}
                        maxLength={BLUEPRINT_LIMITS.chunkTextMax}
                        value={draft.text}
                        onChange={(event) => updatePreviewText(item.id, event.target.value)}
                        className="w-full rounded-xl border border-[#CBD2DC] bg-white p-3.5 text-sm leading-relaxed text-[#141923]"
                      />
                      <p className="text-xs text-[#6E7C8E] tabular-nums">
                        Слов: {draft.wordCount} · Символов: {draft.text.length} /{' '}
                        {BLUEPRINT_LIMITS.chunkTextMax} · Битых символов: {remainingBroken}
                      </p>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#2F3A4A] line-clamp-5">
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
  );
}
