import { GraduationCap, Shield } from 'lucide-react';
import { UI_TEXT } from '@/src/shared/i18n';
import type { UiLanguage } from '@/src/shared/types';

export type ActiveAppMode = 'student' | 'parent';

interface ModeToggleProps {
  mode: ActiveAppMode;
  lang: UiLanguage;
  onSelectStudent: () => void;
  onSelectParent: () => void;
  compact?: boolean;
}

export function ModeToggle({
  mode,
  lang,
  onSelectStudent,
  onSelectParent,
  compact = false,
}: ModeToggleProps) {
  const c = UI_TEXT[lang].common;
  const btnBase = compact
    ? 'inline-flex min-h-[28px] sm:min-h-[30px] items-center gap-1 rounded-md px-1.5 sm:px-2 text-[10px] sm:text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0'
    : 'inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0';

  return (
    <div
      role="group"
      aria-label={c.modeSwitchAria}
      className="inline-flex items-center rounded-lg border border-[#E2E6EC] bg-[#F0F2F5] p-0.5 whitespace-nowrap shrink-0"
    >
      <button
        type="button"
        onClick={onSelectStudent}
        aria-pressed={mode === 'student'}
        className={`${btnBase} ${
          mode === 'student'
            ? 'bg-white text-[#1E4E68] shadow-sm'
            : 'text-[#526071] hover:text-[#141923]'
        }`}
      >
        <GraduationCap
          className={compact ? 'hidden h-3 w-3 shrink-0 sm:block sm:h-3.5 sm:w-3.5' : 'h-3.5 w-3.5 shrink-0'}
          aria-hidden="true"
        />
        <span>{c.studentMode}</span>
      </button>
      <button
        type="button"
        onClick={onSelectParent}
        aria-pressed={mode === 'parent'}
        className={`${btnBase} ${
          mode === 'parent'
            ? 'bg-white text-[#1E4E68] shadow-sm'
            : 'text-[#526071] hover:text-[#141923]'
        }`}
      >
        <Shield
          className={compact ? 'hidden h-3 w-3 shrink-0 sm:block sm:h-3.5 sm:w-3.5' : 'h-3.5 w-3.5 shrink-0'}
          aria-hidden="true"
        />
        <span>{c.parentMode}</span>
      </button>
    </div>
  );
}
