// منصة مقاولون — the moderator's second factor: the code, and the secret it comes from (A7).
//
// ## The code
//
// RFC 6238 TOTP, SHA-1, six digits, thirty seconds — what every authenticator app speaks.
// Ported from `backend/functions/totp.js`, and held to it by a differential test and the
// RFC's own vectors (`test/totp.test.ts`). One change: `matchStep` answers WHICH step the
// code matched, not only whether it did, because `moderator_elevate` records it and
// refuses a step it has already seen — the same six digits, read over a shoulder, do not
// elevate a second session inside their minute (RFC 6238 §5.2, 0020).
//
// ## The secret, sealed
//
// The database holds the secret encrypted with `TOTP_KEK`, a key it never sees (0020:
// verifying in SQL would put the key in its statement logs). AES-256-GCM, and the
// ciphertext is BOUND TO ITS MODERATOR: the account id is the additional data, so a
// ciphertext copied onto another moderator's row does not open there. Layout, version
// first so the format can change without guessing:
//
//   0x01 | 12-byte nonce | ciphertext | 16-byte tag
//
// Opening anything else — another version, a short buffer, a wrong key, a wrong account
// — answers null, never a throw: the caller counts it as a failed attempt.

import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const STEP_SECONDS = 30;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const VERSION = 0x01;

/** A new secret, as base32: 20 bytes, the RFC 4226 recommendation. */
export function generateSecret(bytes = 20): string {
  let bits = '';
  for (const b of randomBytes(bytes)) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) out += BASE32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

/** base32 → bytes. Tolerates lower case, spaces and `=` padding; null on anything else. */
export function base32Decode(secret: string): Buffer | null {
  let bits = '';
  for (const ch of secret.toUpperCase().replace(/[=\s]/g, '')) {
    const v = BASE32.indexOf(ch);
    if (v < 0) return null;
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return bytes.length ? Buffer.from(bytes) : null;
}

/** The six digits for one step. */
export function codeFor(key: Buffer, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', key).update(msg).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[offset] & 0x7f) << 24) | ((mac[offset + 1] & 0xff) << 16)
    | ((mac[offset + 2] & 0xff) << 8) | (mac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, '0');
}

/**
 * The step `code` is valid for, now or one step either side (about ninety seconds of
 * clock drift and typing), or null. Every candidate is compared whatever an earlier one
 * said, so the time taken does not depend on which matched.
 */
export function matchStep(secret: string, code: string, nowMs = Date.now()): number | null {
  const key = base32Decode(secret);
  if (key === null || !/^\d{6}$/.test(code)) return null;
  const now = Math.floor(nowMs / 1000 / STEP_SECONDS);
  const given = Buffer.from(code);
  let matched: number | null = null;
  for (let drift = -1; drift <= 1; drift++) {
    if (timingSafeEqual(Buffer.from(codeFor(key, now + drift)), given) && matched === null) matched = now + drift;
  }
  return matched;
}

/** The URI an authenticator app scans. */
export function provisioningUri(secret: string, label: string, issuer = 'Mokawlon'): string {
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: '6', period: String(STEP_SECONDS) });
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${label}`)}?${params.toString()}`;
}

/** `TOTP_KEK` as the key: 32 bytes, base64. Null when it is not exactly that. */
export function readKek(raw: string | undefined): Buffer | null {
  if (!raw || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw.trim())) return null;
  const key = Buffer.from(raw.trim(), 'base64');
  return key.length === 32 ? key : null;
}

/** Seals `secret` for `accountId` under `kek`. */
export function sealSecret(kek: Buffer, accountId: string, secret: string): Buffer {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', kek, nonce);
  cipher.setAAD(Buffer.from(accountId, 'utf8'));
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), nonce, body, cipher.getAuthTag()]);
}

/** Opens a sealed secret for `accountId`, or null — never a throw. */
export function openSecret(kek: Buffer, accountId: string, sealed: Buffer): string | null {
  try {
    if (sealed.length < 1 + 12 + 1 + 16 || sealed[0] !== VERSION) return null;
    const decipher = createDecipheriv('aes-256-gcm', kek, sealed.subarray(1, 13));
    decipher.setAAD(Buffer.from(accountId, 'utf8'));
    decipher.setAuthTag(sealed.subarray(sealed.length - 16));
    return Buffer.concat([decipher.update(sealed.subarray(13, sealed.length - 16)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
