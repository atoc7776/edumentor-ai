import type { UiLanguage } from '@/src/shared/types';
import { UI_TEXT } from '@/src/shared/i18n';

interface LanguageToggleProps {
  lang: UiLanguage;
  onChange: (lang: UiLanguage) => void;
  compact?: boolean;
}

export function LanguageToggle({ lang, onChange, compact = false }: LanguageToggleProps) {
  const ariaLabel = UI_TEXT[lang].common.langSwitchAria;

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-lg border border-[#E2E6EC] bg-[#F0F2F5] p-0.5 shrink-0"
    >
      {(['ro', 'ru'] as const).map((code) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => onChange(code)}
            aria-pressed={active}
            className={`rounded-md font-semibold uppercase tracking-wide transition-colors whitespace-nowrap shrink-0 ${
              compact ? 'min-h-[30px] px-2 text-[11px]' : 'min-h-[34px] px-2.5 text-xs'
            } ${
              active
                ? 'bg-white text-[#141923] shadow-sm'
                : 'text-[#526071] hover:text-[#141923]'
            }`}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}
