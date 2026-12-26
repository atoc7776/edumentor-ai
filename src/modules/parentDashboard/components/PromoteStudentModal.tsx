import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, ArrowRight, CheckCircle2, GraduationCap, Trash2, X } from 'lucide-react';
import type { StudentProfile } from '@/src/modules/profiles';
import { UI_TEXT, formatGradeLabel } from '@/src/shared/i18n';
import type { GradeLevel, UiLanguage } from '@/src/shared/types';

export type PromoteBookAction = 'archive' | 'delete' | 'keep';

interface PromoteStudentModalProps {
  profile: StudentProfile | null;
  targetGrade: GradeLevel | null;
  activeBooksCount: number;
  uiLang: UiLanguage;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (action: PromoteBookAction) => Promise<void> | void;
}

export function PromoteStudentModal({
  profile,
  targetGrade,
  activeBooksCount,
  uiLang,
  busy,
  onCancel,
  onConfirm,
}: PromoteStudentModalProps) {
  const [action, setAction] = useState<PromoteBookAction>('archive');

  useEffect(() => {
    if (profile && targetGrade !== null) {
      setAction('archive');
    }
  }, [profile, targetGrade]);

  if (!profile || targetGrade === null || typeof document === 'undefined') return null;

  const c = UI_TEXT[uiLang].common;
  const oldLabel = formatGradeLabel(profile.grade, uiLang);
  const newLabel = formatGradeLabel(targetGrade, uiLang);
  const isRu = uiLang === 'ru';

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    void onConfirm(activeBooksCount > 0 ? action : 'keep');
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#141923]/45 p-4 pt-[max(4rem,calc(env(safe-area-inset-top,0px)+1rem))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] backdrop-blur-[2px] sm:items-center sm:pt-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="promote-student-modal-title"
    >
      <div className="relative my-auto w-full max-w-lg max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-[#E2E6EC] bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-[#F0F2F5] bg-white px-6 pb-4 pt-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E9F0F4] text-[#1E4E68]">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h2
                id="promote-student-modal-title"
                className="font-editorial text-lg font-semibold text-[#141923]"
              >
                {isRu ? 'Смена класса ученика' : 'Schimbarea clasei elevului'}
              </h2>
              <p className="inline-flex flex-wrap items-center gap-1.5 text-xs text-[#526071]">
                <span className="font-medium text-[#141923]">{profile.displayName}</span>
                <span>·</span>
                <span>{oldLabel}</span>
                <ArrowRight className="h-3 w-3 text-[#6E7C8E]" aria-hidden="true" />
                <span className="font-semibold text-[#1E4E68]">{newLabel}</span>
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
            {isRu
              ? `Профиль перейдёт в ${newLabel} без пересоздания. Вся многолетняя статистика (тесты, точность, занятия, темы и ошибки) сохранится в разделе «Прогресс по годам».`
              : `Profilul va trece în ${newLabel} fără a fi recreat. Toată statistica multianuală (teste, acuratețe, lecții, teme și erori) se păstrează în secțiunea „Progres pe ani”.`}
          </p>

          {activeBooksCount > 0 ? (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#141923]">
                {isRu
                  ? `У ребёнка найдены активные учебники за ${oldLabel}: ${activeBooksCount} шт. Что с ними сделать?`
                  : `Au fost găsite manuale active pentru ${oldLabel}: ${activeBooksCount} buc. Ce facem cu ele?`}
              </p>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  action === 'archive'
                    ? 'border-[#1E4E68] bg-[#E9F0F4]/60'
                    : 'border-[#E2E6EC] bg-white hover:border-[#CBD2DC]'
                }`}
              >
                <input
                  type="radio"
                  name="promote-book-action"
                  value="archive"
                  checked={action === 'archive'}
                  disabled={busy}
                  onChange={() => setAction('archive')}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E4E68]"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#141923]">
                    <Archive className="h-4 w-4 text-[#1E4E68]" aria-hidden="true" />
                    <span>
                      {isRu
                        ? 'Перенести в архив (рекомендуется)'
                        : 'Mută în arhivă (recomandat)'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#526071]">
                    {isRu
                      ? `Учебники ${oldLabel} скроются из уроков и тестов ученика, но останутся в архиве родителя — при желании их можно вернуть.`
                      : `Manualele pentru ${oldLabel} vor fi ascunse din lecțiile și testele elevului, dar rămân în arhiva părintelui.`}
                  </p>
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  action === 'delete'
                    ? 'border-[#9F2B2B] bg-[#FDF2F2]/70'
                    : 'border-[#E2E6EC] bg-white hover:border-[#CBD2DC]'
                }`}
              >
                <input
                  type="radio"
                  name="promote-book-action"
                  value="delete"
                  checked={action === 'delete'}
                  disabled={busy}
                  onChange={() => setAction('delete')}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#9F2B2B]"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#141923]">
                    <Trash2 className="h-4 w-4 text-[#9F2B2B]" aria-hidden="true" />
                    <span>
                      {isRu
                        ? 'Удалить PDF-учебники и освободить место'
                        : 'Șterge manualele PDF și eliberează spațiu'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#526071]">
                    {isRu
                      ? 'Удалятся только тексты учебников и их фрагменты. Вся статистика тестов, ошибок и пройденных тем сохранится.'
                      : 'Se șterg doar textele manualelor și fragmentele lor. Statistica testelor, erorilor și temelor se păstrează.'}
                  </p>
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                  action === 'keep'
                    ? 'border-[#1E4E68] bg-[#E9F0F4]/60'
                    : 'border-[#E2E6EC] bg-white hover:border-[#CBD2DC]'
                }`}
              >
                <input
                  type="radio"
                  name="promote-book-action"
                  value="keep"
                  checked={action === 'keep'}
                  disabled={busy}
                  onChange={() => setAction('keep')}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#1E4E68]"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#141923]">
                    <CheckCircle2 className="h-4 w-4 text-[#526071]" aria-hidden="true" />
                    <span>{isRu ? 'Оставить как есть' : 'Păstrează așa cum sunt'}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#526071]">
                    {isRu
                      ? `Учебники останутся привязаны к ${oldLabel}. В ${newLabel} они не будут подмешиваться, но их можно позже удалить или перевести в архив.`
                      : `Manualele rămân legate de ${oldLabel}. Nu vor apărea în ${newLabel}, dar pot fi arhivate sau șterse ulterior.`}
                  </p>
                </div>
              </label>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] px-4 py-3 text-xs text-[#526071]">
              {isRu
                ? `За ${oldLabel} нет активных учебников. Можно сразу перевести ученика в ${newLabel}.`
                : `Nu există manuale active pentru ${oldLabel}. Poți muta elevul direct în ${newLabel}.`}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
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
              disabled={busy}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                activeBooksCount > 0 && action === 'delete'
                  ? 'bg-[#9F2B2B] hover:bg-[#822121]'
                  : 'bg-[#1E4E68] hover:bg-[#173E53]'
              }`}
            >
              <span>
                {busy
                  ? isRu
                    ? 'Сохраняем…'
                    : 'Se salvează…'
                  : isRu
                    ? `Перевести в ${newLabel}`
                    : `Treci în ${newLabel}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
