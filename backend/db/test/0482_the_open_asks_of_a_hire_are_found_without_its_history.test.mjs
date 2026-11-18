// منصة مقاولون — 0482: the open asks of one hire are found without walking its history.
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The question is core's, word for word in shape: the project chat's top card (milestones.ts's hireCardSql, `waits_for_me`) and the
// milestones page (hireMilestones) ask for the open asks of ONE hire. Measured here on a hire with a long history — 3,000 asks
// answered or taken back, one open — beside other hires, analysed, and EXPLAINed as the app login with the actor set, so the plan
// is the one row security leaves: each question reads the one open ask through `project_asks_open`, never the history through
// `project_asks_engagement`. A CONTROL shows the index is what that takes. Without it, measured: the planner reads EVERY open ask of
// EVERY hire through `project_asks_one_open` (on milestone_id) and keeps the hire's — nine here, one per hire, and in production as
// many as there are hires with an open ask — or, with fewer of those, the hire's history.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q482-${process.pid}-`;
let db, app, customer, contractor, busy, quiet, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

/** A hire as the loader writes one (no notices, no seeding), with one milestone and `answered` asks on it, and `open` open ones. */
async function hireWith(answered, open) {
  const req = (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
                            VALUES ($1, $2, 'مشروع لقياس الطلبات المفتوحة', 'inProgress', now(), now()) RETURNING id`,
  [customer, `${TAG}${++n}`])).rows[0].id;
  const eng = (await inEtl(`INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at) VALUES ($1, $2, $3, now()) RETURNING id`,
    [req, customer, contractor])).rows[0].id;
  await inEtl(`INSERT INTO milestones (engagement_id, by_contractor, title, starts_on, ends_on, amount, state)
               SELECT $1, true, 'مرحلة ' || g, current_date, current_date + 3, 100, 'active' FROM generate_series(1, $2::int) g`,
  [eng, Math.max(open, 1)]);
  // The history: asks answered or taken back, as each door leaves them, spread over the past year.
  await inEtl(`INSERT INTO project_asks (engagement_id, milestone_id, kind, by_contractor, state, reason, asked_at, answered_at)
               SELECT $1, (SELECT id FROM milestones WHERE engagement_id = $1 ORDER BY id LIMIT 1), 'done', g % 2 = 0,
                      CASE WHEN g % 3 = 0 THEN 'rejected' WHEN g % 3 = 1 THEN 'withdrawn' ELSE 'accepted' END,
                      CASE WHEN g % 3 = 0 THEN 'لم تكتمل بعد' END,
                      now() - g * interval '3 hours', now() - g * interval '3 hours' + interval '1 hour'
                 FROM generate_series(1, $2::int) g`, [eng, answered]);
  // The open ones: one per milestone, as project_asks_one_open allows.
  await inEtl(`INSERT INTO project_asks (engagement_id, milestone_id, kind, by_contractor)
               SELECT $1, m.id, 'done', true FROM (SELECT id FROM milestones WHERE engagement_id = $1 ORDER BY id LIMIT $2) m`, [eng, open]);
  return eng;
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  const mk = async (k) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${k}`, `حساب ${k}`])).rows[0].id;
  customer = await mk('c'); contractor = await mk('k');
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
  busy = await hireWith(3000, 1);
  quiet = await hireWith(40, 0);
  for (let i = 0; i < 8; i++) await hireWith(150, 1);
  await db.query('ANALYZE project_asks'); await db.query('ANALYZE milestones'); await db.query('ANALYZE engagements');
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** The questions core asks, over the hire `$1`. */
const QUESTIONS = {
  // hireMilestones' read of the open asks.
  page: `SELECT k.id, k.kind, k.milestone_id, k.by_contractor, k.asked_at FROM project_asks k
          WHERE k.engagement_id = $1 AND k.state = 'open' ORDER BY k.asked_at DESC, k.id DESC LIMIT 50`,
  // hireCardSql's `waits_for_me`, over the hire's own row.
  card: `SELECT EXISTS (SELECT 1 FROM project_asks k WHERE k.engagement_id = e.id AND k.state = 'open'
                          AND k.by_contractor <> (e.contractor_id = app_account_id())) AS w
           FROM engagements e WHERE e.id = $1`,
};

/** Every node of a plan. */
const nodes = (n) => [n, ...(n.Plans ?? []).flatMap(nodes)];
/** The plan of `sql` over `hire`, as the app login with the customer signed in: [the indexes it read project_asks through, the
 *  rows those scans returned]. */
async function planOf(sql, hire) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [customer]);
    const plan = (await app.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`, [hire])).rows[0]['QUERY PLAN'][0].Plan;
    const scans = nodes(plan).filter((n) => n['Relation Name'] === 'project_asks');
    return { via: [...new Set(scans.map((n) => n['Index Name'] ?? n['Node Type']))].sort(), rows: scans.reduce((s, n) => s + Number(n['Actual Rows']) * Number(n['Actual Loops']), 0) };
  } finally { await app.query('ROLLBACK'); }
}

describe('0482: the open asks of one hire are read through their own index', () => {
  test('the index is there, on the hire, holding only the open asks', async () => {
    const { rows } = await db.query(`SELECT indexdef FROM pg_indexes WHERE indexname = 'project_asks_open'`);
    assert.equal(rows.length, 1);
    assert.match(rows[0].indexdef, /ON public\.project_asks USING btree \(engagement_id\) WHERE \(state = 'open'::text\)$/);
  });

  for (const [name, sql] of Object.entries(QUESTIONS)) {
    test(`${name}: a hire with 3,000 asks in its history reads its one open ask, through project_asks_open`, async () => {
      const busyPlan = await planOf(sql, busy);
      assert.deepEqual(busyPlan, { via: ['project_asks_open'], rows: 1 });
      const quietPlan = await planOf(sql, quiet);
      assert.deepEqual(quietPlan, { via: ['project_asks_open'], rows: 0 }, 'a hire with none reads none');
    });
  }

  // As the owner, inside the transaction that dropped it (a DDL lock no other session can read past), so nothing else ever sees
  // the table without its index.
  test('CONTROL: without the index the page\'s question reads more than the hire\'s one open ask (dropped inside a rolled-back transaction)', async () => {
    await db.query('BEGIN');
    try {
      await db.query('DROP INDEX project_asks_open');
      const plan = (await db.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${QUESTIONS.page}`, [busy])).rows[0]['QUERY PLAN'][0].Plan;
      const read = nodes(plan).filter((n) => n['Relation Name'] === 'project_asks')
        .reduce((s, n) => s + Number(n['Actual Rows']) * Number(n['Actual Loops']) + Number(n['Rows Removed by Filter'] ?? 0) * Number(n['Actual Loops']), 0);
      assert.ok(read > 1, `without the index the page's read touched ${read} asks`);
    } finally { await db.query('ROLLBACK'); }
  });
});
