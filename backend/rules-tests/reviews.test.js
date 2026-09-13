/**
 * Security-rules tests for the reviews migration, against `firestore.rules`.
 *
 * These cover the three things that only become expressible once every client
 * carries a Firebase session, and that the deployed permissive rules cannot
 * check at all:
 *
 *   1. a review may only be written by a customer who actually hired the person
 *      they are reviewing, once per project;
 *   2. the reputation aggregates the directory sorts on are server-owned, so no
 *      account can rank itself;
 *   3. the writes that legitimately cross from one user's document into
 *      another's — completing a job, bumping an offer counter, moderating
 *      reported content — still work, because an owner-only rule silently
 *      breaks all three.
 *
 * Group 3 is the reason this file is long. Each of those is a live feature that
 * a naive `isOwner(phone)` denies, and each fails invisibly: an empty screen or
 * a button that does nothing, never an error the user can report.
 *
 *   npm --prefix rules-tests run test:reviews
 */
const test = require('node:test');
const fs = require('fs');
const path = require('path');
const isolatedProject = require('./isolated-project');
const {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} = require('@firebase/rules-unit-testing');

const CUST = '+966500000001';
const WORK = '+966500000002';
const OTHER = '+966500000003';
/** Must match `Moderators.phones` in `lib/data.dart`. */
const MOD = '+966559020008';
/** An account written before `jobsDone` existed. */
const LEGACY = '+966500000007';

const PROJ = '2026-08-01 10:00:00.000';
const PROJ2 = '2026-09-15 08:00:00.000';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-reviews'),
    firestore: {
      host: '127.0.0.1',
      port: 8085,
      rules: fs.readFileSync(
        path.resolve(__dirname, '../../firestore.rules'), 'utf8'),
    },
  });
});

test.after(async () => { if (env) await env.cleanup(); });

// A moderator's context now needs the second factor as well as the number.
//
// `isModerator()` in `firestore.rules` requires a live `modUntil` claim, which
// `elevateModerator` writes after checking a TOTP code — so a token carrying
// only the phone number is a moderator who has not stepped up, and the rules
// refuse it. Attached here so the existing tests keep asking what they were
// written to ask ("may a moderator do X"); the un-elevated case is tested on
// its own, by name, rather than by every test accidentally.
const ELEVATED = { modUntil: Math.floor(Date.now() / 1000) + 3600 };

const as = (uid) =>
  env.authenticatedContext(
    uid, uid === MOD ? ELEVATED : undefined).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const account = (phone, extra = {}) => Object.assign({
  phone, name: 'اسم', location: 'الرياض', imageUrl: '', aboutMe: '',
  isAvailable: true, wasCustomer: false, stars: '0', hourlyRate: '50',
  serial: '', date: '', services: [], jobsDone: [], assessments: [],
  comments: [], goods: [], projects: [],
}, extra);

const review = (extra = {}) => Object.assign({
  raterPhone: CUST, subjectPhone: WORK, projectDate: PROJ, rate: 5,
  date: '2026-08-20 10:00:00.000', body: 'ممتاز', raterName: 'عميل',
  raterImageUrl: '', criteria: {workmanship: 5},
}, extra);

/**
 * The world as production actually holds it: a contractor with a legacy
 * `assessments` array, a hire index written by the trigger (note `serviceDates`
 * is a LIST — see `hireCovers`), and an open project with one offer on it.
 */
test.beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await db.doc(`users/${WORK}`).set(account(WORK, {
      commulativeRating: 4.5, ratingCount: 2, ratingScore: 4.2,
      assessments: [{rateAdderPhone: OTHER, date: 'legacy1', rate: 4}],
      comments: [{body: 'قديم', date: 'd', commenterName: 'n',
        commenterImageUrl: ''}],
    }));
    await db.doc(`users/${CUST}`).set(account(CUST, {wasCustomer: true}));
    await db.doc(`users/${OTHER}`).set(account(OTHER));
    await db.doc(`users/${MOD}`).set(account(MOD));

    const noJobs = account(LEGACY);
    delete noJobs.jobsDone;
    await db.doc(`users/${LEGACY}`).set(noJobs);

    await db.doc(`users/${CUST}/hires/${WORK}`).set({
      contractorPhone: WORK, serviceDate: PROJ2,
      serviceDates: [PROJ, PROJ2],
      contractorName: 'مقاول', projectSummary: 'تأسيس', hiredAt: 'd',
    });
    await db.doc(`users/${CUST}/askedServices/${PROJ}`).set({
      customerPhone: CUST, customerName: 'عميل', serviceDetails: 'x',
      date: PROJ, location: 'الرياض', isOpen: true,
      applicationsCount: 1, views: 3,
    });
    await db.doc(`users/${CUST}/askedServices/${PROJ}/applications/${WORK}`)
      .set({
        contractorPhone: WORK, contractorName: 'مقاول', contractorImageUrl: '',
        message: 'عرض', date: 'd', status: 'pending', price: 1000,
        durationDays: 10, materials: 'included', validDays: 0,
      });
    await db.doc(`users/${WORK}/goods/g1`).set({
      name: 'سلعة', phone: WORK, price: '10', comment: '', location: '',
      imagesUrl: '', isAvailable: true,
    });
  });
});

// ------------------------------------------------------------------ identity

test('a write must come from the account it belongs to', async () => {
  await assertFails(anon().doc(`users/${WORK}`).update({aboutMe: 'x'}));
  await assertSucceeds(as(WORK).doc(`users/${WORK}`).update({aboutMe: 'نبذة'}));
  await assertFails(as(CUST).doc(`users/${WORK}`).update({aboutMe: 'اختراق'}));
});

// -------------------------------------------------------------- aggregates

test('no account can write its own reputation', async () => {
  // The directory sorts on `ratingScore`. If an account could write it, the
  // ranking would be a claim rather than a measurement.
  await assertFails(as(WORK).doc(`users/${WORK}`).update({commulativeRating: 5}));
  await assertFails(as(WORK).doc(`users/${WORK}`).update({ratingScore: 99}));
  await assertFails(as(WORK).doc(`users/${WORK}`).update({ratingCount: 500}));
  await assertFails(as(WORK).doc(`users/${WORK}`).update({criteriaAvg: {workmanship: 5}}));
  // Worthless to forge on its own, but it is what a reconciliation run compares
  // against to decide whether an aggregate has gone stale.
  await assertFails(as(WORK).doc(`users/${WORK}`).update({ratingUpdatedAt: 'x'}));
});

test('the legacy arrays are frozen, but a profile edit still passes', async () => {
  // `serverOwnedOnUpdate` compares the post-write document, so a field-level
  // edit carries them through untouched and only a rewrite is refused.
  await assertSucceeds(as(WORK).doc(`users/${WORK}`).update({name: 'اسم جديد'}));
  await assertFails(as(WORK).doc(`users/${WORK}`).update({assessments: []}));
  await assertFails(as(WORK).doc(`users/${WORK}`).update({comments: []}));
});

test('signup must not assert a reputation', async () => {
  const fresh = '+966500000010';
  // `UserModel.toJson` sends `commulativeRating: null` today; the create rule
  // denies an explicit null, which is why that key has to leave `toJson`.
  await assertFails(as(fresh).doc(`users/${fresh}`)
    .set(account(fresh, {commulativeRating: null})));
  await assertSucceeds(as(fresh).doc(`users/${fresh}`).set(account(fresh)));
});

// ---------------------------------------------------------------- jobsDone

test('a completed job is recorded on the contractor by the customer', async () => {
  // A cross-user write with neither party's phone in the path. It dies on the
  // same deploy reviews would have, and for the same reason.
  await assertSucceeds(as(CUST).doc(`users/${WORK}`)
    .update({jobsDone: ['job1']}));
});

test("a contractor's FIRST completed job, on a document with no jobsDone key", async () => {
  // `recordCompletedJob` merges with `arrayUnion` precisely because older
  // accounts lack the field. Reading `resource.data.jobsDone` when it is absent
  // is an evaluation error, which denies — so without its own branch this
  // denies every contractor's first job.
  //
  // The hire is seeded because the rule now demands one: a completed job may
  // only be recorded by the customer who hired them. An account written before
  // `jobsDone` existed still has a hire the moment somebody hires it.
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${CUST}/hires/${LEGACY}`).set({
      contractorPhone: LEGACY, serviceDate: PROJ, serviceDates: [PROJ],
      contractorName: 'مقاول قديم', projectSummary: 'تأسيس', hiredAt: 'd',
    });
  });
  await assertSucceeds(as(CUST).doc(`users/${LEGACY}`)
    .update({jobsDone: ['job1']}));
});

test('only the customer who hired them can record a completed job', async () => {
  // `signedIn()` was the whole floor here, fenced only by shape — one key, a
  // list that grows by exactly one. That let ANY account append to ANY
  // contractor's «أعمال منجزة», one call at a time, and the directory sorts
  // and ranks on that number. OTHER never hired WORK, so OTHER may not.
  await assertFails(as(OTHER).doc(`users/${WORK}`)
    .update({jobsDone: ['forged']}));
  // Nor may a contractor inflate their own.
  await assertFails(as(WORK).doc(`users/${WORK}`)
    .update({jobsDone: ['self']}));
});

test('the jobsDone opening cannot be used for anything else', async () => {
  await assertFails(as(CUST).doc(`users/${WORK}`)
    .update({jobsDone: ['job1'], aboutMe: 'اختراق'}));
  await assertFails(as(CUST).doc(`users/${WORK}`).update({jobsDone: []}));
});

// ------------------------------------------------------------------- hires

test('the hire index is readable only by the two parties', async () => {
  await assertSucceeds(as(CUST).doc(`users/${CUST}/hires/${WORK}`).get());
  await assertSucceeds(as(WORK).doc(`users/${CUST}/hires/${WORK}`).get());
  await assertFails(as(OTHER).doc(`users/${CUST}/hires/${WORK}`).get());
});

test('NO client may write a hire — not even the customer who owns the subtree', async () => {
  // This is the whole reason the index moved server-side. A client-written hire
  // is a customer forging their own entitlement to review anyone, unlimited
  // times, by inventing project dates.
  await assertFails(as(CUST).doc(`users/${CUST}/hires/${OTHER}`).set({
    contractorPhone: OTHER, serviceDate: PROJ, serviceDates: [PROJ],
    hiredAt: 'd',
  }));
});

// ----------------------------------------------------------------- reviews

test('a customer who hired them may review, once per project', async () => {
  await assertSucceeds(as(CUST)
    .doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).set(review()));
  // A second review of the same project is an update of an existing id.
  await assertFails(as(CUST)
    .doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).set(review({rate: 1})));
  // Re-hiring for a different project re-opens the right.
  await assertSucceeds(as(CUST)
    .doc(`users/${WORK}/reviews/${CUST}|${PROJ2}`)
    .set(review({projectDate: PROJ2})));
});

test('somebody who never hired them cannot review', async () => {
  await assertFails(as(OTHER)
    .doc(`users/${WORK}/reviews/${OTHER}|${PROJ}`)
    .set(review({raterPhone: OTHER})));
});

test('a review cannot be filed under another person\'s name', async () => {
  await assertFails(as(CUST)
    .doc(`users/${WORK}/reviews/${OTHER}|${PROJ}`)
    .set(review({raterPhone: OTHER})));
});

test('a review cannot name a project the hire does not cover', async () => {
  await assertFails(as(CUST)
    .doc(`users/${WORK}/reviews/${CUST}|2099-01-01`)
    .set(review({projectDate: '2099-01-01'})));
});

test('nobody reviews themselves, and nobody writes their own praise', async () => {
  await assertFails(as(WORK)
    .doc(`users/${WORK}/reviews/${WORK}|${PROJ}`)
    .set(review({raterPhone: WORK})));
  // The right of reply belongs to the reviewed party, so a reviewer may not
  // pre-fill it with words they never said.
  await assertFails(as(CUST)
    .doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).set(review({reply: 'شكرا'})));
});

test('a rating outside one to five is refused', async () => {
  await assertFails(as(CUST)
    .doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).set(review({rate: 0})));
  await assertFails(as(CUST)
    .doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).set(review({rate: 6})));
});

test('reviews stay world-readable', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
      .set(review());
  });
  await assertSucceeds(anon().doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).get());
});

// ---------------------------------------------------------- right of reply

test('the reviewed contractor answers once, and only the reply', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
      .set(review());
  });
  await assertSucceeds(as(WORK).doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
    .update({reply: 'شكرًا', replyDate: 'd'}));
  // Singular: a right of reply, not a comment section.
  await assertFails(as(WORK).doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
    .update({reply: 'مرة أخرى', replyDate: 'd'}));
});

test('a reply cannot smuggle an edit to the review itself', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
      .set(review());
  });
  await assertFails(as(WORK).doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
    .update({reply: 'ر', replyDate: 'd', body: 'سيء'}));
});

test('a review is permanent — for its author, its subject and a moderator', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
      .set(review());
  });
  // The author cannot rewrite history either.
  await assertFails(as(CUST).doc(`users/${WORK}/reviews/${CUST}|${PROJ}`)
    .update({body: 'غيرت رأيي'}));
  await assertFails(as(WORK).doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).delete());
  await assertFails(as(CUST).doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).delete());
  // Moderation goes through the Admin SDK, where the reports queue ends up.
  await assertFails(as(MOD).doc(`users/${WORK}/reviews/${CUST}|${PROJ}`).delete());
});

// -------------------------------------------------------- offers and counters

test('filing an offer and bumping the counter is one atomic batch', async () => {
  // `applyToAskedService` writes both in a single `WriteBatch`. A batch is
  // all-or-nothing, so an owner-only rule on the parent does not merely drop
  // the counter — no contractor can file an offer at all.
  const db = as(OTHER);
  const batch = db.batch();
  batch.set(db.doc(`users/${CUST}/askedServices/${PROJ}/applications/${OTHER}`), {
    contractorPhone: OTHER, contractorName: 'مقاول٢', contractorImageUrl: '',
    message: 'عرضي', date: 'd', status: 'pending', price: 900,
    durationDays: 8, materials: 'included', validDays: 0,
  });
  batch.set(db.doc(`users/${CUST}/askedServices/${PROJ}`),
    {applicationsCount: 1 + 1}, {merge: true});
  await assertSucceeds(batch.commit());
});

test('a viewer bumps views but cannot touch the request itself', async () => {
  await assertSucceeds(as(OTHER).doc(`users/${CUST}/askedServices/${PROJ}`)
    .set({views: 4}, {merge: true}));
  await assertFails(as(OTHER).doc(`users/${CUST}/askedServices/${PROJ}`)
    .set({serviceDetails: 'اختراق'}, {merge: true}));
});

test('only the project owner approves an offer', async () => {
  const app = `users/${CUST}/askedServices/${PROJ}/applications/${WORK}`;
  // Otherwise a contractor approves themselves, which manufactures a hire
  // record, which manufactures an entitlement to a review.
  await assertFails(as(WORK).doc(app).set({status: 'approved'}, {merge: true}));
  await assertSucceeds(as(WORK).doc(app).set({status: 'withdrawn'}, {merge: true}));
  await assertSucceeds(as(CUST).doc(app).set({status: 'approved'}, {merge: true}));
  // And cannot be walked back by the contractor once accepted.
  await assertFails(as(WORK).doc(app).set({status: 'pending'}, {merge: true}));
});

test('a customer cannot file an offer on a contractor\'s behalf', async () => {
  // The whole review gate hangs off this one clause. When `allow create` also
  // admitted `isOwner(phone)`, the request owner could invent an offer from
  // any contractor in the directory, approve their own invention, and let
  // `onApplicationApproved` write the `hires` record that entitles them to
  // review that contractor — permanently, and once per date they made up.
  // `hires` is `allow write: if false` to stop exactly this; the route ran
  // around it through the trigger.
  // Changed from a number that also appears in the production reports
// collection. The shape is synthetic and it was almost certainly invented,
// but "almost certainly" is not the standard for a number in a public
// repository, and the cost of picking a different one is nil.
const victim = '+966500000098';
  const forged = `users/${CUST}/askedServices/${PROJ}/applications/${victim}`;
  await assertFails(as(CUST).doc(forged).set({
    contractorPhone: victim, contractorName: 'ضحية', contractorImageUrl: '',
    message: 'عرض ملفق', date: 'd', status: 'pending', price: 1000,
    durationDays: 10, materials: 'included', validDays: 0,
  }));
  // And the contractor named in the path still files their own, as before.
  await assertSucceeds(as(victim).doc(forged).set({
    contractorPhone: victim, contractorName: 'مقاول', contractorImageUrl: '',
    message: 'عرضي', date: 'd', status: 'pending', price: 1000,
    durationDays: 10, materials: 'included', validDays: 0,
  }));
});

test('either side may arrange the site visit', async () => {
  const app = `users/${CUST}/askedServices/${PROJ}/applications/${WORK}`;
  await assertSucceeds(as(WORK).doc(app).set({
    visitAt: '2026-09-01T10:00:00.000', visitStatus: 'proposed',
    visitProposedBy: WORK,
  }, {merge: true}));
  await assertSucceeds(as(CUST).doc(app)
    .set({visitStatus: 'confirmed'}, {merge: true}));
  await assertFails(as(CUST).doc(app)
    .set({visitStatus: 'teleported'}, {merge: true}));
});

// -------------------------------------------------------------- moderation

test('a moderator can still remove reported content', async () => {
  // `APP_STORE_REVIEW_NOTES.md` commits to removing offending content within
  // 24 hours, and this is the only in-app path that does it.
  await assertSucceeds(as(MOD).doc(`users/${CUST}/askedServices/${PROJ}`).delete());
  await assertSucceeds(as(MOD).doc(`users/${WORK}/goods/g1`).delete());
  await assertFails(as(OTHER).doc(`users/${WORK}/goods/g1`).delete());
});

// -------------------------------------------------------------------- misc

test('the response-time counters survive, being self-writes', async () => {
  await assertSucceeds(as(WORK).doc(`users/${WORK}`)
    .update({quoteResponses: 4, quoteResponseMinutes: 300}));
  await assertFails(as(WORK).doc(`users/${WORK}`)
    .update({quoteResponses: 99999999}));
});

test('a device token belongs to the phone it is filed under', async () => {
  await assertSucceeds(as(WORK).doc(`users/${WORK}/fcmTokens/t1`)
    .set({token: 'abc', platform: 'android'}));
  await assertFails(as(OTHER).doc(`users/${WORK}/fcmTokens/t2`)
    .set({token: 'abc', platform: 'android'}));
});

test('the OTP pepper is invisible and the version gate is not', async () => {
  await assertFails(as(WORK).doc('serverConfig/otp').get());
  // Every client must be able to learn it is too old, including one this file
  // otherwise denies outright.
  await assertSucceeds(anon().doc('config/appVersion').get());
});
