'use strict';

/**
 * Who may read a conversation.
 *
 * These exist because the answer used to be "anyone". `chats/{chatId}` and its
 * `messages` subcollection were both `allow read: if true`, and a thread id is
 * not a secret — it is `sorted(digits(a), digits(b)).join('_')`, derivable from
 * two phone numbers, and `webapp`'s sitemap publishes 2,513 contractor phone
 * numbers. So two phone numbers were the entire credential for reading a private
 * conversation, signed out.
 *
 * No test asserted a read, which is how it survived: the existing chat coverage
 * in `rules.test.js` and `auth-rules.test.js` is all writes.
 *
 * The first test pins the id derivation deliberately. If it ever drifts from
 * `ChatThreadModel.idFor` / `threadIdFor`, the rest of this file would still
 * pass while testing a thread nobody uses.
 *
 *   firebase emulators:exec --only firestore --project mokawlon-rules-chat \
 *     "node --test --test-concurrency=1 backend/rules-tests/chat-privacy.test.js"
 */

const assert = require('node:assert');
const { test, before, after, beforeEach, describe } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const isolatedProject = require('./isolated-project');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, collection, getDocs, addDoc,
        query, where, orderBy, limit } = require('firebase/firestore');

const ALICE = '+966500000001';
const BOB = '+966500000002';
const EVE = '+966500000009';

/** Exactly `ChatThreadModel.idFor` / `threadIdFor`: cleaned, then sorted. */
const clean = (s) => s.replace(/\D/g, '');
const threadIdFor = (a, b) => [clean(a), clean(b)].sort().join('_');
const THREAD = threadIdFor(ALICE, BOB);

let testEnv, aliceDb, eveDb, anonDb;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-chat'),
    firestore: {
      rules: fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8085,
    },
  });
  aliceDb = testEnv.authenticatedContext(ALICE).firestore();
  eveDb = testEnv.authenticatedContext(EVE).firestore();
  anonDb = testEnv.unauthenticatedContext().firestore();
});

after(async () => { if (testEnv) await testEnv.cleanup(); });

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, `chats/${THREAD}`), {
      participants: [ALICE, BOB],
      participantNames: { [ALICE]: 'Alice', [BOB]: 'Bob' },
      lastMessageText: 'PRIVATE-PREVIEW',
      lastMessageSender: ALICE,
      unread: { [ALICE]: 0, [BOB]: 1 },
      projectSummary: 'PRIVATE-SUMMARY',
    });
    await setDoc(doc(d, `chats/${THREAD}/messages/m1`), {
      senderPhone: ALICE, text: 'PRIVATE-BODY', imageUrl: '',
    });
  });
});

test('the thread id is what both front ends derive', () => {
  assert.equal(THREAD, '966500000001_966500000002');
});

describe('a participant', () => {
  test('reads the thread document', async () => {
    await assertSucceeds(getDoc(doc(aliceDb, `chats/${THREAD}`)));
  });

  test('reads the message window the app actually opens', async () => {
    // `watchRecentMessages` / `ChatRoom`'s onSnapshot, shape for shape.
    await assertSucceeds(getDocs(query(
      collection(aliceDb, `chats/${THREAD}/messages`),
      orderBy('sentAt', 'desc'), limit(100),
    )));
  });

  test('lists their own threads', async () => {
    // `fetchThreads` — the rule is checked per returned document, so this
    // passing is what proves the inbox still loads.
    await assertSucceeds(getDocs(query(
      collection(aliceDb, 'chats'),
      where('participants', 'array-contains', ALICE),
    )));
  });

  test('can probe a thread that does not exist yet', async () => {
    // `openThread` reads before it creates. Denying this breaks opening a chat.
    await assertSucceeds(getDoc(doc(aliceDb, `chats/${threadIdFor(ALICE, EVE)}`)));
  });

  test('sends into their own thread', async () => {
    await assertSucceeds(addDoc(collection(aliceDb, `chats/${THREAD}/messages`), {
      senderPhone: ALICE, text: 'hello', imageUrl: '',
    }));
  });

  test('cannot send into a thread that does not exist yet', async () => {
    // Not a regression — it is the contract. `openThread` creates the thread in
    // its own transaction and *then* sends, in both front ends, so a message
    // never arrives before the thread it belongs to. Asserted here so that a
    // future "just batch the thread and the first message together" change
    // fails loudly rather than at a user trying to start a conversation.
    await assertFails(addDoc(
      collection(aliceDb, `chats/${threadIdFor(ALICE, EVE)}/messages`),
      { senderPhone: ALICE, text: 'hello', imageUrl: '' },
    ));
  });
});

describe('a signed-out stranger', () => {
  test('cannot read the thread document', async () => {
    await assertFails(getDoc(doc(anonDb, `chats/${THREAD}`)));
  });

  test('cannot read the messages', async () => {
    await assertFails(getDocs(collection(anonDb, `chats/${THREAD}/messages`)));
  });

  test('cannot read a single message by id', async () => {
    await assertFails(getDoc(doc(anonDb, `chats/${THREAD}/messages/m1`)));
  });
});

describe('a signed-in non-participant', () => {
  test('cannot read the thread document', async () => {
    await assertFails(getDoc(doc(eveDb, `chats/${THREAD}`)));
  });

  test('cannot read the messages', async () => {
    await assertFails(getDocs(collection(eveDb, `chats/${THREAD}/messages`)));
  });

  test('cannot list somebody else\'s threads', async () => {
    // The query itself is legal; the documents it would return are not, and a
    // list fails whole rather than returning a filtered subset.
    await assertFails(getDocs(query(
      collection(eveDb, 'chats'),
      where('participants', 'array-contains', ALICE),
    )));
  });

  test('cannot post into a thread they are not in', async () => {
    // Unchanged by this fix, asserted so the read rule cannot be "fixed" later
    // by loosening the write one.
    await assertFails(addDoc(collection(eveDb, `chats/${THREAD}/messages`), {
      senderPhone: EVE, text: 'intrusion', imageUrl: '',
    }));
  });

  test('THE ONE THAT MATTERS: cannot write themselves into the thread', async () => {
    // The update rule used to check only the INCOMING participants list, so a
    // merge write naming yourself and one victim passed every clause, evicted
    // the other party, and unlocked every read above. Both orderings, and a
    // three-way list, and a plain overwrite.
    await assertFails(setDoc(doc(eveDb, `chats/${THREAD}`),
      { participants: [EVE, ALICE] }, { merge: true }));
    await assertFails(setDoc(doc(eveDb, `chats/${THREAD}`),
      { participants: [ALICE, EVE] }, { merge: true }));
    await assertFails(setDoc(doc(eveDb, `chats/${THREAD}`),
      { participants: [ALICE, BOB, EVE] }, { merge: true }));
    await assertFails(setDoc(doc(eveDb, `chats/${THREAD}`),
      { participants: [EVE, ALICE], projectSummary: '' }));
    // Still locked out afterwards.
    await assertFails(getDocs(collection(eveDb, `chats/${THREAD}/messages`)));
  });
});

describe('the thread document', () => {
  test('a participant may update it without changing who is in it', async () => {
    // `send` in both front ends merges `participants` back in on every
    // message, in whichever order the sender is — both orders must pass.
    await assertSucceeds(setDoc(doc(aliceDb, `chats/${THREAD}`),
      { participants: [ALICE, BOB], lastMessageText: 'x' }, { merge: true }));
    await assertSucceeds(setDoc(doc(aliceDb, `chats/${THREAD}`),
      { participants: [BOB, ALICE], lastMessageText: 'y' }, { merge: true }));
  });

  test('a participant cannot swap the other party out', async () => {
    await assertFails(setDoc(doc(aliceDb, `chats/${THREAD}`),
      { participants: [ALICE, EVE] }, { merge: true }));
  });
});
