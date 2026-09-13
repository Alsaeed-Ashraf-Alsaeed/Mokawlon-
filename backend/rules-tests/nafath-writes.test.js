/**
 * The Nafath callback, driven against a real Firestore emulator.
 *
 * `nafath.test.js` proves the two collections are closed. This proves the
 * WRITES are what the clients read: the badge lands on the account, the number
 * lands where nobody can read it, and one identity cannot take two accounts.
 */
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
process.env.GCLOUD_PROJECT = 'mokawlon-nafath-e2e';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');
const nafath = require('../functions/nafath');

admin.initializeApp({projectId: 'mokawlon-nafath-e2e'});
const db = admin.firestore();

const PEPPER = 'test-pepper';
const OWNER = '+966500000001';
const OTHER = '+966500000002';

/// The callback's write step, transcribed from `nafathCallback` in
/// `backend/functions/index.js`. Transcribed rather than imported because index.js
/// pulls the whole functions app; what is being checked is the SHAPE the
/// clients read, and the shape is here.
async function land(uid, nationalId, {assertedBy = 'mock'} = {}) {
  const idKey = nafath.identityKey(PEPPER, nationalId);
  const idRef = db.collection('nafathIdentities').doc(idKey);

  const taken = await db.runTransaction(async (tx) => {
    const snap = await tx.get(idRef);
    if (snap.exists && snap.data().phone !== uid) return snap.data().phone;
    tx.set(idRef, {phone: uid, assertedAt: Date.now(), assertedBy});
    return null;
  });
  if (taken) return {problem: 'identity_taken', heldBy: taken};

  const now = new Date().toISOString();
  await db.collection('users').doc(uid).set(
      {nafathVerified: true, nafathVerifiedAt: now}, {merge: true});
  await db.doc(`users/${uid}/private/identity`).set(
      {nationalId, assertedAt: now, assertedBy});
  return {problem: null};
}

test.before(async () => {
  for (const c of ['users', 'nafathIdentities']) {
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map((d) => d.ref.delete()));
  }
});

test('a verification lands the badge, and the number nowhere public', async () => {
  const before = await db.collection('users').doc(OWNER).get();
  assert.strictEqual(before.exists, false);

  const {problem} = await land(OWNER, '1012345678');
  assert.strictEqual(problem, null);

  const user = (await db.collection('users').doc(OWNER).get()).data();
  assert.strictEqual(user.nafathVerified, true, 'the badge must be a real boolean');
  assert.ok(user.nafathVerifiedAt, 'and dated');
  // THE ONE THAT MATTERS: `users/{phone}` is `allow get: if true`.
  assert.ok(!('nationalId' in user),
      'the national ID must never reach the world-readable document');
  assert.strictEqual(JSON.stringify(user).includes('1012345678'), false);

  const priv = (await db.doc(`users/${OWNER}/private/identity`).get()).data();
  assert.strictEqual(priv.nationalId, '1012345678');
  assert.strictEqual(priv.assertedBy, 'mock',
      'a mock-granted badge must be sweepable the day real credentials land');
});

test('the index is keyed by HMAC and never holds the number', async () => {
  const key = nafath.identityKey(PEPPER, '1012345678');
  const row = (await db.collection('nafathIdentities').doc(key).get()).data();
  assert.strictEqual(row.phone, OWNER);
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.ok(!key.includes('1012345678'));
});

test('THE FRAUD IT EXISTS TO STOP: one identity cannot take a second account',
    async () => {
      // A person refused a licence verifying again under another phone is
      // exactly what المادة الثامنة/٢ is for.
      const {problem, heldBy} = await land(OTHER, '1012345678');
      assert.strictEqual(problem, 'identity_taken');
      assert.strictEqual(heldBy, OWNER);

      const second = await db.collection('users').doc(OTHER).get();
      assert.strictEqual(second.exists, false,
          'the refused account must carry no badge at all');
    });

test('re-verifying the same account is idempotent, not a collision', async () => {
  const {problem} = await land(OWNER, '1012345678');
  assert.strictEqual(problem, null, 'somebody re-running it is not fraud');
  const user = (await db.collection('users').doc(OWNER).get()).data();
  assert.strictEqual(user.nafathVerified, true);
});

test('a different identity on a different account is fine', async () => {
  const {problem} = await land(OTHER, '2000000000');
  assert.strictEqual(problem, null);
  const user = (await db.collection('users').doc(OTHER).get()).data();
  assert.strictEqual(user.nafathVerified, true);
});

test('and `land` above has not drifted from the callback it transcribes', () => {
  // The weakness of transcribing rather than importing: this file could go on
  // passing while `nafathCallback` writes something else entirely. Importing
  // it would pull the whole functions app — 26 triggers and a secrets binding
  // — into a rules test, so this is the cheap guard instead: every path and
  // field asserted above must still appear in the function.
  const source = fs.readFileSync(
      path.resolve(__dirname, '../functions/index.js'), 'utf8');
  const callback = source.slice(source.indexOf('exports.nafathCallback'));
  assert.ok(callback.length > 0, 'nafathCallback must exist');

  for (const token of [
    'nafathVerified',
    'nafathVerifiedAt',
    'nationalId',
    'assertedBy',
    "'private'",
    'identityKey',
  ]) {
    assert.ok(callback.includes(token),
        `nafathCallback no longer mentions ${token} — this test is stale`);
  }
});
