/*
 * NOTE: this suite covers `firestore.rules.previous` — the permissive ruleset
 * retired when the reviews migration's step 9 promoted `firestore.rules.next`
 * into `firestore.rules`.
 *
 * Every write below runs through `unauthenticatedContext()`, because under the
 * permissive rules that was the only context there was: the app had no Firebase
 * session and `request.auth` was always null. The strict rules deny all of it
 * by design (`allow create: if isOwner(phone)`), so pointing this file at the
 * live rules turns 26 of its 50 cases red without anything being wrong.
 *
 * Kept, and kept passing, for as long as a rollback to the previous ruleset is
 * on the table. Once it is not, this file should either be rewritten against
 * authenticated contexts or deleted — not quietly left pointing at a file
 * nobody deploys.
 */
'use strict';

/**
 * Second rules suite: the paths the first one did not reach, and one rule whose
 * behaviour was genuinely unknown until it was run.
 *
 * The interesting one is `counterMovesForward`. The app bumps `views` and
 * `applicationsCount` with `FieldValue.increment(1)` — a *server-side*
 * transform, not a literal value — and the rule compares
 * `request.resource.data[field]` against `resource.data[field]`. Whether rules
 * see the computed result of a transform or something else is not obvious from
 * reading either the rule or the client, and getting it wrong would mean the
 * view counter and the applicant counter silently fail for every user, with the
 * app reporting nothing.
 *
 * Run: npm --prefix rules-tests run test:emulator
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');
const {
  doc, setDoc, updateDoc, getDoc, getDocs, deleteDoc, collection, increment,
  serverTimestamp,
} = require('firebase/firestore');

const PHONE = '+966500000001';
const OTHER = '+966500000002';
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

const SERVICE = `users/${OTHER}/askedServices/${DATE}`;
const askedService = (over = {}) => ({
  customerName: 'عميل', customerPhone: OTHER, serviceDetails: 'بناء فيلا',
  location: 'الرياض', date: DATE, ...over,
});

// ------------------------------------------------------------- counters

describe('counters bumped with FieldValue.increment', () => {
  test('a view increment of one is allowed', async () => {
    // `registerAskedServiceView` does exactly this. If rules did not see the
    // computed value, every view counter write in production would be denied.
    await seed(SERVICE, askedService({ views: 3 }));
    await assertSucceeds(
      updateDoc(doc(db, SERVICE), { views: increment(1) }));

    // Confirms the transform actually applied, not just that it was allowed:
    // a rule that passed but wrote nothing would look identical from here.
    let views;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const snap = await getDoc(doc(ctx.firestore(), SERVICE));
      views = snap.data().views;
    });
    if (views !== 4) {
      throw new Error(`expected views to be 4, got ${views}`);
    }
  });

  test('an applicant-count increment of one is allowed', async () => {
    // The batch in `applyToAskedService` bumps this alongside the application.
    await seed(SERVICE, askedService({ applicationsCount: 0 }));
    await assertSucceeds(
      updateDoc(doc(db, SERVICE), { applicationsCount: increment(1) }));
  });

  test('a counter on a document that has never had one is allowed', async () => {
    // Legacy projects predate both counters; the rule short-circuits when the
    // field is absent from `resource.data`.
    await seed(SERVICE, askedService());
    await assertSucceeds(
      updateDoc(doc(db, SERVICE), { views: increment(1) }));
  });

  test('jumping a counter forward by more than one is refused', async () => {
    await seed(SERVICE, askedService({ views: 3 }));
    await assertFails(
      updateDoc(doc(db, SERVICE), { views: increment(50) }));
  });

  test('rewinding a counter is refused', async () => {
    // Nobody may erase a rival's applicant count.
    await seed(SERVICE, askedService({ applicationsCount: 9 }));
    await assertFails(
      updateDoc(doc(db, SERVICE), { applicationsCount: increment(-1) }));
    await assertFails(
      updateDoc(doc(db, SERVICE), { applicationsCount: 0 }));
  });

  test('setting a counter to a huge literal is refused', async () => {
    await seed(SERVICE, askedService({ views: 1 }));
    await assertFails(updateDoc(doc(db, SERVICE), { views: 1000000 }));
  });

  test('a non-integer counter is refused', async () => {
    await seed(SERVICE, askedService({ views: 1 }));
    await assertFails(updateDoc(doc(db, SERVICE), { views: 2.5 }));
  });
});

// -------------------------------------------------------- notifications

describe('notifications', () => {
  const base = `users/${PHONE}/notifications/n1`;

  // Exactly what `NotificationModel.toJson` produces, `createdAt` swapped for
  // the sentinel `NotificationsFirestore.create` substitutes. Absent optional
  // fields are serialised as explicit nulls by the Dart model rather than
  // omitted, and the rules have to accept that — hence `targetId: null` here
  // rather than a missing key.
  const notification = (over = {}) => ({
    type: 'serviceRequested', title: 'عرض جديد', body: 'نص', read: false,
    createdAt: serverTimestamp(),
    targetId: null, targetType: null, actorPhone: null, ...over,
  });

  test('an inbox entry can be written and read', async () => {
    await assertSucceeds(setDoc(doc(db, base), notification()));
    await assertSucceeds(getDoc(doc(db, base)));
  });

  test('a fully addressed entry is accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), notification({
      targetId: `${OTHER}/${DATE}`,
      targetType: 'request',
      actorPhone: OTHER,
    })));
  });

  test('marking one read, and clearing the inbox, both work', async () => {
    await seed(base, notification({ createdAt: DATE }));
    await assertSucceeds(updateDoc(doc(db, base), { read: true }));
    await assertSucceeds(deleteDoc(doc(db, base)));
  });

  test('an unbounded body is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), notification({ body: 'ا'.repeat(1001) })));
  });

  test('an unbounded title is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), notification({ title: 'ا'.repeat(201) })));
  });

  // The inbox is `orderBy('createdAt', descending: true)`, and Firestore orders
  // across types before it orders within one — so a *string* createdAt does not
  // land at "now", it sorts above every Timestamp entry the user will ever
  // receive. Two Cloud Functions wrote one for months and pinned their rows to
  // the top of every recipient's inbox permanently.
  test('a string createdAt is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), notification({ createdAt: DATE })));
  });

  test('a client-chosen createdAt is refused, even as a real date', async () => {
    await assertFails(
      setDoc(doc(db, base), notification({ createdAt: new Date(0) })));
    // Backdating is the reason: a caller must not be able to choose where their
    // row sorts relative to everyone else's.
    await assertFails(setDoc(doc(db, base), notification({
      createdAt: new Date(Date.now() + 86400000),
    })));
  });

  test('an entry that arrives pre-read is refused', async () => {
    await assertFails(setDoc(doc(db, base), notification({ read: true })));
  });

  // `type` picks the tile's icon, the channel a mute applies to, and how a tap
  // routes. An unknown one degrades to a generic system row in the client, but
  // there is no reason to store one.
  test('an unknown type is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), notification({ type: 'somethingElse' })));
    await assertFails(setDoc(doc(db, base), notification({ type: 42 })));
  });

  // The other half of the invariant the rules comment asks for, and the half
  // nothing checked: the test above proves an unknown type is refused, but
  // nothing proved a *known* one is accepted. A value added to
  // `NotificationTypeWire.wire` and forgotten in the allowlist is a
  // notification the app composes and the database silently refuses — visible
  // only in production, as an event that simply never arrives.
  //
  // KEEP IN SYNC with the enum in `lib/data/models/notification_model.dart`.
  test('every type the client can compose is accepted', async () => {
    const wireTypes = [
      'newRating', 'newComment', 'serviceRequested', 'matchingProject',
      'goodInterest', 'applicationUpdate', 'requestUpdate', 'contactRequest',
      'newMessage', 'sponsoredAdUpdate', 'system',
    ];

    for (const type of wireTypes) {
      await assertSucceeds(
        setDoc(doc(db, `users/${PHONE}/notifications/t-${type}`),
          notification({type})));
    }
  });

  // Same invariant, the other field: `targetType` decides which collection a
  // tap reads, and a value the rules do not know is a deep link that cannot be
  // written.
  test('every targetType the client can compose is accepted', async () => {
    for (const targetType of ['worker', 'good', 'request', 'sponsoredAd']) {
      await assertSucceeds(
        setDoc(doc(db, `users/${PHONE}/notifications/tt-${targetType}`),
          notification({targetType, targetId: OTHER})));
    }
  });

  test('an unknown targetType is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), notification({ targetType: 'report' })));
  });

  test('a malformed actorPhone is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), notification({ actorPhone: 'nobody' })));
  });
});

// ----------------------------------------------------------- fcm tokens

describe('fcm tokens', () => {
  const base = `users/${PHONE}/fcmTokens/tok1`;

  test('a device token can be registered and retired', async () => {
    await assertSucceeds(
      setDoc(doc(db, base), { token: 'abc', platform: 'android' }));
    await assertSucceeds(deleteDoc(doc(db, base)));
  });

  test('tokens can never be read back', async () => {
    // The one collection in the file where read is denied outright: these are
    // what is needed to push to somebody's devices directly.
    await seed(base, { token: 'abc', platform: 'android' });
    await assertFails(getDoc(doc(db, base)));
    await assertFails(getDocs(collection(db, `users/${PHONE}/fcmTokens`)));
  });

  test('a token must be a bounded string', async () => {
    await assertFails(setDoc(doc(db, base), { token: 123 }));
    await assertFails(
      setDoc(doc(db, base), { token: 'a'.repeat(4097) }));
  });
});

// ------------------------------------------------------------- blocked

describe('block list', () => {
  test('a block keyed by a phone works, and can be undone', async () => {
    const ref = doc(db, `users/${PHONE}/blocked/${OTHER}`);
    await assertSucceeds(setDoc(ref, { at: DATE }));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(deleteDoc(ref));
  });

  test('a block id that is not a phone is refused', async () => {
    await assertFails(
      setDoc(doc(db, `users/${PHONE}/blocked/junk`), { at: DATE }));
  });
});

// ------------------------------------------------------- chat messages

describe('chat messages', () => {
  const base = 'chats/a_b/messages/m1';

  test('a message can be sent and read', async () => {
    await assertSucceeds(
      setDoc(doc(db, base), { text: 'مرحبا', sender: PHONE, at: DATE }));
    await assertSucceeds(getDoc(doc(db, base)));
  });

  test('a sent message can never be edited or deleted', async () => {
    // Immutability is what makes the chat usable as a record of what was
    // agreed before the plan existed.
    await seed(base, { text: 'مرحبا', sender: PHONE, at: DATE });
    await assertFails(updateDoc(doc(db, base), { text: 'شيء آخر' }));
    await assertFails(deleteDoc(doc(db, base)));
  });

  test('an unbounded message is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), { text: 'ا'.repeat(4001), sender: PHONE }));
  });
});

// --------------------------------------------------------- the catch-all

describe('the catch-all', () => {
  test('a collection nobody declared is denied both ways', async () => {
    // The safety net: a future collection added by a typo fails closed rather
    // than inheriting an open rule from somewhere above it.
    await assertFails(setDoc(doc(db, 'somethingNew/x'), { a: 1 }));
    await assertFails(getDoc(doc(db, 'somethingNew/x')));
  });

  test('an unexpected subcollection under a user is denied', async () => {
    await assertFails(
      setDoc(doc(db, `users/${PHONE}/mystery/x`), { a: 1 }));
  });
});
