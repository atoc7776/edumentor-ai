import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { StudentProfile } from '@/src/modules/profiles';
import { UI_TEXT, formatGradeLabel, interpolate } from '@/src/shared/i18n';
import type { UiLanguage } from '@/src/shared/types';

interface DeleteProfileModalProps {
  profile: StudentProfile | null;
  uiLang: UiLanguage;
  busy: boolean;
  willDeleteCloud: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: (profile: StudentProfile) => Promise<void> | void;
}

export function DeleteProfileModal({
  profile,
  uiLang,
  busy,
  willDeleteCloud,
  errorMessage,
  onCancel,
  onConfirm,
}: DeleteProfileModalProps) {
  const [typedName, setTypedName] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (profile) {
      setTypedName('');
      setAcknowledged(false);
    }
  }, [profile]);

  if (!profile || typeof document === 'undefined') return null;

  const t = UI_TEXT[uiLang].settings;
  const c = UI_TEXT[uiLang].common;
  const nameMatches =
    typedName.trim().toLocaleLowerCase() === profile.displayName.trim().toLocaleLowerCase();
  const canConfirm = !busy && nameMatches && acknowledged;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canConfirm) return;
    void onConfirm(profile);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#141923]/45 p-4 pt-[max(4rem,calc(env(safe-area-inset-top,0px)+1rem))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] backdrop-blur-[2px] sm:items-center sm:pt-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-profile-modal-title"
    >
      <div className="relative my-auto w-full max-w-md max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-[#E2E6EC] bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#F0F2F5] bg-white px-6 pb-4 pt-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF2F2] text-[#9F2B2B]">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h2
                id="delete-profile-modal-title"
                className="font-editorial text-lg font-semibold text-[#141923]"
              >
                {t.deleteProfileModalTitle}
              </h2>
              <p className="text-xs text-[#6E7C8E]">
                {profile.displayName} · {formatGradeLabel(profile.grade, uiLang)}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label={c.cancel}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923] disabled:opacity-40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 pb-6 pt-5">
          <p className="text-sm leading-relaxed text-[#526071]">
            {willDeleteCloud ? t.deleteProfileCloudDesc : t.deleteProfileLocalDesc}
          </p>

          <p className="rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-3.5 py-2.5 text-xs leading-relaxed text-[#526071]">
            {t.deleteProfileTextbooksNote}
          </p>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#141923]">
              {interpolate(t.deleteProfileTypeNameLabel, { name: profile.displayName })}
            </span>
            <input
              type="text"
              autoComplete="off"
              disabled={busy}
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              placeholder={profile.displayName}
              className="min-h-[44px] w-full rounded-xl border border-[#CBD2DC] bg-[#F6F7F9] px-3.5 text-sm text-[#141923] placeholder:text-[#98A2B3] focus:border-[#9F2B2B] focus:bg-white focus:outline-none disabled:opacity-50"
            />
          </label>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E2E6EC] bg-[#FAFBFC] p-3 text-xs leading-relaxed text-[#141923]">
            <input
              type="checkbox"
              disabled={busy}
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#9F2B2B]"
            />
            <span>{t.deleteProfileAcknowledge}</span>
          </label>

          {errorMessage && (
            <p className="rounded-xl bg-[#FDF2F2] px-3.5 py-2.5 text-xs font-medium text-[#9F2B2B]" role="alert">
              {errorMessage}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6EC] bg-white px-4 text-sm font-medium text-[#526071] hover:bg-[#F6F7F9] disabled:opacity-50"
            >
              {c.cancel}
            </button>
            <button
              type="submit"
              disabled={!canConfirm}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#9F2B2B] px-4 text-sm font-medium text-white transition-colors hover:bg-[#822121] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? t.deleteProfileDeleting : t.deleteProfileConfirmBtn}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
