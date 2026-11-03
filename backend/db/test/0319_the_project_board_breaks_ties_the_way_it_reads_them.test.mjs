// منصة مقاولون — 0319: the project board's indexes break a tie in the direction the board reads it.
//
// D1's two tabs and D9 order by a timestamp DESC, then the id DESC, and the loader gives every
// undated project one stand-in timestamp (`UNDATED_PHOTO_AT`). Inside that run an index whose id
// is ASCENDING cannot give the page its order: the plan sorts the whole run, page after page. This
// holds the five indexes as the catalogue states them, and then reads a page from the MIDDLE of a
// stand-in run AS THE ROLE THAT READS IT, asserting that nothing is sorted and that the scan reads
// the page and no more.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myRequests } from '../../core/src/request-write.ts';
import { encodeCursor } from '../../core/src/cursor.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { customer: '+966552160310' };
// The loader's stand-in for a project with no readable date (`load/contractors.mjs`).
const STAND_IN = '2000-01-01T00:00:00+03:00';
const RUN = 60;      // projects at the stand-in, per tab
const PAGE = 17;     // D1 asks for one more than it shows
let db, app, customerId, cityId, mineAt;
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
  customerId = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'عميل الاختبار', true) RETURNING id",
    [PH.customer])).rows[0].id;
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
  // RUN open and RUN closed projects, every one posted and published at the stand-in.
  await etl(() => db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, posted_at, published_at, reviewed_at)
     SELECT $1, 'tiebreak-' || $2 || '-' || s || '-' || g, 'مشروع للاختبار', s::request_status, $3,
            $4::timestamptz, $4::timestamptz, now()
       FROM unnest(ARRAY['open', 'closed']) s, generate_series(1, $5) g`,
    [customerId, process.pid, cityId, STAND_IN, RUN]));
  // A cursor in the middle of each run, as D1 mints one: the stand-in and an id inside it.
  for (const status of ['open', 'closed']) {
    cursor[status] = (await db.query(
      `SELECT id FROM requests WHERE customer_id = $1 AND status = $2::request_status ORDER BY id DESC OFFSET $3 LIMIT 1`,
      [customerId, status, RUN / 2])).rows[0].id;
  }
  // D9's cursor, near the head of the customer's own list, which is the whole run: the key as core mints it, as text.
  mineAt = (await db.query(
    `SELECT id, posted_at::text AS k FROM requests WHERE customer_id = $1 ORDER BY posted_at DESC, id DESC OFFSET 10 LIMIT 1`,
    [customerId])).rows[0];
  await db.query('ANALYZE requests');
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** EXPLAIN ANALYZE as the app login — as `who` or as a guest — sequential scans priced out. Sorts are priced
 *  out too, incremental ones included (0317's test has the measurement): on a fixture this size the ordered
 *  index and another index with a sort of a row or two tie, and what earlier files leave in the heap decides
 *  it. A sort priced out still appears where no index can give the order, which this file's control shows. */
/** The statement core issues, and its parameters: the first one it asks, read through a queryer that answers nothing. */
async function statementOf(call) {
  const asked = [];
  await call({ query: async (sql, params) => { asked.push([sql, params]); return { rows: [] }; } });
  return asked[0];
}

async function planOf(sql, params, who = null) {
  await app.query('BEGIN');
  try {
    if (who) await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await app.query('SET LOCAL enable_seqscan = off');
    await app.query('SET LOCAL enable_sort = off');
    await app.query('SET LOCAL enable_incremental_sort = off');
    const { rows } = await app.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, params);
    // The page's own nodes, as 0321's: a correlated subquery (D9's trades and photographs, aggregated in order per
    // row) sorts inside the row, not the page.
    const nodes = [];
    const walk = (n) => { nodes.push(n); (n.Plans ?? []).filter((c) => c['Parent Relationship'] !== 'SubPlan').forEach(walk); };
    walk(rows[0]['QUERY PLAN'][0].Plan);
    const scan = nodes.find((n) => n['Index Name'] !== undefined);
    return { sorts: nodes.filter((n) => /Sort/.test(n['Node Type'])).map((n) => n['Node Type']),
             index: scan?.['Index Name'], scanned: scan?.['Actual Rows'] };
  } finally { await app.query('ROLLBACK'); }
}

describe('0319 the project board breaks ties the way it reads them', () => {
  test('THE CATALOGUE: each index the board and «طلباتي» read ends in the id DESCENDING, after its timestamp DESCENDING, over the same rows as before', async () => {
    const { rows } = await db.query(`
      SELECT c.relname AS name,
             (SELECT array_agg(pg_get_indexdef(i.indexrelid, k, true)
                               || CASE WHEN (i.indoption[k - 1] & 1) = 1 THEN ' DESC' ELSE '' END ORDER BY k)
                FROM generate_series(1, i.indnkeyatts) k) AS cols,
             pg_get_expr(i.indpred, i.indrelid) AS pred
        FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname IN ('requests_board', 'requests_board_city', 'requests_board_closed',
                           'requests_board_closed_city', 'requests_customer')
       ORDER BY 1`);
    const OPEN = "((status = 'open'::request_status) AND (deleted_at IS NULL))";
    const SHOWN = "((status = ANY (ARRAY['closed'::request_status, 'inProgress'::request_status, 'completed'::request_status])) AND (deleted_at IS NULL))";
    assert.deepEqual(rows.map((r) => [r.name, r.cols, r.pred]), [
      ['requests_board', ['published_at DESC', 'id DESC'], OPEN],
      ['requests_board_city', ['city_id', 'published_at DESC', 'id DESC'], OPEN],
      ['requests_board_closed', ['published_at DESC', 'id DESC'], SHOWN],
      ['requests_board_closed_city', ['city_id', 'published_at DESC', 'id DESC'], SHOWN],
      ['requests_customer', ['customer_id', 'posted_at DESC', 'id DESC'], null],
    ]);
  });

  test('A PAGE FROM THE MIDDLE OF A STAND-IN RUN is read in order — no sort, and only its own rows — on both tabs, by city, and in «طلباتي»', async () => {
    const BLOCKS = 'NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = b.customer_id)';
    const CLOSED = "b.status IN ('closed', 'inProgress', 'completed')";
    const KEYSET = '(b.published_at, b.id) < ($1::timestamptz, $2::uuid)';
    const ORDER = `ORDER BY b.published_at DESC, b.id DESC LIMIT ${PAGE}`;
    const cases = [
      ['open board', `SELECT b.id FROM request_board b WHERE ${BLOCKS} AND ${KEYSET} ${ORDER}`, [STAND_IN, cursor.open], 'requests_board'],
      ['open board by city', `SELECT b.id FROM request_board b WHERE ${BLOCKS} AND b.city_id = $3 AND ${KEYSET} ${ORDER}`, [STAND_IN, cursor.open, cityId], 'requests_board_city'],
      ['closed tab', `SELECT b.id FROM request_shown b WHERE ${BLOCKS} AND ${CLOSED} AND ${KEYSET} ${ORDER}`, [STAND_IN, cursor.closed], 'requests_board_closed'],
      ['closed tab by city', `SELECT b.id FROM request_shown b WHERE ${BLOCKS} AND ${CLOSED} AND b.city_id = $3 AND ${KEYSET} ${ORDER}`, [STAND_IN, cursor.closed, cityId], 'requests_board_closed_city'],
    ];
    for (const [name, sql, params, index] of cases) {
      const p = await planOf(sql, params);
      assert.deepEqual(p.sorts, [], `${name}: the page is sorted, so the index cannot give it its order`);
      assert.equal(p.index, index, `${name}: read through another index`);
      assert.equal(p.scanned, PAGE, `${name}: the scan read ${p.scanned} rows for a page of ${PAGE}`);
    }
    // D9, as the customer, through core's own statement (MINE-CURSOR): the first page, and a page from inside the run
    // by D9's own cursor, each fifty and the one that says there is more, read in order from the owner index.
    for (const [name, opts] of [['first page', {}], ['a page in the run', { cursor: encodeCursor(null, mineAt.k, mineAt.id) }]]) {
      const mine = await planOf(...await statementOf((q) => myRequests(q, opts)), customerId);
      assert.deepEqual(mine.sorts, [], `«طلباتي», ${name}: the page is sorted`);
      assert.equal(mine.index, 'requests_customer', `«طلباتي», ${name}: read through another index`);
      assert.equal(mine.scanned, 51, `«طلباتي», ${name}: the scan read ${mine.scanned} rows for a page of 50`);
    }
  });

  test('THE CONTROL: a sort priced out still appears where no index can give the order, so an unsorted page is the index\'s doing', async () => {
    const p = await planOf('SELECT b.id FROM request_board b ORDER BY md5(b.id::text) LIMIT 17', []);
    assert.notDeepEqual(p.sorts, [], 'a page no index can order came back unsorted');
  });

  test('THE CONTROL: the fixture is one run at the stand-in, larger than a page on either side of each cursor', async () => {
    const { rows } = await db.query(
      `SELECT status::text AS s, count(*)::int AS n, count(DISTINCT published_at)::int AS at,
              count(*) FILTER (WHERE id < CASE status WHEN 'open' THEN $2::uuid ELSE $3::uuid END)::int AS after_cursor
         FROM requests WHERE customer_id = $1 GROUP BY status ORDER BY 1`,
      [customerId, cursor.open, cursor.closed]);
    assert.deepEqual(rows.map((r) => [r.s, r.n, r.at]), [['closed', RUN, 1], ['open', RUN, 1]]);
    for (const r of rows) assert.ok(r.after_cursor > PAGE, `${r.s}: only ${r.after_cursor} rows after the cursor`);
    // D9's cursor sits in the run, with more than a page of the customer's own after it.
    const { rows: [d9] } = await db.query(
      `SELECT count(*)::int AS n FROM requests WHERE customer_id = $1 AND (posted_at, id) < ($2::timestamptz, $3::uuid)`,
      [customerId, mineAt.k, mineAt.id]);
    assert.ok(new Date(mineAt.k).getTime() === new Date(STAND_IN).getTime() && d9.n > 51, `D9's cursor: ${mineAt.k}, ${d9.n} after it`);
  });
});
