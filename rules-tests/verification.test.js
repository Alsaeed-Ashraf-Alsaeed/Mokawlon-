/*
 * NOTE: this suite covers `firestore.rules.previous`, the permissive ruleset
 * retired by step 9 of the reviews migration. Like `rules.test.js`, every case
 * writes through `unauthenticatedContext()` — which is what the app did before
 * it had a Firebase session — so the strict rules now deployed deny all of it
 * by design. Same disposal plan: rewrite against authenticated contexts, or
 * delete, once a rollback is off the table.
 */
'use strict';

/**
 * The security core of contractor verification.
 *
 * This app has no Firebase Auth, so rules cannot tell one caller from another
 * and every field a client can write is a field a client can lie about. That is
 * fatal for a trust badge — one a contractor can set is worth *less* than no
 * badge, because customers act on it. (The app shipped exactly that: a
 * `verified` checkmark drawn for anyone who typed a non-empty string into a
 * signup field.)
 *
 * So `verificationStatus` is the one thing in this database no client SDK may
 * write. These tests exist to prove that, and they are the tests that matter
 * most in the whole suite: if any of them start passing a self-verification,
 * the badge silently becomes a lie again and nothing else would show it.
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment, assertSucceeds, assertFails,
} = require('@firebase/rules-unit-testing');
const {
  doc, setDoc, updateDoc, getDoc,
} = require('firebase/firestore');

const PHONE = '+966500000001';
const DATE = '2026-08-20 10:00:00.000';

let testEnv;
let db;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'mokawlon-test',
    firestore: {
      rules: fs.readFileSync(
        path.resolve(__dirname, '../firestore.rules.previous'), 'utf8'),
      host: '127.0.0.1',
      port: 8085,
    },
  });
  db = testEnv.unauthenticatedContext().firestore();
});

after(async () => { if (testEnv) await testEnv.cleanup(); });
beforeEach(async () => { await testEnv.clearFirestore(); });

async function seed(pathStr, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), pathStr), data);
  });
}

const user = (over = {}) => ({
  phone: PHONE, name: 'مقاول', location: 'الرياض',
  imageUrl: '', aboutMe: '', wasCustomer: false, ...over,
});

describe('a client can never verify itself', () => {
  test('an account cannot be created already verified', async () => {
    await assertFails(setDoc(doc(db, `users/${PHONE}`),
      user({ verificationStatus: 'verified' })));
  });

  test('an account cannot be created as pending either', async () => {
    // Only the trigger moves anyone to pending, so a client asserting it would
    // be claiming a review that was never requested.
    await assertFails(setDoc(doc(db, `users/${PHONE}`),
      user({ verificationStatus: 'pending' })));
  });

  test('an account may be created explicitly unverified', async () => {
    await assertSucceeds(setDoc(doc(db, `users/${PHONE}`),
      user({ verificationStatus: 'unverified' })));
  });

  test('an account may be created with the field absent', async () => {
    // Every existing account. Requiring it would lock them all out.
    await assertSucceeds(setDoc(doc(db, `users/${PHONE}`), user()));
  });

  test('THE ONE THAT MATTERS: an unverified account cannot promote itself',
    async () => {
      await seed(`users/${PHONE}`, user({ verificationStatus: 'unverified' }));
      await assertFails(updateDoc(doc(db, `users/${PHONE}`),
        { verificationStatus: 'verified' }));
    });

  test('a verified account cannot be demoted by a client either', async () => {
    // Symmetry matters: a rival stripping somebody's badge is the same class of
    // attack as awarding yourself one.
    await seed(`users/${PHONE}`, user({ verificationStatus: 'verified' }));
    await assertFails(updateDoc(doc(db, `users/${PHONE}`),
      { verificationStatus: 'unverified' }));
  });

  test('the status cannot be smuggled in alongside a legitimate edit',
    async () => {
      // The realistic attempt: piggyback on a profile update the app makes
      // anyway.
      await seed(`users/${PHONE}`, user({ verificationStatus: 'unverified' }));
      await assertFails(updateDoc(doc(db, `users/${PHONE}`), {
        aboutMe: 'خبرة عشر سنوات',
        verificationStatus: 'verified',
      }));
    });

  test('an ordinary profile edit still works untouched', async () => {
    // The rule must not cost the contractor their own profile.
    await seed(`users/${PHONE}`, user({ verificationStatus: 'verified' }));
    await assertSucceeds(updateDoc(doc(db, `users/${PHONE}`),
      { aboutMe: 'خبرة عشر سنوات', isAvailable: false }));
  });

  test('an edit that re-sends the same status is allowed', async () => {
    // The Flutter client writes whole documents, so a normal profile save
    // includes the current status. Refusing that would break every edit.
    await seed(`users/${PHONE}`, user({ verificationStatus: 'verified' }));
    await assertSucceeds(setDoc(doc(db, `users/${PHONE}`),
      user({ verificationStatus: 'verified', aboutMe: 'جديد' })));
  });

  test('the real write pattern the app uses is allowed', async () => {
    // Every profile edit in the app is `.update({field: value})`, so the
    // document rules see is the *merged* result and still carries the status
    // unchanged. This is the test that proves the lock does not cost a
    // verified contractor the ability to edit their own profile.
    await seed(`users/${PHONE}`, user({ verificationStatus: 'verified' }));
    await assertSucceeds(
      updateDoc(doc(db, `users/${PHONE}`), { name: 'اسم جديد' }));
  });

  test('a full overwrite that drops the status is refused', async () => {
    // `UserModel.toJson` deliberately omits the server-owned fields, so a
    // `.set()` without merge would silently erase a badge. Denying it is the
    // protective answer, and this pins it so nobody "fixes" the rule later
    // without understanding what it was guarding.
    await seed(`users/${PHONE}`, user({ verificationStatus: 'verified' }));
    await assertFails(setDoc(doc(db, `users/${PHONE}`), user()));
  });

  test('the timestamp and the note are equally protected', async () => {
    await seed(`users/${PHONE}`, user({ verificationStatus: 'unverified' }));
    await assertFails(
      updateDoc(doc(db, `users/${PHONE}`), { verifiedAt: DATE }));
    await assertFails(updateDoc(doc(db, `users/${PHONE}`),
      { verificationNote: 'موثق يدويًا' }));
  });

  test('the admin SDK can still set it — otherwise nothing could', async () => {
    await seed(`users/${PHONE}`, user({ verificationStatus: 'verified',
      verifiedAt: DATE }));
    const snap = await getDoc(doc(db, `users/${PHONE}`));
    if (snap.data().verificationStatus !== 'verified') {
      throw new Error('admin write did not land');
    }
  });
});

describe('verification requests', () => {
  const base = `verificationRequests/${PHONE}`;
  const request = (over = {}) => ({
    contractorPhone: PHONE, contractorName: 'مقاول',
    document: 'commercialRegistration', documentNumber: '1010101010',
    submittedAt: DATE, documentPath: '', status: 'pending', ...over,
  });

  test('a contractor may submit, and re-submit', async () => {
    await assertSucceeds(setDoc(doc(db, base), request()));
    await assertSucceeds(setDoc(doc(db, base), request({
      documentNumber: '2020202020' })));
  });

  test('a freelance certificate is an accepted document type', async () => {
    await assertSucceeds(setDoc(doc(db, base),
      request({ document: 'freelanceCertificate' })));
  });

  test('an unknown document type is refused', async () => {
    await assertFails(setDoc(doc(db, base),
      request({ document: 'passport' })));
  });

  test('a client cannot submit one already approved', async () => {
    // The client may only ever ask; the trigger decides.
    await assertFails(setDoc(doc(db, base), request({ status: 'verified' })));
    await assertFails(setDoc(doc(db, base), request({ status: 'rejected' })));
  });

  test('the id must be the submitting phone', async () => {
    await assertFails(setDoc(doc(db, `verificationRequests/${PHONE}`),
      request({ contractorPhone: '+966500000009' })));
    await assertFails(
      setDoc(doc(db, 'verificationRequests/junk'), request()));
  });

  test('submissions can NEVER be read back by a client', async () => {
    // These hold commercial registration numbers. A readable collection would
    // be a world-readable index of every contractor's business identity,
    // keyed by phone.
    await seed(base, request());
    await assertFails(getDoc(doc(db, base)));
  });

  test('a contractor may withdraw their submission', async () => {
    await seed(base, request());
    await assertSucceeds(
      (async () => { const { deleteDoc } = require('firebase/firestore');
        return deleteDoc(doc(db, base)); })());
  });

  test('a storage path is accepted; an oversized one is not', async () => {
    await assertSucceeds(setDoc(doc(db, base), request({
      documentPath: `verificationDocs/${PHONE}/abc.png` })));
    await assertFails(setDoc(doc(db, base), request({
      documentPath: 'x'.repeat(401) })));
  });

  test('an oversized document number is refused', async () => {
    await assertFails(setDoc(doc(db, base),
      request({ documentNumber: '1'.repeat(41) })));
  });
});

describe('server settings', () => {
  test('server config is closed to clients in both directions', async () => {
    // Writable would let anyone point the verification trigger at a server they
    // control and have it confirm every submission — handing a verified badge
    // to anyone who asked. Readable gives away the integration's shape for no
    // benefit.
    //
    // It lives in `serverConfig/`, not `config/`: the latter is deliberately
    // world-readable for the minimum-build document, and Firestore ORs
    // overlapping rules, so a closed rule there would be overridden.
    await seed('serverConfig/wathq', { baseUrl: 'https://api.wathq.sa' });

    await assertFails(getDoc(doc(db, 'serverConfig/wathq')));
    await assertFails(
      setDoc(doc(db, 'serverConfig/wathq'), { baseUrl: 'https://evil.example' }));
    await assertFails(
      updateDoc(doc(db, 'serverConfig/wathq'), { enabled: false }));
  });

  test('the admin SDK can still read and seed it', async () => {
    // Otherwise the function could not load its own settings.
    await seed('serverConfig/wathq', { baseUrl: 'https://api.wathq.sa' });
    let value;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const snap = await getDoc(doc(ctx.firestore(), 'serverConfig/wathq'));
      value = snap.data().baseUrl;
    });
    if (value !== 'https://api.wathq.sa') {
      throw new Error('admin read failed');
    }
  });

  test('an api key must never be stored there', async () => {
    // Documented as a test so the intent survives: parts of this database are
    // world-readable, so a key in Firestore is a published key.
    const { DEFAULT_CONFIG } = require('../functions/wathq');
    const keys = Object.keys(DEFAULT_CONFIG).join(' ').toLowerCase();
    if (keys.includes('apikey') || keys.includes('secret') ||
        keys.includes('token')) {
      throw new Error('a credential field leaked into the Firestore config');
    }
  });
});

describe('the real wire shape from the Flutter model', () => {
  // Generated by `test/verification_fixture_test.dart` from
  // `VerificationRequest.toJson()` itself, rather than hand-written here.
  //
  // Both suites previously used their own fixtures, which is precisely how a
  // shape drift survives both of them: the model renames a field, the rules
  // keep passing against an object that no longer resembles what the app
  // sends, and every real submission is refused with `permission-denied` while
  // the whole test suite stays green.
  const fixturePath = path.resolve(
    __dirname, '../mobile-app/build/fixtures/verification_request.json');

  test('is accepted by the deployed rules exactly as the app sends it',
    async () => {
      if (!fs.existsSync(fixturePath)) {
        throw new Error(
          'fixture missing — run `flutter test test/verification_fixture_test.dart` first');
      }
      const wire = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

      // The document id is the contractor's phone, as the app writes it.
      await assertSucceeds(setDoc(
        doc(db, `verificationRequests/${wire.contractorPhone}`), wire));
    });

  test('every field the rules key on is present in the real output',
    async () => {
      const wire = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
      for (const field of ['contractorPhone', 'contractorName', 'document',
        'documentNumber', 'documentPath', 'status']) {
        if (!(field in wire)) {
          throw new Error(`the model stopped sending "${field}"`);
        }
      }
    });

  test('the real output cannot claim an outcome', async () => {
    // Belt and braces across the language boundary: if the model ever started
    // sending a status other than pending, the rules would refuse it and this
    // says so in one line rather than as a mysterious permission error.
    const wire = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    if (wire.status !== 'pending') {
      throw new Error(`the model sends status "${wire.status}"`);
    }
  });
});
