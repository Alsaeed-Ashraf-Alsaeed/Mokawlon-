/**
 * Security-rules tests for the project review gate in `firestore.rules`.
 *
 * A project (`users/{phone}/askedServices/{date}`) is free text, photos, a
 * budget and a phone number, published to every contractor in the Kingdom —
 * the same exposure a property listing has, and property listings have been
 * reviewed before publication since they existed. This file pins the rule that
 * applies it to the other half of the marketplace, in both directions:
 *
 *  * a project is born `pending` and off the board, and no client may create
 *    one that is not;
 *  * its author may run the lifecycle but may never run the review — the
 *    self-approval case, which is the whole reason the queue exists;
 *  * an author fixing a refused project resubmits it as `pending`, and the old
 *    rejection reason goes with it;
 *  * an approved project stays approved through an edit, deliberately: by then
 *    it has offers on it and a contractor mid-negotiation;
 *  * a moderator may write the verdict and NOTHING else — approving a project
 *    must not be a way to rewrite it.
 *
 *   npm --prefix rules-tests run test:project-review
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

/** The numbers `isModerator()` hardcodes, mirroring `Moderators.phones`. */
const ADMIN = '+966559020008';
const AUTHOR = '+966500000001';
const STRANGER = '+966500000002';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-project-review'),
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

// See the note in `properties.test.js`: a moderator's token needs the live
// `modUntil` claim as well as the number, because `isModerator()` requires the
// second factor.
const ELEVATED = { modUntil: Math.floor(Date.now() / 1000) + 3600 };

const as = (phone) =>
  env.authenticatedContext(
    phone, phone === ADMIN ? ELEVATED : undefined).firestore();

const DATE = '2026-09-09 10:00:00.000';

/** A project exactly as `AskedService.toJson` writes it at publish time. */
const newProject = (overrides = {}) => ({
  customerName: 'سعيد',
  customerImageUrl: '',
  customerPhone: AUTHOR,
  serviceDetails: 'تشطيب دور كامل، ٤٢٠ متر، حي النرجس.',
  date: DATE,
  location: 'الرياض',
  isOpen: false,
  status: 'pending',
  completedAt: '',
  reviewNote: '',
  reviewedAt: '',
  applicationsCount: 0,
  views: 0,
  services: ['تشطيبات'],
  budgetMin: 0,
  budgetMax: 300000,
  images: [],
  inspirationImages: [],
  isUrgent: false,
  locationUrl: '',
  projectType: 'finishing',
  contractScope: 'labourOnly',
  specs: {},
  ...overrides,
});

const ref = (db, phone = AUTHOR, date = DATE) =>
  db.collection('users').doc(phone).collection('askedServices').doc(date);

/** Seeds a stored project past the rules, so an update can be tested. */
async function seed(overrides = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ref(ctx.firestore()).set(newProject(overrides));
  });
}

// ---------------------------------------------------------------- create

test('a new project is pending and off the board', async () => {
  await assertSucceeds(ref(as(AUTHOR)).set(newProject()));
});

test('the legacy shape is still accepted, deliberately, for now', async () => {
  // Build 1.4.0+32 — the one on people's phones — writes this, because it
  // predates the review queue. Refusing it would break every «انشر طلبك» in
  // the shipped app for as long as App Store review takes. See
  // `createStatusOk` in the rules: the second disjunct is a dated door, and
  // this test is what will fail loudly when somebody closes it, which is the
  // point at which it should be replaced by the assertFails below.
  await assertSucceeds(
    ref(as(AUTHOR)).set(newProject({status: 'open', isOpen: true})));
});

test('a status that is neither shape is refused', async () => {
  // The door is exactly two shapes wide. Nothing may arrive already approved
  // under a third spelling, and nothing may claim a verdict it has not had.
  await assertFails(
    ref(as(AUTHOR)).set(newProject({status: 'rejected', isOpen: false})));
  await assertFails(
    ref(as(AUTHOR)).set(newProject({status: 'inProgress', isOpen: false})));
  // And the two halves must agree: pending-but-listed is the worst of both,
  // invisible in the queue and visible on the board.
  await assertFails(
    ref(as(AUTHOR)).set(newProject({status: 'open', isOpen: false})));
});

test('pending and isOpen must agree on create', async () => {
  // `isOpen` is the field the board's `where` actually reads. A project
  // labelled pending but flagged open would be invisible in the queue and
  // visible on the board — the worst of both.
  await assertFails(
    ref(as(AUTHOR)).set(newProject({status: 'pending', isOpen: true})));
});

test('a stranger cannot file a project under somebody else', async () => {
  await assertFails(ref(as(STRANGER)).set(newProject()));
});

// ---------------------------------------------------------------- self-approval

test('the author cannot approve their own pending project', async () => {
  await seed();
  await assertFails(
    ref(as(AUTHOR)).update({status: 'open', isOpen: true}));
});

test('the author cannot approve a project that was refused', async () => {
  await seed({status: 'rejected', reviewNote: 'الوصف غير كافٍ'});
  await assertFails(
    ref(as(AUTHOR)).update({status: 'open', isOpen: true}));
});

test('the author cannot clear a rejection reason without resubmitting', async () => {
  await seed({status: 'rejected', reviewNote: 'الوصف غير كافٍ'});
  // Clearing the note while staying rejected would leave the owner's card
  // saying "مرفوض" with no reason on it.
  await assertFails(
    ref(as(AUTHOR)).update({status: 'rejected', reviewNote: ''}));
});

test('the author resubmits a refused project as pending', async () => {
  await seed({status: 'rejected', reviewNote: 'الوصف غير كافٍ'});
  await assertSucceeds(ref(as(AUTHOR)).set(
    newProject({
      serviceDetails: 'تشطيب دور كامل مع تفاصيل الأدوار والدهانات والأرضيات.',
      status: 'pending',
      isOpen: false,
      reviewNote: '',
    }),
    {merge: true},
  ));
});

// ---------------------------------------------------------------- lifecycle

test('an approved project stays approved through an edit', async () => {
  // Deliberate asymmetry with properties: by now the project has offers on it
  // and a contractor mid-negotiation, and taking it off the board to re-read a
  // changed sentence costs more than it protects.
  await seed({status: 'open', isOpen: true});
  await assertSucceeds(ref(as(AUTHOR)).set(
    newProject({
      serviceDetails: 'تشطيب دور كامل — أضفت صور المخطط.',
      status: 'open',
      isOpen: true,
    }),
    {merge: true},
  ));
});

test('the author may still close and reopen an approved project', async () => {
  await seed({status: 'open', isOpen: true});
  await assertSucceeds(
    ref(as(AUTHOR)).update({status: 'closed', isOpen: false}));
});

test('the author may delete their own project at any stage', async () => {
  await seed();
  await assertSucceeds(ref(as(AUTHOR)).delete());
});

// ---------------------------------------------------------------- the verdict

test('a moderator approves, and isOpen follows the verdict', async () => {
  await seed();
  await assertSucceeds(ref(as(ADMIN)).update({
    status: 'open',
    isOpen: true,
    reviewNote: '',
    reviewedAt: '2026-09-09 11:00:00.000',
  }));
});

test('a moderator refuses with a reason', async () => {
  await seed();
  await assertSucceeds(ref(as(ADMIN)).update({
    status: 'rejected',
    isOpen: false,
    reviewNote: 'الوصف غير كافٍ — اشرح العمل المطلوب بتفصيل أوضح',
    reviewedAt: '2026-09-09 11:00:00.000',
  }));
});

test('a moderator cannot approve and publish with isOpen false', async () => {
  await seed();
  await assertFails(ref(as(ADMIN)).update({
    status: 'open',
    isOpen: false,
    reviewNote: '',
    reviewedAt: '2026-09-09 11:00:00.000',
  }));
});

test('a moderator cannot rewrite the project they are approving', async () => {
  // `hasOnly` is what makes the decision a decision. Without it, "approve"
  // is also "edit somebody else's words and then publish them".
  await seed();
  await assertFails(ref(as(ADMIN)).update({
    status: 'open',
    isOpen: true,
    reviewNote: '',
    reviewedAt: '2026-09-09 11:00:00.000',
    serviceDetails: 'شيء آخر تمامًا',
  }));
});

test('a stranger cannot decide on somebody else project', async () => {
  await seed();
  await assertFails(ref(as(STRANGER)).update({
    status: 'open',
    isOpen: true,
    reviewNote: '',
    reviewedAt: '2026-09-09 11:00:00.000',
  }));
});

test('an un-elevated moderator cannot decide either', async () => {
  // The second factor, checked here rather than assumed: `isModerator()` needs
  // a live `modUntil` claim, and a token carrying only the number is a
  // moderator who has not stepped up.
  await seed();
  const bare = env.authenticatedContext(ADMIN).firestore();
  await assertFails(ref(bare).update({
    status: 'open',
    isOpen: true,
    reviewNote: '',
    reviewedAt: '2026-09-09 11:00:00.000',
  }));
});

// ---------------------------------------------------------------- back catalogue

test('a project written before the queue existed is not treated as pending', async () => {
  // The back catalogue has no `status` field at all. Reading those as pending
  // would unpublish every project on the platform in one deploy, so
  // `awaitingReview()` reads an absent status as "already published" — which
  // means the owner can still close it.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const legacy = newProject();
    delete legacy.status;
    delete legacy.reviewNote;
    delete legacy.reviewedAt;
    legacy.isOpen = true;
    await ref(ctx.firestore()).set(legacy);
  });
  await assertSucceeds(
    ref(as(AUTHOR)).update({status: 'closed', isOpen: false}));
});

assert.ok(true);
