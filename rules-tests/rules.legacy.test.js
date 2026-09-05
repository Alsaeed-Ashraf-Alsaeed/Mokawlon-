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
 * Security-rules tests for `firestore.rules`, run against the Firestore
 * emulator.
 *
 * Why these exist
 * ---------------
 * Every feature added to this app in the last while shipped rule changes that
 * had never executed: new subcollections (`saved`, `savedGoods`), a
 * collection-group read for `applications`, and shape checks on a dozen new
 * fields. Rules fail in the worst possible way — a wrong one does not throw at
 * deploy, it silently returns `permission-denied` at runtime and a whole screen
 * renders empty. `firestore.rules` says so itself: a missing collection-group
 * rule has already emptied a tab of this app for every user once.
 *
 * No Dart test can catch that. These can, and they run offline.
 *
 * Run with:
 *   firebase emulators:exec --only firestore --project mokawlon-test \
 *     "npm --prefix rules-tests test"
 *
 * Note on identity: this app has no Firebase Auth, so every request really is
 * unauthenticated. The contexts below use `unauthenticatedContext()` on
 * purpose — that is production, not a simplification.
 */

const assert = require('node:assert');
const { test, before, after, beforeEach, describe } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, deleteDoc, collection, getDocs,
        collectionGroup, query, where } = require('firebase/firestore');

const PHONE = '+966500000001';
const OTHER = '+966500000002';
const DATE = '2026-08-20 10:00:00.000';

let testEnv;
/** Unauthenticated Firestore, exactly as the app talks to it. */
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

/** Writes a document bypassing rules, to set up preconditions. */
async function seed(pathStr, data) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), pathStr), data);
  });
}

const user = (over = {}) => ({
  phone: PHONE, name: 'مقاول', location: 'الرياض',
  imageUrl: '', aboutMe: '', wasCustomer: false, ...over,
});

const application = (over = {}) => ({
  contractorPhone: PHONE, contractorName: 'مقاول', contractorImageUrl: '',
  message: 'عرض', date: DATE, status: 'pending', ...over,
});

const askedService = (over = {}) => ({
  customerName: 'عميل', customerPhone: OTHER, serviceDetails: 'بناء فيلا',
  location: 'الرياض', date: DATE, ...over,
});

// ---------------------------------------------------------------- users

describe('users', () => {
  test('anyone may create and read an account', async () => {
    await assertSucceeds(setDoc(doc(db, `users/${PHONE}`), user()));
    await assertSucceeds(getDoc(doc(db, `users/${PHONE}`)));
  });

  test('isAvailable must be a boolean when present', async () => {
    await assertSucceeds(
      setDoc(doc(db, `users/${PHONE}`), user({ isAvailable: false })));
    await assertFails(
      setDoc(doc(db, `users/${PHONE}`), user({ isAvailable: 'no' })));
  });

  test('an account with no isAvailable field is still writable', async () => {
    // Every account predates the flag; requiring it would lock them all out.
    await assertSucceeds(setDoc(doc(db, `users/${PHONE}`), user()));
  });

  test('the phone on a document cannot be changed', async () => {
    await seed(`users/${PHONE}`, user());
    await assertFails(
      setDoc(doc(db, `users/${PHONE}`), user({ phone: OTHER })));
  });
});

// ------------------------------------------------------- saved shortlists

describe('saved contractors', () => {
  test('a shortlist entry keyed by a phone is accepted', async () => {
    await assertSucceeds(setDoc(
      doc(db, `users/${OTHER}/saved/${PHONE}`), { savedAt: DATE }));
  });

  test('an entry whose id is not a phone is refused', async () => {
    // The id is the contractor's phone; anything else is junk in the shortlist.
    await assertFails(setDoc(
      doc(db, `users/${OTHER}/saved/not-a-phone`), { savedAt: DATE }));
  });

  test('saving twice is idempotent, and unsaving works', async () => {
    const ref = doc(db, `users/${OTHER}/saved/${PHONE}`);
    await assertSucceeds(setDoc(ref, { savedAt: DATE }));
    await assertSucceeds(setDoc(ref, { savedAt: DATE }));
    await assertSucceeds(deleteDoc(ref));
  });
});

describe('saved goods', () => {
  test('an entry keyed by ownerPhone|date is accepted', async () => {
    // This one deliberately cannot use looksLikePhone: a listing is only
    // unique within its seller, so the id is composite.
    await assertSucceeds(setDoc(
      doc(db, `users/${OTHER}/savedGoods/${PHONE}|${DATE}`),
      { savedAt: DATE }));
  });

  test('it can be removed again', async () => {
    const ref = doc(db, `users/${OTHER}/savedGoods/${PHONE}|${DATE}`);
    await assertSucceeds(setDoc(ref, { savedAt: DATE }));
    await assertSucceeds(deleteDoc(ref));
  });
});

// ------------------------------------------------------------ ideabooks

describe('ideabooks', () => {
  const base = `users/${PHONE}/ideabooks/abc123`;

  const item = (over = {}) => ({
    photo: {
      imageUrl: 'https://x/t2_a.webp', title: 'مطبخ', note: '',
      contractorPhone: OTHER, contractorName: 'مقاول',
      contractorImageUrl: '', contractorLocation: 'الرياض',
      contractorVerified: false, trades: ['نجار'], date: DATE,
    },
    note: '', savedAt: DATE, ...over,
  });

  const book = (over = {}) => ({
    id: 'abc123', title: 'أفكاري', createdAt: DATE, updatedAt: DATE,
    items: [item()], ...over,
  });

  test('a book is accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), book()));
  });

  test('an empty book is accepted', async () => {
    // Created before anything is saved into it, by the shelf's "+" button.
    await assertSucceeds(setDoc(doc(db, base), book({ items: [] })));
  });

  test('it can be edited and deleted again', async () => {
    const ref = doc(db, base);
    await assertSucceeds(setDoc(ref, book()));
    await assertSucceeds(setDoc(ref, book({ title: 'الدور الأرضي' })));
    await assertSucceeds(deleteDoc(ref));
  });

  test('more than sixty items is refused', async () => {
    // Matches kMaxIdeabookItems. The two numbers have to move together, and
    // the cap is what keeps a book — one document read per open — clear of
    // Firestore's 1 MB ceiling.
    await assertFails(setDoc(doc(db, base), book({
      items: Array.from({ length: 61 }, () => item()),
    })));
  });

  test('a title longer than sixty characters is refused', async () => {
    await assertFails(setDoc(doc(db, base), book({ title: 'ا'.repeat(61) })));
  });

  test('a non-list in items is refused', async () => {
    await assertFails(setDoc(doc(db, base), book({ items: 'صورة' })));
  });

  test('anyone may read one, like the rest of this database', async () => {
    await seed(base, book());
    await assertSucceeds(getDoc(doc(db, base)));
  });
});

// ------------------------------------------------------- asked services

describe('asked services', () => {
  const base = `users/${OTHER}/askedServices/${DATE}`;

  test('a project with trades and a budget is accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), askedService({
      services: ['كهربائي', 'سباك'],
      budgetMin: 300000,
      budgetMax: 500000,
    })));
  });

  test('a project with neither is still accepted', async () => {
    // Uncategorised projects are legal and are the entire back catalogue.
    await assertSucceeds(setDoc(doc(db, base), askedService()));
  });

  test('more than five trades is refused', async () => {
    await assertFails(setDoc(doc(db, base), askedService({
      services: ['a', 'b', 'c', 'd', 'e', 'f'],
    })));
  });

  test('a budget above the ceiling is refused', async () => {
    await assertFails(setDoc(doc(db, base), askedService({
      budgetMax: 100000001,
    })));
  });

  test('a negative budget is refused', async () => {
    await assertFails(setDoc(doc(db, base), askedService({
      budgetMin: -1,
    })));
  });

  test('a non-numeric budget is refused', async () => {
    await assertFails(setDoc(doc(db, base), askedService({
      budgetMax: 'كثير',
    })));
  });

  test('site photos within the cap are accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), askedService({
      images: ['https://x/1.webp', 'https://x/2.webp'],
    })));
  });

  test('more than six site photos is refused', async () => {
    // Matches kMaxRequestImages. The two numbers have to move together.
    await assertFails(setDoc(doc(db, base), askedService({
      images: ['1', '2', '3', '4', '5', '6', '7'],
    })));
  });

  test('a non-list in images is refused', async () => {
    await assertFails(setDoc(doc(db, base), askedService({
      images: 'https://x/1.webp',
    })));
  });

  test('inspiration references within the cap are accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), askedService({
      inspirationImages: ['https://x/t2_a.webp', 'https://x/t2_b.webp'],
    })));
  });

  test('more than six inspiration references is refused', async () => {
    // Matches kMaxRequestImages, same as `images`.
    await assertFails(setDoc(doc(db, base), askedService({
      inspirationImages: ['1', '2', '3', '4', '5', '6', '7'],
    })));
  });

  test('site photos and references may both be present', async () => {
    // They are separate fields on purpose — the site as it is, and the look
    // that is wanted — so a request carrying both must pass.
    await assertSucceeds(setDoc(doc(db, base), askedService({
      images: ['https://x/1.webp'],
      inspirationImages: ['https://x/t2_a.webp'],
    })));
  });

  test('the collection-group read the feed depends on is allowed', async () => {
    await seed(base, askedService());
    await assertSucceeds(
      getDocs(collectionGroup(db, 'askedServices')));
  });
});

// ---------------------------------------------------------- applications

describe('applications', () => {
  const base = `users/${OTHER}/askedServices/${DATE}/applications/${PHONE}`;

  test('a full quote is accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), application({
      price: 420000, durationDays: 90, validDays: 30, materials: 'included',
    })));
  });

  test('an offer with no quote at all is accepted', async () => {
    // "price after a site visit" is a first-class answer.
    await assertSucceeds(setDoc(doc(db, base), application()));
  });

  test('a negative price is refused', async () => {
    await assertFails(setDoc(doc(db, base), application({ price: -1 })));
  });

  test('an absurd price is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), application({ price: 100000001 })));
  });

  test('a non-numeric price is refused', async () => {
    await assertFails(setDoc(doc(db, base), application({ price: '420000' })));
  });

  test('an out-of-range duration or validity is refused', async () => {
    await assertFails(
      setDoc(doc(db, base), application({ durationDays: 3651 })));
    await assertFails(
      setDoc(doc(db, base), application({ validDays: -5 })));
  });

  test('materials must be one of the three known values', async () => {
    for (const m of ['unspecified', 'included', 'excluded']) {
      await assertSucceeds(
        setDoc(doc(db, base), application({ materials: m })));
    }
    await assertFails(
      setDoc(doc(db, base), application({ materials: 'partial' })));
  });

  test('withdrawn is an accepted status', async () => {
    // Added when contractors were given a way to retract an offer.
    for (const s of ['pending', 'approved', 'rejected', 'withdrawn']) {
      await assertSucceeds(setDoc(doc(db, base), application({ status: s })));
    }
    await assertFails(
      setDoc(doc(db, base), application({ status: 'cancelled' })));
  });

  test('the id must be a phone', async () => {
    await assertFails(setDoc(
      doc(db, `users/${OTHER}/askedServices/${DATE}/applications/nope`),
      application()));
  });

  test('THE ONE THAT SILENTLY EMPTIES A SCREEN: "عروضي" can read across '
     + 'applications', async () => {
    // A collection-group query is authorised only by a rule rooted at a
    // recursive wildcard. Without `match /{path=**}/applications/{id}` this
    // fails with permission-denied and the contractor's offers screen renders
    // empty for every user — exactly the failure the rules file documents
    // having shipped once before.
    await seed(base, application({ price: 1000 }));
    await assertSucceeds(getDocs(query(
      collectionGroup(db, 'applications'),
      where('contractorPhone', '==', PHONE),
    )));
  });
});

// ------------------------------------------------------------------ goods

describe('goods', () => {
  const base = `users/${PHONE}/goods/${DATE}`;
  const good = (over = {}) => ({
    name: 'حفارة', comment: '', price: '5000', location: 'الرياض',
    imagesUrl: '', ...over,
  });

  test('isAvailable must be a boolean when present', async () => {
    await assertSucceeds(
      setDoc(doc(db, base), good({ isAvailable: false })));
    await assertFails(
      setDoc(doc(db, base), good({ isAvailable: 'sold' })));
  });

  test('a listing predating the flag is still writable', async () => {
    await assertSucceeds(setDoc(doc(db, base), good()));
  });

  test('the seller\'s own listings query is allowed', async () => {
    // "منتجاتي" is a plain subcollection read, not a collection group.
    await seed(base, good());
    await assertSucceeds(
      getDocs(collection(db, `users/${PHONE}/goods`)));
  });
});

// ------------------------------------------------------------------ plan

describe('project plan', () => {
  const base = `users/${OTHER}/askedServices/${DATE}/plan/agreement`;
  const plan = (over = {}) => ({
    contractorPhone: PHONE, contractorName: 'مقاول',
    stages: [{ id: 's1', title: 'الأساسات', amount: 1000, status: 'pending',
               note: '' }],
    acceptedByContractor: false, acceptedAt: '', createdAt: DATE,
    updatedAt: DATE, ...over,
  });

  test('a plan with the new flags is accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), plan({
      ratedByCustomer: true, ratedByContractor: false, jobRecorded: true,
    })));
  });

  test('a plan written before those flags is still accepted', async () => {
    await assertSucceeds(setDoc(doc(db, base), plan()));
  });

  test('an unbounded stage list is refused', async () => {
    const stages = [];
    for (let i = 0; i < 40; i++) {
      stages.push({ id: `s${i}`, title: 't', amount: 1, status: 'pending' });
    }
    await assertFails(setDoc(doc(db, base), plan({ stages })));
  });
});

// ------------------------------------------------------------------ chats

describe('chats', () => {
  test('a thread carrying a project label is accepted', async () => {
    await assertSucceeds(setDoc(doc(db, 'chats/a_b'), {
      participants: [PHONE, OTHER],
      participantNames: {},
      lastMessageText: '', lastMessageSender: '',
      unread: {}, projectSummary: 'بناء فيلا دورين',
    }));
  });

  test('an over-long project label is refused', async () => {
    await assertFails(setDoc(doc(db, 'chats/a_b'), {
      participants: [PHONE, OTHER],
      projectSummary: 'ا'.repeat(201),
    }));
  });

  test('a thread must have exactly two participants', async () => {
    await assertFails(setDoc(doc(db, 'chats/a_b'), {
      participants: [PHONE],
    }));
  });
});

// ---------------------------------------------------------------- reports

describe('reports', () => {
  test('a report can be filed but never read back', async () => {
    // Deliberate: this app has no auth, so a readable report collection would
    // be a world-readable list of who reported whom.
    await assertSucceeds(setDoc(doc(db, 'reports/r1'), {
      reporterPhone: OTHER, reportedPhone: PHONE, kind: 'offer',
      reason: 'spam', details: '', contentId: '', contentSummary: '',
      status: 'pending',
    }));
    await assertFails(getDoc(doc(db, 'reports/r1')));
  });

  test('offer is an accepted report kind', async () => {
    await assertSucceeds(setDoc(doc(db, 'reports/r2'), {
      reporterPhone: OTHER, reportedPhone: PHONE, kind: 'offer',
      reason: 'inappropriate', details: 'نص مسيء', contentId: PHONE,
      contentSummary: 'عرض', status: 'pending',
    }));
  });
});
