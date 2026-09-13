/**
 * Security-rules tests for `sponsoredAds` in `firestore.rules`.
 *
 * The sponsored strip sits above every feed on the home screen, which makes it
 * the only surface in this app shown to a user who did not go looking for it.
 * That is why announcements are reviewed *before* they appear rather than
 * reported afterwards — and the review is only worth anything if the database
 * refuses to let an author approve their own ad. That single property is what
 * most of this file is about.
 *
 *   npm --prefix rules-tests run test:ads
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

/** The two numbers `isModerator()` hardcodes, mirroring `Moderators.phones`. */
const ADMIN = '+966559020008';
const AUTHOR = '+966500000001';
const STRANGER = '+966500000002';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-ads'),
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

// A moderator's context now needs the second factor as well as the number.
//
// `isModerator()` in `firestore.rules` requires a live `modUntil` claim, which
// `elevateModerator` writes after checking a TOTP code — so a token carrying
// only the phone number is a moderator who has not stepped up, and the rules
// refuse it. Attached here so the existing tests keep asking what they were
// written to ask ("may a moderator do X"); the un-elevated case is tested on
// its own, by name, rather than by every test accidentally.
const ELEVATED = { modUntil: Math.floor(Date.now() / 1000) + 3600 };

const as = (phone) =>
  env.authenticatedContext(
    phone, phone === ADMIN ? ELEVATED : undefined).firestore();
const anon = () => env.unauthenticatedContext().firestore();

/** A valid ad exactly as `SponsoredAd.toJson` writes it at publish time. */
const newAd = (overrides = {}) => ({
  title: 'مقاول تشطيبات',
  details: 'تنفيذ تشطيبات فلل وشقق بالرياض بخبرة عشر سنوات وأسعار منافسة.',
  kind: 'offering',
  publisherPhone: AUTHOR,
  publisherName: 'السعيد',
  publisherImageUrl: '',
  contactPhone: '',
  location: 'الرياض',
  services: ['تشطيب'],
  price: '5000',
  images: [],
  date: '2026-08-31 10:00:00.000000',
  expiresAt: '2026-09-30 10:00:00.000000',
  status: 'pending',
  isActive: true,
  ...overrides,
});

/** Seeds a document past the rules, so update paths can be tested in isolation. */
const seed = (id, data) => env.withSecurityRulesDisabled(
  (c) => c.firestore().doc(`sponsoredAds/${id}`).set(data));

// ---------------------------------------------------------------------- reads

test('a guest can read the strip', async () => {
  await seed('a1', newAd({status: 'approved'}));
  await assertSucceeds(anon().doc('sponsoredAds/a1').get());
});

// -------------------------------------------------------------------- creating

test('an author may publish their own ad', async () => {
  await assertSucceeds(as(AUTHOR).doc('sponsoredAds/a1').set(newAd()));
});

test('an ad cannot be published as somebody else', async () => {
  await assertFails(
    as(STRANGER).doc('sponsoredAds/a1').set(newAd({publisherPhone: AUTHOR})));
});

test('a guest cannot publish', async () => {
  await assertFails(anon().doc('sponsoredAds/a1').set(newAd()));
});

test('an ad cannot be born approved', async () => {
  // The whole review step reduces to this line. Without it the panel is
  // decoration and anybody is on the home screen of every install.
  await assertFails(
    as(AUTHOR).doc('sponsoredAds/a1').set(newAd({status: 'approved'})));
});

test('an ad cannot be born with a view count or a review note', async () => {
  await assertFails(as(AUTHOR).doc('sponsoredAds/a1').set(newAd({views: 500})));
  await assertFails(
    as(AUTHOR).doc('sponsoredAds/a2').set(newAd({reviewNote: 'ok'})));
  await assertFails(
    as(AUTHOR).doc('sponsoredAds/a3').set(newAd({reviewedBy: ADMIN})));
});

test('oversized fields are refused', async () => {
  await assertFails(
    as(AUTHOR).doc('sponsoredAds/a1').set(newAd({title: 'x'.repeat(81)})));
  await assertFails(
    as(AUTHOR).doc('sponsoredAds/a2').set(newAd({details: 'x'.repeat(1501)})));
});

test('more trades or photos than the form allows are refused', async () => {
  await assertFails(as(AUTHOR).doc('sponsoredAds/a1')
    .set(newAd({services: ['a', 'b', 'c', 'd']})));
  await assertFails(as(AUTHOR).doc('sponsoredAds/a2')
    .set(newAd({images: ['1', '2', '3', '4', '5']})));
});

test('an unknown kind is refused', async () => {
  await assertFails(
    as(AUTHOR).doc('sponsoredAds/a1').set(newAd({kind: 'sponsored'})));
});

// -------------------------------------------------------------- self-approval

test('an author cannot approve their own ad', async () => {
  await seed('a1', newAd());
  await assertFails(
    as(AUTHOR).doc('sponsoredAds/a1').update({status: 'approved'}));
});

test('a stranger cannot approve an ad', async () => {
  await seed('a1', newAd());
  await assertFails(
    as(STRANGER).doc('sponsoredAds/a1').update({status: 'approved'}));
});

test('an author cannot re-approve an ad by editing it', async () => {
  // The subtle version of the same attack: publish something innocuous, wait
  // for the badge, then rewrite the text in place and stay approved.
  await seed('a1', newAd({status: 'approved'}));
  await assertFails(as(AUTHOR).doc('sponsoredAds/a1')
    .update({title: 'something else', status: 'approved'}));
});

test('an author editing an approved ad must send it back to review', async () => {
  await seed('a1', newAd({status: 'approved'}));
  await assertSucceeds(as(AUTHOR).doc('sponsoredAds/a1')
    .update({title: 'عنوان جديد', status: 'pending'}));
});

// -------------------------------------------------------------------- admins

test('an admin may approve', async () => {
  await seed('a1', newAd());
  await assertSucceeds(as(ADMIN).doc('sponsoredAds/a1').update({
    status: 'approved', reviewNote: '', reviewedAt: 'x', reviewedBy: ADMIN,
  }));
});

test('an admin signs the decision with their own uid', async () => {
  await seed('a1', newAd());
  await assertFails(as(ADMIN).doc('sponsoredAds/a1').update({
    status: 'approved', reviewNote: '', reviewedAt: 'x', reviewedBy: STRANGER,
  }));
  await assertFails(as(ADMIN).doc('sponsoredAds/a1').update({
    status: 'approved', reviewNote: '', reviewedAt: 'x',
  }));
});

test('an admin may refuse with a reason', async () => {
  await seed('a1', newAd());
  await assertSucceeds(as(ADMIN).doc('sponsoredAds/a1').update({
    status: 'rejected', reviewNote: 'صورة غير واضحة',
    reviewedAt: 'x', reviewedBy: ADMIN,
  }));
});

test('an admin cannot rewrite somebody else\'s ad', async () => {
  // A moderator who can edit an advertisement and then approve their own edit
  // is not a moderator, and the author would never know their words changed.
  await seed('a1', newAd());
  await assertFails(as(ADMIN).doc('sponsoredAds/a1')
    .update({title: 'محتوى مختلف تمامًا', status: 'approved'}));
});

test('an admin cannot reassign an ad to another account', async () => {
  await seed('a1', newAd());
  await assertFails(as(ADMIN).doc('sponsoredAds/a1')
    .update({publisherPhone: STRANGER}));
});

// --------------------------------------------------------------- the author

test('an author may pause and resume their own ad', async () => {
  await seed('a1', newAd({status: 'approved'}));
  await assertSucceeds(
    as(AUTHOR).doc('sponsoredAds/a1').update({isActive: false}));
});

test('a stranger cannot pause somebody else\'s ad', async () => {
  await seed('a1', newAd({status: 'approved'}));
  await assertFails(
    as(STRANGER).doc('sponsoredAds/a1').update({isActive: false}));
});

test('an author cannot backdate their ad to jump the queue', async () => {
  await seed('a1', newAd());
  await assertFails(as(AUTHOR).doc('sponsoredAds/a1')
    .update({date: '2020-01-01 00:00:00.000000', status: 'pending'}));
});

// ---------------------------------------------------------------- view counter

test('any signed-in reader may count one view', async () => {
  await seed('a1', newAd({status: 'approved', views: 3}));
  await assertSucceeds(
    as(STRANGER).doc('sponsoredAds/a1').update({views: 4}));
});

test('a reader cannot inflate the counter', async () => {
  await seed('a1', newAd({status: 'approved', views: 3}));
  await assertFails(as(STRANGER).doc('sponsoredAds/a1').update({views: 9999}));
});

test('the view counter cannot be used to smuggle an approval', async () => {
  // `views` is the one field a stranger may move. If that branch let anything
  // else ride along, it would be the way around every rule above.
  await seed('a1', newAd({views: 3}));
  await assertFails(as(STRANGER).doc('sponsoredAds/a1')
    .update({views: 4, status: 'approved'}));
});

test('a guest cannot count a view', async () => {
  await seed('a1', newAd({status: 'approved', views: 3}));
  await assertFails(anon().doc('sponsoredAds/a1').update({views: 4}));
});

// -------------------------------------------------------------------- deleting

test('an author may delete their own ad', async () => {
  await seed('a1', newAd());
  await assertSucceeds(as(AUTHOR).doc('sponsoredAds/a1').delete());
});

test('an admin may take an ad down', async () => {
  await seed('a1', newAd({status: 'approved'}));
  await assertSucceeds(as(ADMIN).doc('sponsoredAds/a1').delete());
});

test('a stranger cannot delete an ad', async () => {
  await seed('a1', newAd());
  await assertFails(as(STRANGER).doc('sponsoredAds/a1').delete());
});

test('the admin list matches Moderators.phones in lib/data.dart', async () => {
  // The app decides whether to draw the panel; these rules decide whether the
  // decision lands. A list that disagrees produces a button that fails.
  const dart = fs.readFileSync(
    path.resolve(__dirname, '../../mobile-app/lib/data.dart'), 'utf8');
  const rules = fs.readFileSync(
    path.resolve(__dirname, '../../firestore.rules'), 'utf8');

  // Read the `Moderators.phones` list itself rather than scanning the whole
  // file, and match any international number rather than Saudi ones only.
  // The two sides of this comparison used different shapes — `+9665…` here
  // against `+\d+` from the rules — so the first non-Saudi moderator added
  // was reported as missing from a file it was sitting in.
  const dartList = dart.match(
    /class Moderators \{[\s\S]*?phones = <String>\[([\s\S]*?)\]/);
  assert.ok(dartList, 'Moderators.phones is no longer a literal list');
  const inDart = [...dartList[1].matchAll(/'(\+\d{8,15})'/g)].map((m) => m[1]);
  const moderatorLine = rules.match(/request\.auth\.uid in \[([^\]]+)\]/);
  assert.ok(moderatorLine, 'isModerator() no longer has a literal list');
  const inRules = [...moderatorLine[1].matchAll(/'(\+\d+)'/g)].map((m) => m[1]);

  for (const phone of inRules) {
    assert.ok(inDart.includes(phone),
      `${phone} is an admin in the rules but not in lib/data.dart`);
  }
});
