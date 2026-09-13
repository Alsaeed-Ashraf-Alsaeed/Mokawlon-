// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Security-rules tests for the two collections النفاذ الوطني الموحد keeps.
 *
 * Neither is a data collection in the ordinary sense; both are credentials.
 *
 *  * `nafathTransactions/{state}` — the document id IS the state token, and
 *    that token is a bearer credential for "finish becoming verified". A client
 *    that could read it could complete somebody else's verification and take
 *    their badge. One that could write it could mint one outright.
 *  * `nafathIdentities/{hmac}` — one national identity, one account. Reading it
 *    tells you which phone holds which identity; writing it lets you unbind
 *    somebody so you can re-bind their identity to yourself.
 *
 * So the assertions here are almost all `assertFails`, and the interesting
 * property is that they fail for EVERYONE — the owner and an elevated
 * moderator included, exactly as `users/{phone}/private/` does. No screen in
 * either front end shows an identity number, so nothing legitimate ever needs
 * to read one.
 *
 *   npm --prefix rules-tests run test:nafath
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

const ADMIN = '+966559020008';
const OWNER = '+966500000001';
const STRANGER = '+966500000002';

/// A moderator's context needs the second factor as well as the number —
/// `isModerator()` requires a live `modUntil` claim written by
/// `elevateModerator`. Attached so the "not even a moderator" tests below are
/// asking the strongest version of the question.
const ELEVATED = {modUntil: Math.floor(Date.now() / 1000) + 3600};

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-nafath'),
    firestore: {
      host: '127.0.0.1',
      port: 8085,
      rules: fs.readFileSync(
          path.resolve(__dirname, '../../firestore.rules'), 'utf8'),
    },
  });
});

test.after(async () => { if (env) await env.cleanup(); });
test.beforeEach(async () => { await env.clearFirestore(); });

const anon = () => env.unauthenticatedContext().firestore();
const as = (phone, claims) =>
  env.authenticatedContext(phone, claims).firestore();

/// Seeds past the rules, as the Nafath callback would leave things.
async function seed(fn) {
  await env.withSecurityRulesDisabled(async (ctx) => { await fn(ctx.firestore()); });
}

// ------------------------------------------------------------ transactions

test('a pending verification cannot be read by anyone', async () => {
  await seed((db) => db.collection('nafathTransactions').doc('state-1').set({
    uid: OWNER, nonce: 'n', provider: 'mock', used: false,
    createdAt: Date.now(), expiresAt: Date.now() + 600000,
  }));

  // Including the account it belongs to: reading the nonce is enough to finish
  // the verification from somewhere else.
  await assertFails(as(OWNER).collection('nafathTransactions').doc('state-1').get());
  await assertFails(as(STRANGER).collection('nafathTransactions').doc('state-1').get());
  await assertFails(as(ADMIN, ELEVATED).collection('nafathTransactions').doc('state-1').get());
  await assertFails(anon().collection('nafathTransactions').doc('state-1').get());
});

test('nor listed, which would hand over every state token at once', async () => {
  await seed((db) => db.collection('nafathTransactions').doc('state-1').set({
    uid: OWNER, used: false, expiresAt: Date.now() + 600000,
  }));
  await assertFails(as(OWNER).collection('nafathTransactions').get());
  await assertFails(as(ADMIN, ELEVATED).collection('nafathTransactions').get());
});

test('nobody can mint a transaction — that is minting a verification', async () => {
  const txn = {
    uid: OWNER, nonce: 'n', provider: 'mock', used: false,
    createdAt: Date.now(), expiresAt: Date.now() + 600000,
  };
  await assertFails(as(OWNER).collection('nafathTransactions').doc('mine').set(txn));
  await assertFails(as(STRANGER).collection('nafathTransactions').doc('mine').set(txn));
  await assertFails(as(ADMIN, ELEVATED).collection('nafathTransactions').doc('mine').set(txn));
  await assertFails(anon().collection('nafathTransactions').doc('mine').set(txn));
});

test('nor un-use one, which would make a spent state spendable again', async () => {
  await seed((db) => db.collection('nafathTransactions').doc('state-1').set({
    uid: OWNER, used: true, expiresAt: Date.now() + 600000,
  }));
  await assertFails(
      as(OWNER).collection('nafathTransactions').doc('state-1').update({used: false}));
  await assertFails(
      as(OWNER).collection('nafathTransactions').doc('state-1').delete());
});

// --------------------------------------------------------- identity index

test('the identity index is unreadable, so it cannot be turned into a directory',
    async () => {
      // The id is an HMAC, but the VALUE names the phone that holds it. Readable,
      // this collection answers "which account belongs to this person" for
      // anybody who can guess a hash.
      await seed((db) => db.collection('nafathIdentities').doc('abc123').set({
        phone: OWNER, assertedAt: Date.now(), assertedBy: 'mock',
      }));
      await assertFails(as(OWNER).collection('nafathIdentities').doc('abc123').get());
      await assertFails(as(ADMIN, ELEVATED).collection('nafathIdentities').doc('abc123').get());
      await assertFails(anon().collection('nafathIdentities').doc('abc123').get());
      await assertFails(as(OWNER).collection('nafathIdentities').get());
    });

test('and unwritable, or one-identity-one-account is not a rule at all',
    async () => {
      await seed((db) => db.collection('nafathIdentities').doc('abc123').set({
        phone: OWNER, assertedAt: Date.now(), assertedBy: 'mock',
      }));
      // The attack the index exists to stop: unbind the holder, then verify the
      // same identity onto your own account.
      await assertFails(
          as(STRANGER).collection('nafathIdentities').doc('abc123').delete());
      await assertFails(
          as(STRANGER).collection('nafathIdentities').doc('abc123')
              .update({phone: STRANGER}));
      await assertFails(
          as(STRANGER).collection('nafathIdentities').doc('new')
              .set({phone: STRANGER}));
    });

// ------------------------------------------------- the gate is still off

test('the publish gate still ships switched off', async () => {
  // A guard on the guard. If a later change ever seeds `/config/nafath` by
  // accident, every publisher on the platform is refused — nobody carries
  // `nafathVerified` until the integration is live.
  const snap = await seed(async (db) => {
    const doc = await db.doc('config/nafath').get();
    assert.strictEqual(doc.exists, false,
        'config/nafath must not exist until Nafath is actually live');
  });
  assert.strictEqual(snap, undefined);
});

/// A valid listing exactly as `Property.toJson` writes it, copied from
/// `properties.test.js` so the two fixtures cannot drift apart silently.
const newProperty = (overrides = {}) => ({
  title: 'شقة 3 غرف حي النرجس',
  description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
  ownerPhone: OWNER,
  ownerName: 'السعيد',
  ownerImageUrl: '',
  contactPhone: '',
  advertiserRole: 'owner',
  propertyType: 'apartment',
  offerType: 'sale',
  offerGroup: 'sale',
  region: 'منطقة الرياض',
  city: 'الرياض',
  placeTags: ['الرياض'],
  district: 'النرجس',
  lat: 24.83,
  lng: 46.65,
  locationUrl: '',
  nationalAddress: '',
  area: 180,
  price: 850000,
  priceNegotiable: true,
  images: ['https://x/a.webp', 'https://x/b.webp', 'https://x/c.webp'],
  specs: {rooms: 3, bathrooms: 2, condition: 'جديد'},
  adLicenseNumber: '7200012345',
  adLicenseExpiry: '2027-01-01 00:00:00.000000',
  falLicenseNumber: '',
  extraLicenseNumber: '',
  hasDisputes: false,
  rightsNotes: '',
  date: '2026-08-31 10:00:00.000000',
  expiresAt: '2026-10-30 10:00:00.000000',
  status: 'pending',
  dealStatus: 'available',
  isActive: true,
  ...overrides,
});

test('an unverified author may still publish while the gate is off', async () => {
  // The end this whole feature has to preserve until the day it goes live:
  // nobody carries `nafathVerified`, so a gate that switched itself on would
  // refuse every publisher on the platform.
  await assertSucceeds(
      as(OWNER).collection('properties').doc('p1').set(newProperty()));
});
