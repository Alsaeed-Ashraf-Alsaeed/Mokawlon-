// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Security-rules tests for the `listings` collection.
 *
 * سوق المواد والمعدات replaces a subcollection whose rules let a create with
 * NO FIELDS AT ALL through — every check used the absence-tolerant `isString`
 * helper — and which had no moderation of any kind. So beyond the usual
 * self-approval and queue-jumping properties, this file pins the things that
 * feature could not do:
 *
 *  * nothing is published until a moderator approves it;
 *  * `price` is a number, which is the defect the whole rebuild exists to fix;
 *  * the '' enum member is ACCEPTED, because the 624 migrated listings have
 *    nothing to say about their condition and one ruleset has to govern both.
 *
 *   npm --prefix rules-tests run test:listings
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

const ADMIN = '+966559020008';
const SELLER = '+966500000001';
const STRANGER = '+966500000002';

let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: isolatedProject('mokawlon-rules-listings'),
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

/** A valid listing, exactly as the publish form writes it. */
const newListing = (overrides = {}) => ({
  ownerPhone: SELLER,
  ownerName: 'مؤسسة البناء',
  ownerImageUrl: '',
  contactPhone: '0500000001',
  title: 'أسمنت بورتلاندي مقاوم للأملاح',
  description: 'تشغيلة جديدة، تسليم من المستودع أو توصيل للموقع.',
  category: 'cement',
  offerType: 'sale',
  offerGroup: 'sale',
  condition: 'new',
  brand: 'أسمنت اليمامة',
  model: '',
  quantity: 500,
  unit: 'كيس',
  minOrder: 50,
  price: 14,
  priceUnit: 'perUnit',
  priceNegotiable: false,
  priceText: '',
  vatIncluded: true,
  region: 'منطقة الرياض',
  city: 'الرياض',
  district: 'الصناعية',
  placeTags: ['الرياض', 'منطقة الرياض'],
  locationUrl: '',
  deliveryAvailable: true,
  deliveryScope: 'city',
  images: ['a'],
  specs: {condition: 'جديد', quantity: 500},
  date: '2026-09-09 10:00:00.000000',
  expiresAt: '2026-12-08 10:00:00.000000',
  status: 'pending',
  dealStatus: 'available',
  isActive: true,
  ...overrides,
});

/** A مطلوب post: no photos, no supply answers. */
const wantedPost = (overrides = {}) => newListing({
  title: 'مطلوب حفار متوسط لمشروع بالرياض',
  category: 'excavator',
  offerType: 'wantedRent',
  offerGroup: 'wanted',
  images: [],
  price: 0,
  priceUnit: '',
  condition: '',
  deliveryScope: '',
  ...overrides,
});

/** Seeds past the rules, so update paths test in isolation. */
const seed = (id, data) => env.withSecurityRulesDisabled(
  (c) => c.firestore().doc(`listings/${id}`).set(data));

// ---------------------------------------------------------------- reads

test('a guest can read a listing', async () => {
  await seed('l1', newListing({status: 'approved'}));
  await assertSucceeds(anon().doc('listings/l1').get());
});

// ------------------------------------------------------------- creating

test('a seller may publish their own listing', async () => {
  await assertSucceeds(as(SELLER).doc('listings/c1').set(newListing()));
});

test('a listing cannot be published as somebody else', async () => {
  await assertFails(as(STRANGER).doc('listings/c2').set(newListing()));
});

test('a guest cannot publish', async () => {
  await assertFails(anon().doc('listings/c3').set(newListing()));
});

test('a listing cannot be born approved', async () => {
  await assertFails(
    as(SELLER).doc('listings/c4').set(newListing({status: 'approved'})));
});

test('a listing cannot be born with review machinery or a view count', async () => {
  for (const extra of [{views: 5}, {reviewNote: 'x'},
    {reviewedAt: '2026-01-01'}, {reviewedBy: ADMIN}]) {
    await assertFails(
      as(SELLER).doc('listings/c5').set(newListing(extra)));
  }
});

// ------------------------------------------------- the price, which is the point

test('a price as a STRING is refused', async () => {
  // The single most important assertion in this file. The feature this
  // replaces stored price as free text, which is why nothing could sort by it
  // and why "١٤ ريال" and "14" and "على السوم" were the same kind of value.
  await assertFails(
    as(SELLER).doc('listings/p1').set(newListing({price: '14'})));
});

test('a negative price is refused, and zero is allowed', async () => {
  await assertFails(
    as(SELLER).doc('listings/p2').set(newListing({price: -1})));
  // Zero is «السعر عند الطلب» — allowed, but stated.
  await assertSucceeds(
    as(SELLER).doc('listings/p3').set(newListing({price: 0, priceUnit: ''})));
});

test("the seller's own wording survives beside the number", async () => {
  await assertSucceeds(as(SELLER).doc('listings/p4').set(newListing({
    price: 500, priceText: 'من ٥٠٠ إلى ١٠٠٠ حسب الكمية',
  })));
});

// ------------------------------------------- the migrated-listing contract

test("condition '' is ALLOWED", async () => {
  // The 624 migrated listings have nothing to say about their condition. If
  // this ever fails, somebody has removed the '' member and locked every one
  // of their owners out of editing their own listing.
  await assertSucceeds(
    as(SELLER).doc('listings/m1').set(newListing({condition: ''})));
});

test('an invented condition is refused', async () => {
  await assertFails(
    as(SELLER).doc('listings/m2').set(newListing({condition: 'brand-new'})));
});

test('a migrated listing keeps its legacy slug through an edit', async () => {
  // The slug is set ONCE, by the migration, through the Admin SDK. What a
  // client must be able to do is edit such a listing without losing it — both
  // clients echo the stored value back (`existing?.legacySlug ?? ''`), so the
  // value is unchanged and the pin lets it through.
  const slug = `${SELLER}__2026-01-01 10:00:00.000000`;
  await seed('m3', newListing({legacySlug: slug}));
  await assertSucceeds(as(SELLER).doc('listings/m3').set(
    newListing({legacySlug: slug, title: 'أسمنت مقاوم، سعر جديد'})));
});

test('a client cannot claim somebody else\'s legacy slug', async () => {
  // `getListingByLegacySlug` 301s the old marketplace's 624 live links onto
  // whichever listing carries the slug. Unpinned, any seller could publish an
  // advert wearing another seller's pre-migration identity and take that
  // seller's traffic permanently.
  await assertFails(as(SELLER).doc('listings/m4').set(newListing({
    legacySlug: `${STRANGER}__2026-01-01 10:00:00.000000`,
  })));
  // Not even your own: a NEW listing has no pre-migration past to point at.
  await assertFails(as(SELLER).doc('listings/m5').set(newListing({
    legacySlug: `${SELLER}__2026-01-01 10:00:00.000000`,
  })));
  // And it cannot be grafted onto a listing that had none.
  await seed('m6', newListing({legacySlug: ''}));
  await assertFails(as(SELLER).doc('listings/m6').set(
    newListing({legacySlug: `${STRANGER}__2026-01-01 10:00:00.000000`})));
});

// ------------------------------------------------------- offer and photos

test('an offerType/offerGroup mismatch is refused', async () => {
  // Filing a sale under the 'wanted' tab would dodge that tab's photo floor.
  await assertFails(as(SELLER).doc('listings/o1').set(
    newListing({offerGroup: 'wanted', offerType: 'sale'})));
  await assertFails(as(SELLER).doc('listings/o2').set(
    newListing({offerGroup: 'sale', offerType: 'monthlyRent'})));
});

test('a sale with no photos is refused', async () => {
  await assertFails(
    as(SELLER).doc('listings/o3').set(newListing({images: []})));
});

test('a wanted post with no photos is ALLOWED', async () => {
  await assertSucceeds(as(SELLER).doc('listings/o4').set(wantedPost()));
});

test('more than ten photos is refused', async () => {
  await assertFails(as(SELLER).doc('listings/o5').set(newListing({
    images: Array.from({length: 11}, (_, i) => `img${i}`),
  })));
});

// ------------------------------------------------------------- the specs map

test('an oversized specs map is refused', async () => {
  const specs = {};
  for (let i = 0; i < 61; i++) specs[`k${i}`] = 'v';
  await assertFails(as(SELLER).doc('listings/s1').set(newListing({specs})));
});

test('a specs LIST is refused even when it is short', async () => {
  // `is map` matters: a list would pass a bare size check.
  await assertFails(
    as(SELLER).doc('listings/s2').set(newListing({specs: ['a', 'b']})));
});

test('forty-two spec entries are allowed', async () => {
  // The worst real combination — a tower crane on monthly hire — asks 42.
  // The property block's ceiling of 40 would have refused it.
  const specs = {};
  for (let i = 0; i < 42; i++) specs[`k${i}`] = 'v';
  await assertSucceeds(as(SELLER).doc('listings/s3').set(newListing({specs})));
});

// ----------------------------------------------------------------- place

test('the city is required and may not be the الكل sentinel', async () => {
  await assertFails(as(SELLER).doc('listings/g1').set(
    newListing({city: '', placeTags: ['']})));
  await assertFails(as(SELLER).doc('listings/g2').set(
    newListing({city: 'الكل', placeTags: ['الكل']})));
});

test('a listing cannot file itself under a place its city is not', async () => {
  await assertFails(as(SELLER).doc('listings/g3').set(
    newListing({city: 'الرياض', placeTags: ['جدة', 'مكة المكرمة']})));
});

test('a pin outside the Kingdom is refused, and no pin is allowed', async () => {
  await assertFails(
    as(SELLER).doc('listings/g4').set(newListing({lat: 51.5, lng: -0.12})));
  await assertSucceeds(as(SELLER).doc('listings/g5').set(newListing()));
});

// ----------------------------------------------------------------- review

test('the seller cannot approve their own listing', async () => {
  await seed('r1', newListing());
  await assertFails(as(SELLER).doc('listings/r1').update({
    status: 'approved', reviewedBy: SELLER, reviewedAt: 'x', reviewNote: '',
  }));
});

test('a moderator may decide, and only decide', async () => {
  await seed('r2', newListing());
  await assertSucceeds(as(ADMIN).doc('listings/r2').update({
    status: 'approved', reviewedBy: ADMIN,
    reviewedAt: '2026-09-09 12:00:00.000000', reviewNote: '',
  }));
  await seed('r3', newListing());
  await assertFails(as(ADMIN).doc('listings/r3').update({
    status: 'approved', reviewedBy: ADMIN, reviewedAt: 'x', reviewNote: '',
    title: 'عنوان غيّره المشرف',
  }));
});

test('a moderator must sign a decision with their own uid', async () => {
  await seed('r4', newListing());
  await assertFails(as(ADMIN).doc('listings/r4').update({
    status: 'approved', reviewedBy: SELLER, reviewedAt: 'x', reviewNote: '',
  }));
});

test('a content edit forces the listing back into review', async () => {
  await seed('r5', newListing({status: 'approved'}));
  await assertFails(as(SELLER).doc('listings/r5').update({
    title: 'عنوان جديد تماماً بعد الاعتماد',
  }));
  await assertSucceeds(as(SELLER).doc('listings/r5').update(
    newListing({title: 'عنوان جديد تماماً بعد الاعتماد', status: 'pending'})));
});

test('the seller may pause and mark sold without review', async () => {
  await seed('r6', newListing({status: 'approved'}));
  await assertSucceeds(
    as(SELLER).doc('listings/r6').update({isActive: false}));
  await assertSucceeds(
    as(SELLER).doc('listings/r6').update({dealStatus: 'sold'}));
});

test('a stranger may not pause somebody else’s listing', async () => {
  await seed('r7', newListing({status: 'approved'}));
  await assertFails(
    as(STRANGER).doc('listings/r7').update({isActive: false}));
});

// ------------------------------------------------------------------ views

test('any signed-in reader may bump views, and nothing else', async () => {
  await seed('v1', newListing({status: 'approved', views: 3}));
  await assertSucceeds(as(STRANGER).doc('listings/v1').update({views: 4}));
  await assertFails(as(STRANGER).doc('listings/v1').update({views: 2}));
  // A status the document does not already hold — writing the SAME value
  // changes no key, so `affectedKeys()` would be just ['views'] and the write
  // would be correctly allowed. The first draft of this test seeded
  // 'approved' and then "changed" it to 'approved', and passed for the wrong
  // reason.
  await assertFails(as(STRANGER).doc('listings/v1').update({
    views: 5, status: 'rejected',
  }));
});

test('ownership and the posting date cannot be rewritten', async () => {
  await seed('v2', newListing({status: 'approved'}));
  await assertFails(
    as(SELLER).doc('listings/v2').update({ownerPhone: STRANGER}));
  await assertFails(as(SELLER).doc('listings/v2').update({
    date: '2020-01-01 00:00:00.000000',
  }));
});

// ---------------------------------------------------------------- deleting

test('the seller and a moderator may delete; a stranger may not', async () => {
  await seed('d1', newListing());
  await assertFails(as(STRANGER).doc('listings/d1').delete());
  await assertSucceeds(as(SELLER).doc('listings/d1').delete());
  await seed('d2', newListing());
  await assertSucceeds(as(ADMIN).doc('listings/d2').delete());
});
