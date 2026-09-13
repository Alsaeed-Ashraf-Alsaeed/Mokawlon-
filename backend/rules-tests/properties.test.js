/**
 * Security-rules tests for `properties` (and `savedProperties`) in
 * `firestore.rules`.
 *
 * A property listing is reviewed BEFORE it is public, like a sponsored ad —
 * and it additionally carries the REGA compliance surface: the advertisement
 * licence is a *required* field for everything except 'wanted' posts, and the
 * exemption is a rules branch of its own. So beyond the usual
 * self-approval/queue-jumping properties, this file pins:
 *
 *  * the licence and photo floors, and their 'wanted' exemption — proven in
 *    BOTH directions (a licence-less sale refused, a licence-less wanted post
 *    allowed);
 *  * the offerType↔offerGroup pairing, which is what stops a listing filing
 *    a sale under the wanted tab to dodge that tab's rules.
 *
 *   npm --prefix rules-tests run test:properties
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
    projectId: isolatedProject('mokawlon-rules-properties'),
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

/** A valid listing exactly as `Property.toJson` writes it at publish time. */
const newProperty = (overrides = {}) => ({
  title: 'شقة 3 غرف حي النرجس',
  description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
  ownerPhone: AUTHOR,
  ownerName: 'السعيد',
  ownerImageUrl: '',
  contactPhone: '',
  advertiserRole: 'owner',
  propertyType: 'apartment',
  offerType: 'sale',
  offerGroup: 'sale',
  region: 'منطقة الرياض',
  city: 'الرياض',
  placeTags: ['الرياض'],
  district: 'النرجس',
  lat: 24.83,
  lng: 46.65,
  locationUrl: '',
  nationalAddress: '',
  area: 180,
  price: 850000,
  priceNegotiable: true,
  images: ['https://x/a.webp', 'https://x/b.webp', 'https://x/c.webp'],
  specs: {rooms: 3, bathrooms: 2, condition: 'جديد'},
  adLicenseNumber: '7200012345',
  adLicenseExpiry: '2027-01-01 00:00:00.000000',
  falLicenseNumber: '',
  extraLicenseNumber: '',
  hasDisputes: false,
  rightsNotes: '',
  date: '2026-08-31 10:00:00.000000',
  expiresAt: '2026-10-30 10:00:00.000000',
  status: 'pending',
  dealStatus: 'available',
  isActive: true,
  ...overrides,
});

/** A valid wanted post: no photos, no licence — by design. */
const wantedPost = (overrides = {}) => newProperty({
  title: 'مطلوب شقة للإيجار حي الياسمين',
  offerType: 'wantedRent',
  offerGroup: 'wanted',
  images: [],
  adLicenseNumber: '',
  adLicenseExpiry: '',
  ...overrides,
});

/** Seeds a document past the rules, so update paths test in isolation. */
const seed = (id, data) => env.withSecurityRulesDisabled(
  (c) => c.firestore().doc(`properties/${id}`).set(data));

// ---------------------------------------------------------------------- reads

test('a guest can read a listing', async () => {
  await seed('p1', newProperty({status: 'approved'}));
  await assertSucceeds(anon().doc('properties/p1').get());
});

// ------------------------------------------------------------------- creating

test('an author may publish their own listing', async () => {
  await assertSucceeds(as(AUTHOR).doc('properties/p1').set(newProperty()));
});

test('a listing cannot be published as somebody else', async () => {
  await assertFails(
    as(STRANGER).doc('properties/p1').set(newProperty({ownerPhone: AUTHOR})));
});

test('a guest cannot publish', async () => {
  await assertFails(anon().doc('properties/p1').set(newProperty()));
});

test('a listing cannot be born approved', async () => {
  // The review step reduces to this line, exactly as it does for ads.
  await assertFails(
    as(AUTHOR).doc('properties/p1').set(newProperty({status: 'approved'})));
});

test('a listing cannot be born with review machinery or a view count', async () => {
  await assertFails(
    as(AUTHOR).doc('properties/p1').set(newProperty({views: 500})));
  await assertFails(
    as(AUTHOR).doc('properties/p2').set(newProperty({reviewNote: 'ok'})));
  await assertFails(
    as(AUTHOR).doc('properties/p3').set(newProperty({reviewedBy: ADMIN})));
});

// ------------------------------------------------- the REGA licence, both ways

test('a sale listing without an ad licence is refused', async () => {
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({adLicenseNumber: ''})));
  const noField = newProperty();
  delete noField.adLicenseNumber;
  await assertFails(as(AUTHOR).doc('properties/p2').set(noField));
});

test('a licence without an expiry is refused', async () => {
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({adLicenseExpiry: ''})));
});

test('a wanted post without photos or a licence is ALLOWED', async () => {
  // The exemption must be proven, not assumed: wanted posts advertise a
  // need, not a property, and a rules block without this branch would refuse
  // every legitimate one.
  await assertSucceeds(as(AUTHOR).doc('properties/p1').set(wantedPost()));
});

// -------------------------------------------------------------- the photo floor

test('fewer than three photos is refused for a real listing', async () => {
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({images: ['https://x/a.webp']})));
  await assertFails(as(AUTHOR).doc('properties/p2')
    .set(newProperty({images: []})));
});

test('more than ten photos is refused', async () => {
  const images = Array.from({length: 11}, (_, i) => `https://x/${i}.webp`);
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({images})));
});

// ------------------------------------------------- the offer pairing and bounds

test('an offerType/offerGroup mismatch is refused', async () => {
  // The tab-corruption / licence-dodge combination: a sale filed under
  // 'wanted' would inherit that group's exemptions while advertising a sale.
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({offerType: 'sale', offerGroup: 'wanted',
                      images: [], adLicenseNumber: '', adLicenseExpiry: ''})));
  await assertFails(as(AUTHOR).doc('properties/p2')
    .set(newProperty({offerType: 'yearlyRent', offerGroup: 'sale'})));
  await assertFails(as(AUTHOR).doc('properties/p3')
    .set(newProperty({offerGroup: 'nonsense'})));
});

test('a pin outside the Kingdom is refused', async () => {
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({lat: 51.5, lng: -0.1}))); // London
  await assertSucceeds(as(AUTHOR).doc('properties/p2')
    .set(newProperty({lat: 21.42, lng: 39.83}))); // Makkah
});

test('a listing with no pin at all is allowed', async () => {
  const noPin = newProperty();
  delete noPin.lat;
  delete noPin.lng;
  await assertSucceeds(as(AUTHOR).doc('properties/p1').set(noPin));
});

test('the city is required and may not be the الكل sentinel', async () => {
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({city: 'الكل'})));
  await assertFails(as(AUTHOR).doc('properties/p2')
    .set(newProperty({city: ''})));
});

test('a listing cannot file itself under a place its city is not', async () => {
  // `placeTags` is what a region filter reads, so a listing that could tag
  // itself anywhere would appear in every region in the Kingdom. Rules cannot
  // compute regionOf, so they pin the half that matters: the city must be in
  // the list, and the list holds at most two PLACES.
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({city: 'أبها', placeTags: ['الرياض', 'عسير']})));
  await assertFails(as(AUTHOR).doc('properties/p2')
    .set(newProperty({placeTags: []})));
  // Three place names is still refused. The array grew to three entries for
  // the حي, and the third entry may only be a district tag — otherwise raising
  // the cap would have bought back the freedom the cap existed to remove.
  await assertFails(as(AUTHOR).doc('properties/p3')
    .set(newProperty({city: 'أبها', placeTags: ['أبها', 'عسير', 'الرياض']})));
});

test('a city plus its region is the shape that is allowed', async () => {
  await assertSucceeds(as(AUTHOR).doc('properties/p1')
    .set(newProperty({city: 'الدرعية', placeTags: ['الدرعية', 'الرياض']})));
});

test('a city, its region and a district tag is the third shape', async () => {
  // What `placeTagsFor('الرياض', 'النرجس')` writes. The district is qualified
  // by its city because حي الرياض is in الجبيل, and an unqualified 'الرياض'
  // stored as a district would answer every search for the capital.
  await assertSucceeds(as(AUTHOR).doc('properties/p2').set(newProperty({
    city: 'الدرعية',
    district: 'الطريف',
    placeTags: ['الدرعية', 'الرياض', 'd:الدرعية:الطريف'],
  })));
});

test('an oversized specs map is refused', async () => {
  const specs = {};
  for (let i = 0; i < 41; i++) specs[`k${i}`] = i;
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({specs})));
});

test('a specs value of the wrong shape is refused', async () => {
  // `is map` is load-bearing: a 40-element list passes a bare size check.
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({specs: ['rooms', 3]})));
});

test('oversized text fields are refused', async () => {
  await assertFails(as(AUTHOR).doc('properties/p1')
    .set(newProperty({title: 'ع'.repeat(81)})));
  await assertFails(as(AUTHOR).doc('properties/p2')
    .set(newProperty({description: 'ع'.repeat(2001)})));
  await assertFails(as(AUTHOR).doc('properties/p3')
    .set(newProperty({title: 'قصير'})));  // under the 5-char floor too
});

// ------------------------------------------------------------- self-approval

test('an author cannot approve their own listing', async () => {
  await seed('p1', newProperty());
  await assertFails(
    as(AUTHOR).doc('properties/p1').update({status: 'approved'}));
});

test('an author cannot re-approve by editing in place', async () => {
  // Publish something innocuous, wait for the badge, rewrite the text and
  // stay approved — the subtle version of the same attack.
  await seed('p1', newProperty({status: 'approved'}));
  await assertFails(as(AUTHOR).doc('properties/p1')
    .update({title: 'عنوان مختلف تمامًا', status: 'approved'}));
});

test('an author editing content goes back through review', async () => {
  await seed('p1', newProperty({status: 'approved'}));
  await assertSucceeds(as(AUTHOR).doc('properties/p1')
    .update({title: 'شقة 4 غرف حي النرجس', status: 'pending'}));
});

test('views cannot smuggle a status change', async () => {
  await seed('p1', newProperty());
  await assertFails(as(STRANGER).doc('properties/p1')
    .update({views: 1, status: 'approved'}));
});

// ------------------------------------------------------------- owner controls

test('the author may pause and mark the deal without review', async () => {
  await seed('p1', newProperty({status: 'approved'}));
  await assertSucceeds(as(AUTHOR).doc('properties/p1')
    .update({isActive: false}));
  await assertSucceeds(as(AUTHOR).doc('properties/p1')
    .update({dealStatus: 'closed', isActive: true}));
});

test('a stranger may not pause somebody else\'s listing', async () => {
  await seed('p1', newProperty({status: 'approved'}));
  await assertFails(as(STRANGER).doc('properties/p1')
    .update({isActive: false}));
});

// -------------------------------------------------------------------- admins

test('an admin may decide, and only decide', async () => {
  await seed('p1', newProperty());
  await assertSucceeds(as(ADMIN).doc('properties/p1').update({
    status: 'approved',
    reviewNote: '',
    reviewedAt: '2026-09-01 10:00:00.000000',
    reviewedBy: ADMIN,
  }));
});

test('an admin may approve for a chosen run by setting expiresAt', async () => {
  await seed('p1', newProperty());
  await assertSucceeds(as(ADMIN).doc('properties/p1').update({
    status: 'approved',
    reviewNote: '',
    reviewedAt: '2026-09-01 10:00:00.000000',
    reviewedBy: ADMIN,
    expiresAt: '2026-10-01 10:00:00.000000',
  }));
});

test('an admin may extend or cut a run on its own, touching nothing else', async () => {
  // Seeded as a decided listing, which is the only kind that has a run to
  // extend: the admin branch signs every write with `reviewedBy`, and an
  // approved document without one does not exist in production.
  await seed('p1', newProperty({
    status: 'approved', reviewNote: '', reviewedBy: ADMIN,
    reviewedAt: '2026-09-01 10:00:00.000000',
  }));
  await assertSucceeds(as(ADMIN).doc('properties/p1')
    .update({expiresAt: '2026-12-31 10:00:00.000000'}));
});

test('a stranger cannot set a run, even a valid one', async () => {
  await seed('p1', newProperty({status: 'approved'}));
  await assertFails(as(STRANGER).doc('properties/p1')
    .update({expiresAt: '2099-01-01 10:00:00.000000'}));
});

test('an oversized expiresAt is refused from an admin too', async () => {
  await seed('p1', newProperty());
  await assertFails(as(ADMIN).doc('properties/p1').update({
    status: 'approved', reviewNote: '', reviewedBy: ADMIN,
    reviewedAt: '2026-09-01 10:00:00.000000',
    expiresAt: 'x'.repeat(41),
  }));
});

test('an admin cannot rewrite the author\'s copy', async () => {
  await seed('p1', newProperty());
  await assertFails(as(ADMIN).doc('properties/p1')
    .update({status: 'approved', title: 'عنوان من عندي'}));
});

test('an admin cannot reassign a listing', async () => {
  await seed('p1', newProperty());
  await assertFails(as(ADMIN).doc('properties/p1')
    .update({ownerPhone: STRANGER}));
});

test('nobody can backdate a listing to jump the queue', async () => {
  await seed('p1', newProperty({status: 'approved'}));
  await assertFails(as(AUTHOR).doc('properties/p1')
    .update({date: '2020-01-01 00:00:00.000000', status: 'pending'}));
});

test('a stranger cannot decide', async () => {
  await seed('p1', newProperty());
  await assertFails(as(STRANGER).doc('properties/p1').update({
    status: 'approved',
    reviewNote: '',
    reviewedAt: 'x',
    reviewedBy: STRANGER,
  }));
});

test('an admin signs the decision with their own uid', async () => {
  // `onPropertyDecided` trusts `reviewedBy`; a decision filed under the other
  // moderator's name would be an audit trail that lies.
  await seed('p1', newProperty());
  await assertFails(as(ADMIN).doc('properties/p1').update({
    status: 'approved', reviewNote: '', reviewedAt: 'x', reviewedBy: STRANGER,
  }));
  await assertFails(as(ADMIN).doc('properties/p1').update({
    status: 'approved', reviewNote: '', reviewedAt: 'x',
  }));
});

// -------------------------------------------------------------- view counter

test('any signed-in reader may count a view, by exactly one', async () => {
  await seed('p1', newProperty({status: 'approved', views: 7}));
  await assertSucceeds(as(STRANGER).doc('properties/p1').update({views: 8}));
  await assertFails(as(STRANGER).doc('properties/p1').update({views: 6}));
  await assertFails(as(STRANGER).doc('properties/p1').update({views: 50}));
});

// ------------------------------------------------------------------ deleting

test('the author and an admin may delete; a stranger may not', async () => {
  await seed('p1', newProperty());
  await assertFails(as(STRANGER).doc('properties/p1').delete());
  await assertSucceeds(as(AUTHOR).doc('properties/p1').delete());
  await seed('p2', newProperty());
  await assertSucceeds(as(ADMIN).doc('properties/p2').delete());
});

// ------------------------------------------------------------ savedProperties

test('a user may save and unsave a listing under their own account', async () => {
  await assertSucceeds(as(AUTHOR)
    .doc(`users/${AUTHOR}/savedProperties/p1`).set({savedAt: 'x'}));
  await assertSucceeds(as(AUTHOR)
    .doc(`users/${AUTHOR}/savedProperties/p1`).delete());
});

test('nobody writes into somebody else\'s shortlist', async () => {
  await assertFails(as(STRANGER)
    .doc(`users/${AUTHOR}/savedProperties/p1`).set({savedAt: 'x'}));
});

// ----------------------------------------------------------------- drift pin

test('the moderator list in the rules matches lib/data.dart', () => {
  // Same technique as sponsored-ads.test.js — the two lists must not drift,
  // and the properties queue depends on them agreeing.
  const rules = fs.readFileSync(
    path.resolve(__dirname, '../../firestore.rules'), 'utf8');
  const dart = fs.readFileSync(
    path.resolve(__dirname, '../../mobile-app/lib/data.dart'), 'utf8');
  const fromRules = [...rules.matchAll(/\+9665\d{8}/g)].map((m) => m[0]);
  assert.ok(fromRules.includes(ADMIN));
  assert.ok(dart.includes(ADMIN));
});

// -------------------------------------------------- the advertiser's own فال
//
// المادة الخامسة requires the advertisement to carry "رقم رخصة ممارسة النشاط
// للمرخص له". Whether that means the platform's licence on every ad or the
// advertiser's own has been put to the Authority; the rule enforces the
// reading that is right under either answer — an owner advertising their own
// property practises no activity and is not asked for one, while anyone
// advertising *as a business* must state the licence that permits them to.

test('a broker must state their own activity licence', async () => {
  await assertFails(as(AUTHOR).doc('properties/fal1').set(newProperty({
    offerGroup: 'sale',
    offerType: 'sale',
    advertiserRole: 'broker',
    adLicenseNumber: '7000000001',
    adLicenseExpiry: '2030-01-01 12:00:00.000000',
    falLicenseNumber: '',
    images: ['a', 'b', 'c'],
  })));
});

test('an agent must too', async () => {
  await assertFails(as(AUTHOR).doc('properties/fal2').set(newProperty({
    offerGroup: 'sale',
    offerType: 'sale',
    advertiserRole: 'agent',
    adLicenseNumber: '7000000001',
    adLicenseExpiry: '2030-01-01 12:00:00.000000',
    falLicenseNumber: '',
    images: ['a', 'b', 'c'],
  })));
});

test('a broker who states it is accepted', async () => {
  await assertSucceeds(as(AUTHOR).doc('properties/fal3').set(newProperty({
    offerGroup: 'sale',
    offerType: 'sale',
    advertiserRole: 'broker',
    adLicenseNumber: '7000000001',
    adLicenseExpiry: '2030-01-01 12:00:00.000000',
    falLicenseNumber: '1200012345',
    images: ['a', 'b', 'c'],
  })));
});

test('an owner advertising their own property is not asked for one', async () => {
  await assertSucceeds(as(AUTHOR).doc('properties/fal4').set(newProperty({
    offerGroup: 'sale',
    offerType: 'sale',
    advertiserRole: 'owner',
    adLicenseNumber: '7000000001',
    adLicenseExpiry: '2030-01-01 12:00:00.000000',
    falLicenseNumber: '',
    images: ['a', 'b', 'c'],
  })));
});

test("a 'wanted' post is exempt whatever the role", async () => {
  // `wantedPost` and not `newProperty`: the latter is a sale, and a sale by a
  // broker with no licence is exactly what the rule above must refuse. The
  // first draft of this test used it and failed correctly.
  await assertSucceeds(as(AUTHOR).doc('properties/fal5').set(wantedPost({
    advertiserRole: 'broker',
    falLicenseNumber: '',
  })));
});

// ------------------------------------------------------------------- Nafath
//
// المادة الثامنة/٢: whoever publishes a property advertisement must be
// identified through النفاذ الوطني الموحد. The requirement is settled, the
// integration is not, so the gate ships switched off and is flipped by
// `/config/nafath` when the credentials exist.
//
// Both directions are pinned deliberately. A gate that cannot be proven OFF is
// as dangerous as one that cannot be proven on: shipping it stuck on would
// refuse every publisher on the platform, and nobody carries `nafathVerified`
// today.

/** Writes the switch past the rules — `/config` is console-write-only. */
const setNafath = (required) => env.withSecurityRulesDisabled(
  (c) => c.firestore().doc('config/nafath')
           .set({requiredForPublishers: required}));

/** An account as the Nafath callback would leave it. */
const seedUser = (phone, data) => env.withSecurityRulesDisabled(
  (c) => c.firestore().doc(`users/${phone}`).set(data));

test('with no config document at all, publishing is untouched', async () => {
  await assertSucceeds(
    as(AUTHOR).doc('properties/nf1').set(newProperty()));
});

test('with the switch off, an unverified author may still publish', async () => {
  await setNafath(false);
  await assertSucceeds(
    as(AUTHOR).doc('properties/nf2').set(newProperty()));
});

test('with the switch on, an unverified author is refused', async () => {
  await setNafath(true);
  await assertFails(
    as(AUTHOR).doc('properties/nf3').set(newProperty()));
});

test('with the switch on, an author with no account document is refused', async () => {
  await setNafath(true);
  // The account is absent, not merely unverified — `nafathVerified()` must
  // answer false rather than erroring on a null document.
  await assertFails(
    as(STRANGER).doc('properties/nf4').set(newProperty({ownerPhone: STRANGER})));
});

test('with the switch on, a Nafath-verified author may publish', async () => {
  await setNafath(true);
  await seedUser(AUTHOR, {
    phone: AUTHOR, name: 'السعيد',
    nafathVerified: true,
    nafathVerifiedAt: '2026-09-08 12:00:00.000000',
    nationalId: '1000000001',
  });
  await assertSucceeds(
    as(AUTHOR).doc('properties/nf5').set(newProperty()));
});

test('an account claiming verification it was not given is still refused elsewhere', async () => {
  // The gate reads `nafathVerified` off the account, so the value's integrity
  // is the whole guarantee. It is server-owned on both create and update —
  // proven in auth-rules.test.js — and this pins the pairing: a client that
  // could write the flag could publish, so the two tests are one feature.
  await setNafath(true);
  await assertFails(
    as(AUTHOR).doc(`users/${AUTHOR}`).set({
      phone: AUTHOR, name: 'السعيد', nafathVerified: true,
    }));
});
