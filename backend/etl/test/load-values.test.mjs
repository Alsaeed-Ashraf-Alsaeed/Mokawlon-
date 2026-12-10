// منصة مقاولون — values the loaders translate on the way in, driven end to end.
//
// Two translations, each once a defect: a zero price, and a listing's enum wire values.
//
// ## A Firestore zero price loads as NO price, on properties and listings
//
// Firestore stores «السعر عند الطلب» / «على السوم» as `price: 0`. Postgres says "not
// stated" with NULL, and both boards are built on that: the price orders put NULL last
// and a price range excludes it. Both loaders wrote `data.price ?? null`, which keeps the
// zero, so an unpriced advert sorted first under «الأقل سعرًا» and matched every range
// with a floor of 0 — and L4 compared `Number(r.price)` with `Number(d.price ?? 0)`, which
// is 0 either way, so the verifier could not see it. See `src/price.mjs`.
//
// Driven end to end over a fabricated export, in one rolled-back transaction as the
// pipeline. The harness is the one `test/transitions.db.test.mjs` carries — moved there from
// the plans loader's test, retired with it (pathwalk D5a) — whose header argues it, and
// why no database is a failure unless `MK_DB_OPTIONAL=1` says otherwise.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import * as properties from '../src/load/properties.mjs';
import * as listings from '../src/load/listings.mjs';
import * as notifications from '../src/load/notifications.mjs';
import * as requests from '../src/load/requests.mjs';
import * as accounts from '../src/load/accounts.mjs';
import * as ads from '../src/load/ads.mjs';
import * as moderation from '../src/load/moderation.mjs';
import * as contractors from '../src/load/contractors.mjs';
import * as complaints from '../src/load/complaints.mjs';
import * as social from '../src/load/social.mjs';
import * as reviewsLoader from '../src/load/reviews.mjs';
import * as chats from '../src/load/chats.mjs';
import * as jobs from '../src/load/jobs.mjs';
import { digitsOf } from '../src/phone-identity.mjs';
import {
  propertiesMatchSource, listingsMatchSource, adsMatchSource, socialLinksMatchSource, applicationsMatchSource, contractorsMatchSource,
  ratingsRecount, countersRecompute, DB_VERIFIERS, complaintsMatchSource, requestsMatchSource, reportsMatchSource,
  chatsMatchSource, messagesMatchSource, notificationsMatchSource, socialMatchSource, accountsMatchSource,
  verificationMatchSource, jobsMatchSource, cataloguePairsExist,
} from '../src/verifiers.mjs';
import { FLAGS } from '../src/quarantine.mjs';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let db = null, dir = null, why = '';

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mk-prices-'));
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — the price checks below would have skipped`);
    return;
  }
  db = new pg.Client({ connectionString: CONN });
  // An unreachable database that was NAMED fails whatever MK_DB_OPTIONAL says (transitions.db.test.mjs).
  await db.connect();
});
after(async () => {
  await db?.end();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function needDb(t) {
  if (db) return false;
  console.log(`NO DATABASE — zero prices are NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

async function asPipeline(body) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    return await body();
  } finally { await db.query('ROLLBACK'); }
}

/** Built, never typed: `+96650000000N` is the invented shape the fixtures use (known-numbers.txt). */
const phone = (n) => '+9665' + String(n).padStart(8, '0');

const write = (name, docs) =>
  writeFileSync(join(dir, `${name.replace(/[*/]/g, '_')}.jsonl`),
                docs.map((d) => JSON.stringify(d)).join('\n') + (docs.length ? '\n' : ''));

async function owner(tag) {
  const p = phone(90 + tag);
  await db.query('INSERT INTO accounts (phone, legacy_phone) VALUES ($1, $1)', [p]);
  return p;
}

const newRun = async (collection) => (await db.query(
  'INSERT INTO migration_runs (collection) VALUES ($1) RETURNING id', [collection])).rows[0].id;

/** What each fabricated price loads as — keyed by the document id, read back through the identity map. */
async function loadedPrices(entity) {
  const { rows } = await db.query(
    `SELECT m.source_path, t.price FROM migration_id_map m JOIN ${entity} t ON t.id = m.entity_id
      WHERE m.entity = $1`, [entity]);
  return Object.fromEntries(rows.map((r) => [r.source_path.split('/').pop(), r.price === null ? null : Number(r.price)]));
}

// The zero Firestore writes, a real price and an absent one — kept apart from the values
// no price column accepts at all (a negative, words), because those fail the INSERT on
// their own and a test mixing them in is killed by that failure rather than by the zero.
const MAIN = { zero: 0, real: 1500, absent: undefined };
const MAIN_WANT = { zero: null, real: 1500, absent: null };
const ODD = { negative: -5, words: 'على السوم' };
const ODD_WANT = { negative: null, words: null };

const LOADERS = {
  properties: {
    run: properties.run, collection: 'properties',
    // wanted: no licence fields needed.
    data: (who, id) => ({ ownerPhone: who, title: `عقار ${id} للاختبار`, status: 'pending',
                          propertyType: 'apartment', offerType: 'wantedBuy', offerGroup: 'wanted' }),
  },
  listings: {
    run: listings.run, collection: 'listings',
    data: (who, id) => ({ ownerPhone: who, title: `عرض ${id} للاختبار`, status: 'pending',
                          category: 'cement', offerType: 'sale', offerGroup: 'sale' }),
  },
};

let tag = 0;
async function loadPrices(entity, prices) {
  const l = LOADERS[entity];
  const who = await owner(++tag);
  const docs = Object.entries(prices).map(([id, price]) => ({
    path: `${l.collection}/${id}`, id,
    data: { ...l.data(who, id), ...(price === undefined ? {} : { price }) },
  }));
  write(l.collection, docs);
  write('*/goods', []);
  const out = await l.run({ sql: db, dir, runId: await newRun(l.collection), log: () => {} });
  assert.equal(out.loaded, docs.length, `CONTROL: every fabricated ${entity} row loaded: ` + JSON.stringify(out));
  return loadedPrices(entity);
}

for (const entity of Object.keys(LOADERS)) {
  test(`${entity}: a zero or absent price loads as NULL, a real one as itself`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => assert.deepEqual(await loadPrices(entity, MAIN), MAIN_WANT));
  });
  test(`${entity}: a negative or worded price loads as NULL too, rather than failing the row`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => assert.deepEqual(await loadPrices(entity, ODD), ODD_WANT));
  });
}

// ## A reviewed or decided property loads with a review time (0315; rev, S-2 F1)
//
// Firestore can name who reviewed a property and not when, and can hold a decided one with no date
// at all. `properties_check3` wants a reviewer or a time on every row that is not pending, and 0315
// makes a reviewer need a time; so the loader writes one wherever either holds — the posting time,
// or with no readable date 1 January 2000, Riyadh — keeps the reviewer, and flags the row. The
// first version dropped the reviewer when there was no date: a REJECTED row was then left with
// neither, and that one document threw out of the loop and stopped every property loading.
test('properties: a reviewed or decided row with no review time loads with a stand-in — the posting time, else 2000-01-01 — keeps its reviewer and is flagged, and no row stops the load', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const mod = await owner(++tag);
    const base = LOADERS.properties.data(who, 'rv');
    const ROWS = [
      // The control: a recorded review time is the time, and is not flagged.
      ['recorded', { status: 'rejected', reviewedBy: mod, reviewedAt: '2026-01-03T00:00:00Z', date: '2026-01-02T03:04:05Z' }],
      ['dated', { status: 'rejected', reviewedBy: mod, date: '2026-01-02T03:04:05Z' }],
      ['undated', { status: 'pending', reviewedBy: mod }],
      // rev's: rejected, a reviewer, and no usable date — none at all, or words.
      ['rejected-undated', { status: 'rejected', reviewedBy: mod }],
      ['rejected-textdate', { status: 'rejected', reviewedBy: mod, date: 'قبل يومين' }],
      // rev's sibling, older than 0315: rejected with no reviewer and no date either.
      ['rejected-nobody', { status: 'rejected' }],
      // Pending with nobody: no time is needed, and none is written.
      ['pending-nobody', { status: 'pending' }],
    ];
    write('properties', ROWS.map(([id, d]) => ({ path: `properties/${id}`, id, data: { ...base, ...d } })));
    write('*/goods', []);
    const out = await properties.run({ sql: db, dir, runId: await newRun('properties'), log: () => {} });
    assert.equal(out.loaded, ROWS.length, 'every row loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('review_time_assumed'), 5, 'the five stand-ins are flagged; the recorded time and the pending row are not');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 2) AS id,
              to_char(p.reviewed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS at,
              p.reviewed_at = p.posted_at AS at_posting, a.phone
         FROM migration_id_map m JOIN properties p ON p.id = m.entity_id LEFT JOIN accounts a ON a.id = p.reviewed_by
        WHERE m.entity = 'properties' AND m.source_path = ANY($1) ORDER BY 1`, [ROWS.map(([id]) => `properties/${id}`)]);
    assert.deepEqual(rows, [
      { id: 'dated', at: '2026-01-02 06:04', at_posting: true, phone: mod },
      { id: 'pending-nobody', at: null, at_posting: null, phone: null },
      { id: 'recorded', at: '2026-01-03 03:00', at_posting: false, phone: mod },
      // The posting time stands in for the review time, and with no readable date both are the stand-in
      // (LB-6a); before it, the posting time was the load's clock and the two differed.
      { id: 'rejected-nobody', at: '2000-01-01 00:00', at_posting: true, phone: null },
      { id: 'rejected-textdate', at: '2000-01-01 00:00', at_posting: true, phone: mod },
      { id: 'rejected-undated', at: '2000-01-01 00:00', at_posting: true, phone: mod },
      { id: 'undated', at: '2000-01-01 00:00', at_posting: true, phone: mod },
    ]);
  });
});

// ## An advert REGA's check refuses moves over switched off, and the load goes on (rev, PL; 0322)
//
// `properties_check1` wants, on every SHOWN advert that is not a `wanted`, a licence number, a licence
// expiry and, for a broker or an agent, a FAL licence number. The loader passed what Firestore held,
// the INSERT threw 23514, and in a load that is one transaction that rolled back EVERY collection —
// while sweep.mjs said the loader quarantined such a row. PL parked it; the owner decided (8 October
// 2026) it moves over SWITCHED OFF, on no board, for its owner to complete. rev's five shapes, each
// alone in its own rolled-back transaction so one cannot hide another, and the two that load as they are.
const SALE = (who, id) => ({ ownerPhone: who, title: `شقة ${id} للبيع`, propertyType: 'apartment',
                             offerType: 'sale', offerGroup: 'sale', adLicenseNumber: '7200000001',
                             adLicenseExpiry: '2027-12-31' });
const LICENCE_SHAPES = [
  ['an approved advert with no expiry field', { status: 'approved', adLicenseExpiry: undefined }, true],
  ['a pending advert with an empty expiry', { status: 'pending', adLicenseExpiry: '' }, true],
  ['a rejected advert with its expiry in words', { status: 'rejected', adLicenseExpiry: 'قريبًا' }, true],
  ['an approved advert with an expiry and no number', { status: 'approved', adLicenseNumber: undefined }, true],
  ['an approved broker with no FAL number', { status: 'approved', advertiserRole: 'broker' }, true],
  ['a licensed sale', { status: 'approved' }, false],
  ['a wanted post with no licence', { status: 'approved', offerType: 'wantedBuy', offerGroup: 'wanted',
                                       adLicenseNumber: undefined, adLicenseExpiry: undefined }, false],
];
for (const [name, over, switchedOff] of LICENCE_SHAPES) {
  test(`properties: ${name} ${switchedOff ? 'loads switched off, flagged, and the load goes on' : 'loads as it is'} (rev, PL; 0322)`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => {
      const who = await owner(++tag);
      const data = Object.fromEntries(Object.entries({ ...SALE(who, tag), ...over }).filter(([, v]) => v !== undefined));
      write('properties', [{ path: 'properties/licence', id: 'licence', data }]);
      write('*/goods', []);
      const out = await properties.run({ sql: db, dir, runId: await newRun('properties'), log: () => {} });
      assert.deepEqual([out.loaded, out.quarantined], [1, 0], JSON.stringify(out));
      assert.equal(out.flags.get('licence_incomplete') ?? 0, switchedOff ? 1 : 0);
      const { rows: [r] } = await db.query(
        `SELECT p.is_active, p.licence_retired_at IS NOT NULL AS retired FROM migration_id_map m
           JOIN properties p ON p.id = m.entity_id WHERE m.entity = 'properties' AND m.source_path = 'properties/licence'`);
      assert.deepEqual(r, switchedOff ? { is_active: false, retired: true } : { is_active: true, retired: false });
    });
  });
}

// And ONLY that refusal moves an advert over switched off. Any other still stops the load, loudly, as
// it did: a retry that swallowed every error would turn a broken loader into a quiet one.
for (const [name, over, code] of [
  ['another CHECK (a title too short)', { title: 'شقة' }, '23514'],
  ['a foreign key (an offer pair the catalogue lacks)', { offerType: 'sale', offerGroup: 'rent' }, '23503'],
]) {
  test(`properties: ${name} still stops the load — only properties_check1 is moved over switched off (rev, PL)`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => {
      const who = await owner(++tag);
      write('properties', [{ path: 'properties/other', id: 'other', data: { ...SALE(who, tag), status: 'approved', ...over } }]);
      write('*/goods', []);
      await assert.rejects(properties.run({ sql: db, dir, runId: await newRun('properties'), log: () => {} }),
        (e) => e.code === code, `${name} was switched off or swallowed instead of stopping the load`);
    });
  });
}

// ## A property's enum values load as Firebase read them (rev, PL)
//
// The status, the deal status and the advertiser's role are cast in the INSERT, so a value the type
// does not list failed it with 22P02 and rolled back the whole load. The app falls back — pending,
// available, owner — for a value it does not name, so the loader does the same and flags the row.
// The deal status and role are trimmed, as the app trims them. An approval is NOT: both boards matched
// the status exactly, so a padded ` approved ` was never listed, and it loads pending for a moderator
// rather than published (rev, PL LOW). A padded ` rejected ` publishes nothing either way, so it is
// trimmed and stays rejected (rev, PL). L4 expects the same.
test('properties: an unknown status, deal status or role loads as Firebase read it, flagged; a padded approval loads pending; known ones load as themselves (rev, PL)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const base = LOADERS.properties.data(who, 'enum');
    const ROWS = [
      ['unknown', { status: 'active', dealStatus: 'sold', advertiserRole: 'developer' }],
      ['padded', { status: ' approved ', dealStatus: ' reserved ', advertiserRole: ' broker ' }],
      ['padded-rejection', { status: ' rejected ' }],
      ['known', { status: 'approved', dealStatus: 'reserved', advertiserRole: 'broker' }],
    ];
    write('properties', ROWS.map(([id, d]) => ({ path: `properties/${id}`, id, data: { ...base, ...d } })));
    write('*/goods', []);
    const out = await properties.run({ sql: db, dir, runId: await newRun('properties'), log: () => {} });
    assert.equal(out.loaded, 4, 'all four loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('enum_value_unknown'), 2, 'the unknown row and the padded approval are flagged, the others not');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 2) AS id, p.status::text AS status, p.deal_status::text AS deal,
              p.advertiser_role::text AS role
         FROM migration_id_map m JOIN properties p ON p.id = m.entity_id
        WHERE m.entity = 'properties' AND m.source_path = ANY($1) ORDER BY 1`, [ROWS.map(([id]) => `properties/${id}`)]);
    assert.deepEqual(rows, [
      { id: 'known', status: 'approved', deal: 'reserved', role: 'broker' },
      { id: 'padded', status: 'pending', deal: 'reserved', role: 'broker' },
      { id: 'padded-rejection', status: 'rejected', deal: 'available', role: 'owner' },
      { id: 'unknown', status: 'pending', deal: 'available', role: 'owner' },
    ]);
    const statusMismatch = (row, data) => propertiesMatchSource.compare(row, data, { path: 'properties/z', id: 'z' })
      .filter(([label, got, want]) => label === 'status' && got != want);   // eslint-disable-line eqeqeq
    assert.deepEqual(statusMismatch({ status: 'pending' }, { status: 'active' }), [], 'L4 refused the fallback');
    assert.deepEqual(statusMismatch({ status: 'pending' }, { status: ' approved ' }), [], 'L4 refused a padded approval held back');
    assert.equal(statusMismatch({ status: 'approved' }, { status: ' approved ' }).length, 1, 'L4 accepted a padded approval published');
    assert.deepEqual(statusMismatch({ status: 'rejected' }, { status: ' rejected ' }), [], 'L4 refused a padded rejection kept rejected');
    assert.equal(statusMismatch({ status: 'pending' }, { status: 'approved' }).length, 1, 'L4 accepted a lost approval');
  });
});

// A switched-off advert is tried twice — once as Firebase held it, refused, and once switched off —
// and its flags and part-rows are recorded ONCE, after the attempt that kept it (rev, PL). rev's probe:
// a rejected advert with no expiry, no review time, an unknown deal status and a city and a district
// nobody knows. (`city_unmapped` was 2 for the one row until LB: a `q.flag` beside the part-row's own.)
test('properties: a switched-off advert records its flags and its part-row once, not once per attempt (rev, PL)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const data = { ...SALE(who, tag), status: 'rejected', dealStatus: 'sold', city: 'مدينة لا يعرفها أحد', district: 'حي لا يعرفه أحد' };
    delete data.adLicenseExpiry;
    write('properties', [{ path: 'properties/switched', id: 'switched', data }]);
    write('*/goods', []);
    const out = await properties.run({ sql: db, dir, runId: await newRun('properties'), log: () => {} });
    assert.deepEqual([out.loaded, out.quarantined], [1, 0], JSON.stringify(out));
    // Undated too, so its posting time is the stand-in, flagged once like the rest (LB-6a).
    assert.deepEqual(Object.fromEntries(out.flags), {
      licence_incomplete: 1, enum_value_unknown: 1, review_time_assumed: 1, city_unmapped: 1, district_unmapped: 1,
      post_time_assumed: 1,
    }, 'a flag was recorded per attempt, or not at all');
    assert.deepEqual((await db.query(
      "SELECT source_path, reason FROM migration_quarantine WHERE collection = 'properties' AND source_path LIKE 'properties/switched%' ORDER BY 1")).rows,
      [{ source_path: 'properties/switched#location', reason: 'location_unresolved' }], 'the part-row was recorded per attempt, or not at all');
  });
});

// ## A city nobody knows is counted once, and its string parked once (LB)
//
// Four loaders recorded an unmapped city twice: `q.flag('city_unmapped')`, and then the part-row that
// parks the string, whose last argument flags `city_unmapped` again. Every count of unmapped cities
// they reported was double. Each loader, one document with a city nobody knows.
const NOWHERE = 'مدينة لا يعرفها أحد';
const UNMAPPED = {
  accounts: { run: accounts.run, source: 'users', doc: (p) => ({ path: `users/${p}`, id: p, data: { name: 'حساب للاختبار', location: NOWHERE } }) },
  ads: { run: ads.run, source: 'sponsoredAds', doc: (p) => ({ path: 'sponsoredAds/nowhere', id: 'nowhere', data: { publisherPhone: p, title: 'إعلان للاختبار', details: 'تفاصيل', location: NOWHERE, status: 'pending' } }) },
  listings: { run: listings.run, source: 'listings', doc: (p) => ({ path: 'listings/nowhere', id: 'nowhere', data: { ...LOADERS.listings.data(p, 'nowhere'), city: NOWHERE } }) },
  properties: { run: properties.run, source: 'properties', doc: (p) => ({ path: 'properties/nowhere', id: 'nowhere', data: { ...LOADERS.properties.data(p, 'nowhere'), city: NOWHERE } }) },
};
for (const [entity, l] of Object.entries(UNMAPPED)) {
  test(`${entity}: a city nobody knows is counted once, and its string parked once (LB)`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => {
      // The accounts loader makes the account itself; the others need one to belong to.
      const who = entity === 'accounts' ? phone(90 + ++tag) : await owner(++tag);
      const d = l.doc(who);
      write(l.source, [d]);
      write('*/goods', []);
      const out = await l.run({ sql: db, dir, runId: await newRun(l.source), log: () => {} });
      assert.equal(out.loaded, 1, `CONTROL: the ${entity} document loaded: ` + JSON.stringify(out));
      assert.equal(out.flags.get('city_unmapped'), 1, `an unmapped city was counted ${out.flags.get('city_unmapped')} times`);
      assert.equal(Number((await db.query(
        "SELECT count(*) FROM migration_quarantine WHERE source_path = $1 AND reason = 'location_unresolved'",
        [`${d.path}#location`])).rows[0].count), 1, 'the string was not parked exactly once');
    });
  });
}

// ## A status is read as Firebase read it, and an approval carries a review time (LB)
//
// Both loaders cast the raw string, so one status the type does not list rolled back the whole load,
// and so did an approved row with no review time (`status <> 'approved' OR reviewed_at IS NOT NULL`,
// 0090 and 0100). Every board Firebase had matched an approval with `==`, so a padded ` approved `
// was on none of them: it loads pending, flagged. A padded rejection is trimmed, as the app trimmed it.
const STATUSES = {
  listings: {
    run: listings.run, source: 'listings', entity: 'listings',
    doc: (p, id, over) => ({ path: `listings/${id}`, id, data: { ...LOADERS.listings.data(p, id), ...over } }),
    mismatch: (row, data) => listingsMatchSource.compare(row, data, { path: 'listings/z', id: 'z' }),
    extra: [],
  },
  ads: {
    run: ads.run, source: 'sponsoredAds', entity: 'sponsored_ads',
    doc: (p, id, over) => ({ path: `sponsoredAds/${id}`, id,
                             data: { publisherPhone: p, title: `إعلان ${id} للاختبار`, details: 'تفاصيل الإعلان', status: 'pending', ...over } }),
    mismatch: (row, data) => adsMatchSource.compare(row, data, { path: 'sponsoredAds/z', id: 'z' }),
    // The kind publishes nothing: trimmed, and offering for anything else (`_kindFrom`).
    extra: [['kind-unknown', { kind: 'selling' }, { status: 'pending', reviewed: null, kind: 'offering' }],
            ['kind-padded', { kind: ' seeking ' }, { status: 'pending', reviewed: null, kind: 'seeking' }]],
  },
};
const STATUS_ROWS = [
  ['unknown', { status: 'active' }, { status: 'pending', reviewed: null }],
  ['padded', { status: ' approved ' }, { status: 'pending', reviewed: null }],
  ['padded-rejection', { status: ' rejected ' }, { status: 'rejected', reviewed: null }],
  ['approved-recorded', { status: 'approved', reviewedAt: '2026-01-03T00:00:00Z', date: '2026-01-02T03:04:05Z' },
   { status: 'approved', reviewed: '2026-01-03 03:00' }],
  ['approved-dated', { status: 'approved', date: '2026-01-02T03:04:05Z' }, { status: 'approved', reviewed: '2026-01-02 06:04' }],
  ['approved-undated', { status: 'approved' }, { status: 'approved', reviewed: '2000-01-01 00:00' }],
];
for (const [entity, l] of Object.entries(STATUSES)) {
  test(`${entity}: a status loads as Firebase read it — an approval only when exact — and an approval with no review time takes the posting time, else 2000-01-01, flagged; no row stops the load (LB)`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => {
      const who = await owner(++tag);
      const rows = [...STATUS_ROWS, ...l.extra];
      write(l.source, rows.map(([id, over]) => l.doc(who, id, over)));
      write('*/goods', []);
      const out = await l.run({ sql: db, dir, runId: await newRun(l.source), log: () => {} });
      assert.equal(out.loaded, rows.length, 'every row loaded, and none stopped the load: ' + JSON.stringify(out));
      assert.equal(out.flags.get('enum_value_unknown'), 2 + (l.extra.length ? 1 : 0),
        'the unknown status, the padded approval (and an unknown kind) are flagged; the rest are not');
      assert.equal(out.flags.get('review_time_assumed'), 2, 'the two approvals with no review time are flagged');
      const kind = entity === 'ads' ? ', t.kind::text AS kind' : '';
      const { rows: got } = await db.query(
        `SELECT split_part(m.source_path, '/', 2) AS id, t.status::text AS status,
                to_char(t.reviewed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS reviewed${kind}
           FROM migration_id_map m JOIN ${l.entity} t ON t.id = m.entity_id
          WHERE m.entity = $1 AND m.source_path = ANY($2) ORDER BY 1`,
        [l.entity, rows.map(([id]) => `${l.source}/${id}`)]);
      const want = rows.map(([id, , w]) => ({ id, ...w, ...(entity === 'ads' && !('kind' in w) ? { kind: 'offering' } : {}) }))
        .sort((a, b) => (a.id < b.id ? -1 : 1));
      assert.deepEqual(got, want);
      // The verifier expects what Firebase showed, written out on its own (L5, L6).
      const status = (row, data) => l.mismatch(row, data).filter(([label, a, b]) => label === 'status' && a != b);   // eslint-disable-line eqeqeq
      assert.deepEqual(status({ status: 'pending' }, { status: 'active' }), [], 'the verifier refused the fallback');
      assert.deepEqual(status({ status: 'pending' }, { status: ' approved ' }), [], 'the verifier refused a padded approval held back');
      assert.equal(status({ status: 'approved' }, { status: ' approved ' }).length, 1, 'the verifier accepted a padded approval published');
      assert.deepEqual(status({ status: 'rejected' }, { status: ' rejected ' }), [], 'the verifier refused a padded rejection kept');
      assert.equal(status({ status: 'pending' }, { status: 'approved' }).length, 1, 'the verifier accepted a lost approval');
      if (entity === 'ads') {
        const kind = (row, data) => l.mismatch(row, data).filter(([label, a, b]) => label === 'kind' && a != b);   // eslint-disable-line eqeqeq
        assert.deepEqual(kind({ kind: 'offering' }, { kind: 'selling' }), [], 'L6 refused the kind\'s fallback');
        assert.deepEqual(kind({ kind: 'offering' }, {}), [], 'L6 refused the kind of an advert that names none');
        assert.deepEqual(kind({ kind: 'seeking' }, { kind: ' seeking ' }), [], 'L6 refused a padded kind trimmed');
        assert.equal(kind({ kind: 'offering' }, { kind: 'seeking' }).length, 1, 'L6 accepted a lost kind');
      }
    });
  });
}

// ## A quote's status is read as Firebase read it, and only an exact approval hires (LB)
//
// `d.status ?? 'pending'` cast whatever Firestore held: '' or a value the type does not list rolled
// back the whole load. And an approval is not a label here, it is a HIRE: the loader presents it to
// `trg_application_approval`, which opens an engagement, rejects the rivals and moves the project on.
// Firebase hired on `after.status === 'approved'` alone, so a padded ` approved ` hired nobody.
// Each quote on its own project, so one approval cannot reject another's quote.
test('requests: a quote\'s status loads as Firebase read it; a padded approval loads pending and opens no engagement, an exact one hires (LB)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const contractor = await owner(++tag);
    // Both through the identity map, as the accounts loader leaves them: it is how the request
    // loader finds a customer and a quote's contractor.
    const users = await newRun('users');
    for (const p of [who, contractor]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    const QUOTES = [
      ['padded', ' approved ', 'pending', 0],
      ['unknown', 'accepted', 'pending', 0],
      ['empty', '', 'pending', 0],
      ['padded-rejection', ' rejected ', 'rejected', 0],
      ['approved', 'approved', 'approved', 1],
    ];
    write('*/askedServices', QUOTES.map(([id]) => ({
      path: `users/${who}/askedServices/${id}`, id,
      data: { serviceDetails: `مشروع ${id} لعرض واحد`, location: 'الرياض', services: [], status: 'open', isOpen: true,
              date: '2026-09-01 10:00:00.000' },
    })));
    write('*/applications', QUOTES.map(([id, status]) => ({
      path: `users/${who}/askedServices/${id}/applications/${contractor}`, id: contractor,
      data: { message: 'عرض للاختبار', price: 1000, status, date: '2026-09-02 10:00:00.000' },
    })));
    write('users', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.rows.applications, QUOTES.length, 'every quote loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('enum_value_unknown'), 2, 'the padded approval and the unknown status are flagged; the empty one is absent, not unknown');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, a.status::text AS status,
              (SELECT count(*)::int FROM engagements e WHERE e.application_id = a.id) AS hired
         FROM migration_id_map m JOIN applications a ON a.id = m.entity_id
        WHERE m.entity = 'applications' AND m.source_path LIKE $1 ORDER BY 1`, [`users/${who}/askedServices/%`]);
    assert.deepEqual(rows, QUOTES.map(([id, , status, hired]) => ({ id, status, hired })).sort((a, b) => (a.id < b.id ? -1 : 1)));
  });
});

// ## A verification request loads as Firebase read it, and a verified status only when exact (LB-2a)
//
// The status, the document and Wathq's answer were cast raw, so one value the type does not list
// rolled back the whole load. A decided request with no decision time broke `status = 'pending' OR
// decided_at IS NOT NULL`, and ANY real Wathq answer broke `(registry_outcome IS NULL) =
// (registry_checked_at IS NULL)`, since the loader never wrote the time. And a request's status is
// the PUBLIC BADGE: `trg_verification_badge` copies it onto the account. Firebase badged through
// `onVerificationRequestDecided`, on `status === 'verified'` exactly, so a padded one badged nobody.
// One request per contractor (the document id is the phone), so each row is its own contractor.
test('moderation: a verification request loads as Firebase read it — a padded verified badges nobody — and a decision or a Wathq answer with no time takes the submission time, flagged; no request stops the load (LB-2a)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const base = { contractorName: 'مؤسسة للاختبار', document: 'commercialRegistration', documentNumber: '1010000001',
                   submittedAt: '2026-01-02T03:04:05Z' };
    const ROWS = [
      ['exact-verified', { status: 'verified', decidedAt: '2026-01-04T00:00:00Z' }, { status: 'verified', badge: 'verified', decided: '2026-01-04 03:00' }],
      ['padded-verified', { status: ' verified ', decidedAt: '2026-01-04T00:00:00Z' }, { status: 'pending', badge: 'pending', decided: '2026-01-04 03:00' }],
      ['unverified', { status: 'unverified' }, { status: 'pending', badge: 'pending', decided: null }],
      ['padded-rejected', { status: ' rejected ', decidedAt: '2026-01-04T00:00:00Z' }, { status: 'rejected', badge: 'rejected', decided: '2026-01-04 03:00' }],
      ['decided-untimed', { status: 'rejected' }, { status: 'rejected', badge: 'rejected', decided: '2026-01-02 06:04' }],
      ['decided-nothing', { status: 'rejected', submittedAt: undefined }, { status: 'rejected', badge: 'rejected', decided: '2000-01-01 00:00' }],
      ['registry-timed', { status: 'pending', registryOutcome: 'confirmed', lastScanAt: '2026-01-05T00:00:00Z' },
       { status: 'pending', badge: 'pending', decided: null, outcome: 'confirmed', checked: '2026-01-05 03:00' }],
      ['registry-untimed', { status: 'pending', registryOutcome: 'notFound' },
       { status: 'pending', badge: 'pending', decided: null, outcome: 'notFound', checked: '2026-01-02 06:04' }],
      ['registry-unknown', { status: 'pending', registryOutcome: 'maybe' }, { status: 'pending', badge: 'pending', decided: null }],
      ['registry-notchecked', { status: 'pending', registryOutcome: 'notChecked' }, { status: 'pending', badge: 'pending', decided: null }],
      ['document-unknown', { status: 'pending', document: 'passport' }, { status: 'pending', badge: 'pending', decided: null }],
      ['document-absent', { status: 'pending', document: undefined }, { status: 'pending', badge: 'pending', decided: null }],
    ];
    const phones = {};
    for (const [id] of ROWS) phones[id] = await owner(++tag);
    // Named as the request was checked, so a verified one keeps its badge: since VB-1 the load lifts a badge
    // whose checked name is not the account's, and `owner()` makes accounts with none.
    await db.query('UPDATE accounts SET name = $1 WHERE phone = ANY($2)', [base.contractorName, Object.values(phones)]);
    write('verificationRequests', ROWS.map(([id, over]) => ({ path: `verificationRequests/${phones[id]}`, id: phones[id],
                                                             data: { ...base, ...over } })));
    write('reports', []);
    const out = await moderation.run({ sql: db, dir, runId: await newRun('verificationRequests'), log: () => {} });
    assert.equal(out.loaded, ROWS.length, 'every request loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('badge_lifted_renamed'), undefined, 'no badge lifted: every account carries the checked name');
    assert.deepEqual([out.flags.get('enum_value_unknown'), out.flags.get('review_time_assumed'), out.flags.get('scan_time_inferred'),
                      out.flags.get('registry_never_asked')],
      [5, 2, 1, 9], 'flags: the padded verified, unverified, unknown answer, unknown and absent document; the two untimed decisions; the untimed answer; every request with no answer or `notChecked`, which leaves out the unknown answer, counted once, as unknown');
    const { rows } = await db.query(
      `SELECT a.phone, v.status::text AS status, a.verification_status::text AS badge, v.document::text AS document,
              v.registry_outcome::text AS outcome,
              to_char(v.decided_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS decided,
              to_char(v.registry_checked_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS checked
         FROM verification_requests v JOIN accounts a ON a.id = v.account_id WHERE a.phone = ANY($1)`, [Object.values(phones)]);
    const byPhone = new Map(rows.map((r) => [r.phone, r]));
    for (const [id, , want] of ROWS) {
      const r = byPhone.get(phones[id]);
      assert.deepEqual({ status: r.status, badge: r.badge, decided: r.decided, outcome: r.outcome, checked: r.checked },
        { outcome: null, checked: null, ...want }, id);
      assert.equal(r.document, 'commercialRegistration', `${id}: the document`);
    }
    // L12 compares each loaded column with the loader's own definition, so the stand-ins must BE the
    // definitions: every loaded time equals what FIELDS says for the same document.
    const F = moderation.FIELDS.verification_requests;
    const { rows: times } = await db.query(
      `SELECT a.phone, v.decided_at, v.registry_checked_at FROM verification_requests v
         JOIN accounts a ON a.id = v.account_id WHERE a.phone = ANY($1)`, [Object.values(phones)]);
    const at = (v) => (v === null || v === undefined ? null : new Date(v).getTime());
    for (const [id, over] of ROWS) {
      const r = times.find((x) => x.phone === phones[id]);
      const data = { ...base, ...over };
      assert.deepEqual([at(r.decided_at), at(r.registry_checked_at)],
        [at(F.decided_at(data)), at(F.registry_checked_at(data))], `${id}: L12 would refuse what loaded`);
    }
  });
});

// ## A badge given to a name the account no longer carries is lifted at the load (VB-1)
//
// Owner, 17 October 2026: «remove the badges they should verify from the begining». Firebase let a verified
// account rename and keep the badge; decision Y re-checks a rename from cutover on. The checked name is the
// request's `contractorName`. Folded with `ar_fold` and trimmed of the edge characters either client trims, as a
// rename after cutover is judged (0357).
test('moderation: a verified contractor whose name is not the one checked loses the badge at the load, flagged, to the state a rename after cutover leaves; one whose name folds the same keeps it; the request stays as checked, and L12 agrees (VB-1)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    // A note, so that clearing it can be seen: a badge copies its request's note onto the account.
    const base = { document: 'commercialRegistration', documentNumber: '1010000001', submittedAt: '2026-01-02T03:04:05Z',
                   decidedAt: '2026-01-04T00:00:00Z', status: 'verified', note: 'تم التحقق من السجل التجاري' };
    // [id, the account's name now, the name checked, status, the badge after the load]
    const ROWS = [
      ['same', 'مؤسسة البناء الحديث', 'مؤسسة البناء الحديث', 'verified', 'verified'],
      // The fold 0110 measured: «على» and «علي» are one name to it, so a typo costs no badge.
      ['folds-same', 'شركة على للمقاولات', 'شركة علي للمقاولات', 'verified', 'verified'],
      // A name Firebase stored with an edge space either client trims is the name checked (0357, FR18 A-a): an em
      // space, which `ar_fold` turns into ' ', and a narrow no-break space, which it keeps (no [[:space:]] here).
      ['edge-em-space', 'مؤسسة البناء الحديث\u2003', 'مؤسسة البناء الحديث', 'verified', 'verified'],
      ['edge-narrow-nbsp', '\u202Fمؤسسة البناء الحديث', 'مؤسسة البناء الحديث', 'verified', 'verified'],
      ['renamed', 'مؤسسة الاسم الجديد', 'مؤسسة الاسم الذي تحقق منه', 'verified', 'unverified'],
      // What the site filed for an empty name: no name beside that badge was ever checked.
      ['placeholder', 'مؤسسة البناء الحديث', 'مقاول', 'verified', 'unverified'],
      // Only a badge is lifted: a rejected or a pending request is left as it loaded.
      ['renamed-rejected', 'مؤسسة الاسم الجديد', 'مؤسسة الاسم الذي تحقق منه', 'rejected', 'rejected'],
      ['renamed-pending', 'مؤسسة الاسم الجديد', 'مؤسسة الاسم الذي تحقق منه', 'pending', 'pending'],
    ];
    const phones = {};
    for (const [id, name] of ROWS) {
      phones[id] = await owner(++tag);
      await db.query('UPDATE accounts SET name = $1 WHERE phone = $2', [name, phones[id]]);
    }
    write('verificationRequests', ROWS.map(([id, , checked, status]) => ({
      path: `verificationRequests/${phones[id]}`, id: phones[id],
      data: { ...base, contractorName: checked, status, ...(status === 'pending' ? { decidedAt: undefined } : {}) } })));
    write('reports', []);
    const out = await moderation.run({ sql: db, dir, runId: await newRun('verificationRequests'), log: () => {} });
    assert.equal(out.loaded, ROWS.length, 'every request loaded: ' + JSON.stringify(out));
    assert.equal(out.flags.get('badge_lifted_renamed'), 2, 'flagged once per lifted badge: the renamed and the placeholder');
    const { rows } = await db.query(
      `SELECT a.phone, a.verification_status::text AS badge, a.verified_at, a.verification_note AS note,
              v.status::text AS status, v.contractor_name
         FROM accounts a JOIN verification_requests v ON v.account_id = a.id WHERE a.phone = ANY($1)`,
      [Object.values(phones)]);
    const byPhone = new Map(rows.map((r) => [r.phone, r]));
    for (const [id, , checked, status, badge] of ROWS) {
      const r = byPhone.get(phones[id]);
      assert.deepEqual([r.badge, r.status, r.contractor_name], [badge, status, checked], `${id}: the badge, and the request as checked`);
      if (badge === 'unverified') assert.deepEqual([r.verified_at, r.note], [null, ''], `${id}: verified_at and the note cleared`);
      if (badge === 'verified') assert.deepEqual([Boolean(r.verified_at), r.note], [true, base.note], `${id}: the badge carries its date and its note`);
    }
    // L12 compares each request with its document: lifting the badge changed no request.
    const l12 = await verificationMatchSource.run({ sql: db, dir, ran: new Set(['moderation']) });
    assert.deepEqual([l12.ok, l12.detail], [true, []], 'L12: ' + JSON.stringify(l12));

    // THE TWO PATHS AGREE. A twin, loaded verified under its checked name, renamed afterwards outside the
    // load, where `accounts_rename_unverifies` runs: the account it leaves is the account the load left.
    const twin = await owner(++tag);
    await db.query('UPDATE accounts SET name = $1 WHERE phone = $2', ['مؤسسة الاسم الذي تحقق منه', twin]);
    write('verificationRequests', [{ path: `verificationRequests/${twin}`, id: twin,
      data: { ...base, contractorName: 'مؤسسة الاسم الذي تحقق منه' } }]);
    const again = await moderation.run({ sql: db, dir, runId: await newRun('verificationRequests'), log: () => {} });
    assert.deepEqual([again.loaded, again.flags.get('badge_lifted_renamed')], [1, undefined], 'the twin keeps its badge at the load');
    await db.query("SELECT set_config('app.role', '', true)");
    await db.query('UPDATE accounts SET name = $1 WHERE phone = $2', ['مؤسسة الاسم الجديد', twin]);
    await db.query("SELECT set_config('app.role', 'etl', true)");
    // The WHOLE row, less what differs by construction: who it is, and when each row was made or touched. It
    // compared the three columns the lift writes, so a fourth written by either path passed (the reviewer's
    // VB-1 R3, who measured all of them equal and that each path writes one accounts row and no other table).
    const state = async (p) => (await db.query(
      `SELECT to_jsonb(a.*) - ARRAY['id', 'phone', 'legacy_phone', 'name', 'slug', 'created_at', 'updated_at',
                                    'row_created_at'] AS row
         FROM accounts a WHERE phone = $1`, [p])).rows[0].row;
    assert.deepEqual(await state(twin), await state(phones.renamed), 'a rename after cutover leaves what the load left');
    assert.equal((await state(twin)).verification_status, 'unverified', 'the control: the rename after cutover did lift it');
  });
});

// ## A report's kind, reason and status load as Firebase read them (LB-2a)
//
// Cast raw before, and the rules accept any string up to 40 for the kind and the reason. The app read
// an unknown kind as profile, an unknown reason as other and an unknown status as pending.
test('moderation: a report\'s kind, reason and status load as the app read them, flagged when unknown or absent; no report stops the load (LB-2a)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const reporter = await owner(++tag);
    const reported = await owner(++tag);
    // A resolved or dismissed report needs a resolution time (`status = 'pending' OR resolved_at IS NOT
    // NULL`, 0120): the recorded one, else the filing time, flagged.
    const ROWS = [
      ['known', { kind: 'good', reason: 'scam', status: 'resolved', resolvedAt: '2026-01-05T00:00:00Z' }, ['good', 'scam', 'resolved', '2026-01-05 03:00']],
      ['padded', { kind: ' offer ', reason: ' spam ', status: ' dismissed ' }, ['offer', 'spam', 'dismissed', '2026-01-02 06:04']],
      ['kind-unknown', { kind: 'user', reason: 'spam' }, ['profile', 'spam', 'pending', null]],
      ['reason-unknown', { kind: 'review', reason: 'rude' }, ['review', 'other', 'pending', null]],
      ['status-unknown', { kind: 'review', reason: 'spam', status: 'closed' }, ['review', 'spam', 'pending', null]],
      ['absent', {}, ['profile', 'other', 'pending', null]],
    ];
    write('verificationRequests', []);
    write('reports', ROWS.map(([id, over]) => ({ path: `reports/${id}-${tag}`, id: `${id}-${tag}`,
                                                data: { reporterPhone: reporter, reportedPhone: reported, details: 'تفاصيل',
                                                        createdAt: '2026-01-02T03:04:05Z', ...over } })));
    const out = await moderation.run({ sql: db, dir, runId: await newRun('reports'), log: () => {} });
    assert.equal(out.loaded, ROWS.length, 'every report loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('enum_value_unknown'), 4, 'the unknown kind, reason and status, and the absent pair, are flagged; the known and the padded are not');
    assert.equal(out.flags.get('review_time_assumed'), 1, 'the dismissal with no resolution time is flagged; the recorded one is not');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 2) AS id, r.kind::text AS kind, r.reason::text AS reason, r.status::text AS status,
              to_char(r.resolved_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS resolved
         FROM migration_id_map m JOIN reports r ON r.id = m.entity_id
        WHERE m.entity = 'reports' AND m.source_path = ANY($1)`, [ROWS.map(([id]) => `reports/${id}-${tag}`)]);
    const got = new Map(rows.map((r) => [r.id, [r.kind, r.reason, r.status, r.resolved]]));
    for (const [id, , want] of ROWS) assert.deepEqual(got.get(`${id}-${tag}`), want, id);
  });
});

// ## A quote's visit, materials and VAT load as the app read them (LB-2c)
//
// Cast raw before, and VAT not loaded at all though L10 compares it. A visit other than none needs its
// time (`visit_status = 'none' OR visit_at IS NOT NULL`, 0040). Each quote on its own project.
test('requests: a quote\'s visit, materials and VAT load as the app read them, a visit with no readable time loads as none, flagged; nothing stops the load (LB-2c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const contractor = await owner(++tag);
    const users = await newRun('users');
    for (const p of [who, contractor]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    const AT = '2026-09-05T10:00:00Z';
    const QUOTES = [
      ['known', { visitStatus: 'confirmed', visitAt: AT, materials: 'included', vat: 'excluded' }, ['confirmed', 'included', 'excluded']],
      ['padded', { visitStatus: ' proposed ', visitAt: AT, materials: ' excluded ', vat: ' included ' }, ['proposed', 'excluded', 'included']],
      ['visit-untimed', { visitStatus: 'proposed' }, ['none', 'unspecified', 'unspecified']],
      ['unknown', { visitStatus: 'maybe', visitAt: AT, materials: 'partly', vat: '15%' }, ['none', 'unspecified', 'unspecified']],
      ['absent', {}, ['none', 'unspecified', 'unspecified']],
    ];
    write('*/askedServices', QUOTES.map(([id]) => ({
      path: `users/${who}/askedServices/q-${id}`, id: `q-${id}`,
      data: { serviceDetails: `مشروع ${id} لعرض واحد`, location: 'الرياض', services: [], status: 'open', isOpen: true,
              date: '2026-09-01 10:00:00.000' },
    })));
    const docs = QUOTES.map(([id, over]) => ({
      path: `users/${who}/askedServices/q-${id}/applications/${contractor}`, id: contractor,
      data: { message: 'عرض للاختبار', price: 1000, date: '2026-09-02 10:00:00.000', ...over },
    }));
    write('*/applications', docs);
    write('users', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.rows.applications, QUOTES.length, 'every quote loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('enum_value_unknown'), 2, 'the untimed visit and the unknown values are flagged; the known, padded and absent are not');
    const { rows } = await db.query(
      `SELECT m.source_path, a.visit_status::text AS visit_status, a.materials::text AS materials, a.vat::text AS vat,
              to_char(a.visit_at, 'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS visit_at
         FROM migration_id_map m JOIN applications a ON a.id = m.entity_id
        WHERE m.entity = 'applications' AND m.source_path LIKE $1`, [`users/${who}/askedServices/%`]);
    const got = new Map(rows.map((r) => [r.source_path.split('/')[3], r]));
    for (const [n, [id, , want]] of QUOTES.entries()) {
      const r = got.get(`q-${id}`);
      assert.deepEqual([r.visit_status, r.materials, r.vat], want, id);
      // L10 expects what the app showed, written out on its own.
      const off = applicationsMatchSource.compare(r, docs[n].data)
        .filter(([label, a, b]) => ['visit_status', 'materials', 'vat'].includes(label) && a != b);   // eslint-disable-line eqeqeq
      assert.deepEqual(off, [], `${id}: L10 refused what loaded`);
    }
  });
});

// ## A contractor's per-criterion averages load as the app showed them (LB-2c)
//
// The app read four names, dropped anything at or below zero and held the rest to 1..5. The loader
// cast any name into `review_criterion` and wrote any number beside the rating count, so a fifth name,
// an average out of range, or an average beside a count of zero (`score_count > 0`, 0030) rolled back
// the whole load: `ON CONFLICT DO NOTHING` catches neither.
test('contractors: a rated contractor loads with the database\'s own score; a criterion the app never showed is skipped and flagged, and the rest load held to 1..5; corrupt counters load unrated; nothing stops the load (LB-2c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const users = await newRun('users');
    const PEOPLE = [
      // A real rating beside it (`commulativeRating`, Firestore's spelling): it is the AVERAGE, as
      // `onReviewWritten` writes it, and must be within 1..5; the sum is the average times the count.
      ['rated', { ratingCount: 3, commulativeRating: 4.5,
                  criteriaAvg: { workmanship: 4.5, punctuality: 7, cleanliness: 0, speed: 4, priceAccuracy: 'x' } }],
      // 29 stars over 7 reviews: the average the aggregation hands back, 4.142857142857143, times 7 is
      // 29.000000000000004 in a float. The sum is 29, and the verifier must not call that a disagreement.
      ['sevenths', { ratingCount: 7, commulativeRating: 29 / 7 }],
      ['unrated', { ratingCount: 0, criteriaAvg: { workmanship: 4 } }],
      // Two ratings averaging nothing: not an average `rating_avg` can hold.
      ['corrupt', { ratingCount: 2, commulativeRating: 0, criteriaAvg: { workmanship: 4 } }],
      // A count that is not a whole number, and a sum `rating_sum` (numeric(10,2)) cannot hold: each was
      // a cast error, 22P02 and 22003, that rolled back the whole load. And a count that is no number.
      ['fractional', { ratingCount: 2.5, commulativeRating: 4 }],
      ['oversized', { ratingCount: 30000000, commulativeRating: 5 }],
      ['no-number', { ratingCount: 'many' }],
    ];
    const phones = {};
    for (const [id] of PEOPLE) {
      phones[id] = await owner(++tag);
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [phones[id]])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${phones[id]}`, account, users]);
    }
    write('users', PEOPLE.map(([id, over]) => ({ path: `users/${phones[id]}`, id: phones[id],
                                                 data: { name: 'مقاول للاختبار', wasCustomer: false, ...over } })));
    const out = await contractors.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.equal(out.loaded, PEOPLE.length, 'every contractor loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('criterion_dropped'), 5,
      'dropped: a value at zero, a fifth name, a value that is not a number, and two averages beside no usable rating');
    assert.equal(out.flags.get('counter_disagrees'), 4,
      'the corrupt counters are flagged: a sum of nothing, a fractional count, a sum too large to hold, a count that is no number');
    const { rows: profiles } = await db.query(
      `SELECT a.phone, p.rating_count AS n, p.rating_sum::float AS sum, p.rating_avg::float AS avg, p.rating_score::float AS score
         FROM contractor_profiles p JOIN accounts a ON a.id = p.account_id WHERE a.phone = ANY($1) ORDER BY 1`,
      [Object.values(phones)]);
    const profile = Object.fromEntries(profiles.map(({ phone, ...r }) => [phone, r]));
    // rating_score(3, 4.5) = (4.5 × 3 + 4 × 5) / (3 + 5): the review trigger's own formula, asked of the database.
    assert.deepEqual(profile[phones.rated], { n: 3, sum: 13.5, avg: 4.5, score: 4.1875 });
    // round((29/7 × 7 + 20) / 12, 4): the average to `rating_avg`'s three places, the score from the source's.
    assert.deepEqual(profile[phones.sevenths], { n: 7, sum: 29, avg: 4.143, score: 4.0833 });
    assert.deepEqual(profile[phones.unrated], { n: 0, sum: 0, avg: null, score: null });
    for (const id of ['corrupt', 'fractional', 'oversized', 'no-number']) {
      assert.deepEqual(profile[phones[id]], { n: 0, sum: 0, avg: null, score: null }, `${id} loads unrated`);
    }
    // And the profile verifier names the corrupt one, as the flag's text says: L2 compares the count
    // with the source, so the load refuses to commit with a sentence instead of a CHECK's 23514.
    const l2 = await contractorsMatchSource.run({ sql: db, dir, ran: new Set(['contractors']) });
    assert.deepEqual((l2.detail ?? []).filter((line) => /rating/.test(line)).map((line) => line.replace(/^.*?: /, '')).sort(),
      ['rating_count is 0, source says 2', 'rating_count is 0, source says 2.5', 'rating_count is 0, source says 30000000',
       'rating_count is 0, source says many', 'rating_sum disagrees with commulativeRating',
       'rating_sum disagrees with commulativeRating'], JSON.stringify(l2.detail));
    const { rows } = await db.query(
      `SELECT a.phone, c.criterion::text AS criterion, c.avg_score::float AS avg, c.score_count AS n
         FROM contractor_criteria_avg c JOIN accounts a ON a.id = c.account_id WHERE a.phone = ANY($1) ORDER BY 1, 2`,
      [Object.values(phones)]);
    assert.deepEqual(rows, [
      { phone: phones.rated, criterion: 'punctuality', avg: 5, n: 3 },
      { phone: phones.rated, criterion: 'workmanship', avg: 4.5, n: 3 },
    ]);
  });
});

// ## H recounts every rating and criteria average from the reviews that loaded (LB-2c; rev)
//
// The review triggers maintain them with no ETL guard today, so a load gets them right; one guard
// added later would leave the seeded values standing, and `load/reviews.mjs` said a verifier H would
// see it. Now one does. A profile with no reviews, as seeded; then the same profile claiming five
// ratings and a criteria average nobody wrote.
test('H: a rating or a criteria average no review backs is refused, naming the profile; one the reviews agree with is not; a run that loaded no reviews waits (LB-2c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const p = await owner(++tag);
    const id = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    // It runs with every load, not only when called by name here.
    assert.ok(DB_VERIFIERS.includes(ratingsRecount), 'H is not among the verifiers a load runs');
    const mine = async () => ((await ratingsRecount.run({ sql: db })).detail ?? []).filter((l) => l.includes(id.slice(0, 8)));
    assert.deepEqual(await mine(), [], 'CONTROL: an unrated profile with no reviews agrees with its recount');
    await db.query(
      `UPDATE contractor_profiles SET rating_count = 5, rating_sum = 20, rating_avg = 4, rating_score = rating_score(5, 4)
        WHERE account_id = $1`, [id]);
    await db.query(
      `INSERT INTO contractor_criteria_avg (account_id, criterion, avg_score, score_count) VALUES ($1, 'workmanship', 4, 2)`, [id]);
    const off = await mine();
    assert.equal(off.length, 2, JSON.stringify(off));
    assert.match(off[0], /rating 5\/20\.00\/4\.000\/[\d.]+ but a recount of its reviews gives 0\/0\/–\/–/);
    assert.match(off[1], /workmanship is 4\.000 but a recount of its reviews gives none/);
    // A load is judged once its reviews have gone. A partial run that loaded contractors without them
    // has seeded ratings nothing could have recounted yet, so H waits, as `emptyMeans` waits.
    const partial = await ratingsRecount.run({ sql: db, ran: new Set(['accounts', 'contractors']) });
    assert.equal(partial.skipped, true, 'a run that loaded no reviews must wait: ' + JSON.stringify(partial));
    const full = await ratingsRecount.run({ sql: db, ran: new Set(['accounts', 'contractors', 'reviews']) });
    assert.equal(full.ok, false, 'a run whose reviews loaded is judged: ' + JSON.stringify(full));
  });
});

// ## H recounts the rating COUNTERS too (S-B, 0402)
//
// `account_ratings` is kept by trigger for every subject, a customer included. The load writes reviews as a pipeline would (the
// loader's own mode), and the counters must come out right by the trigger alone; one that stood aside for the loader would leave
// every counter at nothing while everything else loaded fine.
test('H: the rating counters a load keeps agree with a recount; one that misses a review that loaded, or counts one nobody wrote, is refused naming the account (0402)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const subject = await owner(++tag), rater = await owner(++tag);
    const [s, r] = [subject, rater].map(async (p) => (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id);
    const [sid, rid] = [await s, await r];
    const mine = async () => ((await ratingsRecount.run({ sql: db })).detail ?? []).filter((l) => l.includes(sid));
    assert.deepEqual(await mine(), [], 'CONTROL: no reviews, no counter row');
    await db.query('INSERT INTO reviews (subject_id, rater_id, legacy, rate) VALUES ($1, $2, true, 4), ($1, $2, true, 5)', [sid, rid]);
    assert.deepEqual(await mine(), [], 'CONTROL: the load\'s own reviews moved the counter by the trigger, so it agrees');
    const held = (await db.query('SELECT project_count, project_sum::float8 AS s FROM account_ratings WHERE account_id = $1', [sid])).rows[0];
    assert.deepEqual(held, { project_count: 2, s: 9 }, 'the trigger ran in the loader\'s mode');
    // a counter a trigger that stood aside would leave, and one nobody wrote
    await db.query('UPDATE account_ratings SET project_count = 1, project_sum = 4 WHERE account_id = $1', [sid]);
    const off = await mine();
    assert.equal(off.length, 1, JSON.stringify(off));
    assert.match(off[0], /counters 1\/4\.0 projects and 0\/0\.0 properties but a recount gives 2\/9\.0 and 0\/0\.0/);
    await db.query('UPDATE account_ratings SET project_count = 2, project_sum = 9, property_count = 1, property_sum = 3 WHERE account_id = $1', [sid]);
    const phantom = await mine();
    assert.match(phantom[0], /and 1\/3\.0 properties but a recount gives 2\/9\.0 and 0\/0\.0/);

    // THE CASES THE HALF ABOVE CANNOT SEE. A mutation round found three recounts that passed every assertion above: one that dropped
    // the PROPERTY half, one that counted TAKEN-DOWN project reviews, and one that printed no count of the accounts off. So: a property
    // rating is loaded as the loader writes it (an ad, its confirmed deal, the rating), a taken-down project review is loaded beside it,
    // and the summary is read, not only the lines.
    const idOf = async (p) => (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
    const sid2 = await idOf(await owner(++tag)), rid2 = await idOf(await owner(++tag));
    const mine2 = async () => ((await ratingsRecount.run({ sql: db })).detail ?? []).filter((l) => l.includes(sid2));
    const city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
    const ad = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'شقة للبيع في حي الملقا', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [sid2, `h0402-${process.pid}-${tag}`, city])).rows[0].id;
    const dealId = (await db.query(
      `INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, answered_at)
       VALUES ($1, $2, $3, 'شقة', 'confirmed', now()) RETURNING id`, [ad, sid2, rid2])).rows[0].id;
    await db.query('INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate) VALUES ($1, $2, $3, $4, 3.5)', [dealId, ad, sid2, rid2]);
    assert.deepEqual(
      (await db.query('SELECT property_count, property_sum::float8 AS s FROM account_ratings WHERE account_id = $1', [sid2])).rows[0],
      { property_count: 1, s: 3.5 }, 'the trigger counted a property rating in the loader\'s mode');
    assert.deepEqual(await mine2(), [], 'a loaded PROPERTY rating moved its counter, and the recount counts it (a recount without the property half calls this account off)');
    await db.query('INSERT INTO reviews (subject_id, rater_id, legacy, rate, deleted_at) VALUES ($1, $2, true, 2, now())', [sid2, rid2]);
    assert.deepEqual(await mine2(), [], 'a TAKEN-DOWN project review is in no counter and not in the recount (a recount that counted it calls this account off)');
    // the summary: nothing off (the first account's phantom put right), then one account off, and the count says so
    await db.query('UPDATE account_ratings SET project_count = 2, project_sum = 9, property_count = 0, property_sum = 0 WHERE account_id = $1', [sid]);
    const clean = await ratingsRecount.run({ sql: db });
    assert.equal(clean.counts.countersOff, 0, JSON.stringify(clean.detail));
    await db.query('UPDATE account_ratings SET property_count = 0, property_sum = 0 WHERE account_id = $1', [sid2]);
    const off2 = await ratingsRecount.run({ sql: db });
    assert.equal(off2.ok, false);
    assert.equal(off2.counts.countersOff, 1, 'the run counts the accounts whose counters are off');
  });
});

// ## H recounts the card's STARS too (0456): a contractor's stored overall against its counters
//
// account_rating_add writes the profile's overall as each rating loads, and a profile loaded after its ratings starts with theirs. A
// writer that stood aside for the loader would leave every contractor «جديد» while everything else loaded fine.
test('H: a contractor\'s stored overall agrees with its counters after a load, either order; one left behind is refused naming the profile (0456)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const idOf = async (p) => (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
    const early = await idOf(await owner(++tag)), late = await idOf(await owner(++tag)), rater = await idOf(await owner(++tag));
    const mine = async (id) => ((await ratingsRecount.run({ sql: db })).detail ?? []).filter((l) => l.includes(id));
    const stars = async (id) => (await db.query(
      'SELECT rating_overall::text AS o, rating_overall_count AS n FROM contractor_profiles WHERE account_id = $1', [id])).rows[0];
    // The profile first, then its reviews (the writer keeps it), and the reviews first, then the profile (its birth reads them).
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [early]);
    await db.query('INSERT INTO reviews (subject_id, rater_id, legacy, rate) VALUES ($1, $2, true, 4), ($1, $2, true, 5)', [early, rater]);
    await db.query('INSERT INTO reviews (subject_id, rater_id, legacy, rate) VALUES ($1, $2, true, 3)', [late, rater]);
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [late]);
    assert.deepEqual([await stars(early), await stars(late)], [{ o: '4.5', n: 2 }, { o: '3.0', n: 1 }], 'the loader\'s mode kept the stars');
    assert.deepEqual([...await mine(early), ...await mine(late)], [], 'CONTROL: both agree with their counters');
    // what a writer that stood aside would leave
    await db.query('UPDATE contractor_profiles SET rating_overall = NULL, rating_overall_count = 0 WHERE account_id = $1', [early]);
    const off = await mine(early);
    assert.equal(off.length, 1, JSON.stringify(off));
    assert.match(off[0], /the card's overall is none of 0 but its counters give 4\.5 of 2/);
    const run = await ratingsRecount.run({ sql: db });
    assert.equal(run.ok, false);
    assert.ok(run.counts.overallOff >= 1, 'the run counts the profiles whose stars are off');
  });
});

// ## A quote's numbers, rounds and milestones move over (LB-3)
//
// The loader wrote neither the cost breakdown, the VAT rate, the negotiation rounds nor the proposed
// milestones, though the Firebase app writes all of them and L10 compares the costs and the rate: a
// quote carrying any refused the commit, and the rounds and milestones vanished unnoticed. And every
// number went in raw against CHECKs that hold the app's own bounds (0040).
test('requests: a quote\'s costs, VAT rate, negotiation, rounds and milestones load as the app showed them; a number that did not load as stated is flagged once per quote; what the app dropped, or the schema cannot hold, is parked; an approved quote keeps its milestones and hires (LB-3)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const contractor = await owner(++tag);
    const users = await newRun('users');
    for (const p of [who, contractor]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    // As the app read them (`QuoteRound.fromJson`, `ProposedStage.fromJson`, and the list's `if (raw is Map)`).
    const ROUNDS = [
      { by: 'customer', kind: 'counter', price: 900, durationDays: 20, note: '  أقل   قليلًا ', at: '2026-09-03T10:00:00Z' },
      { by: ' contractor ', kind: 'accepted', price: 900, durationDays: 20, note: 'موافق', at: '2026-09-04T10:00:00Z' },
      { by: 'moderator', price: 1 },     // an unknown mover and no move: the contractor's counter, as the app read it
      'not a map',                       // dropped by the app: parked
    ];
    const STAGES = [
      { id: 'site', title: 'تجهيز الموقع', amount: 300, durationDays: 5, note: '' },
      { id: 'build', title: 'التنفيذ', amount: -50, durationDays: 9000 },   // clamped: 0 and 3650
      { id: 'site', title: 'مكرر' },                                      // the key again: shown, but parked
      { id: '', title: 'بلا مفتاح' },                                     // no id: the title is its key
      { id: 'nameless', amount: 10 },                                     // no title: «مرحلة»
      { id: ' ', title: '' },                                             // neither: shown, but parked
      7,                                                                  // not a map: dropped by the app, parked
    ];
    const QUOTES = [
      ['full', { price: 1000, costLabour: 600, costMaterials: 250, costEquipment: 100, costOther: 50, vat: 'included',
                 vatRate: 15, durationDays: 30, validDays: 14, negotiation: 'agreed', rounds: ROUNDS, proposedStages: STAGES }],
      ['clamped', { price: 250000000, durationDays: -3, validDays: 99999, costLabour: -10, vatRate: 40 }],
      ['hired', { status: 'approved', price: 2000, proposedStages: [{ id: 'all', title: 'كامل العمل', amount: 2000 }] }],
      // As `asNum` reads them: a boolean is 1, a padded string its number, words and a list nothing, and half a
      // day is cut to whole days. None of them loaded as stated, so the quote is flagged.
      ['loose', { price: true, durationDays: ' 7 ', validDays: 2.5, costOther: 'نحو مئة', costEquipment: [40], vatRate: ' 5 ',
                  negotiation: ' countered ' }],
      // A price in words, and nothing else: the app read it as nothing, and it loads as nothing, flagged.
      ['words', { price: 'على السوم' }],
      // More than two decimal places, which the columns hold to the cent: rounded as JavaScript rounds
      // them, so that what is stored is what was sent, and flagged (rev). 1.005, 1.255 and 8.325 go DOWN
      // in JavaScript (100.49999…), where the column alone would have taken them up and L10 would have
      // refused them; 100.005 goes up in both.
      ['cents', { price: 1234.567, vatRate: 1.005, costLabour: 100.005, costMaterials: 333.3333333333333,
                  costEquipment: 8.325, costOther: 0.30000000000000004, rounds: [{ by: 'customer', kind: 'counter', price: 1.255 }],
                  // An id that is a boolean: `asString` writes it out, so the app showed it, keyed 'true'.
                  proposedStages: [{ id: 'c1', title: 'مرحلة بالهللات', amount: 8.325 }, { id: true, amount: 1 }] }],
      // Only a round's number is out of range, and the negotiation is a word the app did not know.
      ['round-clamped', { price: 500, negotiation: 'haggling', rounds: [{ by: 'customer', kind: 'counter', price: -5, durationDays: 4 }] }],
      // Nine rounds behind an element that is not a map: the app showed the first eight maps.
      ['long', { price: 700, rounds: ['x', ...Array.from({ length: 9 }, (_, n) => (
        { by: n % 2 ? 'contractor' : 'customer', kind: 'counter', price: 700 - n, durationDays: 10 }))] }],
      // Thirteen milestones, the second repeating the first's key: the app showed the first twelve maps, the
      // repeat among them, so eleven load and the thirteenth is past the list.
      ['many', { price: 1300, proposedStages: Array.from({ length: 13 }, (_, n) => (
        { id: `m${n === 1 ? 0 : n}`, title: `مرحلة ${n + 1}`, amount: 100 })) }],
    ];
    write('*/askedServices', QUOTES.map(([id]) => ({
      path: `users/${who}/askedServices/n-${id}`, id: `n-${id}`,
      data: { serviceDetails: `مشروع ${id} لعرض واحد`, location: 'الرياض', services: [], status: 'open', isOpen: true,
              date: '2026-09-01 10:00:00.000' },
    })));
    const docs = QUOTES.map(([id, over]) => ({
      path: `users/${who}/askedServices/n-${id}/applications/${contractor}`, id: contractor,
      data: { message: 'عرض للاختبار', date: '2026-09-02 10:00:00.000', ...over },
    }));
    write('*/applications', docs);
    write('users', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.rows.applications, QUOTES.length, 'every quote loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.deepEqual([out.rows.rounds, out.rows.stages], [13, 18],
      'thirteen rounds (3, 1, 8 and 1) and eighteen milestones (4, 1, 11 and 2) loaded');
    assert.equal(out.flags.get('number_clamped'), 6,
      'once each: the full quote (a milestone\'s amount and days), the clamped one, the loose one, the price in words, the cents, and the one whose round was out of range');
    assert.equal(out.flags.get('enum_value_unknown'), 2, 'once each: the full quote (a round\'s mover and move), and the haggling one');
    assert.equal(out.flags.get('partial_document'), 3,
      'once per document, as its text says: the full quote, the long one and the many one, for eight parked pieces (LB-4)');
    const parked = async (id) => (await db.query(
      `SELECT split_part(source_path, '#', 2) AS part, reason FROM migration_quarantine
        WHERE source_path LIKE $1 AND resolved_at IS NULL ORDER BY 1`, [`users/${who}/askedServices/n-${id}/%`])).rows;
    assert.deepEqual(await parked('full'), [
      { part: 'proposedStages[3]', reason: 'bad_element' }, { part: 'proposedStages[6]', reason: 'bad_element' },
      { part: 'proposedStages[7]', reason: 'bad_element' }, { part: 'rounds[4]', reason: 'bad_element' },
    ]);
    assert.deepEqual(await parked('long'), [
      { part: 'rounds[10..]', reason: 'services_overflow' }, { part: 'rounds[1]', reason: 'bad_element' },
    ]);
    // An overflow keeps the whole list, as every other overflow does (rev).
    const overflow = (await db.query(
      `SELECT source_json FROM migration_quarantine WHERE source_path LIKE $1 AND reason = 'services_overflow'`,
      [`users/${who}/askedServices/n-long/%`])).rows[0].source_json;
    assert.equal((typeof overflow === 'string' ? JSON.parse(overflow) : overflow).length, 10, 'the whole list of ten elements');
    assert.deepEqual(await parked('many'), [
      { part: 'proposedStages[13..]', reason: 'services_overflow' }, { part: 'proposedStages[2]', reason: 'bad_element' },
    ]);
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, a.id AS aid, a.status::text AS status, a.price::float AS price,
              a.duration_days, a.valid_days, a.cost_labour::float AS labour, a.cost_materials::float AS materials,
              a.cost_equipment::float AS equipment, a.cost_other::float AS other, a.vat::text AS vat, a.vat_rate::float AS rate,
              a.negotiation::text AS negotiation,
              (SELECT count(*)::int FROM negotiation_rounds n WHERE n.application_id = a.id) AS rounds,
              (SELECT count(*)::int FROM engagements e WHERE e.application_id = a.id) AS hired
         FROM migration_id_map m JOIN applications a ON a.id = m.entity_id
        WHERE m.entity = 'applications' AND m.source_path LIKE $1`, [`users/${who}/askedServices/n-%`]);
    const got = Object.fromEntries(rows.map((r) => [r.id, r]));
    const nums = (r) => [r.price, r.duration_days, r.valid_days, r.labour, r.materials, r.equipment, r.other, r.vat, r.rate];
    assert.deepEqual(nums(got['n-full']), [1000, 30, 14, 600, 250, 100, 50, 'included', 15]);
    assert.deepEqual(nums(got['n-clamped']), [100000000, 0, 3650, 0, 0, 0, 0, 'unspecified', 15]);
    assert.deepEqual(nums(got['n-loose']), [1, 7, 2, 0, 0, 0, 0, 'unspecified', 5]);
    assert.equal(got['n-words'].price, 0, 'a price in words is nothing, as the app read it');
    assert.deepEqual(nums(got['n-cents']), [1234.57, 0, 0, 100.01, 333.33, 8.32, 0.3, 'unspecified', 1]);
    const centsParts = (await db.query(
      `SELECT (SELECT price::float FROM negotiation_rounds WHERE application_id = $1) AS round,
              (SELECT json_agg(json_build_object('key', stage_key, 'title', title, 'amount', amount::float) ORDER BY ordinal)
                 FROM proposed_stages WHERE application_id = $1) AS stages`, [got['n-cents'].aid])).rows[0];
    assert.deepEqual(centsParts, { round: 1.25, stages: [{ key: 'c1', title: 'مرحلة بالهللات', amount: 8.32 },
                                                        { key: 'true', title: 'مرحلة', amount: 1 }] },
      'a round\'s price and a milestone\'s amount to the cent as JavaScript rounds them, and a boolean id written out');
    assert.deepEqual([got['n-hired'].status, got['n-hired'].hired], ['approved', 1], 'the approved quote hired');
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.negotiation])),
      { 'n-full': 'agreed', 'n-clamped': 'none', 'n-hired': 'none', 'n-loose': 'countered', 'n-words': 'none', 'n-cents': 'none',
        'n-round-clamped': 'none', 'n-long': 'none', 'n-many': 'none' },
      'the negotiation, as the app read it');
    assert.equal(got['n-long'].rounds, 8, 'the first eight maps of the long list');
    const rounds = (await db.query(
      `SELECT n.ordinal, n.by_role::text AS by, n.kind::text AS kind, n.price::float AS price, n.duration_days AS days,
              n.note, (n.by_id = (SELECT id FROM accounts WHERE phone = $2)) AS by_customer
         FROM negotiation_rounds n WHERE n.application_id = $1 ORDER BY 1`, [got['n-full'].aid, who])).rows;
    assert.deepEqual(rounds, [
      { ordinal: 1, by: 'customer', kind: 'counter', price: 900, days: 20, note: 'أقل قليلًا', by_customer: true },
      { ordinal: 2, by: 'contractor', kind: 'accepted', price: 900, days: 20, note: 'موافق', by_customer: false },
      { ordinal: 3, by: 'contractor', kind: 'counter', price: 1, days: 0, note: '', by_customer: false },
    ]);
    const stages = (await db.query(
      `SELECT a.id = $1 AS full_quote, s.ordinal, s.stage_key, s.title, s.amount::float AS amount, s.duration_days AS days
         FROM proposed_stages s JOIN applications a ON a.id = s.application_id
        WHERE s.application_id = ANY($2) ORDER BY 1 DESC, 2`, [got['n-full'].aid, [got['n-full'].aid, got['n-hired'].aid]])).rows;
    assert.deepEqual(stages, [
      { full_quote: true, ordinal: 1, stage_key: 'site', title: 'تجهيز الموقع', amount: 300, days: 5 },
      { full_quote: true, ordinal: 2, stage_key: 'build', title: 'التنفيذ', amount: 0, days: 3650 },
      { full_quote: true, ordinal: 3, stage_key: 'بلا مفتاح', title: 'بلا مفتاح', amount: 0, days: 0 },
      { full_quote: true, ordinal: 4, stage_key: 'nameless', title: 'مرحلة', amount: 10, days: 0 },
      { full_quote: false, ordinal: 1, stage_key: 'all', title: 'كامل العمل', amount: 2000, days: 0 },
    ]);
    // L10 agrees with what loaded, every number and both counts, written out on its own.
    const { rows: l10rows } = await db.query(
      `SELECT m.source_path, a.message, a.price, a.duration_days, a.valid_days, a.materials, a.vat, a.vat_rate,
              a.cost_labour, a.cost_materials, a.cost_equipment, a.cost_other, a.visit_status::text AS visit_status,
              a.legacy_date_text, a.negotiation::text AS negotiation,
              (SELECT count(*)::int FROM negotiation_rounds n WHERE n.application_id = a.id) AS rounds,
              (SELECT count(*)::int FROM proposed_stages s WHERE s.application_id = a.id) AS stages,
              to_char(a.visit_at, 'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS visit_at,
              to_char(a.filed_at, 'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS filed_at,
              to_char(a.decided_at, 'YYYY-MM-DD"T"HH24:MI:SS.USTZH:TZM') AS decided_at
         FROM applications a JOIN migration_id_map m ON m.entity_id = a.id AND m.entity = 'applications'
        WHERE m.source_path LIKE $1`, [`users/${who}/askedServices/n-%`]);
    for (const r of l10rows) {
      const doc = docs.find((x) => x.path === r.source_path);
      const off = applicationsMatchSource.compare(r, doc.data)
        .filter(([label]) => !['filed_at', 'decided_at', 'visit_at'].includes(label))
        .filter(([, a, b]) => a != b);   // eslint-disable-line eqeqeq
      assert.deepEqual(off, [], `${r.source_path.split('/')[3]}: L10 refused what loaded`);
    }
    // And L10 itself, through `run`: its own query, its own reading of the export, every field it compares,
    // the timestamps included (rev; LB-3b, which made the decision times agree).
    const l10 = await applicationsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.equal(l10.counts?.checked, QUOTES.length, 'CONTROL: L10 read every quote: ' + JSON.stringify(l10));
    assert.deepEqual(l10.detail ?? [], [], 'L10 refused what loaded');
  });
});

// ## A decided or withdrawn quote loads with the time its CHECK names, and L10 expects it (LB-3b)
//
// Firebase records no time on a quote's decision or withdrawal: `setApplicationStatus` and the hiring
// batch write the status alone. The loader took `now()` for a decision, which no verifier can predict,
// while L10 expected the absent `decidedAt`, so every decided quote refused the commit; and it wrote no
// `withdrawn_at`, which 0040 requires, so one withdrawn quote rolled back the whole load.
test('requests: a decided or withdrawn quote takes the filing time as its decision or withdrawal time, flagged, a recorded decision time is kept, an undated quote is filed at the stand-in, and L10 agrees through run (LB-3b)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const contractor = await owner(++tag);
    const rival = await owner(++tag);
    const users = await newRun('users');
    for (const p of [who, contractor, rival]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    const FILED = '2026-09-02 10:00:00.000';
    // [project, contractor, the quote's own fields, decided_at, withdrawn_at] — times as Riyadh wall clock.
    const CASES = [
      ['approved', contractor, { status: 'approved' }, '2026-09-02 10:00', null],
      ['rejected', contractor, { status: 'rejected' }, '2026-09-02 10:00', null],
      ['withdrawn', contractor, { status: 'withdrawn' }, null, '2026-09-02 10:00'],
      ['dated', contractor, { status: 'rejected', decidedAt: '2026-09-05T12:00:00+03:00' }, '2026-09-05 12:00', null],
      ['stray', contractor, { status: 'pending', decidedAt: '2026-09-05T12:00:00+03:00' }, null, null],
      ['undated', contractor, { status: 'rejected', date: undefined }, '2000-01-01 00:00', null],
      // Two quotes on one project: the hire, and its rival, rejected by the same batch in Firebase.
      ['pair', contractor, { status: 'approved' }, '2026-09-02 10:00', null],
      ['pair', rival, { status: 'rejected' }, '2026-09-02 10:00', null],
    ];
    const projects = [...new Set(CASES.map(([project]) => project))];
    write('*/askedServices', projects.map((id) => ({
      path: `users/${who}/askedServices/t-${id}`, id: `t-${id}`,
      data: { serviceDetails: `مشروع ${id} لعرض بوقت قراره`, location: 'الرياض', services: [], status: 'open', isOpen: true,
              date: '2026-09-01 10:00:00.000' },
    })));
    const docs = CASES.map(([project, by, over]) => ({
      path: `users/${who}/askedServices/t-${project}/applications/${by}`, id: by,
      data: { message: 'عرض للاختبار', date: FILED, price: 100, ...over },
    }));
    write('*/applications', docs);
    write('users', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.rows.applications, CASES.length, 'every quote loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('review_time_assumed'), 6,
      'every decided or withdrawn quote without a recorded decision time: all but the dated one and the pending one');
    assert.equal(out.flags.get('post_time_assumed'), 1, 'the undated quote, filed at the stand-in');
    const { rows } = await db.query(
      `SELECT m.source_path, a.status::text AS status,
              to_char(a.filed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS filed,
              to_char(a.decided_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS decided,
              to_char(a.withdrawn_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS withdrawn
         FROM migration_id_map m JOIN applications a ON a.id = m.entity_id
        WHERE m.entity = 'applications' AND m.source_path LIKE $1`, [`users/${who}/askedServices/t-%`]);
    const by = new Map(rows.map((r) => [r.source_path, r]));
    for (const [i, [project, , over, decided, withdrawn]] of CASES.entries()) {
      const r = by.get(docs[i].path);
      assert.deepEqual({ status: r.status, filed: r.filed, decided: r.decided, withdrawn: r.withdrawn },
        { status: over.status, filed: 'date' in over ? '2000-01-01 00:00' : '2026-09-02 10:00', decided, withdrawn }, `${project}/${i}`);
    }
    const l10 = await applicationsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.equal(l10.counts?.checked, CASES.length, 'CONTROL: L10 read every quote: ' + JSON.stringify(l10));
    assert.deepEqual(l10.detail ?? [], [], 'L10 refused what loaded');
  });
});

// ## A loaded hire leaves its rivals as the source left them, and a stand-in is not a reply (LB-3b; rev)
//
// The hiring trigger rejected every rival still pending, at the load's clock, so the file order decided
// what loaded, and one order refused the commit. And the reply clock counted a quote filed before its
// project's publication as an instant reply, which every undated quote became once LB-3b filed it at the
// stand-in; a dated quote on an undated project added about twenty-six years. 0324 fixes both in the
// schema, and verifier G recounts the replies and their minutes by the same rule.
test('requests: a hire leaves a still-pending rival as the source left it, in either order; and only an interval the product can produce is a reply on the card (LB-3b; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const hired = await owner(++tag);
    const rival = await owner(++tag);
    const clock = await owner(++tag);
    const users = await newRun('users');
    for (const p of [who, hired, rival, clock]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    const hiredId = (await db.query('SELECT id FROM accounts WHERE phone = $1', [hired])).rows[0].id;
    // The contractor whose replies the card averages, on projects of their own.
    const clockId = (await db.query('SELECT id FROM accounts WHERE phone = $1', [clock])).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [clockId]);
    const PROJECTS = {
      'rival-first': '2026-09-01 10:00:00.000', 'rival-last': '2026-09-01 10:00:00.000',
      'clock-1': '2026-09-01 10:00:00.000', 'clock-2': '2026-09-01 10:00:00.000', 'clock-3': '2026-09-01 10:00:00.000',
      'undated-quote': '2026-09-01 10:00:00.000', 'undated-project': undefined,
    };
    write('*/askedServices', Object.entries(PROJECTS).map(([id, date]) => ({
      path: `users/${who}/askedServices/h-${id}`, id: `h-${id}`,
      data: { serviceDetails: `مشروع ${id} لعرض واحد`, location: 'الرياض', services: [], status: 'open', isOpen: true, date },
    })));
    const quote = (project, by, over) => ({
      path: `users/${who}/askedServices/h-${project}/applications/${by}`, id: by,
      data: { message: 'عرض للاختبار', price: 100, ...over },
    });
    // The two orders: the rival listed before the hire, and after it. The rival is pending in the source,
    // as a rejected rival who re-filed is (`scrubRefilePayload` keeps only an approval).
    const docs = [
      quote('rival-first', rival, { date: '2026-09-02 10:00:00.000' }),
      quote('rival-first', hired, { date: '2026-09-02 11:00:00.000', status: 'approved' }),
      quote('rival-last', hired, { date: '2026-09-02 11:00:00.000', status: 'approved' }),
      quote('rival-last', rival, { date: '2026-09-02 10:00:00.000' }),
      // Three real replies, an hour, two and three after their projects were published.
      quote('clock-1', clock, { date: '2026-09-01 11:00:00.000' }),
      quote('clock-2', clock, { date: '2026-09-01 12:00:00.000' }),
      quote('clock-3', clock, { date: '2026-09-01 13:00:00.000' }),
      // A quote with no date, filed at the stand-in; and a dated quote on a project published at it.
      quote('undated-quote', clock, {}),
      quote('undated-project', clock, { date: '2026-09-01 11:00:00.000' }),
    ];
    write('*/applications', docs);
    write('users', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.rows.applications, docs.length, 'every quote loaded: ' + JSON.stringify(out));
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS project, a.contractor_id = $2 AS hire, a.status::text AS status,
              a.decided_at IS NOT NULL AS decided
         FROM migration_id_map m JOIN applications a ON a.id = m.entity_id
        WHERE m.entity = 'applications' AND m.source_path LIKE $1 AND split_part(m.source_path, '/', 4) LIKE 'h-rival-%'
        ORDER BY 1, 2`, [`users/${who}/askedServices/%`, hiredId]);
    assert.deepEqual(rows, [
      { project: 'h-rival-first', hire: false, status: 'pending', decided: false },
      { project: 'h-rival-first', hire: true, status: 'approved', decided: true },
      { project: 'h-rival-last', hire: false, status: 'pending', decided: false },
      { project: 'h-rival-last', hire: true, status: 'approved', decided: true },
    ], 'each quote as the source left it, whichever came first');
    // The card: three replies averaging two hours («خلال 2 ساعات»). Before 0324 it was five, one of them
    // instant and one of them twenty-six years long.
    const { rows: [card] } = await db.query(
      `SELECT quote_responses AS n, quote_response_minutes::float AS minutes, avg_response_minutes::float AS average
         FROM contractor_profiles WHERE account_id = $1`, [clockId]);
    assert.deepEqual(card, { n: 3, minutes: 360, average: 120 }, 'the replies the product could have produced, and only those');
    // And the verifiers, through `run`: L10 expects every quote as it loaded, and G recounts the replies
    // and their minutes by the clock's own rule.
    const l10 = await applicationsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.equal(l10.counts?.checked, docs.length, 'CONTROL: L10 read every quote: ' + JSON.stringify(l10));
    assert.deepEqual(l10.detail ?? [], [], 'L10 refused what loaded');
    const g = await countersRecompute.run({ sql: db, ran: new Set(['requests']) });
    assert.deepEqual([g.ok, g.detail ?? []], [true, []], 'G refused the counters: ' + JSON.stringify(g));
  });
});

// ## The complaints register: its enums as the app read them, and its category as filed (LB-2d; rev)
//
// Each enum was cast raw, so one value the type does not list rolled back the whole load. A status,
// an action and an actor publish nothing (they are between the complainant and the moderators), so
// they load as the app and the trigger read them, flagged. The CATEGORY feeds `complaint_digest`,
// the register's provability hash, and only the intake writes it, from a closed list: one outside
// that list stops the load, and says which complaint and which value (rev).
const COMPLAINT = (n, over = {}) => ({
  path: `complaints/MK-2026-00010${n}-ABC${'DEFGHJK'[n]}`, id: `MK-2026-00010${n}-ABC${'DEFGHJK'[n]}`,
  data: { caseNumber: `MK-2026-00010${n}-ABC${'DEFGHJK'[n]}`, complainantName: 'مشتكٍ للاختبار',
          complainantPhone: phone(80 + n), category: 'ad', subject: 'إعلان مخالف للاختبار',
          details: 'تفاصيل الشكوى المقدمة للاختبار', source: 'web',
          createdAt: '2026-09-01T10:00:00Z', dueAt: '2026-09-15T10:00:00Z', ...over },
});
test('complaints: a status, an action and an actor load as the app read them — exactly, never trimmed — flagged when unknown, padded or absent; nothing stops the load (LB-2d; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const signer = await owner(7);
    const DOCS = [
      // A padded status: every Firebase reader matched it exactly, so the app showed received.
      COMPLAINT(1, { status: ' inReview ', lastAction: 'underStudy', timeline: [
        { status: 'received', action: 'none', actor: 'complainant', at: '2026-09-01T10:00:00Z' },
        { status: 'inReview', action: 'called them', actor: 'moderator', at: '2026-09-02T10:00:00Z' },
      ] }),
      COMPLAINT(2, { status: 'escalated', lastAction: 'phoned the advertiser' }),
      // An unknown status and an unknown timeline entry on one complaint: counted once, for the complaint.
      COMPLAINT(3, { status: 'escalated', timeline: [{ status: 'received', action: 'none', actor: 'auditor' }] }),
      // A padded action, and a padded complainant on a stage that names a signer: it loads as the
      // platform's, as the app showed it (`isMine` false), so the stage's signer may stay (rev).
      COMPLAINT(4, { status: 'resolved', lastAction: ' adRemoved ', timeline: [
        { status: 'received', action: 'none', actor: 'platform', at: '2026-09-01T10:00:00Z', by: '' },
        { status: 'inReview', action: 'none', actor: ' complainant ', at: '2026-09-04T10:00:00Z', by: signer },
      ] }),
      // ONLY a stage with no status, on a resolved complaint: received, as the app showed it, and the
      // absence alone is flagged (rev).
      COMPLAINT(5, { status: 'resolved', lastAction: 'adRemoved', timeline: [
        { status: 'received', action: 'none', actor: 'platform', at: '2026-09-01T10:00:00Z', by: '' },
        { action: 'adRemoved', actor: 'platform', at: '2026-09-03T10:00:00Z', by: '' },
      ] }),
      // CONTROL: written as the server writes, and undecided (no last action yet): not flagged.
      COMPLAINT(6, { status: 'inReview', timeline: [
        { status: 'received', action: 'none', actor: 'platform', at: '2026-09-01T10:00:00Z', by: '' },
      ] }),
    ];
    write('complaints', DOCS);
    const out = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every complaint loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('enum_value_unknown'), 5,
      'once per complaint, for the first five; the sixth is written as the server writes and is not flagged');
    const { rows } = await db.query(
      `SELECT c.case_number, c.status::text AS status, c.last_action::text AS action,
              (SELECT json_agg(json_build_object('s', t.status, 'a', t.action, 'by', t.actor, 'signed', t.by_id IS NOT NULL)
                         ORDER BY t.ordinal)
                 FROM complaint_timeline t WHERE t.complaint_id = c.id) AS timeline
         FROM complaints c WHERE c.case_number = ANY($1) ORDER BY 1`, [DOCS.map((d) => d.id)]);
    const stage = (s, a, by, signed = false) => ({ s, a, by, signed });
    assert.deepEqual(rows, [
      { case_number: DOCS[0].id, status: 'received', action: 'underStudy',
        timeline: [stage('received', 'none', 'complainant'), stage('inReview', 'none', 'platform')] },
      { case_number: DOCS[1].id, status: 'received', action: 'none', timeline: null },
      { case_number: DOCS[2].id, status: 'received', action: 'none', timeline: [stage('received', 'none', 'platform')] },
      { case_number: DOCS[3].id, status: 'resolved', action: 'none',
        timeline: [stage('received', 'none', 'platform'), stage('inReview', 'none', 'platform', true)] },
      { case_number: DOCS[4].id, status: 'resolved', action: 'adRemoved',
        timeline: [stage('received', 'none', 'platform'), stage('received', 'adRemoved', 'platform')] },
      { case_number: DOCS[5].id, status: 'inReview', action: 'none', timeline: [stage('received', 'none', 'platform')] },
    ]);
    // L7 expects the status as the app read it, written out on its own, and finds nothing to refuse.
    const l7 = await complaintsMatchSource.run({ sql: db, dir, ran: new Set(['complaints']) });
    assert.deepEqual({ ok: l7.ok, checked: l7.counts?.checked, detail: l7.detail ?? [] },
                     { ok: true, checked: DOCS.length, detail: [] });
  });
});

test('complaints: a category outside the intake\'s list stops the load BY NAME — the complaint and the value — rather than a bare cast error (LB-2d; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const bad = COMPLAINT(3, { category: 'fraud' });
    write('complaints', [COMPLAINT(4), bad]);
    const runId = await newRun('complaints');
    await assert.rejects(
      () => complaints.run({ sql: db, dir, runId, log: () => {} }),
      (e) => {
        assert.equal(e.message, `complaint ${bad.path}: category "fraud" is not one the intake accepts `
          + '(ad, advertiser, service, payment, privacy, other). The record was changed outside the intake; '
          + 'correct it in Firestore and rerun.');
        return true;
      });
  });
});

test('complaints: a stage with no readable time loads at the stand-in, never the load\'s clock, and a complainant\'s stage that names a signer loads without it — each flagged once per complaint, and neither stops the load (LB-2e; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const signer = await owner(8);
    const DOCS = [
      // Two stages without a readable time on one complaint: no `at` at all, and words.
      COMPLAINT(1, { status: 'inReview', timeline: [
        { status: 'received', action: 'none', actor: 'platform', at: '2026-09-01T10:00:00Z', by: '' },
        { status: 'inReview', action: 'none', actor: 'platform', by: '' },
        { status: 'inReview', action: 'none', actor: 'platform', at: 'قبل يومين', by: '' },
      ] }),
      // A complainant's stage that names a signer, exactly written: it stopped the whole load.
      COMPLAINT(2, { status: 'inReview', timeline: [
        { status: 'received', action: 'none', actor: 'platform', at: '2026-09-01T10:00:00Z', by: '' },
        { status: 'inReview', action: 'none', actor: 'complainant', at: '2026-09-02T10:00:00Z', by: signer },
      ] }),
      // CONTROL: the platform's stage keeps its signer, and a complainant's with none is untouched.
      COMPLAINT(3, { status: 'resolved', lastAction: 'adRemoved', timeline: [
        { status: 'received', action: 'none', actor: 'platform', at: '2026-09-01T10:00:00Z', by: '' },
        { status: 'inReview', action: 'none', actor: 'complainant', at: '2026-09-02T10:00:00Z', by: '' },
        { status: 'resolved', action: 'adRemoved', actor: 'platform', at: '2026-09-03T10:00:00Z', by: signer },
      ] }),
    ];
    write('complaints', DOCS);
    const out = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every complaint loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.deepEqual(
      ['stage_time_assumed', 'stage_signer_dropped', 'enum_value_unknown'].map((f) => out.flags.get(f) ?? 0), [1, 1, 0],
      'once per complaint: the first for its two undated stages, the second for its signer; the third is the control');
    const { rows } = await db.query(
      `SELECT c.case_number,
              json_agg(json_build_object('by', t.actor, 'signed', t.by_id IS NOT NULL, 'at', t.at = $2::timestamptz,
                                         'now', t.at >= now() - interval '1 day') ORDER BY t.ordinal) AS timeline
         FROM complaints c JOIN complaint_timeline t ON t.complaint_id = c.id
        WHERE c.case_number = ANY($1) GROUP BY 1 ORDER BY 1`, [DOCS.map((d) => d.id), contractors.UNDATED_PHOTO_AT]);
    // `at`: the stage sits at the stand-in; `now`: it sits at the load's clock. Never the second.
    const stage = (by, signed, at) => ({ by, signed, at, now: false });
    assert.deepEqual(rows.map((r) => r.timeline), [
      [stage('platform', false, false), stage('platform', false, true), stage('platform', false, true)],
      [stage('platform', false, false), stage('complainant', false, false)],
      [stage('platform', false, false), stage('complainant', false, false), stage('platform', true, false)],
    ]);
  });
});

test('complaints: an evidence file with no readable time loads complete at the stand-in, never incomplete at the load\'s clock, so the worker\'s sweep run after the hour has none of it to delete — flagged once per complaint (mokawlon-2a\'s reviewer, B1)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const file = (n, over = {}) => ({ path: `complaintEvidence/case/${n}.jpg`, name: `ملف ${n}`, contentType: 'image/jpeg', bytes: 1000, ...over });
    const DOCS = [
      // Two files without a readable time on one complaint: no `at` at all, and words.
      COMPLAINT(1, { evidence: [file(1), file(2, { at: 'قبل يومين' })] }),
      // CONTROL: a dated file is complete at its own moment, as it always was.
      COMPLAINT(2, { evidence: [file(1, { at: '2026-09-02T10:00:00Z' })] }),
    ];
    write('complaints', DOCS);
    const out = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every complaint loaded: ' + JSON.stringify(out));
    assert.equal(out.flags.get('evidence_time_assumed') ?? 0, 1, 'once per complaint, for its two undated files');
    const ids = (await db.query('SELECT id FROM complaints WHERE case_number = ANY($1)', [DOCS.map((d) => d.id)])).rows.map((r) => r.id);
    // `done`: complete; `at` and `doneAt`: at the stand-in; `now`: at the load's clock. Never the last.
    const { rows } = await db.query(
      `SELECT c.case_number,
              json_agg(json_build_object('done', e.completed_at IS NOT NULL, 'at', e.at = $2::timestamptz,
                                         'doneAt', e.completed_at = $2::timestamptz, 'now', e.at >= now() - interval '1 day')
                       ORDER BY e.ordinal) AS files
         FROM complaints c JOIN complaint_evidence e ON e.complaint_id = c.id WHERE c.id = ANY($1) GROUP BY 1 ORDER BY 1`,
      [ids, contractors.UNDATED_PHOTO_AT]);
    const loaded = (atStandIn) => ({ done: true, at: atStandIn, doneAt: atStandIn, now: false });
    assert.deepEqual(rows.map((r) => r.files), [[loaded(true), loaded(true)], [loaded(false)]]);
    // The worker's sweep, an hour on: whatever the load's clock dated is moved back two hours, as 0130's own sweep
    // test moves it. Loaded right there is nothing to move, and the sweep lists none of these complaints' files.
    await db.query(`UPDATE complaint_evidence SET at = at - interval '2 hours' WHERE complaint_id = ANY($1) AND at >= now() - interval '1 day'`, [ids]);
    const stale = (await db.query('SELECT complaint_id, ordinal FROM complaint_evidence_stale(200) WHERE complaint_id = ANY($1)', [ids])).rows;
    assert.deepEqual(stale, [], 'the sweep would delete a loaded file: the stored object first, then its row');
  });
});

test('complaints: a complainant\'s stage that names someone who is no account here is flagged too, and loads unsigned all the same (mokawlon-2a\'s reviewer, B3)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const DOCS = [
      COMPLAINT(1, { status: 'inReview', timeline: [
        { status: 'received', action: 'none', actor: 'platform', at: '2026-09-01T10:00:00Z', by: '' },
        { status: 'inReview', action: 'none', actor: 'complainant', at: '2026-09-02T10:00:00Z', by: 'not-an-account' },
      ] }),
      // CONTROL: what the server writes on a complainant's stage, a blank name, and no name at all, name nobody.
      COMPLAINT(2, { status: 'inReview', timeline: [
        { status: 'received', action: 'none', actor: 'complainant', at: '2026-09-01T10:00:00Z', by: '' },
        { status: 'inReview', action: 'none', actor: 'complainant', at: '2026-09-02T10:00:00Z', by: '  ' },
        { status: 'inReview', action: 'none', actor: 'complainant', at: '2026-09-03T10:00:00Z' },
      ] }),
    ];
    write('complaints', DOCS);
    const out = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every complaint loaded: ' + JSON.stringify(out));
    assert.equal(out.flags.get('stage_signer_dropped') ?? 0, 1, 'the first complaint alone: one of its stages named someone');
    const { rows: [r] } = await db.query(
      `SELECT count(*)::int AS signed FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id
        WHERE c.case_number = ANY($1) AND t.by_id IS NOT NULL`, [DOCS.map((d) => d.id)]);
    assert.equal(r.signed, 0, 'every complainant\'s stage loaded unsigned');
  });
});

// ## An undated review, report or complaint loads at the stand-in, never the load's clock (LB-5)
//
// Each time column was `DEFAULT now()`, and `insertRow` drops a null, so a review, a report or a complaint
// with no readable time took the load's clock: the load is one transaction, so every such row shared the
// NEWEST instant, first in C3, O2 and Q7, and a closed complaint stopped the whole load, closed before it was
// registered (rev's carry on IX-1c; mokawlon-2a's reviewer, B4). The register's other times stopped the load
// too: a deadline (`due_at` has no default), a decider with no decision time (`complaints_check1`; the
// reviewer's B5), and a pause beside a close (`complaints_check2`).
test('reviews: a review with no readable date loads at the stand-in, never the load\'s clock, and a reply with none at the review\'s own time; each flagged once per review (LB-5; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const subject = await owner(++tag);
    const rater = await owner(++tag);
    const users = await newRun('users');
    for (const p of [subject, rater]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    const DATED = '2026-03-01T10:00:00Z';
    const DOCS = [
      ['undated', {}],
      ['words', { date: 'قبل يومين' }],
      ['dated', { date: DATED }],                                                   // CONTROL
      ['reply-undated', { date: DATED, reply: 'شكرًا لك' }],
      ['reply-dated', { date: DATED, reply: 'شكرًا لك', replyDate: '2026-03-02T10:00:00Z' }],   // CONTROL
      ['both-undated', { reply: 'شكرًا لك' }],
    ];
    write('*/reviews', DOCS.map(([id, over]) => ({ path: `users/${subject}/reviews/${id}-${tag}`, id: `${id}-${tag}`,
                                                  data: { raterPhone: rater, rate: 4, body: 'تقييم للاختبار', ...over } })));
    const out = await reviewsLoader.run({ sql: db, dir, runId: await newRun('reviews'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every review loaded: ' + JSON.stringify(out));
    assert.equal(out.flags.get('written_time_assumed') ?? 0, 4, 'once each: the two undated, the undated reply, and the review undated with its reply');
    assert.equal(out.flags.get('bad_date') ?? 0, 1, 'the words, as before');
    // `at`: the review sits at the stand-in; `now`: at the load's clock, never; `reply`: whose time the reply took.
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, r.written_at = $2::timestamptz AS at,
              r.written_at >= now() - interval '1 day' AS now,
              CASE WHEN r.replied_at IS NULL THEN NULL WHEN r.replied_at = $2::timestamptz THEN 'stand-in'
                   WHEN r.replied_at = r.written_at THEN 'review' ELSE 'own' END AS reply
         FROM migration_id_map m JOIN reviews r ON r.id = m.entity_id
        WHERE m.entity = 'reviews' AND m.source_path LIKE $1`, [`users/${subject}/reviews/%`, contractors.UNDATED_PHOTO_AT]);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id.replace(`-${tag}`, ''), [r.at, r.now, r.reply]])), {
      undated: [true, false, null], words: [true, false, null], dated: [false, false, null],
      'reply-undated': [false, false, 'review'], 'reply-dated': [false, false, 'own'], 'both-undated': [true, false, 'stand-in'],
    });
  });
});

test('moderation: a report with no readable date is filed at the stand-in, never the load\'s clock, flagged once; a dismissed one is resolved at the same time; L13 agrees (LB-5; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const reporter = await owner(++tag);
    const reported = await owner(++tag);
    const ROWS = [['undated', {}], ['words', { createdAt: 'قبل يومين' }], ['dismissed-undated', { status: 'dismissed' }],
                  ['dated', { createdAt: '2026-01-02T03:04:05Z' }]];   // the last, the CONTROL
    write('verificationRequests', []);
    write('reports', ROWS.map(([id, over]) => ({ path: `reports/${id}-${tag}`, id: `${id}-${tag}`,
                                                data: { reporterPhone: reporter, reportedPhone: reported, kind: 'review', reason: 'spam',
                                                        details: 'تفاصيل', ...over } })));
    const out = await moderation.run({ sql: db, dir, runId: await newRun('reports'), log: () => {} });
    assert.equal(out.loaded, ROWS.length, 'every report loaded: ' + JSON.stringify(out));
    assert.equal(out.flags.get('filed_time_assumed') ?? 0, 3, 'the three undated, once each; the dated is the control');
    assert.equal(out.flags.get('review_time_assumed') ?? 0, 1, 'the dismissal, resolved at its filing time');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 2) AS id, r.filed_at = $2::timestamptz AS at, r.filed_at >= now() - interval '1 day' AS now,
              r.resolved_at = r.filed_at AS resolved_then
         FROM migration_id_map m JOIN reports r ON r.id = m.entity_id
        WHERE m.entity = 'reports' AND m.source_path = ANY($1)`, [ROWS.map(([id]) => `reports/${id}-${tag}`), contractors.UNDATED_PHOTO_AT]);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id.replace(`-${tag}`, ''), [r.at, r.now, r.resolved_then]])), {
      undated: [true, false, null], words: [true, false, null], 'dismissed-undated': [true, false, true], dated: [false, false, null],
    });
    // L13 applies the loader's own FIELDS, so it expects the stand-in too, and finds nothing to refuse.
    const l13 = await reportsMatchSource.run({ sql: db, dir, ran: new Set(['moderation']) });
    assert.deepEqual([l13.ok, l13.counts?.checked, l13.detail ?? []], [true, ROWS.length, []], 'L13 disagreed with the loader');
  });
});

test('complaints: no readable registration time loads at the stand-in and stops nothing, a closed case included; no deadline takes the register\'s own, or the stand-in; a decider with no decision time takes the closing time, else the registration time; each flagged once per complaint (LB-5; mokawlon-2a\'s reviewer, B4, B5)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const signer = await owner(9);
    const decided = { status: 'resolved', lastAction: 'adRemoved', closedAt: '2026-09-03T10:00:00Z' };
    const DOCS = [
      COMPLAINT(0, { status: 'received' }),                                                  // CONTROL: every time readable
      // B4: closed, and no registration time. At the load's clock it was registered after it was closed.
      COMPLAINT(1, { createdAt: undefined, ...decided, resolvedBy: signer, resolvedAt: '2026-09-03T09:59:00Z' }),
      COMPLAINT(2, { createdAt: 'قبل يومين', status: 'inReview' }),                          // open, words
      COMPLAINT(3, { status: 'received', dueAt: undefined }),                                // no deadline
      COMPLAINT(4, { status: 'received', createdAt: undefined, dueAt: undefined }),          // neither
      COMPLAINT(5, { ...decided, resolvedBy: signer }),                                      // B5, closed
      COMPLAINT(6, { status: 'inReview', resolvedBy: signer }),                              // B5, still open
    ];
    write('complaints', DOCS);
    const out = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every complaint loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.deepEqual(
      ['registered_time_assumed', 'due_time_assumed', 'review_time_assumed', 'sla_pause_dropped', 'enum_value_unknown']
        .map((f) => out.flags.get(f) ?? 0), [3, 2, 2, 0, 0],
      'once per complaint: 1, 2 and 4 registered; 3 and 4 due; 5 and 6 decided; nothing else');
    const { rows } = await db.query(
      `SELECT c.case_number, c.registered_at = $2::timestamptz AS registered, c.registered_at >= now() - interval '1 day' AS now,
              CASE WHEN c.due_at = $2::timestamptz THEN 'stand-in'
                   WHEN c.due_at = add_business_days(c.registered_at, complaint_sla_days()) THEN 'register' ELSE 'own' END AS due,
              CASE WHEN c.resolved_at IS NULL THEN NULL WHEN c.resolved_at = c.closed_at THEN 'closed'
                   WHEN c.resolved_at = c.registered_at THEN 'registered' ELSE 'own' END AS resolved
         FROM complaints c WHERE c.case_number = ANY($1) ORDER BY 1`, [DOCS.map((d) => d.id), contractors.UNDATED_PHOTO_AT]);
    assert.deepEqual(rows.map((r) => [r.registered, r.now, r.due, r.resolved]), [
      [false, false, 'own', null],
      [true, false, 'own', 'own'],
      [true, false, 'own', null],
      [false, false, 'register', null],
      [true, false, 'stand-in', null],
      [false, false, 'own', 'closed'],
      [false, false, 'own', 'registered'],
    ]);
    const l7 = await complaintsMatchSource.run({ sql: db, dir, ran: new Set(['complaints']) });
    assert.deepEqual({ ok: l7.ok, checked: l7.counts?.checked, detail: l7.detail ?? [] }, { ok: true, checked: DOCS.length, detail: [] });
  });
});

test('complaints: a pause beside a close loads without the pause, as Firebase read the pair, flagged once; an open case keeps its pause (LB-5)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const DOCS = [
      COMPLAINT(1, { status: 'withdrawn', closedAt: '2026-09-04T10:00:00Z', slaPausedSince: '2026-09-02T10:00:00Z' }),
      COMPLAINT(2, { status: 'awaitingComplainant', slaPausedSince: '2026-09-02T10:00:00Z' }),   // CONTROL
    ];
    write('complaints', DOCS);
    const out = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every complaint loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('sla_pause_dropped') ?? 0, 1, 'the closed case alone');
    const { rows } = await db.query(
      'SELECT case_number, sla_paused_since IS NOT NULL AS paused FROM complaints WHERE case_number = ANY($1) ORDER BY 1',
      [DOCS.map((d) => d.id)]);
    assert.deepEqual(rows.map((r) => r.paused), [false, true]);
  });
});

test('complaints: a closing time on an OPEN case loads without it, the status as loaded deciding, flagged once; a closed case keeps its own, and an open one keeps its pause (ETL-CLOSEDAT)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const at = '2026-09-04T10:00:00Z';
    const signer = await owner(3);
    // The earlier closure's record: a reopened case drops it with the closing time, as the تظلم does (FR24 F-1).
    const verdict = { metSla: true, processingMinutes: 7200, processingLabel: '5 أيام' };
    const DOCS = [
      // A decider and no decision time: the closing time as read still dates the earlier decision (B5).
      COMPLAINT(0, { status: 'inReview', closedAt: at, resolvedBy: signer, ...verdict }),
      COMPLAINT(1, { status: 'inReview', closedAt: at }),                                    // reopened by a moderator
      COMPLAINT(2, { status: 'awaitingComplainant', closedAt: at, slaPausedSince: '2026-09-05T10:00:00Z' }),
      COMPLAINT(3, { status: 'appealed', closedAt: at }),
      COMPLAINT(4, { status: ' resolved ', closedAt: at }),                                  // padded: loads received, as the app read it
      COMPLAINT(5, { status: 'resolved', lastAction: 'adRemoved', closedAt: at, ...verdict }), // CONTROL: closed keeps it
      COMPLAINT(6, { status: 'inReview' }),                                                  // CONTROL: open, none to drop
    ];
    write('complaints', DOCS);
    const out = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every complaint loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.deepEqual(['closed_time_dropped', 'sla_pause_dropped'].map((f) => out.flags.get(f) ?? 0), [5, 0], 'the five open cases with a closing time; no pause dropped');
    assert.equal(out.flags.get('review_time_assumed') ?? 0, 1, 'the decider with no decision time');
    const { rows } = await db.query(
      `SELECT c.status::text AS status, c.closed_at IS NOT NULL AS closed, c.sla_paused_since IS NOT NULL AS paused, p.overdue,
              c.resolved_at = $2::timestamptz AS resolved_at_close, c.met_sla, c.processing_minutes, c.processing_label
         FROM complaints c CROSS JOIN LATERAL complaint_processing(c.closed_at, c.sla_paused_since, c.sla_paused, c.registered_at, c.due_at) p
        WHERE c.case_number = ANY($1) ORDER BY c.case_number`, [DOCS.map((d) => d.id), at]);
    assert.equal(rows[0].resolved_at_close, true, 'the decider\'s time is the closing time as read');
    assert.deepEqual([rows[0], rows[5]].map((r) => [r.met_sla, r.processing_minutes, r.processing_label]),
      [[null, 0, ''], [true, 7200, '5 أيام']], 'the reopened case keeps no verdict; the closed one keeps its own');
    assert.deepEqual(rows.map((r) => [r.status, r.closed, r.paused, r.overdue]), [
      ['inReview', false, false, true],
      ['inReview', false, false, true],              // its clock runs: registered 1 Sep, due 15 Sep
      ['awaitingComplainant', false, true, false],   // paused, as its status says
      ['appealed', false, false, true],
      ['received', false, false, true],
      ['resolved', true, false, false],
      ['inReview', false, false, true],
    ]);
  });
});

// ## A flag counts the unit its text names: once per document (LB-4)
//
// enum_value_unknown was counted once per document by the properties, advert, moderation,
// notification and complaint loaders, once per field by the listings loader, and twice on a quote
// whose status and visit, materials or VAT were both unknown. partial_document says "Count of
// documents affected, not of pieces", and every loader passed it on every parked piece. And a
// complaint's parked timeline entries were named by how many had loaded before them, so two in a
// row were both `[1]`.
test('flags: a quote counts once however many of its enums are unknown, and a complaint with three parked pieces counts once, each piece named by its place (LB-4)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const contractor = await owner(++tag);
    const users = await newRun('users');
    for (const p of [who, contractor]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    // Two quotes: one whose status, materials and a round's mover are all unknown, and one whose status
    // alone is (rev's carry from LB-3: the status and the rounds in one count).
    const QUOTES = { twice: { status: 'shortlisted', materials: 'partly', rounds: [{ by: 'moderator', kind: 'counter', price: 1 }] },
                     alone: { status: 'shortlisted' } };
    write('*/askedServices', Object.keys(QUOTES).map((id) => ({
      path: `users/${who}/askedServices/${id}`, id,
      data: { serviceDetails: `مشروع ${id} لعرض واحد`, location: 'الرياض', services: [], status: 'open', isOpen: true,
              date: '2026-09-01 10:00:00.000' },
    })));
    write('*/applications', Object.entries(QUOTES).map(([id, over]) => ({
      path: `users/${who}/askedServices/${id}/applications/${contractor}`, id: contractor,
      data: { message: 'عرض للاختبار', date: '2026-09-02 10:00:00.000', ...over },
    })));
    write('users', []);
    const quotes = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(quotes.rows.applications, 2, JSON.stringify(quotes));
    assert.equal(quotes.flags.get('enum_value_unknown'), 2, 'once per quote: the one with three unknowns, and the one whose status alone is');

    write('complaints', [COMPLAINT(4, {
      timeline: ['x', 'y', { status: 'received', action: 'none', actor: 'complainant', at: '2026-09-01T10:00:00Z' }],
      evidence: [7],
    })]);
    const register = await complaints.run({ sql: db, dir, runId: await newRun('complaints'), log: () => {} });
    assert.equal(register.loaded, 1, JSON.stringify(register));
    assert.equal(register.flags.get('partial_document'), 1, 'three parked pieces of one complaint: one document');
    const { rows } = await db.query(
      `SELECT split_part(source_path, '#', 2) AS part FROM migration_quarantine
        WHERE source_path LIKE $1 AND resolved_at IS NULL ORDER BY 1`, [`${COMPLAINT(4).path}#%`]);
    assert.deepEqual(rows.map((r) => r.part), ['evidence[1]', 'timeline[1]', 'timeline[2]'], 'each piece named by its place');
  });
});

// `duplicate_dropped` keeps its own unit, each repeat, in both loaders that raise it: the per-document
// count is `partial_document`'s alone (rev, LB-4). Neither count was pinned anywhere.
test('a flag passed with a parked piece keeps its own unit: a trade listed three times is two repeats dropped, as a photo saved three times into one ideabook is (LB-4; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const users = await newRun('users');
    const phone = await owner(++tag);
    const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [phone])).rows[0].id;
    await db.query(`INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
                   [`users/${phone}`, account, users]);
    write('users', [{ path: `users/${phone}`, id: phone,
                      data: { name: 'مقاول للاختبار', wasCustomer: false, services: ['مقاول عام', 'مقاول عام', 'مقاول عام'] } }]);
    const out = await contractors.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.deepEqual(['duplicate_dropped', 'partial_document'].map((f) => out.flags.get(f) ?? 0), [2, 0],
      'two repeats of one trade, each counted; nothing partial about the contractor');
    const { rows: [tr] } = await db.query('SELECT count(*)::int AS n FROM contractor_trades WHERE account_id = $1', [account]);
    assert.equal(tr.n, 1, 'the trade loaded once');

    for (const name of ['*/blocked', '*/saved', '*/savedGoods', '*/savedProperties', '*/savedRequests']) write(name, []);
    const photo = (n) => ({ photo: { imageUrl: `https://files.mokawlon.com/public/images/ix-${n}.webp` } });
    write('*/ideabooks', [{ path: `users/${phone}/ideabooks/b1`, id: 'b1',
                            data: { title: 'أفكاري', items: [photo(1), photo(1), photo(2), photo(1)] } }]);
    const so = await social.run({ sql: db, dir, runId: await newRun('*/blocked'), log: () => {} });
    assert.deepEqual(['duplicate_dropped', 'partial_document'].map((f) => so.flags.get(f) ?? 0), [2, 0],
      'two repeats of one photo in one ideabook, each counted');
    const { rows: [it] } = await db.query(
      `SELECT count(*)::int AS n FROM ideabook_items i JOIN ideabooks b ON b.id = i.book_id WHERE b.account_id = $1`, [account]);
    assert.equal(it.n, 2, 'each photo loaded once');
  });
});

// ## A list holding a label is not that label (LB-1b; rev)
//
// `readEnum` read `String(value)`, so the one-element list `['approved']` passed the exact-approval rule:
// a listing published, a quote hired, that Firebase never counted (`after.status === 'approved'`, the
// boards' `== 'approved'`). A hand edit is enough to write one. Only a string is an enum's value now, in
// the loaders and in every verifier's written-out rule.
test('enums: a list holding a label is not that label — a listing with [\'approved\'] loads pending and a quote with it hires nobody, flagged, and the verifiers agree (LB-1b; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    // A list holding the approval, and one holding a rejection: neither is a label, so both load pending.
    write('listings', ['approved', 'rejected'].map((label) => ({ path: `listings/list-${label}`, id: `list-${label}`,
      data: { ...LOADERS.listings.data(who, `list-${label}`), status: [label] } })));
    write('*/goods', []);
    const board = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.deepEqual([board.loaded, board.flags.get('enum_value_unknown')], [2, 2], JSON.stringify(board));
    const { rows } = await db.query(
      `SELECT m.source_path, l.status::text AS status FROM listings l JOIN migration_id_map m ON m.entity_id = l.id
        WHERE m.entity = 'listings' AND m.source_path LIKE 'listings/list-%' ORDER BY 1`);
    assert.deepEqual(rows.map((r) => r.status), ['pending', 'pending'], 'a list holding a status was read as the status');
    // The whole answer, not a filtered line: a fidelity verifier says `status is X, source says Y`.
    const l6 = await listingsMatchSource.run({ sql: db, dir, ran: new Set(['listings']) });
    assert.deepEqual([l6.ok, l6.counts?.checked, l6.detail ?? []], [true, 2, []], 'the listings verifier read a list as its label');

    const contractor = await owner(++tag);
    const users = await newRun('users');
    for (const p of [who, contractor]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    write('*/askedServices', [{
      path: `users/${who}/askedServices/e-list`, id: 'e-list',
      data: { serviceDetails: 'مشروع لعرض حالته قائمة', location: 'الرياض', services: [], status: 'open', isOpen: true,
              date: '2026-09-01 10:00:00.000' },
    }]);
    write('*/applications', [{
      path: `users/${who}/askedServices/e-list/applications/${contractor}`, id: contractor,
      data: { message: 'عرض للاختبار', date: '2026-09-02 10:00:00.000', status: ['approved'], materials: ['included'] },
    }]);
    write('users', []);
    const quotes = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.deepEqual([quotes.rows.applications, quotes.flags.get('enum_value_unknown')], [1, 1], JSON.stringify(quotes));
    const { rows: [q] } = await db.query(
      `SELECT a.status::text AS status, a.materials::text AS materials,
              (SELECT count(*)::int FROM engagements e WHERE e.application_id = a.id) AS hired
         FROM applications a JOIN migration_id_map m ON m.entity_id = a.id
        WHERE m.entity = 'applications' AND m.source_path LIKE $1`, [`users/${who}/askedServices/e-list/%`]);
    assert.deepEqual(q, { status: 'pending', materials: 'unspecified', hired: 0 }, 'a list holding a label was read as the label');
    const l10 = await applicationsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.deepEqual(l10.detail ?? [], [], 'L10 read the list as the label');
  });
});

// A project's status reads only a string, as every Firebase reader read it (LB-1b, found before its
// round): the function's `statusOf`, the app's `_statusFrom` and the site's read anything else as no
// status and fell back to `isOpen`. `String(['open'])` published a project they all showed as closed.
test('requests: a project\'s status reads only a string — a list holding \'open\' is no status, so the project is what its isOpen says, flagged; a padded label is trimmed as every reader trimmed it; and L3 now compares the status, a hire included (LB-1b)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const contractor = await owner(++tag);
    const users = await newRun('users');
    for (const p of [who, contractor]) {
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, account, users]);
    }
    const DOCS = [
      // A list holding 'open' beside isOpen false: every reader showed it closed, and it was published.
      ['list-closed', { status: ['open'], isOpen: false }],
      // The same list beside isOpen true: open, because isOpen says so.
      ['list-open', { status: ['open'], isOpen: true }],
      // A label no reader knew: what isOpen says.
      ['unknown', { status: 'archived', isOpen: false }],
      // A padded label: trimmed, as all three readers trimmed it, and not flagged.
      ['padded', { status: ' open ', isOpen: true }],
      // Open and hired: the hire moves it under way, on the ETL path too, and L3 must expect that.
      ['hired', { status: 'open', isOpen: true }],
      // CONTROL: written as the apps write it.
      ['exact', { status: 'open', isOpen: true }],
    ];
    // As the app writes a project: its document id IS its date string, which L3 holds `legacy_key` to.
    const idOf = Object.fromEntries(DOCS.map(([name], i) => [name, `2026-09-01 10:00:0${i}.000`]));
    write('*/askedServices', DOCS.map(([name, d]) => ({
      path: `users/${who}/askedServices/${idOf[name]}`, id: idOf[name],
      data: { serviceDetails: `مشروع ${name} لقراءة حالته`, location: 'الرياض', services: [],
              date: idOf[name], ...d },
    })));
    write('*/applications', [{
      path: `users/${who}/askedServices/${idOf.hired}/applications/${contractor}`, id: contractor,
      data: { message: 'عرض للاختبار', date: '2026-09-02 10:00:00.000', status: 'approved',
              decidedAt: '2026-09-03 10:00:00.000' },
    }]);
    write('users', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.deepEqual([out.rows.requests, out.rows.applications, out.flags.get('enum_value_unknown') ?? 0], [DOCS.length, 1, 3],
      'every project and the hire loaded; three projects whose status was no label the readers knew, once each');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, r.status::text AS status
         FROM migration_id_map m JOIN requests r ON r.id = m.entity_id
        WHERE m.entity = 'requests' AND m.source_path LIKE $1`, [`users/${who}/askedServices/%`]);
    const nameOf = Object.fromEntries(Object.entries(idOf).map(([name, id]) => [id, name]));
    assert.deepEqual(Object.fromEntries(rows.map((r) => [nameOf[r.id], r.status])), {
      exact: 'open', hired: 'inProgress', 'list-closed': 'closed', 'list-open': 'open',
      padded: 'open', unknown: 'closed',
    }, 'a list holding a status was read as the status');
    // The whole answer, not a filtered line: a fidelity verifier says `status is X, source says Y`.
    const l3 = await requestsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.deepEqual([l3.ok, l3.counts?.checked, l3.detail ?? []], [true, DOCS.length, []], 'L3 disagreed with the loader');
  });
});

// ## A true-or-false field reads as both apps read it (rev, LB-1b)
//
// Both apps read these through `asBool`: a boolean as itself, a finite number as `!= 0`, the words
// trimmed in any case, and the field's default for anything else. The loaders read `!== false`, so `0`
// and "false" loaded ON: an advert its owner switched off was published, and a contractor both apps
// showed closed for work showed as available. And `=== true` read a dispute written "true" as none.
// Each verifier's written-out rule is asked about the very row the loader wrote.
const tupleOf = (verifier, row, doc, key) => {
  const hit = verifier.compare(row, doc.data, doc).find(([k]) => k === key);
  assert.ok(hit, `${verifier.id} compares no ${key}`);
  return hit;
};

test('boards: a switch reads as both apps read it — 0 and "false" are off, "true" is on — a dispute written "true" is a dispute, and a list is no wire name; each flagged once per advert, and the verifiers agree (LB-1b; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const P = [['p-zero', { isActive: 0 }], ['p-words', { isActive: ' FALSE ' }], ['p-yes', { isActive: 'true' }],
               ['p-disputed', { hasDisputes: 'true' }], ['p-control', { isActive: true }]];
    const pDocs = P.map(([id, over]) => ({ path: `properties/${id}`, id, data: { ...LOADERS.properties.data(who, id), ...over } }));
    write('properties', pDocs);
    const props = await properties.run({ sql: db, dir, runId: await newRun('properties'), log: () => {} });
    assert.deepEqual([props.loaded, props.flags.get('boolean_value_coerced') ?? 0], [P.length, 4],
      'every property loaded; four held something other than a boolean');
    const { rows: pRows } = await db.query(
      'SELECT legacy_key, is_active, has_disputes FROM properties WHERE legacy_key = ANY($1)', [P.map(([id]) => id)]);
    const pBy = Object.fromEntries(pRows.map((r) => [r.legacy_key, r]));
    assert.deepEqual(Object.fromEntries(P.map(([id]) => [id, [pBy[id].is_active, pBy[id].has_disputes]])), {
      'p-zero': [false, false], 'p-words': [false, false], 'p-yes': [true, false],
      'p-disputed': [true, true], 'p-control': [true, false],
    }, 'a switch or a dispute was not read as the apps read it');
    for (const doc of pDocs) {
      const [, actual, want] = tupleOf(propertiesMatchSource, pBy[doc.id], doc, 'has_disputes');
      assert.equal(actual, want, `L4's has_disputes disagrees with the loader on ${doc.id}`);
    }

    const L = [['l-zero', { isActive: 0 }], ['l-words', { isActive: 'false' }], ['l-control', {}],
               // A list holding a wire name is none: `['sold']` once loaded sold; now it is unstated, the column's default.
               ['l-list', { condition: ['new'], dealStatus: ['sold'] }]];
    const lDocs = L.map(([id, over]) => ({ path: `listings/${id}`, id, data: { ...LOADERS.listings.data(who, id), ...over } }));
    write('listings', lDocs);
    // A good no listing claims, switched off with a 0, as parse.ts says production holds.
    const good = { path: `users/${who}/goods/g-zero`, id: 'g-zero',
                   data: { name: 'سلعة موقوفة', price: 10, location: 'الرياض', date: '2026-09-01 10:00:00.000', isAvailable: 0 } };
    write('*/goods', [good]);
    const board = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.deepEqual([board.loaded, board.flags.get('boolean_value_coerced') ?? 0, board.flags.get('enum_value_unknown') ?? 0],
      [L.length + 1, 3, 1], 'every listing and the good loaded; three switches, and one listing whose wire values were lists');
    const { rows: lRows } = await db.query(
      `SELECT m.source_path, l.is_active, l.condition::text AS condition, l.deal_status::text AS deal_status
         FROM listings l JOIN migration_id_map m ON m.entity_id = l.id AND m.entity = 'listings'
        WHERE m.source_path = ANY($1)`, [[...lDocs, good].map((d) => d.path)]);
    const lBy = Object.fromEntries(lRows.map((r) => [r.source_path, r]));
    assert.deepEqual([...lDocs, good].map((d) => lBy[d.path].is_active), [false, false, true, true, false],
      'a switch, a good\'s included, was not read as the apps read it');
    assert.deepEqual([lBy['listings/l-list'].condition, lBy['listings/l-list'].deal_status], [null, 'available'],
      'a list matched a wire name: unstated, the condition is NULL and the deal status the column\'s default');
    const [, cActual, cWant] = tupleOf(listingsMatchSource, lBy['listings/l-list'], lDocs[3], 'condition');
    assert.equal(cActual, cWant, 'L5 read a list as a condition');

    const A = [['a-zero', { isActive: 0 }], ['a-words', { isActive: 'FALSE' }], ['a-control', {}]];
    const aDocs = A.map(([id, over]) => ({ path: `sponsoredAds/${id}`, id,
      data: { publisherPhone: who, title: `إعلان ${id} للاختبار`, details: 'تفاصيل', location: 'الرياض', status: 'pending', ...over } }));
    write('sponsoredAds', aDocs);
    const adv = await ads.run({ sql: db, dir, runId: await newRun('sponsoredAds'), log: () => {} });
    assert.deepEqual([adv.loaded, adv.flags.get('boolean_value_coerced') ?? 0], [A.length, 2], 'two adverts held something other than a boolean');
    const { rows: aRows } = await db.query(
      `SELECT m.source_path, a.is_active, a.status::text AS status, a.expires_at
         FROM sponsored_ads a JOIN migration_id_map m ON m.entity_id = a.id AND m.entity = 'sponsored_ads'
        WHERE m.source_path = ANY($1)`, [aDocs.map((d) => d.path)]);
    const aBy = Object.fromEntries(aRows.map((r) => [r.source_path, r]));
    assert.deepEqual(aDocs.map((d) => aBy[d.path].is_active), [false, false, true], 'an advert\'s switch was not read as the apps read it');
    for (const doc of aDocs) {
      const [, actual, want] = tupleOf(adsMatchSource, aBy[doc.path], doc, 'is_active');
      assert.equal(actual, want, `L6's is_active disagrees with the loader on ${doc.id}`);
    }
  });
});

test('contractors: open for work reads as both apps read it — 0 and "False" are closed, 1 is open — flagged once each, and the profile verifier agrees (LB-1b; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const users = await newRun('users');
    const PEOPLE = [['c-zero', { isAvailable: 0 }], ['c-words', { isAvailable: 'False' }], ['c-one', { isAvailable: 1 }],
                    ['c-control', { isAvailable: true }]];
    const phones = {};
    for (const [id] of PEOPLE) {
      phones[id] = await owner(++tag);
      const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [phones[id]])).rows[0].id;
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${phones[id]}`, account, users]);
    }
    write('users', PEOPLE.map(([id, over]) => ({ path: `users/${phones[id]}`, id: phones[id],
                                                 data: { name: 'مقاول للاختبار', wasCustomer: false, ...over } })));
    const out = await contractors.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.deepEqual([out.loaded, out.flags.get('boolean_value_coerced') ?? 0], [PEOPLE.length, 3],
      'every contractor loaded; three held something other than a boolean');
    const { rows } = await db.query(
      `SELECT a.phone, p.is_available FROM contractor_profiles p JOIN accounts a ON a.id = p.account_id WHERE a.phone = ANY($1)`,
      [Object.values(phones)]);
    const by = Object.fromEntries(rows.map((r) => [r.phone, r.is_available]));
    assert.deepEqual(PEOPLE.map(([id]) => by[phones[id]]), [false, false, true, true],
      'open for work was not read as the apps read it');
    const l2 = await contractorsMatchSource.run({ sql: db, dir, ran: new Set(['contractors']) });
    assert.deepEqual((l2.detail ?? []).filter((line) => /is_available/.test(line)), [], 'the profile verifier disagrees on is_available');
  });
});

test('requests: isOpen reads as both apps read it, absent as OPEN; and where status and an explicit isOpen disagree on openness, isOpen — the boards\' field — decides: a status of open beside isOpen false loads closed; each flagged, and L3 agrees (LB-1b; rev)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [who])).rows[0].id;
    await db.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
      [`users/${who}`, account, await newRun('users')]);
    const DOCS = [
      // No label any reader knew, and no isOpen: every reader showed it OPEN (absent reads as true).
      ['unread-absent', { status: 'archived' }],
      // No label, and isOpen in words: closed, as the words say.
      ['unread-words', { status: 'archived', isOpen: 'false' }],
      // Open by status, not by isOpen: on no open board in Firebase, so it loads closed.
      ['open-not-open', { status: 'open', isOpen: false }],
      // Closed by status, open by isOpen: it loads as its status, which hides, flagged.
      ['closed-but-open', { status: 'closed', isOpen: true }],
      // Open both ways, isOpen as a number: open, and flagged for the number alone.
      ['open-one', { status: 'open', isOpen: 1 }],
      // CONTROL: written as the apps write it.
      ['control', { status: 'open', isOpen: true }],
    ];
    const idOf = Object.fromEntries(DOCS.map(([name], i) => [name, `2026-09-02 10:00:0${i}.000`]));
    write('*/askedServices', DOCS.map(([name, d]) => ({
      path: `users/${who}/askedServices/${idOf[name]}`, id: idOf[name],
      data: { serviceDetails: `مشروع ${name} لقراءة انفتاحه`, location: 'الرياض', services: [], date: idOf[name], ...d },
    })));
    write('*/applications', []);
    write('users', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.deepEqual(['enum_value_unknown', 'boolean_value_coerced', 'project_open_disagreed'].map((f) => out.flags.get(f) ?? 0),
      [2, 2, 2], 'two unread statuses, two isOpen values that were not booleans, two disagreements');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, r.status::text AS status
         FROM migration_id_map m JOIN requests r ON r.id = m.entity_id
        WHERE m.entity = 'requests' AND m.source_path LIKE $1`, [`users/${who}/askedServices/%`]);
    const nameOf = Object.fromEntries(Object.entries(idOf).map(([name, id]) => [id, name]));
    assert.deepEqual(Object.fromEntries(rows.map((r) => [nameOf[r.id], r.status])), {
      'unread-absent': 'open', 'unread-words': 'closed', 'open-not-open': 'closed', 'closed-but-open': 'closed',
      'open-one': 'open', control: 'open',
    }, 'a project\'s openness was not read as the boards read it');
    const l3 = await requestsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.deepEqual([l3.ok, l3.counts?.checked, l3.detail ?? []], [true, DOCS.length, []], 'L3 disagreed with the loader');
  });
});

// ## The finder the licence_incomplete flag prints is run as printed (LB; rev)
//
// The owner decided (8 October 2026) that nobody is told automatically: when the count is above
// zero, the owner contacts those advertisers, through the query the flag's text carries. rev: not by
// `licence_retired_at`, which the load's own expiry sweep sets too. So: one advert moved over with no
// number, one with a complete licence that lapsed and that the sweep retires, and the printed query.
test('properties: the licence_incomplete finder, run exactly as the flag prints it, returns the incomplete advert and not the lapsed one the sweep retired (LB)', async (t) => {
  if (needDb(t)) return;
  const { sweepExpired } = await import('../src/sweep.mjs');
  await asPipeline(async () => {
    const who = await owner(++tag);
    // rev's case: an owner whose number never normalised. The accounts loader keeps such an account
    // with `phone` NULL and the raw string in `legacy_phone`, flagged `phone_invalid`, and the
    // properties loader matches owners by `legacy_phone`, so the advert loads all the same.
    const unnormalised = `غير صالح ${tag}`;
    await db.query('INSERT INTO accounts (phone, legacy_phone) VALUES (NULL, $1)', [unnormalised]);
    write('properties', [
      { path: 'properties/finder-incomplete', id: 'finder-incomplete', data: { ...SALE(who, 'fi'), status: 'approved', adLicenseNumber: undefined } },
      { path: 'properties/finder-unnormalised', id: 'finder-unnormalised', data: { ...SALE(unnormalised, 'fu'), status: 'approved', adLicenseNumber: undefined } },
      { path: 'properties/finder-lapsed', id: 'finder-lapsed', data: { ...SALE(who, 'fl'), status: 'approved', adLicenseExpiry: '2020-01-01' } },
    ]);
    write('*/goods', []);
    const out = await properties.run({ sql: db, dir, runId: await newRun('properties'), log: () => {} });
    assert.deepEqual([out.loaded, out.flags.get('licence_incomplete')], [3, 2], JSON.stringify(out));
    await sweepExpired(db);
    const { rows: both } = await db.query(
      `SELECT split_part(m.source_path, '/', 2) AS id, p.is_active, p.licence_retired_at IS NOT NULL AS retired
         FROM migration_id_map m JOIN properties p ON p.id = m.entity_id
        WHERE m.entity = 'properties' AND m.source_path LIKE 'properties/finder-%' ORDER BY 1`);
    assert.deepEqual(both, [{ id: 'finder-incomplete', is_active: false, retired: true },
                            { id: 'finder-lapsed', is_active: false, retired: true },
                            { id: 'finder-unnormalised', is_active: false, retired: true }],
      'CONTROL: all three are switched off and all carry licence_retired_at, so that column cannot tell them apart');
    const printed = FLAGS.licence_incomplete.match(/`(SELECT [^`]+)`/)?.[1];
    assert.ok(printed, 'the flag no longer prints a finder');
    const { rows } = await db.query(
      `SELECT f.title, f.phone FROM (${printed}) f JOIN properties p ON p.id = f.id
        JOIN migration_id_map m ON m.entity_id = p.id AND m.entity = 'properties'
       WHERE m.source_path LIKE 'properties/finder-%' ORDER BY 1`);
    // The two incomplete adverts and not the lapsed one, each with a number to call.
    assert.deepEqual(rows, [{ title: SALE(who, 'fi').title, phone: who },
                            { title: SALE(unnormalised, 'fu').title, phone: unnormalised }].sort((a, b) => (a.title < b.title ? -1 : 1)));
  });
});

// ## A listing's enum wire values load as their labels
//
// Firestore holds `condition: 'new'` for «جديد» — the wire name both clients write — and
// the enum label is `isNew`. `data.condition || null` failed that INSERT, and the listings
// load is one transaction, so ONE such listing stopped every listing loading. An unknown
// value loads NULL with a flag rather than failing the load. See ENUM_WIRE.
test('listings: every wire condition loads as its label, "new" included; unknown and empty load NULL', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const cases = { new: 'isNew', likeNew: 'likeNew', used: 'used', refurbished: 'refurbished',
                    scrap: 'scrap', '': null, excellent: null, toString: null };
    const docs = Object.keys(cases).map((c, i) => ({
      path: `listings/cond${i}`, id: `cond${i}`,
      data: { ...LOADERS.listings.data(who, `cond${i}`), condition: c,
              // The other three enums, each with a real wire value and one unknown. A unit price: a sale priced
              // by a period loads as its total since goods B12c (the test below).
              priceUnit: i === 0 ? 'perUnit' : i === 1 ? 'hourly' : '',
              deliveryScope: i === 0 ? 'kingdom' : i === 1 ? 'everywhere' : '',
              deliveryAvailable: i === 0,
              dealStatus: i === 0 ? 'reserved' : i === 1 ? 'gone' : 'available' },
    }));
    write('listings', docs);
    write('*/goods', []);
    const out = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.equal(out.loaded, docs.length, 'CONTROL: every listing loaded, "new" included: ' + JSON.stringify(out));
    const { rows } = await db.query(
      `SELECT m.source_path, l.condition::text AS condition, l.price_unit::text AS price_unit,
              l.delivery_scope::text AS delivery_scope, l.deal_status::text AS deal_status
         FROM migration_id_map m JOIN listings l ON l.id = m.entity_id WHERE m.entity = 'listings'`);
    const by = Object.fromEntries(rows.map((r) => [r.source_path.split('/').pop(), r]));
    Object.values(cases).forEach((want, i) => assert.equal(by[`cond${i}`].condition, want, `condition case ${i}`));
    assert.deepEqual([by.cond0.price_unit, by.cond0.delivery_scope, by.cond0.deal_status], ['perUnit', 'kingdom', 'reserved']);
    // An unknown deal status loads as the column default, not as the unknown string.
    assert.deepEqual([by.cond1.price_unit, by.cond1.delivery_scope, by.cond1.deal_status], [null, null, 'available']);
    // Every listing with an unknown value is COUNTED: the flag is how a silently dropped value
    // becomes visible. Once per document, as every loader counts it (LB-4): the two unknown
    // conditions (excellent, toString), and cond1, whose unit, scope and status are all unknown.
    assert.equal(out.flags.get('enum_value_unknown'), 3, `flags: ${JSON.stringify([...out.flags])}`);
  });
});

// ## A good written in an old mode loads in one of the app's four (goods B12c)
//
// 0574 folded every good in the database into the four modes once, and Firestore still holds the old ones, so a
// load that wrote them as stated would bring them back. The loader folds each on its way in, by the database's
// own `listing_mode_folded`; what each case loads is written out here, never derived from the fold.
const HEAVY = { category: 'excavator', offerGroup: 'rent' };
const FOLDS = [
  // [id, what the document states, what loads: [offer, period, unit, quantity, lowest order, the seller's fields], folded]
  ['clearance', { offerType: 'clearance', offerGroup: 'sale', unit: 'كيس', quantity: 10, minOrder: 2, priceUnit: 'perUnit' },
   ['sale', 'perUnit', 'كيس', 10, 2, {}], true],
  ['exchange', { offerType: 'exchange', offerGroup: 'sale' }, ['sale', null, null, 0, 0, {}], true],
  ['sale-by-day', { priceUnit: 'perDay' }, ['sale', 'total', null, 0, 0, {}], true],
  ['wish-by-month', { offerType: 'wantedBuy', offerGroup: 'wanted', priceUnit: 'perMonth' }, ['wantedBuy', 'total', null, 0, 0, {}], true],
  // A unit the catalogue never paired with the type: stated, it would stop the whole load at its foreign key.
  ['daily', { ...HEAVY, offerType: 'dailyRent', unit: 'كيس', quantity: 3, minOrder: 1 }, ['rent', 'perDay', null, 0, 0, {}], true],
  ['weekly', { ...HEAVY, offerType: 'weeklyRent' }, ['rent', 'perWeek', null, 0, 0, {}], true],
  ['monthly-by-hour', { ...HEAVY, offerType: 'monthlyRent', priceUnit: 'perHour' }, ['rent', 'perHour', null, 0, 0, {}], true],
  ['operator', { ...HEAVY, offerType: 'withOperator' }, ['rent', 'perDay', null, 0, 0, { withOperator: 'مع مشغل' }], true],
  ['operator-blank', { ...HEAVY, offerType: 'withOperator', specs: { withOperator: '  ' } },
   ['rent', 'perDay', null, 0, 0, { withOperator: 'مع مشغل' }], true],
  ['operator-answered', { ...HEAVY, offerType: 'withOperator', priceUnit: 'perWeek', specs: { withOperator: 'بدون مشغل' } },
   ['rent', 'perWeek', null, 0, 0, { withOperator: 'بدون مشغل' }], true],
  ['rent-with-unit', { ...HEAVY, offerType: 'rent', priceUnit: 'perDay', unit: 'وحدة', quantity: 5 }, ['rent', 'perDay', null, 0, 0, {}], true],
  ['rent', { ...HEAVY, offerType: 'rent', priceUnit: 'perDay' }, ['rent', 'perDay', null, 0, 0, {}], false],
  ['sale', { unit: 'كيس', quantity: 10, minOrder: 2, priceUnit: 'perUnit', specs: { color: 'رمادي' } },
   ['sale', 'perUnit', 'كيس', 10, 2, { color: 'رمادي' }], false],
  // The column keeps three decimals (numeric(14,3)): stored 2.001, which L5 takes as the column's rounding, not a fault.
  ['sale-fine', { unit: 'طن', quantity: 2.0005, priceUnit: 'perUnit' }, ['sale', 'perUnit', 'طن', 2.001, 0, {}], false],
  // A migrated good waits for its seller's first edit (0574, D3): loaded as stated.
  ['migrated', { ...HEAVY, offerType: 'dailyRent', unit: 'وحدة', quantity: 3, specs: { migrated: true } },
   ['dailyRent', null, 'وحدة', 3, 0, {}], false],
];

test('listings: a good written in an old mode loads in one of the app\'s four, folded by the database\'s own rule as 0574 folded the goods already loaded — clearance and exchange a sale, an old rent a rental by its own period with no unit or quantities, a period price on a sale or a wish its total, an unanswered operator «مع مشغل» — flagged once per good the fold changed; a good already in its mode, a migrated one and a good from `goods` load as stated; L5 and C1 agree, and L5 names each column a row holds against its fold (goods B12c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const docs = FOLDS.map(([id, over]) => ({ path: `listings/b12c-${id}`, id: `b12c-${id}`,
      data: { ...LOADERS.listings.data(who, `b12c-${id}`), ...over } }));
    // ONE LOAD PER GOOD, so the flag is pinned per good rather than as a total.
    for (const [i, doc] of docs.entries()) {
      write('listings', [doc]);
      write('*/goods', []);
      const out = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
      assert.equal(out.loaded, 1, `CONTROL, ${doc.id}: ` + JSON.stringify(out));
      assert.equal(out.flags.get('mode_folded') ?? 0, FOLDS[i][3] ? 1 : 0, `mode_folded, ${doc.id}`);
    }
    // A good no listing claims: migrated by `normaliseGood`, so a sale as stated.
    const good = { path: `users/${who}/goods/b12c-good`, id: 'b12c-good',
                   data: { name: 'بلك للبيع', price: 900, location: 'الرياض', date: '2026-02-01 10:00:00.000' } };
    write('listings', []);
    write('*/goods', [good]);
    const fromGoods = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.deepEqual([fromGoods.loaded, fromGoods.flags.get('mode_folded') ?? 0], [1, 0], JSON.stringify(fromGoods));

    const { rows } = await db.query(
      `SELECT m.source_path, l.offer_type, l.price_unit::text AS price_unit, l.unit_key, l.quantity::float8 AS quantity,
              l.min_order::float8 AS min_order, l.specs, l.migrated
         FROM migration_id_map m JOIN listings l ON l.id = m.entity_id
        WHERE m.entity = 'listings' AND m.source_path LIKE '%b12c-%'`);
    const by = Object.fromEntries(rows.map((r) => [r.source_path.split('/').pop(), r]));
    for (const [id, , want] of FOLDS) {
      const r = by[`b12c-${id}`];
      assert.deepEqual([r.offer_type, r.price_unit, r.unit_key, r.quantity, r.min_order, r.specs], want, id);
    }
    assert.deepEqual([by['b12c-migrated'].migrated, by['b12c-sale'].migrated], [true, false], 'the migrated flag');
    const g = by['b12c-good'];
    assert.deepEqual([g.offer_type, g.price_unit, g.unit_key, g.quantity, g.min_order, g.specs, g.migrated],
                     ['sale', null, null, 0, 0, {}, true], 'the good from goods');

    // The checks read the whole export, as a real load leaves it.
    write('listings', docs);
    write('*/goods', [good]);
    write('properties', []);
    const l5 = await listingsMatchSource.run({ sql: db, dir, ran: new Set(['listings']) });
    assert.deepEqual([l5.ok, l5.counts?.checked, l5.detail ?? []], [true, FOLDS.length + 1, []], 'L5 against the folded load');
    // C1 asks the pairs the insert sends: «إيجار يومي» in «كيس» is stored with no unit, so its unpaired unit is no pair.
    const c1 = await cataloguePairsExist.run({ dir, sql: db });
    assert.deepEqual([c1.ok, c1.skipped ?? false], [true, false], JSON.stringify(c1.detail));

    // Each column the fold decides, held against it: one row per column, put back as it was stated.
    const tamper = [
      ['daily', `offer_type = 'dailyRent'`, 'offer_type'],
      ['weekly', 'price_unit = NULL', 'price_unit'],
      ['clearance', 'unit_key = NULL', 'unit_key'],
      ['rent-with-unit', 'quantity = 5', 'quantity'],
      ['sale', 'min_order = 1', 'min_order'],
      ['operator', `specs = '{}'`, 'specs'],
    ];
    for (const [id, set] of tamper) {
      await db.query(`UPDATE listings l SET ${set} FROM migration_id_map m
                       WHERE m.entity_id = l.id AND m.entity = 'listings' AND m.source_path = $1`, [`listings/b12c-${id}`]);
    }
    const held = await listingsMatchSource.run({ sql: db, dir, ran: new Set(['listings']) });
    const labels = (held.detail ?? []).map((line) => (/: (\w+) is /.exec(line) ?? [])[1]).sort();
    assert.deepEqual([held.ok, labels], [false, tamper.map(([, , label]) => label).sort()], JSON.stringify(held.detail));
  });
});

test('listings: a price unit no client writes loads as none and is flagged on its own, now that the mode reads it apart from the other wire names (goods B12c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    write('listings', [{ path: 'listings/b12c-unit-unknown', id: 'b12c-unit-unknown',
                         data: { ...LOADERS.listings.data(who, 'b12c-unit-unknown'), priceUnit: 'hourly' } }]);
    write('*/goods', []);
    const out = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.deepEqual([out.loaded, out.flags.get('enum_value_unknown') ?? 0, out.flags.get('mode_folded') ?? 0], [1, 1, 0],
                     JSON.stringify(out));
    const { rows: [r] } = await db.query(
      `SELECT l.price_unit::text AS price_unit FROM listings l JOIN migration_id_map m ON m.entity_id = l.id
        WHERE m.entity = 'listings' AND m.source_path = 'listings/b12c-unit-unknown'`);
    assert.equal(r.price_unit, null);
  });
});

test('L5 folds only the documents a row came from: an orphan advert whose quantity is words, parked by the loader before any fold, does not stop it (goods B12c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    write('listings', [
      { path: 'listings/b12c-kept', id: 'b12c-kept', data: LOADERS.listings.data(who, 'b12c-kept') },
      // Nobody's: no account holds this built number, so the loader parks the advert before it folds anything.
      { path: 'listings/b12c-orphan', id: 'b12c-orphan',
        data: { ...LOADERS.listings.data(phone(7000), 'b12c-orphan'), quantity: 'عشرة أكياس' } },
    ]);
    write('*/goods', []);
    const out = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.deepEqual([out.loaded, out.quarantined], [1, 1], JSON.stringify(out));
    const l5 = await listingsMatchSource.run({ sql: db, dir, ran: new Set(['listings']) });
    assert.deepEqual([l5.ok, l5.counts?.checked, l5.detail ?? []], [true, 1, []], 'L5 folded a document no row came from');
  });
});

test('L5: a row whose document the fold preload does not hold is a failure, never a pass (goods B12c)', () => {
  const doc = { path: 'listings/z', id: 'z', data: { offerType: 'sale' } };
  const missing = listingsMatchSource.compare({ offer_type: 'sale' }, doc.data, doc, new Map())
    .filter(([label, got, want]) => label === 'mode' && got != want);   // eslint-disable-line eqeqeq
  assert.equal(missing.length, 1, 'a row with no fold to compare against passed');
});

test('C1: a quantity the fold cannot read stops C1 by its SQLSTATE alone, never quoting what the seller typed (goods B12c)', async (t) => {
  if (needDb(t)) return;
  write('listings', [{ path: 'listings/b12c-words', id: 'b12c-words',
                       data: { ...LOADERS.listings.data(phone(99), 'b12c-words'), quantity: 'عشرة أكياس' } }]);
  write('*/goods', []);
  write('properties', []);
  const c1 = await cataloguePairsExist.run({ dir, sql: db });
  assert.equal(c1.skipped, true, JSON.stringify(c1));
  assert.match(c1.detail.join(' '), /SQLSTATE 22P02/);
  assert.doesNotMatch(c1.detail.join(' '), /عشرة|أكياس/);
});

// ## Delivery follows Firestore's boolean; words that parse set the price
//
// Both found by `mokawlon-47` in the 6a audit. Firestore's card and filter followed
// `deliveryAvailable`, which Postgres cannot store apart from the scope; and
// `listings_check5` refuses words that parse beside no number or another number, so one
// goods price typed as «5000» failed the whole load.
test('listings: delivery is decided as Firestore decided it, and every disagreement is flagged', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const cases = [
      // [deliveryAvailable, deliveryScope, loaded scope, loaded delivery_available, flagged]
      [true, 'city', 'city', true, false],
      [false, 'region', 'none', false, true],
      [undefined, 'kingdom', 'none', false, true],
      [true, 'none', 'none', false, true],
      [true, '', null, false, true],
      [false, 'none', 'none', false, false],
      [undefined, '', null, false, false],
    ];
    // ONE LOAD PER CASE, so the flag is pinned per case rather than as a total: a
    // `DELIVERING` that wrongly included `none` unflags true+none and flags false+none, and
    // the total does not move (`mokawlon-47`, a surviving mutant).
    for (const [i, [available, scope, , , flagged]] of cases.entries()) {
      write('listings', [{
        path: `listings/deliv${i}`, id: `deliv${i}`,
        data: { ...LOADERS.listings.data(who, `deliv${i}`), deliveryScope: scope,
                ...(available === undefined ? {} : { deliveryAvailable: available }) },
      }]);
      write('*/goods', []);
      const out = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
      assert.equal(out.loaded, 1, `CONTROL, case ${i}: ` + JSON.stringify(out));
      assert.equal(out.flags.get('delivery_disagrees') ?? 0, flagged ? 1 : 0, `delivery_disagrees, case ${i}`);
    }
    const { rows } = await db.query(
      `SELECT m.source_path, l.delivery_scope::text AS scope, l.delivery_available
         FROM migration_id_map m JOIN listings l ON l.id = m.entity_id WHERE m.entity = 'listings'`);
    const by = Object.fromEntries(rows.map((r) => [r.source_path.split('/').pop(), r]));
    cases.forEach(([, , scope, available], i) =>
      assert.deepEqual([by[`deliv${i}`].scope, by[`deliv${i}`].delivery_available], [scope, available], `case ${i}`));
  });
});

test('listings and goods: words that parse set the price; the words win a disagreement, flagged', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const listingDocs = [
      ['words-only', { priceText: '5000' }, 5000],
      ['arabic-digits', { priceText: '٥٠٠٠ ريال' }, 5000],
      ['words-and-number-agree', { price: 5000, priceText: '5000' }, 5000],
      // Agreement is judged to the cent the column stores: 1500.004 IS 1500.00, no flag.
      ['agree-to-the-cent', { price: 1500.004, priceText: '1500' }, 1500],
      ['words-and-number-disagree', { price: 22, priceText: '25' }, 25],
      ['words-that-do-not-parse', { price: 22, priceText: 'قابل للتفاوض' }, 22],
      ['zero-beside-words', { price: 0, priceText: 'على السوم' }, null],
    ].map(([id, over, want]) => ({ want, doc: {
      path: `listings/${id}`, id, data: { ...LOADERS.listings.data(who, id), ...over } } }));
    // A good no listing claims, loaded through `normaliseGood`, whose string price is words.
    const good = { path: `users/${who}/goods/2026-01-01 10:00:00.000`, id: '2026-01-01 10:00:00.000',
                   data: { name: 'بلك للبيع', price: '1200', location: 'الرياض', date: '2026-01-01 10:00:00.000' } };
    write('listings', listingDocs.map((x) => x.doc));
    write('*/goods', [good]);
    const out = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.equal(out.loaded, listingDocs.length + 1, 'CONTROL: every row loaded, the worded good included: ' + JSON.stringify(out));
    const got = await loadedPrices('listings');
    for (const { doc, want } of listingDocs) assert.equal(got[doc.id], want, doc.id);
    assert.equal(got['2026-01-01 10:00:00.000'], 1200, 'the good priced in words');
    assert.equal(out.flags.get('price_disagrees_with_words'), 1);
  });
});

test('statedPrice takes a number only: a numeric STRING is words, which the loader parses as words', async () => {
  const { statedPrice } = await import('../src/price.mjs');
  assert.equal(statedPrice('5000'), null);
  assert.equal(statedPrice(5000), 5000);
  assert.equal(statedPrice(Number.NaN), null);
  assert.equal(statedPrice(Infinity), null);
});

// The verifiers, with no database: a pure compare over a row and its source document.
const priceMismatch = (verifier, row, doc) => verifier.compare(row, doc.data, doc)
  .filter(([label, got, want]) => label === 'price' && got != want);   // eslint-disable-line eqeqeq

test('L4 and L5 tell a zero from a NULL, which Number(null) === 0 could not', () => {
  const property = { path: 'properties/x', id: 'x', data: { price: 0 } };
  assert.deepEqual(priceMismatch(propertiesMatchSource, { price: null }, property), []);
  assert.equal(priceMismatch(propertiesMatchSource, { price: '0.00' }, property).length, 1,
    'a zero loaded from a zero passed L4 — the defect this file is about');
  const priced = { path: 'properties/y', id: 'y', data: { price: 1500 } };
  assert.deepEqual(priceMismatch(propertiesMatchSource, { price: '1500.00' }, priced), []);
  assert.equal(priceMismatch(propertiesMatchSource, { price: null }, priced).length, 1);

  const listing = { path: 'listings/x', id: 'x', data: { price: 0 } };
  assert.deepEqual(priceMismatch(listingsMatchSource, { price: null }, listing), []);
  assert.equal(priceMismatch(listingsMatchSource, { price: '0.00' }, listing).length, 1);
  const conditionMismatch = (row, data) => listingsMatchSource.compare(row, data, { path: 'listings/z', id: 'z' })
    .filter(([label, got, want]) => label === 'condition' && got != want);   // eslint-disable-line eqeqeq
  assert.deepEqual(conditionMismatch({ condition: 'isNew' }, { condition: 'new' }), []);
  assert.equal(conditionMismatch({ condition: null }, { condition: 'new' }).length, 1, 'L5 accepted a dropped «جديد»');
  assert.deepEqual(conditionMismatch({ condition: null }, { condition: 'excellent' }), []);
  const deliveryMismatch = (row, data) => listingsMatchSource.compare(row, data, { path: 'listings/z', id: 'z' })
    .filter(([label, got, want]) => label === 'delivery_available' && got != want);   // eslint-disable-line eqeqeq
  assert.deepEqual(deliveryMismatch({ delivery_available: false }, { deliveryAvailable: false, deliveryScope: 'city' }), []);
  assert.equal(deliveryMismatch({ delivery_available: true }, { deliveryAvailable: false, deliveryScope: 'city' }).length, 1,
    'L5 accepted a delivering row whose Firestore boolean said no');
  assert.deepEqual(deliveryMismatch({ delivery_available: true }, { deliveryAvailable: true, deliveryScope: 'region' }), []);
  assert.equal(priceMismatch(listingsMatchSource, { price: '25.00', words_price: '25.00' },
    { path: 'listings/w', id: 'w', data: { price: 22, priceText: '25' } }).length, 0);
  assert.equal(priceMismatch(listingsMatchSource, { price: '22.00', words_price: '25.00' },
    { path: 'listings/w', id: 'w', data: { price: 22, priceText: '25' } }).length, 1, 'L5 accepted a number the words contradict');
  const good = { path: 'users/p/goods/d', id: 'd', data: { price: 'حسب الطلب' } };
  assert.deepEqual(priceMismatch(listingsMatchSource, { price: null, words_price: null }, good), []);
  assert.equal(priceMismatch(listingsMatchSource, { price: '5.00', words_price: null }, good).length, 1);
  const wordedGood = { path: 'users/p/goods/e', id: 'e', data: { price: '1200' } };
  assert.deepEqual(priceMismatch(listingsMatchSource, { price: '1200.00', words_price: '1200.00' }, wordedGood), []);
  assert.equal(priceMismatch(listingsMatchSource, { price: null, words_price: '1200.00' }, wordedGood).length, 1);
});

// ## The loader's expiry sweeps (9, mokawlon-47)

test('the sweeps retire an expired advert and keep its approval; a live one and a switched-off one are untouched', async (t) => {
  if (needDb(t)) return;
  const { sweepExpired, SWEEPS } = await import('../src/sweep.mjs');
  await asPipeline(async () => {
    const p = await owner(1);
    const { rows: [o] } = await db.query('SELECT id FROM accounts WHERE phone = $1', [p]);
    const ad = async (slug, days, active = true) => (await db.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, 'إعلان', 'approved', now() - interval '40 days', $3, now() + ($4 || ' days')::interval)
       RETURNING id`, [o.id, slug, active, days])).rows[0].id;
    const expired = await ad('sweep-expired', -1);
    const live = await ad('sweep-live', 10);
    const off = await ad('sweep-off', -1, false);
    const before = (await db.query('SELECT reviewed_at FROM sponsored_ads WHERE id = $1', [expired])).rows[0].reviewed_at;

    const retired = await sweepExpired(db);
    assert.deepEqual(Object.keys(retired), SWEEPS, 'a sweep did not run');
    assert.ok(retired.retire_expired_ads >= 1, `the expired advert was not retired: ${JSON.stringify(retired)}`);

    const state = async (id) => (await db.query(
      'SELECT status::text AS status, is_active, reviewed_at FROM sponsored_ads WHERE id = $1', [id])).rows[0];
    const e = await state(expired);
    // RETIRED, AND STILL APPROVED: a sweep is not a seller's edit (the 6a lesson — a data
    // write the publish trigger judged sent approved rows back to pending).
    assert.deepEqual([e.status, e.is_active], ['approved', false]);
    assert.equal(e.reviewed_at.getTime(), before.getTime(), 'the approval was rewritten');
    assert.deepEqual([(await state(live)).is_active, (await state(off)).is_active], [true, false]);

    // Run to exhaustion: a second pass finds nothing.
    assert.deepEqual(Object.values(await sweepExpired(db)), [0, 0, 0]);

    // MORE THAN ONE BATCH: the sweeps take 200 at a time, so 201 expired adverts need a
    // second round (mokawlon-47: a single round survived one expired row).
    await db.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, status, reviewed_at, expires_at)
       SELECT $1, 'sweep-many-' || g, 'إعلان', 'approved', now() - interval '40 days', now() - interval '1 day'
         FROM generate_series(1, 201) g`, [o.id]);
    assert.equal((await sweepExpired(db)).retire_expired_ads, 201);
    const { rows: [left] } = await db.query(
      "SELECT count(*)::int AS n FROM sponsored_ads WHERE slug LIKE 'sweep-many-%' AND is_active");
    assert.equal(left.n, 0, 'the sweep stopped after one batch');
  });
});

// ## A Firestore device token loads as the legacy kind (0294)
//
// `push_tokens.legacy` has no default: every writer says which kind of device it files, and a
// CHECK refuses a row that is neither a sign-in's nor legacy. The loader files the
// Firestore-era kind — pushed to for thirty days after switch day, retired by A6, replaced when
// the device re-files through V1 — and says so. Without that line the INSERT fails, and one
// failing device stops the whole load.
test('a Firestore device token loads as legacy, with no sign-in behind it (0294)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const token = 'fcm-legacy-0294-'.padEnd(48, 'x');
    write('*/notifications', []);
    write('*/fcmTokens', [{ path: `users/${who}/fcmTokens/${token}`, id: token,
                            data: { token, platform: 'ios', updatedAt: '2026-09-01T10:00:00Z' } }]);
    write('actor_push_quota', []);
    const out = await notifications.run({ sql: db, dir, runId: await newRun('fcmTokens'), log: () => {} });
    assert.equal(out.loaded, 1, 'CONTROL: the fabricated device loaded: ' + JSON.stringify(out));
    assert.deepEqual((await db.query(
      'SELECT legacy, family_id, platform::text AS platform FROM push_tokens WHERE token = $1', [token])).rows[0],
      { legacy: true, family_id: null, platform: 'ios' });
  });
});

// ## A notification's type and target, and a device's platform, load as Firebase read them (LB-2b)
//
// Cast raw before, and the Admin SDK writes notifications where the rules never look. A target is a
// type AND a string or neither (`(target_type IS NULL) = (target_id IS NULL AND legacy_target IS
// NULL)`, 0160): a type the enum does not list, a type with no string, or a string with no type each
// failed the cast or that CHECK, and the app opened nothing for any of them.
test('notifications: a type, a target and a device platform load as Firebase read them, flagged when unknown; a target is a type and a string or neither; nothing stops the load (LB-2b)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const other = await owner(++tag);
    const ROWS = [
      ['known', { type: 'contactRequest', targetType: 'worker', targetId: other }, { type: 'contactRequest', target: 'worker', resolved: true, legacy: other }],
      ['type-unknown', { type: 'promo' }, { type: 'system', target: null, resolved: false, legacy: null }],
      ['type-absent', {}, { type: 'system', target: null, resolved: false, legacy: null }],
      ['target-unknown', { type: 'newMessage', targetType: 'chat', targetId: 'abc' }, { type: 'newMessage', target: null, resolved: false, legacy: null }],
      ['target-no-string', { type: 'system', targetType: 'worker' }, { type: 'system', target: null, resolved: false, legacy: null }],
      ['string-no-type', { type: 'system', targetId: 'xyz' }, { type: 'system', target: null, resolved: false, legacy: null }],
      ['target-unresolved', { type: 'propertyUpdate', targetType: 'property', targetId: 'gone' }, { type: 'propertyUpdate', target: 'property', resolved: false, legacy: 'gone' }],
    ];
    write('*/notifications', ROWS.map(([id, over]) => ({ path: `users/${who}/notifications/${id}`, id,
                                                        data: { title: 'إشعار', body: 'نص', createdAt: '2026-09-01T10:00:00Z', ...over } })));
    const TOKENS = [['ios', 'ios'], [' web ', 'web'], ['macos', 'android'], [undefined, 'android']];
    write('*/fcmTokens', TOKENS.map(([platform], n) => {
      const token = `fcm-lb2b-${n}-`.padEnd(48, 'x');
      return { path: `users/${who}/fcmTokens/${token}`, id: token, data: { token, platform, updatedAt: '2026-09-01T10:00:00Z' } };
    }));
    write('actor_push_quota', []);
    const out = await notifications.run({ sql: db, dir, runId: await newRun('notifications'), log: () => {} });
    assert.equal(out.loaded, ROWS.length + TOKENS.length, 'everything loaded, and nothing stopped the load: ' + JSON.stringify(out));
    assert.deepEqual([out.flags.get('enum_value_unknown'), out.flags.get('target_unresolved')], [6, 1],
      'flags: the unknown and absent types, the three dropped targets and the unknown platform; the unresolved target');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, n.type::text AS type, n.target_type::text AS target,
              n.target_id IS NOT NULL AS resolved, n.legacy_target AS legacy
         FROM migration_id_map m JOIN notifications n ON n.id = m.entity_id
        WHERE m.entity = 'notifications' AND m.source_path LIKE $1`, [`users/${who}/notifications/%`]);
    const got = new Map(rows.map(({ id, ...r }) => [id, r]));
    for (const [id, , want] of ROWS) assert.deepEqual(got.get(id), want, id);
    const { rows: toks } = await db.query(
      `SELECT platform::text AS platform FROM push_tokens WHERE token LIKE 'fcm-lb2b-%' ORDER BY token`);
    assert.deepEqual(toks.map((r) => r.platform), TOKENS.map(([, want]) => want));
    // L16 expects the platform Firebase read, written out on its own, so a loaded `macos` read as
    // android is not a disagreement with the source.
    const l16 = await socialLinksMatchSource.run({ sql: db, dir, ran: new Set(['notifications']) });
    assert.ok(l16.counts?.push_tokens >= TOKENS.length, 'CONTROL: L16 read the tokens: ' + JSON.stringify(l16.counts));
    assert.deepEqual((l16.detail ?? []).filter((line) => /platform/.test(line)), [], 'L16 refused a platform as Firebase read it');
  });
});

// ## A loaded notification is history, not news (0320)
//
// Firebase pushed each of these on the day it was written. The inbox trigger queued a push for every
// row inserted, the loader's included, and `push_job` sends any unread one to a legacy device for
// thirty days after switch day — so the worker's first claim after the load would have buzzed every
// unread notification again. Through the loader itself, beside the device it would have buzzed.
test('a loaded notification, unread or read, queues no push; one written in the same transaction outside the pipeline queues one (0320)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const token = 'fcm-legacy-0320-'.padEnd(48, 'x');
    write('*/notifications', [
      { path: `users/${who}/notifications/n-unread`, id: 'n-unread',
        data: { type: 'system', title: 'عرض سعر جديد', body: 'وصلك عرض سعر', read: false, createdAt: '2026-09-01T10:00:00Z' } },
      { path: `users/${who}/notifications/n-read`, id: 'n-read',
        data: { type: 'system', title: 'تمت الموافقة', body: 'تمت الموافقة على إعلانك', read: true, createdAt: '2026-09-02T10:00:00Z' } },
    ]);
    write('*/fcmTokens', [{ path: `users/${who}/fcmTokens/${token}`, id: token,
                            data: { token, platform: 'android', updatedAt: '2026-09-01T10:00:00Z' } }]);
    write('actor_push_quota', []);
    const out = await notifications.run({ sql: db, dir, runId: await newRun('notifications'), log: () => {} });
    assert.equal(out.loaded, 3, 'CONTROL: both notifications and the device loaded: ' + JSON.stringify(out));
    const ids = (await db.query(
      'SELECT n.id::text AS id FROM notifications n JOIN accounts a ON a.id = n.account_id WHERE a.phone = $1', [who]))
      .rows.map((r) => r.id);
    assert.equal(ids.length, 2, 'CONTROL: both fabricated notifications are rows');
    const pushes = async (of) => Number((await db.query(
      "SELECT count(*) FROM outbox WHERE event_type = 'notification.created' AND aggregate_id = ANY($1::text[])", [of])).rows[0].count);
    assert.equal(await pushes(ids), 0, 'a loaded notification queued a push: the worker would buzz it a second time');
    // CONTROL, the same recipient in the same transaction, written as anyone but the pipeline: the
    // trigger is live, so the silence above is the guard's and not a trigger that never fires.
    await db.query("SELECT set_config('app.role','',true)");
    const fresh = (await db.query(
      `INSERT INTO notifications (account_id, type, title, body)
       SELECT id, 'system', 'إشعار جديد', 'نص' FROM accounts WHERE phone = $1 RETURNING id::text AS id`, [who])).rows[0].id;
    assert.equal(await pushes([fresh]), 1, 'CONTROL: a notification written outside the pipeline queued no push');
  });
});

// ## An undated project loads, last on its tab, and stops nothing (0317; rev, OC-3 MEDIUM 1)
//
// Every shown state needs a publication time — `requests_published_when_shown` (0317), and
// `requests_check4` for open before it — and `parseDate` answers null for a date that is missing,
// blank or words. The loader wrote that null, `insertRow` dropped it, and the first such project
// threw: every project after it, with its quotes, never loaded. rev's four closed documents (a dated
// control, no date, «قبل يومين», and no status with `isOpen: false`, which reads as closed), and an
// open, a finished, a rejected, a pending and a blank-dated one beside them. The finished and the
// rejected one also need their own times (`requests_check2`, `requests_check3`), which the loader
// never wrote: either alone stopped the load before OC-3, dated or not.
test('requests: an undated project in any state loads with 2000-01-01 on both times, flagged, and no document stops the load (rev, OC-3)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [who])).rows[0].id;
    await db.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
      [`users/${who}`, account, await newRun('users')]);
    const DOCS = [
      ['dated', { status: 'closed', date: '2026-09-01 10:00:00.000' }],
      ['undated', { status: 'closed' }],
      ['worded', { status: 'closed', date: 'قبل يومين' }],
      ['flagonly', { isOpen: false }],
      ['blank', { status: 'closed', date: '   ' }],
      ['open', { status: 'open', isOpen: true }],
      ['completed', { status: 'completed' }],
      ['rejected', { status: 'rejected' }],
      ['pending', { status: 'pending' }],
    ];
    write('*/askedServices', DOCS.map(([id, d]) => ({
      path: `users/${who}/askedServices/${id}`, id,
      data: { serviceDetails: `مشروع ${id} بلا تاريخ مقروء`, location: 'الرياض', services: [], ...d },
    })));
    write('users', []);
    write('*/applications', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every project loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.equal(out.flags.get('post_time_assumed'), 8, 'the eight undated ones are flagged; the dated control is not');
    assert.equal(out.flags.get('completion_time_assumed'), 1, 'the finished one has no completion time either');
    assert.equal(out.flags.get('review_time_assumed'), 1, 'the rejected one has no review time either');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, r.status::text AS status,
              to_char(r.posted_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS posted,
              to_char(r.published_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS published,
              to_char(r.completed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS completed,
              to_char(r.reviewed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS reviewed,
              r.legacy_date_text AS text
         FROM migration_id_map m JOIN requests r ON r.id = m.entity_id
        WHERE m.entity = 'requests' AND m.source_path LIKE $1 ORDER BY 1`, [`users/${who}/askedServices/%`]);
    const S = '2000-01-01 00:00';
    const row = (id, status, published, more = {}) =>
      ({ id, status, posted: S, published, completed: null, reviewed: null, text: null, ...more });
    assert.deepEqual(rows, [
      row('blank', 'closed', S, { text: '   ' }),
      row('completed', 'completed', S, { completed: S }),
      row('dated', 'closed', '2026-09-01 10:00', { posted: '2026-09-01 10:00', text: '2026-09-01 10:00:00.000' }),
      row('flagonly', 'closed', S),
      row('open', 'open', S),
      row('pending', 'pending', null),
      row('rejected', 'rejected', S, { reviewed: S }),
      row('undated', 'closed', S),
      row('worded', 'closed', S, { text: 'قبل يومين' }),
    ]);
  });
});

// The two lifecycle times, dated: the source's own when it has one, else the posting time, flagged.
test('requests: a finished project keeps its completion time and a decided one its review time; a missing one is the posting time, flagged (requests_check2, requests_check3)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [who])).rows[0].id;
    await db.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
      [`users/${who}`, account, await newRun('users')]);
    const DATE = '2026-08-01 09:00:00.000';
    const DOCS = [
      ['completed-recorded', { status: 'completed', completedAt: '2026-08-20 18:30:00.000' }],
      ['completed-missing', { status: 'completed' }],
      ['rejected-recorded', { status: 'rejected', reviewedAt: '2026-08-02T08:00:00.000Z' }],
      ['rejected-missing', { status: 'rejected' }],
      // A review time the source holds is kept on any status; none is invented where none is needed.
      ['open-reviewed', { status: 'open', isOpen: true, reviewedAt: '2026-08-02T08:00:00.000Z' }],
      ['closed-plain', { status: 'closed' }],
    ];
    write('*/askedServices', DOCS.map(([id, d]) => ({
      path: `users/${who}/askedServices/${id}`, id,
      data: { serviceDetails: `مشروع ${id} لأوقات الدورة`, location: 'الرياض', services: [], date: DATE, ...d },
    })));
    write('users', []);
    write('*/applications', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.loaded, DOCS.length, 'every project loaded: ' + JSON.stringify(out));
    assert.deepEqual([out.flags.get('completion_time_assumed'), out.flags.get('review_time_assumed'), out.flags.get('post_time_assumed') ?? 0],
      [1, 1, 0], 'one stand-in of each lifecycle time, and every posting time is real');
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id,
              to_char(r.completed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS completed,
              to_char(r.reviewed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS reviewed
         FROM migration_id_map m JOIN requests r ON r.id = m.entity_id
        WHERE m.entity = 'requests' AND m.source_path LIKE $1 ORDER BY 1`, [`users/${who}/askedServices/%`]);
    assert.deepEqual(rows, [
      { id: 'closed-plain', completed: null, reviewed: null },
      { id: 'completed-missing', completed: '2026-08-01 09:00', reviewed: null },
      { id: 'completed-recorded', completed: '2026-08-20 18:30', reviewed: null },
      { id: 'open-reviewed', completed: null, reviewed: '2026-08-02 11:00' },
      { id: 'rejected-missing', completed: null, reviewed: '2026-08-01 09:00' },
      { id: 'rejected-recorded', completed: null, reviewed: '2026-08-02 11:00' },
    ]);
  });
});

// ## A project whose every service was unknown loads marked (0310)
//
// «تناسب خدماتي» matches a project with none of a contractor's trades only when it named none —
// the Firebase board's `matchesServices`. The loader skips an unknown label (`unknown_trade`), so
// such a project loads with no trade rows; the mark is the one place the difference survives,
// because the labels are not stored. Named, mapped, none named, and a blank label, side by side.
test('requests: services named and none a trade load MARKED, one label or two; one mapped, none named or only blank load unmarked (0310)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const account = (await db.query('SELECT id FROM accounts WHERE phone = $1', [who])).rows[0].id;
    await db.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
      [`users/${who}`, account, await newRun('users')]);
    const known = (await db.query('SELECT label FROM trades ORDER BY id LIMIT 1')).rows[0].label;
    const SERVICES = {
      unknown: ['خدمة ليست في الكتالوج', 'وأخرى ليست فيه'],
      single: ['خدمة ليست في الكتالوج'],
      mixed: ['خدمة ليست في الكتالوج', known],
      none: [],
      blank: ['   '],
    };
    write('*/askedServices', Object.entries(SERVICES).map(([id, services], i) => ({
      path: `users/${who}/askedServices/${id}`, id,
      data: { serviceDetails: `مشروع ${id} لاختبار الخدمات`, status: 'open', isOpen: true,
              date: `2026-09-0${i + 1} 10:00:00.000`, location: 'الرياض', services },
    })));
    write('users', []);
    write('*/applications', []);
    const out = await requests.run({ sql: db, dir, runId: await newRun('*/askedServices'), log: () => {} });
    assert.equal(out.loaded, 5, 'CONTROL: every fabricated project loaded: ' + JSON.stringify(out));
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, r.services_unmapped AS marked,
              (SELECT count(*) FROM request_trades t WHERE t.request_id = r.id)::int AS trades
         FROM migration_id_map m JOIN requests r ON r.id = m.entity_id
        WHERE m.entity = 'requests' ORDER BY 1`);
    assert.deepEqual(rows, [
      { id: 'blank', marked: false, trades: 0 },
      { id: 'mixed', marked: false, trades: 1 },
      { id: 'none', marked: false, trades: 0 },
      { id: 'single', marked: true, trades: 0 },
      { id: 'unknown', marked: true, trades: 0 },
    ]);
  });
});

// ## An advert with no readable date loads at the stand-in, never the load's clock (LB-6a)
//
// `posted_at` and `updated_at` are `NOT NULL DEFAULT now()`, and the three loaders wrote neither when the
// source's `date` did not parse. So every such advert — a property, a listing, a good, a sponsored advert —
// shared the load's one instant: the newest in the table, at the head of every board, strip and sitemap
// (0321's run), posted that day to anyone reading its date; and every loaded advert entered its pending queue
// (G13, H10, I10, oldest first) at that one instant, in the order the ids came. Each loader alone, in its own
// rolled-back transaction.
const UNDATED_ADVERTS = {
  properties: { run: properties.run, source: 'properties', entity: 'properties',
    doc: (who, id, over) => ({ path: `properties/${id}`, id, data: { ...LOADERS.properties.data(who, id), ...over } }) },
  listings: { run: listings.run, source: 'listings', entity: 'listings',
    doc: (who, id, over) => ({ path: `listings/${id}`, id, data: { ...LOADERS.listings.data(who, id), ...over } }) },
  ads: { run: ads.run, source: 'sponsoredAds', entity: 'sponsored_ads',
    doc: (who, id, over) => ({ path: `sponsoredAds/${id}`, id,
      data: { publisherPhone: who, title: `إعلان ${id} للاختبار`, details: 'تفاصيل الإعلان', status: 'pending', ...over } }) },
};
const AT_STAND_IN = '2000-01-01 00:00';
const UNDATED_ADVERT_ROWS = [
  // The control: a readable date is both times, and is not flagged.
  ['dated', { date: '2026-09-01 10:00:00.000' }, { posted: '2026-09-01 10:00', reviewed: null, text: '2026-09-01 10:00:00.000' }],
  ['undated', {}, { posted: AT_STAND_IN, reviewed: null, text: null }],
  ['worded', { date: 'قبل يومين' }, { posted: AT_STAND_IN, reviewed: null, text: 'قبل يومين' }],
  ['blank', { date: '   ' }, { posted: AT_STAND_IN, reviewed: null, text: '   ' }],
  // An approval with no review time takes the posting time, which is the stand-in here.
  ['approved-undated', { status: 'approved' }, { posted: AT_STAND_IN, reviewed: AT_STAND_IN, text: null }],
];
for (const [entity, l] of Object.entries(UNDATED_ADVERTS)) {
  test(`${entity}: an advert with no readable date loads at the stand-in as its posting time and its last change, never the load's clock, flagged once per advert${entity === 'listings' ? ', a good\'s included' : ''}; a dated one keeps its date as both (LB-6a)`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => {
      const who = await owner(++tag);
      write(l.source, UNDATED_ADVERT_ROWS.map(([id, over]) => l.doc(who, id, over)));
      // A good no listing claims, with no date, through `normaliseGood`: the listings loader's other source.
      const goods = entity === 'listings'
        ? [{ path: `users/${who}/goods/good-undated`, id: 'good-undated', data: { name: 'بلك للبيع', price: 1200, location: 'الرياض' } }]
        : [];
      write('*/goods', goods);
      const out = await l.run({ sql: db, dir, runId: await newRun(l.source), log: () => {} });
      assert.equal(out.loaded, UNDATED_ADVERT_ROWS.length + goods.length, 'every advert loaded, and none stopped the load: ' + JSON.stringify(out));
      assert.equal(out.flags.get('post_time_assumed'), 4 + goods.length, 'each undated advert is flagged once; the dated control is not');
      assert.equal(out.flags.get('review_time_assumed'), 1, 'the approval with no review time');
      const { rows } = await db.query(
        `SELECT regexp_replace(m.source_path, '^.*/', '') AS id,
                to_char(t.posted_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS posted,
                t.updated_at = t.posted_at AS updated_is_posted,
                to_char(t.reviewed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS reviewed,
                t.legacy_date_text AS text
           FROM migration_id_map m JOIN ${l.entity} t ON t.id = m.entity_id
          WHERE m.entity = $1 AND (m.source_path = ANY($2) OR m.source_path LIKE $3) ORDER BY 1`,
        [l.entity, UNDATED_ADVERT_ROWS.map(([id]) => `${l.source}/${id}`), `users/${who}/goods/%`]);
      const want = UNDATED_ADVERT_ROWS.map(([id, , w]) => ({ id, posted: w.posted, updated_is_posted: true, reviewed: w.reviewed, text: w.text }));
      if (goods.length) want.push({ id: 'good-undated', posted: AT_STAND_IN, updated_is_posted: true, reviewed: null, text: null });
      assert.deepEqual(rows, want.sort((a, b) => (a.id < b.id ? -1 : 1)));
    });
  });
}

// ## An undated message, notification, block or saved thing loads at the stand-in, in its place (LB-6b)
//
// The chats, notifications and social loaders left a time that did not parse to the column's
// `DEFAULT now()`: the load's one instant, the newest in the table. An undated message was the newest in
// its thread and its preview — and L15, which read its time as `sentAt ?? createdAt`, refused it, so it
// stopped the commit. An undated notification was the newest in the inbox and counted as told within the
// last fifteen minutes; a device, the newest pushed to; a block or a saved thing, the first in its list.
// Each loader alone, in its own rolled-back transaction.
const READ_AT = (col) => `to_char(${col} AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI')`;

test('chats: an undated message loads at the stand-in, first in its thread and never its preview; its time is the first of sentAt and createdAt that parses; messages run in the order of their instants, however written; one with no sentAt field, in nobody\'s Firebase thread, loads withdrawn and is counted as never shown whatever withdraws it; a deletedAt present but unreadable withdraws it at the stand-in, a blank or false one does not; L8 and L15 agree (LB-6b; mokawlon-2a\'s reviewer, F2, F5, F6, F8, G1)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const a = await owner(++tag), b = await owner(++tag);
    const thread = `chats/${a}_${b}`;
    write('chats', [{ path: thread, id: `${a}_${b}`,
                      data: { participants: [a, b], lastMessageAt: 'قبل يومين', unread: { [a]: 0, [b]: 0 } } }]);
    const MSGS = [
      ['m-first', { senderPhone: a, text: 'الأولى', sentAt: '2026-09-01T07:00:00Z' }, { sent: '2026-09-01 10:00', gone: null }],
      // A `sentAt` in words beside a readable `createdAt`: the first that parses is its time, and it is not assumed.
      ['m-sent-words', { senderPhone: b, text: 'وقتها كلمات', sentAt: 'أمس', createdAt: '2026-09-01T06:00:00Z' },
        { sent: '2026-09-01 09:00', gone: null }],
      // No `sentAt` field at all: in no Firebase thread, so withdrawn, as it was sent.
      ['m-created', { senderPhone: b, text: 'لها createdAt وحده', createdAt: '2026-09-01T08:00:00Z' },
        { sent: '2026-09-01 11:00', gone: '2026-09-01 11:00' }],
      ['m-last-day2', { senderPhone: b, text: 'الثاني', sentAt: '2026-09-02T07:00:00Z' }, { sent: '2026-09-02 10:00', gone: null }],
      ['m-gone-dated', { senderPhone: a, text: 'سُحبت', sentAt: '2026-09-03T07:00:00Z', deletedAt: '2026-09-03T08:00:00Z' },
        { sent: '2026-09-03 10:00', gone: '2026-09-03 11:00' }],
      ['m-gone-words', { senderPhone: a, text: 'سُحبت بلا وقت', sentAt: '2026-09-01T09:00:00Z', deletedAt: 'نعم' },
        { sent: '2026-09-01 12:00', gone: AT_STAND_IN }],
      ['m-kept-blank', { senderPhone: b, text: 'باقية', sentAt: '2026-09-01T10:00:00Z', deletedAt: '  ' }, { sent: '2026-09-01 13:00', gone: null }],
      ['m-kept-false', { senderPhone: b, text: 'باقية أيضاً', sentAt: '2026-09-01T11:00:00Z', deletedAt: false }, { sent: '2026-09-01 14:00', gone: null }],
      // One instant written two ways: 08:00Z first in the export, 07:30Z (10:30 Riyadh, no zone) second. By the
      // instant, 10:30 comes first and 11:00 is the newest, the preview; by the text, 11:00 sorted first.
      ['m-utc-0800', { senderPhone: a, text: 'الحادية عشرة', sentAt: { $ts: '2026-09-04T08:00:00.000Z' } }, { sent: '2026-09-04 11:00', gone: null }],
      ['m-riyadh-1030', { senderPhone: b, text: 'العاشرة والنصف', sentAt: '2026-09-04 10:30:00' }, { sent: '2026-09-04 10:30', gone: null }],
      // No `sentAt` field and a `deletedAt`: withdrawn at the deletion, and still counted as never shown.
      ['m-nosent-gone', { senderPhone: b, text: 'بلا sentAt ومحذوفة', deletedAt: '2026-09-01T06:30:00Z' },
        { sent: AT_STAND_IN, gone: '2026-09-01 09:30' }],
      ['m-nosent-gone-words', { senderPhone: a, text: 'بلا sentAt ومحذوفة بلا وقت', deletedAt: 'نعم' },
        { sent: AT_STAND_IN, gone: AT_STAND_IN }],
      // No time at all and no `sentAt` field: withdrawn at the stand-in.
      ['m-no-time', { senderPhone: a, text: 'بلا وقت ولا حقل' }, { sent: AT_STAND_IN, gone: AT_STAND_IN }],
      // A `sentAt` that is there but null: Firebase kept it in the thread, so it is shown, at the stand-in.
      ['m-null-sent', { senderPhone: b, text: 'وقتها فارغ', sentAt: null }, { sent: AT_STAND_IN, gone: null }],
      // A `sentAt` in words and nothing else: Firebase showed it. Last in the export, last among the stand-ins.
      ['m-undated', { senderPhone: a, text: 'بلا وقت', sentAt: 'قبل يومين' }, { sent: AT_STAND_IN, gone: null }],
    ];
    write('*/messages', MSGS.map(([id, data]) => ({ path: `${thread}/messages/${id}`, id, data })));
    const out = await chats.run({ sql: db, dir, runId: await newRun('chats'), log: () => {} });
    assert.equal(out.loaded, 1 + MSGS.length, 'the thread and every message loaded, and none stopped the load: ' + JSON.stringify(out));
    assert.deepEqual(['sent_time_assumed', 'withdrawn_time_assumed', 'message_never_shown'].map((f) => out.flags.get(f) ?? 0), [6, 2, 4],
      'the thread and the five messages with no time; the two withdrawals with no readable time; the four with no sentAt field');
    const { rows } = await db.query(
      `SELECT split_part(x.legacy_key, '/', 4) AS id, ${READ_AT('x.sent_at')} AS sent, ${READ_AT('x.deleted_at')} AS gone
         FROM messages x WHERE x.legacy_key LIKE $1 ORDER BY x.id`, [`${thread}/messages/%`]);
    // J3 and J4 read a thread by id: the undated first (the stand-ins in the export's order), the rest in the
    // order of their instants.
    assert.deepEqual(rows.map((r) => r.id),
      ['m-nosent-gone', 'm-nosent-gone-words', 'm-no-time', 'm-null-sent', 'm-undated', 'm-sent-words', 'm-first', 'm-created', 'm-gone-words', 'm-kept-blank', 'm-kept-false',
       'm-last-day2', 'm-gone-dated', 'm-riyadh-1030', 'm-utc-0800']);
    for (const [id, , want] of MSGS) assert.deepEqual(rows.find((r) => r.id === id), { id, ...want }, id);
    const { rows: [c] } = await db.query(
      `SELECT last_message_text AS preview, ${READ_AT('last_message_at')} AS last, ${READ_AT('created_at')} AS started
         FROM conversations WHERE legacy_key = $1`, [`${a}_${b}`]);
    assert.deepEqual(c, { preview: 'الحادية عشرة', last: '2026-09-04 11:00', started: AT_STAND_IN },
      'the preview is the newest message still showing; the thread, with no readable time, begins at the stand-in');
    // The verifiers read the same documents the loader's way: L15 each message's times, L8 the preview.
    for (const v of [messagesMatchSource, chatsMatchSource]) {
      const r = await v.run({ sql: db, dir, ran: new Set(['chats']) });
      assert.ok(r.ok, `${v.id} refused the load: ${JSON.stringify(r.detail)}`);
      assert.ok(!r.skipped && (r.counts?.checked ?? 0) >= 1, `CONTROL: ${v.id} checked the load: ${JSON.stringify(r.counts)}`);
    }
    // And L15 compares WHEN a message was withdrawn, not only whether: a withdrawal moved by a day is refused.
    await db.query(`UPDATE messages SET deleted_at = deleted_at + interval '1 day' WHERE legacy_key = $1`,
                   [`${thread}/messages/m-gone-dated`]);
    const moved = await messagesMatchSource.run({ sql: db, dir, ran: new Set(['chats']) });
    assert.ok(!moved.ok && (moved.detail ?? []).some((line) => /withdrawn state disagrees/.test(line)),
      'L15 passed a withdrawal moved by a day: ' + JSON.stringify(moved));
  });
});

test('notifications: an undated one loads at the stand-in, last in the inbox and never told within fifteen minutes; the inbox reads in the order of the instants they were sent at, however written and whatever the export\'s order; an undated device, its time absent or in words, is the last pushed to; a device filed under two accounts loads under the newer registration by the loader\'s own reading (LB-6b; mokawlon-2a\'s reviewer, F1, F2, F8)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag), other = await owner(++tag);
    // The export's order, which is the document ids', is not the order they were sent in. And one instant is
    // written two ways: 08:00Z, and 10:30 Riyadh with no zone (07:30Z). By the text, 08:00Z sorted first.
    const ROWS = [
      ['n-c', { createdAt: '2026-09-03T07:00:00Z' }, '2026-09-03 10:00'],
      ['n-a-undated', {}, AT_STAND_IN],
      ['n-g-utc', { createdAt: { $ts: '2026-09-04T08:00:00.000Z' } }, '2026-09-04 11:00'],
      ['n-b', { createdAt: '2026-09-01T07:00:00Z' }, '2026-09-01 10:00'],
      ['n-d-words', { createdAt: 'أمس' }, AT_STAND_IN],
      ['n-f-riyadh', { createdAt: '2026-09-04 10:30:00' }, '2026-09-04 10:30'],
      ['n-e', { createdAt: '2026-09-02T07:00:00Z' }, '2026-09-02 10:00'],
    ];
    write('*/notifications', ROWS.map(([id, over]) => ({ path: `users/${who}/notifications/${id}`, id,
                                                        data: { type: 'system', title: `إشعار ${id}`, body: 'نص', ...over } })));
    const tok = (n) => `fcm-lb6b-${n}-`.padEnd(48, 'x');
    const device = (owner_, n, updatedAt) => ({ path: `users/${owner_}/fcmTokens/${tok(n)}`, id: tok(n),
                                                data: { token: tok(n), platform: 'android', ...(updatedAt === undefined ? {} : { updatedAt }) } });
    write('*/fcmTokens', [
      device(who, 'dated', '2026-09-01T07:00:00Z'),
      device(who, 'undated', undefined),
      device(who, 'words', 'قبل يومين'),
      // One handset filed under two accounts: in words under `who`, dated under `other`. The dated one is the
      // newer by the loader's reading; by the raw text, the words sorted after every digit and won.
      device(who, 'shared', 'قبل يومين'),
      device(other, 'shared', '2026-09-01T07:00:00Z'),
    ]);
    write('actor_push_quota', []);
    const out = await notifications.run({ sql: db, dir, runId: await newRun('notifications'), log: () => {} });
    assert.equal(out.loaded, ROWS.length + 4, 'every notification and four devices loaded: ' + JSON.stringify(out));
    assert.equal(out.quarantined, 1, 'the older registration of the shared handset is parked');
    assert.deepEqual(['sent_time_assumed', 'device_time_assumed'].map((f) => out.flags.get(f) ?? 0), [2, 2],
      'the two undated notifications; the two undated devices, one with no time and one in words');
    // K1 reads the inbox `ORDER BY id DESC` (core/src/notifications.ts): newest first, the undated last —
    // between themselves in the export's order, inserted in it.
    const { rows } = await db.query(
      `SELECT split_part(m.source_path, '/', 4) AS id, ${READ_AT('n.created_at')} AS at
         FROM notifications n JOIN migration_id_map m ON m.entity_id = n.id AND m.entity = 'notifications'
         JOIN accounts a ON a.id = n.account_id WHERE a.phone = $1 ORDER BY n.id DESC`, [who]);
    assert.deepEqual(rows.map((r) => r.id), ['n-g-utc', 'n-f-riyadh', 'n-c', 'n-e', 'n-b', 'n-d-words', 'n-a-undated'], 'K1, newest first');
    for (const [id, , at] of ROWS) assert.equal(rows.find((r) => r.id === id).at, at, id);
    // The doors that tell someone at most once in fifteen minutes read this column.
    const { rows: [recent] } = await db.query(
      `SELECT count(*)::int AS n FROM notifications n JOIN accounts a ON a.id = n.account_id
        WHERE a.phone = $1 AND n.created_at > now() - interval '15 minutes'`, [who]);
    assert.equal(recent.n, 0, 'a loaded notification counted as told within the last fifteen minutes');
    // `push_job` and `push_message_job` send to the twenty newest devices, by `updated_at`, then the token.
    const { rows: toks } = await db.query(
      `SELECT split_part(t.token, '-', 3) AS device, a.phone AS account, ${READ_AT('t.created_at')} AS created, ${READ_AT('t.updated_at')} AS updated
         FROM push_tokens t JOIN accounts a ON a.id = t.account_id WHERE t.token LIKE 'fcm-lb6b-%' ORDER BY t.updated_at DESC, t.token`);
    assert.deepEqual(toks, [
      { device: 'dated', account: who, created: '2026-09-01 10:00', updated: '2026-09-01 10:00' },
      { device: 'shared', account: other, created: '2026-09-01 10:00', updated: '2026-09-01 10:00' },
      { device: 'undated', account: who, created: AT_STAND_IN, updated: AT_STAND_IN },
      { device: 'words', account: who, created: AT_STAND_IN, updated: AT_STAND_IN },
    ], 'the shared handset loads under the dated registration');
    const { rows: parked } = await db.query(
      `SELECT reason FROM migration_quarantine WHERE source_path = $1 AND resolved_at IS NULL`, [`users/${who}/fcmTokens/${tok('shared')}`]);
    assert.deepEqual(parked.map((r) => r.reason), ['push_token_reassigned']);
    const l11 = await notificationsMatchSource.run({ sql: db, dir, ran: new Set(['notifications']) });
    assert.ok(l11.ok, `L11 refused the load: ${JSON.stringify(l11.detail)}`);
    assert.ok((l11.counts?.checked ?? 0) >= ROWS.length, `CONTROL: L11 checked them: ${JSON.stringify(l11.counts)}`);
  });
});

// The meter is a day's count or nothing: `day` is required and `sent` checked, so a row with no readable day
// or count failed its INSERT and stopped the whole load. Parked, it stops nothing, and the meter starts from
// zero that day — which is how it fails anyway, open (`countActorPush`).
test('the meter: a row with no readable day or count is parked and stops nothing — no day, 30 February, year 0000, a count below nought, in words, fractional or past an integer; a dated one loads as written, the integer\'s ceiling included (LB-6b; mokawlon-2a\'s reviewer, F3, G2)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const SHAPES = [
      ['dated', { dayStamp: '2026-09-01', sentToday: 3 }, { day: '2026-09-01', sent: 3 }],
      ['count-as-text', { dayStamp: '2026-09-01', sentToday: '7' }, { day: '2026-09-01', sent: 7 }],
      // Both edges of the column's type: the ceiling loads, one past it is parked.
      ['ceiling', { dayStamp: '2026-09-01', sentToday: 2147483647 }, { day: '2026-09-01', sent: 2147483647 }],
      ['past-ceiling', { dayStamp: '2026-09-01', sentToday: 2147483648 }, null],
      ['no-day', { sentToday: 2 }, null],
      ['feb30', { dayStamp: '2026-02-30', sentToday: 1 }, null],
      ['year0', { dayStamp: '0000-01-01', sentToday: 1 }, null],
      ['negative', { dayStamp: '2026-09-01', sentToday: -1 }, null],
      ['words', { dayStamp: '2026-09-01', sentToday: 'abc' }, null],
      ['fraction', { dayStamp: '2026-09-01', sentToday: 2.5 }, null],
      ['huge', { dayStamp: '2026-09-01', sentToday: 3e9 }, null],
    ];
    const actor = {};
    for (const [k] of SHAPES) actor[k] = await owner(++tag);
    write('*/notifications', []);
    write('*/fcmTokens', []);
    write('actor_push_quota', SHAPES.map(([k, data]) => ({ path: `actor_push_quota/${actor[k]}`, id: actor[k],
                                                          data: { actorPhone: actor[k], ...data } })));
    const out = await notifications.run({ sql: db, dir, runId: await newRun('actor_push_quota'), log: () => {} });
    const loads = SHAPES.filter(([, , want]) => want !== null);
    assert.equal(out.loaded, loads.length, 'the readable rows loaded, and nothing stopped the load: ' + JSON.stringify(out));
    assert.equal(out.quarantined, SHAPES.length - loads.length);
    const { rows: parked } = await db.query(
      `SELECT split_part(source_path, '/', 2) AS actor FROM migration_quarantine
        WHERE reason = 'push_quota_unreadable' AND resolved_at IS NULL AND source_path LIKE 'actor_push_quota/%'`);
    const parkedActors = new Set(parked.map((r) => r.actor));
    for (const [k, , want] of SHAPES) assert.equal(parkedActors.has(actor[k]), want === null, `${k}: parked is ${want === null}`);
    for (const [k, , want] of loads) {
      const { rows: [q] } = await db.query(
        `SELECT q.day::text AS day, q.sent FROM push_quota q JOIN accounts a ON a.id = q.account_id WHERE a.phone = $1`, [actor[k]]);
      assert.deepEqual(q, want, k);
    }
  });
});

test('social: an undated block, saved contractor, ideabook or saved photo loads at the stand-in, last in its list, flagged once each, its time absent or in words; a photo keeps its place in its book; L9 agrees (LB-6b; mokawlon-2a\'s reviewer, F8)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag), x = await owner(++tag), y = await owner(++tag), z = await owner(++tag);
    write('*/blocked', [
      { path: `users/${who}/blocked/${y}`, id: y, data: { phone: y } },
      { path: `users/${who}/blocked/${z}`, id: z, data: { phone: z, createdAt: 'أمس' } },
      { path: `users/${who}/blocked/${x}`, id: x, data: { phone: x, createdAt: '2026-09-01T07:00:00Z' } },
    ]);
    write('*/saved', [
      { path: `users/${who}/saved/${y}`, id: y, data: { savedAt: 'قبل يومين' } },
      { path: `users/${who}/saved/${x}`, id: x, data: { savedAt: '2026-09-01T07:00:00Z' } },
    ]);
    for (const name of ['*/savedGoods', '*/savedProperties', '*/savedRequests']) write(name, []);
    const photo = (n, over = {}) => ({ photo: { imageUrl: `https://files.mokawlon.com/public/images/lb6b-${n}.webp` }, ...over });
    write('*/ideabooks', [
      { path: `users/${who}/ideabooks/b-undated`, id: 'b-undated',
        data: { id: 'b-undated', title: 'بلا وقت', items: [photo(2, { savedAt: '2026-09-02T07:00:00Z' }), photo(3)] } },
      { path: `users/${who}/ideabooks/b-dated`, id: 'b-dated',
        data: { id: 'b-dated', title: 'مؤرخ', createdAt: '2026-09-01T07:00:00Z', items: [photo(1, { savedAt: '2026-09-01T07:00:00Z' })] } },
    ]);
    const out = await social.run({ sql: db, dir, runId: await newRun('*/blocked'), log: () => {} });
    assert.equal(out.loaded, 7, 'three blocks, two saved contractors, two ideabooks: ' + JSON.stringify(out));
    assert.deepEqual(['saved_time_assumed', 'blocked_time_assumed'].map((f) => out.flags.get(f) ?? 0), [3, 2],
      'the saved contractor, the ideabook and its undated photo; the two blocks, one with no time and one in words');
    // M1, whom I blocked, newest first.
    const { rows: blocks } = await db.query(
      `SELECT a.phone, ${READ_AT('k.at')} AS at FROM blocks k JOIN accounts a ON a.id = k.blocked_id
         JOIN accounts me ON me.id = k.blocker_id WHERE me.phone = $1 ORDER BY k.at DESC, k.blocked_id`, [who]);
    assert.deepEqual(blocks, [{ phone: x, at: '2026-09-01 10:00' }, { phone: y, at: AT_STAND_IN }, { phone: z, at: AT_STAND_IN }], 'M1');
    // L1, what I saved, newest first, through the view it reads.
    const { rows: saved } = await db.query(
      `SELECT a.phone, ${READ_AT('s.at')} AS at FROM saved_all s JOIN accounts a ON a.id = s.target_id
         JOIN accounts me ON me.id = s.account_id WHERE me.phone = $1 AND s.kind = 'contractor' ORDER BY s.at DESC, s.target_id`, [who]);
    assert.deepEqual(saved, [{ phone: x, at: '2026-09-01 10:00' }, { phone: y, at: AT_STAND_IN }], 'L1');
    // N1, the shelf, most recently touched first; N2, a book's photos by `ordinal`.
    const { rows: books } = await db.query(
      `SELECT b.legacy_key AS id, ${READ_AT('b.created_at')} AS created, ${READ_AT('b.updated_at')} AS updated
         FROM ideabooks b JOIN accounts me ON me.id = b.account_id WHERE me.phone = $1 ORDER BY b.updated_at DESC, b.id`, [who]);
    assert.deepEqual(books, [{ id: 'b-dated', created: '2026-09-01 10:00', updated: '2026-09-01 10:00' },
                             { id: 'b-undated', created: AT_STAND_IN, updated: AT_STAND_IN }], 'N1');
    const { rows: items } = await db.query(
      `SELECT i.ordinal, substring(i.image_url from 'lb6b-([0-9])') AS photo, ${READ_AT('i.saved_at')} AS saved
         FROM ideabook_items i JOIN ideabooks b ON b.id = i.book_id JOIN accounts me ON me.id = b.account_id
        WHERE me.phone = $1 AND b.legacy_key = 'b-undated' ORDER BY i.ordinal`, [who]);
    assert.deepEqual(items, [{ ordinal: 1, photo: '2', saved: '2026-09-02 10:00' }, { ordinal: 2, photo: '3', saved: AT_STAND_IN }], 'N2');
    const l9 = await socialMatchSource.run({ sql: db, dir, ran: new Set(['social']) });
    assert.ok(l9.ok, `L9 refused the load: ${JSON.stringify(l9.detail)}`);
  });
});

// ## When an account joined, its profile, and a legacy comment (LB-6c)
//
// An account with no readable `date` took the load's clock (`coalesce(…, now())`): joined the day of the
// migration, at the head of the directory's newest order (C1) and inside every «انضم خلال». The app wrote
// an empty `date` for every customer it signed up until 16 August 2026. Its profile took the column's
// default, and a legacy comment's `coalesce(…, now())` gave the load's clock to a column that allows NULL.
test('accounts and contractors: an account with no readable date — blank, in words, absent, or a time no Firestore Timestamp holds — joins at the stand-in, never the load\'s clock and never stopping it: last in the directory\'s newest order and in no «انضم خلال», its profile with it, flagged once per account; a legacy comment with none has no time at all; L1 and L2 agree (LB-6c; mokawlon-2a\'s reviewer, R1)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    // `zero` and `epoch` read as a time no Firestore Timestamp holds, which Postgres refused, stopping the whole
    // load (mokawlon-2a's reviewer, R1).
    const PEOPLE = [['blank', { date: '' }], ['words', { date: 'قبل سنة' }], ['absent', {}],
                    ['zero', { date: '0000-06-01' }], ['epoch', { date: 1e16 }],
                    ['dated', { date: '2026-01-02 03:04:05.000' }]];   // the last, the CONTROL
    const who = Object.fromEntries(PEOPLE.map(([id], k) => [id, phone(7000 + k)]));
    const comments = [{ body: 'عمل ممتاز', commenterName: 'عميل', date: 'أمس' },
                      { body: 'عمل جيد', commenterName: 'عميل', date: '2026-02-03 04:05:06.000' },
                      { body: 'شكرا', commenterName: 'عميل' },
                      { body: 'ممتاز', commenterName: 'عميل', date: '0000-06-01' }];
    write('users', PEOPLE.map(([id, over]) => ({ path: `users/${who[id]}`, id: who[id],
      data: { name: `مقاول ${id}`, wasCustomer: false, ...over, ...(id === 'dated' ? { comments } : {}) } })));
    const acc = await accounts.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.deepEqual([acc.loaded, acc.flags.get('joined_time_assumed') ?? 0], [PEOPLE.length, 5],
      'every account loaded; the five with no readable date counted, the dated the control: ' + JSON.stringify(acc));
    const con = await contractors.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.equal(con.loaded, PEOPLE.length, 'every profile loaded: ' + JSON.stringify(con));
    // C1's newest order, over the view it reads, with the day it publishes (`joinedAt`).
    const { rows: board } = await db.query(
      `SELECT d.name, to_char(d.created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS joined_on,
              ${READ_AT('p.created_at')} AS profile
         FROM contractor_directory d JOIN contractor_profiles p ON p.account_id = d.id
        WHERE d.id IN (SELECT id FROM accounts WHERE phone = ANY($1))
        ORDER BY d.created_at DESC, d.id DESC`, [Object.values(who)]);
    assert.deepEqual(board.map((r) => [r.name, r.joined_on, r.profile]), [
      ['مقاول dated', '2026-01-02', '2026-01-02 03:04'],
      ['مقاول epoch', '2000-01-01', AT_STAND_IN], ['مقاول zero', '2000-01-01', AT_STAND_IN],
      ['مقاول absent', '2000-01-01', AT_STAND_IN], ['مقاول words', '2000-01-01', AT_STAND_IN],
      ['مقاول blank', '2000-01-01', AT_STAND_IN],
    ], 'C1, newest first: the dated, then the undated at the stand-in, newest id first, each profile with its account');
    // «انضم خلال», as C1 filters it: after the Riyadh midnight of the day asked.
    const { rows: recent } = await db.query(
      `SELECT d.name FROM contractor_directory d WHERE d.id IN (SELECT id FROM accounts WHERE phone = ANY($1))
          AND d.created_at > (date_trunc('day', $2::timestamptz AT TIME ZONE 'Asia/Riyadh') AT TIME ZONE 'Asia/Riyadh')`,
      [Object.values(who), '2025-01-01T00:00:00+03:00']);
    assert.deepEqual(recent.map((r) => r.name), ['مقاول dated'], '«انضم خلال» counted an undated account as recent');
    const { rows: said } = await db.query(
      `SELECT c.ordinal, ${READ_AT('c.created_at')} AS at FROM contractor_comments_legacy c
         JOIN accounts a ON a.id = c.account_id WHERE a.phone = $1 ORDER BY c.ordinal`, [who.dated]);
    assert.deepEqual(said, [{ ordinal: 1, at: null }, { ordinal: 2, at: '2026-02-03 04:05' }, { ordinal: 3, at: null },
                            { ordinal: 4, at: null }],
      'a legacy comment with no readable date, the year 0000 included, has no time; the dated one keeps its own');
    const l1 = await accountsMatchSource.run({ sql: db, dir, ran: new Set(['accounts']) });
    assert.deepEqual([l1.ok, l1.counts?.checked, l1.detail ?? []], [true, PEOPLE.length, []], 'L1 disagreed with the loader');
    const l2 = await contractorsMatchSource.run({ sql: db, dir, ran: new Set(['contractors']) });
    assert.deepEqual([l2.ok, l2.detail ?? []], [true, []], 'L2 disagreed with the loader');
    // And each refuses an undated account, or its profile, moved off the stand-in by a day.
    await db.query(`UPDATE accounts SET created_at = created_at + interval '1 day' WHERE phone = $1`, [who.blank]);
    await db.query(`UPDATE contractor_profiles SET created_at = created_at + interval '1 day'
                     WHERE account_id = (SELECT id FROM accounts WHERE phone = $1)`, [who.words]);
    const l1moved = await accountsMatchSource.run({ sql: db, dir, ran: new Set(['accounts']) });
    assert.deepEqual([l1moved.ok, (l1moved.detail ?? []).filter((line) => /created_at/.test(line)).length], [false, 1],
      'L1 let an account\'s time move off its source');
    const l2moved = await contractorsMatchSource.run({ sql: db, dir, ran: new Set(['contractors']) });
    assert.deepEqual([l2moved.ok, (l2moved.detail ?? []).filter((line) => /created_at/.test(line)).length], [false, 1],
      'L2 let a profile\'s time move off its source');
  });
});

// ## A verification request with no readable submission time (LB-6c)
//
// It took the column's `DEFAULT now()` — the newest request, last in the moderators' pending queue (P4) —
// while its definition in FIELDS returned null, so L12, which compares the two, refused the load. And a scan
// that ran with no time of its own or of the submission left `scanned_at` NULL beside a `scan_ok` that was
// not, which `verification_documents_check` refuses: one such document stopped the whole load.
test('moderation: a verification request with no readable submission time — a time no Firestore Timestamp holds included — is submitted, made and its document uploaded at the stand-in, never the load\'s clock — first in the pending queue, flagged once, as is one whose submittedAt does not read beside a createdAt that does; a scan that ran with no readable time of its own takes the submission\'s, read as the request\'s, or the stand-in, and stops nothing; L12 agrees (LB-6c)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const base = { contractorName: 'مؤسسة للاختبار', document: 'commercialRegistration', documentNumber: '1010000001',
                   status: 'pending' };
    const ROWS = [
      ['none', {}],
      ['words', { submittedAt: 'أمس', documentScanned: true, documentScanNote: 'تمت قراءة المستند', documentMatches: true }],
      // A scan time present and unreadable falls back like an absent one, to the submission read as the request's.
      ['created', { createdAt: '2026-03-04 05:06:07.000', documentScanned: true, documentScanNote: 'تمت قراءة المستند',
                    documentMatches: true, documentScannedAt: 'أمس' }],
      // A time no Firestore Timestamp holds, which Postgres refused, stopping the whole load (mokawlon-2a's
      // reviewer, R1).
      ['zero', { submittedAt: '0000-06-01' }],
      ['far', { submittedAt: '+010000-01-01T00:00:00Z' }],
      ['dated', { submittedAt: '2026-01-02 03:04:05.000' }],   // the last, the CONTROL
    ];
    const who = {};
    for (const [id] of ROWS) who[id] = await owner(++tag);
    write('verificationRequests', ROWS.map(([id, over]) => ({ path: `verificationRequests/${who[id]}`, id: who[id],
      data: { ...base, contractorPhone: who[id], documentPath: `verification/${id}-${tag}.jpg`, ...over } })));
    write('reports', []);
    const out = await moderation.run({ sql: db, dir, runId: await newRun('verificationRequests'), log: () => {} });
    assert.equal(out.loaded, ROWS.length, 'every request loaded, and none stopped the load: ' + JSON.stringify(out));
    // Counted by `submittedAt` alone, the field Firebase's queues ordered by: five here, where counting by the whole
    // fallback would give four and by the field's presence two, so the count pins the condition (mokawlon-2a's
    // reviewer, R3 and R5).
    assert.deepEqual(['submitted_time_assumed', 'scan_time_inferred'].map((f) => out.flags.get(f) ?? 0), [5, 2],
      'the five whose submittedAt does not read, `created` loading at its createdAt; the two scans with no readable '
      + 'time of their own');
    // P4, the pending queue, oldest first, over the view it reads.
    const { rows } = await db.query(
      `SELECT q.contractor_phone AS phone, ${READ_AT('q.submitted_at')} AS submitted, ${READ_AT('q.created_at')} AS made,
              ${READ_AT('d.uploaded_at')} AS uploaded, ${READ_AT('d.scanned_at')} AS scanned
         FROM verification_queue q
         JOIN verification_documents d ON d.account_id = q.account_id AND d.ordinal = q.document_ordinal
        WHERE q.status = 'pending' AND q.contractor_phone = ANY($1) ORDER BY q.submitted_at, q.account_id`,
      [Object.values(who)]);
    const name = Object.fromEntries(Object.entries(who).map(([id, p]) => [p, id]));
    assert.deepEqual(rows.map((r) => [name[r.phone], r.submitted, r.made, r.uploaded, r.scanned]), [
      ['none', AT_STAND_IN, AT_STAND_IN, AT_STAND_IN, null],
      ['words', AT_STAND_IN, AT_STAND_IN, AT_STAND_IN, AT_STAND_IN],
      ['zero', AT_STAND_IN, AT_STAND_IN, AT_STAND_IN, null],
      ['far', AT_STAND_IN, AT_STAND_IN, AT_STAND_IN, null],
      ['dated', '2026-01-02 03:04', '2026-01-02 03:04', '2026-01-02 03:04', null],
      ['created', '2026-03-04 05:06', '2026-03-04 05:06', '2026-03-04 05:06', '2026-03-04 05:06'],
    ], 'P4, oldest first: the undated at the stand-in first; the submission read as everywhere else in the loader');
    const l12 = await verificationMatchSource.run({ sql: db, dir, ran: new Set(['moderation']) });
    assert.deepEqual([l12.ok, l12.counts?.checked, l12.detail ?? []], [true, ROWS.length, []], 'L12 refused the load');
  });
});

// ## Every time a loader reads is one its column takes (mokawlon-2a's reviewer, LB-6c R1)
//
// `parseDate` is the one reading of a time for every loader (the schedule's due day, `dateOnly`, went with the plans loader: pathwalk D5a).
// Each shape could yield an instant Postgres refused — a year 0000, a year past 9999, a negative year — and an
// epoch past the Date's own range threw: one such document stopped the whole load, in any loader. So every output
// is held to the column types themselves, not to a list of what the function should say. Outside a transaction,
// so one refusal does not hide the rest.
test('every time a loader reads is one its column takes: parseDate gives a timestamptz Postgres accepts or nothing — from the year 0 to past 9999, a day the calendar lacks, and an epoch past the Date (mokawlon-2a\'s reviewer, LB-6c R1)', async (t) => {
  if (needDb(t)) return;
  const RAW = ['0000-06-01', '0000-06-01 00:00:00', '0001-01-01 02:59:59', '+010000-01-01T00:00:00Z',
               '-000001-01-01T00:00:00Z', '10000-01-01', '2026-02-30 10:00:00', '2026-02-30T10:00:00Z',
               '2026-13-01 00:00:00', '2026-07-15 24:00:00', 1e16, -1e13, -62135596801, Infinity, NaN,
               { $ts: '0000-01-01T00:00:00.000Z' }, { $ts: '2026-02-30T00:00:00Z' }, 'أمس', '', null,
               // and what must read, so the loop sends something: each end of the range, and the shapes in use
               '0001-01-01 03:00:00', '9999-12-31 23:59:59', '0001-01-01T00:00:00.000Z', '9999-12-31T23:59:59.999Z',
               '2024-02-29 10:00:00', '2026-07-15 19:33:53.661033', -62135596800, 99999999999,
               { $ts: '2026-09-04T08:00:00.000Z' }];
  const refused = [];
  let sent = 0;
  for (const v of RAW) {
    const out = accounts.parseDate(v);
    if (out === null) continue;
    sent += 1;
    try { await db.query('SELECT $1::timestamptz', [out]); }
    catch (e) { refused.push(`${JSON.stringify(v)} -> ${out} as timestamptz: ${e.code} ${e.message}`); }
  }
  assert.deepEqual(refused, [], 'Postgres refused a time a loader would send');
  // 12 of RAW read, measured; the floor was 18 while `dateOnly`'s outputs were sent beside them (pathwalk D5a).
  assert.ok(sent >= 12, `only ${sent} values reached Postgres, so the loop proved little`);
});

// ## A contractor's completed jobs move over without the customer's phone (LB-6e; the owner's answer, 13 October)
//
// `users.jobsDone` had no loader. A record is `{id, title, completedAt}`, and its id `{customerPhone}|{serviceDate}`;
// the owner's answers are that the title and the date move over and no customer's phone does — not in the key, and
// not in a title, where one holding a number loads as «مشروع». A record whose project loaded is keyed by that
// project (`job_key`), with the contractor's hire where one loaded; one whose project did not load is `legacy:N`.
// A repeat counts once — the same id, or another spelling of the same project — an unreadable time is the
// stand-in, a long title is cut, an empty one takes what D6 gives a completion with none (the project's first
// trade by its order, else «مشروع»), a non-record is parked, a list with no contractor to credit is parked whole,
// and every other user document is counted as holding none. L18 re-derives the rows from the export and agrees;
// then each of its checks is shown to fire, and it refuses a row that keeps a phone, in its key or its title,
// without printing it.
const JOBS_LIST = (customer) => [
  { id: `${customer}|2026-02-01 10:00:00.000`, title: 'ترميم الواجهة', completedAt: '2026-03-01 10:00:00.000' },
  { id: `${customer}|2026-02-01 10:00:00.000`, title: 'ترميم الواجهة', completedAt: '2026-03-01 10:00:09.000' },
  // The same customer spelt without the plus, which `norm_phone` reads as the same number: the same project
  // again, then the other project.
  { id: `${customer.slice(1)}|2026-02-01 10:00:00.000`, title: 'ترميم الواجهة', completedAt: '2026-03-01 10:01:00.000' },
  { id: `${customer.slice(1)}|2026-02-02 10:00:00.000`, title: '   ', completedAt: 'قبل يومين' },
  { id: `${customer}|2025-12-31 23:59:59.000`, title: 'سباكة', completedAt: '2026-01-02 09:00:00.000' },
  { id: 'وظيفة قديمة', title: 'كهرباء', completedAt: '2026-01-03 09:00:00.000' },
  { id: 'وظيفة قديمة', title: 'كهرباء', completedAt: '2026-01-03 09:00:00.000' },
  { id: 'سجل طويل', title: 'ب'.repeat(205), completedAt: '2026-01-04 09:00:00.000' },
  null,
  { title: 'بلا معرف' },
  // The customer's number, typed into the description's opening words, in its local spelling.
  { id: 'سجل برقم', title: `ترميم شامل، للتواصل 0${customer.slice(4)}`, completedAt: '2026-01-05 09:00:00.000' },
  { id: 'سجل بلا عنوان', title: '', completedAt: '2026-01-06 09:00:00.000' },
];

test('jobs: a contractor\'s completed jobs load without the customer\'s phone — keyed by the project where it loaded, with its hire, else by a number; a repeat once, an undated one at the stand-in, a long title cut, one holding a number withheld, an empty one titled by its project\'s first trade, a non-record parked — and L18 agrees, fires on each fault, and refuses a kept phone, in a key or a title, without printing it (LB-6e)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const customer = await owner(++tag), contractor = await owner(++tag), stranger = await owner(++tag);
    const other = await owner(++tag);
    const idOf = async (p) => (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
    const [cu, co, st, ot] = [await idOf(customer), await idOf(contractor), await idOf(stranger), await idOf(other)];
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [co, ot]);
    const users = await newRun('users');
    for (const [p, a] of [[customer, cu], [contractor, co], [stranger, st], [other, ot]]) {
      await db.query(
        `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
        [`users/${p}`, a, users]);
    }
    // Two projects the customer posted, keyed by their documents' dates; the contractor was hired on the first.
    const project = async (key) => (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at, legacy_key)
       VALUES ($1, $2, 'ترميم', 'open', now(), $3) RETURNING id`, [cu, `r-jobs-${tag}-${key.slice(9, 10)}`, key])).rows[0].id;
    const hired = await project('2026-02-01 10:00:00.000'), unhired = await project('2026-02-02 10:00:00.000');
    // Two trades on the unhired project, the lower id second in its order: its first trade is the other.
    const [tradeA, tradeB] = (await db.query('SELECT id, label FROM trades ORDER BY id LIMIT 2')).rows;
    await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 2), ($1, $3, 1)',
                   [unhired, tradeA.id, tradeB.id]);
    const app = (await db.query(
      'INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, $2, 5000) RETURNING id',
      [hired, co])).rows[0].id;
    await db.query("UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1", [app]);
    const hire = (await db.query('SELECT id FROM engagements WHERE request_id = $1', [hired])).rows[0].id;
    write('users', [
      { path: `users/${contractor}`, id: contractor, data: { wasCustomer: false, jobsDone: JOBS_LIST(customer) } },
      { path: `users/${customer}`, id: customer, data: { wasCustomer: true } },
      { path: `users/${stranger}`, id: stranger, data: { wasCustomer: true, jobsDone: [{ id: 'x|y', title: 'z' }] } },
      { path: `users/${other}`, id: other, data: { wasCustomer: false, jobsDone: [] } },
    ]);
    const out = await jobs.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.deepEqual([out.sourceRows, out.loaded, out.quarantined], [4, 1, 3],
      'every user document counted: one list loaded, two with none, one with no contractor to credit: '
      + JSON.stringify(out));
    assert.deepEqual(['job_deduped', 'job_unlinked', 'job_time_assumed', 'field_truncated', 'partial_document']
      .map((k) => out.flags.get(k) ?? 0), [3, 5, 1, 1, 1],
      'the three repeats; the five whose project did not load; the undated one; the long title; the list with two non-records, once');
    const { rows } = await db.query(
      `SELECT legacy_job_id, title, to_char(completed_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI') AS at,
              legacy_date_text, engagement_id FROM contractor_jobs_done WHERE account_id = $1`, [co]);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.legacy_job_id, [r.title, r.at, r.legacy_date_text, r.engagement_id]])), {
      [`request:${hired}`]: ['ترميم الواجهة', '2026-03-01 10:00', '2026-03-01 10:00:00.000', hire],
      [`request:${unhired}`]: [tradeB.label, '2000-01-01 00:00', 'قبل يومين', null],
      'legacy:1': ['سباكة', '2026-01-02 09:00', '2026-01-02 09:00:00.000', null],
      'legacy:2': ['كهرباء', '2026-01-03 09:00', '2026-01-03 09:00:00.000', null],
      'legacy:3': ['ب'.repeat(200), '2026-01-04 09:00', '2026-01-04 09:00:00.000', null],
      'legacy:4': ['مشروع', '2026-01-05 09:00', '2026-01-05 09:00:00.000', null],
      'legacy:5': ['مشروع', '2026-01-06 09:00', '2026-01-06 09:00:00.000', null],
    }, 'keyed by the project, with its hire, where it loaded; else by its place among the unlinked; the old title, '
       + 'but «مشروع» for one holding a number, and the first trade, else «مشروع», for an empty one');
    // The VALUE, by its digits, in any spelling and any script: a raw `strpos` passed one written with a
    // no-break space (the reviewer's F1).
    const national = customer.slice(4);
    const { rows: every } = await db.query('SELECT legacy_job_id, title, legacy_date_text FROM contractor_jobs_done');
    assert.deepEqual(every.filter((r) => Object.values(r).some((v) => digitsOf(v).includes(national))), [],
      'a completed job kept the customer\'s number');
    const label = (path) => path.replace(contractor, 'contractor').replace(customer, 'customer')
      .replace(stranger, 'stranger').replace(other, 'other');
    const { rows: parked } = await db.query(
      `SELECT source_path, reason FROM migration_quarantine
        WHERE collection = 'users' AND split_part(source_path, '#', 1) = ANY($1)`,
      [[contractor, customer, stranger, other].map((p) => `users/${p}`)]);
    assert.deepEqual(parked.map((r) => `${label(r.source_path)} ${r.reason}`).sort(), [
      'users/contractor#jobsDone[10] job_not_a_record', 'users/contractor#jobsDone[11].title job_title_withheld',
      'users/contractor#jobsDone[9] job_not_a_record',
      'users/customer no_jobs_done', 'users/other no_jobs_done', 'users/stranger jobs_without_profile',
    ]);
    // The withheld title is registered without its digits.
    const { rows: [{ kept: inRegister }] } = await db.query(
      `SELECT count(*)::int kept FROM migration_quarantine
        WHERE collection = 'users' AND split_part(source_path, '#', 1) = $1
          AND strpos(coalesce(source_json::text, '') || ' ' || detail, $2) > 0`, [`users/${contractor}`, national]);
    assert.equal(inRegister, 0, 'the register kept the number it withheld');

    const l18 = () => jobsMatchSource.run({ sql: db, dir, ran: new Set(['jobs']) });
    const agreed = await l18();
    assert.deepEqual([agreed.ok, agreed.counts?.lists, agreed.counts?.checked, agreed.detail], [true, 1, 7,
      ['1 completed-jobs list(s) in the export, 7 row(s) checked']], 'L18 disagreed: ' + JSON.stringify(agreed));
    // Each check fires: a title and a time not the record's, a project and an unlinked record with no row, a row its
    // contractor's list does not explain, and a row on a contractor with no list. Then a list that did not load. Each
    // arm is undone before the next. (The row a list does not explain was held only in the plans loader's test, beside
    // the schedule that could explain it; it moved here when that loader was retired: pathwalk D5a.)
    await db.query('SAVEPOINT arm');
    await db.query("UPDATE contractor_jobs_done SET title = 'غيره' WHERE legacy_job_id = $1", [`request:${hired}`]);
    await db.query("UPDATE contractor_jobs_done SET completed_at = completed_at + interval '1 hour' WHERE account_id = $1 AND legacy_job_id = 'legacy:1'", [co]);
    await db.query('DELETE FROM contractor_jobs_done WHERE legacy_job_id = $1', [`request:${unhired}`]);
    await db.query("DELETE FROM contractor_jobs_done WHERE account_id = $1 AND legacy_job_id = 'legacy:2'", [co]);
    await db.query("INSERT INTO contractor_jobs_done (account_id, legacy_job_id) VALUES ($1, 'legacy:1')", [ot]);
    await db.query("INSERT INTO contractor_jobs_done (account_id, legacy_job_id) VALUES ($1, 'legacy:9')", [co]);
    const faults = await l18();
    const said = (re) => faults.detail.some((l) => re.test(l));
    assert.deepEqual([faults.ok, said(/title is not its record's/), said(/time is not its record's/),
      said(/a project its list names has no row/), said(/unlinked record 2 has no row/),
      said(/a row its list does not explain/), said(/a job no list explains/)], [false, true, true, true, true, true, true],
    JSON.stringify(faults));
    await db.query('ROLLBACK TO SAVEPOINT arm');
    await db.query('DELETE FROM migration_id_map WHERE entity = $1 AND source_path = $2', ['contractor_jobs_done', `users/${contractor}`]);
    const unbooked = await l18();
    assert.ok(!unbooked.ok && unbooked.detail.some((l) => /a completed-jobs list that did not load/.test(l)),
      JSON.stringify(unbooked));
    await db.query('ROLLBACK TO SAVEPOINT arm');
    await db.query('INSERT INTO contractor_jobs_done (account_id, legacy_job_id) VALUES ($1, $2)',
                   [co, `${customer}|2026-02-09 10:00:00.000`]);
    const kept = await l18();
    assert.equal(kept.ok, false, 'L18 passed a row that keeps a phone');
    assert.ok(kept.detail.some((l) => /with a bar/.test(l)), JSON.stringify(kept.detail));
    assert.ok(!JSON.stringify(kept.detail).includes(national), 'L18 printed the number it refuses');
    // Whichever door wrote it: a run in which `jobs` did not run still has its keys checked.
    const keysOnly = await jobsMatchSource.run({ sql: db, dir, ran: new Set(['requests']) });
    assert.ok(!keysOnly.ok && keysOnly.detail.some((l) => /with a bar/.test(l)), JSON.stringify(keysOnly));
    // A title that kept the number, and an empty one's that is not its project's first trade: each is not its
    // record's, and neither is printed.
    await db.query('ROLLBACK TO SAVEPOINT arm');
    await db.query("UPDATE contractor_jobs_done SET title = $2 WHERE account_id = $1 AND legacy_job_id = 'legacy:4'",
                   [co, `ترميم شامل، للتواصل 0${national}`]);
    await db.query("UPDATE contractor_jobs_done SET title = 'مشروع' WHERE legacy_job_id = $1", [`request:${unhired}`]);
    const titled = await l18();
    assert.deepEqual([titled.ok, titled.detail.filter((l) => /title is not its record's/.test(l)).length], [false, 2],
      JSON.stringify(titled));
    assert.ok(!JSON.stringify(titled.detail).includes(national), 'L18 printed the number it refuses');
  });
});

test('jobs: an export that holds no completed-jobs list loads none, counts every user document, and L18 passes, saying it counted none (LB-6e)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const someone = await owner(++tag);
    write('users', [{ path: `users/${someone}`, id: someone, data: { wasCustomer: true } }]);
    const out = await jobs.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.deepEqual([out.sourceRows, out.loaded, out.quarantined], [1, 0, 1], JSON.stringify(out));
    const l18 = await jobsMatchSource.run({ sql: db, dir, ran: new Set(['jobs']) });
    assert.deepEqual([l18.ok, l18.detail], [true, ['0 completed-jobs list(s) in the export, 0 row(s) checked']],
      'an empty table its export explains is not a failure: ' + JSON.stringify(l18));
  });
});

// THE TITLE RULE ON THE REAL LOADER (LB-6e; the reviewer's F1 and F5). Seven titles that hold a number —
// the customer's, spaced four of the ways P1 could not read, and split by words; another person's, across a
// newline; and an identity number, grouped — and three that keep their words: one of exactly 200
// characters, one of 150 that takes 300 UTF-16 code units, and one with a quantity and a date. Each is
// asserted by value, then L18 is shown to refuse, by value and without printing it, a title that kept one.
test('jobs: a title holding a number in any spelling, or the customer\'s own however words split it, loads as «مشروع», registered without it; titles of 200 characters, of 150 in 300 code units, and with a quantity keep their words, uncut and unflagged; and L18 agrees, and refuses by value a title that kept the number (LB-6e)', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const customer = await owner(++tag), contractor = await owner(++tag), other = await owner(++tag);
    const idOf = async (p) => (await db.query('SELECT id FROM accounts WHERE phone = $1', [p])).rows[0].id;
    const co = await idOf(contractor);
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [co]);
    const users = await newRun('users');
    for (const p of [customer, contractor, other]) {
      await db.query(`INSERT INTO migration_id_map (source_path, entity, entity_id, run_id) VALUES ($1, 'accounts', $2, $3)`,
                     [`users/${p}`, await idOf(p), users]);
    }
    const n = customer.slice(4), o = other.slice(4);
    const sep = (x, j) => `0${x.slice(0, 2)}${j}${x.slice(2, 5)}${j}${x.slice(5)}`;
    const fullwidth = (s) => s.replace(/\d/g, (d) => String.fromCharCode(0xFF10 + Number(d)));
    const id = '1' + '0'.repeat(8) + '1';
    const titles = [
      `ترميم، للتواصل ${sep(n, '\u00A0')}`,
      `ترميم، للتواصل ${sep(n, '\u200F')}`,
      `ترميم، للتواصل ${sep(n, '\u2013')}`,
      `ترميم، للتواصل ${fullwidth('0' + n)}`,
      `دهان، رقم 0${n.slice(0, 3)} البيت ${n.slice(3)}`,
      `سباكة، اتصل على ${sep(o, '\n')}`,
      `هوية ${id.slice(0, 4)} ${id.slice(4, 7)} ${id.slice(7)}`,
      'ب'.repeat(200),
      '🏠'.repeat(150),
      'مساحة 500 متر مربع، التسليم 2026/03/01',
    ];
    write('users', [
      { path: `users/${contractor}`, id: contractor, data: { wasCustomer: false, jobsDone: titles.map((title, i) => (
        { id: `${customer}|2025-01-${10 + i} 10:00:00.000`, title, completedAt: '2026-01-05 09:00:00.000' })) } },
      { path: `users/${customer}`, id: customer, data: { wasCustomer: true } },
      { path: `users/${other}`, id: other, data: { wasCustomer: true } },
    ]);
    const out = await jobs.run({ sql: db, dir, runId: await newRun('users'), log: () => {} });
    assert.deepEqual([out.sourceRows, out.loaded, out.quarantined], [3, 1, 2], JSON.stringify(out));
    assert.equal(out.flags.get('field_truncated') ?? 0, 0, 'a title of 200 characters, or of 150 in 300 code units, was counted as cut');
    const { rows } = await db.query('SELECT legacy_job_id, title FROM contractor_jobs_done WHERE account_id = $1', [co]);
    const byKey = Object.fromEntries(rows.map((r) => [r.legacy_job_id, r.title]));
    assert.deepEqual(titles.map((_, i) => byKey[`legacy:${i + 1}`]), [...Array(7).fill('مشروع'), ...titles.slice(7)],
      'the seven holding a number withheld; the three others kept whole');
    const { rows: every } = await db.query('SELECT legacy_job_id, title, legacy_date_text FROM contractor_jobs_done');
    for (const x of [n, o]) {
      assert.deepEqual(every.filter((r) => Object.values(r).some((v) => digitsOf(v).includes(x))), [], 'a number stayed');
    }
    const { rows: parked } = await db.query(
      `SELECT split_part(source_path, '#', 2) AS at, coalesce(source_json::text, '') || ' ' || detail AS said
         FROM migration_quarantine
        WHERE collection = 'users' AND split_part(source_path, '#', 1) = $1 AND reason = 'job_title_withheld'`,
      [`users/${contractor}`]);
    assert.deepEqual(parked.map((r) => r.at).sort(), [1, 2, 3, 4, 5, 6, 7].map((i) => `jobsDone[${i}].title`).sort());
    assert.ok(parked.every((r) => !digitsOf(r.said).includes(n) && !digitsOf(r.said).includes(o)), 'the register kept a number');

    const l18 = () => jobsMatchSource.run({ sql: db, dir, ran: new Set(['jobs']) });
    const agreed = await l18();
    assert.deepEqual([agreed.ok, agreed.detail], [true, ['1 completed-jobs list(s) in the export, 10 row(s) checked']],
      'L18 disagreed: ' + JSON.stringify(agreed));
    await db.query('SAVEPOINT arm');
    await db.query("UPDATE contractor_jobs_done SET title = $2 WHERE account_id = $1 AND legacy_job_id = 'legacy:10'",
                   [co, `مساحة 500 متر، للتواصل ${sep(n, '\u00A0')}`]);
    const kept = await l18();
    assert.deepEqual([kept.ok, kept.detail.some((l) => /a job's title holds its customer's number/.test(l))], [false, true],
      JSON.stringify(kept));
    assert.ok(!kept.detail.some((l) => digitsOf(l).includes(n)), 'L18 printed the number it refuses');
    await db.query('ROLLBACK TO SAVEPOINT arm');
  });
});
