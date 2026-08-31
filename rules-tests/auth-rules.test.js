/**
 * Security-rules tests for `firestore.rules.next` — the tightened rules that
 * require a Firebase session, staged for deployment once the app that signs in
 * has rolled out.
 *
 * The session's uid is the phone number in the exact shape documents are keyed
 * by (`+966...`), because `verifyOtp` mints it that way. A uid that disagreed
 * with the key by one character would deny every write for every user, so the
 * first test here pins that shape deliberately.
 *
 *   npm --prefix rules-tests run test:auth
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
// `RulesTestContext.firestore()` hands back a *compat* Firestore, which is why
// this file calls `.doc(...).set(...)` rather than the modular `setDoc`. The
// server-timestamp sentinel has to come from the same SDK or the write is
// rejected client-side before a rule ever sees it.
const firebaseCompat = require('firebase/compat/app');
require('firebase/compat/firestore');
const serverTimestamp = () =>
  firebaseCompat.default.firestore.FieldValue.serverTimestamp();

const OWNER = '+966500000001';
const OTHER = '+966500000002';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'mokawlon-rules-auth',
    firestore: {
      host: '127.0.0.1',
      port: 8085,
      rules: fs.readFileSync(path.resolve(__dirname, '../firestore.rules.next'), 'utf8'),
    },
  });
});

test.after(async () => { if (env) await env.cleanup(); });
test.beforeEach(async () => { await env.clearFirestore(); });

const asOwner = () => env.authenticatedContext(OWNER).firestore();
const asOther = () => env.authenticatedContext(OTHER).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const account = {phone: OWNER, name: 'x', verificationStatus: 'unverified',
  verifiedAt: '', verificationNote: ''};

test('an anonymous caller can still browse', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}`).set(account);
  });
  // Reads stay open on purpose: guest browsing is the product.
  await assertSucceeds(anon().doc(`users/${OWNER}`).get());
});

test('an anonymous caller can no longer create an account', async () => {
  await assertFails(anon().doc(`users/${OWNER}`).set(account));
});

test('the owner creates and edits their own account', async () => {
  await assertSucceeds(asOwner().doc(`users/${OWNER}`).set(account));
  await assertSucceeds(asOwner().doc(`users/${OWNER}`).update({name: 'new'}));
});

test('a signed-in stranger cannot edit or delete someone else', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}`).set(account);
  });
  await assertFails(asOther().doc(`users/${OWNER}`).update({name: 'hijacked'}));
  await assertFails(asOther().doc(`users/${OWNER}`).delete());
});

test('a stranger cannot write into someone else\'s saved list or goods', async () => {
  await assertFails(asOther().doc(`users/${OWNER}/saved/${OTHER}`).set({phone: OTHER}));
  await assertFails(asOther().doc(`users/${OWNER}/goods/1`).set({name: 'x'}));
});

test('push tokens cannot be planted on another account', async () => {
  await assertFails(asOther().doc(`users/${OWNER}/fcmTokens/t1`).set({token: 'x'}));
  await assertSucceeds(asOwner().doc(`users/${OWNER}/fcmTokens/t1`).set({token: 'x'}));
});

/** The shape `NotificationModel.toJson` writes, with the timestamp sentinel. */
const notification = (over = {}) => ({
  type: 'serviceRequested', title: 't', body: 'b', read: false,
  createdAt: serverTimestamp(),
  targetId: null, targetType: null, actorPhone: null, ...over,
});

test('a notification may be delivered by anyone signed in, but only the owner clears it', async () => {
  await assertSucceeds(
    asOther().doc(`users/${OWNER}/notifications/n1`).set(notification()));
  await assertFails(
    anon().doc(`users/${OWNER}/notifications/n2`).set(notification()));
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}/notifications/n3`).set(notification());
  });
  await assertFails(asOther().doc(`users/${OWNER}/notifications/n3`).delete());
  await assertSucceeds(asOwner().doc(`users/${OWNER}/notifications/n3`).delete());
});

test('a signed-in stranger still cannot forge the shape of a notification', async () => {
  // Requiring a session ends anonymous inbox stuffing; it does not on its own
  // stop an account writing a row that misbehaves once it is in the inbox.
  // These are the same shape checks `firestore.rules` carries, and the two
  // files must not drift.
  const inbox = (id) => asOther().doc(`users/${OWNER}/notifications/${id}`);
  await assertFails(inbox('bad1').set(notification({createdAt: '2026-08-20'})));
  await assertFails(inbox('bad2').set(notification({read: true})));
  await assertFails(inbox('bad3').set(notification({type: 'somethingElse'})));
  await assertFails(inbox('bad4').set(notification({targetType: 'report'})));
  await assertFails(inbox('bad5').set(notification({actorPhone: 'nobody'})));
  await assertSucceeds(inbox('good').set(notification({
    targetType: 'request', targetId: `${OTHER}/2026-08-20`, actorPhone: OTHER,
  })));
});

test('a chat message cannot be sent under another person\'s name', async () => {
  const thread = `${OWNER}_${OTHER}`;
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`chats/${thread}`).set({participants: [OWNER, OTHER]});
  });
  await assertFails(asOther().collection(`chats/${thread}/messages`)
    .add({senderPhone: OWNER, text: 'forged'}));
  await assertSucceeds(asOther().collection(`chats/${thread}/messages`)
    .add({senderPhone: OTHER, text: 'mine'}));
});

test('a thread cannot be opened between two people you are not', async () => {
  await assertFails(asOther().doc(`chats/${OWNER}_x`)
    .set({participants: [OWNER, '+966500000009'], projectSummary: 's'}));
});

test('a contractor owns their bid; the customer may move its status', async () => {
  const svc = `users/${OWNER}/askedServices/2026-01-01`;
  const bid = {contractorPhone: OTHER, message: 'm', contractorName: 'n', status: 'pending'};
  await assertSucceeds(asOther().doc(`${svc}/applications/${OTHER}`).set(bid));
  await assertSucceeds(asOwner().doc(`${svc}/applications/${OTHER}`)
    .set({...bid, status: 'approved'}));
  // A third party is neither.
  const third = env.authenticatedContext('+966500000003').firestore();
  await assertFails(third.doc(`${svc}/applications/${OTHER}`).set({...bid, status: 'approved'}));
});

test('verification requests belong to the contractor they name', async () => {
  // The shape checks predate this change and still apply; what is new is that
  // the request must come from the contractor it names.
  const request = {
    contractorPhone: OWNER,
    contractorName: 'n',
    documentNumber: '1234567890',
    documentPath: 'verificationDocs/x.webp',
    document: 'commercialRegistration',
    status: 'pending',
  };
  await assertFails(asOther().doc(`verificationRequests/${OWNER}`).set(request));
  await assertSucceeds(asOwner().doc(`verificationRequests/${OWNER}`).set(request));
});
