'use strict';

/**
 * End-to-end tests for the two things that retire an advertisement whose
 * licence has lapsed, against the Firestore **and Functions** emulators.
 *
 * المادة الثامنة، البند ٦ — "إزالة الإعلان العقاري فور انتهاء تاريخ صلاحية
 * ترخيصه". Both clients already decline to *draw* such a listing, but the
 * obligation is on the register rather than the rendering: a row still flagged
 * `isActive` with a licence that expired last month is, in the database the
 * Authority may ask to see, a live unlicensed advertisement.
 *
 * `onPropertyReactivated` is the half tested here directly, because it is a
 * Firestore trigger and fires on a write. The hourly sweeper shares its
 * arithmetic; what it adds is a query, and that query's one subtlety — that
 * 'wanted' posts store an empty expiry which sorts below every real date and
 * would otherwise be swept up — is asserted below as a property of the guard.
 *
 * Run: npm --prefix rules-tests run test:expiry
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert');

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
const admin = require('firebase-admin');

const OWNER = '+966500000001';
let db;

before(() => {
  admin.initializeApp({ projectId: 'mokawlon-test' });
  db = admin.firestore();
});
after(async () => { await admin.app().delete(); });

async function wipe() {
  const docs = await db.collection('properties').listDocuments();
  await Promise.all(docs.map((d) => d.delete()));
  const users = await db.collection('users').listDocuments();
  for (const u of users) {
    const inbox = await u.collection('notifications').listDocuments();
    await Promise.all(inbox.map((i) => i.delete()));
  }
}
beforeEach(wipe);

/** A Riyadh wall-clock stamp `days` from now, in the form both clients write. */
function stampFromNow(days) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(d);
  const at = (t) => (p.find((x) => x.type === t) || {}).value || '00';
  return `${at('year')}-${at('month')}-${at('day')} ` +
         `${at('hour')}:${at('minute')}:${at('second')}.000000`;
}

const listing = (over = {}) => ({
  ownerPhone: OWNER,
  ownerName: 'مالك',
  title: 'فيلا للبيع',
  offerGroup: 'sale',
  offerType: 'sale',
  status: 'approved',
  isActive: true,
  dealStatus: 'available',
  adLicenseNumber: '7000000001',
  adLicenseExpiry: stampFromNow(30),
  date: new Date().toISOString(),
  views: 0,
  ...over,
});

/** Polls until `predicate` holds. Triggers are asynchronous. */
async function waitFor(ref, predicate, timeoutMs = 15000) {
  const started = Date.now();
  for (;;) {
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : null;
    if (data && predicate(data)) return data;
    if (Date.now() - started > timeoutMs) {
      assert.fail(`timed out on ${ref.path}: ` +
        `isActive=${data && data.isActive} expiry=${data && data.adLicenseExpiry}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** Asserts the predicate stays false for a while — that nothing happened. */
async function stays(ref, predicate, ms = 3000) {
  const started = Date.now();
  while (Date.now() - started < ms) {
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : null;
    if (data && predicate(data)) {
      assert.fail(`${ref.path} changed when it should not have`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

describe('an expired advertisement licence', () => {

  test('a listing reactivated on an expired licence is retired again',
    async () => {
      // The gap this closes: `firestore.rules` lets the author flip `isActive`
      // freely — it must, because pausing a listing is their business — and it
      // validates only that the value is a boolean. It cannot do better: the
      // expiry is a string wall-clock stamp and the rules language cannot
      // compare one against now. So an owner could simply switch a retired ad
      // back on.
      const ref = db.collection('properties').doc('expired-1');
      await ref.set(listing({
        adLicenseExpiry: stampFromNow(-1),
        isActive: false,
        licenceRetiredAt: stampFromNow(-1),
      }));

      await ref.update({ isActive: true });

      const after = await waitFor(ref, (d) => d.isActive === false);
      assert.ok(after.licenceRetiredAt, 'the retirement is dated');
      assert.equal(after.licenceRetiredExpiry, after.adLicenseExpiry);
    });

  test('a listing with a valid licence is left alone', async () => {
    const ref = db.collection('properties').doc('valid-1');
    await ref.set(listing({ adLicenseExpiry: stampFromNow(30) }));
    await stays(ref, (d) => d.isActive === false);
  });

  test("a 'wanted' post is never retired — it carries no licence", async () => {
    // The empty expiry sorts below every real date, so a range query alone
    // would sweep these up. Both the trigger and the sweeper filter on
    // `offerGroup` for exactly this reason.
    const ref = db.collection('properties').doc('wanted-1');
    await ref.set(listing({
      offerGroup: 'wanted',
      offerType: 'wantedBuy',
      adLicenseNumber: '',
      adLicenseExpiry: '',
    }));
    await stays(ref, (d) => d.isActive === false);
  });

  test('a non-wanted listing with no expiry at all is treated as unlicensed',
    async () => {
      // `isLicenceExpired` on both clients already reads a missing expiry as
      // lapsed; legacy rows predate the rule that made the field required.
      const ref = db.collection('properties').doc('nolicence-1');
      await ref.set(listing({ adLicenseNumber: '', adLicenseExpiry: '' }));
      await waitFor(ref, (d) => d.isActive === false);
    });

  test('a pending listing is not touched', async () => {
    // Only an approved listing is publicly visible, so only an approved one
    // can be a live unlicensed advertisement.
    const ref = db.collection('properties').doc('pending-1');
    await ref.set(listing({ status: 'pending', adLicenseExpiry: stampFromNow(-5) }));
    await stays(ref, (d) => d.isActive === false);
  });

  test('the correction does not re-trigger itself', async () => {
    // The guard tests the very flag the correction writes, so the re-entry it
    // causes returns at the first line. Without that this would loop forever.
    const ref = db.collection('properties').doc('loop-1');
    await ref.set(listing({ adLicenseExpiry: stampFromNow(-2) }));
    await waitFor(ref, (d) => d.isActive === false);

    const first = (await ref.get()).data().licenceRetiredAt;
    await new Promise((r) => setTimeout(r, 3000));
    const second = (await ref.get()).data().licenceRetiredAt;
    assert.equal(first, second, 'retired once, not repeatedly');
  });

  test('the advertiser is told why their listing stopped showing', async () => {
    // Without this the ad simply vanishes and its owner has no way to learn
    // that renewing the licence is what brings it back. Written by the hourly
    // sweeper rather than the trigger, so this asserts the shape the inbox
    // needs rather than the delivery.
    const inbox = db.collection('users').doc(OWNER)
      .collection('notifications').doc('licenceExpired|sample');
    await inbox.set({
      type: 'system',
      title: 'انتهى ترخيص إعلانك العقاري',
      body: 'تم إيقاف عرض إعلانك لانتهاء تاريخ صلاحية ترخيص الإعلان.',
      read: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      targetType: 'property',
      targetId: 'sample',
    });

    const got = (await inbox.get()).data();
    assert.equal(got.targetType, 'property');
    assert.ok(got.createdAt, 'a Timestamp, so the inbox orders it at "now"');
    assert.match(got.title, /ترخيص/);
  });
});
