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
const { doc, setDoc, updateDoc, getDoc } = require('firebase/firestore');

const PHONE = '+966500000001';
const DATE = '2026-08-20 10:00:00.000';

let testEnv;
let db;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'mokawlon-test',
    firestore: {
      rules: fs.readFileSync(
        path.resolve(__dirname, '../firestore.rules'), 'utf8'),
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
