import { useCallback, useEffect, useRef, useState } from 'react';

interface LogoLongPressProps {
  onLongPress: () => void;
  onClick?: () => void;
  testMode: boolean;
  className?: string;
  responsiveShort?: boolean;
}

const HOLD_DURATION_MS = 800;

export function LogoLongPress({
  onLongPress,
  onClick,
  testMode,
  className = '',
  responsiveShort = false,
}: LogoLongPressProps) {
  const timerRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);
  const [holding, setHolding] = useState(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHolding(false);
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const handlePointerDown = () => {
    triggeredRef.current = false;
    setHolding(true);
    timerRef.current = window.setTimeout(() => {
      triggeredRef.current = true;
      setHolding(false);
      timerRef.current = null;
      onLongPress();
    }, HOLD_DURATION_MS);
  };

  const handlePointerUp = () => {
    const wasTriggered = triggeredRef.current;
    clearTimer();
    if (!wasTriggered && onClick) {
      onClick();
    }
  };

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={clearTimer}
      onPointerCancel={clearTimer}
      onContextMenu={(event) => event.preventDefault()}
      aria-label="EduMentor AI"
      className={`flex min-h-[40px] min-w-0 max-w-full items-center overflow-hidden select-none touch-none text-left font-editorial text-lg font-semibold tracking-tight text-[#141923] transition-opacity sm:min-h-[44px] ${
        holding ? 'opacity-65' : 'opacity-100'
      } ${testMode ? 'underline decoration-[#8F4F0E] decoration-2 underline-offset-4' : ''} ${className}`}
    >
      <span className="block truncate whitespace-nowrap text-ellipsis">
        {responsiveShort ? (
          <>
            EduMentor<span className="hidden sm:inline"> AI</span>
          </>
        ) : (
          'EduMentor AI'
        )}
      </span>
    </button>
  );
}
