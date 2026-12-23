import { Lock, Plus, Shield, UserRound } from 'lucide-react';
import { MAX_STUDENT_PROFILES, type StudentProfile } from '../types';

interface ProfileSwitcherProps {
  profiles: StudentProfile[];
  activeProfileId: string | null;
  onSelectProfile: (profile: StudentProfile) => void;
  onRequestAddProfile?: () => void;
  onOpenParent: () => void;
  locale: 'ro' | 'ru';
  compact?: boolean;
}

const COPY = {
  ro: {
    gradeLabel: 'Clasa a VI-a',
    pinProtected: 'PIN activ',
    noPin: 'Fără PIN',
    addProfile: 'Adaugă profil',
    parentEntry: 'Părinte',
    active: 'Activ',
    empty: 'Niciun profil creat încă.',
  },
  ru: {
    gradeLabel: '6 класс',
    pinProtected: 'PIN включён',
    noPin: 'Без PIN',
    addProfile: 'Добавить профиль',
    parentEntry: 'Кабинет родителя',
    active: 'Активен',
    empty: 'Профили учеников ещё не созданы.',
  },
};

export function ProfileSwitcher({
  profiles,
  activeProfileId,
  onSelectProfile,
  onRequestAddProfile,
  onOpenParent,
  locale,
  compact = false,
}: ProfileSwitcherProps) {
  const t = COPY[locale];

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {profiles.length === 0 ? (
        <p className="text-sm text-[#526071]">{t.empty}</p>
      ) : (
        <div className={compact ? 'space-y-1.5' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfileId;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => onSelectProfile(profile)}
                className={`w-full flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors min-h-[52px] ${
                  isActive
                    ? 'border-[#1E4E68] bg-[#E9F0F4] text-[#141923]'
                    : 'border-[#E2E6EC] bg-white text-[#141923] hover:border-[#CBD2DC] hover:bg-[#F9FAFB]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      isActive
                        ? 'bg-[#1E4E68] text-white'
                        : 'bg-[#F0F2F5] text-[#526071]'
                    }`}
                  >
                    <UserRound className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{profile.displayName}</div>
                    <div className="flex items-center gap-1.5 text-xs text-[#526071]">
                      <span>{t.gradeLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{profile.pinHash ? t.pinProtected : t.noPin}</span>
                      {isActive && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#1E4E68]">{t.active}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                {profile.pinHash && (
                  <Lock className="h-4 w-4 shrink-0 text-[#526071]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {onRequestAddProfile && profiles.length < MAX_STUDENT_PROFILES && (
          <button
            type="button"
            onClick={onRequestAddProfile}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-dashed border-[#CBD2DC] bg-white px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:border-[#1E4E68] hover:text-[#1E4E68] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t.addProfile}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenParent}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#E2E6EC] bg-white px-4 py-2 text-sm font-medium text-[#526071] transition-colors hover:border-[#CBD2DC] hover:text-[#141923] whitespace-nowrap shrink-0"
        >
          <Shield className="h-4 w-4" aria-hidden="true" />
          <span>{t.parentEntry}</span>
        </button>
      </div>
    </div>
  );
}
