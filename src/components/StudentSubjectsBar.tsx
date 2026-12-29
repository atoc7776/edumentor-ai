import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, X } from 'lucide-react';
import {
  addStudentSubjectManual,
  removeStudentSubjectManual,
  renameStudentSubjectManual,
  type StudentProfile,
} from '@/src/modules/profiles';
import {
  getSubjectAutocompleteSuggestions,
  resolveSubjectShortTitle,
  resolveSubjectTitle,
  type SubjectAutocompleteSuggestion,
} from '@/src/modules/textbookBase';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';

interface StudentSubjectsBarProps {
  profileId: string;
  grade: GradeLevel;
  uiLang: UiLanguage;
  parentUid: string | null;
  syncCloud: boolean;
  subjectIds: SubjectId[];
  selectedSubjectId: SubjectId;
  isDemoMode?: boolean;
  variant?: 'compact' | 'card';
  onSelectSubject: (subjectId: SubjectId) => void;
  onProfilesUpdated?: (profiles: StudentProfile[], selectedSubjectId?: SubjectId) => void;
}

export function StudentSubjectsBar({
  profileId,
  grade,
  uiLang,
  parentUid,
  syncCloud,
  subjectIds,
  selectedSubjectId,
  isDemoMode = false,
  variant = 'compact',
  onSelectSubject,
  onProfilesUpdated,
}: StudentSubjectsBarProps) {
  const [addingOpen, setAddingOpen] = useState(false);
  const [editingMode, setEditingMode] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<SubjectId | null>(null);
  const [renamingValue, setRenamingValue] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const addContainerRef = useRef<HTMLDivElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);

  const canMutate = !isDemoMode && Boolean(parentUid && parentUid !== 'demo' && parentUid !== 'local');

  const suggestions = useMemo(
    () => getSubjectAutocompleteSuggestions(grade, inputValue, subjectIds),
    [grade, inputValue, subjectIds],
  );

  useEffect(() => {
    if (!addingOpen) return;
    addInputRef.current?.focus();
    const onPointerDown = (event: MouseEvent) => {
      if (addContainerRef.current && !addContainerRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAddingOpen(false);
        setDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [addingOpen]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const handleAddByText = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canMutate || busy) return;
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      const result = await addStudentSubjectManual({
        profileId,
        parentUid,
        syncCloud,
        grade,
        uiLang,
        rawInput: trimmed,
      });
      if (!result) return;
      setInputValue('');
      setDropdownOpen(false);
      setAddingOpen(false);
      if (result.alreadyExists) {
        setNotice(
          uiLang === 'ru'
            ? 'Этот предмет уже есть в списке.'
            : 'Această materie este deja în listă.',
        );
      }
      onProfilesUpdated?.(result.profiles, result.targetSubjectId);
      onSelectSubject(result.targetSubjectId);
    } finally {
      setBusy(false);
    }
  };

  const handlePickSuggestion = async (suggestion: SubjectAutocompleteSuggestion) => {
    if (!canMutate || busy) return;
    setBusy(true);
    try {
      const result = await addStudentSubjectManual({
        profileId,
        parentUid,
        syncCloud,
        grade,
        uiLang,
        explicitSubjectId: suggestion.id,
      });
      if (!result) return;
      setInputValue('');
      setDropdownOpen(false);
      setAddingOpen(false);
      onProfilesUpdated?.(result.profiles, result.targetSubjectId);
      onSelectSubject(result.targetSubjectId);
    } finally {
      setBusy(false);
    }
  };

  const handleCommitRename = async (subjectId: SubjectId) => {
    if (!canMutate || busy) return;
    const trimmed = renamingValue.trim();
    if (!trimmed) {
      setRenamingId(null);
      return;
    }
    setBusy(true);
    try {
      const result = await renameStudentSubjectManual({
        profileId,
        parentUid,
        syncCloud,
        grade,
        uiLang,
        subjectId,
        newTitle: trimmed,
      });
      setRenamingId(null);
      setRenamingValue('');
      if (!result) return;
      const nextSelected =
        selectedSubjectId === subjectId ? result.targetSubjectId : selectedSubjectId;
      onProfilesUpdated?.(result.profiles, nextSelected);
      if (selectedSubjectId === subjectId && result.targetSubjectId !== subjectId) {
        onSelectSubject(result.targetSubjectId);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (subjectId: SubjectId) => {
    if (!canMutate || busy) return;
    setBusy(true);
    try {
      const result = await removeStudentSubjectManual({
        profileId,
        parentUid,
        syncCloud,
        grade,
        subjectId,
      });
      if (!result) return;
      if (result.blockedLast) {
        setNotice(
          uiLang === 'ru'
            ? 'Должен оставаться хотя бы 1 предмет.'
            : 'Trebuie să rămână cel puțin 1 materie.',
        );
        return;
      }
      const nextSelected =
        selectedSubjectId === subjectId ? result.targetSubjectId : selectedSubjectId;
      onProfilesUpdated?.(result.profiles, nextSelected);
      if (selectedSubjectId === subjectId) {
        onSelectSubject(result.targetSubjectId);
      }
    } finally {
      setBusy(false);
    }
  };

  const chipWrapClass =
    variant === 'card'
      ? 'flex flex-wrap items-center gap-2'
      : 'no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-[#E2E6EC] bg-[#F0F2F5] p-1 sm:flex-wrap sm:overflow-visible';

  return (
    <div ref={addContainerRef} className="relative space-y-2">
      <div className={chipWrapClass}>
        {subjectIds.map((id) => {
          const active = id === selectedSubjectId;
          const label =
            variant === 'card'
              ? resolveSubjectTitle(id, uiLang, isDemoMode ? null : parentUid)
              : resolveSubjectShortTitle(id, uiLang, isDemoMode ? null : parentUid);

          if (editingMode && renamingId === id) {
            return (
              <form
                key={id}
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleCommitRename(id);
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#1E4E68] bg-white px-1.5 py-0.5"
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={100}
                  value={renamingValue}
                  onChange={(e) => setRenamingValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setRenamingId(null);
                      setRenamingValue('');
                    }
                  }}
                  aria-label={uiLang === 'ru' ? 'Новое название предмета' : 'Denumire nouă'}
                  className="w-28 bg-transparent px-1 py-0.5 text-xs text-[#141923] outline-none sm:w-36"
                />
                <button
                  type="submit"
                  disabled={busy}
                  aria-label={uiLang === 'ru' ? 'Сохранить' : 'Salvează'}
                  className="flex h-6 w-6 items-center justify-center rounded text-[#1E4E68] hover:bg-[#E9F0F4]"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(null);
                    setRenamingValue('');
                  }}
                  aria-label={uiLang === 'ru' ? 'Отмена' : 'Anulează'}
                  className="flex h-6 w-6 items-center justify-center rounded text-[#6E7C8E] hover:bg-[#F0F2F5]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </form>
            );
          }

          if (variant === 'card') {
            return (
              <div
                key={id}
                className={`inline-flex items-center rounded-xl border transition-colors ${
                  active
                    ? 'border-[#1E4E68] bg-[#1E4E68] text-white'
                    : 'border-[#E2E6EC] bg-[#FAFBFC] text-[#141923] hover:border-[#1E4E68]/50 hover:bg-[#E9F0F4]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSubject(id)}
                  className="inline-flex min-h-[40px] items-center px-3.5 py-1.5 text-sm font-medium whitespace-nowrap"
                >
                  {label}
                </button>
                {editingMode && canMutate && (
                  <div className="flex items-center gap-0.5 pr-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRenamingId(id);
                        setRenamingValue(resolveSubjectTitle(id, uiLang, parentUid));
                      }}
                      aria-label={uiLang === 'ru' ? `Переименовать ${label}` : `Redenumește ${label}`}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                        active ? 'text-white/90 hover:bg-white/20' : 'text-[#526071] hover:bg-[#E2E6EC]'
                      }`}
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRemove(id)}
                      aria-label={uiLang === 'ru' ? `Удалить ${label}` : `Șterge ${label}`}
                      className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                        active ? 'text-white/90 hover:bg-white/20' : 'text-[#9F2B2B] hover:bg-[#FDF2F2]'
                      }`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            );
          }

          return (
            <div
              key={id}
              className={`inline-flex shrink-0 items-center rounded-lg transition-colors ${
                active ? 'bg-white text-[#141923] shadow-sm' : 'text-[#526071] hover:text-[#141923]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectSubject(id)}
                className="min-h-[32px] px-2.5 py-1 text-xs font-medium whitespace-nowrap sm:min-h-[34px] sm:px-3"
              >
                {label}
              </button>
              {editingMode && canMutate && (
                <div className="flex items-center gap-0.5 pr-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRenamingId(id);
                      setRenamingValue(resolveSubjectTitle(id, uiLang, parentUid));
                    }}
                    aria-label={uiLang === 'ru' ? `Переименовать ${label}` : `Redenumește ${label}`}
                    className="flex h-6 w-6 items-center justify-center rounded text-[#526071] hover:bg-[#E9F0F4] hover:text-[#1E4E68]"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemove(id)}
                    aria-label={uiLang === 'ru' ? `Удалить ${label}` : `Șterge ${label}`}
                    className="flex h-6 w-6 items-center justify-center rounded text-[#9F2B2B] hover:bg-[#FDF2F2]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {canMutate && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setAddingOpen((prev) => !prev);
                setDropdownOpen(true);
              }}
              className={`inline-flex items-center gap-1 rounded-lg border border-dashed border-[#CBD2DC] bg-white/80 font-medium text-[#1E4E68] transition-colors hover:border-[#1E4E68]/60 hover:bg-[#E9F0F4] whitespace-nowrap shrink-0 ${
                variant === 'card'
                  ? 'min-h-[40px] rounded-xl px-3 py-1.5 text-xs'
                  : 'min-h-[32px] px-2.5 py-1 text-[11px] sm:min-h-[34px] sm:text-xs'
              }`}
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{uiLang === 'ru' ? 'Добавить' : 'Adaugă'}</span>
            </button>

            <button
              type="button"
              aria-pressed={editingMode}
              title={
                editingMode
                  ? uiLang === 'ru'
                    ? 'Готово'
                    : 'Gata'
                  : uiLang === 'ru'
                    ? 'Переименовать или удалить предметы'
                    : 'Redenumește sau șterge materii'
              }
              onClick={() => {
                setEditingMode((prev) => !prev);
                setRenamingId(null);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border font-medium transition-colors whitespace-nowrap shrink-0 ${
                editingMode
                  ? 'border-[#1E4E68] bg-[#1E4E68] text-white'
                  : 'border-[#E2E6EC] bg-white/80 text-[#526071] hover:border-[#CBD2DC] hover:text-[#141923]'
              } ${
                variant === 'card'
                  ? 'min-h-[40px] rounded-xl px-2.5 text-xs'
                  : 'min-h-[32px] min-w-[32px] px-2 sm:min-h-[34px]'
              }`}
            >
              {editingMode ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{uiLang === 'ru' ? 'Готово' : 'Gata'}</span>
                </>
              ) : (
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        )}
      </div>

      {addingOpen && canMutate && (
        <div className="relative z-40 rounded-xl border border-[#CBD2DC] bg-white p-2.5 shadow-sm">
          <form onSubmit={(e) => void handleAddByText(e)} className="flex items-center gap-2">
            <input
              ref={addInputRef}
              type="text"
              maxLength={100}
              value={inputValue}
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setInputValue(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder={
                uiLang === 'ru'
                  ? 'Введите предмет (напр. Познание мира, Шахматы)...'
                  : 'Introdu materia (ex. Științe, Șah)...'
              }
              className="min-h-[36px] min-w-0 flex-1 rounded-lg border border-[#CBD2DC] bg-[#FAFBFC] px-3 text-xs text-[#141923] placeholder:text-[#8A94A3] outline-none focus:border-[#1E4E68] focus:bg-white sm:text-sm"
            />
            <button
              type="submit"
              disabled={busy || !inputValue.trim()}
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg bg-[#1E4E68] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap"
            >
              {uiLang === 'ru' ? 'Добавить' : 'Adaugă'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingOpen(false);
                setDropdownOpen(false);
                setInputValue('');
              }}
              aria-label={uiLang === 'ru' ? 'Закрыть' : 'Închide'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6E7C8E] hover:bg-[#F0F2F5] hover:text-[#141923]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {dropdownOpen && suggestions.length > 0 && (
            <div className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-[#E2E6EC] bg-[#FAFBFC] py-1">
              <p className="px-2.5 pb-1 text-[10px] font-medium uppercase tracking-wide text-[#6E7C8E]">
                {uiLang === 'ru'
                  ? 'Подсказки (или введите любое своё название)'
                  : 'Sugestii (sau introdu orice altă denumire)'}
              </p>
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePickSuggestion(suggestion)}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[#E9F0F4] disabled:opacity-50"
                >
                  <span className="font-medium text-[#141923]">
                    {uiLang === 'ru' ? suggestion.titleRu : suggestion.titleRo}
                  </span>
                  <span className="truncate text-[11px] text-[#6E7C8E]">
                    {uiLang === 'ru' ? suggestion.titleRo : suggestion.titleRu}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {notice && (
        <p role="status" className="text-[11px] font-medium text-[#8F4F0E]">
          {notice}
        </p>
      )}
    </div>
  );
}
