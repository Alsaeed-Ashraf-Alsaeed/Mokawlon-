// منصة مقاولون — 0327: a moderator's list offers only the statuses an index serves.
//
// O2 offers resolved and dismissed beside pending, and P4 verified and rejected, newest first and keyset-paged.
// 0326 indexed only the pending rows, and P4's two decided statuses shared one index in `decided_at` order, so
// the first page of resolved or dismissed reports read every report, and a later page every report past its
// cursor, and sorted them; and a page of the rarer decided status read past every decision of the other (rev,
// IX-1d). Each status now has its own partial index: under row security an enum's `=` is not leakproof, so the
// status can prove an index's predicate but can never be its key's condition. This holds the indexes as the
// catalogue states them, then reads each view through CORE'S OWN function, as an elevated moderator on the app
// login, asserting that the page is read in order, through its status's own index, and no more. The advert and
// project queues' refusal of every status but pending is the API's to test (backend/api, the four queue routes).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { reportQueue } from '../../core/src/reports-admin.ts';
import { verificationQueue } from '../../core/src/verification-admin.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// The accounts are told apart by a legacy tag, not a phone.
const TAG = 'ix1e-0327-';
// Later than anything another test writes, so each list's first page is this test's own rows.
const RUN_AT = '2101-06-01T00:00:00+03:00';
const DATED = '2101-07-01T00:00:00+03:00';
const STAND_IN = UNDATED_PHOTO_AT;
// The majority status: RUN rows at one instant, so a page inside a run of equal times is read too, and RUN more
// on times of their own, newer. The minority status: FEW rows on times interleaved with the majority's, more
// than a page, as a history where one outcome is rare. Sizes as 0326's, for its reason: a plan chosen over a
// hundred rows says nothing.
const RUN = 600, FEW = 60;
let db, app, moderator, session;
const cursor = {};

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await etl(async () => {
    await db.query(`DELETE FROM reports WHERE reporter_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE $1)`, [`${TAG}%`]);
    await db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  await etl(async () => {
    const account = async (tag) => (await db.query(
      "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'حساب الاختبار', true) RETURNING id", [TAG + tag])).rows[0].id;
    moderator = await account('moderator');
    const reporter = await account('reporter');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
    session = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
      [moderator, Buffer.from(`${TAG}session`)])).rows[0].id;
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [moderator, session]);
    // An account per row: each verification request is one contractor's, and each report is about a different
    // person, for one of the reasons a report gives.
    await db.query(
      `INSERT INTO accounts (legacy_phone, name, is_canary) SELECT '${TAG}v-' || g, 'حساب للاختبار', true
         FROM generate_series(1, ${2 * RUN + FEW}) g`);
    // g 1..RUN: the majority at one instant; RUN+1..2*RUN: the majority, newer, a minute apart; the last FEW:
    // the minority, every ninth minute among them, stopping an hour short of the newest, so a page of it read
    // through one index over both statuses starts behind the majority's newest rows.
    const shape = (run) => `CASE WHEN g <= ${RUN} THEN '${run}'::timestamptz
                                 WHEN g <= ${2 * RUN} THEN '${DATED}'::timestamptz + make_interval(mins => g)
                                 ELSE '${DATED}'::timestamptz + make_interval(mins => ${RUN} + (g - ${2 * RUN}) * 9, secs => 30) END`;
    await db.query(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, status, filed_at, resolved_at, resolved_by)
       SELECT $1, a.id, 'profile',
              (ARRAY['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'other'])[1 + g % 6]::report_reason,
              (CASE WHEN g <= ${2 * RUN} THEN 'resolved' ELSE 'dismissed' END)::report_status,
              ${shape(RUN_AT)}, ${shape(RUN_AT)} + interval '1 day', $2
         FROM generate_series(1, ${2 * RUN + FEW}) g JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, [reporter, moderator]);
    await db.query(
      `INSERT INTO verification_requests (account_id, document, document_number, status, submitted_at, decided_at, decided_by)
       SELECT a.id, 'commercialRegistration', lpad(g::text, 10, '7'),
              (CASE WHEN g <= ${2 * RUN} THEN 'verified' ELSE 'rejected' END)::verification_status,
              ${shape(STAND_IN)} - interval '1 day', ${shape(STAND_IN)}, $1
         FROM generate_series(1, ${2 * RUN + FEW}) g JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, [moderator]);
  });
  // A cursor in the middle of each run, minted as each list mints one: the key as text, and an id inside it. Another
  // test's rows may sit at the stand-in too, so the verification run is told by this test's own accounts.
  cursor.report = (await db.query(
    `SELECT filed_at::text AS k, id FROM reports WHERE status = 'resolved' AND filed_at = '${RUN_AT}'
        AND reporter_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%')
      ORDER BY id DESC OFFSET $1 LIMIT 1`, [RUN / 2])).rows[0];
  cursor.verification = (await db.query(
    `SELECT decided_at::text AS k, account_id AS id FROM verification_requests WHERE status = 'verified' AND decided_at = '${STAND_IN}'
        AND account_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}v-%')
      ORDER BY account_id DESC OFFSET $1 LIMIT 1`, [RUN / 2])).rows[0];
  for (const t of ['accounts', 'reports', 'verification_requests']) await db.query(`ANALYZE ${t}`);
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Run `call` as the elevated moderator on the app login, EXPLAINing the first statement that reads `table`
 *  (`target`); every other statement runs for real. Sequential and bitmap scans are priced out, for 0321's
 *  reason: the question is whether an index CAN give the page its order. What runs inside a row (a SubPlan, an
 *  InitPlan: the accounts policy) is not the page, and is not walked. 0326's helper, as it is there. Sorts are
 *  priced out too, incremental ones included (0317's test has the measurement): on a fixture this size the
 *  ordered index and another index with a sort of a row or two tie, and what earlier files leave in the heap
 *  decides it. A sort priced out still appears where no index can give the order, which this file's control
 *  shows. */
async function planOf(call, table, target) {
  await app.query('BEGIN');
  try {
    await app.query(
      "SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [moderator, session]);
    assert.equal((await app.query('SELECT app_is_moderator() AS v')).rows[0].v, true, 'CONTROL: the plan is read as an elevated moderator');
    await app.query('SET LOCAL enable_seqscan = off');
    await app.query('SET LOCAL enable_bitmapscan = off');
    await app.query('SET LOCAL enable_sort = off');
    await app.query('SET LOCAL enable_incremental_sort = off');
    const plans = [];
    await call({ query: async (sql, params) => {
      if (!plans.length && target.test(sql)) {
        plans.push((await app.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan);
        return { rows: [] };
      }
      return app.query(sql, params);
    } });
    assert.equal(plans.length, 1, `no statement read ${table}`);
    const nodes = [];
    const walk = (n) => { nodes.push(n); (n.Plans ?? []).filter((c) => !['SubPlan', 'InitPlan'].includes(c['Parent Relationship'])).forEach(walk); };
    walk(plans[0]);
    const scan = nodes.find((n) => n['Relation Name'] === table && /Scan/.test(n['Node Type']));
    return { sorts: nodes.filter((n) => /Sort/.test(n['Node Type'])).map((n) => n['Node Type']),
             index: scan?.['Index Name'],
             // What the scan read, including rows a filter then threw away: one index over both decided
             // statuses serves either in order, by reading every row of the other between them.
             read: scan && (scan['Actual Rows'] + (scan['Rows Removed by Filter'] ?? 0)) * (scan['Actual Loops'] ?? 1) };
  } finally { await app.query('ROLLBACK'); }
}

describe('0327 a moderator\'s list offers only what an index serves', () => {
  test('THE CATALOGUE: an index for each decided status, in its reader\'s order, and P4\'s shared one gone', async () => {
    const { rows } = await db.query(`
      SELECT c.relname AS name,
             (SELECT array_agg(pg_get_indexdef(i.indexrelid, k, true)
                               || CASE WHEN (i.indoption[k - 1] & 1) = 1 THEN ' DESC' ELSE '' END ORDER BY k)
                FROM generate_series(1, i.indnkeyatts) k) AS cols,
             pg_get_expr(i.indpred, i.indrelid) AS pred
        FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname = ANY($1) ORDER BY 1`,
    [['reports_dismissed', 'reports_resolved', 'verification_decided', 'verification_rejected', 'verification_verified']]);
    assert.deepEqual(rows.map((r) => [r.name, r.cols, r.pred]), [
      ['reports_dismissed', ['filed_at DESC', 'id DESC'], "(status = 'dismissed'::report_status)"],
      ['reports_resolved', ['filed_at DESC', 'id DESC'], "(status = 'resolved'::report_status)"],
      ['verification_rejected', ['decided_at DESC', 'account_id DESC'], "(status = 'rejected'::verification_status)"],
      ['verification_verified', ['decided_at DESC', 'account_id DESC'], "(status = 'verified'::verification_status)"],
    ]);
  });

  test('A PAGE OF EACH STATUS, through core, as an elevated moderator, is read in order — no sort, and only its own rows', async () => {
    const C = (c) => encodeCursor(null, c.k, c.id);
    const cases = [
      ['O2 resolved, first page', (q) => reportQueue(q, { status: 'resolved' }), 'reports', /FROM reports r\b/, 'reports_resolved'],
      ['O2 resolved, a page in the run', (q) => reportQueue(q, { status: 'resolved', cursor: C(cursor.report) }),
        'reports', /FROM reports r\b/, 'reports_resolved'],
      ['O2 dismissed, first page', (q) => reportQueue(q, { status: 'dismissed' }), 'reports', /FROM reports r\b/, 'reports_dismissed'],
      ['P4 verified, first page', (q) => verificationQueue(q, { status: 'verified' }),
        'verification_requests', /FROM verification_queue q\b/, 'verification_verified'],
      ['P4 verified, a page in the stand-in run', (q) => verificationQueue(q, { status: 'verified', cursor: C(cursor.verification) }),
        'verification_requests', /FROM verification_queue q\b/, 'verification_verified'],
      ['P4 rejected, first page', (q) => verificationQueue(q, { status: 'rejected' }),
        'verification_requests', /FROM verification_queue q\b/, 'verification_rejected'],
    ];
    // Every case is read and reported, so a defect in one view is named by its own case rather than hidden
    // behind the first that failed. A page is 20 rows; the scan reads one more, to know there is a next page.
    const failures = [];
    for (const [name, call, table, target, index] of cases) {
      const p = await planOf(call, table, target);
      if (p.sorts.length) failures.push(`${name}: the page is sorted (${p.sorts.join(', ')}), so the index cannot give it its order`);
      if (p.index !== index) failures.push(`${name}: read through ${p.index ?? 'no index'}, not ${index}`);
      if (p.read !== 21) failures.push(`${name}: the scan read ${p.read} rows for a page of 21`);
    }
    assert.deepEqual(failures, []);
  });

  test('THE CONTROL: a sort priced out still appears where no index can give the order, so an unsorted page is the index\'s doing', async () => {
    const p = await planOf((q) => q.query('SELECT r.id FROM reports r ORDER BY md5(r.id::text) LIMIT 21'), 'reports', /FROM reports r\b/);
    assert.notDeepEqual(p.sorts, [], 'a page no index can order came back unsorted');
  });

  test('THE CONTROL: each run is longer than a page on either side of its cursor, and each rare status longer than one page', async () => {
    const mine = `IN (SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%')`;
    const { rows: [c] } = await db.query(
      `SELECT (SELECT count(*)::int FROM reports WHERE reporter_id ${mine} AND status = 'resolved' AND filed_at = '${RUN_AT}') AS resolved_run,
              (SELECT count(*)::int FROM reports WHERE reporter_id ${mine} AND status = 'resolved') AS resolved,
              (SELECT count(*)::int FROM reports WHERE reporter_id ${mine} AND status = 'dismissed') AS dismissed,
              (SELECT count(*)::int FROM verification_requests WHERE account_id ${mine} AND status = 'verified' AND decided_at = '${STAND_IN}') AS verified_run,
              (SELECT count(*)::int FROM verification_requests WHERE account_id ${mine} AND status = 'verified') AS verified,
              (SELECT count(*)::int FROM verification_requests WHERE account_id ${mine} AND status = 'rejected') AS rejected`);
    assert.deepEqual(c, { resolved_run: RUN, resolved: 2 * RUN, dismissed: FEW, verified_run: RUN, verified: 2 * RUN, rejected: FEW });
    // The rare status sits among the common one, so one index over both would read past the common rows to
    // reach it: the newest rejected decision is older than the newest verified ones.
    const { rows: [o] } = await db.query(
      `SELECT count(*) FILTER (WHERE status = 'verified' AND decided_at > (SELECT max(decided_at) FROM verification_requests
                                                                           WHERE account_id ${mine} AND status = 'rejected'))::int AS newer
         FROM verification_requests WHERE account_id ${mine}`);
    assert.ok(o.newer > 21, `more than a page of verified decisions is newer than every rejected one: ${o.newer}`);
  });
});
