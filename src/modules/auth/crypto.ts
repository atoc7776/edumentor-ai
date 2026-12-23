import type { PinHashRecord } from '@/src/shared/types';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

export function isWebCryptoAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

async function deriveHashHex(pin: string, saltHex: string): Promise<string> {
  const encoder = new TextEncoder();
  const payload = encoder.encode(`${saltHex}:${pin}:edumentor-local-v1`);
  const digest = await window.crypto.subtle.digest('SHA-256', payload);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPin(pin: string): Promise<PinHashRecord> {
  if (!isValidPinFormat(pin)) {
    throw new Error('INVALID_PIN_FORMAT');
  }
  if (!isWebCryptoAvailable()) {
    throw new Error('CRYPTO_UNAVAILABLE');
  }
  const saltBytes = new Uint8Array(16);
  window.crypto.getRandomValues(saltBytes);
  const saltHex = bytesToHex(saltBytes);
  const hashHex = await deriveHashHex(pin, saltHex);

  return {
    algorithm: 'SHA-256',
    saltHex,
    hashHex,
    updatedAt: new Date().toISOString(),
  };
}

export async function verifyPin(
  pin: string,
  record: PinHashRecord | null | undefined,
): Promise<boolean> {
  if (!record || !isValidPinFormat(pin) || !isWebCryptoAvailable()) {
    return false;
  }
  const candidateHash = await deriveHashHex(pin, record.saltHex);
  return constantTimeEqual(candidateHash, record.hashHex);
}
