// منصة مقاولون — 0321: the property and listing boards' indexes break a tie in the direction the boards read it.
//
// G1, H1, the strips and the owners' lists order a timestamp or a price DESC and then the id DESC, and
// two runs of equal keys are certain: the unpriced (NULL) tail of every price sort, and the loader's one
// `now()` for every row with no readable date — the newest instant in the table. Inside a run an index
// whose id is ASCENDING cannot give the page its order, so the plan sorts the whole run. This holds the
// eighteen indexes as the catalogue states them, and then reads pages through CORE'S OWN functions, as
// the role that reads them, asserting that the page is read in order and no more.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { listListings, listingStrip, encodeCursor as listingCursor } from '../../core/src/listings.ts';
import { listProperties, encodeCursor as propertyCursor } from '../../core/src/properties.ts';
import { propertyStrip } from '../../core/src/property-related.ts';
import { myListings } from '../../core/src/listing-write.ts';
import { myProperties } from '../../core/src/property-write.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { seller: '+966552160312' };
// The run at the head: later than anything another test writes, as the loader's clock is later than
// every dated row it loads.
const HEAD = '2100-01-01T00:00:00+03:00';
const RUN = 60;     // rows at HEAD, and rows unpriced, per table
const PAGE = 16;    // G1 and H1 ask for one more than the fifteen they show
let db, app, seller, city;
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
  city = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0];
  // Per table, as the loader writes them: RUN priced rows at HEAD, and RUN unpriced rows on dates of their
  // own. Listings are `migrated` (the photo floor skips those) and properties `wanted` (no licence, no
  // photo floor): the index shape is what is under test.
  const SHAPE = `SELECT g, CASE WHEN g <= ${RUN} THEN '${HEAD}'::timestamptz
                                ELSE '2026-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => g) END AS at,
                        CASE WHEN g <= ${RUN} THEN 100 + g END::numeric AS price
                   FROM generate_series(1, ${2 * RUN}) g`;
  await etl(async () => {
    await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, is_active,
                             reviewed_at, migrated, posted_at, price, city_id, region_id)
       SELECT $1, 'tiebreak-l-' || $2 || '-' || s.g, 'عرض للاختبار ' || s.g, 'excavator', 'sale', 'sale',
              'approved', true, now(), true, s.at, s.price, $3, $4 FROM (${SHAPE}) s`,
      [seller, process.pid, city.id, city.region_id]);
    await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active,
                               reviewed_at, posted_at, price, city_id, region_id)
       SELECT $1, 'tiebreak-p-' || $2 || '-' || s.g, 'عقار مطلوب للاختبار ' || s.g, 'apartment', 'wantedBuy', 'wanted',
              'approved', true, now(), s.at, s.price, $3, $4 FROM (${SHAPE}) s`,
      [seller, process.pid, city.id, city.region_id]);
  });
  // A cursor in the middle of each run, minted as each board mints one: the key as text, and an id inside it.
  for (const t of ['listings', 'properties']) {
    const mid = async (where, key) => (await db.query(
      `SELECT ${key}::text AS k, id FROM ${t} WHERE owner_id = $1 AND ${where} ORDER BY id DESC OFFSET $2 LIMIT 1`,
      [seller, RUN / 2])).rows[0];
    cursor[t] = { head: await mid(`posted_at = '${HEAD}'`, 'posted_at'), unpriced: await mid('price IS NULL', 'price') };
  }
  await db.query('ANALYZE listings'); await db.query('ANALYZE properties');
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Run `call` through a connection that EXPLAINs each statement core issues, as the app login — a guest,
 *  or `who` signed in — and return the page-level plan of the first statement. Sequential AND bitmap scans
 *  are priced out: on a table this small the planner may take a bitmap and a top-N sort over any index
 *  (it did, on a rerun over the previous run's dead rows), and what this asks is whether an index CAN give
 *  the page its order. Where the planner's own choice was read is 0321's header, on 20,000 rows. */
async function planOf(call, who = null) {
  await app.query('BEGIN');
  try {
    if (who) await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await app.query('SET LOCAL enable_seqscan = off');
    await app.query('SET LOCAL enable_bitmapscan = off');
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
             index: scan?.['Index Name'], read: scan?.['Actual Rows'] };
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

  test('A PAGE IN A RUN, through core, is read in order — no sort, and only its own rows — on each board, sort and strip', async () => {
    const L = cursor.listings, P = cursor.properties;
    const cases = [
      ['H1 newest, first page', (q) => listListings(q, { offerGroup: 'sale' }), 'listings_board', PAGE],
      ['H1 newest, a page in the run', (q) => listListings(q, { offerGroup: 'sale', cursor: listingCursor('newest', L.head.k, L.head.id) }), 'listings_board', PAGE],
      ['H1 by city, a page in the run', (q) => listListings(q, { offerGroup: 'sale', city: city.id, cursor: listingCursor('newest', L.head.k, L.head.id) }), 'listings_board_city', PAGE],
      ['H1 dearest, in the unpriced', (q) => listListings(q, { offerGroup: 'sale', sort: 'priceDesc', cursor: listingCursor('priceDesc', null, L.unpriced.id) }), 'listings_board_price_desc', PAGE],
      ['H1 cheapest, in the unpriced', (q) => listListings(q, { offerGroup: 'sale', sort: 'priceAsc', cursor: listingCursor('priceAsc', null, L.unpriced.id) }), 'listings_board_price', PAGE],
      ['H2 the strip', (q) => listingStrip(q), 'listings_strip', 6],
      ['G1 newest, first page', (q) => listProperties(q, { offerGroup: 'wanted' }), 'properties_board', PAGE],
      ['G1 newest, a page in the run', (q) => listProperties(q, { offerGroup: 'wanted', cursor: propertyCursor('newest', P.head.k, P.head.id) }), 'properties_board', PAGE],
      ['G1 by city, a page in the run', (q) => listProperties(q, { offerGroup: 'wanted', city: city.id, cursor: propertyCursor('newest', P.head.k, P.head.id) }), 'properties_board_city', PAGE],
      ['G1 dearest, in the unpriced', (q) => listProperties(q, { offerGroup: 'wanted', sort: 'priceDesc', cursor: propertyCursor('priceDesc', null, P.unpriced.id) }), 'properties_board_price_desc', PAGE],
      ['G1 cheapest, in the unpriced', (q) => listProperties(q, { offerGroup: 'wanted', sort: 'priceAsc', cursor: propertyCursor('priceAsc', null, P.unpriced.id) }), 'properties_board_price', PAGE],
      ['G2 the strip', (q) => propertyStrip(q), 'properties_strip', 6],
    ];
    for (const [name, call, index, read] of cases) {
      const p = await planOf(call);
      assert.deepEqual(p.sorts, [], `${name}: the page is sorted, so the index cannot give it its order`);
      assert.equal(p.index, index, `${name}: read through another index`);
      assert.equal(p.read, read, `${name}: the scan read ${p.read} rows for a page of ${read}`);
    }
  });

  test('«إعلاناتي», as the seller: the newest fifty of a run larger than fifty, read in order from the owner index', async () => {
    for (const [name, call, index] of [['H9 myListings', myListings, 'listings_owner'], ['G12 myProperties', myProperties, 'properties_owner']]) {
      const p = await planOf((q) => call(q, 50), seller);
      assert.deepEqual(p.sorts, [], `${name}: the page is sorted`);
      assert.equal(p.index, index, `${name}: read through another index`);
      assert.equal(p.read, 50, `${name}: the scan read ${p.read} rows for a page of 50`);
    }
  });

  test('THE CONTROL: each table holds the run at the head and the unpriced run, each larger than a page on either side of its cursor', async () => {
    for (const t of ['listings', 'properties']) {
      const { rows: [r] } = await db.query(
        `SELECT count(*) FILTER (WHERE posted_at = $2)::int AS head, count(*) FILTER (WHERE price IS NULL)::int AS unpriced,
                count(*) FILTER (WHERE posted_at = $2 AND id < $3::uuid)::int AS head_after,
                count(*) FILTER (WHERE price IS NULL AND id < $4::uuid)::int AS unpriced_after,
                (SELECT max(posted_at) FROM ${t}) = $2::timestamptz AS head_is_newest
           FROM ${t} WHERE owner_id = $1`, [seller, HEAD, cursor[t].head.id, cursor[t].unpriced.id]);
      assert.deepEqual([r.head, r.unpriced, r.head_is_newest], [RUN, RUN, true], `${t}: the fixture is not the shape this test reads`);
      assert.ok(r.head_after >= PAGE && r.unpriced_after >= PAGE, `${t}: fewer than a page after a cursor: ${JSON.stringify(r)}`);
    }
  });
});
