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
  for (const col of ['users', 'verificationRequests', 'serverConfig']) {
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
beforeEach(async () => {
  await wipe();
  // This suite covers the path with **no registry**: format checks, the loop
  // guard, notifications. Registry checking is switched off explicitly rather
  // than left to depend on whether a key happens to be present in the
  // environment — which is what previously made this suite's result vary with
  // an unrelated test's fixture.
  await db.doc('serverConfig/wathq').set({enabled: false});
});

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

/// Polls until the trigger has written a decision.
///
/// The timeout is generous because the **first** invocation in a run pays a
/// Cloud Function cold start, which on a machine already busy from another
/// suite took longer than a tighter budget allowed. That produced a suite which
/// passed alone and failed in sequence — a flaky security test, which is worse
/// than no test, because the natural response is to re-run until it is green.
///
/// Throws rather than returning empty data on timeout, so a slow trigger reads
/// as "the trigger did not run" instead of as a wrong decision.
async function decisionFor(phone, { timeoutMs = 45000 } = {}) {
  const started = Date.now();
  for (;;) {
    const snap = await db.collection('users').doc(phone).get();
    const data = snap.data() || {};
    if (data.verificationStatus) return data;
    if (Date.now() - started > timeoutMs) {
      throw new Error(
        `the trigger wrote no decision for ${phone} within ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function notificationsFor(phone) {
  const snap = await db.collection('users').doc(phone)
    .collection('notifications').get();
  return snap.docs.map((d) => d.data());
}

/// Reads the request's `decidedAt`, polling until the mirror write lands.
///
/// This is the loop guard's real witness. The obvious one — "exactly one
/// notification" — cannot see a runaway loop at all: the inbox id is
/// deterministic (`verifSubmission|phone|submittedAt`) and `create()` refuses
/// the replay, so the count is pinned at 1 by that id whether the guard holds
/// or not. Measured, not reasoned: with `verificationEvidenceChanged` forced
/// to always report a change — a guard that never shuts — the notification
/// assertion stayed green. `decidedAt` is re-stamped on every pass through the
/// handler, so it moves exactly when the loop runs.
async function decidedAtFor(phone, { timeoutMs = 45000 } = {}) {
  const started = Date.now();
  for (;;) {
    const req = (await db.collection('verificationRequests').doc(phone).get())
      .data() || {};
    if (req.decidedAt) return req.decidedAt;
    if (Date.now() - started > timeoutMs) {
      throw new Error(`no decidedAt on the request within ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

/// Polls until the contractor's badge satisfies `done`.
///
/// `decisionFor` cannot serve the two revocation tests: it returns on the
/// FIRST truthy `verificationStatus`, and both of them start from a badge that
/// is already truthy, so it would hand back the very value the test is waiting
/// to see change.
async function badgeSettles(phone, done, { timeoutMs = 45000, what } = {}) {
  const started = Date.now();
  for (;;) {
    const data = (await db.collection('users').doc(phone).get()).data() || {};
    if (done(data)) return data;
    if (Date.now() - started > timeoutMs) {
      throw new Error(
        `verificationStatus stayed "${data.verificationStatus}" for `
        + `${timeoutMs}ms; expected ${what}`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

/// Puts the contractor where a moderator's approval leaves them.
///
/// Written straight onto the user document rather than driven through
/// `onVerificationRequestDecided`. These tests are about what happens to a
/// badge that already exists; routing each of them through a second trigger
/// would be testing that trigger instead, and would make a failure here
/// ambiguous between the two.
async function grantBadge() {
  await db.collection('users').doc(PHONE).set({
    verificationStatus: 'verified',
    verifiedAt: new Date().toISOString(),
    verificationNote: 'موثق',
  }, { merge: true });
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
    for (let i = 0; i < 100 && notes.length === 0; i++) {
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
    // Registry checking is off in this suite, so the trigger must record that
    // it reached no registry verdict rather than inventing one.
    //
    // Two distinct ways to get there, and both are correct: `notChecked` when
    // no API key exists at all, `notConfigured` when a key exists but the
    // console switch is off. The test asserts the meaning, not which of the two
    // the environment happened to produce.
    assert.ok(
      ['notChecked', 'notConfigured'].includes(req.registryOutcome),
      `expected no registry verdict, got "${req.registryOutcome}"`,
    );
    // What must never happen: a verdict appearing without a registry.
    assert.notStrictEqual(req.registryOutcome, 'confirmed');
  });

  test('a submission for a non-existent user is ignored safely', async () => {
    await submit();
    // No user document to decide about; must not throw or create one. A fixed
    // wait is correct here — there is no positive signal to poll for, and the
    // assertion is about something never appearing.
    await new Promise((r) => setTimeout(r, 6000));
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
      // PIN THE FIXTURE, or the oracle below is contingent on it. `decidedAt`
      // is only reached past `if (request.status !== 'pending') return`, and
      // this fixture lands in the pending branch for three independent reasons
      // — a well-formed ten-digit number, an empty `documentPath` so the scan
      // is skipped, and Wathq disabled in `beforeEach`. Change any of them and
      // the decision becomes `rejected` or `verified`; the belt-and-braces
      // return then short-circuits re-entry, `decidedAt` stops moving for a
      // reason that is not the loop guard, and this test would pass with the
      // guard removed. Asserting it makes the dependency fail loudly instead of
      // silently. (`mokawlon-3a` and `mokawlon-e6`, independently.)
      assert.strictEqual((await decisionFor(PHONE)).verificationStatus, 'pending',
        'the fixture no longer decides `pending`, so decidedAt is not the loop guard');
      const stamped = await decidedAtFor(PHONE);

      // Let any runaway loop get several passes in.
      await new Promise((r) => setTimeout(r, 6000));

      // The oracle. `decidedAt` is written on every pass through the handler,
      // so a still value is the handler not having run again.
      assert.strictEqual(await decidedAtFor(PHONE), stamped,
        'decidedAt moved — the trigger is re-firing on its own write');
      // Kept as the second arm, but it is NOT what proves the guard: the
      // deterministic inbox id holds this at 1 on its own. See `decidedAtFor`.
      const notes = await notificationsFor(PHONE);
      assert.strictEqual(notes.length, 1,
        `expected exactly one notification, got ${notes.length}`);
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

  test('withdrawing the request takes the badge with it', async () => {
    // The badge is a claim that we hold a document. A contractor who submits a
    // real certificate, is approved, and then deletes the request must not
    // keep a checkmark with nothing behind it — that is a permanent verified
    // account for the price of one document and one delete.
    await seedContractor();
    await submit();
    await decisionFor(PHONE);
    await grantBadge();

    await db.collection('verificationRequests').doc(PHONE).delete();

    const user = await badgeSettles(
      PHONE, (d) => d.verificationStatus === 'unverified',
      { what: 'unverified after the request was withdrawn' });
    // The stamp has to go too. A cleared status beside a live `verifiedAt`
    // reads as "was verified on this date" everywhere it is rendered.
    assert.strictEqual(user.verifiedAt, '');

    // A badge that vanishes silently is its own bug: the contractor cannot fix
    // what nobody told them about.
    const titles = (await notificationsFor(PHONE)).map((n) => n.title);
    assert.ok(titles.some((t) => /إلغاء/.test(t)),
      `expected a revocation notice, got ${JSON.stringify(titles)}`);
  });

  test('editing the document without a new stamp revokes the badge',
    async () => {
      await seedContractor();
      await submit();
      await decisionFor(PHONE);
      await grantBadge();

      const stored = (await db.collection('verificationRequests').doc(PHONE)
        .get()).data();
      // Same shape, one digit different, derived from the fixture rather than
      // typed — the repo keeps identifier-shaped literals out of test source,
      // and deriving it also guarantees the two numbers differ.
      const last = Number(stored.documentNumber.slice(-1));
      const edited = stored.documentNumber.slice(0, -1) + ((last + 1) % 10);
      assert.notStrictEqual(edited, stored.documentNumber);

      // The exploit exactly as a direct SDK call sends it: a different number,
      // the ORIGINAL `submittedAt`, and `status` back to `pending` because the
      // rules refuse a contractor write whose result says anything else.
      // Before the fix the guard returned on the unchanged stamp, and the
      // `verified` badge stayed over a number nobody had ever checked.
      await db.collection('verificationRequests').doc(PHONE).set({
        documentNumber: edited,
        submittedAt: stored.submittedAt,
        status: 'pending',
      }, { merge: true });

      // `pending` on a well-formed number, `rejected` if the edited digit
      // happens to break the format. Both are correct; what must not survive
      // is `verified`, so that is what the test pins.
      const user = await badgeSettles(
        PHONE, (d) => d.verificationStatus !== 'verified',
        { what: 'the badge to be taken back after an unstamped edit' });
      assert.ok(['pending', 'rejected'].includes(user.verificationStatus),
        `unexpected status "${user.verificationStatus}"`);
      assert.strictEqual(user.verifiedAt, '');
    });

  test('re-writing the same submission still changes nothing', async () => {
    // The control on the test above, and the reason it is not enough to widen
    // the loop guard and call it done. Noticing an edited number is only safe
    // if the guard still SHUTS on a write that changed nothing a decision was
    // about — otherwise every write re-enters the handler and the
    // 167-notification loop is back. Test 8 proves the trigger's own mirror
    // write is absorbed; this proves a client's no-op re-write is too.
    await seedContractor();
    await submit();
    // Pinned for the reason the test above gives at length.
    assert.strictEqual((await decisionFor(PHONE)).verificationStatus, 'pending',
      'the fixture no longer decides `pending`, so decidedAt is not the loop guard');
    const stamped = await decidedAtFor(PHONE);

    const stored = (await db.collection('verificationRequests').doc(PHONE)
      .get()).data();
    await db.collection('verificationRequests').doc(PHONE).set({
      contractorName: stored.contractorName,
      document: stored.document,
      documentNumber: stored.documentNumber,
      documentPath: stored.documentPath,
      submittedAt: stored.submittedAt,
      status: 'pending',
    }, { merge: true });

    // Let any runaway loop get several passes in.
    await new Promise((r) => setTimeout(r, 6000));

    assert.strictEqual(await decidedAtFor(PHONE), stamped,
      'decidedAt moved — the widened guard is letting a no-op re-write through');
    const notes = await notificationsFor(PHONE);
    assert.strictEqual(notes.length, 1,
      `expected exactly one notification, got ${notes.length}`);
  });

  test('a deleted account gets no revocation row, and is not resurrected',
    async () => {
      // The invariant `deleteAccount` now leans on. It deletes the account
      // document and only THEN the verification request, so this trigger finds
      // no user and does nothing. Before that reordering it ran while the
      // account document still stood, wrote a revocation notice into the
      // subcollection the purge had just emptied, and Firestore does not delete
      // a subcollection with its parent — so the row outlived the account with
      // the phone number in its own document id, twice, for an erasure
      // performed under 5.1.1(v). (`mokawlon-3a`.)
      //
      // The second half is the narrower one: `userRef.set(..., {merge: true})`
      // CREATES a missing document, so a revocation that read before the
      // deletion and wrote after it would resurrect `users/{phone}` holding
      // nothing but verification fields.
      //
      // WHAT THIS WITNESSES IS A PAIR, not either guard. Mutated: dropping
      // `if (!userSnap.exists) return` alone leaves it green, and so does
      // dropping the status check alone — with the account gone, `data()` is
      // undefined so `current` is undefined and whichever guard survives
      // returns. Only removing BOTH reds it, on the resurrection assertion.
      // Recorded because "this test covers that guard" was the first thing I
      // wrote and it was wrong; a single-mutation result here means the OTHER
      // guard held, not that the test is blind.
      await seedContractor();
      await submit();
      await decisionFor(PHONE);
      await grantBadge();

      // The account goes first, exactly as `deleteAccount` orders it.
      const notes = await db.collection('users').doc(PHONE)
        .collection('notifications').listDocuments();
      await Promise.all(notes.map((n) => n.delete()));
      await db.collection('users').doc(PHONE).delete();

      await db.collection('verificationRequests').doc(PHONE).delete();
      // No positive signal to poll for — the assertion is about two things
      // never appearing — so a fixed wait is the honest instrument here, as in
      // the non-existent-user test above.
      await new Promise((r) => setTimeout(r, 6000));

      assert.strictEqual((await db.collection('users').doc(PHONE).get()).exists,
        false, 'the account document was resurrected by the revocation write');
      const left = await notificationsFor(PHONE);
      assert.deepStrictEqual(left.map((n) => n.title), [],
        'a revocation notice was written into a deleted account\'s inbox, where '
        + 'nothing will ever delete it');
    });

  // THERE IS NO TEST HERE FOR THE STALE-EVENT GUARD, and that is a measured
  // conclusion rather than an omission. `revokeVerification` re-reads the
  // request and returns if one stands, so a redelivered delete cannot revoke
  // the badge of a submission it was never about (`mokawlon-3a` found the
  // hole). I wrote a test for it, and then killed the guard and watched the
  // test stay green: it drove "withdraw, then re-submit" and asserted the final
  // badge, which settles on `pending` whether the guard is there or not,
  // because the re-submission's own decision lands last either way.
  //
  // Asserting the absence of a `verifWithdrawn` row instead would distinguish
  // them — but only in one direction. With the guard in place the outcome
  // depends on whether the re-submission has landed by the time the delete
  // event is handled, so that assertion would be flaky green, which is worse
  // than absent: the natural response to a flaky security test is to re-run it.
  // An Eventarc redelivery cannot be produced from the emulator, so the state
  // the guard actually exists for is not reachable from here at all.
  //
  // So the guard ships unverified by test, deliberately and said out loud,
  // rather than behind a green that means nothing.
});
