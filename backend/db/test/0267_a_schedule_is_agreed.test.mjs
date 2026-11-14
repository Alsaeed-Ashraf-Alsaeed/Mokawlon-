// منصة مقاولون — 0267: the payment schedule's doors are named, the oracles collapse, and every
// move tells the other side (E1–E4, E6). What the doors DO is 0060's suite; this file holds
// what 0267 added.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552180075', contractor: '+966552180076', stranger: '+966552180077' };
const NAMES = { customer: 'سالم العتيبي', contractor: 'مقاول الشرق', stranger: 'غريب' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, NAMES[k]])).rows[0].id;
    if (k !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
let n = 0;
/** A hired project, through the doors: the customer's decision hires the contractor. */
const hired = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين', 'open', now(), now()) RETURNING id`, [ids.customer, `e-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
  return req;
};
const THREE = JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'العظم', amount: 120000 }, { id: 's3', title: 'التشطيب', amount: 80000 }]);
const drafted = async () => { const req = await hired(); await asApp(ids.customer, 'SELECT plan_open($1)', [req]); await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, THREE]); return req; };
const version = async (req) => (await db.query('SELECT structure_version::text AS v FROM project_plans WHERE request_id = $1', [req])).rows[0].v;
const accepted = async () => { const req = await drafted(); await asApp(ids.contractor, 'SELECT plan_accept($1, $2::bigint)', [req, await version(req)]); return req; };
const stage = async (req, key) => (await db.query('SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = $2', [req, key])).rows[0].id;
const move = (who, s, next, note = null) => asApp(who, 'SELECT plan_stage_move($1, $2::stage_status, $3, NULL) AS s', [s, next, note]);
const told = async (who, req) => (await db.query("SELECT title, body, actor_id, by_system, type::text AS type FROM notifications WHERE account_id = $1 AND target_id = $2 AND type = 'serviceRequested' ORDER BY created_at", [who, req])).rows;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

describe('0267 names, oracle, grants', () => {
  test('every refusal in the five doors and the matrix trigger is named, and none is a real constraint', async () => {
    const { rows } = await db.query(`SELECT proname, count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
      FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
      WHERE proname IN ('plan_open', 'plan_save_structure', 'plan_accept', 'plan_close', 'plan_stage_move', 'trg_plan_stage_move') GROUP BY 1 ORDER BY 1`);
    assert.equal(rows.length, 6);
    let total = 0;
    for (const r of rows) { assert.ok(Number(r.raises) >= 2, `${r.proname}: ${r.raises}`); assert.equal(Number(r.named), Number(r.raises), `${r.proname} has an unnamed raise`); total += Number(r.raises); }
    assert.ok(total >= 32, `0060 carried 32 raises; ${total} now`);
    for (const name of ['plan_request_required', 'request_is_yours', 'plan_exists', 'plan_needs_hire', 'plan_missing', 'plan_customer', 'stages_required', 'stages_list',
      'stages_min', 'too_many_stages', 'plan_finished', 'stage_started_kept', 'stage_started_frozen', 'plan_required', 'plan_contractor', 'version_required',
      'plan_empty', 'plan_changed', 'plan_accepted', 'stage_started', 'move_required', 'plan_party', 'stage_missing', 'plan_unaccepted', 'photos_contractor', 'photos_full', 'photo_https', 'stage_move_forbidden', 'handover_kept'])
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, `${name} collides with a real constraint`);
  });
  test('a stranger gets the missing answer from every door, and cannot tell a schedule from no schedule', async () => {
    const req = await drafted();
    await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);  // the draft's own notice
    const s1 = await stage(req, 's1');
    for (const [door, params] of [["SELECT plan_open($1)", [req]], ["SELECT plan_save_structure($1, $2::jsonb)", [req, THREE]],
      ["SELECT plan_accept($1, 1)", [req]], ["SELECT plan_close($1)", [req]]]) {
      const exists = await refusalOf(() => asApp(ids.stranger, door, params));
      const missing = await refusalOf(() => asApp(ids.stranger, door, [NOWHERE, ...params.slice(1)]));
      assert.equal(exists.code, '23503', door); assert.deepEqual(exists, missing, `${door}: a stranger can tell a schedule from none`);
    }
    const there = await refusalOf(() => move(ids.stranger, s1, 'inProgress')), gone = await refusalOf(() => move(ids.stranger, NOWHERE, 'inProgress'));
    assert.deepEqual(there, { code: '42501', constraint: 'plan_party' }); assert.deepEqual(there, gone, 'a stranger can tell a milestone from none');
    // The OTHER party gets the real refusal — and a missing milestone is named for a party.
    assert.deepEqual(await refusalOf(() => asApp(ids.contractor, 'SELECT plan_save_structure($1, $2::jsonb)', [req, THREE])), { code: '42501', constraint: 'plan_customer' });
    assert.deepEqual(await refusalOf(() => asApp(ids.contractor, 'SELECT plan_close($1)', [req])), { code: '42501', constraint: 'plan_customer' });
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT plan_accept($1, 1)', [req])), { code: '42501', constraint: 'plan_contractor' });
    assert.deepEqual(await refusalOf(() => move(ids.customer, NOWHERE, 'approved')), { code: '42501', constraint: 'plan_party' }, 'a party asking about a milestone that is nobody\'s gets the party answer');
    assert.equal((await told(ids.contractor, req)).length + (await told(ids.customer, req)).length, 0, 'a refusal told somebody');
  });
  test('the doors are the app\'s; the matrix trigger is nobody\'s to call', async () => {
    for (const sig of ['plan_open(uuid)', 'plan_save_structure(uuid,jsonb)', 'plan_accept(uuid,bigint)', 'plan_close(uuid)', 'plan_stage_move(uuid,stage_status,text,text[])']) {
      const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
      assert.deepEqual(g, { app: true, worker: false, ro: false }, sig);
    }
  });
});

describe('0267 every step is told, in the cubit\'s words', () => {
  test('a first draft, a redraft, and a save that changes nothing', async () => {
    const req = await hired();
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, THREE]);
    let t = await told(ids.contractor, req);
    assert.deepEqual(t.map((x) => [x.title, x.body, x.actor_id, x.by_system]), [['خطة دفعات جديدة', 'أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك', ids.customer, false]]);
    await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, THREE]);
    assert.equal((await told(ids.contractor, req)).length, 1, 'an untouched save told the contractor the plan changed');
    await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 150000 }])]);
    t = await told(ids.contractor, req);
    assert.equal(t.length, 2); assert.equal(t[1].body, 'تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى');
    assert.equal((await told(ids.customer, req)).length, 0, 'the customer was told about their own draft');
  });
  test('the acceptance, then each move: started and submitted → the customer; sent back, approved and paid → the contractor (0387: starting and sending back told nobody)', async () => {
    const req = await drafted();
    await asApp(ids.contractor, 'SELECT plan_accept($1, $2::bigint)', [req, await version(req)]);
    let c = await told(ids.customer, req);
    assert.deepEqual(c.map((x) => [x.title, x.body, x.actor_id]), [['تمت الموافقة على الخطة', `${NAMES.contractor} وافق على خطة المراحل والدفعات`, ids.contractor]]);
    const s1 = await stage(req, 's1');
    assert.equal((await move(ids.contractor, s1, 'inProgress')).rows[0].s, 'inProgress');
    c = await told(ids.customer, req);
    assert.deepEqual([c[1].title, c[1].body, c[1].actor_id], ['بدأ تنفيذ مرحلة', 'بدأ المقاول تنفيذ مرحلة "الأساسات"', ids.contractor]);
    assert.equal((await move(ids.contractor, s1, 'submitted', 'تم صب الأساسات')).rows[0].s, 'submitted');
    c = await told(ids.customer, req);
    assert.deepEqual([c[2].title, c[2].body], ['مرحلة بانتظار الاعتماد', 'أنهى المقاول مرحلة "الأساسات" وبانتظار اعتمادك']);
    // Sent back: the contractor is told (0387). Then submitted again, approved, paid.
    assert.equal((await move(ids.customer, s1, 'inProgress')).rows[0].s, 'inProgress');
    assert.deepEqual((await told(ids.contractor, req)).slice(1).map((x) => [x.title, x.body, x.actor_id]),
      [['المرحلة لم تكتمل بعد', 'أعاد العميل مرحلة "الأساسات" لاستكمالها', ids.customer]]);
    await move(ids.contractor, s1, 'submitted');
    assert.equal((await move(ids.customer, s1, 'approved')).rows[0].s, 'approved');
    assert.equal((await move(ids.customer, s1, 'paid')).rows[0].s, 'paid');
    const k = await told(ids.contractor, req);
    assert.deepEqual(k.slice(1).map((x) => [x.title, x.body, x.actor_id]),
      [['المرحلة لم تكتمل بعد', 'أعاد العميل مرحلة "الأساسات" لاستكمالها', ids.customer],
       ['تم اعتماد المرحلة', 'اعتمد العميل مرحلة "الأساسات"', ids.customer], ['تم تأكيد السداد', 'أكد العميل سداد دفعة مرحلة "الأساسات"', ids.customer]]);
    assert.equal((await told(ids.customer, req)).length, 4, 'the customer was told about their own approval or payment');
  });
  test('a long title is cut at forty; a move to the same status tells nobody twice', async () => {
    const req = await hired();
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    const long = 'أ'.repeat(60);
    await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 'x', title: long, amount: 1000 }])]);
    await asApp(ids.contractor, 'SELECT plan_accept($1, $2::bigint)', [req, await version(req)]);
    const s = await stage(req, 'x');
    await move(ids.contractor, s, 'inProgress'); await move(ids.contractor, s, 'submitted');
    // One long word: no whole word to cut back to, so forty, then «…» (0454's notice_cut; «...» until then).
    assert.equal((await told(ids.customer, req)).at(-1).body, `أنهى المقاول مرحلة "${'أ'.repeat(40)}…" وبانتظار اعتمادك`);
    await move(ids.contractor, s, 'submitted', 'ملاحظة');
    assert.equal((await told(ids.customer, req)).length, 3, 'the same status again told the customer again (the start and the submission are the three, with the acceptance)');
  });
  test('the loader walks a schedule and tells nobody', async () => {
    const req = await drafted();
    await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
    const s1 = await stage(req, 's1');
    await asEtl('SELECT plan_accept($1, $2::bigint)', [req, await version(req)]);
    await asEtl("SELECT plan_stage_move($1, 'inProgress')", [s1]); await asEtl("SELECT plan_stage_move($1, 'submitted')", [s1]);
    await asEtl("SELECT plan_stage_move($1, 'approved')", [s1]);
    await asEtl('SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'العظم', amount: 1 }])]);
    assert.equal((await told(ids.contractor, req)).length + (await told(ids.customer, req)).length, 0);
    assert.equal((await db.query("SELECT status::text AS s FROM plan_stages WHERE id = $1", [s1])).rows[0].s, 'approved');
  });
});

describe('0267 the hole is still shut: the matrix is the trigger\'s, by name', () => {
  test('a contractor cannot approve or pay their own milestone; a customer cannot start or submit one', async () => {
    const req = await accepted();
    const s1 = await stage(req, 's1');
    for (const [who, next] of [['customer', 'inProgress'], ['contractor', 'approved'], ['contractor', 'paid']])
      assert.deepEqual(await refusalOf(() => move(ids[who], s1, next)), { code: '23514', constraint: 'stage_move_forbidden' }, `${who} → ${next}`);
    await move(ids.contractor, s1, 'inProgress');
    assert.deepEqual(await refusalOf(() => move(ids.customer, s1, 'submitted')), { code: '23514', constraint: 'stage_move_forbidden' });
    await move(ids.contractor, s1, 'submitted');
    for (const next of ['approved', 'paid']) assert.deepEqual(await refusalOf(() => move(ids.contractor, s1, next)), { code: '23514', constraint: 'stage_move_forbidden' }, next);
    assert.equal((await db.query("SELECT status::text AS s FROM plan_stages WHERE id = $1", [s1])).rows[0].s, 'submitted');
  });
  // G6 (0381): a finished project's draft is work after the handover, and changing what was handed over is
  // `handover_kept`; a milestone of the handover still does not move (`plan_finished`).
  test('starting needs an acceptance, and a finished project is a record — by name', async () => {
    const req = await drafted();
    const s1 = await stage(req, 's1');
    assert.deepEqual(await refusalOf(() => move(ids.contractor, s1, 'inProgress')), { code: '23514', constraint: 'plan_unaccepted' });
    // Accepted, then finished: the acceptance check comes first in the door (0060's order), so
    // a finished project's answer is only reachable past it.
    await asApp(ids.contractor, 'SELECT plan_accept($1, $2::bigint)', [req, await version(req)]);
    await db.query("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [req]);
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'x', amount: 1 }])])), { code: '23514', constraint: 'handover_kept' });
    assert.deepEqual(await refusalOf(() => move(ids.contractor, s1, 'inProgress')), { code: '23514', constraint: 'plan_finished' });
  });
});
