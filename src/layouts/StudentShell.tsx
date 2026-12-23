import type { ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  BookOpenCheck,
  ClipboardCheck,
  Home,
  RotateCcw,
  Shield,
  Users,
} from 'lucide-react';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import type { StudentProfile } from '@/src/modules/profiles';
import type { StudentTabId } from '@/src/shared/types';

interface StudentShellProps {
  profile: StudentProfile;
  activeTab: StudentTabId;
  testMode: boolean;
  onToggleTestMode: () => void;
  onSelectTab: (tab: StudentTabId) => void;
  onSwitchProfile: () => void;
  onOpenParent: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: StudentTabId; label: string; shortLabel: string; icon: typeof Home }> = [
  { id: 'home', label: 'Acasă', shortLabel: 'Acasă', icon: Home },
  { id: 'subjects', label: 'Materii', shortLabel: 'Materii', icon: BookOpen },
  { id: 'tutor', label: 'Lecții și sarcini', shortLabel: 'Lecții', icon: BookOpenCheck },
  { id: 'quizzes', label: 'Teste', shortLabel: 'Teste', icon: ClipboardCheck },
  { id: 'errors', label: 'Repetarea greșelilor', shortLabel: 'Greșeli', icon: RotateCcw },
  { id: 'progress', label: 'Progres', shortLabel: 'Progres', icon: BarChart3 },
];

const MOBILE_NAV_ITEMS = NAV_ITEMS.slice(0, 5);

export function StudentShell({
  profile,
  activeTab,
  testMode,
  onToggleTestMode,
  onSelectTab,
  onSwitchProfile,
  onOpenParent,
  children,
}: StudentShellProps) {
  return (
    <div className="min-h-screen bg-[#F6F7F9] lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E2E6EC] lg:bg-white">
        <div className="flex h-16 items-center border-b border-[#E2E6EC] px-6">
          <LogoLongPress
            onLongPress={onToggleTestMode}
            onClick={() => onSelectTab('home')}
            testMode={testMode}
          />
        </div>

        <nav className="flex-1 space-y-1 p-4" aria-label="Navigare principală">
          {NAV_ITEMS.map((item) => {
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
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-[#E2E6EC] p-4">
          <div className="px-2 pb-1">
            <p className="truncate text-sm font-semibold text-[#141923]">{profile.displayName}</p>
            <p className="text-xs text-[#6E7C8E]">Clasa a VI-a</p>
          </div>
          <button
            type="button"
            onClick={onSwitchProfile}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-[#526071] transition-colors hover:bg-[#F6F7F9] hover:text-[#141923] whitespace-nowrap shrink-0"
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Schimbă profilul</span>
          </button>
          <button
            type="button"
            onClick={onOpenParent}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-xs font-medium text-[#526071] transition-colors hover:bg-[#F6F7F9] hover:text-[#141923] whitespace-nowrap shrink-0"
          >
            <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Părinte</span>
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {testMode && (
          <div
            lang="ru"
            className="flex items-center justify-between gap-4 border-b border-[#E5C9A8] bg-[#FAF3EA] px-4 py-1.5 text-xs text-[#5C3409] sm:px-6"
          >
            <span className="truncate font-medium">Тест / Проверка · подсказки включены</span>
            <button
              type="button"
              onClick={onToggleTestMode}
              className="font-semibold text-[#8F4F0E] hover:underline whitespace-nowrap shrink-0"
            >
              Выключить
            </button>
          </div>
        )}

        {/* Mobile compact top bar (52px) */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-4 border-b border-[#E2E6EC] bg-white/95 px-4 backdrop-blur-md lg:hidden">
          <LogoLongPress
            onLongPress={onToggleTestMode}
            onClick={() => onSelectTab('home')}
            testMode={testMode}
            className="text-base"
          />
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('progress')}
              aria-label="Progres"
              className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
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
              aria-label="Schimbă profilul"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F6F7F9]"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenParent}
              aria-label="Părinte"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F6F7F9]"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
          {children}
        </main>

        {/* Mobile bottom tab bar (60px) — aggregate sticky height = 112px (~14% of 800px) */}
        <nav
          aria-label="Navigare inferioară"
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E2E6EC] bg-white/95 backdrop-blur-md pb-safe lg:hidden"
        >
          <div className="grid h-[60px] grid-cols-5 items-center">
            {MOBILE_NAV_ITEMS.map((item) => {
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
                    {item.shortLabel}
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
