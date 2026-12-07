// منصة مقاولون — 0544 (pathwalk D5, the payment-plan removal): the payment plan is retired, and every row it wrote is kept.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OWNER, 27 Nov 2026, first-hand: «the payemnt plan remove it , but keep the notifcations as they are»; and 17 Sep 2026:
// delete = mark only, erase nothing. The migration is found by its NAME, never by its number (the number is decided at landing).
// The plan is pathwalk/plan-r5/D-payment-plan.md 5.1.1, with REVIEW-D's S1 (the sequence), S3 (one trigger per statement) and S6
// (a re-hire leaves a kept plan where it was).
//
//   A  the catalogue: no plan door or plan trigger function is left, nothing but the upload sweep names a plan table, and the
//      board view, the party check and the due-date index are gone. The five tables and their sequence are the owner's alone:
//      row security on with no policy, and no privilege of any kind, on a table or a column, for the app, ro, worker or PUBLIC.
//      CONTROL: the same reads find the app's grant and a policy on a live table, and the sweep by the body search.
//   B  as the app role signed in, and as ro: reading each table, or the sequence, is 42501; calling each old door is 42883.
//   C  the triggers on the five tables are exactly the three kept; the history still refuses a change; a kept photo's upload
//      is held, is not let go and is never listed by the sweep. CONTROL: a free upload let go two hours ago is listed.
//   D  kept rows are inert: a stage marked paid completes nothing; a project finishes with an unpaid kept stage (alone, its
//      contractor suspended) and with an unaccepted one (by both, through the close request); a hire with a started kept stage
//      is un-hired; a re-hire of another contractor leaves the kept plan where it was (S6); cancelling the project and deleting
//      the customer's account keep every row.
//   E  the two replaced definers' grants (replacing one strips them here): request_complete the app's alone;
//      trg_application_approval nobody's.
//   M  the migration's text: one trigger per DROP TRIGGER, no CASCADE, no IF EXISTS, and nothing outside a function body that
//      erases a row.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const MIGRATIONS = new URL('../migrations/', import.meta.url);
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_the_payment_plan_is_retired_and_its_rows_are_kept\.sql$/.test(f));
const TAG = `p544-${process.pid}-`;
const TABLES = ['project_plans', 'plan_stages', 'plan_stage_photos', 'plan_stage_events', 'stage_transitions'];
const SEQ = 'plan_structure_version_seq';
const CLIENTS = ['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker', 'public'];
const PLAN_WORDS = String.raw`\m(project_plans|plan_stages|plan_stage_[a-z_]+|plan_board|stage_transitions|plan_role_of|plan_structure_version_seq)\M`;
const Z = '00000000-0000-4000-8000-000000000544';
// Every door 0544 dropped, called the way a client would have called it.
const DOORS = [
  ['plan_open(uuid)', 'SELECT plan_open($1::uuid)'],
  ['plan_save_structure(uuid,jsonb)', "SELECT plan_save_structure($1::uuid, '[]'::jsonb)"],
  ['plan_accept(uuid,bigint)', 'SELECT plan_accept($1::uuid, 1::bigint)'],
  ['plan_close(uuid)', 'SELECT plan_close($1::uuid)'],
  ['plan_close_ask(uuid)', 'SELECT plan_close_ask($1::uuid)'],
  ['plan_close_withdraw(uuid)', 'SELECT plan_close_withdraw($1::uuid)'],
  ['plan_close_answer(uuid,boolean,text)', 'SELECT plan_close_answer($1::uuid, true, NULL::text)'],
  ['plan_stage_move(uuid,stage_status,text,text[])', "SELECT plan_stage_move($1::uuid, 'paid'::stage_status, NULL::text, NULL::text[])"],
  ['plan_stage_photos_set(uuid,uuid[])', "SELECT plan_stage_photos_set($1::uuid, '{}'::uuid[])"],
  ['plan_recount(uuid)', 'SELECT plan_recount($1::uuid)'],
  ['plan_role_of(uuid)', 'SELECT plan_role_of($1::uuid)'],
];
const TRIGGER_FNS = ['trg_plan_stage_move()', 'trg_plan_stages_structure()', 'trg_plan_totals()', 'trg_project_plans_version()'];
const DROPPED_TRIGGERS = ['plan_stage_move', 'plan_stages_structure', 'plan_totals', 'project_plans_version'];

let db, app, ro, worker;
let n = 0;
const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** `sql` as the app role signed in as `who`, in a transaction of its own (what the API's withActor gives a request). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0].v;
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED');
    await db.query(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  assert.equal(FILES.length, 1, `the migration is not found by its name: ${FILES.join(', ')}`);
  db = await connect(OWNER_URL);
  app = await connect(OWNER_URL.replace('mokawlon_owner', 'mokawlon_app'));
  ro = await connect(OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro'));
  worker = await connect(OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker'));
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await ro.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_ro');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await ro?.end(); await worker?.end(); } });

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const quote = async (req, k) => (await db.query(
  "INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id", [req, k])).rows[0].id;
/** A hire made as production makes it: a quote approved by the customer through the door. */
async function hire() {
  const c = await mk('عبدالله', false); const k = await mk('مؤسسة البناء');
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي مع دورة مياه', 'open', now(), now()) RETURNING id`, [c, `${TAG}${++n}`])).rows[0].id;
  const q = await quote(req, k);
  await asApp(c, "SELECT application_decide($1, 'approved')", [q]);
  const eng = (await db.query('SELECT id FROM engagements WHERE application_id = $1', [q])).rows[0].id;
  return { c, k, req, q, eng };
}
/**
 * A KEPT plan, as the doors left one: the doors are gone (0544), so it is planted as the owner. `stages` are [status, amount];
 * `accepted` writes the contractor's acceptance; `photo` attaches a held upload to the first stage; one move is recorded.
 */
async function keptPlan(h, { stages, accepted = true, photo = false }) {
  const total = stages.reduce((s, [, a]) => s + a, 0);
  const paid = stages.filter(([st]) => st === 'paid').reduce((s, [, a]) => s + a, 0);
  await db.query(`INSERT INTO project_plans (request_id, contractor_id, engagement_id, accepted_by_contractor_at, accepted_total, total_amount, paid_amount)
    VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END, CASE WHEN $4 THEN $5::numeric END, $5, $6)`, [h.req, h.k, h.eng, accepted, total, paid]);
  const ids = [];
  for (const [i, [st, amount]] of stages.entries()) {
    ids.push((await db.query(`INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, status)
      VALUES ($1, $2, $3, $4, $5, $6::stage_status) RETURNING id`, [h.req, i + 1, `s${i + 1}`, `المرحلة ${i + 1}`, amount, st])).rows[0].id);
  }
  await db.query(`INSERT INTO plan_stage_events (stage_id, ordinal, from_status, to_status, moved_by, actor_id)
    VALUES ($1, 1, 'pending', $2::stage_status, 'contractor', $3)`, [ids[0], stages[0][0] === 'pending' ? 'inProgress' : stages[0][0], h.k]);
  let upload = null;
  if (photo) {
    upload = (await db.query(`INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
      VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [h.k, `stages/${h.k}/${TAG}${++n}.webp`])).rows[0].id;
    await db.query(`INSERT INTO plan_stage_photos (stage_id, ordinal, url, added_by, upload_id) VALUES ($1, 1, $2, $3, $4)`,
      [ids[0], `https://x/${TAG}${n}.webp`, h.k, upload]);
  }
  return { stages: ids, upload };
}
/** Every kept row of one project's plan, as the owner reads it, so a before and an after compare whole. */
const kept = async (req) => (await db.query(`SELECT
    (SELECT to_jsonb(p) - 'updated_at' FROM project_plans p WHERE p.request_id = $1) AS plan,
    (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.ordinal) FROM plan_stages s WHERE s.plan_id = $1) AS stages,
    (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.ordinal) FROM plan_stage_photos x JOIN plan_stages s ON s.id = x.stage_id WHERE s.plan_id = $1) AS photos,
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM plan_stage_events e JOIN plan_stages s ON s.id = e.stage_id WHERE s.plan_id = $1) AS events,
    (SELECT count(*)::int FROM stage_transitions) AS transitions`, [req])).rows[0];
/** The project, its hire's end, and the contractor's credits for it. */
const state = async (req) => (await db.query(
  `SELECT r.status::text AS status, bool_or(e.completed_at IS NOT NULL) AS done,
          (SELECT count(*)::int FROM contractor_jobs_done j JOIN engagements x ON x.id = j.engagement_id WHERE x.request_id = r.id) AS credits
     FROM requests r LEFT JOIN engagements e ON e.request_id = r.id WHERE r.id = $1 GROUP BY r.id`, [req])).rows[0];
const OPEN = { status: 'inProgress', done: false, credits: 0 };
const DONE = { status: 'completed', done: true, credits: 1 };

describe('0544 A — the catalogue', () => {
  test('no plan door or trigger function is left; the board, the party check and the due-date index are gone', async () => {
    const named = await db.query(`SELECT p.oid::regprocedure::text AS f FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
       WHERE s.nspname = 'public' AND (p.proname LIKE 'plan\\_%' OR p.proname LIKE 'trg\\_plan\\_%') ORDER BY 1`);
    assert.deepEqual(named.rows, [], 'a plan function is still in the catalogue');
    for (const sig of [...DOORS.map(([s]) => s), ...TRIGGER_FNS]) {
      assert.equal(await one('SELECT to_regprocedure($1)::text AS v', [sig]), null, `${sig} still resolves`);
    }
    for (const rel of ['plan_board', 'plan_stages_due']) assert.equal(await one('SELECT to_regclass($1)::text AS v', [rel]), null, `${rel} is still there`);
    // CONTROL: the same reads find what stays.
    assert.equal(await one("SELECT to_regprocedure('request_complete(uuid,text)')::text AS v"), 'request_complete(uuid,text)');
    for (const t of [...TABLES, SEQ]) assert.equal(await one('SELECT to_regclass($1)::text AS v', [t]), t, `${t} was dropped: its rows are the owner's`);
  });

  test('nothing but the upload sweep names a plan table: no function body, and no view', async () => {
    const fns = await db.query(`SELECT p.oid::regprocedure::text AS f FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
       WHERE s.nspname = 'public' AND p.prosrc ~ $1 ORDER BY 1`, [PLAN_WORDS]);
    // CONTROL in the answer itself: the search finds the one body that must still name them (a kept photo is never swept).
    assert.deepEqual(fns.rows.map((r) => r.f), ['uploads_detached(integer)']);
    const views = await db.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
       WHERE s.nspname = 'public' AND c.relkind IN ('v', 'm') AND pg_get_viewdef(c.oid) ~ $1`, [PLAN_WORDS]);
    assert.deepEqual(views.rows, []);
    // CONTROL: the view search reads views (a live one names the table it reads).
    assert.ok(await one(`SELECT count(*)::int AS v FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
       WHERE s.nspname = 'public' AND c.relkind = 'v' AND pg_get_viewdef(c.oid) ~ '\\mrequests\\M'`) > 0, 'the view search read nothing');
  });

  test('the five tables and the sequence are the owner\'s alone: row security on, no policy, no privilege for anyone else', async () => {
    for (const t of TABLES) {
      assert.equal(await one('SELECT relrowsecurity AS v FROM pg_class WHERE oid = $1::regclass', [t]), true, `${t} lost row security`);
      assert.equal(await one('SELECT count(*)::int AS v FROM pg_policy WHERE polrelid = $1::regclass', [t]), 0, `${t} still has a policy`);
      for (const who of CLIENTS) {
        for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
          assert.equal(await one('SELECT has_table_privilege($1, $2, $3) AS v', [who, t, p]), false, `${who} may ${p} ${t}`);
        }
        for (const p of ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) {
          assert.equal(await one('SELECT has_any_column_privilege($1, $2, $3) AS v', [who, t, p]), false, `${who} may ${p} a column of ${t}`);
        }
      }
      const grantees = await db.query(`SELECT DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS who
         FROM pg_class c, aclexplode(c.relacl) a WHERE c.oid = $1::regclass`, [t]);
      assert.deepEqual(grantees.rows.map((r) => r.who).filter((w) => w !== 'mokawlon_owner'), [], `${t} is granted to someone`);
    }
    for (const who of CLIENTS) {
      for (const p of ['USAGE', 'SELECT', 'UPDATE']) {
        assert.equal(await one('SELECT has_sequence_privilege($1, $2, $3) AS v', [who, SEQ, p]), false, `${who} may ${p} ${SEQ} (S1)`);
      }
    }
    // CONTROL: the same reads find a live table's grant and policy, and the owner's own hold on the sequence.
    assert.equal(await one("SELECT has_table_privilege('mokawlon_app', 'requests', 'SELECT') AS v"), true);
    assert.ok(await one("SELECT count(*)::int AS v FROM pg_policy WHERE polrelid = 'requests'::regclass") > 0);
    assert.equal(await one("SELECT has_sequence_privilege('mokawlon_owner', $1, 'USAGE') AS v", [SEQ]), true);
  });
});

describe('0544 B — a client cannot reach them', () => {
  test('as the app role signed in, and as ro: every table and the sequence answer 42501', async () => {
    const h = await hire();
    for (const t of TABLES) {
      assert.deepEqual(await refusal(() => asApp(h.c, `SELECT 1 FROM ${t} LIMIT 1`)), { code: '42501', constraint: null }, `the app read ${t}`);
      assert.deepEqual(await refusal(() => ro.query(`SELECT 1 FROM ${t} LIMIT 1`)), { code: '42501', constraint: null }, `ro read ${t}`);
    }
    assert.equal((await refusal(() => asApp(h.c, `SELECT nextval('${SEQ}')`))).code, '42501');
    // CONTROL: the same connection reads a live table.
    assert.equal((await asApp(h.c, 'SELECT count(*)::int AS v FROM requests WHERE id = $1', [h.req])).rows[0].v, 1);
  });

  test('every old door answers «does not exist» (42883), not «permission denied»', async () => {
    const h = await hire();
    for (const [sig, sql] of DOORS) {
      assert.equal((await refusal(() => asApp(h.c, sql, [Z]))).code, '42883', `${sig} answered otherwise`);
    }
    // CONTROL: a door that stays answers by its name.
    assert.deepEqual(await refusal(() => asApp(h.k, 'SELECT request_complete($1)', [h.req])), { code: '23503', constraint: 'request_is_yours' });
  });
});

describe('0544 C — the three triggers that stay, and what they keep', () => {
  test('the triggers on the five tables are exactly the three kept', async () => {
    const { rows } = await db.query(`SELECT c.relname AS t, g.tgname AS name, g.tgfoid::regproc::text AS fn FROM pg_trigger g
       JOIN pg_class c ON c.oid = g.tgrelid WHERE NOT g.tgisinternal AND c.relname = ANY($1) ORDER BY 1, 2`, [TABLES]);
    assert.deepEqual(rows, [
      { t: 'plan_stage_events', name: 'plan_stage_events_append_only', fn: 'deny_change' },
      { t: 'plan_stage_photos', name: 'uploads_hold', fn: 'uploads_hold' },
      { t: 'project_plans', name: 'project_plans_touch', fn: 'touch_updated_at' },
    ]);
  });

  test('the history is still a record: a kept move is neither changed nor deleted, even by the owner', async () => {
    const h = await hire();
    const p = await keptPlan(h, { stages: [['paid', 100000]] });
    const ev = (await db.query('SELECT id FROM plan_stage_events WHERE stage_id = $1', [p.stages[0]])).rows[0].id;
    assert.deepEqual(await refusal(() => db.query("UPDATE plan_stage_events SET note = 'x' WHERE id = $1", [ev])), { code: '42501', constraint: 'append_only' });
    assert.deepEqual(await refusal(() => db.query('DELETE FROM plan_stage_events WHERE id = $1', [ev])), { code: '42501', constraint: 'append_only' });
    assert.equal(await one('SELECT count(*)::int AS v FROM plan_stage_events WHERE id = $1 AND note IS NULL', [ev]), 1);
  });

  test('a kept photo\'s upload is held, is not let go, and the sweep never lists it; a free one let go is listed', async () => {
    const h = await hire();
    const { upload } = await keptPlan(h, { stages: [['approved', 100000]], photo: true });
    assert.equal(await one('SELECT held_by AS v FROM uploads WHERE id = $1', [upload]), 1, 'the kept photo does not hold its upload');
    assert.deepEqual(await refusal(() => db.query('UPDATE uploads SET detached_at = now() WHERE id = $1', [upload])), { code: '23514', constraint: 'upload_still_held' });
    const free = (await db.query(`INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
      VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [h.k, `stages/${h.k}/${TAG}free.webp`])).rows[0].id;
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [free]);
    const swept = (await worker.query('SELECT id FROM uploads_detached(10000)')).rows.map((r) => r.id);
    assert.ok(swept.includes(free), 'CONTROL: the sweep did not list a free upload let go two hours ago');
    assert.ok(!swept.includes(upload), 'the sweep listed a kept photo\'s upload');
    // Its second wall, read from its body: a hold lost later (uploads_hold dropped) still leaves the photo unswept.
    assert.match(await one("SELECT prosrc AS v FROM pg_proc WHERE oid = 'uploads_detached(integer)'::regprocedure"),
      /NOT EXISTS \(SELECT 1 FROM plan_stage_photos i WHERE i\.upload_id = u\.id\)/);
  });
});

describe('0544 D — kept rows are inert', () => {
  test('a stage marked paid completes nothing: no project, no hire, no credit, and no total moves', async () => {
    const h = await hire();
    const p = await keptPlan(h, { stages: [['paid', 100000], ['inProgress', 200000]] });
    await db.query("UPDATE plan_stages SET status = 'paid' WHERE id = $1", [p.stages[1]]);
    assert.deepEqual(await state(h.req), OPEN);
    assert.deepEqual(await db.query('SELECT paid_amount::int AS paid, total_amount::int AS total, completed_at FROM project_plans WHERE request_id = $1', [h.req])
      .then((r) => r.rows[0]), { paid: 100000, total: 300000, completed_at: null }, 'a totals trigger still runs');
  });

  test('a project finishes alone once its contractor cannot answer, with an unpaid kept stage or an unaccepted kept plan, and its plan stays as it was', async () => {
    // One shape for each refusal 0544 took out of request_complete: request_plan_unpaid, then request_plan_unaccepted.
    for (const shape of [{ stages: [['paid', 100000], ['pending', 200000]] }, { stages: [['pending', 300000]], accepted: false }]) {
      const h = await hire();
      await keptPlan(h, shape);
      const before_ = await kept(h.req);
      await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [h.k]);
      try { await asApp(h.c, 'SELECT request_complete($1)', [h.req]); }
      finally { await db.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [h.k]); }
      assert.deepEqual(await state(h.req), DONE, JSON.stringify(shape));
      assert.deepEqual(await kept(h.req), before_);
    }
  });

  test('a project with an unaccepted kept plan closes by both, through the close request, and its plan stays as it was', async () => {
    const h = await hire();
    await keptPlan(h, { stages: [['pending', 300000]], accepted: false });
    const before_ = await kept(h.req);
    const chat = await one('SELECT engagement_chat($1) AS v', [h.eng]);
    const ask = (await asApp(h.c, 'SELECT outcome, ask::text AS ask FROM project_close_ask($1)', [chat])).rows[0];
    assert.ok(ask.ask, `the close request was not filed: ${ask.outcome}`);
    await asApp(h.k, 'SELECT outcome FROM project_ask_answer($1, true, NULL, NULL)', [ask.ask]);
    assert.deepEqual(await state(h.req), DONE);
    assert.deepEqual(await kept(h.req), before_);
  });

  test('a hire whose kept plan has a started stage is un-hired, and the plan stays as it was', async () => {
    const h = await hire();
    await keptPlan(h, { stages: [['inProgress', 300000]] });
    const before_ = await kept(h.req);
    await asApp(h.c, "SELECT application_decide($1, 'pending')", [h.q]);
    assert.equal(await one('SELECT cancelled_at IS NOT NULL AS v FROM engagements WHERE id = $1', [h.eng]), true, 'the hire was not ended');
    assert.equal(await one('SELECT status::text AS v FROM requests WHERE id = $1', [h.req]), 'open');
    assert.deepEqual(await kept(h.req), before_);
  });

  test('S6: a re-hire of another contractor leaves the kept plan with the contractor, the hire and the acceptance it had', async () => {
    const h = await hire();
    // Nothing started: the state in which 0479 re-pointed a kept plan to the next contractor and cleared its acceptance.
    await keptPlan(h, { stages: [['pending', 300000]] });
    const before_ = await kept(h.req);
    await asApp(h.c, "SELECT application_decide($1, 'pending')", [h.q]);
    const k2 = await mk('مؤسسة أخرى');
    const q2 = await quote(h.req, k2);
    await asApp(h.c, "SELECT application_decide($1, 'approved')", [q2]);
    assert.equal(await one('SELECT count(*)::int AS v FROM engagements WHERE request_id = $1 AND contractor_id = $2 AND cancelled_at IS NULL', [h.req, k2]), 1,
      'CONTROL: the second contractor was not hired');
    const after_ = await kept(h.req);
    assert.deepEqual(after_, before_);
    assert.equal(after_.plan.contractor_id, h.k);
    assert.equal(after_.plan.engagement_id, h.eng);
    assert.notEqual(after_.plan.accepted_by_contractor_at, null);
  });

  test('cancelling the project, then deleting the customer\'s account, keeps every row of its plan', async () => {
    const h = await hire();
    await keptPlan(h, { stages: [['paid', 100000], ['inProgress', 200000]], photo: true });
    const before_ = await kept(h.req);
    assert.equal(before_.photos.length, 1); assert.equal(before_.events.length, 1);
    await asApp(h.c, 'SELECT request_cancel($1)', [h.req]);
    assert.equal(await one('SELECT status::text AS v FROM requests WHERE id = $1', [h.req]), 'closed', 'CONTROL: the project was not cancelled');
    assert.deepEqual(await kept(h.req), before_);
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.account_id', $1, true)", [h.c]); await db.query('SELECT account_delete($1)', [h.c]); await db.query('COMMIT'); }
    catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await one('SELECT deleted_at IS NOT NULL AS v FROM accounts WHERE id = $1', [h.c]), true, 'CONTROL: the account was not deleted');
    assert.deepEqual(await kept(h.req), before_);
  });
});

describe('0544 E — the replaced definers keep the grants they had', () => {
  test('request_complete is the app\'s alone; trg_application_approval is nobody\'s', async () => {
    const may = (who, f) => one('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS v', [who, f]);
    assert.equal(await may('mokawlon_app', 'request_complete(uuid,text)'), true, 'the app lost request_complete');
    for (const who of ['mokawlon_ro', 'mokawlon_worker', 'public']) assert.equal(await may(who, 'request_complete(uuid,text)'), false, `${who} may finish a project`);
    for (const who of CLIENTS) assert.equal(await may(who, 'trg_application_approval()'), false, `${who} may call the hire trigger`);
  });
});

describe('0544 M — the migration\'s own text', () => {
  const sql = () => readFileSync(new URL(FILES[0], MIGRATIONS), 'utf8');
  /** The statements outside every function body, comments taken out. */
  const outside = () => sql().replace(/\$function\$[\s\S]*?\$function\$/g, '$function$…$function$').replace(/--[^\n]*/g, '');

  test('one trigger per DROP TRIGGER, the four that go, each with its function', () => {
    const drops = [...sql().matchAll(/^DROP TRIGGER\b(.*)$/gm)].map((m) => m[0]);
    assert.deepEqual(drops.map((d) => (/^DROP TRIGGER (\w+) ON (\w+);$/.exec(d) ?? [d])[1]).sort(), [...DROPPED_TRIGGERS].sort(), drops.join('\n'));
    for (const t of DROPPED_TRIGGERS) assert.match(sql(), new RegExp(`^DROP FUNCTION trg_${t}\\(\\);$`, 'm'));
  });

  test('no CASCADE, no IF EXISTS, and nothing outside a body that erases a row or a table', () => {
    const text = outside();
    assert.doesNotMatch(text, /\bCASCADE\b/i);
    assert.doesNotMatch(text, /\bIF EXISTS\b/i);
    assert.doesNotMatch(text, /\b(DELETE\s+FROM|TRUNCATE|DROP\s+TABLE|DROP\s+SEQUENCE|DROP\s+TYPE|UPDATE\s+\w+\s+SET)\b/i);
    // CONTROL: the text read is the migration's (its drops are in it), and the bodies were what was taken out.
    assert.match(text, /^DROP FUNCTION plan_recount\(uuid\);$/m);
    assert.match(sql(), /UPDATE requests SET status = 'completed'/);
    assert.doesNotMatch(text, /UPDATE requests SET status = 'completed'/);
  });
});
