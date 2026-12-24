import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import type { UiLanguage } from '@/src/shared/types';

interface PWAInstallButtonProps {
  lang: UiLanguage;
  compact?: boolean;
}

const COPY = {
  ru: {
    installBtn: 'Установить',
    installAria: 'Установить EduMentor AI как приложение',
    iosTitle: 'Установка на iPhone и iPad',
    iosSubtitle: 'Добавьте EduMentor AI на экран «Домой», чтобы открывать его как отдельное приложение.',
    iosStep1: 'Нажмите кнопку «Поделиться» в нижней или верхней панели Safari.',
    iosStep2: 'Прокрутите меню и выберите «На экран Домой».',
    iosStep3: 'Нажмите «Добавить» в правом верхнем углу.',
    desktopTitle: 'Установка EduMentor AI',
    desktopSubtitle:
      'В Chrome или Edge откройте значок установки в адресной строке (справа) или меню браузера → «Установить EduMentor AI».',
    desktopHint:
      'На iPhone/iPad в Safari: нажмите «Поделиться» → «На экран Домой».',
    closeBtn: 'Понятно',
  },
  ro: {
    installBtn: 'Instalează',
    installAria: 'Instalează EduMentor AI ca aplicație',
    iosTitle: 'Instalare pe iPhone și iPad',
    iosSubtitle:
      'Adaugă EduMentor AI pe ecranul principal pentru a-l deschide rapid ca aplicație separată.',
    iosStep1: 'Apasă butonul „Partajează” din bara Safari.',
    iosStep2: 'Derulează meniul și alege „Adaugă la ecranul principal”.',
    iosStep3: 'Apasă „Adaugă” în colțul din dreapta sus.',
    desktopTitle: 'Instalare EduMentor AI',
    desktopSubtitle:
      'În Chrome sau Edge, apasă pictograma de instalare din bara de adrese (dreapta) sau meniul browserului → „Instalează EduMentor AI”.',
    desktopHint:
      'Pe iPhone/iPad în Safari: apasă „Partajează” → „Adaugă la ecranul principal”.',
    closeBtn: 'Am înțeles',
  },
};

export function PWAInstallButton({ lang, compact = false }: PWAInstallButtonProps) {
  const { canPromptInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [guideMode, setGuideMode] = useState<'ios' | 'browser' | null>(null);
  const t = COPY[lang];

  useEffect(() => {
    if (!guideMode) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setGuideMode(null);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [guideMode]);

  // Hide when already launched as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (canPromptInstall) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setGuideMode(isIOS ? 'ios' : 'browser');
      }
      return;
    }
    setGuideMode(isIOS ? 'ios' : 'browser');
  };

  const modalNode =
    guideMode && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0f172a]/55 p-4 pt-[max(4rem,calc(env(safe-area-inset-top,0px)+1rem))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] backdrop-blur-[2px] sm:items-center sm:pt-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-modal-title"
            onClick={() => setGuideMode(null)}
          >
            <div
              className="relative my-auto w-full max-w-sm max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-[#E2E6EC] bg-white shadow-xl"
              lang={lang}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#F0F2F5] bg-white px-6 pb-3 pt-5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src="/pwa-192x192.png"
                    alt="EduMentor AI"
                    className="h-10 w-10 rounded-xl shrink-0"
                  />
                  <h2
                    id="pwa-install-modal-title"
                    className="font-editorial text-lg font-semibold leading-snug text-[#141923]"
                  >
                    {guideMode === 'ios' ? t.iosTitle : t.desktopTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideMode(null)}
                  aria-label={t.closeBtn}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="px-6 pb-6 pt-4">
                {guideMode === 'ios' ? (
                  <div className="space-y-3">
                    <p className="text-sm leading-relaxed text-[#526071]">{t.iosSubtitle}</p>
                    <ol className="space-y-2.5 rounded-xl bg-[#F6F7F9] p-4 text-sm text-[#141923]">
                      <li className="flex items-start gap-2.5">
                        <Share className="mt-0.5 h-4 w-4 shrink-0 text-[#1E4E68]" aria-hidden="true" />
                        <span>{t.iosStep1}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <PlusSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#1E4E68]" aria-hidden="true" />
                        <span>{t.iosStep2}</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#0f172a] text-[10px] font-bold text-white">
                          3
                        </span>
                        <span>{t.iosStep3}</span>
                      </li>
                    </ol>
                  </div>
                ) : (
                  <div className="space-y-3 text-sm leading-relaxed text-[#526071]">
                    <p>{t.desktopSubtitle}</p>
                    <p className="rounded-xl bg-[#F6F7F9] p-3 text-xs text-[#141923]">
                      {t.desktopHint}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setGuideMode(null)}
                  className="mt-5 inline-flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#0f172a] px-4 text-sm font-medium text-white transition-colors hover:bg-[#1e293b]"
                >
                  {t.closeBtn}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={t.installAria}
        title={t.installAria}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0f172a] font-medium text-white shadow-sm transition-colors hover:bg-[#1e293b] active:scale-[0.98] whitespace-nowrap shrink-0 ${
          compact ? 'h-8 px-2.5 text-[11px]' : 'h-9 px-3 text-xs'
        }`}
      >
        <Download className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} aria-hidden="true" />
        <span>{t.installBtn}</span>
      </button>
      {modalNode}
    </>
  );
}
