'use strict';

/**
 * Storage rules, run against the Storage emulator.
 *
 * The bucket had no rules file in the repository at all, which means it runs
 * whatever is in the console — and since the app uploads successfully without
 * ever authenticating, that is almost certainly wide open. These rules split it
 * into two kinds of object, and getting that split wrong breaks every image in
 * the app at once, so it gets tested before it is deployed.
 *
 * Run: npm --prefix rules-tests run test:storage
 */

const { test, before, after, describe } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment, assertSucceeds, assertFails,
} = require('@firebase/rules-unit-testing');
const {
  ref, uploadBytes, getBytes, deleteObject,
} = require('firebase/storage');

const PHONE = '+966500000001';

/** A minimal valid PNG, so content-type checks see something real. */
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const IMAGE = { contentType: 'image/png' };

let testEnv;
/** A guest's view of the bucket. */
let storage;
/** The bucket as `PHONE`, signed in — what every uploader in the product is. */
let mine;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'mokawlon-test',
    storage: {
      rules: fs.readFileSync(
        path.resolve(__dirname, '../../storage.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });
  storage = testEnv.unauthenticatedContext().storage();
  mine = testEnv.authenticatedContext(PHONE).storage();
});

after(async () => { if (testEnv) await testEnv.cleanup(); });

async function seed(objectPath) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), objectPath), PNG, IMAGE);
  });
}

describe('public images', () => {
  test('a signed-in user can upload a profile or goods photo', async () => {
    await assertSucceeds(
      uploadBytes(ref(mine, 'images/abc.png'), PNG, IMAGE));
  });

  test('a guest cannot upload', async () => {
    // The quote form stages its photos and uploads after the code is
    // verified, so nothing legitimate writes here without a session.
    await assertFails(
      uploadBytes(ref(storage, 'images/anon.png'), PNG, IMAGE));
  });

  test('and read by anyone, including a guest', async () => {
    // Guests browse the directory. If this ever fails, every image in the app
    // goes blank at once.
    await seed('images/abc.png');
    await assertSucceeds(getBytes(ref(storage, 'images/abc.png')));
  });

  test('a thumbnail sibling works the same way', async () => {
    await seed('images/abc_thumb.png');
    await assertSucceeds(getBytes(ref(storage, 'images/abc_thumb.png')));
  });

  test('a non-image upload is refused', async () => {
    await assertFails(uploadBytes(
      ref(mine, 'images/evil.html'), PNG, { contentType: 'text/html' }));
  });

  test('an oversized upload is refused', async () => {
    const big = new Uint8Array(9 * 1024 * 1024);
    await assertFails(
      uploadBytes(ref(mine, 'images/big.png'), big, IMAGE));
  });

  test('THE OTHER ONE THAT MATTERS: nobody can overwrite somebody else\'s photo', async () => {
    // `allow create, update: if request.auth != null` granted the overwrite to
    // every account in the product, and an object id is not a secret — it sits
    // in the download URL that every profile photo and listing renders. So any
    // signed-in stranger could replace any image in the product with anything
    // under 8 MB that called itself an image.
    //
    // Nothing legitimate ever needed it: both uploaders mint a fresh id per
    // upload and write the object `immutable`, so `images/{id}` is write-once.
    await seed('images/victim.png');
    const stranger = testEnv.authenticatedContext('+966500000002').storage();
    await assertFails(
      uploadBytes(ref(stranger, 'images/victim.png'), PNG, IMAGE));
    // Not even the session that could have uploaded it in the first place —
    // there is no record of who did, so there is no owner to make an exception
    // for.
    await assertFails(
      uploadBytes(ref(mine, 'images/victim.png'), PNG, IMAGE));
  });

  test('THE ONE THAT MATTERS: nobody can delete a photo from a client', async () => {
    // `allow write: if request.resource == null || ...` — the null branch IS
    // the delete case, and it let anyone, signed out, empty the bucket.
    await seed('images/abc.png');
    await assertFails(deleteObject(ref(storage, 'images/abc.png')));
    const signedIn = testEnv.authenticatedContext(PHONE).storage();
    await assertFails(deleteObject(ref(signedIn, 'images/abc.png')));
  });
});

describe('verification documents', () => {
  const docPath = `verificationDocs/${PHONE}/cr.png`;

  test('a contractor can upload their certificate', async () => {
    await assertSucceeds(uploadBytes(ref(mine, docPath), PNG, IMAGE));
  });

  test('THE OTHER ONE THAT MATTERS: a certificate cannot be overwritten', async () => {
    // The papers a verification decision was made against. Without
    // `resource == null` the contractor could swap the object after approval,
    // leaving the decision pointing at something a moderator never saw.
    //
    // Not even by the contractor who uploaded it — there is no legitimate
    // caller, because both uploaders mint a fresh object id per upload and a
    // resubmission is a new object rather than a replacement.
    await seed(docPath);
    await assertFails(uploadBytes(ref(mine, docPath), PNG, IMAGE));
    const stranger = testEnv.authenticatedContext('+966500000002').storage();
    await assertFails(uploadBytes(ref(stranger, docPath), PNG, IMAGE));
  });

  test('nobody else can upload into a contractor\'s folder', async () => {
    await assertFails(uploadBytes(ref(storage, docPath), PNG, IMAGE));
    const other = testEnv.authenticatedContext('+966500000002').storage();
    await assertFails(uploadBytes(ref(other, docPath), PNG, IMAGE));
  });

  test('THE ONE THAT MATTERS: nobody can read one back', async () => {
    // These are contractors' business identity papers. A readable prefix would
    // be a downloadable archive of every registered contractor's certificate.
    await seed(docPath);
    await assertFails(getBytes(ref(storage, docPath)));
  });

  test('not even the contractor who uploaded it', async () => {
    // Without Auth there is no "the contractor" to distinguish, so read is
    // denied to everyone. The app never needs to display it back.
    await seed(docPath);
    await assertFails(getBytes(ref(storage, docPath)));
  });

  test('one contractor cannot read another\'s document', async () => {
    await seed(`verificationDocs/+966500000002/cr.png`);
    await assertFails(
      getBytes(ref(storage, 'verificationDocs/+966500000002/cr.png')));
  });

  test('a moderator reads one only after stepping up', async () => {
    // `storage.rules` requires the same `modUntil` claim `firestore.rules`
    // does, and it has to: commercial registrations are most of what the
    // verification queue shows, so a prefix that a phone-number takeover could
    // still read would have handed over most of the prize.
    await seed(docPath);
    const swapped = testEnv.authenticatedContext('+966559020008').storage();
    await assertFails(getBytes(ref(swapped, docPath)));

    const elevated = testEnv.authenticatedContext('+966559020008', {
      modUntil: Math.floor(Date.now() / 1000) + 3600,
    }).storage();
    await assertSucceeds(getBytes(ref(elevated, docPath)));
  });

  test('and an expired elevation reads nothing', async () => {
    await seed(docPath);
    const stale = testEnv.authenticatedContext('+966559020008', {
      modUntil: Math.floor(Date.now() / 1000) - 60,
    }).storage();
    await assertFails(getBytes(ref(stale, docPath)));
  });

  test('a non-image is refused here too', async () => {
    // A path nothing above has written, so the content type is the only thing
    // that can refuse this. Reusing `docPath` would pass on the write-once
    // rule alone and stop testing what it says it tests.
    await assertFails(uploadBytes(
      ref(mine, `verificationDocs/${PHONE}/fresh-for-contenttype.png`),
      PNG, { contentType: 'application/pdf' }));
  });

  test('a certificate cannot be deleted from a client either', async () => {
    await seed(docPath);
    await assertFails(deleteObject(ref(storage, docPath)));
    const signedIn = testEnv.authenticatedContext(PHONE).storage();
    await assertFails(deleteObject(ref(signedIn, docPath)));
  });
});

describe('everything else', () => {
  test('an undeclared prefix fails closed', async () => {
    await assertFails(
      uploadBytes(ref(mine, 'secrets/x.png'), PNG, IMAGE));
    await seed('secrets/x.png');
    await assertFails(getBytes(ref(storage, 'secrets/x.png')));
  });

  test('the bucket root is not writable', async () => {
    await assertFails(uploadBytes(ref(mine, 'x.png'), PNG, IMAGE));
  });
});
