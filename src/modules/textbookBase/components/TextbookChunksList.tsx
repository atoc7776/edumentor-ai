import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Filter,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { EmptyState } from '@/src/components/EmptyState';
import { UI_TEXT, interpolate } from '@/src/shared/i18n';
import type { StudentLanguage, UiLanguage } from '@/src/shared/types';
import { BLUEPRINT_LIMITS } from '@/src/shared/validation';
import { cleanChunkTextWithFallback, runWithConcurrency } from '../cleanApi';
import { countWords, hasEncodingArtifacts, isBrokenChunkRecord } from '../chunker';
import { countBrokenGlyphs } from '../pdfExtractor';
import { searchTextbookChunks } from '../search';
import { groupChunksByTopic, type TopicGroup } from '../topicGrouper';
import type { TextbookChunkRecord } from '../types';

interface TextbookChunksListProps {
  chunks: TextbookChunkRecord[];
  busy: boolean;
  uiLang?: UiLanguage;
  textbookLanguage?: StudentLanguage;
  onUpdateChunk: (
    chunk: TextbookChunkRecord,
    patch: { chapter: string; topic: string; page: number; text: string; needsReview?: boolean },
  ) => Promise<void>;
  onUpdateChunksBatch?: (
    updates: Array<{
      chunk: TextbookChunkRecord;
      patch: { chapter?: string; topic?: string; page?: number; text?: string; needsReview?: boolean };
    }>,
  ) => Promise<void>;
  onDeleteChunk: (chunkId: string) => Promise<void>;
  onDeleteChunksBatch: (chunkIds: string[]) => Promise<void>;
}

export function TextbookChunksList({
  chunks,
  busy,
  uiLang = 'ru',
  textbookLanguage = 'ro',
  onUpdateChunk,
  onUpdateChunksBatch,
  onDeleteChunk,
  onDeleteChunksBatch,
}: TextbookChunksListProps) {
  const bText = UI_TEXT[uiLang].bulkChunks;
  const bulkAbortRef = useRef<AbortController | null>(null);
  const [query, setQuery] = useState('');
  const [onlyDefective, setOnlyDefective] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Set<string>>(() => new Set());

  // Быстрое переименование темы в одном поле
  const [renamingGroupKey, setRenamingGroupKey] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Редактирование отдельной части
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftChapter, setDraftChapter] = useState('');
  const [draftTopic, setDraftTopic] = useState('');
  const [draftPage, setDraftPage] = useState('1');
  const [draftText, setDraftText] = useState('');
  const [draftNeedsReview, setDraftNeedsReview] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmCleanBroken, setConfirmCleanBroken] = useState(false);
  const [confirmDeleteSelected, setConfirmDeleteSelected] = useState(false);
  const [bulkFixProgress, setBulkFixProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [bulkStatusMessage, setBulkStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      bulkAbortRef.current?.abort();
    };
  }, []);

  const defectiveChunkIds = useMemo(
    () => chunks.filter(isBrokenChunkRecord).map((chunk) => chunk.id),
    [chunks],
  );
  const defectiveIdSet = useMemo(() => new Set(defectiveChunkIds), [defectiveChunkIds]);

  const rawHits = useMemo(() => searchTextbookChunks(chunks, query), [chunks, query]);
  const visibleHits = useMemo(
    () =>
      onlyDefective ? rawHits.filter(({ chunk }) => defectiveIdSet.has(chunk.id)) : rawHits,
    [defectiveIdSet, onlyDefective, rawHits],
  );

  const matchedTermsById = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const hit of visibleHits) {
      map.set(hit.chunk.id, hit.matchedTerms);
    }
    return map;
  }, [visibleHits]);

  const visibleChunks = useMemo(
    () => visibleHits.map((hit) => hit.chunk),
    [visibleHits],
  );

  const topicGroups = useMemo(
    () => groupChunksByTopic(visibleChunks, uiLang),
    [visibleChunks, uiLang],
  );

  const shouldAutoExpandAll =
    query.trim().length > 0 || onlyDefective || topicGroups.length <= 4;

  const isGroupExpanded = (groupKey: string) =>
    shouldAutoExpandAll || expandedGroupKeys.has(groupKey);

  const toggleGroupExpanded = (groupKey: string) => {
    setExpandedGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  // Оставляем только реально существующие ID в текущем выборе
  const activeSelectedIds = useMemo(() => {
    const existing = new Set(chunks.map((c) => c.id));
    return Array.from(selectedIds).filter((id) => existing.has(id));
  }, [chunks, selectedIds]);

  const allVisibleSelected =
    visibleHits.length > 0 && visibleHits.every(({ chunk }) => selectedIds.has(chunk.id));

  const toggleSelected = (chunkId: string) => {
    setConfirmDeleteSelected(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(chunkId)) next.delete(chunkId);
      else next.add(chunkId);
      return next;
    });
  };

  const toggleGroupSelected = (group: TopicGroup) => {
    setConfirmDeleteSelected(false);
    const groupIds = group.chunks.map((c) => c.id);
    const allInGroupSelected = groupIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allInGroupSelected) {
        for (const id of groupIds) next.delete(id);
      } else {
        for (const id of groupIds) next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setConfirmDeleteSelected(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const { chunk } of visibleHits) next.delete(chunk.id);
      } else {
        for (const { chunk } of visibleHits) next.add(chunk.id);
      }
      return next;
    });
  };

  const startRenameGroup = (group: TopicGroup) => {
    setRenamingGroupKey(group.key);
    setRenameDraft(group.isFallbackTitle ? '' : group.title);
    setEditingId(null);
  };

  const handleSaveGroupRename = async (group: TopicGroup) => {
    const nextTopic = renameDraft.trim().slice(0, BLUEPRINT_LIMITS.chunkTopicMax);
    if (!nextTopic || busy) return;

    if (onUpdateChunksBatch) {
      await onUpdateChunksBatch(
        group.chunks.map((chunk) => ({
          chunk,
          patch: { topic: nextTopic },
        })),
      );
    } else {
      for (const chunk of group.chunks) {
        await onUpdateChunk(chunk, {
          chapter: chunk.chapter,
          topic: nextTopic,
          page: chunk.page,
          text: chunk.text,
          needsReview: chunk.needsReview,
        });
      }
    }
    setRenamingGroupKey(null);
    setRenameDraft('');
  };

  const handleConfirmDeleteSelected = async () => {
    if (activeSelectedIds.length === 0) {
      setConfirmDeleteSelected(false);
      return;
    }
    const idsToDelete = [...activeSelectedIds];
    const idSet = new Set(idsToDelete);
    await onDeleteChunksBatch(idsToDelete);
    setSelectedIds(new Set());
    setConfirmDeleteSelected(false);
    if (editingId && idSet.has(editingId)) setEditingId(null);
    if (confirmDeleteId && idSet.has(confirmDeleteId)) setConfirmDeleteId(null);
  };

  const handleConfirmCleanBroken = async () => {
    if (defectiveChunkIds.length === 0) {
      setConfirmCleanBroken(false);
      return;
    }
    await onDeleteChunksBatch(defectiveChunkIds);
    setConfirmCleanBroken(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of defectiveChunkIds) next.delete(id);
      return next;
    });
    if (editingId && defectiveIdSet.has(editingId)) setEditingId(null);
    if (confirmDeleteId && defectiveIdSet.has(confirmDeleteId)) setConfirmDeleteId(null);
  };

  const getBulkTargets = (): TextbookChunkRecord[] => {
    if (activeSelectedIds.length > 0) {
      const selSet = new Set(activeSelectedIds);
      return chunks.filter((c) => selSet.has(c.id));
    }
    if (defectiveChunkIds.length > 0) {
      return chunks.filter((c) => defectiveIdSet.has(c.id));
    }
    return [];
  };

  const handleBulkFixSaved = async () => {
    if (bulkFixProgress || busy || !onUpdateChunksBatch) return;
    const rawTargets = getBulkTargets();
    if (rawTargets.length === 0) return;

    const artifactTargets =
      activeSelectedIds.length > 0
        ? rawTargets
        : rawTargets.filter((c) => hasEncodingArtifacts(c.text, { needsReview: c.needsReview }));
    const targets = artifactTargets.length > 0 ? artifactTargets : rawTargets;

    setBulkStatusMessage(null);
    const controller = new AbortController();
    bulkAbortRef.current = controller;
    const updates: Array<{
      chunk: TextbookChunkRecord;
      patch: { text: string; needsReview: boolean };
    }> = [];
    let aiCount = 0;
    let localCount = 0;
    let cancelled = false;

    setBulkFixProgress({ current: 0, total: targets.length });

    try {
      const outcome = await runWithConcurrency(
        targets,
        4,
        async (chunk) => {
          const result = await cleanChunkTextWithFallback(chunk.text, {
            language: textbookLanguage,
            uiLang,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          if (result.usedAi) aiCount += 1;
          else localCount += 1;
          const remainingBroken = countBrokenGlyphs(result.text);
          updates.push({
            chunk,
            patch: {
              text: result.text,
              needsReview: remainingBroken > 0,
            },
          });
        },
        {
          signal: controller.signal,
          onItemComplete: (done, total) => {
            if (!controller.signal.aborted) {
              setBulkFixProgress({ current: done, total });
            }
          },
        },
      );
      cancelled = outcome.cancelled;
    } finally {
      bulkAbortRef.current = null;
      setBulkFixProgress(null);
    }

    if (updates.length > 0) {
      await onUpdateChunksBatch(updates);
    }

    if (cancelled) {
      setBulkStatusMessage(
        interpolate(bText.doneCancelled, { done: updates.length, total: targets.length }),
      );
    } else if (localCount > 0) {
      setBulkStatusMessage(
        interpolate(bText.doneWithFallback, {
          count: updates.length,
          ai: aiCount,
          local: localCount,
        }),
      );
    } else {
      setBulkStatusMessage(interpolate(bText.updatedCount, { count: updates.length }));
    }
  };

  const handleBulkAcceptSaved = async () => {
    if (bulkFixProgress || busy || !onUpdateChunksBatch) return;
    const targets = getBulkTargets();
    if (targets.length === 0) return;

    const updates = targets
      .filter((chunk) => countBrokenGlyphs(chunk.text) === 0 && chunk.text.trim().length > 0)
      .map((chunk) => ({
        chunk,
        patch: {
          text: chunk.text.trim(),
          needsReview: false,
        },
      }));

    if (updates.length === 0) {
      setBulkStatusMessage(bText.acceptNoneClean);
      return;
    }

    await onUpdateChunksBatch(updates);
    setSelectedIds(new Set());
    const remaining = targets.length - updates.length;
    setBulkStatusMessage(
      remaining > 0
        ? interpolate(bText.acceptBlocked, { saved: updates.length, remaining })
        : interpolate(bText.updatedCount, { count: updates.length }),
    );
  };

  const startEdit = (chunk: TextbookChunkRecord) => {
    setEditingId(chunk.id);
    setRenamingGroupKey(null);
    setDraftChapter(chunk.chapter);
    setDraftTopic(chunk.topic);
    setDraftPage(String(chunk.page));
    setDraftText(chunk.text);
    setDraftNeedsReview(Boolean(chunk.needsReview) && countBrokenGlyphs(chunk.text) > 0);
    setConfirmDeleteId(null);
  };

  const handleSave = async (chunk: TextbookChunkRecord) => {
    const trimmedText = draftText.trim();
    if (!trimmedText) return;
    const parsedPage = Number(draftPage);
    await onUpdateChunk(chunk, {
      chapter: draftChapter,
      topic: draftTopic,
      page: Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : chunk.page,
      text: trimmedText,
      needsReview: countBrokenGlyphs(trimmedText) > 0 ? true : draftNeedsReview,
    });
    setEditingId(null);
  };

  if (chunks.length === 0) {
    return (
      <EmptyState
        icon={Search}
        meta={uiLang === 'ru' ? '0 тем в базе' : '0 teme în bază'}
        title={uiLang === 'ru' ? 'Темы ещё не добавлены' : 'Nicio temă adăugată încă'}
        description={
          uiLang === 'ru'
            ? 'Перейдите во вкладку «Импорт PDF / текста», чтобы загрузить учебник — темы определятся автоматически.'
            : 'Mergi la fila „Import PDF / text” pentru a încărca manualul — temele se vor grupa automat.'
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Поиск, фильтр и массовые действия */}
      <div className="rounded-2xl border border-[#E2E6EC] bg-white p-4 sm:p-5 space-y-3">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#6E7C8E]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={
              uiLang === 'ru'
                ? 'Поиск по темам, главам или тексту учебника...'
                : 'Căutare după teme, capitole sau text...'
            }
            className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] pl-10 pr-10 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={uiLang === 'ru' ? 'Очистить поиск' : 'Șterge căutarea'}
              className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-lg text-[#6E7C8E] hover:bg-[#E2E6EC] hover:text-[#141923]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs text-[#6E7C8E] tabular-nums">
              {uiLang === 'ru'
                ? `Тем / разделов: ${topicGroups.length} (частей: ${visibleChunks.length})`
                : `Teme / secțiuni: ${topicGroups.length} (părți: ${visibleChunks.length})`}
              {defectiveChunkIds.length > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-medium text-[#8F4F0E]">
                    {uiLang === 'ru'
                      ? `к проверке: ${defectiveChunkIds.length}`
                      : `de verificat: ${defectiveChunkIds.length}`}
                  </span>
                </>
              )}
            </p>
            <p className="text-[11px] text-[#6E7C8E]">
              {uiLang === 'ru'
                ? 'Темы сгруппированы с диапазонами страниц. Нажмите на карандаш рядом с названием, чтобы быстро переименовать раздел.'
                : 'Temele sunt grupate cu intervale de pagini. Apasă creionul de lângă titlu pentru a redenumi rapid secțiunea.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onUpdateChunksBatch && (activeSelectedIds.length > 0 || defectiveChunkIds.length > 0) && (
              <>
                {bulkFixProgress ? (
                  <button
                    type="button"
                    onClick={() => bulkAbortRef.current?.abort()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E8C6C6] bg-[#FDF2F2] px-3.5 text-xs font-semibold text-[#9F2B2B] hover:bg-[#F9E4E4] whitespace-nowrap shrink-0"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{bText.cancelFix}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkFixSaved()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#1E4E68] bg-white px-3.5 text-xs font-semibold text-[#1E4E68] hover:bg-[#E9F0F4] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {interpolate(bText.fixFlagged, {
                        count:
                          activeSelectedIds.length > 0
                            ? activeSelectedIds.length
                            : defectiveChunkIds.length,
                      })}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy || bulkFixProgress !== null}
                  onClick={() => void handleBulkAcceptSaved()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#1E4E68] px-3.5 text-xs font-semibold text-white hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {interpolate(bText.acceptFlagged, {
                      count:
                        activeSelectedIds.length > 0
                          ? activeSelectedIds.length
                          : defectiveChunkIds.length,
                    })}
                  </span>
                </button>
              </>
            )}

            {(defectiveChunkIds.length > 0 || onlyDefective) && (
              <button
                type="button"
                onClick={() => {
                  setOnlyDefective((prev) => !prev);
                  setConfirmDeleteSelected(false);
                }}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  onlyDefective
                    ? 'border-[#8F4F0E] bg-[#8F4F0E] text-white'
                    : 'border-[#E2E6EC] bg-white text-[#141923] hover:bg-[#F6F7F9]'
                }`}
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {onlyDefective
                    ? uiLang === 'ru'
                      ? `Показать все (${chunks.length})`
                      : `Arată toate (${chunks.length})`
                    : uiLang === 'ru'
                      ? `Только к проверке (${defectiveChunkIds.length})`
                      : `Doar de verificat (${defectiveChunkIds.length})`}
                </span>
              </button>
            )}

            {activeSelectedIds.length > 0 &&
              (confirmDeleteSelected ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmDeleteSelected()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#9F2B2B] px-3.5 text-xs font-medium text-white hover:bg-[#822121] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {uiLang === 'ru'
                        ? `Подтвердить (${activeSelectedIds.length})`
                        : `Confirmă (${activeSelectedIds.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmDeleteSelected(false)}
                    className="min-h-[38px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                  >
                    {uiLang === 'ru' ? 'Отмена' : 'Anulează'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setConfirmCleanBroken(false);
                    setConfirmDeleteSelected(true);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E8C6C6] bg-[#FDF2F2] px-3.5 text-xs font-medium text-[#9F2B2B] hover:bg-[#F9E4E4] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {uiLang === 'ru'
                      ? `Удалить выбранные (${activeSelectedIds.length})`
                      : `Șterge selectate (${activeSelectedIds.length})`}
                  </span>
                </button>
              ))}

            {defectiveChunkIds.length > 0 && activeSelectedIds.length === 0 &&
              (confirmCleanBroken ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmCleanBroken()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#9F2B2B] px-3.5 text-xs font-medium text-white hover:bg-[#822121] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {uiLang === 'ru'
                        ? `Удалить битые (${defectiveChunkIds.length})`
                        : `Șterge defecte (${defectiveChunkIds.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmCleanBroken(false)}
                    className="min-h-[38px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                  >
                    {uiLang === 'ru' ? 'Отмена' : 'Anulează'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmCleanBroken(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5C9A8] bg-[#FDF7F0] px-3.5 text-xs font-medium text-[#8F4F0E] hover:bg-[#F9EDDE] disabled:opacity-50 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {uiLang === 'ru'
                      ? `Очистить битые (${defectiveChunkIds.length})`
                      : `Curăță defecte (${defectiveChunkIds.length})`}
                  </span>
                </button>
              ))}
          </div>
        </div>

        {bulkFixProgress && (
          <div className="space-y-1.5 rounded-xl bg-[#F6F7F9] p-3">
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
        )}

        {bulkStatusMessage && (
          <p className="rounded-xl bg-[#E9F0F4] px-3.5 py-2.5 text-xs text-[#1E4E68]">
            {bulkStatusMessage}
          </p>
        )}

        {visibleHits.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E6EC] pt-2.5 text-xs text-[#526071]">
            <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAllVisible}
                className="h-4 w-4 rounded border-[#CBD2DC] accent-[#1E4E68]"
              />
              <span className="tabular-nums">
                {uiLang === 'ru'
                  ? `Выбрать все темы (${topicGroups.length})`
                  : `Selectează toate temele (${topicGroups.length})`}
              </span>
            </label>
            {activeSelectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedIds(new Set());
                  setConfirmDeleteSelected(false);
                }}
                className="text-xs font-medium text-[#1E4E68] hover:underline"
              >
                {uiLang === 'ru' ? 'Снять выбор' : 'Deselectează'}
              </button>
            )}
          </div>
        )}
      </div>

      {topicGroups.length === 0 ? (
        <EmptyState
          icon={Search}
          meta={onlyDefective ? (uiLang === 'ru' ? 'Фильтр: к проверке' : 'Filtru: de verificat') : `«${query.trim()}»`}
          title={
            onlyDefective
              ? uiLang === 'ru'
                ? 'Проблемные разделы не найдены'
                : 'Nicio secțiune problematică'
              : uiLang === 'ru'
                ? 'Совпадений не найдено'
                : 'Nu s-au găsit rezultate'
          }
          description={
            onlyDefective
              ? uiLang === 'ru'
                ? 'Все сохранённые темы прошли проверку.'
                : 'Toate temele salvate au trecut verificarea.'
              : uiLang === 'ru'
                ? 'Попробуйте другое ключевое слово или более короткую основу слова.'
                : 'Încearcă alt cuvânt cheie.'
          }
        />
      ) : (
        <div className="space-y-3">
          {topicGroups.map((group) => {
            const expanded = isGroupExpanded(group.key);
            const isRenaming = renamingGroupKey === group.key;
            const groupIds = group.chunks.map((c) => c.id);
            const selectedInGroup = groupIds.filter((id) => selectedIds.has(id)).length;
            const allInGroupSelected = groupIds.length > 0 && selectedInGroup === groupIds.length;
            const partsLabel =
              group.parts.length > 1
                ? uiLang === 'ru'
                  ? `${group.parts.length} ${group.parts.length <= 4 ? 'части' : 'частей'}`
                  : `${group.parts.length} părți`
                : null;

            return (
              <div
                key={group.key}
                className={`overflow-hidden rounded-2xl border bg-white ${
                  group.needsReviewCount > 0 ? 'border-[#E5C9A8]' : 'border-[#E2E6EC]'
                }`}
              >
                {/* Заголовок темы */}
                <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <input
                      type="checkbox"
                      checked={allInGroupSelected}
                      onChange={() => toggleGroupSelected(group)}
                      aria-label={group.title}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-[#CBD2DC] accent-[#1E4E68]"
                    />

                    {isRenaming ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveGroupRename(group);
                        }}
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          autoFocus
                          maxLength={BLUEPRINT_LIMITS.chunkTopicMax}
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          placeholder={
                            uiLang === 'ru'
                              ? `Название темы (${group.pageRangeLabel})`
                              : `Titlul temei (${group.pageRangeLabel})`
                          }
                          className="min-h-[38px] min-w-[200px] flex-1 rounded-lg border border-[#1E4E68] bg-white px-3 text-sm text-[#141923]"
                        />
                        <button
                          type="submit"
                          disabled={busy || !renameDraft.trim()}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#1E4E68] px-3.5 text-xs font-medium text-white hover:bg-[#173E53] disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{uiLang === 'ru' ? 'Сохранить' : 'Salvează'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingGroupKey(null)}
                          className="min-h-[38px] rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9]"
                        >
                          {uiLang === 'ru' ? 'Отмена' : 'Anulează'}
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleGroupExpanded(group.key)}
                        className="min-w-0 flex-1 space-y-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-editorial text-base font-semibold text-[#141923] sm:text-lg">
                            {group.title}
                          </span>
                          {!group.isFallbackTitle && (
                            <span className="text-xs font-medium text-[#526071] tabular-nums">
                              ({group.pageRangeLabel})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E7C8E] tabular-nums">
                          {group.chapter && <span>{group.chapter}</span>}
                          {group.chapter && <span aria-hidden="true">·</span>}
                          <span>
                            {group.totalWords} {uiLang === 'ru' ? 'слов' : 'cuvinte'}
                          </span>
                          {partsLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{partsLabel}</span>
                            </>
                          )}
                          {group.isFallbackTitle && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#526071]">
                                {uiLang === 'ru' ? 'без заголовка' : 'fără titlu'}
                              </span>
                            </>
                          )}
                          {group.needsReviewCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#8F4F0E]">
                                {uiLang === 'ru'
                                  ? `к проверке: ${group.needsReviewCount}`
                                  : `de verificat: ${group.needsReviewCount}`}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    )}
                  </div>

                  {!isRenaming && (
                    <div className="flex items-center gap-1.5 pl-7 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => startRenameGroup(group)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white px-3 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                        title={uiLang === 'ru' ? 'Переименовать тему' : 'Redenumește tema'}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{uiLang === 'ru' ? 'Переименовать' : 'Redenumește'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleGroupExpanded(group.key)}
                        aria-expanded={expanded}
                        className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] text-[#526071] hover:text-[#141923]"
                        aria-label={expanded ? 'Свернуть тему' : 'Развернуть тему'}
                      >
                        {expanded ? (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {/* Части внутри темы */}
                {expanded && (
                  <div className="divide-y divide-[#E2E6EC] border-t border-[#E2E6EC] bg-[#FAFBFC]">
                    {group.parts.map((part) => {
                      const chunk = part.chunk;
                      const isEditing = editingId === chunk.id;
                      const isConfirmDelete = confirmDeleteId === chunk.id;
                      const isDefective = defectiveIdSet.has(chunk.id);
                      const isSelected = selectedIds.has(chunk.id);
                      const brokenChars = countBrokenGlyphs(chunk.text);
                      const matchedTerms = matchedTermsById.get(chunk.id) ?? [];

                      return (
                        <div
                          key={chunk.id}
                          className={`p-4 sm:p-5 space-y-3 ${isDefective ? 'bg-[#FDF9F3]' : ''}`}
                        >
                          {isEditing ? (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <input
                                  type="text"
                                  maxLength={BLUEPRINT_LIMITS.chunkChapterMax}
                                  value={draftChapter}
                                  onChange={(event) => setDraftChapter(event.target.value)}
                                  placeholder={uiLang === 'ru' ? 'Глава' : 'Capitol'}
                                  className="min-h-[40px] rounded-lg border border-[#CBD2DC] bg-white px-3 text-sm"
                                />
                                <input
                                  type="text"
                                  maxLength={BLUEPRINT_LIMITS.chunkTopicMax}
                                  value={draftTopic}
                                  onChange={(event) => setDraftTopic(event.target.value)}
                                  placeholder={uiLang === 'ru' ? 'Тема' : 'Temă'}
                                  className="min-h-[40px] rounded-lg border border-[#CBD2DC] bg-white px-3 text-sm"
                                />
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={BLUEPRINT_LIMITS.chunkPageMax}
                                  value={draftPage}
                                  onChange={(event) => setDraftPage(event.target.value)}
                                  placeholder={uiLang === 'ru' ? 'Стр.' : 'Pag.'}
                                  className="min-h-[40px] rounded-lg border border-[#CBD2DC] bg-white px-3 text-sm tabular-nums"
                                />
                              </div>
                              <textarea
                                rows={7}
                                maxLength={BLUEPRINT_LIMITS.chunkTextMax}
                                value={draftText}
                                onChange={(event) => setDraftText(event.target.value)}
                                className="w-full rounded-xl border border-[#CBD2DC] bg-white p-3.5 text-sm leading-relaxed text-[#141923]"
                              />
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap items-center gap-3 text-xs text-[#6E7C8E] tabular-nums">
                                  <span>
                                    {uiLang === 'ru' ? 'Слов' : 'Cuvinte'}: {countWords(draftText)} · {draftText.length} /{' '}
                                    {BLUEPRINT_LIMITS.chunkTextMax}
                                  </span>
                                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#526071]">
                                    <input
                                      type="checkbox"
                                      checked={draftNeedsReview}
                                      onChange={(event) => setDraftNeedsReview(event.target.checked)}
                                      className="h-3.5 w-3.5 rounded border-[#CBD2DC] accent-[#8F4F0E]"
                                    />
                                    <span>
                                      {uiLang === 'ru' ? 'Оставить флаг проверки' : 'Păstrează verificarea'}
                                    </span>
                                  </label>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busy || !draftText.trim()}
                                    onClick={() => void handleSave(chunk)}
                                    className="min-h-[38px] rounded-lg bg-[#1E4E68] px-4 text-xs font-medium text-white hover:bg-[#173E53] disabled:opacity-50 whitespace-nowrap shrink-0"
                                  >
                                    {uiLang === 'ru' ? 'Сохранить' : 'Salvează'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingId(null)}
                                    className="min-h-[38px] rounded-lg border border-[#E2E6EC] bg-white px-4 text-xs font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                                  >
                                    {uiLang === 'ru' ? 'Отмена' : 'Anulează'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6E7C8E] tabular-nums">
                                    <label className="inline-flex min-h-[26px] cursor-pointer items-center gap-2 pr-1">
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleSelected(chunk.id)}
                                        aria-label={part.displayTitle}
                                        className="h-4 w-4 rounded border-[#CBD2DC] accent-[#1E4E68]"
                                      />
                                      <span className="font-semibold text-[#141923]">
                                        {part.partCount > 1
                                          ? `${part.partLabel} (${part.pageRangeLabel})`
                                          : part.pageRangeLabel}
                                      </span>
                                    </label>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {chunk.wordCount} {uiLang === 'ru' ? 'слов' : 'cuv.'}
                                    </span>
                                    {brokenChars > 0 && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-medium text-[#9F2B2B]">
                                          {uiLang === 'ru'
                                            ? `битых символов: ${brokenChars}`
                                            : `caractere defecte: ${brokenChars}`}
                                        </span>
                                      </>
                                    )}
                                    {(chunk.needsReview || isDefective) && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="font-medium text-[#8F4F0E]">
                                          {uiLang === 'ru' ? 'Требует проверки' : 'De verificat'}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  {matchedTerms.length > 0 && (
                                    <p className="text-xs text-[#1E4E68]">
                                      {uiLang === 'ru' ? 'Совпадения' : 'Potriviri'}: {matchedTerms.join(', ')}
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => startEdit(chunk)}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white px-2.5 text-xs font-medium text-[#141923] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>{uiLang === 'ru' ? 'Править' : 'Editează'}</span>
                                  </button>
                                  {isConfirmDelete ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => {
                                          void onDeleteChunk(chunk.id);
                                          setConfirmDeleteId(null);
                                        }}
                                        className="min-h-[34px] rounded-lg bg-[#9F2B2B] px-2.5 text-xs font-medium text-white hover:bg-[#822121] whitespace-nowrap shrink-0"
                                      >
                                        {uiLang === 'ru' ? 'Удалить' : 'Șterge'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="min-h-[34px] rounded-lg border border-[#E2E6EC] bg-white px-2.5 text-xs font-medium text-[#526071] whitespace-nowrap shrink-0"
                                      >
                                        {uiLang === 'ru' ? 'Отмена' : 'Anulează'}
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(chunk.id)}
                                      aria-label={uiLang === 'ru' ? 'Удалить часть' : 'Șterge partea'}
                                      className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-[#E2E6EC] bg-white text-[#9F2B2B] hover:bg-[#FDF2F2]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#2F3A4A]">
                                {chunk.text}
                              </p>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
