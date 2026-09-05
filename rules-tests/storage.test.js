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
let storage;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'mokawlon-test',
    storage: {
      rules: fs.readFileSync(
        path.resolve(__dirname, '../storage.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });
  storage = testEnv.unauthenticatedContext().storage();
});

after(async () => { if (testEnv) await testEnv.cleanup(); });

async function seed(objectPath) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await uploadBytes(ref(ctx.storage(), objectPath), PNG, IMAGE);
  });
}

describe('public images', () => {
  test('a profile or goods photo can be uploaded', async () => {
    await assertSucceeds(
      uploadBytes(ref(storage, 'images/abc.png'), PNG, IMAGE));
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
      ref(storage, 'images/evil.html'), PNG, { contentType: 'text/html' }));
  });

  test('an oversized upload is refused', async () => {
    const big = new Uint8Array(9 * 1024 * 1024);
    await assertFails(
      uploadBytes(ref(storage, 'images/big.png'), big, IMAGE));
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
    await assertSucceeds(uploadBytes(ref(storage, docPath), PNG, IMAGE));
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

  test('a non-image is refused here too', async () => {
    await assertFails(uploadBytes(
      ref(storage, docPath), PNG, { contentType: 'application/pdf' }));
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
      uploadBytes(ref(storage, 'secrets/x.png'), PNG, IMAGE));
    await seed('secrets/x.png');
    await assertFails(getBytes(ref(storage, 'secrets/x.png')));
  });

  test('the bucket root is not writable', async () => {
    await assertFails(uploadBytes(ref(storage, 'x.png'), PNG, IMAGE));
  });
});
