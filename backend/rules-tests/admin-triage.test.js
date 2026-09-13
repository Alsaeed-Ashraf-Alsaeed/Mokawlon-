/**
 * Security-rules tests for the moderator triage branches: content reports and
 * verification requests.
 *
 * Runs the SAME assertions against BOTH rules files — the permissive
 * `firestore.rules` that is deployed today and the hardened
 * `firestore.rules` staged behind the version gate — because the triage
 * screen ships before the cutover and must keep working through it. A branch
 * present in one file and missing from the other is exactly the kind of drift
 * that turns the cutover into a broken admin tab.
 *
 *   npm --prefix rules-tests run test:admin
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const isolatedProject = require('./isolated-project');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');

// The first entry of `Moderators.phones` in `lib/data.dart`, `isModerator()`
// in both rules files, and `MODERATOR_PHONES` in `backend/functions/index.js`. If this
// test fails after a moderator change, those lists have drifted.
const MODERATOR = '+966559020008';
const CONTRACTOR = '+966500000001';
const REPORTER = '+966500000002';

// One ruleset: `firestore.rules`, the deployed one. This file used to run
// twice, once against `firestore.rules.previous` — the permissive ruleset that
// predated sign-in, kept as a rollback artifact. That artifact is gone: the
// version gate retired every build that could run under it, and a tracked
// copy of a permissive ruleset was one deploy typo from being live.
const VARIANT = 'deployed';
const RULES_FILE = '../../firestore.rules';

const report = {
  reporterPhone: REPORTER,
  reportedPhone: CONTRACTOR,
  kind: 'offer',
  reason: 'spam',
  details: 'مكرر',
  contentId: 'x',
  contentSummary: 'نص العرض',
  createdAt: '2026-09-01T10:00:00.000Z',
  status: 'pending',
};

// The register's own case-number format: `MK-<year>-<6 digits>`, and also the
// document id — see `registerComplaint` in `backend/functions/index.js`.
const CASE = 'MK-2026-000123';

const complaint = {
  caseNumber: CASE,
  complainantName: 'مشتكٍ',
  complainantPhone: REPORTER,
  complainantEmail: '',
  category: 'ad',
  subject: 'إعلان بسعر غير صحيح',
  details: 'الإعلان يعرض سعراً مختلفاً عن السعر الحقيقي عند التواصل.',
  againstPhone: CONTRACTOR,
  reference: '',
  source: 'web',
  ip: '127.0.0.1',
  complainantNationalId: '',
  createdAt: '2026-09-01 10:00:00.000000',
  dueAt: '2026-09-08 10:00:00.000000',
  closedAt: '',
  status: 'received',
  lastAction: 'none',
  timeline: [{
    status: 'received', action: 'none', actor: 'platform',
    at: '2026-09-01 10:00:00.000000', note: '', by: '',
  }],
  slaPausedMs: 0,
  slaPausedSince: '',
  processingMinutes: 0,
  processingLabel: '',
  metSla: null,
  evidence: [],
  appealCount: 0,
  resolvedAt: '',
  resolvedBy: '',
  resolutionNote: '',
};

const verification = {
  contractorPhone: CONTRACTOR,
  contractorName: 'مقاول',
  document: 'commercialRegistration',
  documentNumber: '1010101010',
  documentPath: `verificationDocs/${CONTRACTOR}/doc.jpg`,
  submittedAt: '2026-09-01T10:00:00.000Z',
  status: 'pending',
};

test.describe(`admin triage under ${VARIANT} rules`, () => {
    let env;

    test.before(async () => {
      env = await initializeTestEnvironment({
        projectId: isolatedProject(`mokawlon-rules-admin-${VARIANT}`),
        firestore: {
          host: '127.0.0.1',
          port: 8085,
          rules: fs.readFileSync(path.resolve(__dirname, RULES_FILE), 'utf8'),
        },
      });
    });

    test.after(async () => { if (env) await env.cleanup(); });

    test.beforeEach(async () => {
      await env.clearFirestore();
      await env.withSecurityRulesDisabled(async (c) => {
        // `c.firestore()` exactly once per context: a second call re-applies
        // emulator settings on a started instance and throws.
        const db = c.firestore();
        await db.doc('reports/r1').set(report);
        await db.doc(`verificationRequests/${CONTRACTOR}`).set(verification);
        // Written with rules disabled on purpose — that is exactly how it gets
        // there in production. Intake is `submitComplaint`, which uses the
        // Admin SDK; `allow create: if false` closes every client path.
        await db.doc(`complaints/${CASE}`).set(complaint);
      });
    });

// A moderator's context now needs the second factor as well as the number.
//
// `isModerator()` in `firestore.rules` requires a live `modUntil` claim, which
// `elevateModerator` writes after checking a TOTP code — so a token carrying
// only the phone number is a moderator who has not stepped up, and the rules
// refuse it. Attached here so the existing tests keep asking what they were
// written to ask ("may a moderator do X"); the un-elevated case is tested on
// its own, by name, rather than by every test accidentally.
const ELEVATED = { modUntil: Math.floor(Date.now() / 1000) + 3600 };

    const asModerator = () =>
      env.authenticatedContext(MODERATOR, ELEVATED).firestore();
    // The same number, signed in but never stepped up: what a SIM swap gets.
    const asUnelevatedModerator = () =>
      env.authenticatedContext(MODERATOR).firestore();
    const asUser = () => env.authenticatedContext(REPORTER).firestore();

    // ------------------------------------------------------------- reports

    test('a moderator can read the reports queue', async () => {
      await assertSucceeds(asModerator().doc('reports/r1').get());
    });

    // ------------------------------------------------- the second factor
    //
    // A moderator is a phone number, and the only proof of a phone number in
    // this product is a code sent to it. Without a second step, one SIM swap
    // is the complaints register: every complainant's name, phone, national ID
    // and their written account of a dispute. These tests are that step.

    test('THE ONE THAT MATTERS: a moderator who has not stepped up is not a moderator', async () => {
      // The right number, a real session, no `modUntil` claim — exactly what
      // somebody who took over the phone number would hold.
      const swapped = asUnelevatedModerator();
      await assertFails(swapped.doc('reports/r1').get());
      await assertFails(swapped.doc(`verificationRequests/${CONTRACTOR}`).get());
      await assertFails(swapped.doc(`complaints/${CASE}`).get());
      await assertFails(swapped.doc('reports/r1').update({
        status: 'actioned', reviewedBy: MODERATOR,
      }));
    });

    test('nor one whose elevation has expired', async () => {
      // The claim is an absolute expiry, so it lapses on its own — there is
      // nothing to revoke and no cleanup job, and a token minted this morning
      // stops working this evening without anyone doing anything.
      const stale = env.authenticatedContext(MODERATOR, {
        modUntil: Math.floor(Date.now() / 1000) - 60,
      }).firestore();
      await assertFails(stale.doc('reports/r1').get());
      await assertFails(stale.doc(`complaints/${CASE}`).get());
    });

    test('and an ordinary user cannot buy one by claiming it', async () => {
      // Custom claims are minted by `elevateModerator` through the Admin SDK
      // after a TOTP check. A client cannot author its own token, so this is
      // really a test that the phone list is still the first factor.
      const pretender = env.authenticatedContext(REPORTER, {
        modUntil: Math.floor(Date.now() / 1000) + 3600,
      }).firestore();
      await assertFails(pretender.doc('reports/r1').get());
      await assertFails(pretender.doc(`complaints/${CASE}`).get());
    });

    test('an ordinary user cannot read reports', async () => {
      await assertFails(asUser().doc('reports/r1').get());
    });

    test('a moderator closes a report by signing the decision', async () => {
      await assertSucceeds(asModerator().doc('reports/r1').update({
        status: 'resolved',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02T10:00:00.000Z',
        resolutionNote: 'تم حذف المحتوى',
      }));
    });

    test('a decision signed with somebody else\'s phone is refused', async () => {
      await assertFails(asModerator().doc('reports/r1').update({
        status: 'resolved',
        resolvedBy: REPORTER,
        resolvedAt: '2026-09-02T10:00:00.000Z',
        resolutionNote: '',
      }));
    });

    test('a moderator cannot rewrite what the reporter said', async () => {
      await assertFails(asModerator().doc('reports/r1').update({
        status: 'resolved',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02T10:00:00.000Z',
        resolutionNote: '',
        contentSummary: 'كلام آخر',
      }));
    });

    test('an ordinary user cannot resolve a report', async () => {
      await assertFails(asUser().doc('reports/r1').update({
        status: 'resolved',
        resolvedBy: REPORTER,
        resolvedAt: '2026-09-02T10:00:00.000Z',
        resolutionNote: '',
      }));
    });

    test('nobody deletes a report, moderators included', async () => {
      await assertFails(asModerator().doc('reports/r1').delete());
    });

    // -------------------------------------------------------- verification

    test('a moderator can read the verification queue', async () => {
      await assertSucceeds(
        asModerator().doc(`verificationRequests/${CONTRACTOR}`).get());
    });

    test('an ordinary user cannot read verification requests', async () => {
      await assertFails(
        asUser().doc(`verificationRequests/${CONTRACTOR}`).get());
    });

    test('a moderator approves by signing only the decision fields', async () => {
      await assertSucceeds(
        asModerator().doc(`verificationRequests/${CONTRACTOR}`).update({
          status: 'verified',
          decidedBy: MODERATOR,
          decidedAt: '2026-09-02T10:00:00.000Z',
        }));
    });

    test('a moderator rejects with a note', async () => {
      await assertSucceeds(
        asModerator().doc(`verificationRequests/${CONTRACTOR}`).update({
          status: 'rejected',
          decidedBy: MODERATOR,
          decidedAt: '2026-09-02T10:00:00.000Z',
          note: 'الصورة غير واضحة',
        }));
    });

    test('a moderator cannot touch the submission itself', async () => {
      await assertFails(
        asModerator().doc(`verificationRequests/${CONTRACTOR}`).update({
          status: 'verified',
          decidedBy: MODERATOR,
          decidedAt: '2026-09-02T10:00:00.000Z',
          documentNumber: '2020202020',
        }));
    });

    test('a verdict outside verified/rejected is refused', async () => {
      await assertFails(
        asModerator().doc(`verificationRequests/${CONTRACTOR}`).update({
          status: 'archived',
          decidedBy: MODERATOR,
          decidedAt: '2026-09-02T10:00:00.000Z',
        }));
    });

    test('an ordinary user cannot decide a verification', async () => {
      await assertFails(
        asUser().doc(`verificationRequests/${CONTRACTOR}`).update({
          status: 'verified',
          decidedBy: REPORTER,
          decidedAt: '2026-09-02T10:00:00.000Z',
        }));
    });

    // --------------------------------------------------------- complaints
    //
    // The register REGA refused the FAL licence for not having. Its rules are
    // stricter than every other queue here, and each of those differences is
    // load-bearing rather than incidental — see the block comment above
    // `match /complaints/{caseNumber}` in `firestore.rules`.

    test('a moderator can read the complaints register', async () => {
      await assertSucceeds(asModerator().doc(`complaints/${CASE}`).get());
    });

    test('an ordinary user cannot read the register', async () => {
      await assertFails(asUser().doc(`complaints/${CASE}`).get());
    });

    test('not even the complainant may read their own row directly', async () => {
      // They read it through `trackComplaint`, which matches the case number
      // against the phone and returns a redacted view. A rule matching on
      // `complainantPhone` would hand any signed-in account a way to probe a
      // sequential id space, and would expose the triage `ip` to whoever hit.
      await assertFails(
        env.authenticatedContext(REPORTER).firestore()
          .doc(`complaints/${CASE}`).get());
    });

    test('no client may file into the register directly', async () => {
      // Intake is server-side so that the case number is allocated in the same
      // transaction that writes the row, and so that a signed-out visitor can
      // complain at all.
      await assertFails(asUser().collection('complaints').add(complaint));
    });

    test('not even a moderator may create a complaint', async () => {
      await assertFails(
        asModerator().doc('complaints/MK-2026-000999').set(complaint));
    });

    test('a moderator starts work by signing the transition', async () => {
      await assertSucceeds(asModerator().doc(`complaints/${CASE}`).update({
        status: 'inReview',
        lastAction: 'underStudy',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: '',
      }));
    });

    test('a moderator closes a complaint with a result', async () => {
      await assertSucceeds(asModerator().doc(`complaints/${CASE}`).update({
        status: 'resolved',
        lastAction: 'adRemoved',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: 'تم إيقاف الإعلان وتصحيح السعر.',
      }));
    });

    test('a moderator can pause the case on the complainant', async () => {
      // `awaitingComplainant` is what makes the published duration honest: a
      // case waiting on the person who filed it is not one we are late on.
      await assertSucceeds(asModerator().doc(`complaints/${CASE}`).update({
        status: 'awaitingComplainant',
        lastAction: 'clarificationRequested',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: 'أرسل لنا رابط الإعلان.',
      }));
    });

    test('withdrawal is the complainant\'s alone, not a moderator\'s', async () => {
      // It arrives through `withdrawComplaint`, which verifies the phone the
      // case was filed under. A moderator who could write it could withdraw a
      // complaint against the platform on the complainant's behalf.
      await assertFails(asModerator().doc(`complaints/${CASE}`).update({
        status: 'withdrawn',
        lastAction: 'none',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: '',
      }));
    });

    test('nor may a moderator file the appeal', async () => {
      await assertFails(asModerator().doc(`complaints/${CASE}`).update({
        status: 'appealed',
        lastAction: 'none',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: '',
      }));
    });

    test('the SLA clock is not a moderator\'s to set', async () => {
      // Everything the *record* is made of — the clock, the duration, the
      // deadline, whether the commitment was met — is written by
      // `onComplaintDecided` through the Admin SDK. A moderator who could
      // move these could close a late case as on time.
      // Every value below **differs** from the fixture, and that matters:
      // `affectedKeys()` reports keys whose value actually changed, so writing
      // a field's existing value back is a no-op the rule never sees — and a
      // test built on no-ops would pass against no rule at all.
      for (const forbidden of [
        {slaPausedMs: 90000},
        {slaPausedSince: '2026-09-02 09:00:00.000000'},
        {processingMinutes: 1},
        {processingLabel: 'دقيقة واحدة'},
        {metSla: true},
        {dueAt: '2030-01-01 00:00:00.000000'},
        {closedAt: '2026-09-02 10:00:00.000000'},
        {evidence: [{path: 'x', name: 'x'}]},
        {appealCount: 3},
      ]) {
        await assertFails(asModerator().doc(`complaints/${CASE}`).update({
          status: 'resolved',
          lastAction: 'adRemoved',
          resolvedBy: MODERATOR,
          resolvedAt: '2026-09-02 10:00:00.000000',
          resolutionNote: 'تم.',
          ...forbidden,
        }));
      }
    });

    test('a decision signed with somebody else\'s phone is refused', async () => {
      await assertFails(asModerator().doc(`complaints/${CASE}`).update({
        status: 'resolved',
        lastAction: 'adRemoved',
        resolvedBy: REPORTER,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: 'x',
      }));
    });

    test('a status outside the published lifecycle is refused', async () => {
      // A typo must not be able to park a case in a state no procedure
      // describes and no queue lists.
      await assertFails(asModerator().doc(`complaints/${CASE}`).update({
        status: 'archived',
        lastAction: 'none',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: '',
      }));
    });

    test('a moderator cannot rewrite what the complainant said', async () => {
      await assertFails(asModerator().doc(`complaints/${CASE}`).update({
        status: 'resolved',
        lastAction: 'adRemoved',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: '',
        details: 'كلام آخر',
      }));
    });

    test('the audit trail is refused to moderators too', async () => {
      // `timeline` is server-owned: `onComplaintDecided` appends to it. An
      // audit trail a moderator can edit is decoration, and this is the record
      // a regulator may ask us to produce.
      await assertFails(asModerator().doc(`complaints/${CASE}`).update({
        status: 'resolved',
        lastAction: 'adRemoved',
        resolvedBy: MODERATOR,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: '',
        timeline: [],
      }));
    });

    test('an ordinary user cannot decide a complaint', async () => {
      await assertFails(asUser().doc(`complaints/${CASE}`).update({
        status: 'resolved',
        lastAction: 'adRemoved',
        resolvedBy: REPORTER,
        resolvedAt: '2026-09-02 10:00:00.000000',
        resolutionNote: '',
      }));
    });

    test('nobody deletes a complaint, moderators included', async () => {
      // A register whose rows can vanish is not a register.
      await assertFails(asModerator().doc(`complaints/${CASE}`).delete());
    });

    test('the per-year counter is closed to every client', async () => {
      await assertFails(asModerator().doc('complaintCounters/2026').get());
      await assertFails(
        asModerator().doc('complaintCounters/2026').set({seq: 999}));
    });

    // ------------------------------------------------------------ unchanged

    test('filing a report still works for a signed-in user', async () => {
      await assertSucceeds(asUser().collection('reports').add(report));
    });

    test('the contractor can still submit a verification request', async () => {
      await env.clearFirestore();
      await assertSucceeds(
        env.authenticatedContext(CONTRACTOR).firestore()
          .doc(`verificationRequests/${CONTRACTOR}`).set(verification));
    });
});

// Keeps the linter honest about the assert import if the suite is ever trimmed.
assert.ok(VARIANT === 'deployed' || VARIANT === 'next');
