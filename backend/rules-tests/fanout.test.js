'use strict';

/**
 * End-to-end test for the `onAskedServiceCreated` fan-out, against the
 * Firestore **and Functions** emulators.
 *
 * This function has never run in production, and the only other way to try it
 * would be to publish a real project — which notifies up to 25 real
 * contractors. So it gets exercised here instead.
 *
 * Run:
 *   firebase emulators:exec --only firestore,functions --project mokawlon-test \
 *     "node --test backend/rules-tests/fanout.test.js"
 *
 * Uses the Admin SDK against the emulator (rules bypassed), because the
 * function itself runs as admin — this is testing the trigger's logic, not the
 * rules, which have their own suite.
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert');

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
const admin = require('firebase-admin');

const CUSTOMER = '+966500000000';
const DATE = () => new Date().toISOString();

let db;

before(() => {
  admin.initializeApp({ projectId: 'mokawlon-test' });
  db = admin.firestore();
});

after(async () => { await admin.app().delete(); });

async function wipe() {
  const users = await db.collection('users').listDocuments();
  for (const u of users) {
    for (const sub of ['notifications', 'askedServices']) {
      const docs = await u.collection(sub).listDocuments();
      await Promise.all(docs.map((d) => d.delete()));
    }
    await u.delete();
  }
}

beforeEach(wipe);

async function contractor(phone, services, over = {}) {
  await db.collection('users').doc(phone).set({
    phone, name: 'مقاول', wasCustomer: false, services,
    location: 'الرياض', date: DATE(), ...over,
  });
}

/** Publishes a project and waits for the trigger to settle. */
async function publish(over = {}) {
  const date = DATE();
  await db.collection('users').doc(CUSTOMER)
    .collection('askedServices').doc(date).set({
      customerName: 'سعد', customerPhone: CUSTOMER,
      serviceDetails: 'بناء فيلا', location: 'الرياض', date, ...over,
    });
  return date;
}

/** Polls rather than sleeping a fixed time: the trigger is asynchronous. */
async function notificationsFor(phone, { expect = 1, timeoutMs = 15000 } = {}) {
  const started = Date.now();
  for (;;) {
    const snap = await db.collection('users').doc(phone)
      .collection('notifications').get();
    if (snap.size >= expect || Date.now() - started > timeoutMs) {
      return snap.docs.map((d) => d.data());
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

describe('onAskedServiceCreated', () => {
  test('notifies a contractor whose trade matches', async () => {
    await contractor('+966500000001', ['كهربائي']);
    await publish({ services: ['كهربائي'] });

    const got = await notificationsFor('+966500000001');
    assert.strictEqual(got.length, 1);
    assert.match(got[0].body, /كهربائي/);
    assert.strictEqual(got[0].targetType, 'request');
    assert.strictEqual(got[0].actorPhone, CUSTOMER);
    // The type is not decoration: it is what `channelFor` in
    // `lib/logic/notifications_prefs/notification_prefs.dart` reads to decide
    // which switch on the settings screen governs this notification. It wrote
    // 'serviceRequested' — shared with stage moves and bid invitations — which
    // left the `matchingProjects` switch governing nothing at all. Nothing
    // here asserted the type, which is why that went unnoticed.
    assert.strictEqual(got[0].type, 'matchingProject');
  });

  test('does not notify a contractor in another trade', async () => {
    await contractor('+966500000001', ['كهربائي']);
    await contractor('+966500000002', ['نجار مسلح']);
    await publish({ services: ['كهربائي'] });

    await notificationsFor('+966500000001');
    const other = await notificationsFor('+966500000002',
      { expect: 1, timeoutMs: 3000 });
    assert.strictEqual(other.length, 0);
  });

  test('an uncategorised project notifies nobody', async () => {
    // Notifying every contractor in the country would be spam.
    await contractor('+966500000001', ['كهربائي']);
    await publish();

    const got = await notificationsFor('+966500000001',
      { expect: 1, timeoutMs: 4000 });
    assert.strictEqual(got.length, 0);
  });

  test('an unavailable contractor is skipped', async () => {
    await contractor('+966500000001', ['كهربائي'], { isAvailable: false });
    await publish({ services: ['كهربائي'] });

    const got = await notificationsFor('+966500000001',
      { expect: 1, timeoutMs: 4000 });
    assert.strictEqual(got.length, 0);
  });

  test('a contractor with no isAvailable field is still notified', async () => {
    // Every account predates that flag; excluding them would notify nobody.
    await contractor('+966500000001', ['كهربائي']);
    await publish({ services: ['كهربائي'] });
    assert.strictEqual((await notificationsFor('+966500000001')).length, 1);
  });

  test('a contractor matching two of the trades is notified once', async () => {
    await contractor('+966500000001', ['كهربائي', 'سباك']);
    await publish({ services: ['كهربائي', 'سباك'] });

    const got = await notificationsFor('+966500000001', { expect: 2, timeoutMs: 6000 });
    assert.strictEqual(got.length, 1, 'deduplicated across trades');
  });

  test('the body names the trade and the budget when given', async () => {
    await contractor('+966500000001', ['تشطيب']);
    await publish({ services: ['تشطيب'], budgetMax: 450000 });

    const got = await notificationsFor('+966500000001');
    assert.match(got[0].body, /تشطيب/);
    assert.match(got[0].body, /450,000 ريال/);
    assert.match(got[0].body, /الرياض/);
  });

  test('the customer is never notified about their own project', async () => {
    await contractor(CUSTOMER, ['كهربائي']);
    await publish({ services: ['كهربائي'] });

    const got = await notificationsFor(CUSTOMER, { expect: 1, timeoutMs: 4000 });
    assert.strictEqual(got.length, 0);
  });

  test('the deep link resolves to the project', async () => {
    await contractor('+966500000001', ['كهربائي']);
    const date = await publish({ services: ['كهربائي'] });

    const got = await notificationsFor('+966500000001');
    assert.strictEqual(got[0].targetId, `${CUSTOMER}/${date}`);

    // The literal above is only half the contract. What actually has to hold is
    // that `NotificationTarget.split` in
    // `lib/data/models/notification_model.dart` can take this apart again — it
    // finds the separator with `lastIndexOf('/')` and returns null when there
    // is none. This assertion used to pin a '|', which `split` rejects, so the
    // fan-out's own test certified a deep link that resolved to nothing and
    // every "مشروع جديد يناسب تخصصك" answered a tap with
    // "لم يعد هذا العنصر متاحا".
    const separator = got[0].targetId.lastIndexOf('/');
    assert.ok(separator > 0 && separator < got[0].targetId.length - 1,
      'targetId must split into an owner and a date');
    assert.strictEqual(got[0].targetId.slice(0, separator), CUSTOMER);
    assert.strictEqual(got[0].targetId.slice(separator + 1), date);
  });

  test('createdAt is a Timestamp, not a string', async () => {
    // The inbox is `orderBy('createdAt', descending: true)`, and Firestore
    // orders across types before it orders within one: a string sorts *after*
    // every timestamp, so in descending order it pins itself above every real
    // notification the contractor will ever receive. This function wrote
    // `new Date().toISOString()` for months.
    await contractor('+966500000001', ['كهربائي']);
    await publish({ services: ['كهربائي'] });

    const got = await notificationsFor('+966500000001');
    assert.ok(got[0].createdAt && typeof got[0].createdAt.toDate === 'function',
      `createdAt must be a Timestamp, got ${typeof got[0].createdAt}`);
  });
});
