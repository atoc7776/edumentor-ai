import { useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import { InspectionNote } from '@/src/components/InspectionNote';
import { LogoLongPress } from '@/src/components/LogoLongPress';
import {
  MAX_STUDENT_PROFILES,
  ProfileSwitcher,
  createStudentProfile,
  type StudentProfile,
} from '@/src/modules/profiles';

interface EntryScreenProps {
  profiles: StudentProfile[];
  activeProfileId: string | null;
  testMode: boolean;
  onToggleTestMode: () => void;
  onSelectProfile: (profile: StudentProfile) => void;
  onProfileCreated: (profile: StudentProfile) => void;
  onOpenParent: () => void;
}

export function EntryScreen({
  profiles,
  activeProfileId,
  testMode,
  onToggleTestMode,
  onSelectProfile,
  onProfileCreated,
  onOpenParent,
}: EntryScreenProps) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  const handleCreate = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const created = createStudentProfile({ displayName: trimmed });
    if (!created) return;
    setName('');
    setAdding(false);
    onProfileCreated(created);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
      {testMode && (
        <div
          lang="ru"
          className="flex items-center justify-between gap-4 border-b border-[#E5C9A8] bg-[#FAF3EA] px-4 py-2 text-xs text-[#5C3409]"
        >
          <span className="font-medium truncate">Тест / Проверка · режим активен</span>
          <button
            type="button"
            onClick={onToggleTestMode}
            className="font-semibold text-[#8F4F0E] hover:underline whitespace-nowrap shrink-0"
          >
            Выключить
          </button>
        </div>
      )}

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-8 px-5 py-4 sm:px-8">
        <LogoLongPress onLongPress={onToggleTestMode} testMode={testMode} />
        <button
          type="button"
          onClick={onOpenParent}
          className="min-h-[44px] rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:border-[#CBD2DC] hover:bg-[#F0F2F5] whitespace-nowrap shrink-0"
        >
          Părinte
        </button>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-5 py-8 sm:px-8 sm:py-12">
        <div className="grid w-full grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="space-y-5 lg:col-span-5">
            <p className="text-xs font-medium text-[#6E7C8E]">Clasa a VI-a · Spațiu de studiu</p>
            <h1 className="font-editorial text-3xl font-semibold leading-tight tracking-tight text-[#141923] sm:text-4xl">
              Învață liniștit, în ritmul tău.
            </h1>
            <p className="max-w-md text-base leading-relaxed text-[#526071]">
              Alege profilul tău pentru a intra la lecții, teste și repetarea greșelilor. Toate
              datele rămân salvate local pe acest dispozitiv.
            </p>
            <div className="flex items-center gap-2.5 text-xs text-[#6E7C8E]">
              <BookOpen className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
              <span>Istorie activă</span>
              <span aria-hidden="true">·</span>
              <span>Limba română în pregătire</span>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-[#E2E6EC] bg-white p-6 sm:p-8 space-y-6">
              <div className="space-y-1">
                <h2 className="font-editorial text-xl font-semibold text-[#141923]">
                  Cine studiază acum?
                </h2>
                <p className="text-sm text-[#526071]">
                  Poți crea până la {MAX_STUDENT_PROFILES} profiluri de elevi pentru clasa a VI-a.
                </p>
              </div>

              <InspectionNote enabled={testMode} title="Вход и профили">
                Открытый PIN нигде не хранится. При создании или смене PIN в кабинете родителя
                сохраняется только соль и хеш SHA-256. Долгое нажатие на логотип «EduMentor AI»
                переключает этот режим.
              </InspectionNote>

              <ProfileSwitcher
                profiles={profiles}
                activeProfileId={activeProfileId}
                onSelectProfile={onSelectProfile}
                onRequestAddProfile={
                  profiles.length < MAX_STUDENT_PROFILES ? () => setAdding(true) : undefined
                }
                onOpenParent={onOpenParent}
                locale="ro"
              />

              {adding && profiles.length < MAX_STUDENT_PROFILES && (
                <form
                  onSubmit={handleCreate}
                  className="space-y-3 border-t border-[#E2E6EC] pt-5"
                >
                  <label
                    htmlFor="new-student-name"
                    className="block text-sm font-medium text-[#141923]"
                  >
                    Numele elevului
                  </label>
                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <input
                      id="new-student-name"
                      type="text"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Ex: Ana sau Mihai"
                      autoFocus
                      className="min-h-[44px] flex-1 rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-4 text-sm text-[#141923] placeholder:text-[#6E7C8E] focus:bg-white"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={!name.trim()}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E4E68] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#173E53] disabled:opacity-45 whitespace-nowrap shrink-0 sm:flex-none"
                      >
                        <span>Continuă</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAdding(false);
                          setName('');
                        }}
                        className="min-h-[44px] rounded-xl border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] whitespace-nowrap shrink-0"
                      >
                        Renunță
                      </button>
                    </div>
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
