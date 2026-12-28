import { STORAGE_KEYS, readStorage, removeStorage, writeStorage } from '@/src/shared/storage';
import type { PinHashRecord } from '@/src/shared/types';
import { hashPin, isWebCryptoAvailable, verifyPin } from './crypto';
import type { PinChallengeResult } from './types';

export function getParentPinRecord(): PinHashRecord | null {
  return readStorage<PinHashRecord | null>(STORAGE_KEYS.parentPin, null);
}

export function hasParentPin(): boolean {
  return getParentPinRecord() !== null;
}

export async function saveParentPin(pin: string): Promise<PinHashRecord> {
  const record = await hashPin(pin);
  writeStorage(STORAGE_KEYS.parentPin, record);
  return record;
}

export function setParentPinRecord(record: PinHashRecord | null): void {
  if (record) {
    writeStorage(STORAGE_KEYS.parentPin, record);
  } else {
    removeStorage(STORAGE_KEYS.parentPin);
  }
}

export function clearParentPin(): void {
  removeStorage(STORAGE_KEYS.parentPin);
}

export async function verifyParentPin(pin: string): Promise<PinChallengeResult> {
  const record = getParentPinRecord();
  if (!record) return { ok: false, reason: 'not_configured' };
  if (!isWebCryptoAvailable()) return { ok: false, reason: 'crypto_unavailable' };
  const ok = await verifyPin(pin, record);
  return ok ? { ok: true } : { ok: false, reason: 'invalid_pin' };
}
