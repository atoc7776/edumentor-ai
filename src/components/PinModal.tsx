import { useEffect, useState } from 'react';
import { Delete, X } from 'lucide-react';

interface PinModalProps {
  open: boolean;
  mode: 'verify' | 'setup';
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel: string;
  mismatchError?: string;
  invalidError?: string;
  errorMessage?: string | null;
  onCancel: () => void;
  onSubmit: (pin: string) => Promise<void> | void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function PinModal({
  open,
  mode,
  title,
  description,
  confirmLabel = 'Confirmă',
  cancelLabel,
  mismatchError = 'Codurile PIN nu coincid.',
  invalidError = 'Introdu 4 cifre.',
  errorMessage,
  onCancel,
  onSubmit,
}: PinModalProps) {
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setStep('enter');
      setPin('');
      setFirstPin('');
      setLocalError(null);
      setBusy(false);
    }
  }, [open]);

  if (!open) return null;

  const completePin = async (value: string) => {
    if (value.length !== 4) {
      setLocalError(invalidError);
      return;
    }

    if (mode === 'setup' && step === 'enter') {
      setFirstPin(value);
      setPin('');
      setLocalError(null);
      setStep('confirm');
      return;
    }

    if (mode === 'setup' && step === 'confirm' && value !== firstPin) {
      setLocalError(mismatchError);
      setPin('');
      return;
    }

    setBusy(true);
    setLocalError(null);
    try {
      await onSubmit(value);
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (busy || pin.length >= 4) return;
    const next = `${pin}${digit}`;
    setPin(next);
    setLocalError(null);
    if (next.length === 4) {
      void completePin(next);
    }
  };

  const handleBackspace = () => {
    if (busy) return;
    setPin((prev) => prev.slice(0, -1));
    setLocalError(null);
  };

  const activeError = localError ?? errorMessage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#141923]/40 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
    >
      <div className="w-full max-w-sm rounded-t-3xl border border-[#E2E6EC] bg-white px-6 pb-6 pt-5 shadow-xl sm:rounded-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#CBD2DC] sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id="pin-modal-title" className="font-editorial text-xl font-semibold text-[#141923]">
              {title}
            </h2>
            <p className="text-sm text-[#526071]">
              {mode === 'setup' && step === 'confirm' ? confirmLabel : description}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={cancelLabel}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="my-6 flex items-center justify-center gap-4" aria-label="PIN">
          {[0, 1, 2, 3].map((slot) => {
            const filled = slot < pin.length;
            return (
              <span
                key={slot}
                className={`h-3.5 w-3.5 rounded-full border transition-colors ${
                  filled
                    ? 'border-[#1E4E68] bg-[#1E4E68]'
                    : 'border-[#CBD2DC] bg-[#F6F7F9]'
                }`}
              />
            );
          })}
        </div>

        {activeError && (
          <p className="mb-4 text-center text-sm font-medium text-[#9F2B2B]" role="alert">
            {activeError}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {KEYPAD.map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={busy}
              onClick={() => handleDigit(digit)}
              className="flex h-14 items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] font-mono text-lg font-medium text-[#141923] tabular-nums transition-colors hover:bg-[#E9F0F4] active:scale-[0.98] disabled:opacity-50"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={onCancel}
            className="flex h-14 items-center justify-center rounded-xl text-sm font-medium text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleDigit('0')}
            className="flex h-14 items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F6F7F9] font-mono text-lg font-medium text-[#141923] tabular-nums transition-colors hover:bg-[#E9F0F4] active:scale-[0.98] disabled:opacity-50"
          >
            0
          </button>
          <button
            type="button"
            disabled={busy || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Backspace"
            className="flex h-14 items-center justify-center rounded-xl text-[#526071] transition-colors hover:bg-[#F0F2F5] hover:text-[#141923] disabled:opacity-35"
          >
            <Delete className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
