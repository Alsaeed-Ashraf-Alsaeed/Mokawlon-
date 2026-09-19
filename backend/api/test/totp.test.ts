// منصة مقاولون — the moderator's second factor, without a database (13).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import {
  base32Decode, codeFor, generateSecret, matchStep, openSecret, readKek, sealSecret, STEP_SECONDS,
} from '../src/totp.ts';

// The Firebase implementation this is ported from, run beside it.
const legacy = createRequire(import.meta.url)('../../functions/totp.js') as {
  codeFor(secret: string, counter: number): string;
  verify(secret: string, code: string, opts: { now: number }): boolean;
};

// RFC 6238 Appendix B: the ASCII key "12345678901234567890", SHA-1, eight digits; the
// last six are what a six-digit authenticator shows.
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const RFC: [number, string][] = [
  [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
  [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
];

describe('the code', () => {
  test('RFC 6238 test vectors', () => {
    assert.deepEqual(base32Decode(RFC_SECRET), Buffer.from('12345678901234567890'));
    for (const [t, eight] of RFC) {
      assert.equal(codeFor(base32Decode(RFC_SECRET)!, Math.floor(t / STEP_SECONDS)), eight.slice(2), String(t));
    }
  });

  test('the same digits as the Firebase module, for 500 secrets and steps', () => {
    let compared = 0;
    for (let i = 0; i < 500; i++) {
      const secret = generateSecret();
      const step = 50_000_000 + i * 7919;
      assert.equal(codeFor(base32Decode(secret)!, step), legacy.codeFor(secret, step));
      compared++;
    }
    assert.equal(compared, 500);
  });

  test('matchStep answers the step matched: the current one or one either side, never two away', () => {
    const secret = generateSecret();
    const key = base32Decode(secret)!;
    const now = 1_800_000_000_000;
    const step = Math.floor(now / 1000 / STEP_SECONDS);
    for (const drift of [-1, 0, 1]) {
      const code = codeFor(key, step + drift);
      assert.equal(matchStep(secret, code, now), step + drift, `drift ${drift}`);
      assert.equal(legacy.verify(secret, code, { now }), true, `the legacy module disagrees at drift ${drift}`);
    }
    for (const drift of [-2, 2]) {
      const code = codeFor(key, step + drift);
      // A code that happens to collide with a live step would be a true match; skip that 1-in-a-million case.
      if ([-1, 0, 1].some((d) => codeFor(key, step + d) === code)) continue;
      assert.equal(matchStep(secret, code, now), null, `drift ${drift}`);
    }
    for (const bad of ['', '12345', '1234567', 'abcdef', ' 123456', '１２３４５６']) {
      assert.equal(matchStep(secret, bad, now), null, JSON.stringify(bad));
    }
    assert.equal(matchStep('not base32!', '123456', now), null);
  });
});

describe('the secret, sealed', () => {
  const kek = randomBytes(32);
  const A = '01890a5d-ac96-774b-bcce-b30209a00001';
  const B = '01890a5d-ac96-774b-bcce-b30209a00002';

  test('it opens for its moderator under its key, and for nobody else', () => {
    const secret = generateSecret();
    const sealed = sealSecret(kek, A, secret);
    assert.equal(sealed[0], 0x01);
    assert.ok(!sealed.includes(Buffer.from(secret)), 'the secret is in the ciphertext as it is');
    assert.equal(openSecret(kek, A, sealed), secret);
    // Copied onto another moderator's row, it does not open.
    assert.equal(openSecret(kek, B, sealed), null);
    assert.equal(openSecret(randomBytes(32), A, sealed), null, 'another key');
    const flipped = Buffer.from(sealed); flipped[20] ^= 1;
    assert.equal(openSecret(kek, A, flipped), null, 'a changed byte');
    const v2 = Buffer.from(sealed); v2[0] = 0x02;
    assert.equal(openSecret(kek, A, v2), null, 'another version');
    assert.equal(openSecret(kek, A, Buffer.alloc(10)), null, 'too short');
    // Two seals of one secret differ: the nonce is fresh.
    assert.notDeepEqual(sealSecret(kek, A, secret), sealed);
  });

  test('TOTP_KEK is exactly 32 bytes of base64, or no key', () => {
    assert.equal(readKek(randomBytes(32).toString('base64'))?.length, 32);
    for (const bad of [undefined, '', randomBytes(16).toString('base64'), randomBytes(33).toString('base64'), 'not base64 at all!!']) {
      assert.equal(readKek(bad), null, String(bad));
    }
  });
});
