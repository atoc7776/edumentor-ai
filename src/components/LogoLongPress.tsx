import { useCallback, useEffect, useRef, useState } from 'react';

interface LogoLongPressProps {
  onLongPress: () => void;
  onClick?: () => void;
  testMode: boolean;
  className?: string;
}

const HOLD_DURATION_MS = 800;

export function LogoLongPress({
  onLongPress,
  onClick,
  testMode,
  className = '',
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
      className={`select-none touch-none font-editorial text-lg font-semibold tracking-tight text-[#141923] whitespace-nowrap shrink-0 min-h-[44px] flex items-center transition-opacity ${
        holding ? 'opacity-65' : 'opacity-100'
      } ${testMode ? 'underline decoration-[#8F4F0E] decoration-2 underline-offset-4' : ''} ${className}`}
    >
      EduMentor AI
    </button>
  );
}
