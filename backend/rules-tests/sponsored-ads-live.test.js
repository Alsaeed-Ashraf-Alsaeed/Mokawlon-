/**
 * Security-rules tests for `sponsoredAds` in **`firestore.rules`** — the
 * ruleset that is actually deployed today.
 *
 * `sponsored-ads.test.js` covers `firestore.rules`, the ruleset staged
 * behind the sign-in rollout. This file covers what is live today — and for
 * `sponsoredAds` the two are now equivalent, which is the point.
 *
 * The rest of `firestore.rules` still cannot tell one caller from another,
 * because builds 1-19 predate sign-in and requiring `request.auth` on the
 * collections they write would deny their writes silently. `sponsoredAds` has
 * no such back catalogue — no shipped build knows the collection exists — so it
 * is the one place the real boundary could be applied without waiting for
 * `.next`. Every rule here should therefore match its counterpart in
 * `sponsored-ads.test.js`; if the two ever disagree, one of the rulesets has
 * drifted.
 *
 *   npm --prefix rules-tests run test:ads-live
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

const AUTHOR = '+966500000001';
const ADMIN = '+966559020008';
const STRANGER = '+966500000002';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-ads-live'),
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

/**
 * `sponsoredAds` is the one collection in the deployed ruleset that checks
 * `request.auth`, so these tests are authenticated. See the header comment
 * above the auth helpers in `firestore.rules` for why it is the only one that
 * can be: the collection has no back catalogue, so requiring a session there
 * cannot deny a write from a build that predates sign-in.
 */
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

/** The author, who is who the app publishes as. */
const db = () => as(AUTHOR);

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

const seed = (id, data) => env.withSecurityRulesDisabled(
  (c) => c.firestore().doc(`sponsoredAds/${id}`).set(data));

// -------------------------------------------------------- what the app does

test('the app can publish an ad exactly as SponsoredAd.toJson writes it', async () => {
  // The single most important test in this file: if the shape the client sends
  // and the shape the rules accept disagree by one field, publishing fails at
  // the last step with nothing useful to say. This is that shape, verbatim.
  await assertSucceeds(db().doc('sponsoredAds/a1').set(newAd()));
});

test('a signed-in user can read the strip', async () => {
  // The guest case — which is the one that matters, since the strip renders
  // before any sign-in — is asserted further down alongside the writes a guest
  // must NOT be able to make.
  await seed('a1', newAd({status: 'approved'}));
  await assertSucceeds(db().doc('sponsoredAds/a1').get());
});

test('an admin decision is accepted', async () => {
  await seed('a1', newAd());
  await assertSucceeds(as(ADMIN).doc('sponsoredAds/a1').update({
    status: 'approved', reviewNote: '', reviewedAt: 'x', reviewedBy: ADMIN,
  }));
});

test('a view can be counted by any signed-in reader', async () => {
  await seed('a1', newAd({status: 'approved', views: 3}));
  await assertSucceeds(as(STRANGER).doc('sponsoredAds/a1').update({views: 4}));
});

test('an author can pause and delete their ad', async () => {
  await seed('a1', newAd({status: 'approved'}));
  await assertSucceeds(db().doc('sponsoredAds/a1').update({isActive: false}));
  await assertSucceeds(db().doc('sponsoredAds/a1').delete());
});

// ------------------------------------------------- what the rules still stop

test('an ad cannot be born approved', async () => {
  // The one real guarantee this ruleset makes, and it is worth having: it means
  // no ad reaches the home screen without a second, separate write — so a
  // client that simply publishes cannot self-promote in one step.
  await assertFails(
    db().doc('sponsoredAds/a1').set(newAd({status: 'approved'})));
});

test('an ad cannot be born with a view count or a review verdict', async () => {
  await assertFails(db().doc('sponsoredAds/a1').set(newAd({views: 500})));
  await assertFails(db().doc('sponsoredAds/a2').set(newAd({reviewNote: 'x'})));
  await assertFails(db().doc('sponsoredAds/a3').set(newAd({reviewedBy: 'x'})));
});

test('oversized fields are refused', async () => {
  await assertFails(
    db().doc('sponsoredAds/a1').set(newAd({title: 'x'.repeat(81)})));
  await assertFails(
    db().doc('sponsoredAds/a2').set(newAd({details: 'x'.repeat(1501)})));
  await assertFails(
    db().doc('sponsoredAds/a3').set(newAd({price: 'x'.repeat(41)})));
});

test('more trades or photos than the form allows are refused', async () => {
  await assertFails(db().doc('sponsoredAds/a1')
    .set(newAd({services: ['a', 'b', 'c', 'd']})));
  await assertFails(db().doc('sponsoredAds/a2')
    .set(newAd({images: ['1', '2', '3', '4', '5']})));
});

test('an unknown kind or status is refused', async () => {
  await assertFails(
    db().doc('sponsoredAds/a1').set(newAd({kind: 'barter'})));
  await seed('a2', newAd());
  await assertFails(
    as(ADMIN).doc('sponsoredAds/a2').update({status: 'featured'}));
});

test('the view counter can only step forward by one', async () => {
  await seed('a1', newAd({status: 'approved', views: 3}));
  await assertFails(as(STRANGER).doc('sponsoredAds/a1').update({views: 9999}));
  await assertFails(as(STRANGER).doc('sponsoredAds/a1').update({views: 1}));
});

// -------------------------------------------- the gap that used to be here
//
// These two operations were once *permitted* by this ruleset, and this file
// asserted that out loud rather than pretending otherwise. They are refused
// now: `sponsoredAds` checks `request.auth`, which it can do because the
// collection has no clients older than the build that created it.

test('an author cannot approve their own ad', async () => {
  // The single property the whole review step reduces to. Without it the admin
  // panel is decoration and anybody is on the home screen of every install.
  await seed('a1', newAd());
  await assertFails(db().doc('sponsoredAds/a1').update({status: 'approved'}));
});

test('a stranger cannot approve an ad', async () => {
  await seed('a1', newAd());
  await assertFails(
    as(STRANGER).doc('sponsoredAds/a1').update({status: 'approved'}));
});

test('an author cannot stay approved by editing in place', async () => {
  // Publish something innocuous, wait for the badge, swap the text.
  await seed('a1', newAd({status: 'approved'}));
  await assertFails(db().doc('sponsoredAds/a1')
    .update({title: 'something else', status: 'approved'}));
});

test('an admin cannot rewrite somebody else\'s ad', async () => {
  await seed('a1', newAd());
  await assertFails(as(ADMIN).doc('sponsoredAds/a1')
    .update({title: 'محتوى مختلف', status: 'approved'}));
});

test('a stranger cannot delete or pause somebody else\'s ad', async () => {
  await seed('a1', newAd({status: 'approved'}));
  await assertFails(as(STRANGER).doc('sponsoredAds/a1').delete());
  await assertFails(
    as(STRANGER).doc('sponsoredAds/a1').update({isActive: false}));
});

test('a guest can read the strip but cannot publish or count a view', async () => {
  // Guests are the audience — the strip renders before any sign-in — so the
  // read must stay open while every write stays shut.
  await seed('a1', newAd({status: 'approved', views: 1}));
  await assertSucceeds(anon().doc('sponsoredAds/a1').get());
  await assertFails(anon().doc('sponsoredAds/a2').set(newAd()));
  await assertFails(anon().doc('sponsoredAds/a1').update({views: 2}));
});

test('the admin list matches Moderators.phones in lib/data.dart', async () => {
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
  const line = rules.match(/request\.auth\.uid in \[([^\]]+)\]/);
  assert.ok(line, 'isModerator() no longer has a literal list');
  for (const phone of [...line[1].matchAll(/'(\+\d+)'/g)].map((m) => m[1])) {
    assert.ok(inDart.includes(phone),
      `${phone} is an admin in firestore.rules but not in lib/data.dart`);
  }
});

// ------------------------------------------------------- drift between files

test('both rulesets enforce the same field ceilings', async () => {
  // The form, `firestore.rules` and `firestore.rules` all carry these
  // numbers. A form that accepts more than the rules produces a publish that
  // fails at the last step; two rulesets that disagree produce an ad that
  // works today and stops working the day `.next` is deployed.
  const live = fs.readFileSync(
    path.resolve(__dirname, '../../firestore.rules'), 'utf8');
  const next = fs.readFileSync(
    path.resolve(__dirname, '../../firestore.rules'), 'utf8');
  const form = fs.readFileSync(
    path.resolve(__dirname, '../../mobile-app/lib/ui/pages/sponsored_ad_form_page.dart'),
    'utf8');

  const blockOf = (src) => {
    const start = src.indexOf('match /sponsoredAds/{adId}');
    assert.ok(start > 0, 'sponsoredAds block missing');
    return src.slice(start, src.indexOf('\n    }', start));
  };

  for (const [field, max] of [['title', 80], ['details', 1500],
    ['price', 40], ['contactPhone', 20]]) {
    for (const [name, src] of [['firestore.rules', blockOf(live)],
      ['firestore.rules', blockOf(next)]]) {
      assert.ok(src.includes(`isString('${field}', ${max})`),
        `${name} does not cap ${field} at ${max}`);
    }
  }

  // `location` goes through `locationOk()` rather than a bare `isString`: it
  // carries the same 60-char ceiling *and* refuses the 'الكل' filter sentinel,
  // which is a real place in no city list. Both halves are asserted, so
  // swapping the helper back for a plain `isString` fails here rather than
  // quietly reopening the hole.
  for (const [name, src] of [['firestore.rules', blockOf(live)],
    ['firestore.rules', blockOf(next)]]) {
    assert.ok(src.includes('locationOk()'),
      `${name} does not run location through locationOk()`);
  }
  const helper = live.slice(live.indexOf('function locationOk()'));
  assert.ok(helper.includes("isString('location', 60)"),
    'locationOk no longer caps location at 60');
  assert.ok(helper.includes("!= 'الكل'"),
    'locationOk no longer refuses the all-cities sentinel');

  for (const [field, max] of [['services', 3], ['images', 4]]) {
    for (const [name, src] of [['firestore.rules', blockOf(live)],
      ['firestore.rules', blockOf(next)]]) {
      assert.ok(src.includes(`isBoundedList('${field}', ${max})`),
        `${name} does not cap ${field} at ${max}`);
    }
  }

  // And the form must not let somebody type past what the rules accept.
  assert.ok(form.includes('int title = 80'), 'form title limit drifted');
  assert.ok(form.includes('int details = 1500'), 'form details limit drifted');
  assert.ok(form.includes('int price = 40'), 'form price limit drifted');
  assert.ok(form.includes('int trades = 3'), 'form trade limit drifted');
});
