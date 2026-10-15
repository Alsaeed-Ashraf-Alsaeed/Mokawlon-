// منصة مقاولون — 0326: the moderators' queues read a page, not every row before it.
//
// O2, Q7 and P4 order newest first with the tiebreak DESCENDING, and their indexes held it ascending, so a
// page inside a run of equal times sorted the run. The loader makes each run at its stand-in, 1 January 2000,
// the end of its queue: undated reports and complaints since LB-5, and decided verification requests with
// neither time since LB-2a (IX-1d, applying rev's IX-1c finding). 0326's header puts the reports' and the
// complaints' runs at the head, at the load's `now()`, which LB-5 made untrue; backend/db/README.md carries
// the correction. G13, H10 and I10 order the pending queue by `updated_at,
// id`, and their indexes were on `posted_at`, so the planner read every pending row. This holds the indexes
// as the catalogue states them, then reads each queue through CORE'S OWN function, as an elevated moderator
// on the app login, asserting that the page is read in order, through the named index, and no more.
// 0327 replaced P4's decided index with one per status, so P4's case here reads `verification_rejected`, and
// 0327's test holds that catalogue.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { reportQueue } from '../../core/src/reports-admin.ts';
import { complaintQueue } from '../../core/src/complaints-admin.ts';
import { verificationQueue } from '../../core/src/verification-admin.ts';
import { propertyQueue } from '../../core/src/property-write.ts';
import { listingQueue } from '../../core/src/listing-write.ts';
import { adQueue } from '../../core/src/ad-write.ts';
import { requestQueue } from '../../core/src/request-admin.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// The accounts are told apart by a legacy tag, not a phone. The complainants' numbers are built, never
// typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const TAG = 'ix1d-0326-';
const YEAR = 2100;   // a register year no other test writes
// Every run at the loader's own stand-in, earlier than every dated row it loads: an undated report's and an
// undated complaint's (LB-5), and a decided verification request's with neither a decision time nor a
// submission time (LB-2a).
const STAND_IN = UNDATED_PHOTO_AT;
// Large enough that the plan is the one a real register gets. At 60 rows the in-run page cost the same
// through any index the planner could skip-scan (PG 18) with the keyset as its condition, and it took one
// of those and sorted, run to run: a plan chosen over a hundred rows says nothing.
const RUN = 600;
// The register is longer, because the open queue pages through its open complaints alone, and they are few:
// one in twenty, as in a register that has run for a while, so the run holds a hundred. At one in four, the
// partial index, bloated by earlier runs in the same database, priced above the full one, and the planner
// read three closed complaints for every open one (IX-1d's own mutant run, measured on the planner's inputs).
const COMPLAINT_RUN = 2000, OPEN_EVERY = 20;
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
    await db.query('DELETE FROM complaints WHERE reg_year = $1', [YEAR]);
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
    const reporter = await account('reporter'), owner = await account('owner');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
    session = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
      [moderator, Buffer.from(`${TAG}session`)])).rows[0].id;
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [moderator, session]);
    // As the loader leaves them: reports' and decisions' RUN rows at the STAND_IN, and RUN more on times of
    // their own after it.
    const at = `CASE WHEN g <= ${RUN} THEN '${STAND_IN}'::timestamptz
                     ELSE '2099-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => g) END`;
    // A contractor per row: each verification request is one contractor's, and each report is about a
    // different person, for one of the reasons a report gives, as reports are, and each complaint is a
    // different complainant's. All of them about one account, for one reason or from one number made PG
    // 18's skip scan of an index whose leading column then had one value (`reports_against`,
    // `reports_reason`, `complaints_by_phone`) look cheaper than the queue at this size.
    await db.query(
      `INSERT INTO accounts (legacy_phone, name, is_canary) SELECT '${TAG}v-' || g, 'متحقق للاختبار', true
         FROM generate_series(1, ${2 * RUN}) g`);
    await db.query(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, status, filed_at)
       SELECT $1, a.id, 'profile',
              (ARRAY['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'other'])[1 + g % 6]::report_reason,
              'pending', ${at}
         FROM generate_series(1, ${2 * RUN}) g JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, [reporter]);
    // A register as it stands: one complaint in OPEN_EVERY still open, the rest closed three days after they
    // were filed. With every complaint open, the full index served the open queue at the partial one's cost,
    // and the planner took either, run to run, so the open queue's own index went untested.
    const atC = `CASE WHEN g <= ${COMPLAINT_RUN} THEN '${STAND_IN}'::timestamptz
                      ELSE '2099-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => g) END`;
    await db.query(
      `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details, due_at,
                               source_digest, registered_at, status, closed_at)
       SELECT ${YEAR}, g, 'مشتكٍ للاختبار', '+9665' || lpad((3000 + g)::text, 8, '0'), 'ad', 'شكوى للاختبار رقم ' || g,
              'تفاصيل الشكوى المقدمة للاختبار رقم ' || g, ${atC} + interval '14 days', sha256(convert_to('${TAG}' || g, 'UTF8')),
              ${atC}, s.status, CASE WHEN s.open THEN NULL ELSE ${atC} + interval '3 days' END
         FROM generate_series(1, ${2 * COMPLAINT_RUN}) g,
              LATERAL (SELECT g % ${OPEN_EVERY} = 0 AS open,
                              (CASE WHEN g % ${OPEN_EVERY} = 0
                                    THEN (ARRAY['received', 'inReview', 'awaitingComplainant', 'appealed'])[1 + (g / ${OPEN_EVERY}) % 4]
                                    ELSE (ARRAY['resolved', 'rejected', 'withdrawn'])[1 + g % 3] END)::complaint_status AS status) s`);
    await db.query(
      `INSERT INTO verification_requests (account_id, document, document_number, status, submitted_at, decided_at, decided_by)
       SELECT a.id, 'commercialRegistration', lpad(g::text, 10, '7'), 'rejected', ${at} - interval '1 day', ${at}, $1
         FROM generate_series(1, ${2 * RUN}) g JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, [moderator]);
    // The adverts' queues: RUN pending of each, posted at one time and last changed at another. Wanted
    // adverts need no photographs and no licence, which this has nothing to say about.
    const posted = `'2099-06-01T00:00:00+03:00'::timestamptz + make_interval(hours => (g * 37) % ${RUN})`;
    const updated = `'2099-07-01T00:00:00+03:00'::timestamptz + make_interval(mins => g)`;
    await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, posted_at, updated_at)
       SELECT $1, '${TAG}p-' || g, 'عقار مطلوب للاختبار ' || g, 'apartment', 'wantedBuy', 'wanted', 'pending', ${posted}, ${updated}
         FROM generate_series(1, ${RUN}) g`, [owner]);
    await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, posted_at, updated_at)
       SELECT $1, '${TAG}l-' || g, 'مطلوب للاختبار ' || g, 'cement', 'wantedBuy', 'wanted', 'pending', ${posted}, ${updated}
         FROM generate_series(1, ${RUN}) g`, [owner]);
    await db.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, status, posted_at, updated_at)
       SELECT $1, '${TAG}a-' || g, 'إعلان للاختبار ' || g, 'pending', ${posted}, ${updated}
         FROM generate_series(1, ${RUN}) g`, [owner]);
    // D20, the control 0326 leaves alone: projects waiting for review, read by `posted_at, id`.
    await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, posted_at)
       SELECT $1, '${TAG}r-' || g, 'مشروع للاختبار ' || g, 'pending', ${updated} FROM generate_series(1, ${RUN}) g`, [reporter]);
  });
  // A cursor in the middle of each run, minted as each queue mints one: the key as text, and an id inside it.
  const mid = async (sql) => (await db.query(sql, [RUN / 2])).rows[0];
  // Another test's report or decision may sit at the stand-in too, so each run is told by its own accounts.
  cursor.report = await mid(`SELECT filed_at::text AS k, id FROM reports WHERE status = 'pending' AND filed_at = '${STAND_IN}'
                               AND reporter_id IN (SELECT id FROM accounts WHERE legacy_phone = '${TAG}reporter')
                              ORDER BY id DESC OFFSET $1 LIMIT 1`);
  cursor.complaint = (await db.query(`SELECT registered_at::text AS k, id FROM complaints WHERE reg_year = ${YEAR}
                                       AND registered_at = '${STAND_IN}' ORDER BY id DESC OFFSET $1 LIMIT 1`, [COMPLAINT_RUN / 2])).rows[0];
  cursor.verification = await mid(`SELECT decided_at::text AS k, account_id AS id FROM verification_requests
                                    WHERE status = 'rejected' AND decided_at = '${STAND_IN}'
                                      AND account_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}v-%')
                                    ORDER BY account_id DESC OFFSET $1 LIMIT 1`);
  for (const t of ['reports', 'complaints', 'verification_requests', 'properties', 'listings', 'sponsored_ads', 'requests']) {
    await db.query(`ANALYZE ${t}`);
  }
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Run `call` as the elevated moderator on the app login, EXPLAINing the first statement that reads `table`
 *  (`target`); every other statement runs for real, so a lookup the page depends on — the open statuses —
 *  answers as it would. Sequential and bitmap scans are priced out, for 0321's reason: the question is whether
 *  an index CAN give the page its order. What runs inside a row (a SubPlan, an InitPlan: the accounts policy, a
 *  row's photographs) is not the page, and is not walked. Sorts are priced out too, incremental ones included
 *  (0317's test has the measurement): on a fixture this size the ordered index and another index with a sort of
 *  a row or two tie, and what earlier files leave in the heap decides it. A sort priced out still appears where
 *  no index can give the order, which this file's control shows. */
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
             // What the scan read, including rows a filter then threw away: the full index serves the open
             // queue in order too, by reading every closed complaint between the open ones.
             read: scan && (scan['Actual Rows'] + (scan['Rows Removed by Filter'] ?? 0)) * (scan['Actual Loops'] ?? 1) };
  } finally { await app.query('ROLLBACK'); }
}

describe('0326 the moderators\' queues read a page', () => {
  test('THE CATALOGUE: each queue index in its reader\'s order, over the same rows as before; the two boards\' gone', async () => {
    // `verification_decided` is not here: 0327 dropped it for an index per decided status, which its own test holds.
    const { rows } = await db.query(`
      SELECT c.relname AS name,
             (SELECT array_agg(pg_get_indexdef(i.indexrelid, k, true)
                               || CASE WHEN (i.indoption[k - 1] & 1) = 1 THEN ' DESC' ELSE '' END ORDER BY k)
                FROM generate_series(1, i.indnkeyatts) k) AS cols,
             pg_get_expr(i.indpred, i.indrelid) AS pred
        FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
       WHERE c.relname = ANY($1) ORDER BY 1`,
    [['complaints_open', 'complaints_registered', 'listings_queue', 'properties_queue', 'reports_queue',
      'requests_board_type', 'requests_board_urgent', 'sponsored_ads_queue']]);
    assert.deepEqual(rows.map((r) => [r.name, r.cols, r.pred]), [
      ['complaints_open', ['registered_at DESC', 'id DESC'],
        "(status = ANY (ARRAY['received'::complaint_status, 'inReview'::complaint_status, 'awaitingComplainant'::complaint_status, 'appealed'::complaint_status]))"],
      ['complaints_registered', ['registered_at DESC', 'id DESC'], null],
      ['listings_queue', ['updated_at', 'id'], "(status = 'pending'::moderation_status)"],
      ['properties_queue', ['updated_at', 'id'], "(status = 'pending'::moderation_status)"],
      ['reports_queue', ['filed_at DESC', 'id DESC'], "(status = 'pending'::report_status)"],
      ['sponsored_ads_queue', ['updated_at', 'id'], "(status = 'pending'::moderation_status)"],
    ]);
  });

  test('A PAGE, through core, as an elevated moderator, is read in order — no sort, and only its own rows', async () => {
    const C = (c) => encodeCursor(null, c.k, c.id);
    const cases = [
      ['O2 reports, first page', (q) => reportQueue(q, {}), 'reports', /FROM reports r\b/, 'reports_queue', 21],
      ['O2 reports, a page in the stand-in run', (q) => reportQueue(q, { cursor: C(cursor.report) }), 'reports', /FROM reports r\b/, 'reports_queue', 21],
      ['Q7 open complaints, a page in the stand-in run', (q) => complaintQueue(q, { open: true, cursor: C(cursor.complaint) }),
        'complaints', /FROM complaints c\b/, 'complaints_open', 21],
      ['Q7 every complaint, a page in the stand-in run', (q) => complaintQueue(q, { cursor: C(cursor.complaint) }),
        'complaints', /FROM complaints c\b/, 'complaints_registered', 21],
      ['P4 rejected requests, a page in the stand-in run', (q) => verificationQueue(q, { status: 'rejected', cursor: C(cursor.verification) }),
        'verification_requests', /FROM verification_queue q\b/, 'verification_rejected', 21],
      ['G13 properties pending', (q) => propertyQueue(q, {}), 'properties', /FROM properties p\b/, 'properties_queue', 25],
      ['H10 listings pending', (q) => listingQueue(q, {}), 'listings', /FROM listings l\b/, 'listings_queue', 25],
      ['I10 adverts pending', (q) => adQueue(q, {}), 'sponsored_ads', /FROM sponsored_ads a\b/, 'sponsored_ads_queue', 25],
      ['D20 projects pending (the control)', (q) => requestQueue(q, {}), 'requests', /FROM requests r\b/, 'requests_queue', 25],
    ];
    // Every case is read and reported, so a defect in one queue is named by its own case rather than hidden
    // behind the first that failed.
    const failures = [];
    for (const [name, call, table, target, index, read] of cases) {
      const p = await planOf(call, table, target);
      if (p.sorts.length) failures.push(`${name}: the page is sorted (${p.sorts.join(', ')}), so the index cannot give it its order`);
      if (p.index !== index) failures.push(`${name}: read through ${p.index ?? 'no index'}, not ${index}`);
      if (p.read !== read) failures.push(`${name}: the scan read ${p.read} rows for a page of ${read}`);
    }
    assert.deepEqual(failures, []);
  });

  test('THE CONTROL: a sort priced out still appears where no index can give the order, so an unsorted page is the index\'s doing', async () => {
    const p = await planOf((q) => q.query('SELECT r.id FROM reports r ORDER BY md5(r.id::text) LIMIT 21'), 'reports', /FROM reports r\b/);
    assert.notDeepEqual(p.sorts, [], 'a page no index can order came back unsorted');
  });

  test('THE CONTROL: each run is longer than a page on either side of its cursor, and each pending queue longer than one page', async () => {
    const { rows: [c] } = await db.query(
      `SELECT (SELECT count(*)::int FROM reports WHERE status = 'pending' AND filed_at = '${STAND_IN}'
                  AND reporter_id IN (SELECT id FROM accounts WHERE legacy_phone = '${TAG}reporter')) AS reports,
              (SELECT count(*)::int FROM complaints WHERE reg_year = ${YEAR} AND registered_at = '${STAND_IN}') AS complaints,
              (SELECT count(*)::int FROM verification_requests WHERE status = 'rejected' AND decided_at = '${STAND_IN}'
                  AND account_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}v-%')) AS verifications,
              (SELECT count(*)::int FROM properties WHERE slug LIKE '${TAG}%' AND status = 'pending') AS properties,
              (SELECT count(*)::int FROM listings WHERE slug LIKE '${TAG}%' AND status = 'pending') AS listings,
              (SELECT count(*)::int FROM sponsored_ads WHERE slug LIKE '${TAG}%' AND status = 'pending') AS ads,
              (SELECT count(*)::int FROM requests WHERE slug LIKE '${TAG}%' AND status = 'pending') AS projects`);
    assert.deepEqual(c, { reports: RUN, complaints: COMPLAINT_RUN, verifications: RUN, properties: RUN, listings: RUN, ads: RUN, projects: RUN });
    // The open queue pages through the open complaints alone, so its run is theirs: more than a page of them
    // on each side of the cursor, among the closed ones the full index would read past.
    const { rows: [o] } = await db.query(
      `SELECT count(*) FILTER (WHERE open AND id < $1)::int AS after, count(*) FILTER (WHERE open AND id > $1)::int AS before,
              count(*) FILTER (WHERE NOT open)::int AS closed
         FROM (SELECT id, status IN ('received', 'inReview', 'awaitingComplainant', 'appealed') AS open
                 FROM complaints WHERE reg_year = ${YEAR} AND registered_at = '${STAND_IN}') r`, [cursor.complaint.id]);
    assert.equal(o.closed, COMPLAINT_RUN - COMPLAINT_RUN / OPEN_EVERY, 'all but one complaint in OPEN_EVERY in the run is closed');
    assert.ok(o.after > 21 && o.before > 21, `the open run has a page on each side of its cursor: ${JSON.stringify(o)}`);
  });
});
