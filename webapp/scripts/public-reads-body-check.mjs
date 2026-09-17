// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RAW RESPONSE BODY CHECK for public pages in postgres mode (5g).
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
//  - the advertised contact number and the description, on the DETAIL page only.

import pg from 'pg';

const OWNER_URL = process.env.OWNER_URL;
const BASE_URL = (process.env.BASE_URL ?? '').replace(/\/$/, '');
const mode = process.argv[2];

// ASCII sentinels, so no escaping in HTML or in the RSC payload can hide them. The two
// phones are declared in backend/etl/fixtures/known-numbers.txt.
const S = {
  loginPhone: '+966552160001',
  contactPhone: '+966552160002',
  ownerName: 'BODYCHECK Advertiser',
  title: 'BODYCHECK-LIVE-VILLA',
  rentTitle: 'BODYCHECK-LIVE-RENT',
  pendingTitle: 'BODYCHECK-PENDING-TITLE',
  description: 'BODYCHECK-DESCRIPTION-SENTINEL',
  districtRaw: 'BODYCHECK-TYPED-DISTRICT',
  nationalAddress: 'BODYCHECK-NATADDR',
  specValue: 'BODYCHECK-SPEC-INJECTED',
  reviewNote: 'BODYCHECK-REVIEW-NOTE',
  rightsNotes: 'BODYCHECK-RIGHTS-NOTES',
  legacyKey: 'BodycheckFsAutoId001',
  oldAddress: 'BodycheckOldDocId002', // 20 letters and digits: a Firestore auto-id's shape
  slug: 'bodycheck-villa-riyadh',
  rentSlug: 'bodycheck-rent-riyadh',
  pendingSlug: 'bodycheck-pending',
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
    await db.query(`DELETE FROM legacy_slugs WHERE old_slug = $1`, [S.oldAddress]);
    await db.query(`DELETE FROM accounts WHERE phone = $1`, [S.loginPhone]);
    await db.query('COMMIT');

    const owner = (await db.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1, $2, 'bodycheck-owner') RETURNING id`,
      [S.loginPhone, S.ownerName])).rows[0].id;
    const riyadh = (await db.query(`SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'`)).rows[0];
    const olaya = (await db.query(`SELECT id FROM districts WHERE city_id = $1 AND name_ar = 'العليا'`, [riyadh.id])).rows[0];

    const advert = async ({ slug, title, offerType, offerGroup, approve, legacyKey = null }) => {
      await db.query('BEGIN');
      const id = (await db.query(
        `INSERT INTO properties (owner_id, slug, legacy_key, title, description, property_type, offer_type,
                                 offer_group, city_id, region_id, district_id, district_raw, location,
                                 location_url, national_address, contact_phone, price, area, specs,
                                 ad_license_number, ad_license_expiry, rights_notes)
         VALUES ($1,$2,$3,$4,$5,'villa',$6,$7,$8,$9,$10,$11, point(46.68, 24.69),
                 'https://maps.app.goo.gl/bodycheck', $12, $13, 2500000, 400, $14::jsonb,
                 '7200099001', '2999-01-01', $15) RETURNING id`,
        [owner, slug, legacyKey, title, S.description, offerType, offerGroup, riyadh.id, riyadh.region_id,
         olaya.id, S.districtRaw, S.nationalAddress, S.contactPhone,
         JSON.stringify({ bathrooms: 3, callMe: S.specValue }), S.rightsNotes])).rows[0].id;
      await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
        ($1,1,'https://firebasestorage.googleapis.com/v0/b/x/o/a.webp'),
        ($1,2,'https://firebasestorage.googleapis.com/v0/b/x/o/b.webp'),
        ($1,3,'https://firebasestorage.googleapis.com/v0/b/x/o/c.webp')`, [id]);
      await db.query('COMMIT');
      if (approve) {
        await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), review_note = $2,
                               expires_at = now() + interval '60 days' WHERE id = $1`, [id, S.reviewNote]);
      }
      return id;
    };
    // More live sale adverts than one board page holds, created FIRST so the fixture's own adverts are the newest and on page one — and so the board carries a CURSOR and
    // the allowlist above is exercised rather than trivially satisfied.
    for (let i = 1; i <= 13; i++) {
      await advert({ slug: `bodycheck-filler-${i}`, title: `BODYCHECK-FILLER-${i}`, offerType: 'sale', offerGroup: 'sale', approve: true });
    }
    const live = await advert({ slug: S.slug, title: S.title, offerType: 'sale', offerGroup: 'sale', approve: true, legacyKey: S.legacyKey });
    await advert({ slug: S.rentSlug, title: S.rentTitle, offerType: 'yearlyRent', offerGroup: 'rent', approve: true });
    await advert({ slug: S.pendingSlug, title: S.pendingTitle, offerType: 'sale', offerGroup: 'sale', approve: false });
    await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('property', $1, $2)`,
      [S.oldAddress, live]);
    console.log(JSON.stringify({ owner, live }));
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
  let n = 0;
  const out = body.replace(/(after=|\\?"next\\?":\\?")([A-Za-z0-9_%-]{16,})/g, (m, key, value) => {
    n++;
    if (!decode(value)) fail(`${where}: a cursor that is not [sort, key, id]: ${value.slice(0, 40)}`);
    return key;
  });
  return { body: out, cursors: n };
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
  const ids = JSON.parse(process.env.FIXTURE_IDS ?? '{}');
  const never = {
    loginPhone: S.loginPhone, nationalAddress: S.nationalAddress, specValue: S.specValue,
    reviewNote: S.reviewNote, pendingTitle: S.pendingTitle, ownerId: ids.owner,
  };
  const cardNever = {
    ...never, description: S.description, contactPhone: S.contactPhone, districtRaw: S.districtRaw,
    rightsNotes: S.rightsNotes, legacyKey: S.legacyKey, advertiserName: S.ownerName, liveId: ids.live,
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
    if (cursors) ok(`${where}: ${cursors} cursor value(s) allowlisted, each [sort, key, id]`);
    else if (where === 'board') fail('the board carries no cursor, so the cursor allowlist was never exercised');
  }

  // The property page: what a visitor is meant to see there, and still not the rest.
  const page = await get(`/properties/${S.slug}`);
  if (page.status !== 200) fail(`property page answered ${page.status}`);
  else {
    mustContain(page.body, 'property page', {
      title: S.title, description: S.description, contactPhone: S.contactPhone, advertiserName: S.ownerName,
      district: 'العليا',
    });
    mustNotContain(page.body, 'property page', { ...never, districtRaw: S.districtRaw, liveId: ids.live });
    // Allowlisted by name: the Firestore id rides as writeId for Save; nowhere else.
    ok(`property page: writeId (${S.legacyKey}) ${page.body.includes(S.legacyKey) ? 'present, allowlisted' : 'absent'}`);
  }

  // Addresses: the uuid and an old Firestore id redirect to the slug; not live is 404.
  for (const [where, path] of [['uuid address', `/properties/${ids.live}`], ['old address', `/properties/${S.oldAddress}`]]) {
    const r = await get(path);
    if ([301, 307, 308].includes(r.status) && (r.location ?? '').endsWith(`/properties/${S.slug}`)) ok(`${where} redirects to the slug (${r.status})`);
    else fail(`${where} answered ${r.status} → ${r.location}`);
  }
  // NOT A 404 STATUS, AND THAT IS DECLARED: `properties/loading.tsx` streams the shell
  // before the page can call notFound(), so the status is already 200 — the Firestore
  // page has always answered the same. What must hold is that the page is not the
  // advert, and tells crawlers not to index it.
  const pending = await get(`/properties/${S.pendingSlug}`);
  if (pending.status === 404 || /noindex/.test(pending.body)) ok(`a pending advert is not a page (${pending.status}, noindex)`);
  else fail(`a pending advert answered ${pending.status} without noindex`);
  mustNotContain(pending.body, 'the not-found page', { ...never, title: S.pendingTitle });

  // The sitemap: live adverts by slug.
  const map = await get('/sitemap.xml');
  if (map.status !== 200) fail(`sitemap answered ${map.status}`);
  else {
    mustContain(map.body, 'sitemap', { slug: `/properties/${S.slug}` });
    mustNotContain(map.body, 'sitemap', { pendingSlug: `/properties/${S.pendingSlug}`, liveId: ids.live, legacyKey: S.legacyKey });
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
    mustNotContain(pins.body, 'pins', cardNever);
  }
}

if (mode === 'seed') await seed();
else if (mode === 'check') await check();
else { console.error('usage: public-reads-body-check.mjs seed|check'); process.exitCode = 2; }
