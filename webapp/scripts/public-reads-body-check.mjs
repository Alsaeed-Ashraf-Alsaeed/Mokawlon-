// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RAW RESPONSE BODY CHECK for public pages in postgres mode (5g, the marketplace in 6d,
// the requests board in 7d, and in 8b the pages that list contractors: the directory, the
// home strip, a city, a city and trade, and a trade).
//
// Every property surface moved to Postgres was held by unit tests on its shapes, but
// the wiring in pages and routes — which view reaches which client component, what the
// RSC payload serialises, whether a redirect or a 404 is answered — is reachable by no
// unit test. This reads what a visitor's browser actually receives, from the real
// container image, against a real database, and looks for values that must never be
// there.
//
// Run by `public-reads-body-check.sh`, which builds and starts the container. Alone:
//   OWNER_URL=postgres://mokawlon_owner:…@127.0.0.1:<port>/mokawlon BASE_URL=http://127.0.0.1:<port> \
//     node webapp/scripts/public-reads-body-check.mjs seed|check
//
// ## What may appear, and is allowlisted BY NAME
//
//  - the board's CURSOR (`after=` in links, `next` in "load more"): base64url of
//    [sort, the last card's posted_at or price, its id]. Removed before the scan, and
//    decoded to assert it holds that and nothing else.
//  - `writeId` on a property page: the Firestore document id, for the writes that stay
//    on Firestore until the write flip. The fixture's legacy key is therefore allowed on
//    the DETAIL page only.
//  - the advertised contact number, the description and the maps link, on the DETAIL page
//    only; the coordinate, on the map's PINS only.
//
// ## Why every sentinel carries this run's nonce
//
// The image's prerender is cached by source, not by what the database holds, and a fixed
// sentinel is reproduced by every seed — so a stale prerender from ANOTHER database
// passed every presence check (`mokawlon-47`). Titles and slugs carry the run's nonce,
// and the build is given a fresh PRERENDER_NONCE, so presence proves THIS seed.
//
// ## A HIDDEN ADVERT IS SEEDED IN TWO STATES, BECAUSE TWO LAYERS HIDE DIFFERENT ONES
//
// Row security on `properties`/`listings` refuses a PENDING row to `mokawlon_app` and
// covers the owner's own state; everything else `*_live` withholds — paused, sold,
// EXPIRED, soft-deleted, and for a property the licence clock — is the VIEW's alone
// (`mokawlon-47`, measured per state as the app role). A fixture whose only hidden advert
// is pending therefore cannot see a regression that reads the table instead of the view:
// RLS hides that one row whatever the query names. So each board seeds an EXPIRED advert
// too — approved, so RLS admits it, and out of the view by its expiry — with sentinels of
// its own, forbidden on every surface including its own page.
//
// AND THE PROPERTY BOARD SEEDS A LICENCE-LAPSED ADVERT BESIDE IT, because "hidden by the
// view" is not one case. `mokawlon-47` built a view identical to `properties_live` minus
// the licence clause alone, pointed G5 at it, and the whole check passed: a predicate that
// keeps approval, activity, the deal, deletion, expiry and owner visibility and forgets
// REGA's licence clock publishes a lapsed advert's page, and nothing here saw it. That is
// 0215's shape — one case per condition, because a hand-written predicate forgets exactly
// one — and the licence clock is the condition with no listing twin. Its expiry is set at
// INSERT: an UPDATE of that column is a seller edit and would send the advert back to
// pending, hiding it for the wrong reason.
//
// ## The fillers and the pending advert have sentinels of their own
//
// They shared the live villa's description and contact number, which the property page
// is meant to carry — so a similar-rail card leaking either was indistinguishable from
// the villa's own (`mokawlon-47`: a leaking rail passed 104/104). Now each has its own,
// forbidden on every page including the property page, where fillers appear only as
// rail cards.

import pg from 'pg';

const OWNER_URL = process.env.OWNER_URL;
const BASE_URL = (process.env.BASE_URL ?? '').replace(/\/$/, '');
const mode = process.argv[2];
const N = process.env.BODYCHECK_NONCE ?? '';
if (!/^[a-z0-9]{6,16}$/.test(N)) throw new Error('BODYCHECK_NONCE is required: 6-16 lower-case letters and digits, new for every run');

// ASCII sentinels, so no escaping in HTML or in the RSC payload can hide them. The four
// phones are declared in backend/etl/fixtures/known-numbers.txt.
const S = {
  loginPhone: '+966552160001',
  contactPhone: '+966552160002',
  fillerContactPhone: '+966552160003',
  pendingContactPhone: '+966552160004',
  ownerName: `BODYCHECK Advertiser ${N}`,
  title: `BODYCHECK-${N}-LIVE-VILLA`,
  rentTitle: `BODYCHECK-${N}-LIVE-RENT`,
  pendingTitle: `BODYCHECK-${N}-PENDING-TITLE`,
  fillerTitle: (i) => `BODYCHECK-${N}-FILLER-${i}`,
  description: 'BODYCHECK-DESCRIPTION-SENTINEL',
  fillerDescription: 'BODYCHECK-FILLER-DESCRIPTION',
  pendingDescription: 'BODYCHECK-PENDING-DESCRIPTION',
  districtRaw: 'BODYCHECK-TYPED-DISTRICT',
  fillerDistrictRaw: 'BODYCHECK-FILLER-TYPED-DISTRICT',
  nationalAddress: 'BODYCHECK-NATADDR',
  pendingNationalAddress: 'BODYCHECK-PEND-NAT', // the column holds 20 at most
  specValue: 'BODYCHECK-SPEC-INJECTED',
  reviewNote: 'BODYCHECK-REVIEW-NOTE',
  rightsNotes: 'BODYCHECK-RIGHTS-NOTES',
  locationUrl: 'https://maps.app.goo.gl/bodycheck-location',
  // An odd coordinate, so a regression that maps it anywhere is found by its digits.
  lng: '46.681357', lat: '24.691357',
  legacyKey: `Bodycheck${N}`.padEnd(20, 'x').slice(0, 20),
  oldAddress: `Old${N}`.padEnd(20, 'y').slice(0, 20), // 20 letters and digits: a Firestore auto-id's shape
  slug: `bodycheck-${N}-villa`,
  rentSlug: `bodycheck-${N}-rent`,
  pendingSlug: `bodycheck-${N}-pending`,
  expiredTitle: `BODYCHECK-${N}-EXPIRED-VILLA`,
  expiredDescription: 'BODYCHECK-EXPIRED-DESCRIPTION',
  expiredContactPhone: '+966552160008',
  expiredSlug: `bodycheck-${N}-expired`,
  lapsedTitle: `BODYCHECK-${N}-LAPSED-VILLA`,
  lapsedDescription: 'BODYCHECK-LAPSED-DESCRIPTION',
  lapsedContactPhone: '+966552160010',
  lapsedSlug: `bodycheck-${N}-lapsed`,
  fillerSlug: (i) => `bodycheck-${N}-filler-${i}`,

  // The marketplace (6d). Its own sentinels throughout: a listing shares the property
  // fixture's OWNER, so the owner's name and login number are forbidden on every listing
  // surface exactly as they are on every property one.
  listing: {
    contactPhone: '+966552160005',
    fillerContactPhone: '+966552160006',
    pendingContactPhone: '+966552160007',
    title: `BODYCHECK-${N}-LIVE-CEMENT`,
    pendingTitle: `BODYCHECK-${N}-PENDING-CEMENT`,
    fillerTitle: (i) => `BODYCHECK-${N}-GOOD-${i}`,
    description: 'BODYCHECK-LISTING-DESCRIPTION',
    fillerDescription: 'BODYCHECK-GOOD-DESCRIPTION',
    pendingDescription: 'BODYCHECK-PENDING-GOOD-DESCRIPTION',
    brand: 'BODYCHECK-BRAND',
    specValue: 'BODYCHECK-LISTING-SPEC-INJECTED',
    specAnswer: 'BODYCHECK-CEMENT-ORIGIN',
    reviewNote: 'BODYCHECK-LISTING-REVIEW-NOTE',
    locationUrl: 'https://maps.app.goo.gl/bodycheck-listing',
    slug: `bodycheck-${N}-cement`,
    pendingSlug: `bodycheck-${N}-pending-cement`,
    expiredTitle: `BODYCHECK-${N}-EXPIRED-CEMENT`,
    expiredDescription: 'BODYCHECK-EXPIRED-GOOD-DESCRIPTION',
    expiredContactPhone: '+966552160009',
    expiredSlug: `bodycheck-${N}-expired-cement`,
    fillerSlug: (i) => `bodycheck-${N}-good-${i}`,
    // 20 letters and digits: a Firestore auto-id's shape, and the old marketplace's own
    // `{phone}__{date}` — the one address that CARRIES A PHONE, so what it redirects to
    // is read for that phone.
    oldAddress: `Goods${N}`.padEnd(20, 'z').slice(0, 20),
    oldPhoneAddress: `+966552160005__2025-03-02 10:00:00.000000`,
  },

  // The requests board (7d). A REQUEST IS A PERSON'S, NOT A PRODUCT'S: the customer's own
  // account — a different one from the adverts' owner, so nothing about a seller can stand
  // in for it — their login number, the free-text location they typed, their maps pin and
  // the review note are forbidden on EVERY request surface, including the request's own
  // page. That is the whole difference from the two advert boards, where a contact number
  // is the point of the page.
  request: {
    customerPhone: '+966552160011',
    customerName: `BODYCHECK Customer ${N}`,
    details: `BODYCHECK-${N}-OPEN-REQUEST`,
    closedDetails: `BODYCHECK-${N}-CLOSED-REQUEST`,
    pendingDetails: `BODYCHECK-${N}-PENDING-REQUEST`,
    // `requests` CHECKs `city_id IS NULL OR location_raw IS NULL`: the typed string exists
    // only where the city did not resolve, so it rides its own request, whose page must
    // read «مدينة غير محددة» and never the words the customer typed.
    locationRaw: 'BODYCHECK-TYPED-LOCATION',
    unplacedDetails: `BODYCHECK-${N}-UNPLACED-REQUEST`,
    unplacedSlug: `bodycheck-${N}-request-unplaced`,
    locationUrl: 'https://maps.app.goo.gl/bodycheck-request',
    reviewNote: 'BODYCHECK-REQUEST-REVIEW-NOTE',
    specValue: 'BODYCHECK-REQUEST-SPEC-INJECTED',
    photo: 'https://firebasestorage.googleapis.com/v0/b/x/o/REQUEST-PHOTO.webp',
    slug: `bodycheck-${N}-request`,
    closedSlug: `bodycheck-${N}-request-closed`,
    pendingSlug: `bodycheck-${N}-request-pending`,
    // The old address WAS the posting date, so it carries no phone — unlike the
    // marketplace's `{phone}__{date}`. It still redirects.
    oldAddress: '2025-03-02 10:00:00.000000',
  },

  // The contractor directory and the pages that list contractors (8b). NO NUMBER IN ANY
  // ADDRESS, OR ON ANY CARD (owner, 18 September 2026): a contractor's login number and
  // the profile's contact number are forbidden on every card surface, and so is any
  // `/contractor/+966…` link. The contractor's own PAGE is 8c and is not read here.
  contractor: {
    loginPhone: '+966552160012',
    contactPhone: '+966552160013',
    secondLoginPhone: '+966552160014',
    suspendedLoginPhone: '+966552160015',
    name: `BODYCHECK-${N}-CONTRACTOR`,
    secondName: `BODYCHECK-${N}-CONTRACTOR-TWO`,
    suspendedName: `BODYCHECK-${N}-SUSPENDED-CONTRACTOR`,
    aboutMe: 'BODYCHECK-CONTRACTOR-ABOUT',
    slug: `bodycheck-${N}-contractor`,
    secondSlug: `bodycheck-${N}-contractor-two`,
    suspendedSlug: `bodycheck-${N}-contractor-suspended`,
    // The second contractor's PAGE (8c): a work it shows, a work it hides, and a written
    // review whose author is the requests fixture's customer, whose number the page must
    // never carry (the live page serialises every reviewer's phone into its reply widget).
    work: `BODYCHECK-${N}-WORK`,
    hiddenWork: 'BODYCHECK-HIDDEN-WORK',
    // The ideas gallery (10): the visible work's old Firestore address was its image URL,
    // percent-encoded; a suspended contractor's work is on no surface at all.
    workImage: `https://firebasestorage.googleapis.com/v0/b/x/o/images%2Fwork-${N}.webp`,
    suspendedWork: `BODYCHECK-${N}-SUSPENDED-WORK`,
    review: `BODYCHECK-${N}-REVIEW`,
  },

  // Sponsored adverts (9). The publisher is the property fixture's owner, so the owner's
  // LOGIN number and name are forbidden on every ad surface: core's I1 and I2 carry no
  // publisher at all. The one number an advert carries is the contact the advertiser typed,
  // on its own page only.
  ad: {
    contactPhone: '+966552160016',
    title: `BODYCHECK-${N}-LIVE-AD`,
    details: `BODYCHECK-${N}-AD-DETAILS`,
    pendingTitle: `BODYCHECK-${N}-PENDING-AD`,
    expiredTitle: `BODYCHECK-${N}-EXPIRED-AD`,
    legacyContact: 'BODYCHECK-LEGACY-CONTACT',
    reviewNote: 'BODYCHECK-AD-REVIEW-NOTE',
    locationUrl: 'https://maps.app.goo.gl/bodycheck-ad',
    districtRaw: 'BODYCHECK-AD-TYPED-DISTRICT',
    priceText: 'BODYCHECK-AD-PRICE',
    slug: `bodycheck-${N}-ad`,
    pendingSlug: `bodycheck-${N}-ad-pending`,
    expiredSlug: `bodycheck-${N}-ad-expired`,
    // 20 letters and digits: a Firestore auto-id's shape, as the old address was.
    oldAddress: `Ad${N}`.padEnd(20, 'q').slice(0, 20),
  },
};

function fail(msg) { console.error(`FAIL: ${msg}`); process.exitCode = 1; }
function ok(msg) { console.log(`ok   ${msg}`); }

async function seed() {
  if (!OWNER_URL) throw new Error('OWNER_URL is required');
  const db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    // A previous run's fixture: its owner, and with it every advert and redirect it made.
    await db.query(`DELETE FROM legacy_slugs WHERE entity_id IN
                      (SELECT p.id FROM properties p JOIN accounts a ON a.id = p.owner_id WHERE a.phone = $1
                        UNION ALL
                       SELECT l.id FROM listings l JOIN accounts a ON a.id = l.owner_id WHERE a.phone = $1)`, [S.loginPhone]);
    await db.query(`DELETE FROM legacy_slugs WHERE entity_id IN
                      (SELECT r.id FROM requests r JOIN accounts a ON a.id = r.customer_id WHERE a.phone = $1)`,
      [S.request.customerPhone]);
    await db.query(`DELETE FROM legacy_slugs WHERE entity_id IN
                      (SELECT a.id FROM sponsored_ads a JOIN accounts o ON o.id = a.publisher_id WHERE o.phone = $1)`,
      [S.loginPhone]);
    await db.query(`DELETE FROM legacy_slugs WHERE entity_id IN (SELECT id FROM accounts WHERE phone IN ($1, $2, $3))`,
      [S.contractor.loginPhone, S.contractor.secondLoginPhone, S.contractor.suspendedLoginPhone]);
    await db.query(`DELETE FROM accounts WHERE phone IN ($1, $2, $3, $4, $5)`,
      [S.loginPhone, S.request.customerPhone, S.contractor.loginPhone, S.contractor.secondLoginPhone,
       S.contractor.suspendedLoginPhone]);
    await db.query('COMMIT');

    const owner = (await db.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1, $2, 'bodycheck-owner-' || $3) RETURNING id`,
      [S.loginPhone, S.ownerName, N])).rows[0].id;
    const riyadh = (await db.query(`SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'`)).rows[0];
    const olaya = (await db.query(`SELECT id FROM districts WHERE city_id = $1 AND name_ar = 'العليا'`, [riyadh.id])).rows[0];

    const advert = async ({ slug, title, offerType, offerGroup, approve, legacyKey = null,
                            description = S.description, contactPhone = S.contactPhone,
                            districtRaw = S.districtRaw, nationalAddress = S.nationalAddress,
                            expiresInDays = 60, licenceExpiry = '2999-01-01', lapsedLicence = false }) => {
      await db.query('BEGIN');
      // The lapsed fixture alone is written as the ETL: the publish trigger (0322) refuses a shown advert whose licence
      // is lapsed, which that fixture is on purpose, and exempts only the loader. Every other advert meets the trigger
      // as production's writes do, so one in a state production refuses fails the seed (rev11's P-c on PRE-1).
      if (lapsedLicence) await db.query("SELECT set_config('app.role', 'etl', true)");
      const id = (await db.query(
        `INSERT INTO properties (owner_id, slug, legacy_key, title, description, property_type, offer_type,
                                 offer_group, city_id, region_id, district_id, district_raw, location,
                                 location_url, national_address, contact_phone, price, area, specs,
                                 ad_license_number, ad_license_expiry, rights_notes)
         VALUES ($1,$2,$3,$4,$5,'villa',$6,$7,$8,$9,$10,$11, point($16::float8, $17::float8),
                 $18, $12, $13, 2500000, 400, $14::jsonb,
                 '7200099001', $19::date, $15) RETURNING id`,
        [owner, slug, legacyKey, title, description, offerType, offerGroup, riyadh.id, riyadh.region_id,
         olaya.id, districtRaw, nationalAddress, contactPhone,
         JSON.stringify({ bathrooms: 3, callMe: S.specValue }), S.rightsNotes, S.lng, S.lat, S.locationUrl,
         licenceExpiry])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://firebasestorage.googleapis.com/v0/b/x/o/a.webp'),
        ($1,2,'https://firebasestorage.googleapis.com/v0/b/x/o/b.webp'),
        ($1,3,'https://firebasestorage.googleapis.com/v0/b/x/o/c.webp')`, [id]);
      await db.query('COMMIT');
      if (approve) {
        await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), review_note = $2,
                               expires_at = now() + ($3 || ' days')::interval WHERE id = $1`,
          [id, S.reviewNote, expiresInDays]);
      }
      return id;
    };
    // More live sale adverts than one board page holds, created FIRST so the fixture's own adverts are the newest and on page one — and so the board carries a CURSOR and
    // the allowlist above is exercised rather than trivially satisfied.
    for (let i = 1; i <= 13; i++) {
      await advert({ slug: S.fillerSlug(i), title: S.fillerTitle(i), offerType: 'sale', offerGroup: 'sale', approve: true,
                     description: S.fillerDescription, contactPhone: S.fillerContactPhone, districtRaw: S.fillerDistrictRaw });
    }
    const live = await advert({ slug: S.slug, title: S.title, offerType: 'sale', offerGroup: 'sale', approve: true, legacyKey: S.legacyKey });
    await advert({ slug: S.rentSlug, title: S.rentTitle, offerType: 'yearlyRent', offerGroup: 'rent', approve: true });
    await advert({ slug: S.pendingSlug, title: S.pendingTitle, offerType: 'sale', offerGroup: 'sale', approve: false,
                   description: S.pendingDescription, contactPhone: S.pendingContactPhone,
                   nationalAddress: S.pendingNationalAddress });
    // APPROVED and out of the view by its expiry: the state RLS admits and only
    // `properties_live` refuses.
    await advert({ slug: S.expiredSlug, title: S.expiredTitle, offerType: 'sale', offerGroup: 'sale', approve: true,
                   expiresInDays: -1, description: S.expiredDescription, contactPhone: S.expiredContactPhone });
    // APPROVED, unexpired, and its REGA licence runs out TODAY in Riyadh — the view wants
    // `ad_license_expiry > today`, so this advert is live by every other condition.
    await advert({ slug: S.lapsedSlug, title: S.lapsedTitle, offerType: 'sale', offerGroup: 'sale', approve: true,
                   lapsedLicence: true, licenceExpiry: (await db.query(`SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date AS d`)).rows[0].d,
                   description: S.lapsedDescription, contactPhone: S.lapsedContactPhone });
    await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('property', $1, $2)`,
      [S.oldAddress, live]);

    // ## The marketplace (6d)
    const L = S.listing;
    const listing = async ({ slug, title, approve, description = L.description, contactPhone = L.contactPhone,
                             brand = L.brand, expiresInDays = 60 }) => {
      await db.query('BEGIN');
      const id = (await db.query(
        `INSERT INTO listings (owner_id, slug, title, description, category_key, offer_type, offer_group,
                               condition, brand, quantity, unit_key, price, city_id, region_id, district_id,
                               location_url, contact_phone, specs, delivery_scope, vat_included)
         VALUES ($1,$2,$3,$4,'cement','sale','sale','isNew',$5,500,'طن',22,$6,$7,$8,$9,$10,$11::jsonb,'region',true)
         RETURNING id`,
        [owner, slug, title, description, brand, riyadh.id, riyadh.region_id, olaya.id,
         L.locationUrl, contactPhone,
         // `origin` is a COMMON text field, so the page replays it; `callMe` is declared by
         // no field, so the catalogue filter must drop it.
         JSON.stringify({ origin: L.specAnswer, callMe: L.specValue })])).rows[0].id;
      await db.query(`INSERT INTO listing_images (listing_id, ordinal, url)
                      VALUES ($1,1,'https://firebasestorage.googleapis.com/v0/b/x/o/g.webp')`, [id]);
      await db.query('COMMIT');
      if (approve) {
        await db.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), review_note = $2,
                               expires_at = now() + ($3 || ' days')::interval WHERE id = $1`,
          [id, L.reviewNote, expiresInDays]);
      }
      return id;
    };
    // One more than a board page (PAGE_SIZE 24) holds, created first so the fixture's own
    // listing is newest and the board carries a CURSOR.
    for (let i = 1; i <= 24; i++) {
      await listing({ slug: L.fillerSlug(i), title: L.fillerTitle(i), approve: true,
                      description: L.fillerDescription, contactPhone: L.fillerContactPhone });
    }
    const liveListing = await listing({ slug: L.slug, title: L.title, approve: true });
    await listing({ slug: L.pendingSlug, title: L.pendingTitle, approve: false,
                    description: L.pendingDescription, contactPhone: L.pendingContactPhone });
    await listing({ slug: L.expiredSlug, title: L.expiredTitle, approve: true, expiresInDays: -1,
                    description: L.expiredDescription, contactPhone: L.expiredContactPhone });
    for (const old of [L.oldAddress, L.oldPhoneAddress]) {
      await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('listing', $1, $2)`,
        [old, liveListing]);
    }

    // ## The requests board (7d)
    const R = S.request;
    const customer = (await db.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1, $2, 'bodycheck-customer-' || $3) RETURNING id`,
      [R.customerPhone, R.customerName, N])).rows[0].id;
    const trade = (await db.query(`SELECT id FROM trades ORDER BY ordinal LIMIT 1`)).rows[0].id;
    const request = async ({ slug, details, status, placed = true }) => {
      const id = (await db.query(
        `INSERT INTO requests (customer_id, slug, details, city_id, region_id, district_id,
                               location_raw, location_url, location, project_type_key,
                               contract_scope, specs, budget_min, budget_max, is_urgent,
                               review_note, status, published_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8, point($9::float8, $10::float8), 'structure',
                 'supplyAndInstall', $11::jsonb, 50000, 90000, false, $12, $13::request_status,
                 CASE WHEN $13 = 'pending' THEN NULL ELSE now() END) RETURNING id`,
        [customer, slug, details, placed ? riyadh.id : null, placed ? riyadh.region_id : null,
         placed ? olaya.id : null, placed ? null : R.locationRaw, R.locationUrl,
         S.lng, S.lat, JSON.stringify({ landArea: 400, callMe: R.specValue }), R.reviewNote, status])).rows[0].id;
      await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1,$2,1)', [id, trade]);
      await db.query(
        `INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES ($1,'site',1,$2)`, [id, R.photo]);
      return id;
    };
    const openRequest = await request({ slug: R.slug, details: R.details, status: 'open' });
    // Closed and pending: the board shows neither, and neither has a page.
    await request({ slug: R.closedSlug, details: R.closedDetails, status: 'closed' });
    await request({ slug: R.pendingSlug, details: R.pendingDetails, status: 'pending' });
    // Its city never resolved, so it carries the words the customer typed instead.
    await request({ slug: R.unplacedSlug, details: R.unplacedDetails, status: 'open', placed: false });
    await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('request', $1, $2)`,
      [R.oldAddress, openRequest]);

    // ## The contractors (8b)
    // Created LAST, so the first is the newest contractor in the database and on the first
    // page of every newest-first list. It is also rated, so it leads the home strip
    // whether or not anybody else in this database is: the strip shows the highest-rated
    // when anyone is rated. The second makes the city-and-trade pair reach the page floor
    // of two. The suspended one is in the city and the trade too, and out of the view.
    const C = S.contractor;
    const tradeLabel = (await db.query('SELECT label FROM trades WHERE id = $1', [trade])).rows[0].label;
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    const contractor = async ({ phone, name, slug, rated = false, suspended = false }) => {
      const id = (await db.query(
        // Signed up as a contractor, as every account with a contractor profile is (A3; the ETL's loader): the
        // column's default is `customer`, and a customer holding a profile is a shape no door makes (SEED-ROLE).
        `INSERT INTO accounts (phone, name, slug, signed_up_as, city_id, region_id, about_me, suspended_at, suspended_until)
         VALUES ($1,$2,$3,'contractor',$4,$5,$6, CASE WHEN $7 THEN now() END, CASE WHEN $7 THEN now() + interval '30 days' END)
         RETURNING id`,
        [phone, name, slug, riyadh.id, riyadh.region_id, C.aboutMe, suspended])).rows[0].id;
      await db.query(
        `INSERT INTO contractor_profiles (account_id, contact_phone, rating_count, rating_avg, rating_score,
                                          quote_responses, quote_response_minutes)
         VALUES ($1, $2, $3, $4, CASE WHEN $3::int = 0 THEN NULL ELSE rating_score($3::int, $4::numeric) END, 4, 170)`,
        [id, C.contactPhone, rated ? 500 : 0, rated ? 5 : null]);
      await db.query(
        'INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1,$2,1,true)', [id, trade]);
      return id;
    };
    await contractor({ phone: C.suspendedLoginPhone, name: C.suspendedName, slug: C.suspendedSlug, suspended: true });
    const secondContractor = await contractor({ phone: C.secondLoginPhone, name: C.secondName, slug: C.secondSlug });
    const liveContractor = await contractor({ phone: C.loginPhone, name: C.name, slug: C.slug, rated: true });
    // The second contractor's page (8c). On the SECOND contractor because a review fires the
    // rating trigger, which recomputes the subject's rating from its reviews: on the first,
    // it would replace the fixture's rating and could drop it off the home strip.
    const liveWork = (await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, is_hidden, legacy_photo_id)
       VALUES ($1, 1, $2, $3, false, $4) RETURNING id`,
      [secondContractor, C.work, C.workImage, encodeURIComponent(C.workImage)])).rows[0].id;
    await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, is_hidden)
       VALUES ($1, 2, $2, 'https://firebasestorage.googleapis.com/v0/b/x/o/hidden.webp', true)`,
      [secondContractor, C.hiddenWork]);
    const suspended = (await db.query('SELECT id FROM accounts WHERE phone = $1', [C.suspendedLoginPhone])).rows[0].id;
    await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url)
       VALUES ($1, 1, $2, 'https://firebasestorage.googleapis.com/v0/b/x/o/suspended.webp')`,
      [suspended, C.suspendedWork]);
    await db.query(
      `INSERT INTO reviews (subject_id, rater_id, legacy, rate, body) VALUES ($1, $2, true, 5, $3)`,
      [secondContractor, customer, C.review]);
    // Its OLD address: the phone, as the live site published it and the ETL records it.
    await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('worker', $1, $2)`,
      [C.secondLoginPhone, secondContractor]);
    await db.query('COMMIT');

    // ## Sponsored adverts (9), published by the property fixture's owner. The live one
    // carries the highest priority, so it leads the home strip whatever else is live.
    const A = S.ad;
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    const ad = async ({ slug, title, status, expiresInDays = 30, priority = 0 }) => {
      const id = (await db.query(
        `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, contact_phone, legacy_contact_phone,
                                    city_id, region_id, district_raw, location_url, price_text, status, reviewed_at,
                                    review_note, priority, expires_at)
         VALUES ($1,$2,$3,$4,'offering',$5,$6,$7,$8,$9,$10,$11,$12::moderation_status,
                 CASE WHEN $12 = 'approved' THEN now() END, $13, $14, now() + ($15 || ' days')::interval)
         RETURNING id`,
        [owner, slug, title, A.details, A.contactPhone, A.legacyContact, riyadh.id, riyadh.region_id,
         A.districtRaw, A.locationUrl, A.priceText, status, A.reviewNote, priority, expiresInDays])).rows[0].id;
      await db.query(`INSERT INTO sponsored_ad_images (ad_id, ordinal, url)
                      VALUES ($1, 1, 'https://firebasestorage.googleapis.com/v0/b/x/o/ad.webp')`, [id]);
      await db.query('INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1,$2,1)', [id, trade]);
      return id;
    };
    const liveAd = await ad({ slug: A.slug, title: A.title, status: 'approved', priority: 100 });
    await ad({ slug: A.pendingSlug, title: A.pendingTitle, status: 'pending', priority: 100 });
    // APPROVED and past its end: the state only the live view refuses.
    await ad({ slug: A.expiredSlug, title: A.expiredTitle, status: 'approved', expiresInDays: -1, priority: 100 });
    await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('sponsoredAd', $1, $2)`,
      [A.oldAddress, liveAd]);
    await db.query('COMMIT');

    console.log(JSON.stringify({ owner, live, liveListing, customer, openRequest, liveContractor, secondContractor,
                                 tradeLabel, liveAd, liveWork }));
  } finally {
    await db.end();
  }
}

/** Removes the allowlisted cursor values, after checking each decodes to [sort, key, uuid] and nothing else. */
function withoutCursors(body, where) {
  const decode = (raw) => {
    try {
      const v = JSON.parse(Buffer.from(decodeURIComponent(raw), 'base64url').toString('utf8'));
      return Array.isArray(v) && v.length === 3 && typeof v[0] === 'string'
        && (v[1] === null || typeof v[1] === 'string')
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v[2]));
    } catch { return false; }
  };
  // THE SPELLINGS THE PAGE ACTUALLY USES, each counted: `after=` in links, and
  // AppendList's `initialNext` prop in the serialised payload (quotes escaped or not).
  // A spelling that matches nothing is reported, so a dead branch cannot pass for a
  // checked one (`mokawlon-47`: the `"next"` branch this had matched nothing).
  const counts = { after: 0, initialNext: 0 };
  const out = body
    .replace(/(after=)([A-Za-z0-9_%-]{16,})/g, (m, key, value) => {
      counts.after++;
      if (!decode(value)) fail(`${where}: a cursor that is not [sort, key, id]: ${value.slice(0, 40)}`);
      return key;
    })
    .replace(/(initialNext\\?"\s*:\s*\\?")([A-Za-z0-9_%-]{16,})/g, (m, key, value) => {
      counts.initialNext++;
      if (!decode(value)) fail(`${where}: a cursor that is not [sort, key, id]: ${value.slice(0, 40)}`);
      return key;
    });
  return { body: out, cursors: counts };
}

async function get(path, init = {}) {
  const res = await fetch(`${BASE_URL}${path}`, { redirect: 'manual', ...init });
  return { status: res.status, location: res.headers.get('location'), body: await res.text() };
}

function mustContain(body, where, values) {
  for (const [name, v] of Object.entries(values)) {
    if (body.includes(v)) ok(`${where} carries ${name}`);
    else fail(`${where} does not carry ${name} — the page did not render what this check reads`);
  }
}
function mustNotContain(body, where, values) {
  for (const [name, v] of Object.entries(values)) {
    if (body.includes(v)) fail(`${where} PUBLISHES ${name} (${v})`);
    else ok(`${where} withholds ${name}`);
  }
}

async function check() {
  if (!BASE_URL) throw new Error('BASE_URL is required');
  // OPT-IN: save the boards' raw streamed HTML, for a parser fixture (8d: diff_boards must
  // read cards that React streams in pieces, and only a real page has the real split).
  // The pages hold this run's fixture sentinels and nothing else.
  const capture = process.env.BODYCHECK_CAPTURE_DIR;
  if (capture) {
    const { writeFileSync, mkdirSync } = await import('node:fs');
    mkdirSync(capture, { recursive: true });
    for (const [name, path] of [['properties', '/properties'], ['marketplace', '/marketplace'],
                                ['requests', '/requests'], ['contractors', '/contractors']]) {
      writeFileSync(`${capture}/${name}.html`, (await get(path)).body);
    }
    console.log(`captured the boards into ${capture}`);
  }
  const ids = JSON.parse(process.env.FIXTURE_IDS ?? '{}');
  const never = {
    loginPhone: S.loginPhone, nationalAddress: S.nationalAddress, specValue: S.specValue,
    reviewNote: S.reviewNote, pendingTitle: S.pendingTitle, ownerId: ids.owner,
    fillerDescription: S.fillerDescription, fillerContactPhone: S.fillerContactPhone,
    fillerDistrictRaw: S.fillerDistrictRaw, pendingDescription: S.pendingDescription,
    pendingContactPhone: S.pendingContactPhone, pendingNationalAddress: S.pendingNationalAddress,
    // The approved-but-expired advert: hidden by the VIEW alone, so a read of the table
    // publishes it where a pending one would still be refused by row security.
    expiredTitle: S.expiredTitle, expiredDescription: S.expiredDescription,
    expiredContactPhone: S.expiredContactPhone,
    // The licence-lapsed advert: live by every condition but REGA's clock.
    lapsedTitle: S.lapsedTitle, lapsedDescription: S.lapsedDescription,
    lapsedContactPhone: S.lapsedContactPhone,
  };
  const noCoordinate = { lng: S.lng, lat: S.lat };
  const cardNever = {
    ...never, ...noCoordinate, description: S.description, contactPhone: S.contactPhone,
    districtRaw: S.districtRaw, rightsNotes: S.rightsNotes, legacyKey: S.legacyKey,
    advertiserName: S.ownerName, liveId: ids.live, locationUrl: S.locationUrl,
  };

  // The board, the rent tab, a city page and the home strip: cards only.
  for (const [where, path, title] of [
    ['board', '/properties', S.title],
    ['rent tab', '/properties?offer=rent', S.rentTitle],
    ['city page', `/properties/city/${encodeURIComponent('الرياض')}`, S.title],
    ['home', '/', S.title],
  ]) {
    const r = await get(path);
    if (r.status !== 200) { fail(`${where} answered ${r.status}`); continue; }
    const { body, cursors } = withoutCursors(r.body, where);
    mustContain(body, where, { title, cardLink: `/properties/${title === S.rentTitle ? S.rentSlug : S.slug}` });
    mustNotContain(body, where, cardNever);
    if (where === 'board') {
      for (const [spelling, n] of Object.entries(cursors)) {
        if (n > 0) ok(`board: ${n} cursor value(s) as ${spelling}, each [sort, key, id]`);
        else fail(`board: no cursor as ${spelling}, so that spelling was never checked`);
      }
    }
  }

  // The property page: what a visitor is meant to see there, and still not the rest.
  const page = await get(`/properties/${S.slug}`);
  if (page.status !== 200) fail(`property page answered ${page.status}`);
  else {
    mustContain(page.body, 'property page', {
      title: S.title, description: S.description, contactPhone: S.contactPhone, advertiserName: S.ownerName,
      district: 'العليا', locationUrl: S.locationUrl,
      // The similar rail rendered: fillers share the villa's type, offer and city.
      railCard: S.fillerTitle(13),
    });
    mustNotContain(page.body, 'property page', { ...never, ...noCoordinate, districtRaw: S.districtRaw, liveId: ids.live });
    // Allowlisted by name: the Firestore id rides as writeId for Save; nowhere else.
    ok(`property page: writeId (${S.legacyKey}) ${page.body.includes(S.legacyKey) ? 'present, allowlisted' : 'absent'}`);
  }

  // Addresses: the uuid and an old Firestore id redirect to the slug; not live is 404.
  for (const [where, path] of [['uuid address', `/properties/${ids.live}`], ['old address', `/properties/${S.oldAddress}`]]) {
    const r = await get(path);
    if ([301, 307, 308].includes(r.status) && (r.location ?? '').endsWith(`/properties/${S.slug}`)) ok(`${where} redirects to the slug (${r.status})`);
    else fail(`${where} answered ${r.status} → ${r.location}`);
  }
  // A 404 STATUS (PRE-1, 1 Nov). This accepted a 200 with a noindex, and said why: the
  // board's skeleton (`properties/loading.tsx`) streamed the shell before the page could
  // call notFound(), so the status was already 200. The skeleton now wraps the board
  // alone (`properties/(board)/loading.tsx`), and every arm here that read "404 or
  // noindex" reads 404: a soft 404 is the defect, not a declared exception.
  const pending = await get(`/properties/${S.pendingSlug}`);
  if (pending.status === 404) ok('a pending advert is not a page (404)');
  else fail(`a pending advert answered ${pending.status}, not 404`);
  mustNotContain(pending.body, 'the not-found page', { ...never, title: S.pendingTitle });
  // A presence control for the not-found page's scan: it rendered the site, not nothing.
  mustContain(pending.body, 'the not-found page', { site: 'مقاولون' });

  // The expired advert's own page: approved, so row security admits the row — only the
  // view refuses it. A page that reads the table instead publishes it here first.
  for (const [where, path, sentinels] of [
    ['expired property page', `/properties/${S.expiredSlug}`,
     { title: S.expiredTitle, description: S.expiredDescription, contactPhone: S.expiredContactPhone }],
    ['licence-lapsed property page', `/properties/${S.lapsedSlug}`,
     { title: S.lapsedTitle, description: S.lapsedDescription, contactPhone: S.lapsedContactPhone }],
  ]) {
    const r = await get(path);
    if (r.status === 404) ok(`${where} is not a page (404)`);
    else fail(`${where} answered ${r.status}, not 404`);
    mustNotContain(r.body, where, sentinels);
  }

  // The sitemap: live adverts by slug.
  const map = await get('/sitemap.xml');
  if (map.status !== 200) fail(`sitemap answered ${map.status}`);
  else {
    mustContain(map.body, 'sitemap', { slug: `/properties/${S.slug}` });
    mustNotContain(map.body, 'sitemap', { pendingSlug: `/properties/${S.pendingSlug}`,
      expiredSlug: `/properties/${S.expiredSlug}`, lapsedSlug: `/properties/${S.lapsedSlug}`,
      liveId: ids.live, legacyKey: S.legacyKey });
  }

  // ## The marketplace (6d)
  const L = S.listing;
  // Forbidden on EVERY marketplace surface, the listing page included: the seller's login
  // number and name (a Postgres listing page names no advertiser), the ids, the review
  // note, the maps link (no listing surface shows one), the injected spec key that no
  // catalogue field declares, and every other listing's own sentinels.
  const listingNever = {
    loginPhone: S.loginPhone, advertiserName: S.ownerName, ownerId: ids.owner,
    listingId: ids.liveListing, reviewNote: L.reviewNote, locationUrl: L.locationUrl,
    specValue: L.specValue, pendingTitle: L.pendingTitle, pendingDescription: L.pendingDescription,
    pendingContactPhone: L.pendingContactPhone, fillerDescription: L.fillerDescription,
    fillerContactPhone: L.fillerContactPhone,
    expiredTitle: L.expiredTitle, expiredDescription: L.expiredDescription,
    expiredContactPhone: L.expiredContactPhone,
    // KEPT DELIBERATELY THOUGH NOTHING CAN PUBLISH IT TODAY: core's H3 sends no owner
    // phone, so this is green by absence of the mechanism (`mokawlon-47`). It guards the
    // day a definer adds one, as 0215's advertiser name did for properties.
    loginPhoneAgain: S.loginPhone,
  };
  const listingCardNever = { ...listingNever, description: L.description, contactPhone: L.contactPhone };

  for (const [where, path] of [['marketplace board', '/marketplace'], ['marketplace rent tab', '/marketplace?offer=rent']]) {
    const r = await get(path);
    if (r.status !== 200) { fail(`${where} answered ${r.status}`); continue; }
    const { body, cursors } = withoutCursors(r.body, where);
    if (where === 'marketplace board') {
      // The card's meta line, which is quantity, condition and delivery — not the brand,
      // which a card shows only when no condition was given.
      mustContain(body, where, { title: L.title, cardLink: `/marketplace/${L.slug}`, meta: '500 طن' });
      for (const [spelling, n] of Object.entries(cursors)) {
        if (n > 0) ok(`${where}: ${n} cursor value(s) as ${spelling}, each [sort, key, id]`);
        else fail(`${where}: no cursor as ${spelling}, so that spelling was never checked`);
      }
    } else {
      // A tab the fixture puts nothing in: it must not show the sale listing either.
      mustNotContain(body, where, { saleTitle: L.title });
    }
    mustNotContain(body, where, listingCardNever);
  }

  // The listing page: what a buyer is meant to see, and nothing else.
  const listingPage = await get(`/marketplace/${L.slug}`);
  if (listingPage.status !== 200) fail(`listing page answered ${listingPage.status}`);
  else {
    mustContain(listingPage.body, 'listing page', {
      title: L.title, description: L.description,
      // The call and WhatsApp buttons carry the advertised number as DIGITS.
      contactDigits: L.contactPhone.replace(/\D/g, ''),
      brand: L.brand, district: 'العليا', specAnswer: L.specAnswer,
    });
    mustNotContain(listingPage.body, 'listing page', listingNever);
  }

  // Addresses: the uuid, an old Firestore id and the old `{phone}__{date}` all redirect to
  // the slug — and the redirect must not carry the phone the address was built from.
  for (const [where, path] of [
    ['listing uuid address', `/marketplace/${ids.liveListing}`],
    ['listing old address', `/marketplace/${L.oldAddress}`],
    ['listing old phone address', `/marketplace/${encodeURIComponent(L.oldPhoneAddress)}`],
  ]) {
    const r = await get(path);
    const to = r.location ?? '';
    if ([301, 307, 308].includes(r.status) && decodeURIComponent(to).endsWith(`/marketplace/${L.slug}`)) ok(`${where} redirects to the slug (${r.status})`);
    else fail(`${where} answered ${r.status} → ${to}`);
    if (to.includes('552160005') || decodeURIComponent(to).includes('552160005')) fail(`${where}: the redirect carries the phone from the address`);
    else ok(`${where}: the redirect carries no phone`);
  }

  // A pending listing is not a page for a visitor, and does not name itself.
  const pendingListing = await get(`/marketplace/${L.pendingSlug}`);
  if (pendingListing.status === 404) ok('a pending listing is not a page (404)');
  else fail(`a pending listing answered ${pendingListing.status}, not 404`);
  mustNotContain(pendingListing.body, 'the not-found listing page', { ...listingNever, title: L.pendingTitle });

  const expiredListing = await get(`/marketplace/${L.expiredSlug}`);
  if (expiredListing.status === 404) ok('an expired listing is not a page (404)');
  else fail(`an expired listing answered ${expiredListing.status}, not 404`);
  mustNotContain(expiredListing.body, 'the expired listing page', {
    title: L.expiredTitle, description: L.expiredDescription, contactPhone: L.expiredContactPhone });

  // The sitemap and the homepage count.
  const marketMap = await get('/sitemap.xml');
  if (marketMap.status === 200) {
    mustContain(marketMap.body, 'sitemap', { listingSlug: `/marketplace/${L.slug}` });
    mustNotContain(marketMap.body, 'sitemap', {
      pendingListingSlug: `/marketplace/${L.pendingSlug}`, expiredListingSlug: `/marketplace/${L.expiredSlug}`,
      listingId: ids.liveListing,
      listingOldAddress: L.oldAddress, listingOldPhoneAddress: '552160005',
    });
  }
  const home = await get('/');
  if (home.status === 200) {
    // The count's own label: the strip renders, so the figure beside it came from Postgres.
    mustContain(home.body, 'home', { listingCountLabel: 'عرض في سوق المواد' });
    mustNotContain(home.body, 'home', listingCardNever);
  }

  // ## The requests board and page (7d)
  const R = S.request;
  // Forbidden on EVERY request surface, its own page included. A request's location and
  // phone are a PERSON'S: the customer's login number, their name, the free-text location
  // they typed, their maps pin, the coordinate, the review note, the injected spec key no
  // catalogue field declares, the ids, and the details of the requests the board must not
  // show at all.
  const requestNever = {
    customerPhone: R.customerPhone, customerName: R.customerName, locationRaw: R.locationRaw,
    locationUrl: R.locationUrl, reviewNote: R.reviewNote, specValue: R.specValue,
    customerId: ids.customer, requestId: ids.openRequest,
    closedDetails: R.closedDetails, pendingDetails: R.pendingDetails,
    lng: S.lng, lat: S.lat,
  };

  const board = await get('/requests');
  if (board.status !== 200) fail(`requests board answered ${board.status}`);
  else {
    const { body } = withoutCursors(board.body, 'requests board');
    mustContain(body, 'requests board', {
      details: R.details, cardLink: `/requests/${R.slug}`, city: 'الرياض', budget: '50,000',
    });
    mustNotContain(body, 'requests board', requestNever);
  }

  // The request whose city never resolved: its page reads «مدينة غير محددة», and the words
  // the customer typed are on no surface.
  const unplaced = await get(`/requests/${R.unplacedSlug}`);
  if (unplaced.status !== 200) fail(`unplaced request page answered ${unplaced.status}`);
  else {
    mustContain(unplaced.body, 'unplaced request page', { details: R.unplacedDetails, noCity: 'مدينة غير محددة' });
    mustNotContain(unplaced.body, 'unplaced request page', requestNever);
  }

  const requestPage = await get(`/requests/${R.slug}`);
  if (requestPage.status !== 200) fail(`request page answered ${requestPage.status}`);
  else {
    mustContain(requestPage.body, 'request page', {
      details: R.details, city: 'الرياض', budget: '50,000',
      // The catalogue's reading of the answers: the type's label and the answered field.
      briefType: 'بناء عظم', briefAnswer: '400',
      // The photo IS on the page — the site photos are what the request is about.
      photo: 'REQUEST-PHOTO',
    });
    mustNotContain(requestPage.body, 'request page', requestNever);
    // AND NONE OF THE FOUR FIRESTORE WIDGETS: each is keyed by the customer's phone (7b).
    // THE FORM'S OWN MARKERS, not the panel's heading: the Postgres panel says «قدّم عرضك من
    // التطبيق», so a check for «قدّم عرضك» matches the very text that says there is no form.
    // It reported a leak that was not there, which is the failure mode a body check is worst
    // at making visible.
    for (const [what, needle] of [
      ['the offer form', 'سجّل الدخول وقدّم عرضك'],
      ['an offer price field', 'مثال: 12000'],
      ['a report menu', 'إبلاغ'],
    ]) {
      if (requestPage.body.includes(needle)) fail(`request page shows ${what} in postgres mode`);
      else ok(`request page shows no ${what}`);
    }
  }

  // The old `/requests/{date}` address — the date WAS the identity — redirects to the slug.
  const oldRequest = await get(`/requests/${encodeURIComponent(R.oldAddress)}`);
  if ([301, 307, 308].includes(oldRequest.status)
      && decodeURIComponent(oldRequest.location ?? '').endsWith(`/requests/${R.slug}`)) {
    ok(`an old request address redirects to the slug (${oldRequest.status})`);
  } else fail(`an old request address answered ${oldRequest.status} → ${oldRequest.location}`);

  // A closed request HAS a page (OC-3, the owner's «publish all», 4 October 2026; e85c8c24): it stays reachable, so a
  // link to it does not rot, and is kept out of the index. Its description is public as an open one's is (0316), and
  // its site-access notes are its parties' alone (OC-3's fix, held by backend/api's request-shown.db test, not here).
  // This arm said "no page" until PRE-1, and "404 or noindex" let it pass on the noindex alone while its details
  // assertion failed; the status is read now, so the arm says what the page is meant to be.
  const closedPage = await get(`/requests/${R.closedSlug}`);
  if (closedPage.status === 200 && /noindex/.test(closedPage.body)) ok('a closed request is a page, kept out of the index (200, noindex)');
  else fail(`a closed request answered ${closedPage.status}${/noindex/.test(closedPage.body) ? '' : ' without noindex'}`);
  mustContain(closedPage.body, 'closed request page', { details: R.closedDetails });
  // Everything else the board never shows, a closed page does not show either: the description alone moved.
  const { closedDetails: _public, ...closedNever } = requestNever;
  mustNotContain(closedPage.body, 'closed request page', closedNever);

  // One awaiting review has no page.
  for (const [where, slug, details] of [
    ['pending request page', R.pendingSlug, R.pendingDetails],
  ]) {
    const r = await get(`/requests/${slug}`);
    if (r.status === 404) ok(`${where} is not a page (404)`);
    else fail(`${where} answered ${r.status}, not 404`);
    mustNotContain(r.body, where, { details, ...requestNever });
  }

  // The sitemap: open requests by slug, and neither the closed one nor the pending one.
  const requestMap = await get('/sitemap.xml');
  if (requestMap.status === 200) {
    mustContain(requestMap.body, 'sitemap', { requestSlug: `/requests/${R.slug}` });
    mustNotContain(requestMap.body, 'sitemap', {
      closedRequestSlug: `/requests/${R.closedSlug}`, pendingRequestSlug: `/requests/${R.pendingSlug}`,
      requestId: ids.openRequest, requestOldAddress: encodeURIComponent(R.oldAddress),
    });
  }

  // ## The contractors (8b)
  const C = S.contractor;
  if (!ids.tradeLabel) fail('the seed did not report the fixture trade');
  const contractorNever = {
    contractorLogin: C.loginPhone, contractorContact: C.contactPhone,
    secondLogin: C.secondLoginPhone, suspendedLogin: C.suspendedLoginPhone,
    suspendedName: C.suspendedName, aboutMe: C.aboutMe,
    contractorId: ids.liveContractor, secondContractorId: ids.secondContractor,
    // Any phone address at all, in either spelling a link can take.
    phoneLink: '/contractor/+966', phoneLinkEncoded: '/contractor/%2B966',
  };
  // PRESENCE FIRST: each page must show the fixture contractor's card before its absences
  // mean anything. A page still reading Firestore would render no card here, because the
  // image has no Firestore credentials, and every absence would pass (`mokawlon-47`).
  const city = encodeURIComponent('الرياض');
  const tradeSeg = encodeURIComponent(ids.tradeLabel ?? '');
  for (const [where, path, extra] of [
    ['contractor directory', '/contractors', {}],
    ['home contractor strip', '/', { stripHeading: 'المقاولون الأعلى تقييماً' }],
    ['contractor city page', `/contractors/${city}`, { jsonLd: 'LocalBusiness' }],
    ['contractor city-and-trade page', `/contractors/${city}/${tradeSeg}`,
     { jsonLd: 'LocalBusiness', second: C.secondName }],
    ['trade page', `/trades/${tradeSeg}`, { jsonLd: 'LocalBusiness' }],
  ]) {
    const r = await get(path);
    if (r.status !== 200) { fail(`${where} answered ${r.status}`); continue; }
    const { body } = withoutCursors(r.body, where);
    mustContain(body, where, { name: C.name, cardLink: `/contractor/${C.slug}`, ...extra });
    mustNotContain(body, where, contractorNever);
  }

  // ## The contractor's page (8c): the second contractor, who has the work and the review.
  // ON the page: their own login number, in the call and WhatsApp buttons and the
  // structured data (public by owner decision AQ). NOWHERE: the profile's other contact
  // number, which C2 does not publish, the reviewer's number, every other contractor's,
  // the hidden work, the ids, and any phone address.
  const pageNever = {
    contractorContact: C.contactPhone, firstLogin: C.loginPhone, suspendedLogin: C.suspendedLoginPhone,
    suspendedName: C.suspendedName, reviewerPhone: S.request.customerPhone, hiddenWork: C.hiddenWork,
    contractorId: ids.liveContractor, secondContractorId: ids.secondContractor,
    phoneLink: '/contractor/+966', phoneLinkEncoded: '/contractor/%2B966',
  };
  const contractorPage = await get(`/contractor/${C.secondSlug}`);
  if (contractorPage.status !== 200) fail(`contractor page answered ${contractorPage.status}`);
  else {
    mustContain(contractorPage.body, 'contractor page', {
      name: C.secondName, aboutMe: C.aboutMe, work: C.work, review: C.review,
      reviewer: S.request.customerName, callLink: `tel:${C.secondLoginPhone}`,
      canonical: `/contractor/${C.secondSlug}`,
      // The related rail rendered, as cards: the first contractor shares the trade and city.
      railCard: `/contractor/${C.slug}`,
    });
    mustNotContain(contractorPage.body, 'contractor page', pageNever);
    // NONE OF THE SIX FIRESTORE WIDGETS: each is keyed by the contractor's phone (8c).
    for (const [what, needle] of [['the chat button', 'مراسلة داخل المنصة'], ['a report menu', 'إبلاغ']]) {
      if (contractorPage.body.includes(needle)) fail(`contractor page shows ${what} in postgres mode`);
      else ok(`contractor page shows no ${what}`);
    }
  }

  // Addresses: the OLD PHONE ADDRESS and the uuid redirect permanently to the name slug, and
  // the redirect carries no number (owner, 18 September 2026).
  for (const [where, path] of [
    ['contractor phone address', `/contractor/${encodeURIComponent(C.secondLoginPhone)}`],
    ['contractor phone address, unencoded', `/contractor/${C.secondLoginPhone}`],
    ['contractor uuid address', `/contractor/${ids.secondContractor}`],
  ]) {
    const r = await get(path);
    const dest = decodeURIComponent(r.location ?? '');
    if (r.status === 308 && dest.endsWith(`/contractor/${C.secondSlug}`)) ok(`${where} redirects permanently to the slug`);
    else fail(`${where} answered ${r.status} → ${r.location}`);
    if (dest.includes('552160014')) fail(`${where}: the redirect carries the phone from the address`);
    else ok(`${where}: the redirect carries no phone`);
  }

  // The sitemap (8d): both live contractors by NAME address, and no number anywhere in it —
  // the Firestore sitemap listed every contractor by `/contractor/+9665…`.
  const contractorMap = await get('/sitemap.xml');
  if (contractorMap.status !== 200) fail(`sitemap answered ${contractorMap.status}`);
  else {
    mustContain(contractorMap.body, 'sitemap', {
      contractorSlug: `/contractor/${C.slug}`, secondContractorSlug: `/contractor/${C.secondSlug}`,
    });
    mustNotContain(contractorMap.body, 'sitemap', {
      suspendedContractorSlug: `/contractor/${C.suspendedSlug}`,
      phoneLink: '/contractor/+966', phoneLinkEncoded: '/contractor/%2B966',
      contractorLogin: '552160012', secondLogin: '552160014', suspendedLogin: '552160015',
      contractorId: ids.liveContractor, secondContractorId: ids.secondContractor,
    });
  }

  // A suspended contractor has no page, and does not name themselves.
  const suspendedPage = await get(`/contractor/${C.suspendedSlug}`);
  if (suspendedPage.status === 404) ok('a suspended contractor has no page (404)');
  else fail(`a suspended contractor's page answered ${suspendedPage.status}, not 404`);
  mustNotContain(suspendedPage.body, 'the suspended contractor page', { suspendedName: C.suspendedName, suspendedLogin: C.suspendedLoginPhone });

  // ## The ideas gallery and a photograph's page (10). The maker is the second contractor:
  // their NAME and their name address, never their number. Nowhere: any contractor's login,
  // the hidden work, the suspended contractor's work, the profile contact, the account ids,
  // and any phone address.
  const ideaNever = {
    firstLogin: C.loginPhone, secondLogin: C.secondLoginPhone, suspendedLogin: C.suspendedLoginPhone,
    contractorContact: C.contactPhone, hiddenWork: C.hiddenWork, suspendedWork: C.suspendedWork,
    contractorId: ids.liveContractor, secondContractorId: ids.secondContractor,
    phoneLink: '/contractor/+966', phoneLinkEncoded: '/contractor/%2B966',
  };
  const gallery = await get('/ideas');
  if (gallery.status !== 200) fail(`ideas gallery answered ${gallery.status}`);
  else {
    mustContain(gallery.body, 'ideas gallery', { work: C.work, workLink: `/ideas/${ids.liveWork}`, maker: C.secondName });
    mustNotContain(gallery.body, 'ideas gallery', ideaNever);
  }
  const ideaPage = await get(`/ideas/${ids.liveWork}`);
  if (ideaPage.status !== 200) fail(`idea page answered ${ideaPage.status}`);
  else {
    mustContain(ideaPage.body, 'idea page', {
      work: C.work, maker: C.secondName, makerLink: `/contractor/${C.secondSlug}`, canonical: `/ideas/${ids.liveWork}`,
    });
    mustNotContain(ideaPage.body, 'idea page', ideaNever);
    if (ideaPage.body.includes('إبلاغ')) fail('idea page shows a report menu in postgres mode');
    else ok('idea page shows no report menu');
  }
  // The home page's trust strip (10): rendered from C5, so its label is present. The image
  // has no Firestore credentials, so a strip still reading Firestore renders nothing.
  const statsHome = await get('/');
  if (statsHome.status === 200) mustContain(statsHome.body, 'home trust strip', { label: 'مقاول مسجّل' });
  else fail(`home answered ${statsHome.status}`);

  // The OLD address, as the live gallery linked it: the image URL, percent-encoded.
  const oldIdea = await get(`/ideas/${encodeURIComponent(C.workImage)}`);
  if (oldIdea.status === 308 && (oldIdea.location ?? '').endsWith(`/ideas/${ids.liveWork}`)) {
    ok('an old idea address redirects permanently to the id');
  } else fail(`an old idea address answered ${oldIdea.status} → ${oldIdea.location}`);

  // ## Sponsored adverts (9)
  const A = S.ad;
  // Forbidden on EVERY ad surface: the publisher's login number and name (core names no
  // publisher), the legacy contact column the live view does not carry, the review note,
  // the maps link (no ad surface shows one), the typed district, the ids, the adverts the
  // view refuses, and any phone address.
  const adNever = {
    loginPhone: S.loginPhone, publisherName: S.ownerName, legacyContact: A.legacyContact,
    reviewNote: A.reviewNote, locationUrl: A.locationUrl, districtRaw: A.districtRaw,
    adId: ids.liveAd, pendingTitle: A.pendingTitle, expiredTitle: A.expiredTitle,
    phoneLink: '/contractor/+966', phoneLinkEncoded: '/contractor/%2B966',
  };
  const adHome = await get('/');
  if (adHome.status !== 200) fail(`home answered ${adHome.status}`);
  else {
    // Presence first: the strip rendered from Postgres, or its absences prove nothing.
    mustContain(adHome.body, 'home ad strip', { adTitle: A.title, adLink: `/ads/${A.slug}`, adPrice: A.priceText });
    mustNotContain(adHome.body, 'home ad strip', { ...adNever, contactPhone: A.contactPhone, details: A.details });
  }
  const adPage = await get(`/ads/${A.slug}`);
  if (adPage.status !== 200) fail(`ad page answered ${adPage.status}`);
  else {
    mustContain(adPage.body, 'ad page', {
      adTitle: A.title, details: A.details, callLink: `tel:${A.contactPhone}`, adPrice: A.priceText,
      canonical: `/ads/${A.slug}`,
    });
    mustNotContain(adPage.body, 'ad page', adNever);
    if (adPage.body.includes('إبلاغ')) fail('ad page shows a report menu in postgres mode');
    else ok('ad page shows no report menu');
  }
  for (const [where, path] of [['ad old address', `/ads/${A.oldAddress}`], ['ad uuid address', `/ads/${ids.liveAd}`]]) {
    const r = await get(path);
    if (r.status === 308 && decodeURIComponent(r.location ?? '').endsWith(`/ads/${A.slug}`)) ok(`${where} redirects permanently to the slug`);
    else fail(`${where} answered ${r.status} → ${r.location}`);
  }
  for (const [where, slug, title] of [['pending ad page', A.pendingSlug, A.pendingTitle],
                                      ['expired ad page', A.expiredSlug, A.expiredTitle]]) {
    const r = await get(`/ads/${slug}`);
    if (r.status === 404) ok(`${where} is not a page (404)`);
    else fail(`${where} answered ${r.status}, not 404`);
    mustNotContain(r.body, where, { title, ...adNever });
  }

  // The map's pins: exactly the pin keys, the slug as id.
  const pins = await get('/api/properties/pins');
  if (pins.status !== 200) fail(`pins answered ${pins.status}`);
  else {
    const json = JSON.parse(pins.body);
    const mine = json.features.find((f) => f.properties.title === S.title);
    if (!mine) fail('the live advert has no pin');
    else {
      const keys = Object.keys(mine.properties).sort().join(',');
      const want = 'city,district,id,lat,lng,offer,offerGroup,price,priceUnit,thumb,title,type';
      if (keys === want) ok('a pin carries exactly the pin keys'); else fail(`a pin carries ${keys}`);
      if (mine.properties.id === S.slug) ok('a pin links by slug'); else fail(`a pin links by ${mine.properties.id}`);
    }
    const { lng: _lng, lat: _lat, ...pinNever } = cardNever;
    mustNotContain(pins.body, 'pins', pinNever);
    if (pins.body.includes(S.lng) && pins.body.includes(S.lat)) ok('pins carry the coordinate, where it belongs');
    else fail('pins do not carry the coordinate — the fixture was not read');
  }
}

if (mode === 'seed') await seed();
else if (mode === 'check') await check();
else { console.error('usage: public-reads-body-check.mjs seed|check'); process.exitCode = 2; }
