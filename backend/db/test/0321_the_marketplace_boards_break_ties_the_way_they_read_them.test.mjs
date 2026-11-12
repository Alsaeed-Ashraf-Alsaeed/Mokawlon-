// منصة مقاولون — 0321: the property and listing boards' indexes break a tie in the direction the boards read it.
//
// G1, H1, the strips and the owners' lists order a timestamp or a price DESC and then the id DESC, and
// two runs of equal keys are certain: the unpriced (NULL) tail of every price sort, and the loader's
// stand-in, 1 January 2000, for every row with no readable date — the oldest instant in the table, the end
// of every newest-first read (LB-6a). 0321's header puts that run at the head, at the load's one `now()`,
// which LB-6a made untrue; backend/db/README.md carries the correction. Inside a run an index whose id is
// ASCENDING cannot give the page its order, so the plan sorts the whole run. This holds the eighteen
// indexes as the catalogue states them, and then reads pages through CORE'S OWN functions, as the role
// that reads them, asserting that the page is read in order and no more.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { listListings, listingStrip, encodeCursor as listingCursor } from '../../core/src/listings.ts';
import { listProperties, encodeCursor as propertyCursor } from '../../core/src/properties.ts';
import { propertyStrip } from '../../core/src/property-related.ts';
import { myListings } from '../../core/src/listing-write.ts';
import { myProperties } from '../../core/src/property-write.ts';
import { encodeCursor as ownCursor } from '../../core/src/cursor.ts';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { seller: '+966552160312' };
// The run at the stand-in, where the loader puts every row with no readable date: earlier than every
// dated row, at the end of every newest-first read.
const STAND_IN = UNDATED_PHOTO_AT;
const RUN = 60;     // rows at the stand-in, and rows unpriced, per table
const PAGE = 16;    // G1 and H1 ask for one more than the fifteen they show
let db, app, seller, city, elsewhere;
const cursor = {};

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await etl(() => db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)])); }

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  seller = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'بائع الاختبار', true) RETURNING id",
    [PH.seller])).rows[0].id;
  [city, elsewhere] = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 2')).rows;
  // Per table, as the loader writes them: every row at the stand-in, 4 × RUN of them. The page's own offer
  // group (odd g) — RUN priced, then RUN unpriced — alternates by id with as many rows of another group, and
  // both alternate between the test's city and another. So the board index, which leads with the group,
  // and its by-city twin, which leads with the city too, are the cheapest way to each page by this
  // fixture's own statistics. With one group in one city, the strip index served the board's pages as
  // cheaply, and which one the planner took turned on what earlier files had left in the table: alone, on
  // a database those files had emptied, this test failed «read through another index» (LB-6a, 2 of 2).
  // The seller is an owner the old data never dated: with no dated advert newer than the run, its own
  // list's newest fifty are inside it; an owner with fifty dated adverts reaches it by the owner's lists'
  // cursor (MINE-CURSOR), which the page in the run below asks for. Listings are `migrated` (the photo floor skips those); properties of
  // the page's group are `wanted` (no licence, no photo floor), and the other group's carry a licence and
  // three photographs.
  const SHAPE = (page, other) => `SELECT g, '${STAND_IN}'::timestamptz AS at,
                        CASE WHEN g % 2 = 1 THEN '${page[0]}' ELSE '${other[0]}' END AS offer_type,
                        CASE WHEN g % 2 = 1 THEN '${page[1]}' ELSE '${other[1]}' END AS offer_group,
                        CASE WHEN g % 2 = 0 OR g <= ${2 * RUN} THEN 100 + g END::numeric AS price,
                        CASE WHEN (g / 2) % 2 = 0 THEN ${city.id} ELSE ${elsewhere.id} END AS city_id,
                        CASE WHEN (g / 2) % 2 = 0 THEN ${city.region_id} ELSE ${elsewhere.region_id} END AS region_id
                   FROM generate_series(1, ${4 * RUN}) g`;
  await etl(async () => {
    await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, is_active,
                             reviewed_at, migrated, posted_at, price, city_id, region_id)
       SELECT $1, 'tiebreak-l-' || $2 || '-' || s.g, 'عرض للاختبار ' || s.g, 'excavator', s.offer_type, s.offer_group,
              'approved', true, now(), true, s.at, s.price, s.city_id, s.region_id
         FROM (${SHAPE(['sale', 'sale'], ['monthlyRent', 'rent'])}) s`,
      [seller, process.pid]);
    await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active,
                               reviewed_at, posted_at, price, city_id, region_id, ad_license_number, ad_license_expiry)
       SELECT $1, 'tiebreak-p-' || $2 || '-' || s.g, 'عقار للاختبار ' || s.g, 'apartment', s.offer_type, s.offer_group,
              'approved', true, now(), s.at, s.price, s.city_id, s.region_id,
              CASE WHEN s.offer_group = 'wanted' THEN '' ELSE '7200000001' END,
              CASE WHEN s.offer_group = 'wanted' THEN NULL ELSE date '2030-12-31' END
         FROM (${SHAPE(['wantedBuy', 'wanted'], ['monthlyRent', 'rent'])}) s`,
      [seller, process.pid]);
    // The photo floor, deferred to this commit: three photographs for every advert that is not «مطلوب».
    await db.query(
      `INSERT INTO property_images (property_id, ordinal, url)
       SELECT p.id, o, 'https://x/' || p.slug || '-' || o || '.webp'
         FROM properties p CROSS JOIN generate_series(1, 3) o
        WHERE p.owner_id = $1 AND p.offer_group <> 'wanted'`, [seller]);
  });
  // A cursor in the middle of each of the page group's runs, minted as each board mints one: the key as
  // text, and an id inside it.
  const GROUP = { listings: 'sale', properties: 'wanted' };
  for (const t of ['listings', 'properties']) {
    const mid = async (where, key) => (await db.query(
      `SELECT ${key}::text AS k, id FROM ${t} WHERE owner_id = $1 AND offer_group = $3 AND ${where}
        ORDER BY id DESC OFFSET $2 LIMIT 1`,
      [seller, RUN / 2, GROUP[t]])).rows[0];
    cursor[t] = { run: await mid(`posted_at = '${STAND_IN}'`, 'posted_at'), unpriced: await mid('price IS NULL', 'price') };
    // The owner's own list's cursor, near the head of the seller's rows, which are all in the run.
    cursor[t].own = (await db.query(
      `SELECT posted_at::text AS k, id FROM ${t} WHERE owner_id = $1 ORDER BY posted_at DESC, id DESC OFFSET 10 LIMIT 1`,
      [seller])).rows[0];
  }
  await db.query('ANALYZE listings'); await db.query('ANALYZE properties');
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Run `call` through a connection that EXPLAINs each statement core issues, as the app login — a guest, or
 *  `who` signed in — and return the page-level plan of the first statement. Sequential AND bitmap scans are
 *  priced out: on a table this small the planner may take a bitmap and a top-N sort over any index (it did, on
 *  a rerun over the previous run's dead rows), and what this asks is whether an index CAN give the page its
 *  order. Where the planner's own choice was read is 0321's header, on 20,000 rows. Sorts are priced out too,
 *  incremental ones included (0317's test has the measurement): on a fixture this size the ordered index and
 *  another index with a sort of a row or two tie, and what earlier files leave in the heap decides it. A sort
 *  priced out still appears where no index can give the order, which this file's control shows. */
async function planOf(call, who = null) {
  await app.query('BEGIN');
  try {
    if (who) await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await app.query('SET LOCAL enable_seqscan = off');
    await app.query('SET LOCAL enable_bitmapscan = off');
    await app.query('SET LOCAL enable_sort = off');
    await app.query('SET LOCAL enable_incremental_sort = off');
    const plans = [];
    await call({ query: async (sql, params) => {
      plans.push((await app.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan);
      return { rows: [] };
    } });
    // The page's own nodes: a correlated subquery (a card's cover photo) sorts inside the row, not the page.
    const nodes = [];
    const walk = (n) => { nodes.push(n); (n.Plans ?? []).filter((c) => c['Parent Relationship'] !== 'SubPlan').forEach(walk); };
    walk(plans[0]);
    const scan = nodes.find((n) => n['Index Name'] !== undefined);
    return { sorts: nodes.filter((n) => /Sort/.test(n['Node Type'])).map((n) => n['Node Type']),
             index: scan?.['Index Name'], read: scan?.['Actual Rows'], removed: scan?.['Rows Removed by Filter'] ?? 0 };
  } finally { await app.query('ROLLBACK'); }
}

describe('0321 the marketplace boards break ties the way they read them', () => {
  test('THE CATALOGUE: each of the eighteen ends in the id DESCENDING, after its key in the direction its reader sorts, over the same rows as before', async () => {
    const { rows } = await db.query(`
      SELECT c.relname AS name,
             (SELECT array_agg(pg_get_indexdef(i.indexrelid, k, true)
                               || CASE WHEN (i.indoption[k - 1] & 1) = 1 THEN ' DESC' ELSE '' END
                               || CASE WHEN (i.indoption[k - 1] & 3) = 1 THEN ' NULLS LAST'
                                       WHEN (i.indoption[k - 1] & 3) = 2 THEN ' NULLS FIRST' ELSE '' END ORDER BY k)
                FROM generate_series(1, i.indnkeyatts) k) AS cols,
             pg_get_expr(i.indpred, i.indrelid) AS pred
        FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname = ANY($1)
       ORDER BY 1`, [[
      'properties_board', 'properties_board_city', 'properties_board_type', 'properties_board_dist',
      'properties_board_price', 'properties_board_price_desc', 'properties_strip', 'properties_owner',
      'listings_board', 'listings_board_cat', 'listings_board_city', 'listings_board_cond', 'listings_board_deliv',
      'listings_board_price', 'listings_board_price_desc', 'listings_strip', 'listings_owner', 'sponsored_ads_publisher']]);
    const LIVE = "((status = 'approved'::moderation_status) AND is_active AND owner_visible AND (deleted_at IS NULL))";
    const DIST = "((status = 'approved'::moderation_status) AND is_active AND owner_visible AND (deleted_at IS NULL) AND (district_id IS NOT NULL))";
    const COND = "((status = 'approved'::moderation_status) AND is_active AND (deleted_at IS NULL) AND (condition IS NOT NULL))";
    const DELIV = "((status = 'approved'::moderation_status) AND is_active AND (deleted_at IS NULL) AND delivery_available)";
    assert.deepEqual(rows.map((r) => [r.name, r.cols, r.pred]), [
      ['listings_board', ['offer_group', 'posted_at DESC', 'id DESC'], LIVE],
      ['listings_board_cat', ['offer_group', 'category_key', 'posted_at DESC', 'id DESC'], LIVE],
      ['listings_board_city', ['offer_group', 'city_id', 'posted_at DESC', 'id DESC'], LIVE],
      ['listings_board_cond', ['offer_group', 'condition', 'posted_at DESC', 'id DESC'], COND],
      ['listings_board_deliv', ['offer_group', 'posted_at DESC', 'id DESC'], DELIV],
      ['listings_board_price', ['offer_group', 'price', 'id DESC'], LIVE],
      ['listings_board_price_desc', ['offer_group', 'price DESC NULLS LAST', 'id DESC'], LIVE],
      ['listings_owner', ['owner_id', 'posted_at DESC', 'id DESC'], null],
      ['listings_strip', ['posted_at DESC', 'id DESC'], LIVE],
      ['properties_board', ['offer_group', 'posted_at DESC', 'id DESC'], LIVE],
      ['properties_board_city', ['offer_group', 'city_id', 'posted_at DESC', 'id DESC'], LIVE],
      ['properties_board_dist', ['offer_group', 'district_id', 'posted_at DESC', 'id DESC'], DIST],
      ['properties_board_price', ['offer_group', 'price', 'id DESC'], LIVE],
      ['properties_board_price_desc', ['offer_group', 'price DESC NULLS LAST', 'id DESC'], LIVE],
      ['properties_board_type', ['offer_group', 'property_type', 'posted_at DESC', 'id DESC'], LIVE],
      ['properties_owner', ['owner_id', 'posted_at DESC', 'id DESC'], null],
      ['properties_strip', ['posted_at DESC', 'id DESC'], LIVE],
      ['sponsored_ads_publisher', ['publisher_id', 'posted_at DESC', 'id DESC'], null],
    ]);
  });

  // A PAGE THAT STARTS INSIDE THE STAND-IN RUN may be read through the strip rather than the board's own
  // index (its fifth column). Its cursor is a row comparison, which the planner estimates from the first
  // column alone, and nothing is older than the stand-in, so it can expect one row: at this fixture's size
  // it took the smaller index and filtered the group and the city as it went. The board's size does not
  // decide which: benched, an even board took the board's own at 20,000 adverts and a skewed one the strip
  // (LB-6a; backend/db/README.md, the correction to 0321's header). Either gives the
  // page its order with no sort; the strip reads the run's other rows and discards them, never more than
  // the table holds past the cursor. The first page, which has no cursor, is the board's own: here it is
  // inside the run too, since every row of the seller's sits at the stand-in.
  test('A PAGE IN A RUN, through core, is read in order — no sort, and only its own rows returned — on each board, sort and strip', async () => {
    const L = cursor.listings, P = cursor.properties;
    const past = {};
    for (const t of ['listings', 'properties']) {
      past[t] = (await db.query(`SELECT count(*)::int AS n FROM ${t} WHERE (posted_at, id) < ($1::timestamptz, $2::uuid)`,
        [STAND_IN, cursor[t].run.id])).rows[0].n;
    }
    const cases = [
      ['H1 newest, first page', (q) => listListings(q, { offerGroup: 'sale' }), 'listings_board', PAGE],
      ['H1 by city, first page', (q) => listListings(q, { offerGroup: 'sale', city: city.id }), 'listings_board_city', PAGE],
      ['H1 newest, a page in the stand-in run', (q) => listListings(q, { offerGroup: 'sale', cursor: listingCursor('newest', L.run.k, L.run.id) }), 'listings_board', PAGE, 'listings_strip', past.listings],
      ['H1 by city, a page in the stand-in run', (q) => listListings(q, { offerGroup: 'sale', city: city.id, cursor: listingCursor('newest', L.run.k, L.run.id) }), 'listings_board_city', PAGE, 'listings_strip', past.listings],
      ['H1 dearest, in the unpriced', (q) => listListings(q, { offerGroup: 'sale', sort: 'priceDesc', cursor: listingCursor('priceDesc', null, L.unpriced.id) }), 'listings_board_price_desc', PAGE],
      ['H1 cheapest, in the unpriced', (q) => listListings(q, { offerGroup: 'sale', sort: 'priceAsc', cursor: listingCursor('priceAsc', null, L.unpriced.id) }), 'listings_board_price', PAGE],
      ['H2 the strip', (q) => listingStrip(q), 'listings_strip', 6],
      ['G1 newest, first page', (q) => listProperties(q, { offerGroup: 'wanted' }), 'properties_board', PAGE],
      ['G1 by city, first page', (q) => listProperties(q, { offerGroup: 'wanted', city: city.id }), 'properties_board_city', PAGE],
      ['G1 newest, a page in the stand-in run', (q) => listProperties(q, { offerGroup: 'wanted', cursor: propertyCursor('newest', P.run.k, P.run.id) }), 'properties_board', PAGE, 'properties_strip', past.properties],
      ['G1 by city, a page in the stand-in run', (q) => listProperties(q, { offerGroup: 'wanted', city: city.id, cursor: propertyCursor('newest', P.run.k, P.run.id) }), 'properties_board_city', PAGE, 'properties_strip', past.properties],
      ['G1 dearest, in the unpriced', (q) => listProperties(q, { offerGroup: 'wanted', sort: 'priceDesc', cursor: propertyCursor('priceDesc', null, P.unpriced.id) }), 'properties_board_price_desc', PAGE],
      ['G1 cheapest, in the unpriced', (q) => listProperties(q, { offerGroup: 'wanted', sort: 'priceAsc', cursor: propertyCursor('priceAsc', null, P.unpriced.id) }), 'properties_board_price', PAGE],
      ['G2 the strip', (q) => propertyStrip(q), 'properties_strip', 6],
    ];
    for (const [name, call, index, read, strip, bound] of cases) {
      const p = await planOf(call);
      assert.deepEqual(p.sorts, [], `${name}: the page is sorted, so the index cannot give it its order`);
      assert.ok(p.index === index || (strip !== undefined && p.index === strip), `${name}: read through another index: ${p.index}`);
      assert.equal(p.read, read, `${name}: the scan returned ${p.read} rows for a page of ${read}`);
      if (p.index === index) assert.equal(p.removed, 0, `${name}: the board's own index discarded ${p.removed} rows`);
      else assert.ok(p.read + p.removed <= bound, `${name}: the strip read ${p.read + p.removed} rows, more than the ${bound} past the cursor`);
    }
  });

  test('THE CONTROL: a sort priced out still appears where no index can give the order, so an unsorted page is the index\'s doing', async () => {
    const p = await planOf((q) => q.query('SELECT l.id FROM listings l ORDER BY md5(l.id::text) LIMIT 16'));
    assert.notDeepEqual(p.sorts, [], 'a page no index can order came back unsorted');
  });

  test('«إعلاناتي», as the seller: the newest fifty of a stand-in run larger than fifty, and a page inside it by the list\'s own cursor, each read in order from the owner index', async () => {
    for (const [name, call, index, t, list] of [['H9 myListings', myListings, 'listings_owner', 'listings', 'H9'], ['G12 myProperties', myProperties, 'properties_owner', 'properties', 'G12']]) {
      for (const [page, opts] of [['first page', { limit: 50 }], ['a page in the run', { limit: 50, cursor: ownCursor(list, cursor[t].own.k, cursor[t].own.id) }]]) {
        const p = await planOf((q) => call(q, opts), seller);
        assert.deepEqual(p.sorts, [], `${name}, ${page}: the page is sorted`);
        assert.equal(p.index, index, `${name}, ${page}: read through another index`);
        // Fifty, and the one that says there is more (MINE-CURSOR).
        assert.equal(p.read, 51, `${name}, ${page}: the scan read ${p.read} rows for a page of 50`);
        assert.equal(p.removed, 0, `${name}, ${page}: the owner index discarded ${p.removed} rows`);
      }
    }
  });

  test('«عقاراتي»\'s chips (G12 deal closed / open, owner 12 Nov 2026) filter the same owner-index read: never a sort, never another index', async () => {
    for (const deal of ['closed', 'open']) {
      for (const [page, opts] of [['first page', { limit: 50, deal }], ['a page in the run', { limit: 50, deal, cursor: ownCursor('G12', cursor.properties.own.k, cursor.properties.own.id) }]]) {
        const p = await planOf((q) => myProperties(q, opts), seller);
        assert.deepEqual(p.sorts, [], `G12 myProperties deal=${deal}, ${page}: the page is sorted`);
        assert.equal(p.index, 'properties_owner', `G12 myProperties deal=${deal}, ${page}: read through another index`);
      }
    }
  });

  test('THE CONTROL: each table holds the stand-in run, the oldest rows it has, and the unpriced run, each larger than a page on either side of its cursor, beside another group and another city', async () => {
    for (const t of ['listings', 'properties']) {
      const group = t === 'listings' ? 'sale' : 'wanted';
      const { rows: [r] } = await db.query(
        `SELECT count(*) FILTER (WHERE offer_group = $5 AND posted_at = $2)::int AS run,
                count(*) FILTER (WHERE offer_group = $5 AND price IS NULL)::int AS unpriced,
                count(*) FILTER (WHERE offer_group <> $5 AND posted_at = $2)::int AS other_group,
                count(DISTINCT city_id) FILTER (WHERE offer_group = $5)::int AS cities,
                count(*) FILTER (WHERE offer_group = $5 AND posted_at = $2 AND id < $3::uuid)::int AS run_after,
                count(*) FILTER (WHERE offer_group = $5 AND city_id = $6 AND posted_at = $2 AND id < $3::uuid)::int AS city_after,
                count(*) FILTER (WHERE offer_group = $5 AND price IS NULL AND id < $4::uuid)::int AS unpriced_after,
                NOT EXISTS (SELECT 1 FROM ${t} WHERE posted_at < $2::timestamptz) AS run_is_oldest
           FROM ${t} WHERE owner_id = $1`, [seller, STAND_IN, cursor[t].run.id, cursor[t].unpriced.id, group, city.id]);
      assert.deepEqual([r.run, r.unpriced, r.other_group, r.cities, r.run_is_oldest], [2 * RUN, RUN, 2 * RUN, 2, true],
        `${t}: the fixture is not the shape this test reads`);
      assert.ok(r.run_after >= PAGE && r.city_after >= PAGE && r.unpriced_after >= PAGE,
        `${t}: fewer than a page after a cursor: ${JSON.stringify(r)}`);
    }
  });
});
