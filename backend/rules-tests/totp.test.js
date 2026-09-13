'use strict';

/**
 * `backend/functions/totp.js` against the RFC's own test vectors.
 *
 * Hand-rolled crypto is only defensible if it is checked against the
 * specification rather than against itself, so this runs the published vectors
 * from RFC 4226 (HOTP, by counter) and RFC 6238 (TOTP, by time) rather than
 * asserting that generate-then-verify round-trips — which would pass just as
 * happily on an implementation that was wrong in a self-consistent way.
 *
 * No emulator: this is a pure function. `npm --prefix rules-tests run test:totp`
 */

const { test } = require('node:test');
const assert = require('node:assert');
const totp = require('../functions/totp');

// RFC 4226 Appendix D. The shared secret is the ASCII "12345678901234567890",
// which is `GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ` in base32.
const RFC4226_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const RFC4226 = [
  '755224', '287082', '359152', '969429', '338314',
  '254676', '287922', '162583', '399871', '520489',
];

test('RFC 4226 Appendix D: the ten published HOTP values', () => {
  RFC4226.forEach((expected, counter) => {
    assert.equal(totp.codeFor(RFC4226_SECRET, counter), expected,
      `counter ${counter}`);
  });
});

// RFC 6238 Appendix B, the SHA-1 rows. Same secret, indexed by unix time.
const RFC6238 = [
  [59, '94287082'],
  [1111111109, '07081804'],
  [1111111111, '14050471'],
  [1234567890, '89005924'],
  [2000000000, '69279037'],
  [20000000000, '65353130'],
];

test('RFC 6238 Appendix B: TOTP by wall-clock time', () => {
  for (const [seconds, eightDigits] of RFC6238) {
    // The RFC prints eight digits; this implementation emits six, which is
    // what every authenticator app shows. The six are the low six.
    const expected = eightDigits.slice(-6);
    const counter = Math.floor(seconds / totp.STEP_SECONDS);
    assert.equal(totp.codeFor(RFC4226_SECRET, counter), expected,
      `t=${seconds}`);
  }
});

test('base32 decoding accepts what a person actually pastes', () => {
  const want = Buffer.from('12345678901234567890');
  assert.deepEqual(totp.base32Decode(RFC4226_SECRET), want);
  assert.deepEqual(totp.base32Decode(RFC4226_SECRET.toLowerCase()), want);
  assert.deepEqual(
    totp.base32Decode('GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ'), want);
  assert.throws(() => totp.base32Decode('not-base32!'));
});

test('verify accepts the current step', () => {
  const now = 1111111109 * 1000;
  assert.equal(totp.verify(RFC4226_SECRET, '081804', { now }), true);
});

test('and the step either side, for clock drift', () => {
  const now = 1111111109 * 1000;
  const counter = Math.floor(1111111109 / 30);
  for (const drift of [-1, 0, 1]) {
    const code = totp.codeFor(RFC4226_SECRET, counter + drift);
    assert.equal(totp.verify(RFC4226_SECRET, code, { now }), true,
      `drift ${drift}`);
  }
});

test('THE ONE THAT MATTERS: and nothing else', () => {
  const now = 1111111109 * 1000;
  const counter = Math.floor(1111111109 / 30);
  // Two steps out is 60+ seconds stale and must not open the queues.
  for (const drift of [-2, 2, 10, -10]) {
    const code = totp.codeFor(RFC4226_SECRET, counter + drift);
    assert.equal(totp.verify(RFC4226_SECRET, code, { now }), false,
      `drift ${drift} must be refused`);
  }
  // A code for a different secret, at the same instant.
  const other = totp.generateSecret();
  assert.equal(
    totp.verify(RFC4226_SECRET, totp.codeFor(other, counter), { now }), false);
});

test('junk is refused rather than throwing', () => {
  for (const junk of ['', null, undefined, 'abcdef', '12345', '1234567',
                      '  ', '00000a', 12345]) {
    assert.equal(totp.verify(RFC4226_SECRET, junk), false, String(junk));
  }
});

test('a generated secret is base32 and long enough to be worth having', () => {
  const s = totp.generateSecret();
  assert.match(s, /^[A-Z2-7]{32}$/);
  assert.equal(totp.base32Decode(s).length, 20);
  assert.notEqual(s, totp.generateSecret());
});

test('the provisioning URI is what an authenticator app expects', () => {
  const uri = totp.provisioningUri('GEZDGNBVGY3TQOJQ', '+966559020008');
  assert.ok(uri.startsWith('otpauth://totp/Mokawlon%3A%2B966559020008?'));
  assert.match(uri, /secret=GEZDGNBVGY3TQOJQ/);
  assert.match(uri, /issuer=Mokawlon/);
  assert.match(uri, /period=30/);
});

/**
 * The guess budget on the second factor.
 *
 * `verifyOtp` meters the first factor from four directions; until this existed
 * the second had nothing, and six digits with a ±1-step tolerance is three live
 * codes in a million — brute-forceable by anybody who had already taken over a
 * moderator's number, which is the one attack the second factor is there to
 * survive.
 *
 * The window refills rather than locking, on purpose: SECURITY.md counts the
 * moderator second factor among the changes that can lock the maintainer out,
 * so the worst this can do to a real moderator is cost them fifteen minutes.
 */
const {budgetFor, MAX_ATTEMPTS, ATTEMPT_WINDOW_MS} = totp;
const T0 = 1_700_000_000_000;

test('budget: opens a window on the first guess', () => {
  const d = budgetFor(undefined, T0);
  assert.equal(d.allowed, true);
  assert.equal(d.remaining, MAX_ATTEMPTS - 1);
  assert.deepEqual(d.next, {count: 1, windowStart: T0});
});

test('budget: spends exactly MAX_ATTEMPTS guesses, then refuses', () => {
  let state;
  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    const d = budgetFor(state, T0 + i);
    assert.equal(d.allowed, true, `guess ${i} should be allowed`);
    assert.equal(d.remaining, MAX_ATTEMPTS - i);
    state = d.next;
    // The window is pinned to the FIRST guess, so the budget cannot be
    // stretched by spacing guesses just inside it.
    assert.equal(state.windowStart, T0 + 1);
  }
  const over = budgetFor(state, T0 + MAX_ATTEMPTS + 1);
  assert.equal(over.allowed, false);
  assert.equal(over.remaining, 0);
  assert.equal(over.next, null, 'a refused guess must not be written back');
});

test('budget: refills once the window has passed, with no lockout to lift', () => {
  let state;
  for (let i = 0; i < MAX_ATTEMPTS; i++) state = budgetFor(state, T0).next;
  assert.equal(budgetFor(state, T0 + ATTEMPT_WINDOW_MS - 1).allowed, false);

  const after = budgetFor(state, T0 + ATTEMPT_WINDOW_MS);
  assert.equal(after.allowed, true, 'the window must heal on its own');
  assert.deepEqual(after.next, {count: 1, windowStart: T0 + ATTEMPT_WINDOW_MS});
});

test('budget: treats a junk or absent counter as a fresh window rather than throwing', () => {
  for (const junk of [undefined, null, {}, {count: 'many'}, {windowStart: 'now'}]) {
    const d = budgetFor(junk, T0);
    assert.equal(d.allowed, true);
    assert.equal(d.next.count, 1);
    assert.equal(d.next.windowStart, T0);
  }
});
