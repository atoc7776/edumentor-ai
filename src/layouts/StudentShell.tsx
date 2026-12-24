import type { ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  ClipboardCheck,
  Home,
  RotateCcw,
  Users,
} from 'lucide-react';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import { ModeToggle } from '@/src/components/ModeToggle';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import type { StudentProfile } from '@/src/modules/profiles';
import { UI_TEXT, formatGradeLabel, getStudentNavItems } from '@/src/shared/i18n';
import type { StudentTabId, UiLanguage } from '@/src/shared/types';

interface StudentShellProps {
  profile: StudentProfile;
  activeTab: StudentTabId;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  testMode: boolean;
  onToggleTestMode: () => void;
  onSelectTab: (tab: StudentTabId) => void;
  onSwitchProfile: () => void;
  onOpenParent: () => void;
  isDemoMode?: boolean;
  onSignInFromDemo?: () => void;
  onExitDemo?: () => void;
  children: ReactNode;
}

const NAV_ICONS: Array<{ id: StudentTabId; icon: typeof Home }> = [
  { id: 'home', icon: Home },
  { id: 'subjects', icon: BookOpen },
  { id: 'tutor', icon: BookOpenCheck },
  { id: 'quizzes', icon: ClipboardCheck },
  { id: 'errors', icon: RotateCcw },
  { id: 'progress', icon: BarChart3 },
];

export function StudentShell({
  profile,
  activeTab,
  uiLang,
  onChangeUiLang,
  testMode,
  onToggleTestMode,
  onSelectTab,
  onSwitchProfile,
  onOpenParent,
  isDemoMode = false,
  onSignInFromDemo,
  onExitDemo,
  children,
}: StudentShellProps) {
  const navLabels = getStudentNavItems(uiLang);
  const c = UI_TEXT[uiLang].common;
  const demoText = UI_TEXT[uiLang].demo;
  const mobileNav = NAV_ICONS.slice(0, 5);

  return (
    <div className="min-h-screen bg-[#F6F7F9] lg:flex" lang={uiLang}>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E2E6EC] lg:bg-white">
        <div className="flex h-16 items-center border-b border-[#E2E6EC] px-6">
          <LogoLongPress
            onLongPress={onToggleTestMode}
            onClick={() => onSelectTab('home')}
            testMode={testMode}
          />
        </div>

        <nav
          className="flex-1 space-y-1 p-4"
          aria-label={uiLang === 'ru' ? 'Основная навигация' : 'Navigare principală'}
        >
          {NAV_ICONS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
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

        <div className="space-y-2 border-t border-[#E2E6EC] p-4">
          <div className="min-w-0 px-2 pb-0.5">
            <p className="truncate text-sm font-semibold text-[#141923]">{profile.displayName}</p>
            <p className="text-xs text-[#6E7C8E]">{formatGradeLabel(profile.grade, uiLang)}</p>
          </div>
          <button
            type="button"
            onClick={onSwitchProfile}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-[#526071] transition-colors hover:bg-[#F6F7F9] hover:text-[#141923] whitespace-nowrap shrink-0"
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{c.switchProfile}</span>
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {isDemoMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#BFD3DF] bg-[#E9F0F4] px-4 py-2 text-xs text-[#173E53] sm:px-6">
            <span className="font-medium leading-snug">{demoText.bannerStudent}</span>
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
            <span className="truncate font-medium">{c.testModeBannerStudent}</span>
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
            <span className="truncate font-semibold text-[#141923]">{profile.displayName}</span>
            <span className="text-[#CBD2DC]" aria-hidden="true">·</span>
            <span className="truncate text-[#6E7C8E]">{formatGradeLabel(profile.grade, uiLang)}</span>
            <span className="text-[#CBD2DC]" aria-hidden="true">·</span>
            <span className="truncate text-[#526071]">{navLabels[activeTab].label}</span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton lang={uiLang} />
            <ModeToggle
              mode="student"
              lang={uiLang}
              onSelectStudent={() => {}}
              onSelectParent={onOpenParent}
            />
            <LanguageToggle lang={uiLang} onChange={onChangeUiLang} compact />
          </div>
        </header>

        {/* Mobile compact top bar */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] bg-white/95 px-3 py-2 backdrop-blur-md lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <LogoLongPress
              onLongPress={onToggleTestMode}
              onClick={() => onSelectTab('home')}
              testMode={testMode}
              className="text-base"
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton lang={uiLang} compact />
            <ModeToggle
              mode="student"
              lang={uiLang}
              compact
              onSelectStudent={() => {}}
              onSelectParent={onOpenParent}
            />
            <LanguageToggle lang={uiLang} onChange={onChangeUiLang} compact />
            <button
              type="button"
              onClick={() => onSelectTab('progress')}
              aria-label={navLabels.progress.label}
              className={`hidden h-8 w-8 items-center justify-center rounded-lg transition-colors sm:flex ${
                activeTab === 'progress'
                  ? 'bg-[#E9F0F4] text-[#1E4E68]'
                  : 'text-[#526071] hover:bg-[#F6F7F9]'
              }`}
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onSwitchProfile}
              aria-label={c.switchProfile}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F6F7F9]"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
          {children}
        </main>

        {/* Mobile bottom tab bar */}
        <nav
          aria-label={uiLang === 'ru' ? 'Нижняя навигация' : 'Navigare inferioară'}
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E2E6EC] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
        >
          <div className="grid h-[60px] grid-cols-5 items-center">
            {mobileNav.map((item) => {
              const Icon = item.icon;
              const active = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex h-full min-w-0 flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                    active ? 'text-[#1E4E68]' : 'text-[#6E7C8E]'
                  }`}
                >
                  <Icon className="h-[19px] w-[19px] shrink-0" aria-hidden="true" />
                  <span className="truncate text-[10px] font-medium leading-tight">
                    {navLabels[item.id].shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
