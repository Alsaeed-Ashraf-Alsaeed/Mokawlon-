// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
'use strict';

/**
 * TOTP (RFC 6238), the second factor for a moderator.
 *
 * ## Why this file exists
 *
 * A moderator is a phone number — `isModerator()` in `firestore.rules`,
 * `Moderators.phones` in the app, `MODERATOR_PHONES` here — and the only proof
 * of a phone number in this product is a code delivered to it. So the entire
 * admin surface, which reads complainants' names, phone numbers, national IDs
 * and their accounts of disputes, rests on one WhatsApp account and one SIM.
 * A SIM swap is not exotic; it is the standard attack on exactly this design,
 * and it needed no second step here.
 *
 * TOTP is the second step. The secret lives in `serverConfig`, which
 * `firestore.rules` denies to every client in both directions, and in the
 * moderator's authenticator app. Someone holding the SIM gets a session; they
 * do not get the queues.
 *
 * ## Hand-rolled, and why that is defensible here
 *
 * TOTP is HMAC-SHA1 over a counter, truncated. It is thirty lines against
 * `node:crypto`, it has no state, and adding a dependency to a Cloud Functions
 * bundle for it costs cold-start time on every function in the deployment.
 * What makes hand-rolling crypto dangerous is inventing it; this implements a
 * twenty-year-old spec whose test vectors are in the RFC, and `totp.test.js`
 * runs them.
 */

const crypto = require('node:crypto');

/** RFC 4648 base32, which is what every authenticator app speaks. */
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** A new secret, as base32. 20 bytes is the RFC 4226 recommendation. */
function generateSecret(bytes = 20) {
  const buf = crypto.randomBytes(bytes);
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) {
    out += BASE32[parseInt(bits.slice(i, i + 5), 2)];
  }
  return out;
}

/** base32 → Buffer. Tolerates lower case, spaces and `=` padding. */
function base32Decode(secret) {
  const clean = String(secret).toUpperCase().replace(/[=\s]/g, '');
  let bits = '';
  for (const ch of clean) {
    const v = BASE32.indexOf(ch);
    if (v < 0) throw new Error(`not base32: ${ch}`);
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

/** The six digits for one 30-second step. */
function codeFor(secret, counter) {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  // 64-bit big-endian counter. `writeBigUInt64BE` rather than two 32-bit
  // halves, which is where hand-rolled implementations usually go wrong.
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = crypto.createHmac('sha1', key).update(msg).digest();
  // Dynamic truncation, RFC 4226 §5.3.
  const offset = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[offset] & 0x7f) << 24) |
              ((mac[offset + 1] & 0xff) << 16) |
              ((mac[offset + 2] & 0xff) << 8) |
              (mac[offset + 3] & 0xff);
  return String(bin % 1000000).padStart(6, '0');
}

const STEP_SECONDS = 30;

/**
 * Whether [code] is valid for [secret] right now.
 *
 * `window: 1` accepts the previous and next step as well as the current one —
 * about ninety seconds in all. That is the usual allowance for clock drift
 * between a phone and a server, and for the seconds between reading a code and
 * finishing typing it.
 *
 * Compared with `timingSafeEqual`. The comparison is against a value an
 * attacker supplies and repeats, which is exactly the shape a timing oracle
 * needs, and `verifyOtp` already holds this discipline for the sign-in code.
 */
function verify(secret, code, {now = Date.now(), window = 1} = {}) {
  const given = String(code || '').trim();
  if (!/^\d{6}$/.test(given)) return false;
  const counter = Math.floor(now / 1000 / STEP_SECONDS);
  const expected = Buffer.from(given);
  let ok = false;
  for (let drift = -window; drift <= window; drift++) {
    const candidate = Buffer.from(codeFor(secret, counter + drift));
    // Not short-circuited: every step is compared whatever the first one said,
    // so the time this takes does not depend on which one matched.
    if (candidate.length === expected.length &&
        crypto.timingSafeEqual(candidate, expected)) {
      ok = true;
    }
  }
  return ok;
}

/** The URI an authenticator app scans. */
function provisioningUri(secret, account, issuer = 'Mokawlon') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/// The guess budget for the second factor, and the window it refills over.
///
/// `verifyOtp` throttles the FIRST factor carefully — a cooldown, a daily cap,
/// an IP quota and `MAX_VERIFY_ATTEMPTS`. The second factor had nothing. A TOTP
/// is six digits and [verify] accepts the step either side, so three codes in a
/// million are live at any instant; an attacker who has already taken over a
/// moderator's number could keep calling until one landed. The second factor
/// exists to survive exactly that takeover.
///
/// The window is a stamp that is compared, never a lockout that has to be
/// lifted — a moderator who burns the budget waits it out, and nobody has to
/// clear anything by hand. SECURITY.md calls the moderator second factor one of
/// the two changes that can lock the maintainer out, which is why this heals
/// itself.
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

/**
 * Whether this guess may proceed, and what the counter should become.
 *
 * Pure, so the arithmetic can be tested without a Firestore: `prev` is whatever
 * the attempts document holds for this moderator (`{}` when it holds nothing),
 * and the caller writes `next` back inside its transaction.
 *
 * A window older than [ATTEMPT_WINDOW_MS] is not carried forward — it starts
 * again at this guess rather than being cleared by anything.
 */
function budgetFor(prev, now = Date.now()) {
  const mine = prev || {};
  const fresh = typeof mine.windowStart === 'number' &&
    now - mine.windowStart < ATTEMPT_WINDOW_MS;
  const used = fresh ? mine.count || 0 : 0;

  if (used >= MAX_ATTEMPTS) {
    return {allowed: false, remaining: 0, next: null};
  }
  return {
    allowed: true,
    remaining: MAX_ATTEMPTS - (used + 1),
    next: {count: used + 1, windowStart: fresh ? mine.windowStart : now},
  };
}

module.exports = {
  generateSecret, base32Decode, codeFor, verify, provisioningUri,
  STEP_SECONDS, budgetFor, MAX_ATTEMPTS, ATTEMPT_WINDOW_MS,
};
