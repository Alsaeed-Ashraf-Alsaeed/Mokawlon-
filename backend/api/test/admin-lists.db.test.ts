// منصة مقاولون — every view a moderator's list accepts is read through an index that names it (IX-1d, A4).
//
// 0327's rule: a list keeps one partial index per status it accepts, and accepts no status it does not index.
// 0327's own test holds the indexes it built, by name, and nothing held the RULE: a route could accept a status
// no index serves and every gate stayed green (the reviewer's survivor: `unverified` added to P4's enum). So this
// reads each moderator list's accepted views FROM THE BUILT SERVER — each status its schema accepts, `open` true
// and false, and the view that names neither — and plans that view's page through CORE'S OWN function, as an
// elevated moderator on the app login, with sequential and bitmap scans priced out (0321's reason: the question
// is whether an index CAN give the page its order). Each view must be read through an index on the list's table,
// in order (no sort), and that index's predicate must name exactly the view's statuses: under row security an
// enum's `=` is not leakproof, so a status reaches an index only by proving its predicate. One view filters
// instead, declared below with its reason. A moderator list this file does not plan fails it until it does.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import type { RouteOptions } from 'fastify';
import { buildServer } from '../src/server.ts';
import { describeRejection } from '../../core/src/errors.ts';
import type { Queryer } from '../../core/src/properties.ts';
import { reportQueue } from '../../core/src/reports-admin.ts';
import { verificationQueue } from '../../core/src/verification-admin.ts';
import { complaintQueue } from '../../core/src/complaints-admin.ts';
import { propertyHistory, propertyQueue } from '../../core/src/property-write.ts';
import { listingHistory, listingQueue } from '../../core/src/listing-write.ts';
import { adHistory, adQueue } from '../../core/src/ad-write.ts';
import { requestHistory, requestQueue } from '../../core/src/request-admin.ts';
import type { HistoryTab } from '../../core/src/queue-history.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// The accounts are told apart by a legacy tag, not a phone.
const TAG = 'a4-admin-lists-';
const YEAR = 2097;   // a register year no other test writes
// Sizes as 0326's, for its reason: over an empty table the planner sorts a dozen rows rather than walk an index,
// and a plan chosen over a hundred rows says nothing. Each list holds MANY of its common status and FEW of each
// other, and the register one complaint in OPEN_EVERY still open, as one that has run for a while.
const MANY = 600, FEW = 60, COMPLAINTS = 2000, OPEN_EVERY = 20;
let owner: pg.Client | null = null, app: pg.Client | null = null, why = '';
let moderator = '', session = '';

type Value = string | boolean | undefined;
type View = { label: string; value: Value };
type List = {
  table: string;
  /** The page's statement: the first that reads the list's table. */
  target: RegExp;
  call: (q: Queryer, v: Value) => Promise<unknown>;
  /** What the view naming neither a status nor `open` lists: the queue core defaults to, or every row. */
  neither: 'pending' | 'every';
  /** G5's tabs, where a route's `status` names a tab rather than a status: the statuses each lists, null for every row. */
  tabs?: Record<string, string[] | null>;
};
// G5 (0379): the four queues' `status` is a tab. «المنشورة» is a status of its own on each table, «الكل» every row.
const tabsOf = (published: string): Record<string, string[] | null> => ({ pending: ['pending'], published: [published], rejected: ['rejected'], all: null });
/** The two queues whose adverts have a deal also have «المكتملة» (0425): approved, the deal done. The statuses its index names are
 *  the moderation status's alone (namedBy reads those), so it reads `approved` like «المنشورة»; which of the two indexes each tab
 *  takes, by name, is admin-completed-tab.db.test.ts's. */
const dealTabsOf = (published: string): Record<string, string[] | null> => ({ ...tabsOf(published), completed: [published] });
/** Pending through the queue's own read (0327's order), any other tab through its history (queue-history.ts). */
const queueOrHistory = <T>(queue: (q: Queryer) => Promise<T>, history: (q: Queryer, tab: HistoryTab) => Promise<unknown>) =>
  (q: Queryer, v: Value) => (v === undefined || v === 'pending' ? queue(q) : history(q, v as HistoryTab));

// Each moderator list, by its route, and the core function that route calls. The four advert and project queues read
// pending through the queue (0327) and every other tab through its history (G5, 0379), each by the route's value.
const LISTS: Record<string, List> = {
  '/api/v1/admin/reports': { table: 'reports', target: /FROM reports r\b/, neither: 'pending',
    call: (q, v) => reportQueue(q, { status: v as 'pending' | 'resolved' | 'dismissed' | undefined }) },
  '/api/v1/admin/verification': { table: 'verification_requests', target: /FROM verification_queue q\b/, neither: 'pending',
    call: (q, v) => verificationQueue(q, { status: v as 'pending' | 'verified' | 'rejected' | undefined }) },
  '/api/v1/admin/complaints': { table: 'complaints', target: /FROM complaints c\b/, neither: 'every',
    call: (q, v) => complaintQueue(q, { open: v as boolean | undefined }) },
  // The history's page reads its table as `x` (queue-history.ts); the queue's as its own alias.
  '/api/v1/admin/properties': { table: 'properties', target: /FROM properties [px]\b/, neither: 'pending', tabs: dealTabsOf('approved'),
    call: queueOrHistory((q) => propertyQueue(q, {}), (q, tab) => propertyHistory(q, tab)) },
  '/api/v1/admin/listings': { table: 'listings', target: /FROM listings [lx]\b/, neither: 'pending', tabs: dealTabsOf('approved'),
    call: queueOrHistory((q) => listingQueue(q, {}), (q, tab) => listingHistory(q, tab)) },
  '/api/v1/admin/ads': { table: 'sponsored_ads', target: /FROM sponsored_ads [ax]\b/, neither: 'pending', tabs: tabsOf('approved'),
    call: queueOrHistory((q) => adQueue(q, {}), (q, tab) => adHistory(q, tab)) },
  '/api/v1/admin/requests': { table: 'requests', target: /FROM requests [rx]\b/, neither: 'pending', tabs: tabsOf('open'),
    call: queueOrHistory((q) => requestQueue(q, {}), (q, tab) => requestHistory(q, tab)) },
};

// The one view that reads through an index whose predicate does not name it, and why that is the design.
const FILTERED: Record<string, { index: string; why: string }> = {
  '/api/v1/admin/complaints open=false': { index: 'complaints_registered',
    why: 'the closed complaints, through the whole register\'s order with the closed statuses a filter: open complaints are '
      + 'bounded by the SLA, so the closed dominate and the filter discards few (0282, measured there)' },
};

/** The views a route accepts, read from its querystring schema: every status, `open` both ways, and neither. */
function viewsOf(r: RouteOptions): View[] {
  const schema = (r.schema ?? {}) as { querystring?: { properties?: Record<string, { enum?: unknown[]; type?: unknown }> } };
  const qs = schema.querystring?.properties ?? {};
  const out: View[] = [{ label: 'neither', value: undefined }];
  for (const s of qs.status?.enum ?? []) out.push({ label: `status=${String(s)}`, value: String(s) });
  if (qs.open?.type === 'boolean') out.push({ label: 'open=true', value: true }, { label: 'open=false', value: false });
  return out;
}

/** A moderator's list: a GET under /api/v1/admin/ that names no single row. */
const isList = (r: RouteOptions): boolean => [r.method].flat().includes('GET') && r.url.startsWith('/api/v1/admin/') && !r.url.includes(':');

const routes: RouteOptions[] = [];
buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
const lists = routes.filter(isList);

async function etl(work: () => Promise<void>): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function cleanup(): Promise<void> {
  await etl(async () => {
    await owner!.query('DELETE FROM complaints WHERE reg_year = $1', [YEAR]);
    await owner!.query('DELETE FROM reports WHERE reporter_id IN (SELECT id FROM accounts WHERE legacy_phone LIKE $1)', [`${TAG}%`]);
    await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}

/** Every list's table, holding each status its views read, at a size whose plans are a real register's. */
async function fixture(): Promise<void> {
  const account = async (tag: string): Promise<string> => (await owner!.query(
    "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'حساب الاختبار', true) RETURNING id", [TAG + tag])).rows[0].id;
  moderator = await account('moderator');
  const reporter = await account('reporter'), poster = await account('owner');
  await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
  session = (await owner!.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
    [moderator, Buffer.from(`${TAG}session`)])).rows[0].id;
  await owner!.query(
    "INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [moderator, session]);
  // A person per row: each verification request is one contractor's, and each report is about a different person,
  // for one of the reasons a report gives, and each complaint is a different complainant's. All about one account,
  // or from one number, made PG 18's skip scan of an index led by that column look cheaper than the queue (0326).
  const rows = MANY + 2 * FEW;
  await owner!.query(
    `INSERT INTO accounts (legacy_phone, name, is_canary) SELECT '${TAG}v-' || g, 'حساب للاختبار', true FROM generate_series(1, ${rows}) g`);
  // g 1..MANY the common status, then FEW of each other, every row a minute apart.
  const at = `'2098-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => g)`;
  const of = (common: string, a: string, b: string): string =>
    `(CASE WHEN g <= ${MANY} THEN '${common}' WHEN g <= ${MANY + FEW} THEN '${a}' ELSE '${b}' END)`;
  await owner!.query(
    `INSERT INTO reports (reporter_id, reported_id, kind, reason, status, filed_at, resolved_at, resolved_by)
     SELECT $1, a.id, 'profile',
            (ARRAY['spam', 'offensive', 'scam', 'prohibitedGoods', 'impersonation', 'other'])[1 + g % 6]::report_reason,
            ${of('resolved', 'dismissed', 'pending')}::report_status, ${at},
            CASE WHEN g <= ${MANY + FEW} THEN ${at} + interval '1 day' END, CASE WHEN g <= ${MANY + FEW} THEN $2::uuid END
       FROM generate_series(1, ${rows}) g JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, [reporter, moderator]);
  await owner!.query(
    `INSERT INTO verification_requests (account_id, document, document_number, status, submitted_at, decided_at, decided_by)
     SELECT a.id, 'commercialRegistration', lpad(g::text, 10, '7'), ${of('verified', 'rejected', 'pending')}::verification_status,
            ${at} - interval '1 day', CASE WHEN g <= ${MANY + FEW} THEN ${at} END, CASE WHEN g <= ${MANY + FEW} THEN $1::uuid END
       FROM generate_series(1, ${rows}) g JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, [moderator]);
  // A register as it stands: one complaint in OPEN_EVERY still open, the rest closed three days after filing (0326).
  await owner!.query(
    `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details, due_at,
                             source_digest, registered_at, status, closed_at)
     SELECT ${YEAR}, g, 'مشتكٍ للاختبار', '+9665' || lpad((7000 + g)::text, 8, '0'), 'ad', 'شكوى للاختبار رقم ' || g,
            'تفاصيل الشكوى المقدمة للاختبار رقم ' || g, ${at} + interval '14 days', sha256(convert_to('${TAG}' || g, 'UTF8')),
            ${at}, s.status, CASE WHEN s.open THEN NULL ELSE ${at} + interval '3 days' END
       FROM generate_series(1, ${COMPLAINTS}) g,
            LATERAL (SELECT g % ${OPEN_EVERY} = 0 AS open,
                            (CASE WHEN g % ${OPEN_EVERY} = 0
                                  THEN (ARRAY['received', 'inReview', 'awaitingComplainant', 'appealed'])[1 + (g / ${OPEN_EVERY}) % 4]
                                  ELSE (ARRAY['resolved', 'rejected', 'withdrawn'])[1 + g % 3] END)::complaint_status AS status) s`);
  // The adverts' and projects' queues: MANY published, FEW waiting, FEW turned down. Wanted adverts need no
  // photographs and no licence, which this has nothing to say about (0326).
  const reviewed = `CASE WHEN g <= ${MANY} OR g > ${MANY + FEW} THEN ${at} + interval '1 hour' END`;
  await owner!.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, posted_at, updated_at, reviewed_at)
     SELECT $1, '${TAG}p-' || g, 'عقار مطلوب للاختبار ' || g, 'apartment', 'wantedBuy', 'wanted',
            ${of('approved', 'pending', 'rejected')}::moderation_status, ${at}, ${at}, ${reviewed}
       FROM generate_series(1, ${rows}) g`, [poster]);
  await owner!.query(
    `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, posted_at, updated_at, reviewed_at)
     SELECT $1, '${TAG}l-' || g, 'مطلوب للاختبار ' || g, 'cement', 'wantedBuy', 'wanted',
            ${of('approved', 'pending', 'rejected')}::moderation_status, ${at}, ${at}, ${reviewed}
       FROM generate_series(1, ${rows}) g`, [poster]);
  await owner!.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, status, posted_at, updated_at, reviewed_at)
     SELECT $1, '${TAG}a-' || g, 'إعلان للاختبار ' || g, ${of('approved', 'pending', 'rejected')}::moderation_status, ${at}, ${at}, ${reviewed}
       FROM generate_series(1, ${rows}) g`, [poster]);
  await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at, reviewed_at)
     SELECT $1, '${TAG}r-' || g, 'مشروع للاختبار ' || g, ${of('open', 'pending', 'rejected')}::request_status, ${at},
            CASE WHEN g <= ${MANY} THEN ${at} END, ${reviewed}
       FROM generate_series(1, ${rows}) g`, [reporter]);
}

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    app = new pg.Client({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await app.connect();
    assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
    await cleanup();
    await etl(fixture);
    // Every table in the schema, not the lists' alone: a page reads what its view joins as well, and P4's view joins
    // accounts. Left with the statistics another test's fixture made (0327's 1,262 accounts, since deleted), P4's
    // pages were sorted and this went red with nothing changed (mokawlon-2a's reviewer, A7).
    const { rows: tables } = await owner.query("SELECT format('%I', tablename) AS t FROM pg_tables WHERE schemaname = 'public'");
    await owner.query(`ANALYZE ${tables.map((r) => String(r.t)).join(', ')}`);
  } catch (err) { app = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (app) await cleanup(); } finally { await app?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (app) return false; t.skip(`no database: ${why}`); return true; }

type Plan = { sorts: string[]; node?: string; index?: string };
/** EXPLAIN the first statement `call` sends that matches `target`, as the elevated moderator on the app login;
 *  every other statement runs for real. What runs inside a row (a SubPlan, an InitPlan: a policy) is not the page.
 *  Sequential and bitmap scans and sorts, incremental ones included, are priced out: the question is whether an
 *  index CAN give the page its order, and on a fixture this size the ordered index and another with a sort of a row
 *  or two tie, decided by what earlier files leave in the heap (db/test/0317's test has the measurement). A sort
 *  priced out still appears where no index can give the order, which the control below shows. */
async function planOf(list: List, value: Value): Promise<Plan> {
  await app!.query('BEGIN');
  try {
    await app!.query(
      "SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [moderator, session]);
    assert.equal((await app!.query('SELECT app_is_moderator() AS v')).rows[0].v, true, 'CONTROL: the plan is read as an elevated moderator');
    await app!.query('SET LOCAL enable_seqscan = off');
    await app!.query('SET LOCAL enable_bitmapscan = off');
    await app!.query('SET LOCAL enable_sort = off');
    await app!.query('SET LOCAL enable_incremental_sort = off');
    const plans: Record<string, unknown>[] = [];
    await list.call({ query: async (sql: string, params?: unknown[]) => {
      if (!plans.length && list.target.test(sql)) {
        plans.push((await app!.query(`EXPLAIN (FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan);
        return { rows: [] };
      }
      return app!.query(sql, params);
    } }, value);
    assert.equal(plans.length, 1, `no statement read ${list.table}`);
    type Node = Record<string, unknown> & { Plans?: Node[] };
    const nodes: Node[] = [];
    const walk = (n: Node): void => {
      nodes.push(n);
      (n.Plans ?? []).filter((c) => !['SubPlan', 'InitPlan'].includes(String(c['Parent Relationship']))).forEach(walk);
    };
    walk(plans[0] as Node);
    const scan = nodes.find((n) => n['Relation Name'] === list.table && /Scan/.test(String(n['Node Type'])));
    return { sorts: nodes.filter((n) => /Sort/.test(String(n['Node Type']))).map((n) => String(n['Node Type'])),
             node: scan ? String(scan['Node Type']) : undefined,
             index: scan?.['Index Name'] === undefined ? undefined : String(scan['Index Name']) };
  } finally { await app!.query('ROLLBACK'); }
}

/** The statuses an index's predicate names, as values of the list's status type; null for a whole-table index. */
async function namedBy(index: string, table: string): Promise<string[] | null> {
  const { rows: [r] } = await owner!.query(
    `SELECT pg_get_expr(i.indpred, i.indrelid) AS pred,
            (SELECT udt_name FROM information_schema.columns WHERE table_name = $2 AND column_name = 'status') AS type
       FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = $1`, [index, table]);
  if (!r || r.pred === null) return null;
  return [...String(r.pred).matchAll(/'([A-Za-z]+)'::([a-z_]+)/g)].filter((m) => m[2] === r.type).map((m) => m[1]).sort();
}

/** What a view must be read by: the statuses it lists, or null for every row. */
async function statusesOf(list: List, value: Value): Promise<string[] | null> {
  if (typeof value === 'string' && list.tabs) {
    if (!(value in list.tabs)) throw new Error(`a tab this file does not know: ${value}`);
    return list.tabs[value];
  }
  if (typeof value === 'string') return [value];
  if (typeof value === 'boolean') {
    return (await owner!.query('SELECT status::text AS s FROM complaint_statuses WHERE is_open = $1 ORDER BY 1', [value])).rows.map((r) => String(r.s)).sort();
  }
  return list.neither === 'pending' ? ['pending'] : null;
}

/** Every way the view's page fails the rule, or none. */
async function failuresOf(key: string, list: List, view: View): Promise<string[]> {
  const name = `${key} ${view.label}`;
  const p = await planOf(list, view.value);
  const out: string[] = [];
  if (!p.index) out.push(`${name}: read by ${p.node ?? 'no scan of ' + list.table}, not through an index`);
  if (p.sorts.length) out.push(`${name}: the page is sorted (${p.sorts.join(', ')}), so no index gives it its order`);
  if (!p.index) return out;
  const declared = FILTERED[name];
  if (declared) {
    if (p.index !== declared.index) out.push(`${name}: read through ${p.index}, not ${declared.index}, which its declaration names`);
    return out;
  }
  const want = await statusesOf(list, view.value);
  if (want === null) return out;
  const named = await namedBy(p.index, list.table);
  if (named === null || named.join() !== want.join()) {
    out.push(`${name}: read through ${p.index}, whose predicate names ${named === null ? 'no status' : `{${named.join(', ')}}`}, not {${want.join(', ')}}: `
      + 'the status is filtered after the policy, row by row, instead of proved');
  }
  return out;
}

describe('every view a moderator\'s list accepts is read through an index that names it (IX-1d, A4)', () => {
  test('THE REACH: the server\'s moderator lists are exactly the lists planned here, each with the views its schema accepts', () => {
    assert.ok(routes.length >= 200, `the walk saw only ${routes.length} routes`);
    assert.deepEqual(lists.map((r) => r.url).sort(), Object.keys(LISTS).sort(),
      'a moderator list the server registers and this file does not plan, or one planned here the server no longer has');
    // Measured when written: O2 and P4 take three statuses, Q7 `open` both ways, the four queues four tabs each (G5).
    const counts = Object.fromEntries(lists.map((r) => [r.url, viewsOf(r).length]));
    assert.ok(Object.values(counts).every((n) => n >= 2), `a list with no view besides neither: ${JSON.stringify(counts)}`);
    assert.ok(Object.keys(FILTERED).every((k) => lists.some((r) => viewsOf(r).some((v) => `${r.url} ${v.label}` === k))),
      'a declared exception names a view no list accepts');
  });

  test('EACH VIEW, through core, as an elevated moderator: an index on the list\'s table, no sort, its predicate naming the view', async (t) => {
    if (needDb(t)) return;
    const failures: string[] = [];
    let planned = 0;
    for (const r of lists) {
      for (const view of viewsOf(r)) { failures.push(...await failuresOf(r.url, LISTS[r.url], view)); planned++; }
    }
    // Every view is read and reported, so a defect in one is named by its own line, not hidden behind the first.
    assert.deepEqual(failures, []);
    assert.ok(planned >= 15, `only ${planned} views were planned`);
  });

  test('THE CONTROL: a sort priced out still appears where no index can give the order, so an unsorted page is the index\'s doing', async (t) => {
    if (needDb(t)) return;
    const unordered: List = { table: 'reports', target: /FROM reports r\b/, neither: 'every',
      call: (q, _v) => q.query('SELECT r.id FROM reports r ORDER BY md5(r.id::text) LIMIT 21') };
    const p = await planOf(unordered, undefined);
    assert.ok(p.sorts.length > 0, 'a page no index can order came back unsorted');
  });

  test('THE CONTROL: a status no index names fails — P4 asked for `unverified`, the reviewer\'s survivor, through the same check', async (t) => {
    if (needDb(t)) return;
    const failures = await failuresOf('/api/v1/admin/verification', LISTS['/api/v1/admin/verification'], { label: 'status=unverified', value: 'unverified' });
    assert.ok(failures.length > 0, 'the check passed a status that no index serves');
  });
});
