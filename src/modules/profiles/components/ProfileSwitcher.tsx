import { Lock, Plus, UserRound } from 'lucide-react';
import { UI_TEXT, formatGradeLabel } from '@/src/shared/i18n';
import type { UiLanguage } from '@/src/shared/types';
import { MAX_STUDENT_PROFILES, type StudentProfile } from '../types';

interface ProfileSwitcherProps {
  profiles: StudentProfile[];
  activeProfileId: string | null;
  onSelectProfile: (profile: StudentProfile) => void;
  onRequestAddProfile?: () => void;
  onOpenParent?: () => void;
  locale: UiLanguage;
  compact?: boolean;
}

export function ProfileSwitcher({
  profiles,
  activeProfileId,
  onSelectProfile,
  onRequestAddProfile,
  onOpenParent,
  locale,
  compact = false,
}: ProfileSwitcherProps) {
  const c = UI_TEXT[locale].common;
  const e = UI_TEXT[locale].entry;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {profiles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CBD2DC] bg-[#F9FAFB] px-5 py-6 text-center space-y-2.5">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-[#E2E6EC] text-[#1E4E68]">
            <UserRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[#141923]">{e.emptyProfiles}</p>
            <p className="text-xs leading-relaxed text-[#526071]">{e.emptyProfilesHint}</p>
          </div>
          {onOpenParent && (
            <button
              type="button"
              onClick={onOpenParent}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[#CBD2DC] bg-white px-4 py-2 text-xs font-medium text-[#1E4E68] transition-colors hover:border-[#1E4E68] hover:bg-[#E9F0F4]"
            >
              {e.emptyProfilesAction}
            </button>
          )}
        </div>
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
                    <div className="flex items-center gap-1.5 text-xs text-[#526071] tabular-nums">
                      <span>{formatGradeLabel(profile.grade, locale)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{(profile.language ?? locale).toUpperCase()}</span>
                      <span aria-hidden="true">·</span>
                      <span>{profile.pinHash ? c.pinActive : c.noPin}</span>
                      {isActive && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#1E4E68]">{c.active}</span>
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

      {onRequestAddProfile && profiles.length < MAX_STUDENT_PROFILES && (
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onRequestAddProfile}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-dashed border-[#CBD2DC] bg-white px-4 py-2 text-sm font-medium text-[#141923] transition-colors hover:border-[#1E4E68] hover:text-[#1E4E68] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{e.addProfile}</span>
          </button>
        </div>
      )}
    </div>
  );
}
