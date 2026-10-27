// منصة مقاولون — the moderators' hub's seven counts (W-12a2, core's queue-counts.ts): each is what its queue lists, a
// caller who is not an elevated moderator counts noughts, and past the cap each says "more than" having read no more
// than the cap of its queue — measured with EXPLAIN ANALYZE at size, as the elevated moderator on the app login.
//
// The equality is read in ONE snapshot (REPEATABLE READ): the count and the reader its queue page lists through, each
// paged to its end where it pages, against decoys of every kind each set must leave out — the other statuses, and a
// pending row withdrawn (deleted_at). The expectation is the reader's, never the count's own SQL.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { describeRejection } from '../../core/src/errors.ts';
import type { Queryer } from '../../core/src/properties.ts';
import { QUEUE_COUNT_CAP, queueCounts, type QueueName } from '../../core/src/queue-counts.ts';
import { reportQueue } from '../../core/src/reports-admin.ts';
import { verificationQueue } from '../../core/src/verification-admin.ts';
import { complaintQueue, complaintStatusLiterals } from '../../core/src/complaints-admin.ts';
import { propertyQueue } from '../../core/src/property-write.ts';
import { listingQueue } from '../../core/src/listing-write.ts';
import { adQueue } from '../../core/src/ad-write.ts';
import { requestQueue } from '../../core/src/request-admin.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const TAG = 'w12-queue-counts-';
const YEAR = 2095;   // a register year no other test writes
// The small register each set is checked against: WAITING rows of each queue and DECOYS of each kind it must leave
// out. The large one, added after: past the cap, among many more of the other statuses, as a register that has run.
const WAITING = 7, DECOYS = 5, WITHDRAWN = 3, PAST = QUEUE_COUNT_CAP + 50, MANY = 1500;
let owner: pg.Client | null = null, app: pg.Client | null = null, why = '';
let moderator = '', session = '', idle = '', idleSession = '', poster = '', reporter = '';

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

let seq = 0;
/** `n` rows of each queue with the status the case gives, `withdrawn` of them deleted where the table can be. */
async function rows(n: number, kind: { waiting: boolean; status?: { report: string; verification: string; complaint: string; advert: string; project: string } },
  withdrawn = 0): Promise<void> {
  const from = seq + 1, to = seq + n;
  seq = to;
  const st = kind.status ?? { report: 'pending', verification: 'pending', complaint: 'received', advert: 'pending', project: 'pending' };
  const g = `generate_series(${from}, ${to}) g`;
  const at = `'2098-01-01T00:00:00+03:00'::timestamptz + make_interval(mins => g)`;
  const gone = `CASE WHEN g < ${from + withdrawn} THEN ${at} + interval '1 day' END`;
  const decided = kind.waiting ? 'NULL' : `${at} + interval '1 hour'`;
  // Waiting complaints in every open status, so a count of one of them is told from a count of all.
  const complaint = kind.waiting
    ? `(ARRAY['received', 'inReview', 'awaitingComplainant', 'appealed'])[1 + g % 4]::complaint_status`
    : `'${st.complaint}'::complaint_status`;
  await owner!.query(
    `INSERT INTO accounts (legacy_phone, name, is_canary) SELECT '${TAG}v-' || g, 'حساب للاختبار', true FROM ${g}`);
  await owner!.query(
    `INSERT INTO reports (reporter_id, reported_id, kind, reason, status, filed_at, resolved_at, resolved_by)
     SELECT $1, a.id, 'profile', 'spam', '${st.report}'::report_status, ${at},
            ${kind.waiting ? 'NULL' : `${at} + interval '1 day'`}, ${kind.waiting ? 'NULL' : '$2::uuid'}
       FROM ${g} JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, kind.waiting ? [reporter] : [reporter, moderator]);
  await owner!.query(
    `INSERT INTO verification_requests (account_id, document, document_number, status, submitted_at, decided_at, decided_by)
     SELECT a.id, 'commercialRegistration', lpad(g::text, 10, '7'), '${st.verification}'::verification_status,
            ${at} - interval '1 day', ${decided}, ${kind.waiting ? 'NULL' : '$1::uuid'}
       FROM ${g} JOIN accounts a ON a.legacy_phone = '${TAG}v-' || g`, kind.waiting ? [] : [moderator]);
  await owner!.query(
    `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details, due_at,
                             source_digest, registered_at, status, closed_at)
     SELECT ${YEAR}, g, 'مشتكٍ للاختبار', '+9665' || lpad((6000 + g)::text, 8, '0'), 'ad', 'شكوى للاختبار رقم ' || g,
            'تفاصيل الشكوى المقدمة للاختبار رقم ' || g, ${at} + interval '14 days', sha256(convert_to('${TAG}' || g, 'UTF8')),
            ${at}, ${complaint}, ${kind.waiting ? 'NULL' : `${at} + interval '3 days'`}
       FROM ${g}`);
  for (const [table, extra] of [
    ['properties', `title, property_type, offer_type, offer_group`],
    ['listings', `title, category_key, offer_type, offer_group`],
  ] as const) {
    const values = table === 'properties' ? `'عقار مطلوب للاختبار ' || g, 'apartment', 'wantedBuy', 'wanted'` : `'مطلوب للاختبار ' || g, 'cement', 'wantedBuy', 'wanted'`;
    await owner!.query(
      `INSERT INTO ${table} (owner_id, slug, ${extra}, status, posted_at, updated_at, reviewed_at, deleted_at)
       SELECT $1, '${TAG}${table}-' || g, ${values}, '${st.advert}'::moderation_status, ${at}, ${at}, ${decided}, ${gone} FROM ${g}`, [poster]);
  }
  await owner!.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, status, posted_at, updated_at, reviewed_at, deleted_at)
     SELECT $1, '${TAG}a-' || g, 'إعلان للاختبار ' || g, '${st.advert}'::moderation_status, ${at}, ${at}, ${decided}, ${gone} FROM ${g}`, [poster]);
  await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at, reviewed_at, deleted_at)
     SELECT $1, '${TAG}r-' || g, 'مشروع للاختبار ' || g, '${st.project}'::request_status, ${at},
            ${st.project === 'open' ? at : 'NULL'}, ${decided}, ${gone} FROM ${g}`, [reporter]);
}
const DECIDED = [
  { waiting: false, status: { report: 'resolved', verification: 'verified', complaint: 'resolved', advert: 'approved', project: 'open' } },
  { waiting: false, status: { report: 'dismissed', verification: 'rejected', complaint: 'withdrawn', advert: 'rejected', project: 'rejected' } },
];

/** As `who` on the app login, in one snapshot: an elevated moderator, a moderator not stepped up, or a stranger — each
 *  as the role every signed-in request carries, the API's admin guard's and the site's `asVisitor`'s: `user`. Being a
 *  moderator is the live session's elevation (app_is_moderator()), never the role. */
async function as<T>(who: 'moderator' | 'idle' | 'stranger', work: (q: Queryer) => Promise<T>): Promise<T> {
  await app!.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  try {
    const [account, sess] = who === 'moderator' ? [moderator, session] : who === 'idle' ? [moderator, idleSession] : [idle, idleSession];
    await app!.query(
      "SELECT set_config('app.role', 'user', true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [account, sess]);
    assert.equal((await app!.query('SELECT app_is_moderator() AS v')).rows[0].v, who === 'moderator', `CONTROL: read as ${who}`);
    return await work(app!);
  } finally { await app!.query('ROLLBACK'); }
}

/** What each queue page lists, through the reader it calls, paged to its end where it pages. */
async function listed(q: Queryer): Promise<Record<QueueName, number>> {
  const all = async (page: (cursor: string | null) => Promise<{ items: unknown[]; nextCursor: string | null }>) => {
    let n = 0, cursor: string | null = null;
    do { const p = await page(cursor); n += p.items.length; cursor = p.nextCursor; } while (cursor);
    return n;
  };
  const one = async (n: Promise<unknown[]>) => {
    const got = (await n).length;
    // The four unpaged queues answer at most fifty: a register past that could not be compared here.
    assert.ok(got < 50, `a queue holds fifty or more before this file's rows: ${got}`);
    return got;
  };
  return {
    complaints: await all((cursor) => complaintQueue(q, { open: true, cursor, limit: 50 })),
    reports: await all((cursor) => reportQueue(q, { status: 'pending', cursor, limit: 50 })),
    verifications: await all((cursor) => verificationQueue(q, { status: 'pending', cursor, limit: 50 })),
    ads: await one(adQueue(q, { limit: 50 })),
    properties: await one(propertyQueue(q, { limit: 50 })),
    projects: await one(requestQueue(q, { limit: 50 })),
    listings: await one(listingQueue(q, { limit: 50 })),
  };
}

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    app = new pg.Client({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await app.connect();
    assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
    await cleanup();
    await etl(async () => {
      const account = async (tag: string): Promise<string> => (await owner!.query(
        "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'حساب الاختبار', true) RETURNING id", [TAG + tag])).rows[0].id;
      moderator = await account('moderator'); idle = await account('stranger');
      reporter = await account('reporter'); poster = await account('owner');
      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
      const sessionOf = async (who: string, salt: string) => (await owner!.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [who, Buffer.from(TAG + salt)])).rows[0].id;
      session = await sessionOf(moderator, 'session');
      idleSession = await sessionOf(moderator, 'idle');
      await owner!.query(
        "INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [moderator, session]);
      await rows(WAITING, { waiting: true });
      await rows(WITHDRAWN, { waiting: true }, WITHDRAWN);
      for (const d of DECIDED) await rows(DECOYS, d);
    });
  } catch (err) { app = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (app) await cleanup(); } finally { await app?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (app) return false; t.skip(`no database: ${why}`); return true; }

describe('the moderators\' hub counts each queue (W-12a2)', () => {
  test('the open statuses, as Q7 reads them: a catalogue label that is not a bare word is refused, never dropped', async () => {
    // No database: the catalogue scripted. Dropping the label would narrow both the queue and its count silently.
    const catalogue = (labels: string[]): Queryer => ({ query: async () => ({ rows: labels.map((s) => ({ s })) }) });
    assert.equal(await complaintStatusLiterals(catalogue(['appealed', 'received']), true), "'appealed', 'received'");
    await assert.rejects(complaintStatusLiterals(catalogue(['received', "in review'); --"]), true), /not a bare word/);
  });

  test('each count is what its queue page lists, in one snapshot — the decoys of every kind left out of both', async (t) => {
    if (needDb(t)) return;
    const { counts, pages } = await as('moderator', async (q) => ({ counts: await queueCounts(q), pages: await listed(q) }));
    for (const [name, n] of Object.entries(pages) as [QueueName, number][]) {
      assert.deepEqual(counts[name], { count: n, more: false }, name);
      // This file's waiting rows are among them, and its withdrawn and decided ones are not: the comparison is not
      // between two empty queues. Withdrawn rows are left out only where a queue can be withdrawn from.
      const withdrawable = ['ads', 'properties', 'projects', 'listings'].includes(name);
      assert.ok(n >= WAITING + (withdrawable ? 0 : WITHDRAWN), `${name}: ${n}`);
    }
  });

  test('without the readers\' join to accounts: accounts_read shows a moderator every account, as its last arm', async (t) => {
    if (needDb(t)) return;
    // The join drops no row for a moderator only while this arm stands unconditioned at the end of the read policy.
    const { rows } = await owner!.query(
      "SELECT pg_get_expr(polqual, polrelid) AS q FROM pg_policy WHERE polrelid = 'accounts'::regclass AND polcmd = 'r'");
    assert.equal(rows.length, 1, 'one read policy on accounts');
    assert.match(String(rows[0].q), / OR app_is_moderator\(\)\)$/);
    // And each queue's row names its account by a foreign key, so every row has one.
    const { rows: fks } = await owner!.query(
      `SELECT conrelid::regclass::text AS t, a.attname AS c FROM pg_constraint k
         JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
        WHERE k.contype = 'f' AND k.confrelid = 'accounts'::regclass AND cardinality(k.conkey) = 1
          AND (conrelid::regclass::text, a.attname) IN (('sponsored_ads','publisher_id'), ('properties','owner_id'),
                ('requests','customer_id'), ('listings','owner_id'), ('verification_requests','account_id'))`);
    assert.equal(fks.length, 5, JSON.stringify(fks));
    for (const f of await owner!.query(
      `SELECT attname, attnotnull FROM pg_attribute WHERE attrelid IN ('sponsored_ads'::regclass, 'properties'::regclass,
         'requests'::regclass, 'listings'::regclass, 'verification_requests'::regclass)
         AND attname IN ('publisher_id', 'owner_id', 'customer_id', 'account_id')`).then((r) => r.rows)) {
      assert.equal(f.attnotnull, true, `${String(f.attname)} is NOT NULL`);
    }
  });

  test('a moderator not stepped up, and an account that is no moderator, count noughts', async (t) => {
    if (needDb(t)) return;
    const none = { count: 0, more: false };
    for (const who of ['idle', 'stranger'] as const) {
      const counts = await as(who, (q) => queueCounts(q));
      for (const [name, c] of Object.entries(counts)) assert.deepEqual(c, none, `${who} ${name}`);
    }
  });

  test('past the cap: "more than", having read no more than the cap of each queue, through its own partial index', async (t) => {
    if (needDb(t)) return;
    // At the cap exactly, a queue is not "more than": the reports topped up to it, one reported account each.
    const before = (await as('moderator', (q) => queueCounts(q))).reports.count;
    await etl(async () => {
      await owner!.query(
        `INSERT INTO accounts (legacy_phone, name, is_canary) SELECT '${TAG}cap-' || g, 'حساب للاختبار', true
           FROM generate_series(1, ${QUEUE_COUNT_CAP - before}) g`);
      await owner!.query(
        `INSERT INTO reports (reporter_id, reported_id, kind, reason, status, filed_at)
         SELECT $1, a.id, 'profile', 'spam', 'pending', now() FROM accounts a WHERE a.legacy_phone LIKE '${TAG}cap-%'`, [reporter]);
    });
    assert.deepEqual((await as('moderator', (q) => queueCounts(q))).reports, { count: QUEUE_COUNT_CAP, more: false }, 'at the cap');
    await etl(async () => { await rows(PAST, { waiting: true }); for (const d of DECIDED) await rows(MANY / 2, d); });
    const { rows: tables } = await owner!.query("SELECT format('%I', tablename) AS t FROM pg_tables WHERE schemaname = 'public'");
    await owner!.query(`ANALYZE ${tables.map((r) => String(r.t)).join(', ')}`);
    const { counts, plan } = await as('moderator', async (q) => {
      let plan: Node | null = null;
      const counts = await queueCounts({ query: async (sql: string, params?: unknown[]) => {
        if (/^SELECT \(SELECT count\(\*\)/.test(sql)) {
          plan = (await app!.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan as Node;
        }
        return app!.query(sql, params);
      } });
      return { counts, plan: plan as Node | null };
    });
    for (const [name, c] of Object.entries(counts)) assert.deepEqual(c, { count: QUEUE_COUNT_CAP, more: true }, name);
    assert.ok(plan, 'the counts statement was planned');
    type Node = Record<string, unknown> & { Plans?: Node[] };
    const nodes: Node[] = [];
    const walk = (n: Node): void => { nodes.push(n); (n.Plans ?? []).forEach(walk); };
    walk(plan);
    // Each queue's table, and the partial index its queue reads; the verification queue's view reads its table.
    const QUEUES: Record<string, string> = {
      complaints: 'complaints_open', reports: 'reports_queue', verification_requests: 'verification_queue_pending',
      sponsored_ads: 'sponsored_ads_queue', properties: 'properties_queue', requests: 'requests_queue', listings: 'listings_queue',
    };
    // MK_PRINT_PLAN=1 prints every node the counts statement ran, to read a failure by.
    const brief = (n: Node) => `${String(n['Node Type'])} ${String(n['Relation Name'] ?? '')} ${String(n['Index Name'] ?? '')} rows=${String(n['Actual Rows'])}x${String(n['Actual Loops'])} removed=${String(n['Rows Removed by Filter'] ?? 0)} recheck=${String(n['Rows Removed by Index Recheck'] ?? 0)}`;
    if (process.env.MK_PRINT_PLAN) for (const n of nodes) console.log(brief(n));
    // No account is read: the readers' join is left out, and with it every accounts_read arm per row.
    assert.deepEqual(nodes.filter((n) => n['Relation Name'] === 'accounts').map(brief), [], 'no scan of accounts');
    for (const [table, index] of Object.entries(QUEUES)) {
      const scans = nodes.filter((n) => n['Relation Name'] === table && /Scan/.test(String(n['Node Type'])));
      assert.equal(scans.length, 1, `${table}: one scan, not ${scans.length}`);
      const [s] = scans;
      // An index scan stops when the LIMIT is met; a bitmap would collect every entry first.
      assert.match(String(s['Node Type']), /^Index (Only )?Scan$/, `${table}: read by ${String(s['Node Type'])}`);
      assert.equal(s['Index Name'], index, `${table}: through ${String(s['Index Name'])}`);
      const read = Number(s['Actual Rows']) * Number(s['Actual Loops']) + Number(s['Rows Removed by Filter'] ?? 0);
      assert.ok(read <= QUEUE_COUNT_CAP + 1 + WITHDRAWN, `${table}: read ${read} rows for a cap of ${QUEUE_COUNT_CAP}`);
    }
  });
});
