/**
 * Security-rules tests for `firestore.rules` — the tightened rules that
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
const isolatedProject = require('./isolated-project');
require('firebase/compat/firestore');
const serverTimestamp = () =>
  firebaseCompat.default.firestore.FieldValue.serverTimestamp();

const OWNER = '+966500000001';
const OTHER = '+966500000002';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-auth'),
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

test('a notification is delivered under the actor\'s own session, and only the owner clears it', async () => {
  // Signed: `actorPhone` must be the caller. Every event `NotificationEvents`
  // composes carries it, so this costs the app nothing and closes the hole
  // where any account could write into every inbox in the directory.
  await assertSucceeds(
    asOther().doc(`users/${OWNER}/notifications/n1`)
      .set(notification({actorPhone: OTHER})));
  await assertFails(
    anon().doc(`users/${OWNER}/notifications/n2`).set(notification()));
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}/notifications/n3`).set(notification());
  });
  await assertFails(asOther().doc(`users/${OWNER}/notifications/n3`).delete());
  await assertSucceeds(asOwner().doc(`users/${OWNER}/notifications/n3`).delete());
});

test('THE ONE THAT MATTERS: a stranger cannot write into an inbox under no name or somebody else\'s', async () => {
  const inbox = (id) => asOther().doc(`users/${OWNER}/notifications/${id}`);
  // No actor at all — the shape a forged "system" push would take.
  await assertFails(inbox('x1').set(notification()));
  // Attributed to a third party.
  await assertFails(inbox('x2').set(notification({actorPhone: '+966500000003'})));
  // Attributed to the recipient themselves.
  await assertFails(inbox('x3').set(notification({actorPhone: OWNER})));
});

test('THE OTHER ONE THAT MATTERS: a client cannot pass itself off as the server', async () => {
  // `bySystem` is what `onNotificationCreated` reads to decide whether a row is
  // exempt from the per-actor daily push ceiling. It is only worth anything
  // because no client may write it — if one could, the ceiling would be
  // opt-out, and the account spraying inboxes is exactly the one that would
  // opt out.
  await assertFails(
    asOther().doc(`users/${OWNER}/notifications/sys1`)
      .set(notification({actorPhone: OTHER, bySystem: true})));
  // Not even set to false, and not even by the inbox's own owner: the rule is
  // on the key's presence, so there is no value a client can send.
  await assertFails(
    asOther().doc(`users/${OWNER}/notifications/sys2`)
      .set(notification({actorPhone: OTHER, bySystem: false})));
  await assertFails(
    asOwner().doc(`users/${OWNER}/notifications/sys3`)
      .set(notification({type: 'system', bySystem: true})));
});

test('the owner may write their own inbox (the welcome notice), with no actor', async () => {
  await assertSucceeds(
    asOwner().doc(`users/${OWNER}/notifications/welcome`)
      .set(notification({type: 'system'})));
});

test('the marketplace doorbell is allowed through: listingUpdate / listing', async () => {
  // `_notifyAdmins` in `listings_cubit.dart` composes this client-side when a
  // seller submits a listing, and `NotificationEvents` has carried
  // `NotificationType.listingUpdate` with `NotificationTarget.listing` since
  // the marketplace landed. Both were missing from the rules' allowlists, so
  // every one of those writes was refused — and the cubit swallows the failure
  // on purpose ("a doorbell that did not ring is not a reason to fail the
  // publish"), which is why nobody noticed the moderators were never told.
  await assertSucceeds(
    asOther().doc(`users/${OWNER}/notifications/listing1`).set(notification({
      type: 'listingUpdate',
      targetType: 'listing',
      targetId: 'abc123',
      actorPhone: OTHER,
    })));

  // The allowlists are still allowlists.
  await assertFails(
    asOther().doc(`users/${OWNER}/notifications/listing2`).set(notification({
      type: 'somethingElse', actorPhone: OTHER,
    })));
  await assertFails(
    asOther().doc(`users/${OWNER}/notifications/listing3`).set(notification({
      type: 'listingUpdate', targetType: 'somethingElse', actorPhone: OTHER,
    })));
});

test('an inbox is readable by its owner alone', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}/notifications/n1`).set(notification());
  });
  await assertSucceeds(asOwner().doc(`users/${OWNER}/notifications/n1`).get());
  await assertFails(asOther().doc(`users/${OWNER}/notifications/n1`).get());
  await assertFails(anon().doc(`users/${OWNER}/notifications/n1`).get());
  await assertFails(asOther().collection(`users/${OWNER}/notifications`).get());
});

test('shortlists, block list and ideabooks are readable by their owner alone', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    await d.doc(`users/${OWNER}/saved/${OTHER}`).set({savedAt: 'x'});
    await d.doc(`users/${OWNER}/savedGoods/a|b`).set({savedAt: 'x'});
    await d.doc(`users/${OWNER}/savedRequests/a|b`).set({savedAt: 'x'});
    await d.doc(`users/${OWNER}/savedProperties/p1`).set({savedAt: 'x'});
    await d.doc(`users/${OWNER}/blocked/${OTHER}`).set({blockedAt: 'x'});
    await d.doc(`users/${OWNER}/ideabooks/b1`).set({title: 't', items: []});
  });
  for (const sub of ['saved', 'savedGoods', 'savedRequests', 'savedProperties',
    'blocked', 'ideabooks']) {
    await assertSucceeds(asOwner().collection(`users/${OWNER}/${sub}`).get());
    await assertFails(asOther().collection(`users/${OWNER}/${sub}`).get());
    await assertFails(anon().collection(`users/${OWNER}/${sub}`).get());
  }
});

/** A request as the catalogue publishes one. */
// A project as it is actually created now: `pending` and off every board
// until an admin passes it. `firestore.rules` refuses any other status on
// create — see `project-review.test.js`, which is where that gate is proven in
// both directions. Here it is just the shape the canary below has to write.
const brief = (over = {}) => ({
  customerName: 'سعيد', customerPhone: OWNER, serviceDetails: 'ترميم حمام',
  date: '2026-09-09', location: 'الرياض', isOpen: false, status: 'pending',
  completedAt: '', reviewNote: '', reviewedAt: '',
  applicationsCount: 0, views: 0,
  services: ['سباك', 'مبلط'], budgetMin: 0, budgetMax: 0,
  images: [], inspirationImages: [], isUrgent: false, locationUrl: '',
  projectType: 'bathroom', contractScope: 'supplyAndInstall',
  specs: {bathroomCount: 2, stripToSlab: true, accessRoad: 'شارع فرعي'},
  ...over,
});

const specsOfSize = (n) => {
  const m = {};
  for (let i = 0; i < n; i++) m[`k${i}`] = i;
  return m;
};

test('THE ALLOW CANARY: a full brief writes, and a 50-entry specs map is stored',
    async () => {
  // This test matters more than the denials beside it. Firestore evaluates at
  // most 1,000 expressions per request and a rule that exceeds the budget
  // ERRORS rather than denying — which still refuses the write, so a suite of
  // denials passes just as happily against a rule that refuses everything.
  // Only an allow case can tell the two apart.
  const svc = (d) => asOwner().doc(`users/${OWNER}/askedServices/${d}`);
  await assertSucceeds(svc('2026-09-09').set(brief()));
  // The ceiling itself: kMaxProjectSpecEntries, exactly.
  await assertSucceeds(svc('2026-09-10').set(brief({specs: specsOfSize(50)})));
  // And the whole back catalogue, which names none of it.
  await assertSucceeds(svc('2026-09-11').set(brief({
    projectType: '', contractScope: '', specs: {},
  })));
  // The owner editing the brief afterwards.
  await assertSucceeds(svc('2026-09-09').update({
    specs: {bathroomCount: 3}, projectType: 'renovation',
  }));
});

test('the requests sweep is bounded, and guests can still browse', async () => {
  // These documents sit at `users/{customerPhone}/askedServices/{date}` and
  // carry `customerName` and `location`, so an UNBOUNDED collection group read
  // is a bulk export of every customer's phone, name and city. The site is
  // careful about exactly this — `requestSlugFor` is the date, never the phone
  // — so the rule was giving away what the site withholds.
  //
  // The allow cases matter as much as the denials: a guest in the app holds no
  // session at all (`_continueAsGuest` never signs in), so if this rule ever
  // starts demanding one, the requests board goes blank for every guest and
  // nothing in a suite of denials would notice.
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}/askedServices/2026-03-03`)
      .set({customerPhone: OWNER, customerName: 'عميل', serviceDetails: 'x',
        date: '2026-03-03', location: 'الرياض', isOpen: true});
  });

  // A signed-out guest still reads one request by path, and still pages the
  // board at the app's own page size.
  await assertSucceeds(
    anon().doc(`users/${OWNER}/askedServices/2026-03-03`).get());
  await assertSucceeds(
    anon().collectionGroup('askedServices').limit(15).get());
  await assertSucceeds(
    anon().collectionGroup('askedServices').limit(50).get());

  // But not the whole collection at once, and not a page past the ceiling.
  await assertFails(anon().collectionGroup('askedServices').get());
  await assertFails(
    anon().collectionGroup('askedServices').limit(500).get());
  // Signing in buys no extra reach here — the bound is on the query, not the
  // caller, so a registered scraper is held to the same page size.
  await assertFails(asOther().collectionGroup('askedServices').get());
});

test('stages are still client-writable, deliberately, for now', async () => {
  // PHASE ONE. This test exists to FAIL when somebody tightens the rule, and
  // that failure is the point — read the paragraph on `stagesShapeOk` in
  // `firestore.rules` before you delete this.
  //
  // The strict rule (0c11af5) is correct and cannot be deployed yet: the build
  // on both stores has the payment plan and writes `stages` straight from the
  // client, so enforcing it would break «بدء التنفيذ», «اعتماد الإنجاز» and
  // every payment confirmation in the field for as long as store review takes.
  // Same trap as `createStatusOk`, same treatment.
  //
  // DELETE THIS TEST, and restore `!('stages' in …)` on create and
  // `serverOwnedOnUpdate('stages')` on update, once build 33 is live on both
  // stores and the older install base has drained. Until then a contractor can
  // still mark their own work approved and paid — no worse than today, and the
  // reason the phase-two task is real rather than a nicety.
  const plan = `users/${OWNER}/askedServices/2026-03-03/plan/agreement`;
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(plan).set({
      contractorPhone: OTHER, contractorName: 'n',
      stages: [{id: 's1', title: 'دفعة', amount: 1000, status: 'pending'}],
    });
  });
  // The shipped app's write, from either party. Both still land.
  await assertSucceeds(asOwner().doc(plan).set(
    {stages: [{id: 's1', title: 'دفعة', amount: 1000, status: 'paid'}]},
    {merge: true}));
  await assertSucceeds(asOther().doc(plan).set(
    {stages: [{id: 's1', title: 'دفعة', amount: 1000, status: 'approved'}]},
    {merge: true}));
});

test('THE ONE THAT MATTERS: an offer can still be filed against a request that '
    + 'carries a brief', async () => {
  // `applyToAskedService` puts the application document and the
  // `applicationsCount` increment in ONE atomic WriteBatch. A batch is
  // all-or-nothing, so if the counter clause stops passing, this does not
  // merely freeze a number — no contractor can file an offer at all. Splitting
  // the update rule in two is exactly the change that could break it, so it is
  // asserted against a request carrying the new fields.
  const svc = `users/${OWNER}/askedServices/2026-09-09`;
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(svc).set(brief());
  });
  const db = asOther();
  const batch = db.batch();
  batch.set(db.doc(`${svc}/applications/${OTHER}`), {
    contractorPhone: OTHER, contractorName: 'مقاول', message: 'عرضي',
    status: 'pending', price: 12000,
  });
  batch.set(db.doc(svc), {applicationsCount: 1}, {merge: true});
  await assertSucceeds(batch.commit());

  // And a page view on a legacy request that has no brief at all.
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}/askedServices/2020-01-01`)
        .set({serviceDetails: 'قديم', customerName: 'ن'});
  });
  await assertSucceeds(
      asOther().doc(`users/${OWNER}/askedServices/2020-01-01`).update({views: 1}));
});

test('a brief is shape-checked: the map is a map, and it is bounded', async () => {
  const svc = (d) => asOwner().doc(`users/${OWNER}/askedServices/${d}`);
  // `size()` answers on a list too, so without `is map` a fifty-element ARRAY
  // would pass a check meant to bound a map — and reach `specs[field.key]` on
  // somebody else's screen.
  await assertFails(svc('d1').set(brief({specs: ['a', 'b']})));
  await assertFails(svc('d2').set(brief({specs: 'nonsense'})));
  await assertFails(svc('d3').set(brief({specs: specsOfSize(51)})));
  await assertFails(svc('d4').set(brief({projectType: 42})));
  await assertFails(svc('d5').set(brief({contractScope: {a: 1}})));
  await assertFails(svc('d6').set(brief({projectType: 'x'.repeat(41)})));
});

test('a stranger cannot write a brief onto somebody else\'s request', async () => {
  // The counter clause is `hasOnly(['applicationsCount','views'])`, so a
  // non-owner reaching for anything else — including the new fields — falls
  // through to the owner clause and is refused there.
  const svc = `users/${OWNER}/askedServices/2026-09-09`;
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(svc).set(brief());
  });
  await assertFails(asOther().doc(svc).update({projectType: 'moving'}));
  await assertFails(asOther().doc(svc).update({specs: {bathroomCount: 99}}));
  await assertFails(asOther().doc(svc).update({contractScope: 'labourOnly'}));
  await assertFails(asOther().doc(svc).update({serviceDetails: 'مختطف'}));
  // Nor may they smuggle one alongside a legitimate counter bump.
  await assertFails(
      asOther().doc(svc).update({views: 1, projectType: 'moving'}));
  await assertFails(anon().doc(svc).update({views: 1}));
});

test('a counter that does not exist yet cannot be born large', async () => {
  // `counterMovesForward` used to pass unconditionally when the stored
  // document lacked the field — every request written before the counters
  // existed — so one write could set a rival's applicant count to anything.
  const svc = `users/${OWNER}/askedServices/2026-01-01`;
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(svc).set({serviceDetails: 'x', customerName: 'n'});
  });
  await assertFails(asOther().doc(svc).update({applicationsCount: 999999}));
  await assertFails(asOther().doc(svc).update({views: 50}));
  // What `increment(1)` resolves to on an absent field.
  await assertSucceeds(asOther().doc(svc).update({views: 1}));
  await assertSucceeds(asOther().doc(svc).update({views: 2}));
  await assertFails(asOther().doc(svc).update({views: 4}));
});

test('a payment plan is the customer\'s and the named contractor\'s, nobody else\'s', async () => {
  const plan = `users/${OWNER}/askedServices/2026-01-01/plan/agreement`;
  const third = env.authenticatedContext('+966500000003').firestore();
  // No `stages`: they are server-owned now, written only by
  // `moveProjectStage` and `savePlanStages`.
  const body = {contractorPhone: OTHER, contractorName: 'n'};
  // A stranger cannot draft one into somebody else's project.
  await assertFails(third.doc(plan).set(body));

  // THE ONE THAT WAS OPEN: naming YOURSELF. The case above passed all along
  // because it named a third party, and `create` accepted whoever the INCOMING
  // document named — so any signed-in account could plant a payment plan on any
  // request in the platform, with a contractor the customer never hired and
  // amounts they never agreed. Requests are `allow read: if true`, so the path
  // is derived from a public page. Proven against the emulator before it was
  // closed.
  await assertFails(asOther().doc(plan).set({
    contractorPhone: OTHER,
    contractorName: 'دخيل',
  }));
  await assertFails(third.doc(plan).set({
    contractorPhone: '+966500000003', contractorName: 'دخيل',
  }));
  // The customer drafts it; the named contractor may still touch the document.
  await assertSucceeds(asOwner().doc(plan).set(body));
  await assertSucceeds(
    asOther().doc(plan).set({contractorName: 'n'}, {merge: true}));

  // A plan created WITHOUT stages is the new shape: the site and build 33
  // leave them to `savePlanStages`, so the rule must not require them.
  const fresh = `users/${OWNER}/askedServices/2026-02-02/plan/agreement`;
  await assertSucceeds(asOwner().doc(fresh).set({
    contractorPhone: OTHER, contractorName: 'n',
  }));
  // And the shape checks still hold whenever stages ARE sent.
  await assertFails(asOwner().doc(plan).set({stages: 'nope'}, {merge: true}));
  await assertFails(asOwner().doc(plan).set(
    {stages: Array.from({length: 31}, (_, i) => ({id: `s${i}`}))},
    {merge: true}));

  // Neither a stranger nor the contractor can hand the plan to a third party.
  await assertFails(third.doc(plan).set({...body, contractorPhone: '+966500000003'}));
  await assertFails(third.doc(plan).delete());
  // The contractor named on the STORED plan is who counts, not the one on the
  // incoming write.
  await assertFails(third.doc(plan).set(
    {contractorPhone: '+966500000003'}, {merge: true}));

  // THE ALLOW CANARY for server-owned stages. `serverOwnedOnUpdate` passes
  // when the field is absent from both sides OR present and equal — and every
  // client write here is a MERGE, where `request.resource.data` is the RESULT
  // of the merge, so a plan that already has stages carries them into the
  // comparison untouched.
  //
  // If that reasoning were wrong, `acceptPlan`, `markRated` and
  // `markJobRecorded` would all start failing on any plan that has stages —
  // which is every real one — and no denial test would notice, because they
  // would be failing closed. This is the case that tells the difference.
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(plan).set({
      contractorPhone: OTHER,
      contractorName: 'n',
      stages: [{id: 's1', title: 'دفعة أولى', amount: 1000, status: 'pending'}],
    });
  });
  // The contractor accepting the plan as it stands.
  await assertSucceeds(asOther().doc(plan).set(
    {acceptedByContractor: true, acceptedAt: 'd', updatedAt: 'd'},
    {merge: true}));
  // Either side recording that they have rated the other.
  await assertSucceeds(asOwner().doc(plan).set(
    {ratedByCustomer: true, updatedAt: 'd'}, {merge: true}));
  await assertSucceeds(asOther().doc(plan).set(
    {ratedByContractor: true, updatedAt: 'd'}, {merge: true}));
  // Stages are NOT asserted untouchable here — in phase one they deliberately
  // are not, and the test named "stages are still client-writable,
  // deliberately, for now" is where that lives and where it will fail when the
  // strict rule is restored.

  // READING it is the same pair. It used to be `allow read: if true`, so every
  // staged payment agreement — amounts, notes, the contractor's name — was
  // world-readable at a path derived from the public requests board, which is
  // the same derivation the create cases above exist to stop.
  await assertSucceeds(asOwner().doc(plan).get());
  await assertSucceeds(asOther().doc(plan).get());
  await assertFails(third.doc(plan).get());
  await assertFails(anon().doc(plan).get());
});

test('an account cannot rewrite its sort key, pad its trades, or stringify its role', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OWNER}`)
      .set({...account, date: '2026-01-01', wasCustomer: false, services: ['a']});
  });
  await assertFails(asOwner().doc(`users/${OWNER}`).update({date: 'zzzzzzzz'}));
  await assertFails(asOwner().doc(`users/${OWNER}`)
    .update({services: Array.from({length: 21}, (_, i) => `t${i}`)}));
  await assertFails(asOwner().doc(`users/${OWNER}`).update({wasCustomer: 'false'}));
  await assertSucceeds(asOwner().doc(`users/${OWNER}`)
    .update({services: ['a', 'b'], wasCustomer: false, date: '2026-01-01'}));
  // A legacy account that never had a `date` may write one, once.
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OTHER}`).set({...account, phone: OTHER});
  });
  await assertSucceeds(asOther().doc(`users/${OTHER}`).update({date: '2026-02-02'}));
  await assertFails(asOther().doc(`users/${OTHER}`).update({date: '2026-03-03'}));
});

test('a report is filed under the reporter\'s own session', async () => {
  const report = {
    reportedPhone: OWNER, kind: 'user', reason: 'spam', details: '',
    contentId: OWNER, contentSummary: '', status: 'pending',
  };
  await assertSucceeds(asOther().collection('reports')
    .add({...report, reporterPhone: OTHER}));
  await assertFails(asOther().collection('reports')
    .add({...report, reporterPhone: '+966500000003'}));
  await assertFails(asOther().collection('reports').add(report));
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

/*
 * The paths the site's offer form and offers list actually write. The app has
 * driven these rules for a while; the site started writing them when
 * `OfferFormLive` and `OffersList` shipped, so the boundaries it relies on are
 * pinned here rather than trusted.
 */

test('a contractor cannot file their own bid already approved', async () => {
  const svc = `users/${OWNER}/askedServices/2026-02-02`;
  // This is the whole integrity of the review gate: an approved application is
  // what `onApplicationApproved` turns into a hire record, and a hire record is
  // what entitles somebody to write a review. Self-approving here would let a
  // contractor manufacture their own entitlement to be reviewed.
  await assertFails(asOther().doc(`${svc}/applications/${OTHER}`)
    .set({contractorPhone: OTHER, message: 'm', contractorName: 'n', status: 'approved'}));
});

test('a contractor may re-quote after a rejection but not after an acceptance',
  async () => {
    const svc = `users/${OWNER}/askedServices/2026-02-03`;
    const ref = `${svc}/applications/${OTHER}`;
    const bid = {contractorPhone: OTHER, message: 'm', contractorName: 'n'};

    // Rejected -> pending is the re-quote the site's form offers, and the
    // reason the update rule is not a flat "the status may not change".
    await env.withSecurityRulesDisabled(async (c) => {
      await c.firestore().doc(ref).set({...bid, status: 'rejected'});
    });
    await assertSucceeds(asOther().doc(ref).set({...bid, status: 'pending'}, {merge: true}));

    // Approved -> pending is not. The form disables itself in this state; the
    // rule is what makes that a guarantee rather than a UI courtesy.
    await env.withSecurityRulesDisabled(async (c) => {
      await c.firestore().doc(ref).set({...bid, status: 'approved'});
    });
    await assertFails(asOther().doc(ref).set({...bid, status: 'pending'}, {merge: true}));
  });

test('a contractor may withdraw their own pending bid', async () => {
  const svc = `users/${OWNER}/askedServices/2026-02-04`;
  const ref = `${svc}/applications/${OTHER}`;
  const bid = {contractorPhone: OTHER, message: 'm', contractorName: 'n'};
  await assertSucceeds(asOther().doc(ref).set({...bid, status: 'pending'}));
  await assertSucceeds(asOther().doc(ref).set({status: 'withdrawn'}, {merge: true}));
});

test('a bid cannot carry a price outside the rules\' range', async () => {
  const svc = `users/${OWNER}/askedServices/2026-02-05`;
  const bid = {contractorPhone: OTHER, message: 'm', contractorName: 'n', status: 'pending'};
  // The site's form clamps these too, but a price is the one field on this
  // document other people make decisions with, so the database refuses as well.
  await assertFails(asOther().doc(`${svc}/applications/${OTHER}`)
    .set({...bid, price: -1}));
  await assertFails(asOther().doc(`${svc}/applications/${OTHER}`)
    .set({...bid, price: 100000001}));
  await assertFails(asOther().doc(`${svc}/applications/${OTHER}`)
    .set({...bid, durationDays: 3651}));
  await assertFails(asOther().doc(`${svc}/applications/${OTHER}`)
    .set({...bid, materials: 'sometimes'}));
  await assertSucceeds(asOther().doc(`${svc}/applications/${OTHER}`)
    .set({...bid, price: 12000, durationDays: 14, validDays: 7, materials: 'included'}));
});

test('an itemised quote writes, and its lines are bounded', async () => {
  const svc = `users/${OWNER}/askedServices/2026-02-05`;
  const bid = {
    contractorPhone: OTHER, contractorName: 'مقاول', message: 'عرضي',
    status: 'pending', price: 100000,
  };
  const at = (id) => asOther().doc(`${svc}/applications/${id}`);

  // ALLOW first — an over-large validator errors rather than denies, and a
  // suite of denials passes just as happily against a rule refusing everything.
  await assertSucceeds(at(OTHER).set({
    ...bid,
    costLabour: 45000, costMaterials: 40000, costEquipment: 12000,
    costOther: 3000, vat: 'excluded', vatRate: 15,
  }));
  // And every offer in production, which carries none of it.
  await assertSucceeds(at(OTHER).set(bid));

  await assertFails(at(OTHER).set({...bid, costLabour: -1}));
  await assertFails(at(OTHER).set({...bid, costMaterials: 100000001}));
  await assertFails(at(OTHER).set({...bid, vat: 'maybe'}));
  // 15% is the Saudi standard rate and the ceiling; a contractor cannot invent
  // a higher one and call it tax.
  await assertFails(at(OTHER).set({...bid, vat: 'excluded', vatRate: 16}));
  await assertFails(at(OTHER).set({...bid, vatRate: -1}));

  // A staged bid: the other way to offer. Twelve is the cap; thirteen is a
  // schedule rather than a bid, and the rules bound the LENGTH because they
  // cannot see inside an element at all.
  const milestone = (i) => ({
    id: `p${i}`, title: 'مرحلة', amount: 1000, durationDays: 5, note: 'وصف',
  });
  await assertSucceeds(at(OTHER).set({
    ...bid, proposedStages: [milestone(1), milestone(2)],
  }));
  await assertFails(at(OTHER).set({
    ...bid,
    proposedStages: Array.from({length: 13}, (_, i) => milestone(i)),
  }));
});

test('a negotiation may grow, and may not be edited away', async () => {
  const svc = `users/${OWNER}/askedServices/2026-02-05`;
  const ref = `${svc}/applications/${OTHER}`;
  const round = (over = {}) => ({
    by: 'contractor', kind: 'counter', price: 90000, durationDays: 0,
    note: 'أقل ما يمكنني', at: '2026-02-06 10:00:00.000000', ...over,
  });
  const bid = {
    contractorPhone: OTHER, contractorName: 'مقاول', message: 'عرضي',
    status: 'pending', price: 100000,
  };

  // ALLOW first: the canary. A validator that has run out of expressions
  // refuses everything, and a suite of denials cannot tell that apart.
  await assertSucceeds(asOther().doc(ref).set({
    ...bid, rounds: [round()], negotiation: 'countered',
  }));
  // Both sides may append — the customer counters on the contractor's offer.
  await assertSucceeds(asOwner().doc(ref).update({
    rounds: [round(), round({by: 'customer', price: 85000})],
    negotiation: 'countered',
  }));

  // A party cannot answer a counter they dislike by deleting it.
  await assertFails(asOther().doc(ref).update({rounds: [round()]}));
  await assertFails(asOther().doc(ref).update({rounds: []}));

  // Nine is more than the cap.
  await assertFails(asOther().doc(ref).update({
    rounds: Array.from({length: 9}, () => round()),
  }));
  await assertFails(asOther().doc(ref).update({negotiation: 'maybe'}));

  // A stranger is not a party to it.
  const third = env.authenticatedContext('+966500000003').firestore();
  await assertFails(third.doc(ref).update({
    rounds: [round(), round(), round()], negotiation: 'countered',
  }));

  // THE REGRESSION: a round is not a status, so the never-self-approve clause
  // is untouched. An approved application is what becomes a hire record, which
  // is what entitles someone to write a review.
  await assertFails(asOther().doc(ref).update({status: 'approved'}));

  // And once the customer has decided, the record of how they got there closes.
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(ref).set({
      ...bid, status: 'approved', rounds: [round(), round()],
      negotiation: 'agreed',
    });
  });
  await assertFails(asOther().doc(ref).update({
    rounds: [round(), round(), round()],
  }));
});

test('no client may write the hire index, whichever side they are', async () => {
  // `OffersList` accepts an offer and deliberately does NOT write this; the
  // Flutter path that used to try was removed because it could only ever be
  // refused. `onApplicationApproved` owns it.
  const hire = {contractorPhone: OTHER, serviceDates: ['2026-02-06']};
  await assertFails(asOwner().doc(`users/${OWNER}/hires/${OTHER}`).set(hire));
  await assertFails(asOther().doc(`users/${OWNER}/hires/${OTHER}`).set(hire));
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
    submittedAt: '2026-09-01 10:00:00.000000',
    status: 'pending',
  };
  await assertFails(asOther().doc(`verificationRequests/${OWNER}`).set(request));
  await assertSucceeds(asOwner().doc(`verificationRequests/${OWNER}`).set(request));
});

test('a contractor cannot author the evidence the trigger mirrors onto their request', async () => {
  // `documentMatches`, `registryOutcome` and friends are what the triage
  // screen shows a moderator as corroboration. The trigger writes them; the
  // contractor may not, on create or by a later edit that leaves `submittedAt`
  // alone (which is exactly the edit the trigger's re-scan guard ignores).
  const request = {
    contractorPhone: OWNER, contractorName: 'n', documentNumber: '1234567890',
    documentPath: 'verificationDocs/x.webp', document: 'commercialRegistration',
    submittedAt: '2026-09-01 10:00:00.000000', status: 'pending',
  };
  await assertFails(asOwner().doc(`verificationRequests/${OWNER}`)
    .set({...request, documentMatches: true, registryOutcome: 'confirmed'}));
  await assertSucceeds(asOwner().doc(`verificationRequests/${OWNER}`).set(request));
  await assertFails(asOwner().doc(`verificationRequests/${OWNER}`)
    .update({documentMatches: true, registryName: 'شركة حقيقية'}));
  await assertFails(asOwner().doc(`verificationRequests/${OWNER}`)
    .update({decidedBy: OWNER}));
  // Re-submitting the submission itself is still theirs.
  await assertSucceeds(asOwner().doc(`verificationRequests/${OWNER}`)
    .update({documentNumber: '0987654321', submittedAt: '2026-09-02 10:00:00.000000'}));
});

// ------------------------------------------------------------------- Nafath
//
// المادة الثامنة/٢ requires anyone publishing a property advertisement to be
// identified through النفاذ الوطني الموحد. The flag recording that is the one
// field here a person would most want to forge — it is a claim about who they
// are — so it is server-owned exactly like `verificationStatus`, written only
// by the Nafath callback through the Admin SDK.

test('a user cannot declare themselves Nafath-verified on create', async () => {
  await assertFails(asOwner().doc(`users/${OWNER}`)
    .set({...account, nafathVerified: true}));
});

test('nor claim a national identity on create', async () => {
  await assertFails(asOwner().doc(`users/${OWNER}`)
    .set({...account, nationalId: '1012345678'}));
});

test('nor grant either to themselves later', async () => {
  await env.withSecurityRulesDisabled((c) => c.firestore()
    .doc(`users/${OWNER}`).set({
      ...account, nafathVerified: false, nafathVerifiedAt: '', nationalId: '',
    }));
  await assertFails(asOwner().doc(`users/${OWNER}`)
    .update({nafathVerified: true}));
  await assertFails(asOwner().doc(`users/${OWNER}`)
    .update({nationalId: '1012345678'}));
});

// The guard on `nationalId` is `blankOrAbsent`, not `serverOwned`, and the
// difference is the point: `users/{phone}` is `allow read: if true`, so a
// national ID that sits there is published whoever wrote it. Server-owning it
// would have made it unforgeable and world-readable at the same time.

test('THE ONE THAT MATTERS: no value for nationalId ever lands on the public document', async () => {
  // Not "the owner cannot set it" — NOBODY can, because the document is world
  // -readable and the field is رقم الهوية.
  await assertFails(asOwner().doc(`users/${OWNER}`)
    .set({...account, nationalId: '1012345678'}));
  await env.withSecurityRulesDisabled((c) => c.firestore()
    .doc(`users/${OWNER}`).set(account));
  await assertFails(asOwner().doc(`users/${OWNER}`)
    .update({nationalId: '1012345678'}));
});

test('an empty one passes, so an account already carrying the key stays editable', async () => {
  // `request.resource.data` is the whole post-write document, so a one-field
  // `update()` presents every key the document already had. Refusing `''`
  // outright would make every such account permanently uneditable — a worse
  // bug than the one being fixed.
  await env.withSecurityRulesDisabled((c) => c.firestore()
    .doc(`users/${OWNER}`).set({...account, nationalId: ''}));
  await assertSucceeds(asOwner().doc(`users/${OWNER}`)
    .update({name: 'اسم جديد'}));
});

test('and the private subtree it belongs in is closed to its own owner', async () => {
  // Where the Nafath callback writes it instead, through the Admin SDK. No
  // screen in either front end renders an identity number, including to the
  // person it identifies, so there is nothing to open it for.
  await env.withSecurityRulesDisabled((c) => c.firestore()
    .doc(`users/${OWNER}/private/identity`).set({nationalId: '1012345678'}));
  await assertFails(asOwner().doc(`users/${OWNER}/private/identity`).get());
  await assertFails(anon().doc(`users/${OWNER}/private/identity`).get());
  await assertFails(asOwner().doc(`users/${OWNER}/private/identity`)
    .set({nationalId: '2012345678'}));
});

// ------------------------------------------------------- directory listing
//
// `read: if true` granted `list` as well as `get`, and one collection holds
// both sides of the marketplace. That made every CUSTOMER's name, city, photo
// and phone number (the document id) a bulk downloadable feed for anyone,
// signed out.

test('a guest may still read one account', async () => {
  await env.withSecurityRulesDisabled((c) => c.firestore()
    .doc(`users/${OWNER}`).set({...account, wasCustomer: true}));
  // Targeted reads stay open — this is what renders a contractor page, and
  // what resolves the other party's name in a chat.
  await assertSucceeds(anon().doc(`users/${OWNER}`).get());
});

test('THE ONE THAT MATTERS: nobody can list the customers', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    // One handle, two writes. A second `c.firestore()` on the same context
    // re-enters an app that has already been started, and the SDK refuses to
    // re-apply its settings — which surfaces as a failed-precondition that
    // looks nothing like a rules failure.
    const db = c.firestore();
    await db.doc(`users/${OWNER}`).set({...account, wasCustomer: true});
    await db.doc(`users/${OTHER}`)
      .set({phone: OTHER, name: 'y', wasCustomer: true});
  });
  const guest = anon();
  const signedIn = asOwner();
  await assertFails(guest.collection('users').get());
  await assertFails(signedIn.collection('users').get());
  await assertFails(guest.collection('users')
    .where('wasCustomer', '==', true).get());
});

test('but the contractor directory still paginates, signed out', async () => {
  // `paginateAllWorkers` and `searchWorkers` in both front ends. If this ever
  // fails, the directory goes blank for every guest at once.
  await env.withSecurityRulesDisabled(async (c) => {
    await c.firestore().doc(`users/${OTHER}`)
      .set({phone: OTHER, name: 'y', wasCustomer: false, date: '2026-01-01'});
  });
  await assertSucceeds(anon().collection('users')
    .where('wasCustomer', '==', false).orderBy('date', 'desc').limit(20).get());
});

test('an ordinary profile edit still works alongside them', async () => {
  // The guard must not make the profile uneditable. A user who cannot change
  // their own name because of an identity flag is a worse bug than the one
  // being prevented.
  await env.withSecurityRulesDisabled((c) => c.firestore()
    .doc(`users/${OWNER}`).set({
      ...account, nafathVerified: false, nafathVerifiedAt: '', nationalId: '',
    }));
  await assertSucceeds(asOwner().doc(`users/${OWNER}`)
    .update({name: 'اسم جديد'}));
});
