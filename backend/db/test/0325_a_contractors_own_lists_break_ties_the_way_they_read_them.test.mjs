// منصة مقاولون — 0325: a contractor's own quotes and a contractor's reviews break a tie the way they are read.
//
// D19 (`myOffers`) orders `filed_at DESC, id DESC` and C3 (`contractorReviews`) `written_at DESC, id DESC`,
// and the loader makes a run of equal times in each, at the same end: every undated quote and every undated
// review at its stand-in, 1 January 2000, the end of D19 and of C3 (LB-3b, LB-5). 0325's header puts the
// reviews' run at the head of C3, at the load's `now()`, which LB-5 made untrue; backend/db/README.md
// carries the correction (rev, IX-1c). Inside a run an index whose id is ASCENDING cannot give the page its order,
// so the plan sorts the whole run (0321, on the boards). This holds the three indexes as the catalogue states them,
// then reads pages through CORE'S OWN functions, as the role that reads them, asserting that the page is
// read in order and no more.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myOffers } from '../../core/src/application-read.ts';
import { contractorReviews } from '../../core/src/contractor-reviews.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { contractor: '+966552160317', customer: '+966552160318', rater: '+966552160319' };
// Both runs at the loader's own stand-in, for an undated quote and an undated review, earlier than every dated
// row it loads.
const STAND_IN = UNDATED_PHOTO_AT;
const RUN = 60;
let db, app, contractor;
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
  await etl(async () => {
    const ids = {};
    for (const [k, phone] of Object.entries(PH)) {
      ids[k] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'حساب الاختبار', true) RETURNING id",
        [phone])).rows[0].id;
    }
    contractor = ids.contractor;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
    // As the loader writes them. The quotes: RUN pending and RUN approved at the STAND_IN, RUN pending on
    // dates of their own, each on its own project. The reviews: RUN at the STAND_IN and RUN on dates of their
    // own after it, legacy ones, which need no engagement.
    await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at)
       SELECT $1, 'tiebreak-q-' || $2 || '-' || g, 'مشروع للاختبار ' || g, 'open', now(), now()
         FROM generate_series(1, ${3 * RUN}) g`, [ids.customer, process.pid]);
    await db.query(
      `INSERT INTO applications (request_id, contractor_id, filed_at, status, decided_at)
       SELECT r.id, $1, s.at, s.status::application_status, CASE WHEN s.status = 'approved' THEN s.at END
         FROM (SELECT g, CASE WHEN g <= ${2 * RUN} THEN '${STAND_IN}'::timestamptz
                              ELSE '2026-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => g) END AS at,
                      CASE WHEN g > ${RUN} AND g <= ${2 * RUN} THEN 'approved' ELSE 'pending' END AS status
                 FROM generate_series(1, ${3 * RUN}) g) s
         JOIN requests r ON r.slug = 'tiebreak-q-' || $2 || '-' || s.g`, [contractor, process.pid]);
    await db.query(
      `INSERT INTO reviews (subject_id, rater_id, legacy, rate, written_at, legacy_key)
       SELECT $1, $2, true, 1 + g % 5,
              CASE WHEN g <= ${RUN} THEN '${STAND_IN}'::timestamptz
                   ELSE '2026-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => g) END,
              'tiebreak-' || $3 || '-' || g
         FROM generate_series(1, ${2 * RUN}) g`, [contractor, ids.rater, process.pid]);
  });
  // A cursor in the middle of each run, minted as each list mints one: the key as text, and an id inside it.
  const mid = async (sql) => (await db.query(sql, [contractor, RUN / 2])).rows[0];
  cursor.quote = await mid(`SELECT filed_at::text AS k, id FROM applications WHERE contractor_id = $1 AND filed_at = '${STAND_IN}'
                             ORDER BY id DESC OFFSET $2 LIMIT 1`);
  cursor.approved = await mid(`SELECT filed_at::text AS k, id FROM applications WHERE contractor_id = $1 AND status = 'approved'
                                AND filed_at = '${STAND_IN}' ORDER BY id DESC OFFSET $2 LIMIT 1`);
  cursor.review = await mid(`SELECT written_at::text AS k, id FROM reviews WHERE subject_id = $1 AND written_at = '${STAND_IN}'
                              ORDER BY id DESC OFFSET $2 LIMIT 1`);
  await db.query('ANALYZE applications'); await db.query('ANALYZE reviews');
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Run `call` through a connection that EXPLAINs each statement core issues, as the app login — a guest, or
 *  `who` signed in — and return the page-level plan of the first statement. Sequential and bitmap scans are
 *  priced out, for 0321's reason: the question is whether an index CAN give the page its order. A correlated
 *  subquery (a quote's own rounds) sorts inside its row, not the page, and is not walked. Sorts are priced out
 *  too, incremental ones included (0317's test has the measurement): on a fixture this size the ordered index
 *  and another index with a sort of a row or two tie, and what earlier files leave in the heap decides it. A
 *  sort priced out still appears where no index can give the order, which this file's control shows. */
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
    const nodes = [];
    const walk = (n) => { nodes.push(n); (n.Plans ?? []).filter((c) => c['Parent Relationship'] !== 'SubPlan').forEach(walk); };
    walk(plans[0]);
    const scan = nodes.find((n) => n['Index Name'] !== undefined);
    return { sorts: nodes.filter((n) => /Sort/.test(n['Node Type'])).map((n) => n['Node Type']),
             index: scan?.['Index Name'], read: scan?.['Actual Rows'] };
  } finally { await app.query('ROLLBACK'); }
}

describe('0325 a contractor\'s own lists break ties the way they read them', () => {
  test('THE CATALOGUE: each of the three ends in the id DESCENDING, after its key, over the same rows as before', async () => {
    const { rows } = await db.query(`
      SELECT c.relname AS name,
             (SELECT array_agg(pg_get_indexdef(i.indexrelid, k, true)
                               || CASE WHEN (i.indoption[k - 1] & 1) = 1 THEN ' DESC' ELSE '' END ORDER BY k)
                FROM generate_series(1, i.indnkeyatts) k) AS cols,
             pg_get_expr(i.indpred, i.indrelid) AS pred
        FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname = ANY($1) ORDER BY 1`, [['applications_mine', 'applications_mine_approved', 'reviews_subject']]);
    assert.deepEqual(rows.map((r) => [r.name, r.cols, r.pred]), [
      ['applications_mine', ['contractor_id', 'filed_at DESC', 'id DESC'], null],
      ['applications_mine_approved', ['contractor_id', 'filed_at DESC', 'id DESC'], "(status = 'approved'::application_status)"],
      ['reviews_subject', ['subject_id', 'written_at DESC', 'id DESC'], '(deleted_at IS NULL)'],
    ]);
  });

  test('A PAGE IN A RUN, through core, is read in order — no sort, and only its own rows — for D19 and C3', async () => {
    const cases = [
      ['D19 my offers, first page', (q) => myOffers(q, {}), contractor, 'applications_mine', 21],
      ['D19 my offers, a page in the stand-in run', (q) => myOffers(q, { cursor: encodeCursor('filed', cursor.quote.k, cursor.quote.id) }),
        contractor, 'applications_mine', 21],
      ['D19 my offers approved, a page in the stand-in run',
        (q) => myOffers(q, { status: 'approved', cursor: encodeCursor('filed', cursor.approved.k, cursor.approved.id) }),
        contractor, 'applications_mine_approved', 21],
      ['C3 reviews, first page', (q) => contractorReviews(q, contractor, {}), null, 'reviews_subject', 16],
      ['C3 reviews, a page in the stand-in run', (q) => contractorReviews(q, contractor, { cursor: encodeCursor('newest', cursor.review.k, cursor.review.id) }),
        null, 'reviews_subject', 16],
    ];
    for (const [name, call, who, index, read] of cases) {
      const p = await planOf(call, who);
      assert.deepEqual(p.sorts, [], `${name}: the page is sorted, so the index cannot give it its order`);
      assert.equal(p.index, index, `${name}: read through another index`);
      assert.equal(p.read, read, `${name}: the scan read ${p.read} rows for a page of ${read}`);
    }
  });

  test('THE CONTROL: a sort priced out still appears where no index can give the order, so an unsorted page is the index\'s doing', async () => {
    const p = await planOf((q) => q.query('SELECT r.id FROM reviews r ORDER BY md5(r.id::text) LIMIT 16'));
    assert.notDeepEqual(p.sorts, [], 'a page no index can order came back unsorted');
  });

  test('THE CONTROL: each run is larger than a page on either side of its cursor', async () => {
    const { rows: [c] } = await db.query(
      `SELECT (SELECT count(*)::int FROM applications WHERE contractor_id = $1 AND filed_at = '${STAND_IN}') AS quotes,
              (SELECT count(*)::int FROM applications WHERE contractor_id = $1 AND status = 'approved' AND filed_at = '${STAND_IN}') AS approved,
              (SELECT count(*)::int FROM reviews WHERE subject_id = $1 AND written_at = '${STAND_IN}') AS reviews`, [contractor]);
    assert.deepEqual(c, { quotes: 2 * RUN, approved: RUN, reviews: RUN });
  });
});
