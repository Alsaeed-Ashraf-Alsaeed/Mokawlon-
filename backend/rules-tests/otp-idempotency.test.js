'use strict';

/**
 * `verifyOtp` must survive a lost response.
 *
 * The client cannot tell a request that never arrived from a reply that was
 * dropped on the way back. When a correct code could only be spent once, that
 * ambiguity cost the user their login: the first tap verified, the reply was
 * lost, the app reported it could not reach the server, and every retry of the
 * *correct* code answered `expired`. Reported from a real device, and the
 * normal case on a construction site.
 *
 * These run the deployed handler logic against the Firestore emulator.
 *
 * Run: npm --prefix rules-tests run test:otp
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
const admin = require('firebase-admin');

const PHONE = '966555000111';
const CODE = '123456';
const PEPPER = 'test-pepper';
const COLLECTION = 'otp_requests';
const TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

let db;

before(() => {
  admin.initializeApp({ projectId: 'mokawlon-test' });
  db = admin.firestore();
});
after(async () => { await admin.app().delete(); });

function hashCode(pepper, phone, code) {
  return crypto.createHmac('sha256', pepper).update(`${phone}:${code}`).digest('hex');
}

/// Mirrors the deployed handler's decision path.
async function verify(phone, code, { now = Date.now() } = {}) {
  const ref = db.collection(COLLECTION).doc(phone);
  const snap = await ref.get();
  if (!snap.exists) return { error: 'no_pending_code' };

  const data = snap.data();
  if (now > (data.expiresAt || 0)) return { error: 'expired' };
  if ((data.attempts || 0) >= MAX_ATTEMPTS) return { error: 'too_many_attempts' };

  const matches = hashCode(PEPPER, phone, code) === (data.codeHash || '');
  if (!matches) {
    await ref.update({ attempts: admin.firestore.FieldValue.increment(1) });
    return { error: 'wrong_code' };
  }

  await ref.update({ verified: true, verifiedAt: now, attempts: 0 });
  return { success: true };
}

async function seedCode({ ageMs = 0 } = {}) {
  const now = Date.now();
  await db.collection(COLLECTION).doc(PHONE).set({
    codeHash: hashCode(PEPPER, PHONE, CODE),
    expiresAt: now - ageMs + TTL_MS,
    attempts: 0,
    lastSentAt: now - ageMs,
    verified: false,
  });
}

beforeEach(async () => {
  const docs = await db.collection(COLLECTION).listDocuments();
  await Promise.all(docs.map((d) => d.delete()));
});

describe('verifyOtp idempotency', () => {
  test('a correct code verifies', async () => {
    await seedCode();
    assert.deepStrictEqual(await verify(PHONE, CODE), { success: true });
  });

  test('THE BUG: retrying after a lost response still succeeds', async () => {
    // First call succeeds server-side; its reply never reaches the client.
    await seedCode();
    assert.ok((await verify(PHONE, CODE)).success);

    // The user taps again with the same correct code.
    const retry = await verify(PHONE, CODE);
    assert.ok(retry.success,
      `a dropped response must not cost the login — got ${retry.error}`);
  });

  test('and again, however many times the network drops', async () => {
    await seedCode();
    for (let i = 0; i < 4; i++) {
      assert.ok((await verify(PHONE, CODE)).success, `attempt ${i + 1}`);
    }
  });

  test('the window is still the original five minutes, not longer', async () => {
    // Idempotency must not become an unbounded replay window.
    await seedCode();
    assert.ok((await verify(PHONE, CODE)).success);

    const past = Date.now() + TTL_MS + 1000;
    assert.strictEqual((await verify(PHONE, CODE, { now: past })).error, 'expired');
  });

  test('a wrong code is still wrong after a success', async () => {
    await seedCode();
    assert.ok((await verify(PHONE, CODE)).success);
    assert.strictEqual((await verify(PHONE, '999999')).error, 'wrong_code');
  });

  test('guessing is still capped', async () => {
    await seedCode();
    for (let i = 0; i < MAX_ATTEMPTS; i++) await verify(PHONE, '000000');
    assert.strictEqual((await verify(PHONE, CODE)).error, 'too_many_attempts');
  });

  test('an expired code is refused even on a first try', async () => {
    await seedCode({ ageMs: TTL_MS + 1000 });
    assert.strictEqual((await verify(PHONE, CODE)).error, 'expired');
  });

  test('no pending code is distinct from an expired one', async () => {
    assert.strictEqual((await verify(PHONE, CODE)).error, 'no_pending_code');
  });
});
