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
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');

// The first entry of `Moderators.phones` in `lib/data.dart`, `isModerator()`
// in both rules files, and `MODERATOR_PHONES` in `functions/index.js`. If this
// test fails after a moderator change, those lists have drifted.
const MODERATOR = '+966559020008';
const CONTRACTOR = '+966500000001';
const REPORTER = '+966500000002';

// One rules file per PROCESS: two `initializeTestEnvironment`s in one process
// trip "Firestore has already been started" inside the compat SDK, so the npm
// script runs this file twice with ADMIN_RULES set to each variant.
const VARIANT = process.env.ADMIN_RULES === 'next' ? 'next' : 'deployed';
// `firestore.rules` is the strict ruleset (what `.next` became when it was
// promoted); `firestore.rules.previous` is the permissive one it replaced, kept
// as the rollback artifact. Testing both keeps the triage screen honest for as
// long as a rollback is still on the table.
const RULES_FILE = VARIANT === 'next'
  ? '../firestore.rules'
  : '../firestore.rules.previous';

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
        projectId: `mokawlon-rules-admin-${VARIANT}`,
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
      });
    });

    const asModerator = () => env.authenticatedContext(MODERATOR).firestore();
    const asUser = () => env.authenticatedContext(REPORTER).firestore();

    // ------------------------------------------------------------- reports

    test('a moderator can read the reports queue', async () => {
      await assertSucceeds(asModerator().doc('reports/r1').get());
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
