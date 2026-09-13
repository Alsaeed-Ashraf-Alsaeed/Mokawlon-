'use strict';

/**
 * End-to-end test for the complaints register, against the Firestore **and
 * Functions** emulators.
 *
 * `admin-triage.test.js` proves the rules keep every client out of this
 * collection. This proves the other half: that the one thing which *can* write
 * to it does so correctly — a unique, sequential, speakable case number, a
 * server-stamped registration date, a lookup that will not disclose a stranger's
 * complaint, and an audit trail no moderator can edit.
 *
 * The concurrency case is the one that matters most. The document id **is** the
 * case number, so two callers handed the same number is not a cosmetic
 * collision: it is one complaint silently overwriting another in the register
 * we would be asked to produce.
 *
 * Run: npm --prefix rules-tests run test:complaints
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert');

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
const admin = require('firebase-admin');

const PROJECT = 'mokawlon-test';
const REGION = 'us-central1';
const FUNCTIONS_HOST = process.env.FUNCTIONS_EMULATOR_HOST || '127.0.0.1:5001';
const BASE = `http://${FUNCTIONS_HOST}/${PROJECT}/${REGION}`;

// The first entry of `MODERATOR_PHONES` in `backend/functions/index.js`.
const MODERATOR = '+966559020008';
const COMPLAINANT_LOCAL = '0500000001';
const COMPLAINANT = '+966500000001';

let db;

before(() => {
  admin.initializeApp({ projectId: PROJECT });
  db = admin.firestore();
});
after(async () => { await admin.app().delete(); });

async function wipe() {
  for (const col of ['complaints', 'complaintCounters', 'complaint_ip_limits',
                     'complaint_track_ip_limits']) {
    const docs = await db.collection(col).listDocuments();
    await Promise.all(docs.map((d) => d.delete()));
  }
}
beforeEach(wipe);

/** A complaint the server will accept, so each test overrides only its point. */
const valid = (over = {}) => ({
  name: 'عبدالله محمد',
  phone: COMPLAINANT_LOCAL,
  email: '',
  category: 'ad',
  subject: 'إعلان بسعر غير صحيح',
  details: 'الإعلان يعرض سعراً مختلفاً عن السعر الحقيقي عند التواصل مع المعلن.',
  ...over,
});

async function post(path, body) {
  const res = await fetch(`${BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const submit = (over) => post('submitComplaint', valid(over));
const track = (caseNumber, phone) =>
  post('trackComplaint', { caseNumber, phone });
const respond = (caseNumber, phone, message) =>
  post('respondToComplaint', { caseNumber, phone, message });
const appeal = (caseNumber, phone, reason) =>
  post('appealComplaint', { caseNumber, phone, reason });
const withdraw = (caseNumber, phone, reason) =>
  post('withdrawComplaint', { caseNumber, phone, reason });
const attach = (caseNumber, phone, files) =>
  post('attachComplaintEvidence', { caseNumber, phone, files });

/** A moderator's decision, exactly as `firestore.rules` permits it. */
const decide = (caseNumber, status, action, note = '') =>
  db.doc(`complaints/${caseNumber}`).update({
    status,
    lastAction: action,
    resolvedBy: MODERATOR,
    resolvedAt: '2026-09-02 10:00:00.000000',
    resolutionNote: note,
  });

/** A one-pixel PNG, for the evidence tests. */
const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The Riyadh year the register numbers by — see `riyadhYear`. */
const year = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Riyadh', year: 'numeric',
}).format(new Date());

describe('the complaints register', () => {

  // ------------------------------------------------------------ registration

  test('registering issues a case number and a date', async () => {
    const { status, body } = await submit();
    assert.equal(status, 200);
    assert.equal(body.success, true);

    // `MK-2026-000001-K4QM`: speakable, year-scoped, sequential — and then
    // four random characters. A complainant reads this out to a call centre or
    // types it into a REGA form, which is why the token alphabet has no `I`,
    // `O`, `0` or `1` in it.
    assert.match(body.caseNumber,
      new RegExp(`^MK-${year()}-\\d{6}-[A-HJ-NP-Z2-9]{4}$`));
    assert.ok(body.caseNumber.startsWith(`MK-${year()}-000001-`));

    // The registration date REGA asked for, server-stamped in Riyadh time and
    // never client-supplied.
    assert.match(body.createdAt, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\./);
  });

  test('the case number is the document id', async () => {
    const { body } = await submit();
    const snap = await db.doc(`complaints/${body.caseNumber}`).get();
    assert.ok(snap.exists, 'the register row is addressed by its case number');
    assert.equal(snap.data().caseNumber, body.caseNumber);
    assert.equal(snap.data().status, 'received');
  });

  test('a complaint is born with its first timeline stage', async () => {
    const { body } = await submit();
    const c = (await db.doc(`complaints/${body.caseNumber}`).get()).data();
    assert.equal(c.timeline.length, 1);
    assert.equal(c.timeline[0].status, 'received');
    assert.equal(c.timeline[0].at, c.createdAt);
  });

  test('numbers run in sequence', async () => {
    const a = await submit();
    const b = await submit();
    assert.ok(a.body.caseNumber.startsWith(`MK-${year()}-000001-`));
    assert.ok(b.body.caseNumber.startsWith(`MK-${year()}-000002-`));
  });

  test('THE ONE THAT MATTERS: the number is not derivable from the sequence', async () => {
    // `openCase` authenticates every read and every state change on a case —
    // track, respond, appeal, WITHDRAW — on (case number, complainant phone)
    // and nothing else. A pure sequence made one half free, and this platform
    // publishes the other half: `users/{phone}` is keyed by a phone number and
    // the sitemap lists thousands of them. So the token is what stops somebody
    // walking `MK-2026-000001` upwards against a list of known numbers and
    // reading — or withdrawing — other people's complaints.
    const a = await submit();
    const b = await submit();
    const tokenOf = (n) => n.split('-')[3];
    assert.notEqual(tokenOf(a.body.caseNumber), tokenOf(b.body.caseNumber),
      'two cases filed back to back must not share a token');

    // And the sequential form of a real case number is not a case number.
    const guessed = a.body.caseNumber.replace(/-[A-HJ-NP-Z2-9]{4}$/, '');
    const { status } = await track(guessed, COMPLAINANT_LOCAL);
    assert.equal(status, 404);
  });

  test('concurrent filings never share a number', async () => {
    // The whole reason registration and allocation live in one transaction.
    // Read-then-write outside one hands the same number to both callers, and
    // because the id *is* the number, the second write erases the first.
    const results = await Promise.all(
      Array.from({ length: 8 }, () => submit()));

    const numbers = results.map((r) => r.body.caseNumber);
    assert.ok(numbers.every(Boolean), 'every filing was registered');
    assert.equal(new Set(numbers).size, 8, 'eight distinct case numbers');

    const rows = await db.collection('complaints').get();
    assert.equal(rows.size, 8, 'and eight rows survive in the register');
  });

  test('the phone is stored in the form the rest of the database uses',
    async () => {
      // `05...` in, `+9665...` out — the same shape as an account, which is
      // what lets `trackComplaint` match one against the other.
      const { body } = await submit();
      const c = (await db.doc(`complaints/${body.caseNumber}`).get()).data();
      assert.equal(c.complainantPhone, COMPLAINANT);
    });

  test('every way a Saudi number is written lands on the same number',
    async () => {
      // This form has no country picker beside it — unlike sign-in, where
      // `Country.composePhone` does this on the client — so the server has to
      // recognise the forms people actually write. Getting this wrong stores a
      // number nobody can dial and nobody can look their own case up with.
      const written = [
        '0500000001',      // as it appears on a business card
        '500000001',       // bare subscriber number
        '+966500000001',   // international, as stored
        '966500000001',    // international without the plus
        '00966500000001',  // dialled with the international prefix
        '050 000 0001',    // spaced, as a phone keypad offers it
      ];

      for (const phone of written) {
        await wipe();
        const { body } = await submit({ phone });
        assert.equal(body.success, true, `refused: ${phone}`);
        const c = (await db.doc(`complaints/${body.caseNumber}`).get()).data();
        assert.equal(c.complainantPhone, COMPLAINANT, `stored wrong: ${phone}`);
      }
    });

  test('a case filed one way is found by any of them', async () => {
    const { body: filed } = await submit({ phone: '0500000001' });
    for (const phone of ['0500000001', '+966500000001', '966500000001']) {
      const { body } = await track(filed.caseNumber, phone);
      assert.equal(body.success, true, `lookup failed with: ${phone}`);
    }
  });

  test('a foreign number is not rewritten into a Saudi one', async () => {
    // The composition above is narrow on purpose: nine digits beginning with
    // 5. An Egyptian mobile also starts with a trunk zero, and turning it into
    // `+966...` would be worse than refusing it.
    const { body } = await submit({ phone: '+201012345678' });
    assert.equal(body.success, true);
    const c = (await db.doc(`complaints/${body.caseNumber}`).get()).data();
    assert.equal(c.complainantPhone, '+201012345678');
  });

  // -------------------------------------------------------------- validation

  test('a complaint too short to act on is refused', async () => {
    // A register whose rows say "مشكلة" is one nobody can act on, and the
    // complainant would be asked for the detail anyway.
    const { status, body } = await submit({ details: 'مشكلة' });
    assert.equal(status, 400);
    assert.equal(body.error, 'invalid_details');
  });

  test('an unreachable complainant is refused', async () => {
    const { status, body } = await submit({ phone: '123' });
    assert.equal(status, 400);
    assert.equal(body.error, 'invalid_phone');
  });

  test('a category the clients do not offer is refused', async () => {
    const { body } = await submit({ category: 'anything' });
    assert.equal(body.error, 'invalid_category');
  });

  test('a malformed email is refused, an absent one is not', async () => {
    const bad = await submit({ email: 'not-an-email' });
    assert.equal(bad.body.error, 'invalid_email');
    const none = await submit({ email: '' });
    assert.equal(none.body.success, true);
  });

  test('a refused complaint burns no case number', async () => {
    await submit({ details: 'قصيرة' });
    const { body } = await submit();
    // The sequence is what must not advance; the token after it is random by
    // design, so this asserts the prefix rather than the whole number.
    assert.ok(body.caseNumber.startsWith(`MK-${year()}-000001-`),
      `expected sequence 000001, got ${body.caseNumber}`);
  });

  test('GET is not a way in', async () => {
    const res = await fetch(`${BASE}/submitComplaint`);
    assert.equal(res.status, 405);
  });

  // ---------------------------------------------------------------- tracking

  test('the complainant reads their own case back', async () => {
    const { body: filed } = await submit();
    const { status, body } = await track(filed.caseNumber, COMPLAINANT_LOCAL);

    assert.equal(status, 200);
    assert.equal(body.complaint.caseNumber, filed.caseNumber);
    assert.equal(body.complaint.createdAt, filed.createdAt);
    assert.equal(body.complaint.status, 'received');
    assert.equal(body.complaint.timeline.length, 1);
  });

  test('the lookup discloses nothing that is not the caller\'s', async () => {
    const { body: filed } = await submit({ againstPhone: '0500000009' });
    const { body } = await track(filed.caseNumber, COMPLAINANT_LOCAL);

    // The triage `ip`, the reported party's number, and the moderator who
    // signed a stage are all absent by construction.
    assert.equal(body.complaint.ip, undefined);
    assert.equal(body.complaint.againstPhone, undefined);
    assert.equal(body.complaint.complainantPhone, undefined);
    for (const stage of body.complaint.timeline) {
      assert.equal(stage.by, undefined);
    }
  });

  test('a case number alone will not open a case', async () => {
    // Case numbers are sequential and so trivially enumerable — the price of a
    // register a human can read out. The phone match is what stops that being
    // a way to read strangers' disputes.
    const { body: filed } = await submit();
    const { status, body } = await track(filed.caseNumber, '0500000002');
    assert.equal(status, 404);
    assert.equal(body.error, 'not_found');
  });

  test('a case that does not exist answers identically', async () => {
    // Two different answers would confirm which numbers exist, which is the
    // enumeration the phone match is there to stop.
    const { status, body } = await track(`MK-${year()}-999999`, COMPLAINANT_LOCAL);
    assert.equal(status, 404);
    assert.equal(body.error, 'not_found');
  });

  test('a lower-cased case number still finds the case', async () => {
    // What an Arabic keyboard and a person reading a number aloud produce.
    const { body: filed } = await submit();
    const { body } = await track(
      filed.caseNumber.toLowerCase(), COMPLAINANT_LOCAL);
    assert.equal(body.success, true);
  });

  // ------------------------------------------------------------ the decision

  test('a decision appends a dated stage the complainant can read',
    async () => {
      const { body: filed } = await submit();
      const ref = db.doc(`complaints/${filed.caseNumber}`);

      // Exactly the write `firestore.rules` permits a moderator, made here
      // with the Admin SDK because this suite is testing the trigger, not the
      // rules — `admin-triage.test.js` covers those.
      await ref.update({
        status: 'resolved',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: 'تم إيقاف الإعلان.',
      });

      const c = await waitFor(ref, (d) => d.timeline.length === 2);
      assert.equal(c.timeline[1].status, 'resolved');
      assert.equal(c.timeline[1].note, 'تم إيقاف الإعلان.');
      assert.equal(c.timeline[1].by, MODERATOR);
      assert.match(c.timeline[1].at, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);

      // And the complainant sees the stage without the moderator's number.
      const { body } = await track(filed.caseNumber, COMPLAINANT_LOCAL);
      assert.equal(body.complaint.timeline.length, 2);
      assert.equal(body.complaint.timeline[1].by, undefined);
      assert.equal(body.complaint.resolutionNote, 'تم إيقاف الإعلان.');
    });

  test('the register carries the processing duration, not two dates',
    async () => {
      // **مدة معالجتها** — the sixth thing المادة الثامنة/٨ requires, and the
      // one most implementations reduce to a pair of timestamps.
      const { body: filed } = await submit();
      const { body } = await track(filed.caseNumber, COMPLAINANT_LOCAL);

      assert.ok(body.complaint.processingLabel,
        'an open case reports how long it has been open');
      assert.equal(typeof body.complaint.processingMinutes, 'number');
      // Arabic, agreeing in number, rather than "0 days".
      assert.match(body.complaint.processingLabel, /دقيقة|دقائق|دقيقتان|ساعة/);
    });

  test('closing freezes the duration onto the row', async () => {
    const { body: filed } = await submit();
    const ref = db.doc(`complaints/${filed.caseNumber}`);

    await decide(filed.caseNumber, 'resolved', 'adRemoved', 'تم حذف الإعلان.');
    const c = await waitFor(ref, (d) => Boolean(d.closedAt));

    assert.ok(c.processingLabel, 'the duration is stored, not recomputed');
    assert.equal(typeof c.processingMinutes, 'number');
    assert.equal(typeof c.metSla, 'boolean');
    assert.equal(c.metSla, true, 'closed the same minute, well inside 5 days');
  });

  test('a due date is set at registration, in business days', async () => {
    const { body } = await submit();
    assert.match(body.dueAt, /^\d{4}-\d{2}-\d{2} /);

    const due = new Date(`${body.dueAt.replace(' ', 'T')}+03:00`);
    const created = new Date(`${body.createdAt.replace(' ', 'T')}+03:00`);
    const days = (due - created) / (24 * 60 * 60 * 1000);
    // Five business days is never fewer than five calendar days and never
    // more than seven — a Sunday start crosses one weekend, a Thursday two.
    assert.ok(days >= 5 && days <= 8, `unexpected span: ${days} days`);

    // And it never lands on a Friday or Saturday.
    const weekday = new Intl.DateTimeFormat('en-US',
      { timeZone: 'Asia/Riyadh', weekday: 'short' }).format(due);
    assert.ok(!['Fri', 'Sat'].includes(weekday), `due on ${weekday}`);
  });

  // ------------------------------------------------- الإجراءات التي تمت بشأنها

  test('a decision records the action taken, not just the status',
    async () => {
      // The fifth deliverable of المادة الثامنة/٨. A status label does not say
      // whether the advertisement was corrected, removed, or found compliant.
      const { body: filed } = await submit();
      const ref = db.doc(`complaints/${filed.caseNumber}`);

      await decide(filed.caseNumber, 'inReview', 'listingLicenceChecked',
        'جارٍ التحقق من ترخيص الإعلان.');
      await waitFor(ref, (d) => d.timeline.length === 2);

      const { body } = await track(filed.caseNumber, COMPLAINANT_LOCAL);
      const stage = body.complaint.timeline[1];
      assert.equal(stage.action, 'listingLicenceChecked');
      assert.equal(stage.actionLabel, 'التحقق من ترخيص الإعلان');
      assert.equal(stage.actor, 'platform');
      // Stripped: the complainant is owed the decision and its date, not the
      // moderator's phone number.
      assert.equal(stage.by, undefined);
    });

  test('an action outside the vocabulary is not recorded', async () => {
    const { body: filed } = await submit();
    const ref = db.doc(`complaints/${filed.caseNumber}`);

    await decide(filed.caseNumber, 'inReview', 'nonsense', 'x');
    const c = await waitFor(ref, (d) => d.timeline.length === 2);
    assert.equal(c.timeline[1].action, 'none',
      'an unknown action falls back rather than entering the register');
  });

  // -------------------------------------------------------- correspondence

  test('the clock stops while the case waits on the complainant', async () => {
    const { body: filed } = await submit();
    const ref = db.doc(`complaints/${filed.caseNumber}`);

    await decide(filed.caseNumber, 'awaitingComplainant',
      'clarificationRequested', 'أرسل لنا رابط الإعلان.');
    const paused = await waitFor(ref, (d) => Boolean(d.slaPausedSince));
    assert.ok(paused.slaPausedSince, 'the pause is stamped');

    const { body } = await track(filed.caseNumber, COMPLAINANT_LOCAL);
    assert.equal(body.complaint.paused, true);
    assert.equal(body.complaint.status, 'awaitingComplainant');
    assert.equal(body.complaint.canRespond, true);
  });

  test('the complainant answers, and the clock restarts', async () => {
    const { body: filed } = await submit();
    const ref = db.doc(`complaints/${filed.caseNumber}`);

    await decide(filed.caseNumber, 'awaitingComplainant',
      'clarificationRequested', 'أرسل لنا رابط الإعلان.');
    await waitFor(ref, (d) => Boolean(d.slaPausedSince));

    const { status, body } = await respond(
      filed.caseNumber, COMPLAINANT_LOCAL, 'هذا هو الرابط: example.com/123');

    assert.equal(status, 200);
    assert.equal(body.complaint.status, 'inReview');
    assert.equal(body.complaint.paused, false);

    const c = (await ref.get()).data();
    assert.equal(c.slaPausedSince, '', 'the pause is banked and cleared');
    assert.ok(c.slaPausedMs >= 0);

    const mine = c.timeline.filter((t) => t.actor === 'complainant');
    assert.equal(mine.length, 1, 'the reply is filed once, under their name');
    assert.match(mine[0].note, /example\.com/);
  });

  test('a reply is not filed twice by the trigger', async () => {
    // `respondToComplaint` writes its own stage *and* moves the status, which
    // is exactly what `onComplaintDecided` fires on. Without the actor guard
    // the same reply appears twice in the register.
    const { body: filed } = await submit();
    const ref = db.doc(`complaints/${filed.caseNumber}`);

    await decide(filed.caseNumber, 'awaitingComplainant',
      'clarificationRequested', 'وضّح.');
    await waitFor(ref, (d) => Boolean(d.slaPausedSince));
    await respond(filed.caseNumber, COMPLAINANT_LOCAL, 'هذا هو الإيضاح المطلوب.');

    await new Promise((r) => setTimeout(r, 2500));
    const c = (await ref.get()).data();
    const replies = c.timeline.filter((t) => t.actor === 'complainant');
    assert.equal(replies.length, 1, `filed ${replies.length} times`);
  });

  test('a reply to a closed case is refused', async () => {
    const { body: filed } = await submit();
    await decide(filed.caseNumber, 'rejected', 'noViolationFound', 'لا مخالفة.');
    await waitFor(db.doc(`complaints/${filed.caseNumber}`),
      (d) => Boolean(d.closedAt));

    const { status, body } = await respond(
      filed.caseNumber, COMPLAINANT_LOCAL, 'لكنني أعترض');
    assert.equal(status, 409);
    assert.equal(body.error, 'case_closed');
  });

  // ---------------------------------------------------------------- appeal

  test('a تظلم reopens the same case number', async () => {
    // One grievance, one number, one history — rather than a second case that
    // refers to the first and has to be joined to it by hand.
    const { body: filed } = await submit();
    const ref = db.doc(`complaints/${filed.caseNumber}`);

    await decide(filed.caseNumber, 'rejected', 'noViolationFound', 'لا مخالفة.');
    await waitFor(ref, (d) => Boolean(d.closedAt));

    const { status, body } = await appeal(
      filed.caseNumber, COMPLAINANT_LOCAL,
      'لدي مستند يثبت أن السعر المعلن مختلف عن السعر الحقيقي.');

    assert.equal(status, 200);
    assert.equal(body.complaint.caseNumber, filed.caseNumber);
    assert.equal(body.complaint.status, 'appealed');
    assert.equal(body.complaint.appealCount, 1);

    const c = (await ref.get()).data();
    assert.equal(c.closedAt, '', 'the case is open again');
    assert.equal(c.metSla, null, 'and its outcome is undecided again');
    assert.ok(c.dueAt, 'with a fresh deadline rather than the expired one');
  });

  test('an appeal on an open case is refused', async () => {
    const { body: filed } = await submit();
    const { status, body } = await appeal(
      filed.caseNumber, COMPLAINANT_LOCAL, 'أريد إعادة النظر في الشكوى.');
    assert.equal(status, 409);
    assert.equal(body.error, 'appeal_closed');
  });

  test('an appeal must say something', async () => {
    const { body: filed } = await submit();
    await decide(filed.caseNumber, 'rejected', 'noViolationFound', 'لا مخالفة.');
    await waitFor(db.doc(`complaints/${filed.caseNumber}`),
      (d) => Boolean(d.closedAt));

    const { body } = await appeal(filed.caseNumber, COMPLAINANT_LOCAL, 'لا');
    assert.equal(body.error, 'invalid_reason');
  });

  // -------------------------------------------------------------- withdrawal

  test('a complainant can withdraw, and the row survives', async () => {
    // Deleting is not an option in a register, so withdrawal is a closure like
    // any other: recorded, dated and attributed to them.
    const { body: filed } = await submit();
    const { status, body } = await withdraw(
      filed.caseNumber, COMPLAINANT_LOCAL, 'تم حل الموضوع مباشرة مع المعلن.');

    assert.equal(status, 200);
    assert.equal(body.complaint.status, 'withdrawn');

    const snap = await db.doc(`complaints/${filed.caseNumber}`).get();
    assert.ok(snap.exists, 'the register keeps the row');
    const c = snap.data();
    assert.ok(c.closedAt);
    assert.ok(c.processingLabel);
    assert.equal(c.metSla, null, 'not scored for or against us either way');
    assert.equal(c.timeline[c.timeline.length - 1].actor, 'complainant');
  });

  test('a withdrawn case cannot be appealed', async () => {
    const { body: filed } = await submit();
    await withdraw(filed.caseNumber, COMPLAINANT_LOCAL, '');
    const { body } = await appeal(
      filed.caseNumber, COMPLAINANT_LOCAL, 'غيرت رأيي وأريد إعادة الفتح.');
    assert.equal(body.error, 'appeal_closed');
  });

  test('every case action needs the phone, not just the number', async () => {
    const { body: filed } = await submit();
    for (const call of [
      () => respond(filed.caseNumber, '0500000002', 'مرحبا'),
      () => withdraw(filed.caseNumber, '0500000002', ''),
      () => appeal(filed.caseNumber, '0500000002', 'سبب كافٍ للتظلم هنا'),
      () => attach(filed.caseNumber, '0500000002', []),
    ]) {
      const { status, body } = await call();
      assert.equal(status, 404);
      assert.equal(body.error, 'not_found');
    }
  });

  // -------------------------------------------------------------- evidence

  test('a complainant attaches a document to their own case', async () => {
    const { body: filed } = await submit();
    const { status, body } = await attach(filed.caseNumber, COMPLAINANT_LOCAL, [
      { name: 'العقد.png', contentType: 'image/png', data: PNG_1PX },
    ]);

    assert.equal(status, 200);
    assert.equal(body.attached, 1);

    const c = (await db.doc(`complaints/${filed.caseNumber}`).get()).data();
    assert.equal(c.evidence.length, 1);
    assert.match(c.evidence[0].path,
      new RegExp(`^complaintEvidence/${filed.caseNumber}/1\\.png$`));
    // The attachment is a recorded event, not just a file.
    assert.equal(c.timeline[c.timeline.length - 1].actor, 'complainant');
  });

  test('the lookup lists attachments but never links to them', async () => {
    const { body: filed } = await submit();
    await attach(filed.caseNumber, COMPLAINANT_LOCAL, [
      { name: 'العقد.png', contentType: 'image/png', data: PNG_1PX },
    ]);

    const { body } = await track(filed.caseNumber, COMPLAINANT_LOCAL);
    assert.equal(body.complaint.evidence.length, 1);
    assert.equal(body.complaint.evidence[0].name, 'العقد.png');
    // No storage path and no URL: these are contracts and ID photographs, and
    // `storage.rules` closes the prefix to every client.
    assert.equal(body.complaint.evidence[0].path, undefined);
    assert.equal(body.complaint.evidence[0].url, undefined);
  });

  test('an executable is not a document', async () => {
    const { body: filed } = await submit();
    const { body } = await attach(filed.caseNumber, COMPLAINANT_LOCAL, [
      { name: 'x.exe', contentType: 'application/x-msdownload', data: PNG_1PX },
    ]);
    assert.equal(body.error, 'bad_file_type');
  });

  test('the attachment ceiling holds', async () => {
    const { body: filed } = await submit();
    const one = { name: 'a.png', contentType: 'image/png', data: PNG_1PX };
    const { body } = await attach(
      filed.caseNumber, COMPLAINANT_LOCAL, Array(6).fill(one));
    assert.equal(body.error, 'too_many_files');
  });

  // -------------------------------------------------------------- identity

  test('a national id is optional but validated when given', async () => {
    const good = await submit({ nationalId: '1012345678' });
    assert.equal(good.body.success, true);

    const bad = await submit({ nationalId: '9999999999' });
    assert.equal(bad.body.error, 'invalid_national_id');

    const none = await submit({ nationalId: '' });
    assert.equal(none.body.success, true);
  });

  test('editing a note does not file another stage', async () => {
    // Without the status guard this trigger would re-fire on its own append
    // forever, and would file an entry every time a typo was corrected.
    const { body: filed } = await submit();
    const ref = db.doc(`complaints/${filed.caseNumber}`);

    await ref.update({
      status: 'inReview',
      resolvedBy: MODERATOR,
      resolvedAt: '2026-09-02 10:00:00.000000',
      resolutionNote: 'جارٍ التواصل مع المعلن.',
    });
    await waitFor(ref, (d) => d.timeline.length === 2);

    await ref.update({ resolutionNote: 'جارٍ التواصل مع المعلن اليوم.' });

    // Settle, then assert nothing further was appended.
    await new Promise((r) => setTimeout(r, 2500));
    const c = (await ref.get()).data();
    assert.equal(c.timeline.length, 2);
  });
});

/** Polls until `predicate` holds, or fails the test. Triggers are async. */
async function waitFor(ref, predicate, timeoutMs = 15000) {
  const started = Date.now();
  for (;;) {
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : null;
    if (data && predicate(data)) return data;
    if (Date.now() - started > timeoutMs) {
      assert.fail(`timed out waiting on ${ref.path}: ` +
        `${JSON.stringify(data && data.timeline)}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}
