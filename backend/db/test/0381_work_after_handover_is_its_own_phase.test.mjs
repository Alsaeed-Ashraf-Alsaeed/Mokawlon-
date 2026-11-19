// منصة مقاولون — 0381 (G6, owner 7 Nov: "Additions as own phase"): a finished project's milestones stay as they were
// handed over, and the customer adds «أعمال إضافية بعد التسليم» after them, which start, are approved and are paid
// through the same doors. Called as the clients call them, as the app role.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183698', contractor: '+966552183699', stranger: '+966552183700' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect(); await app.connect();
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k === 'contractor' ? 'مؤسسة البناء' : k])).rows[0].id;
    if (k !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED'); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return e.constraint ?? e.message; } };
let n = 0;
const hired = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `g6-${process.pid}-${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  return req;
};
const save = (req, stages, who = ids.customer) => asApp(who, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify(stages)]);
const accept = (req) => asApp(ids.contractor, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
const stage = async (req, key) => (await db.query('SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = $2', [req, key])).rows[0].id;
const move = (who, id, next) => asApp(who, 'SELECT plan_stage_move($1, $2::stage_status)', [id, next]);
const walk = async (id) => { await move(ids.contractor, id, 'inProgress'); await move(ids.contractor, id, 'submitted'); await move(ids.customer, id, 'approved'); await move(ids.customer, id, 'paid'); };
const ORIGINAL = [{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'الهيكل', amount: 200000 }];
const EXTRA = { id: 'x1', title: 'مظلة السيارة', amount: 15000 };
/** A project finished by its schedule: both milestones walked to paid through the doors. */
const finished = async () => {
  const req = await hired();
  await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
  await save(req, ORIGINAL);
  await accept(req);
  for (const k of ['s1', 's2']) await walk(await stage(req, k));
  return req;
};
const state = async (req) => (await db.query(`SELECT r.status::text AS request, p.completed_at IS NOT NULL AS plan_done,
    p.accepted_by_contractor_at IS NOT NULL AS accepted, p.total_amount::int AS total, p.paid_amount::int AS paid,
    (SELECT count(*)::int FROM contractor_jobs_done j JOIN engagements e ON e.id = j.engagement_id WHERE e.request_id = r.id) AS credits,
    (SELECT e.completed_at FROM engagements e WHERE e.request_id = r.id AND e.cancelled_at IS NULL) AS hire_done
    FROM requests r JOIN project_plans p ON p.request_id = r.id WHERE r.id = $1`, [req])).rows[0];
const phases = async (req) => (await db.query('SELECT stage_key, ordinal, status::text AS status, after_handover FROM plan_stages WHERE plan_id = $1 ORDER BY ordinal', [req])).rows
  .map((r) => `${r.ordinal}:${r.stage_key}:${r.status}:${r.after_handover ? 'after' : 'handover'}`);
const toldContractor = async (req) => (await db.query(
  "SELECT body FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'خطة دفعات جديدة' ORDER BY id", [ids.contractor, req])).rows.map((r) => r.body);

describe('0381 work after the handover is its own phase', () => {
  test('the customer adds work after a finished schedule: the handover stays, the addition is marked, the contractor is told, and the request stays finished', async () => {
    const req = await finished();
    const before = await state(req);
    assert.deepEqual({ ...before, hire_done: !!before.hire_done }, { request: 'completed', plan_done: true, accepted: true, total: 300000, paid: 300000, credits: 1, hire_done: true });
    // A client cannot name the phase: the door decides it.
    await save(req, [...ORIGINAL, { ...EXTRA, afterHandover: false }]);
    assert.deepEqual(await phases(req), ['1:s1:paid:handover', '2:s2:paid:handover', '3:x1:pending:after']);
    const now = await state(req);
    assert.deepEqual({ ...now, hire_done: now.hire_done?.toISOString() }, { request: 'completed', plan_done: false, accepted: false, total: 315000, paid: 300000, credits: 1,
      hire_done: before.hire_done.toISOString() });
    assert.equal((await toldContractor(req)).at(-1), 'أضاف العميل أعمالاً إضافية بعد التسليم، بانتظار موافقتك');
  });

  test('the handover is kept: changed, moved, removed, or an addition placed among it — handover_kept, and nothing changes', async () => {
    const req = await finished();
    const was = await phases(req);
    for (const [why, stages] of [
      ['an original retitled', [{ ...ORIGINAL[0], title: 'أساسات' }, ORIGINAL[1], EXTRA]],
      ['an original re-priced', [ORIGINAL[0], { ...ORIGINAL[1], amount: 1 }, EXTRA]],
      ['originals reordered', [ORIGINAL[1], ORIGINAL[0], EXTRA]],
      ['an addition placed before the handover\'s last', [ORIGINAL[0], EXTRA, ORIGINAL[1]]],
      ['an original removed', [ORIGINAL[0], EXTRA]],
      ['a dated original', [{ ...ORIGINAL[0], dueAt: '2026-12-01' }, ORIGINAL[1], EXTRA]],
    ]) assert.equal(await refusal(() => save(req, stages)), 'handover_kept', why);
    assert.deepEqual(await phases(req), was);
    assert.deepEqual(await toldContractor(req), ['أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك']);
    // Drafting is still the customer's, and a stranger still meets no schedule.
    assert.equal(await refusal(() => save(req, [...ORIGINAL, EXTRA], ids.contractor)), 'plan_customer');
    assert.equal(await refusal(() => save(req, [...ORIGINAL, EXTRA], ids.stranger)), 'plan_missing');
  });

  test('the addition walks the matrix after an acceptance, the plan finishes again, and nothing of the handover moves', async () => {
    const req = await finished();
    await save(req, [...ORIGINAL, EXTRA]);
    const x1 = await stage(req, 'x1'), s1 = await stage(req, 's1');
    assert.equal(await refusal(() => move(ids.contractor, x1, 'inProgress')), 'plan_unaccepted');
    await accept(req);
    // The handover is a record: nothing moves it, a paid milestone is no exception, and its evidence is closed.
    assert.equal(await refusal(() => move(ids.customer, s1, 'paid')), 'plan_finished');
    const pic = (await db.query(`INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
      VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [ids.contractor, `stages/${ids.contractor}/g6-${n}.webp`])).rows[0].id;
    const photos = async (id) => (await asApp(ids.contractor, 'SELECT outcome, photos FROM plan_stage_photos_set($1, $2::uuid[])', [id, [pic]])).rows[0];
    assert.deepEqual(await photos(s1), { outcome: 'finished', photos: 0 });
    await walk(x1);
    assert.deepEqual(await photos(x1), { outcome: 'evidence_frozen', photos: 0 }, 'a paid addition is a record too');
    const done = await state(req);
    assert.deepEqual({ ...done, hire_done: !!done.hire_done }, { request: 'completed', plan_done: true, accepted: true, total: 315000, paid: 315000, credits: 1, hire_done: true });
    assert.deepEqual(await phases(req), ['1:s1:paid:handover', '2:s2:paid:handover', '3:x1:paid:after']);
  });

  test('an addition takes its evidence while it is open, and a pending one is redrafted or dropped by the ordinary rules', async () => {
    const req = await finished();
    await save(req, [...ORIGINAL, EXTRA, { id: 'x2', title: 'سور خارجي', amount: 30000 }]);
    await accept(req);
    const x1 = await stage(req, 'x1');
    await move(ids.contractor, x1, 'inProgress');
    const pic = (await db.query(`INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
      VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [ids.contractor, `stages/${ids.contractor}/g6b-${n}.webp`])).rows[0].id;
    assert.deepEqual((await asApp(ids.contractor, 'SELECT outcome, photos FROM plan_stage_photos_set($1, $2::uuid[])', [x1, [pic]])).rows[0], { outcome: 'set', photos: 1 });
    // A started addition is kept as any started milestone is; the pending one goes.
    assert.equal(await refusal(() => save(req, ORIGINAL)), 'stage_started_kept');
    await save(req, [...ORIGINAL, EXTRA]);
    assert.deepEqual(await phases(req), ['1:s1:paid:handover', '2:s2:paid:handover', '3:x1:inProgress:after']);
  });

  test('a project finished without a schedule opens one for the work after it: additions alone; an unhired or a stranger\'s project still cannot', async () => {
    const req = await hired();
    await finishAsHistory(db, req);   // finished as history (0491)
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'completed');
    assert.equal(await refusal(() => asApp(ids.stranger, 'SELECT plan_open($1)', [req])), 'request_is_yours');
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    assert.equal((await db.query('SELECT contractor_id FROM project_plans WHERE request_id = $1', [req])).rows[0].contractor_id, ids.contractor);
    await save(req, [EXTRA]);
    assert.deepEqual(await phases(req), ['1:x1:pending:after']);
    await accept(req);
    await walk(await stage(req, 'x1'));
    const done = await state(req);
    assert.deepEqual({ request: done.request, plan_done: done.plan_done, credits: done.credits }, { request: 'completed', plan_done: true, credits: 1 });
    const open = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
      VALUES ($1, $2, 'x', 'open', now(), now()) RETURNING id`, [ids.customer, `g6-open-${process.pid}-${++n}`])).rows[0].id;
    assert.equal(await refusal(() => asApp(ids.customer, 'SELECT plan_open($1)', [open])), 'plan_needs_hire');
  });

  test('the phase is the doors\' alone: the app writes no milestone, and the column reads to the two parties only', async () => {
    const { rows: [g] } = await db.query(`SELECT has_column_privilege('mokawlon_app', 'plan_stages', 'after_handover', 'UPDATE') AS upd,
      has_column_privilege('mokawlon_app', 'plan_stages', 'after_handover', 'INSERT') AS ins,
      has_column_privilege('mokawlon_app', 'plan_stages', 'after_handover', 'SELECT') AS sel`);
    assert.deepEqual(g, { upd: false, ins: false, sel: true });
    const req = await finished();
    await save(req, [...ORIGINAL, EXTRA]);
    const read = async (who) => (await asApp(who, 'SELECT stage_key, after_handover FROM plan_stages WHERE plan_id = $1 ORDER BY ordinal', [req])).rows;
    assert.deepEqual((await read(ids.contractor)).map((r) => r.after_handover), [false, false, true]);
    assert.deepEqual(await read(ids.stranger), []);
  });
});
