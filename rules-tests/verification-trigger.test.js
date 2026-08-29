'use strict';

/**
 * End-to-end test for `onVerificationRequestCreated`, against the Firestore
 * **and Functions** emulators.
 *
 * The rules suites prove a contractor cannot badge themselves. This proves the
 * other half: that the one thing which *can* set the badge does so correctly,
 * and only when it should.
 *
 * Run: npm --prefix rules-tests run test:verification
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert');

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
const admin = require('firebase-admin');

const PHONE = '+966500000001';
let db;

before(() => {
  admin.initializeApp({ projectId: 'mokawlon-test' });
  db = admin.firestore();
});
after(async () => { await admin.app().delete(); });

async function wipe() {
  for (const col of ['users', 'verificationRequests']) {
    const docs = await db.collection(col).listDocuments();
    for (const d of docs) {
      const subs = await d.listCollections();
      for (const sub of subs) {
        const inner = await sub.listDocuments();
        await Promise.all(inner.map((i) => i.delete()));
      }
      await d.delete();
    }
  }
}
beforeEach(wipe);

async function seedContractor(over = {}) {
  await db.collection('users').doc(PHONE).set({
    phone: PHONE, name: 'عبدالله محمد', wasCustomer: false,
    location: 'الرياض', date: new Date().toISOString(), ...over,
  });
}

async function submit(over = {}) {
  await db.collection('verificationRequests').doc(PHONE).set({
    contractorPhone: PHONE, contractorName: 'عبدالله محمد',
    document: 'commercialRegistration', documentNumber: '1010101010',
    submittedAt: new Date().toISOString(), documentPath: '',
    status: 'pending', ...over,
  });
}

/** Polls until the trigger has written a decision, or gives up. */
async function decisionFor(phone, { timeoutMs = 15000 } = {}) {
  const started = Date.now();
  for (;;) {
    const snap = await db.collection('users').doc(phone).get();
    const data = snap.data() || {};
    if (data.verificationStatus || Date.now() - started > timeoutMs) {
      return data;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function notificationsFor(phone) {
  const snap = await db.collection('users').doc(phone)
    .collection('notifications').get();
  return snap.docs.map((d) => d.data());
}

describe('onVerificationRequestCreated', () => {
  test('a well-formed submission moves the contractor to pending', async () => {
    await seedContractor();
    await submit();

    const user = await decisionFor(PHONE);
    assert.strictEqual(user.verificationStatus, 'pending');
    // Never stamped without a real approval.
    assert.strictEqual(user.verifiedAt, '');
  });

  test('a malformed CR number is rejected immediately', async () => {
    await seedContractor();
    await submit({ documentNumber: '123' });

    const user = await decisionFor(PHONE);
    assert.strictEqual(user.verificationStatus, 'rejected');
    // A rejection the contractor cannot act on is a dead end.
    assert.match(user.verificationNote, /10/);
  });

  test('the function NEVER grants verified on its own', async () => {
    // Without a registry contract, a ten-digit string proves nothing. If this
    // ever starts passing, the badge has silently become meaningless again.
    await seedContractor();
    await submit();
    const user = await decisionFor(PHONE);
    assert.notStrictEqual(user.verificationStatus, 'verified');
  });

  test('the contractor is told what happened', async () => {
    await seedContractor();
    await submit({ documentNumber: '123' });
    await decisionFor(PHONE);

    // Poll: the inbox write follows the decision.
    let notes = [];
    for (let i = 0; i < 30 && notes.length === 0; i++) {
      notes = await notificationsFor(PHONE);
      if (notes.length === 0) await new Promise((r) => setTimeout(r, 300));
    }
    assert.strictEqual(notes.length, 1);
    assert.match(notes[0].title, /التوثيق/);
  });

  test('a freelance certificate uses its own format rule', async () => {
    await seedContractor();
    await submit({ document: 'freelanceCertificate', documentNumber: '123456' });

    const user = await decisionFor(PHONE);
    assert.strictEqual(user.verificationStatus, 'pending');
  });

  test('the decision is mirrored onto the request for human triage', async () => {
    await seedContractor();
    await submit();
    await decisionFor(PHONE);

    const req = (await db.collection('verificationRequests').doc(PHONE).get())
      .data();
    assert.strictEqual(req.status, 'pending');
    assert.ok(req.decidedAt, 'decidedAt should be stamped');
    assert.strictEqual(req.registryOutcome, 'notChecked');
  });

  test('a submission for a non-existent user is ignored safely', async () => {
    await submit();
    // No user document to decide about; must not throw or create one.
    await new Promise((r) => setTimeout(r, 3000));
    const snap = await db.collection('users').doc(PHONE).get();
    assert.strictEqual(snap.exists, false);
  });

  test('THE LOOP GUARD: the function does not re-trigger on its own write',
    async () => {
      // `onDocumentWritten` fires on the trigger's own mirror-write back to the
      // request. If a `pending` decision writes `status: 'pending'` again and
      // the guard only checks the status, this recurses forever — burning money
      // and sending a notification on every pass.
      await seedContractor();
      await submit();
      await decisionFor(PHONE);

      // Let any runaway loop get several passes in.
      await new Promise((r) => setTimeout(r, 6000));

      const notes = await notificationsFor(PHONE);
      assert.strictEqual(notes.length, 1,
        `expected exactly one notification, got ${notes.length} — the trigger `
        + 'is re-firing on its own write');
    });

  test('a genuine re-submission is processed again', async () => {
    // The loop guard must not be so tight that a contractor fixing their number
    // after a rejection is ignored.
    await seedContractor();
    await submit({ documentNumber: '123' });
    let user = await decisionFor(PHONE);
    assert.strictEqual(user.verificationStatus, 'rejected');

    await db.collection('users').doc(PHONE)
      .set({ verificationStatus: '' }, { merge: true });
    await submit({ documentNumber: '1010101010' });

    user = await decisionFor(PHONE);
    assert.strictEqual(user.verificationStatus, 'pending');
  });
});
