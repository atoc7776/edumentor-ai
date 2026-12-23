import type { PinHashRecord } from '@/src/shared/types';

export interface AuthState {
  isParentUnlocked: boolean;
  hasParentPin: boolean;
  testMode: boolean;
}

export interface PinChallengeResult {
  ok: boolean;
  reason?: 'invalid_pin' | 'not_configured' | 'crypto_unavailable';
}

export type StoredPin = PinHashRecord | null;
