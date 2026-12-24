import { useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import { InspectionNote } from '@/src/components/InspectionNote';
import { LanguageToggle } from '@/src/components/LanguageToggle';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import { ModeToggle } from '@/src/components/ModeToggle';
import {
  MAX_STUDENT_PROFILES,
  ProfileSwitcher,
  createStudentProfile,
  type StudentProfile,
} from '@/src/modules/profiles';
import { UI_TEXT, formatGradeLabel, interpolate } from '@/src/shared/i18n';
import { GRADE_LEVELS, type GradeLevel, type UiLanguage } from '@/src/shared/types';

interface EntryScreenProps {
  profiles: StudentProfile[];
  activeProfileId: string | null;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  testMode: boolean;
  onToggleTestMode: () => void;
  onSelectProfile: (profile: StudentProfile) => void;
  onProfileCreated: (profile: StudentProfile) => void;
  onOpenParent: () => void;
}

export function EntryScreen({
  profiles,
  activeProfileId,
  uiLang,
  onChangeUiLang,
  testMode,
  onToggleTestMode,
  onSelectProfile,
  onProfileCreated,
  onOpenParent,
}: EntryScreenProps) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<GradeLevel>(6);
  const t = UI_TEXT[uiLang].entry;
  const c = UI_TEXT[uiLang].common;

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const created = createStudentProfile({
      displayName: trimmed,
      grade,
      language: uiLang,
    });
    if (!created) return;
    setName('');
    setGrade(6);
    setAdding(false);
    onProfileCreated(created);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col" lang={uiLang}>
      {testMode && (
        <div
          lang={uiLang}
          className="flex items-center justify-between gap-4 border-b border-[#E5C9A8] bg-[#FAF3EA] px-4 py-2 text-xs text-[#5C3409]"
        >
          <span className="font-medium truncate">{c.testModeBannerEntry}</span>
          <button
            type="button"
            onClick={onToggleTestMode}
            className="font-semibold text-[#8F4F0E] hover:underline whitespace-nowrap shrink-0"
          >
            {c.off}
          </button>
        </div>
      )}

      <header className="sticky top-0 z-30 border-b border-[#E2E6EC] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-8 sm:py-3">
          <LogoLongPress onLongPress={onToggleTestMode} testMode={testMode} />
          <div className="flex items-center gap-2 shrink-0">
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
              <div className="space-y-1">
                <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                  {t.cardTitle}
                </h2>
                <p className="text-sm text-[#526071]">
                  {interpolate(t.cardDesc, { max: MAX_STUDENT_PROFILES })}
                </p>
              </div>

              <InspectionNote enabled={testMode} title={uiLang === 'ru' ? 'Вход и профили' : 'Acces și profiluri'}>
                {uiLang === 'ru'
                  ? 'Открытый PIN нигде не хранится. Сохраняется только соль и хеш SHA-256. Долгое нажатие на логотип «EduMentor AI» переключает этот режим.'
                  : 'Codul PIN nu este salvat în clar. Se păstrează doar sarea și hash-ul SHA-256. Apăsarea lungă pe sigla „EduMentor AI” comută acest mod.'}
              </InspectionNote>

              <ProfileSwitcher
                profiles={profiles}
                activeProfileId={activeProfileId}
                onSelectProfile={onSelectProfile}
                onRequestAddProfile={
                  profiles.length < MAX_STUDENT_PROFILES ? () => setAdding(true) : undefined
                }
                onOpenParent={onOpenParent}
                locale={uiLang}
              />

              {adding && profiles.length < MAX_STUDENT_PROFILES && (
                <form
                  onSubmit={handleCreate}
                  className="space-y-3 border-t border-[#E2E6EC] pt-5"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="new-student-name"
                        className="block text-sm font-medium text-[#141923]"
                      >
                        {t.newStudentName}
                      </label>
                      <input
                        id="new-student-name"
                        type="text"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder={t.newStudentPlaceholder}
                        autoFocus
                        className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="new-student-grade"
                        className="block text-sm font-medium text-[#141923]"
                      >
                        {t.newStudentGrade}
                      </label>
                      <select
                        id="new-student-grade"
                        value={grade}
                        onChange={(event) => setGrade(Number(event.target.value) as GradeLevel)}
                        className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3 text-sm text-[#141923] focus:bg-white"
                      >
                        {GRADE_LEVELS.map((g) => (
                          <option key={g} value={g}>
                            {formatGradeLabel(g, uiLang)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={!name.trim()}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap shrink-0"
                    >
                      <span>{c.continue}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdding(false);
                        setName('');
                        setGrade(6);
                      }}
                      className="min-h-[44px] rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                    >
                      {c.cancel}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
