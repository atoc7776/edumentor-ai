import { BookOpen, Eye, LogIn } from 'lucide-react';
import { BrandLogo } from '@/src/components/BrandLogo';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { ModeToggle } from '@/src/components/ModeToggle';
import { PWAInstallButton } from '@/src/components/PWAInstallButton';
import {
  MAX_STUDENT_PROFILES,
  ProfileSwitcher,
  type StudentProfile,
} from '@/src/modules/profiles';
import { UI_TEXT, interpolate } from '@/src/shared/i18n';
import type { UiLanguage } from '@/src/shared/types';

interface EntryScreenProps {
  profiles: StudentProfile[];
  activeProfileId: string | null;
  isAuthenticated: boolean;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  onSelectProfile: (profile: StudentProfile) => void;
  onOpenParent: () => void;
  onEnterDemo: () => void;
}

export function EntryScreen({
  profiles,
  activeProfileId,
  isAuthenticated,
  uiLang,
  onChangeUiLang,
  onSelectProfile,
  onOpenParent,
  onEnterDemo,
}: EntryScreenProps) {
  const t = UI_TEXT[uiLang].entry;

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col" lang={uiLang}>
      <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-8 sm:py-3">
          <BrandLogo />
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton lang={uiLang} compact />
            <ModeToggle
              mode="student"
              lang={uiLang}
              compact
              onSelectStudent={() => {}}
              onSelectParent={onOpenParent}
            />
            <LanguageToggle lang={uiLang} onChange={onChangeUiLang} compact />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-5 py-8 sm:px-8 sm:py-12">
        <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="space-y-5 lg:col-span-5">
            <p className="text-xs font-medium text-[#6E7C8E]">{t.eyebrow}</p>
            <h1 className="font-editorial text-3xl font-semibold leading-tight tracking-tight text-[#141923] sm:text-4xl">
              {t.heroTitle}
            </h1>
            <p className="max-w-md text-base leading-relaxed text-[#526071]">{t.heroDesc}</p>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#6E7C8E]">
              <BookOpen className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <span>{t.istorieActive}</span>
              <span aria-hidden="true">·</span>
              <span>{t.romanaReady}</span>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 sm:p-8 space-y-6">
              {isAuthenticated ? (
                <>
                  <div className="space-y-1">
                    <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                      {t.cardTitle}
                    </h2>
                    <p className="text-sm text-[#526071]">
                      {interpolate(t.cardDesc, { max: MAX_STUDENT_PROFILES })}
                    </p>
                  </div>

                  <ProfileSwitcher
                    profiles={profiles}
                    activeProfileId={activeProfileId}
                    onSelectProfile={onSelectProfile}
                    onOpenParent={onOpenParent}
                    locale={uiLang}
                  />
                </>
              ) : (
                <div className="space-y-5">
                  <div className="space-y-1.5">
                    <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                      {t.signInRequiredTitle}
                    </h2>
                    <p className="text-sm leading-relaxed text-[#526071]">
                      {t.signInRequiredDesc}
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      onClick={onOpenParent}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#173E53]"
                    >
                      <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t.signInParentBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onEnterDemo}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-5 py-2.5 text-sm font-medium text-[#141923] transition-colors hover:bg-[#E9F0F4]"
                    >
                      <Eye className="h-4 w-4 shrink-0 text-[#1E4E68]" aria-hidden="true" />
                      <span>{t.demoViewBtn}</span>
                    </button>

                    <p className="text-center text-xs text-[#6E7C8E]">{t.demoHint}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
