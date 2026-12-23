import type { ReactNode } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ClipboardList,
  Compass,
  History,
  Library,
  Lightbulb,
  Repeat2,
  Settings,
} from 'lucide-react';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import type { ParentSectionId } from '@/src/shared/types';

interface ParentShellProps {
  activeSection: ParentSectionId;
  testMode: boolean;
  onToggleTestMode: () => void;
  onSelectSection: (section: ParentSectionId) => void;
  onExitParent: () => void;
  children: ReactNode;
}

const PARENT_NAV: Array<{
  id: ParentSectionId;
  label: string;
  shortLabel: string;
  icon: typeof Compass;
}> = [
  { id: 'overview', label: 'Общая картина', shortLabel: 'Обзор', icon: Compass },
  { id: 'textbook_base', label: 'Учебная база', shortLabel: 'Учебники', icon: Library },
  { id: 'subjects', label: 'Прогресс по предметам', shortLabel: 'Предметы', icon: BookOpen },
  { id: 'quizzes', label: 'Результаты тестов', shortLabel: 'Тесты', icon: ClipboardList },
  { id: 'history', label: 'История занятий', shortLabel: 'История', icon: History },
  { id: 'problem_topics', label: 'Проблемные темы', shortLabel: 'Темы', icon: AlertCircle },
  { id: 'recurring_errors', label: 'Повторяющиеся ошибки', shortLabel: 'Ошибки', icon: Repeat2 },
  { id: 'recommendations', label: 'Рекомендации', shortLabel: 'Советы', icon: Lightbulb },
  { id: 'settings', label: 'Настройки', shortLabel: 'Настройки', icon: Settings },
];

export function ParentShell({
  activeSection,
  testMode,
  onToggleTestMode,
  onSelectSection,
  onExitParent,
  children,
}: ParentShellProps) {
  return (
    <div className="min-h-screen bg-[#F6F7F9] lg:flex" lang="ru">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#E2E6EC] lg:bg-white">
        <div className="flex h-16 items-center justify-between border-b border-[#E2E6EC] px-6">
          <LogoLongPress onLongPress={onToggleTestMode} testMode={testMode} />
        </div>

        <nav className="flex-1 space-y-1 p-4" aria-label="Разделы родителя">
          {PARENT_NAV.map((item) => {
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
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E6EC] p-4">
          <button
            type="button"
            onClick={onExitParent}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-[#526071] transition-colors hover:bg-[#F6F7F9] hover:text-[#141923] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>К профилям учеников</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {testMode && (
          <div className="flex items-center justify-between gap-4 border-b border-[#E5C9A8] bg-[#FAF3EA] px-4 py-1.5 text-xs text-[#5C3409] sm:px-6">
            <span className="truncate font-medium">
              Тест / Проверка · активен в режиме ученика
            </span>
            <button
              type="button"
              onClick={onToggleTestMode}
              className="font-semibold text-[#8F4F0E] hover:underline whitespace-nowrap shrink-0"
            >
              Выключить
            </button>
          </div>
        )}

        {/* Mobile compact top bar */}
        <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-md lg:hidden">
          <div className="flex h-[52px] items-center justify-between gap-4 px-4">
            <LogoLongPress onLongPress={onToggleTestMode} testMode={testMode} className="text-base" />
            <button
              type="button"
              onClick={onExitParent}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-[#F6F7F9] px-3 text-xs font-medium text-[#141923] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>К ученикам</span>
            </button>
          </div>
          <nav
            aria-label="Разделы родителя"
            className="flex gap-1.5 overflow-x-auto px-4 pb-2.5 pt-0.5"
          >
            {PARENT_NAV.map((item) => {
              const active = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#1E4E68] text-white'
                      : 'bg-[#F0F2F5] text-[#526071] hover:text-[#141923]'
                  }`}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
