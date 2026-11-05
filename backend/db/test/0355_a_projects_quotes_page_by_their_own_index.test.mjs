// منصة مقاولون — 0355: the quotes on a project are paged by an index in the order they are read (D11-PAGE).
//
// D11 (core's listQuotes) pages a project's quotes by its own keyset, `filed_at DESC, id DESC`, and the loader makes
// a run of equal times at its end: every undated quote at its stand-in, 1 January 2000 (LB-3b). The only index that
// led with the project, `applications_for_request` (0040), has `status` second, so it cannot give the page its order,
// and every page sorted every quote on the project. This holds the index as the catalogue states it, then reads
// pages through CORE'S OWN listQuotes, as the app login holding the project's customer, asserting that the page is
// read in order and no more — 0325's instrument, for D11.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { listQuotes } from '../../core/src/application-read.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const CUSTOMER = '+96650000' + String(7380 + 1);
const TAG = 'tb355-';
// The loader's own stand-in for an undated quote, earlier than every dated quote it loads.
const STAND_IN = UNDATED_PHOTO_AT;
const RUN = 120, DATED = 60;
let db, app, customer, project, mid;

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => etl(async () => {
  await db.query('DELETE FROM applications WHERE request_id IN (SELECT id FROM requests WHERE slug LIKE $1)', [`${TAG}%`]);
  await db.query('DELETE FROM requests WHERE slug LIKE $1', [`${TAG}%`]);
  await db.query('DELETE FROM accounts WHERE phone = $1 OR legacy_phone LIKE $2', [CUSTOMER, `${TAG}%`]);
});

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  await etl(async () => {
    customer = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'عميل الاختبار', true) RETURNING id",
      [CUSTOMER])).rows[0].id;
    project = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
      VALUES ($1, $2, 'مشروع للاختبار', 'open', now(), now()) RETURNING id`, [customer, `${TAG}p`])).rows[0].id;
    // As the loader writes them: one quote a contractor, RUN of them at the STAND_IN and DATED on dates of their own.
    await db.query(`INSERT INTO accounts (legacy_phone, name, is_canary)
      SELECT $1 || g, 'مقاول الاختبار ' || g, false FROM generate_series(1, ${RUN + DATED}) g`, [`${TAG}c`]);
    await db.query(
      `INSERT INTO applications (request_id, contractor_id, message, price, status, filed_at)
       SELECT $1, c.id, 'عرض', 1000, 'pending',
              CASE WHEN c.n <= ${RUN} THEN '${STAND_IN}'::timestamptz
                   ELSE '2026-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => c.n::int) END
         FROM (SELECT id, row_number() OVER (ORDER BY legacy_phone) AS n FROM accounts WHERE legacy_phone LIKE $2) c`,
      [project, `${TAG}c%`]);
  });
  // A cursor in the middle of the run, minted as D11 mints one: the key as text, and an id inside it.
  mid = (await db.query(`SELECT filed_at::text AS k, id FROM applications WHERE request_id = $1 AND filed_at = '${STAND_IN}'
                          ORDER BY id DESC OFFSET $2 LIMIT 1`, [project, RUN / 2])).rows[0];
  await db.query('ANALYZE applications');
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Run listQuotes through a connection that answers each statement for real and EXPLAINs D11's own, as the app login
 *  holding the project's customer, and return D11's page-level plan. Sequential and bitmap scans, and sorts, are
 *  priced out, for 0321's and 0325's reasons: the question is whether an index CAN give the page its order. A
 *  correlated subquery (a quote's own stages and rounds) sorts inside its row, not the page, and is not walked. */
async function planOf(cursor) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [customer]);
    for (const off of ['enable_seqscan', 'enable_bitmapscan', 'enable_sort', 'enable_incremental_sort']) await app.query(`SET LOCAL ${off} = off`);
    let plan = null;
    const page = await listQuotes({ query: async (sql, params) => {
      if (/ORDER BY a\.filed_at DESC, a\.id DESC/.test(sql)) {
        plan = (await app.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan;
      }
      return app.query(sql, params);
    } }, project, { cursor });
    assert.ok(plan, 'D11\'s query was never issued');
    const nodes = [];
    const walk = (n) => { nodes.push(n); (n.Plans ?? []).filter((c) => c['Parent Relationship'] !== 'SubPlan').forEach(walk); };
    walk(plan);
    const scan = nodes.find((n) => n['Index Name'] !== undefined && n['Relation Name'] === 'applications');
    return { items: page.items.length, sorts: nodes.filter((n) => /Sort/.test(n['Node Type'])).map((n) => n['Node Type']),
             index: scan?.['Index Name'], read: scan?.['Actual Rows'] };
  } finally { await app.query('ROLLBACK'); }
}

describe('0355 a project\'s quotes page by their own index', () => {
  test('THE CATALOGUE: the project, then the time DESCENDING, then the id DESCENDING, over every quote', async () => {
    const { rows } = await db.query(`
      SELECT c.relname AS name,
             (SELECT array_agg(pg_get_indexdef(i.indexrelid, k, true)
                               || CASE WHEN (i.indoption[k - 1] & 1) = 1 THEN ' DESC' ELSE '' END ORDER BY k)
                FROM generate_series(1, i.indnkeyatts) k) AS cols,
             pg_get_expr(i.indpred, i.indrelid) AS pred
        FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname = ANY($1) ORDER BY 1`, [['applications_by_request', 'applications_for_request']]);
    assert.deepEqual(rows.map((r) => [r.name, r.cols, r.pred]), [
      ['applications_by_request', ['request_id', 'filed_at DESC', 'id DESC'], null],
      // Kept, for the rivals' rejection and the projects' notices, which read it by status.
      ['applications_for_request', ['request_id', 'status', 'filed_at DESC', 'id'], null],
    ]);
  });

  test('A PAGE, through core, is read in order — no sort, and only its own rows — first and inside the stand-in run', async () => {
    for (const [name, cursor] of [['D11 first page', null], ['D11 a page in the stand-in run', encodeCursor('D11', mid.k, mid.id)]]) {
      const p = await planOf(cursor);
      assert.equal(p.items, 50, `${name}: CONTROL, a full page`);
      assert.deepEqual(p.sorts, [], `${name}: the page is sorted, so the index cannot give it its order`);
      assert.equal(p.index, 'applications_by_request', `${name}: read through another index`);
      assert.equal(p.read, 51, `${name}: the scan read ${p.read} rows for a page of fifty and its one more`);
    }
  });

  test('THE CONTROL: a sort priced out still appears where no index can give the order, so an unsorted page is the index\'s doing', async () => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [customer]);
      for (const off of ['enable_seqscan', 'enable_bitmapscan', 'enable_sort', 'enable_incremental_sort']) await app.query(`SET LOCAL ${off} = off`);
      const plan = (await app.query(`EXPLAIN (FORMAT JSON) SELECT a.id FROM applications a WHERE a.request_id = $1
        ORDER BY md5(a.id::text) LIMIT 51`, [project])).rows[0]['QUERY PLAN'][0].Plan;
      const sorts = [];
      const walk = (n) => { if (/Sort/.test(n['Node Type'])) sorts.push(n['Node Type']); (n.Plans ?? []).forEach(walk); };
      walk(plan);
      assert.notDeepEqual(sorts, [], 'a page no index can order came back unsorted');
    } finally { await app.query('ROLLBACK'); }
  });

  test('THE CONTROL: the run is larger than a page on either side of its cursor', async () => {
    const { rows: [c] } = await db.query(`SELECT count(*)::int AS run,
        count(*) FILTER (WHERE id < $2)::int AS after FROM applications WHERE request_id = $1 AND filed_at = '${STAND_IN}'`,
      [project, mid.id]);
    assert.equal(c.run, RUN);
    assert.ok(c.after > 51 && RUN - c.after > 51, `the run's ${c.after} after the cursor and ${RUN - c.after} before it`);
  });
});
