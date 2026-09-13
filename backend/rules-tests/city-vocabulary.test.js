/**
 * Security-rules tests for `locationOk()` in `firestore.rules`.
 *
 * The city list is a controlled vocabulary: every city filter in the product
 * compares by equality, so a stored value outside the list is invisible to all
 * of them rather than merely ranked lower. Both front ends enforce that with a
 * picker — and a picker is a client, which is to say it is not enforcement at
 * all. Every city write from the website is a client-side Firestore call, so
 * these rules are the only thing between the vocabulary and the open internet.
 *
 * The specific value that matters is 'الكل' ("all"), the entry that *clears* a
 * city filter. Stored as a location it is unreachable by every city query and
 * by the matching-projects fan-out in `backend/functions/index.js`. 451 accounts are
 * already in that state (451 measured 2026-09-03) because the web signup form
 * offered the whole list
 * including the sentinel, and the shared validator could not catch it —
 * `CITIES.includes('الكل')` is true.
 *
 * The grandfathering cases are the ones worth reading twice. `request.resource
 * .data` is the post-write document, so a naive refusal would reject every
 * unrelated edit made by those 451 accounts and lock exactly the people who
 * need to fix their city out of their own profile.
 *
 *   npm --prefix rules-tests run test:cities
 */
'use strict';

const test = require('node:test');
const fs = require('fs');
const path = require('path');
const isolatedProject = require('./isolated-project');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');

const OWNER = '+966500000001';
const DATE = '2026-08-20 10:00:00.000';
const SENTINEL = 'الكل';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-cities'),
    firestore: {
      host: '127.0.0.1',
      port: 8085,
      rules: fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8'),
    },
  });
});

test.after(async () => { if (env) await env.cleanup(); });
test.beforeEach(async () => { await env.clearFirestore(); });

const asOwner = () => env.authenticatedContext(OWNER).firestore();
const seed = (p, data) =>
  env.withSecurityRulesDisabled(async (c) => { await c.firestore().doc(p).set(data); });

const account = (over = {}) => ({
  phone: OWNER,
  name: 'مقاول',
  location: 'الرياض',
  verificationStatus: 'unverified',
  verifiedAt: '',
  verificationNote: '',
  ...over,
});

const request = (over = {}) => ({
  customerName: 'عميل',
  customerPhone: OWNER,
  serviceDetails: 'بناء فيلا',
  location: 'الرياض',
  date: DATE,
  isUrgent: false,
  ...over,
});

const REQUEST_PATH = `users/${OWNER}/askedServices/${DATE}`;
const GOOD_PATH = `users/${OWNER}/goods/${DATE}`;

test('an account is created with a real city', async () => {
  await assertSucceeds(asOwner().doc(`users/${OWNER}`).set(account()));
});

test('an account cannot be created with the "all cities" sentinel', async () => {
  await assertFails(
    asOwner().doc(`users/${OWNER}`).set(account({ location: SENTINEL })));
});

test('an account cannot be moved to the sentinel', async () => {
  await seed(`users/${OWNER}`, account());
  await assertFails(
    asOwner().doc(`users/${OWNER}`).update({ location: SENTINEL }));
});

test('an account already on the sentinel can still edit everything else', async () => {
  // The 451. Refusing this would lock them out of their own profile — and out
  // of the city editor that is the only way to leave the state they are in.
  await seed(`users/${OWNER}`, account({ location: SENTINEL }));
  await assertSucceeds(asOwner().doc(`users/${OWNER}`).update({ name: 'اسم جديد' }));
});

test('an account already on the sentinel can move to a real city', async () => {
  await seed(`users/${OWNER}`, account({ location: SENTINEL }));
  await assertSucceeds(asOwner().doc(`users/${OWNER}`).update({ location: 'جدة' }));
});

test('a location must still be a bounded string', async () => {
  await assertFails(asOwner().doc(`users/${OWNER}`).set(account({ location: 5 })));
  await assertFails(
    asOwner().doc(`users/${OWNER}`).set(account({ location: 'x'.repeat(61) })));
});

test('an account with no location at all is still allowed', async () => {
  // Absence has always passed — every legacy document predates the field.
  const { location, ...noCity } = account();
  await assertSucceeds(asOwner().doc(`users/${OWNER}`).set(noCity));
});

test('a request cannot be published under the sentinel', async () => {
  await assertFails(
    asOwner().doc(REQUEST_PATH).set(request({ location: SENTINEL })));
});

test('a request location is checked on update, not only on create', async () => {
  // `location` was checked on create and silently omitted from the update rule,
  // so the owner could rewrite the one field the whole board filters on to any
  // type and any length.
  await seed(REQUEST_PATH, request());
  await assertSucceeds(asOwner().doc(REQUEST_PATH).update({ location: 'جدة' }));
  await assertFails(asOwner().doc(REQUEST_PATH).update({ location: SENTINEL }));
  await assertFails(asOwner().doc(REQUEST_PATH).update({ location: 42 }));
  await assertFails(
    asOwner().doc(REQUEST_PATH).update({ location: 'x'.repeat(61) }));
});

test('a counter still moves on a request already stored under the sentinel', async () => {
  // `BumpRequestViews` on the website updates `views` on every request page
  // view, and the rule prefix it passes through now includes locationOk(). A
  // request inherited from one of the 451 accounts carries the sentinel, so
  // without the grandfathering branch every page view of it would 403 — the
  // read-only visitor path, broken by a write rule about a field they never
  // touched.
  await seed(REQUEST_PATH, request({ location: SENTINEL, views: 1 }));
  await assertSucceeds(asOwner().doc(REQUEST_PATH).update({ views: 2 }));
});

test('a marketplace listing cannot be filed under the sentinel', async () => {
  await assertSucceeds(
    asOwner().doc(GOOD_PATH).set({ name: 'حديد', price: '100', location: 'جدة' }));
  await assertFails(
    asOwner().doc(GOOD_PATH).set({ name: 'حديد', price: '100', location: SENTINEL }));
});

test('a sponsored ad cannot be filed under the sentinel', async () => {
  const ad = (over = {}) => ({
    publisherPhone: OWNER,
    publisherName: 'مقاول',
    title: 'إعلان',
    details: 'تفاصيل',
    kind: 'offering',
    status: 'pending',
    isActive: true,
    date: DATE,
    expiresAt: DATE,
    location: 'جدة',
    ...over,
  });
  await assertSucceeds(asOwner().doc('sponsoredAds/a1').set(ad()));
  await assertFails(asOwner().doc('sponsoredAds/a2').set(ad({ location: SENTINEL })));
});
