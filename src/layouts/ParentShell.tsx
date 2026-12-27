import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ClipboardList,
  Compass,
  History,
  Lightbulb,
  Lock,
  Menu,
  Settings,
  TrendingUp,
  X,
} from 'lucide-react';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import { ModeToggle } from '@/src/components/ModeToggle';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import { UI_TEXT, getParentNavItems } from '@/src/shared/i18n';
import type { ParentSectionId, UiLanguage } from '@/src/shared/types';

interface ParentShellProps {
  activeSection: ParentSectionId;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  testMode: boolean;
  onToggleTestMode: () => void;
  onSelectSection: (section: ParentSectionId) => void;
  onExitParent: () => void;
  onLockParent?: () => void;
  isDemoMode?: boolean;
  onSignInFromDemo?: () => void;
  onExitDemo?: () => void;
  children: ReactNode;
}

const PARENT_NAV_ICONS: Array<{ id: ParentSectionId; icon: typeof Compass }> = [
  { id: 'overview', icon: Compass },
  { id: 'yearly_progress', icon: TrendingUp },
  { id: 'quizzes', icon: ClipboardList },
  { id: 'history', icon: History },
  { id: 'problem_topics', icon: AlertCircle },
  { id: 'recommendations', icon: Lightbulb },
  { id: 'settings', icon: Settings },
];

export function ParentShell({
  activeSection,
  uiLang,
  onChangeUiLang,
  testMode,
  onToggleTestMode,
  onSelectSection,
  onExitParent,
  onLockParent,
  isDemoMode = false,
  onSignInFromDemo,
  onExitDemo,
  children,
}: ParentShellProps) {
  const navLabels = getParentNavItems(uiLang);
  const c = UI_TEXT[uiLang].common;
  const demoText = UI_TEXT[uiLang].demo;
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const handleSelectSection = (section: ParentSectionId) => {
    onSelectSection(section);
    setMenuOpen(false);
  };

  const lockLabel = uiLang === 'ru' ? 'Выйти / Заблокировать' : 'Ieși / Blochează';

  return (
    <div className="min-h-screen overscroll-y-none bg-[#F6F7F9] lg:flex" lang={uiLang}>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E2E6EC] lg:bg-white">
        <div className="flex h-16 items-center border-b border-[#E2E6EC] px-6">
          <LogoLongPress onLongPress={onToggleTestMode} testMode={testMode} />
        </div>

        <nav
          className="flex-1 space-y-1 p-4"
          aria-label={uiLang === 'ru' ? 'Разделы родителя' : 'Secțiunile părintelui'}
        >
          {PARENT_NAV_ICONS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#E9F0F4] text-[#1E4E68]'
                    : 'text-[#526071] hover:bg-[#F6F7F9] hover:text-[#141923]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{navLabels[item.id].label}</span>
              </button>
            );
          })}
        </nav>

        {!isDemoMode && onLockParent && (
          <div className="border-t border-[#E2E6EC] p-4">
            <button
              type="button"
              onClick={onLockParent}
              className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-3.5 text-xs font-medium text-[#526071] transition-colors hover:border-[#CBD2DC] hover:bg-[#F0F2F5] hover:text-[#141923]"
            >
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{lockLabel}</span>
            </button>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {isDemoMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#BFD3DF] bg-[#E9F0F4] px-4 py-2 text-xs text-[#173E53] sm:px-6">
            <span className="font-medium leading-snug">{demoText.bannerParent}</span>
            <div className="flex items-center gap-2 shrink-0">
              {onSignInFromDemo && (
                <button
                  type="button"
                  onClick={onSignInFromDemo}
                  className="rounded-lg bg-[#1E4E68] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#173E53] whitespace-nowrap"
                >
                  {demoText.signInBtn}
                </button>
              )}
              {onExitDemo && (
                <button
                  type="button"
                  onClick={onExitDemo}
                  className="font-semibold text-[#173E53] hover:underline whitespace-nowrap"
                >
                  {demoText.exitDemo}
                </button>
              )}
            </div>
          </div>
        )}

        {testMode && (
          <div className="flex items-center justify-between gap-4 border-b border-[#E5C9A8] bg-[#FAF3EA] px-4 py-1.5 text-xs text-[#5C3409] sm:px-6">
            <span className="truncate font-medium">{c.testModeBannerParent}</span>
            <button
              type="button"
              onClick={onToggleTestMode}
              className="font-semibold text-[#8F4F0E] hover:underline whitespace-nowrap shrink-0"
            >
              {c.off}
            </button>
          </div>
        )}

        {/* Desktop sticky top header */}
        <header className="sticky top-0 z-30 hidden h-16 items-center justify-between gap-4 border-b border-[#E2E6EC] bg-white/95 px-6 backdrop-blur-md lg:flex lg:px-10">
          <div className="flex min-w-0 items-center gap-2.5 text-sm">
            <span className="truncate font-semibold text-[#141923]">{c.parentCabinet}</span>
            <span className="text-[#CBD2DC]" aria-hidden="true">·</span>
            <span className="truncate text-[#526071]">{navLabels[activeSection].label}</span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton lang={uiLang} />
            <ModeToggle
              mode="parent"
              lang={uiLang}
              onSelectStudent={onExitParent}
              onSelectParent={() => {}}
            />
            <LanguageToggle lang={uiLang} onChange={onChangeUiLang} compact />
            {!isDemoMode && onLockParent && (
              <button
                type="button"
                onClick={onLockParent}
                title={lockLabel}
                aria-label={lockLabel}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] text-[#526071] transition-colors hover:border-[#CBD2DC] hover:bg-[#E9F0F4] hover:text-[#1E4E68]"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* Mobile compact top bar with burger menu */}
        <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-md lg:hidden">
          <div className="flex w-full min-w-0 items-center gap-2 px-2.5 py-2 sm:px-3">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={uiLang === 'ru' ? 'Открыть меню разделов' : 'Deschide meniul secțiunilor'}
              aria-expanded={menuOpen}
              aria-controls="parent-mobile-menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] text-[#141923] transition-colors hover:bg-[#E9F0F4] hover:text-[#1E4E68]"
            >
              <Menu className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
            <div className="min-w-0 flex-1 overflow-hidden">
              <LogoLongPress
                onLongPress={onToggleTestMode}
                testMode={testMode}
                responsiveShort
                className="w-full text-[15px] sm:text-base"
              />
            </div>
            <div className="flex shrink-0 items-center gap-1 whitespace-nowrap sm:gap-1.5">
              <PWAInstallButton lang={uiLang} compact />
              <ModeToggle
                mode="parent"
                lang={uiLang}
                compact
                onSelectStudent={onExitParent}
                onSelectParent={() => {}}
              />
              <LanguageToggle lang={uiLang} onChange={onChangeUiLang} compact />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>

      {menuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            id="parent-mobile-menu"
            aria-label={uiLang === 'ru' ? 'Разделы родителя' : 'Secțiunile părintelui'}
          >
            <button
              type="button"
              aria-label={uiLang === 'ru' ? 'Закрыть меню' : 'Închide meniul'}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 bg-[#141923]/35 backdrop-blur-[1px]"
            />
            <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-xl [padding-top:env(safe-area-inset-top)] [padding-bottom:env(safe-area-inset-bottom)]">
              <div className="flex h-14 items-center justify-between border-b border-[#E2E6EC] px-4">
                <span className="truncate text-sm font-semibold text-[#141923]">
                  {c.parentCabinet}
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label={uiLang === 'ru' ? 'Закрыть меню' : 'Închide meniul'}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#526071] transition-colors hover:bg-[#F6F7F9] hover:text-[#141923]"
                >
                  <X className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
              </div>
              <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                {PARENT_NAV_ICONS.map((item) => {
                  const Icon = item.icon;
                  const active = item.id === activeSection;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectSection(item.id)}
                      className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                        active
                          ? 'bg-[#E9F0F4] text-[#1E4E68]'
                          : 'text-[#526071] hover:bg-[#F6F7F9] hover:text-[#141923]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{navLabels[item.id].label}</span>
                    </button>
                  );
                })}
              </nav>
              {!isDemoMode && onLockParent && (
                <div className="border-t border-[#E2E6EC] p-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLockParent();
                    }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] px-3.5 text-sm font-medium text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923]"
                  >
                    <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{lockLabel}</span>
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
