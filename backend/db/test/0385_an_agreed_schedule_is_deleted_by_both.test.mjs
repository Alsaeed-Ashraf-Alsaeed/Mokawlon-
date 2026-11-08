// منصة مقاولون — 0385 (E7): a payment schedule the contractor agreed to is deleted only with the contractor's agreement.
// The customer asks (plan_close_ask) or takes it back (plan_close_withdraw); the contractor agrees, and it is deleted, or
// refuses, and nothing on it changes (plan_close_answer). While an ask stands no milestone moves. A never-accepted
// schedule is still the customer's alone to delete (plan_close, E6). Everything goes through the doors as the app calls
// them, as the app login.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183728', contractor: '+966552183729', stranger: '+966552183730', other: '+966552183731' };
let db, app, ids = {};
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
    if (k !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refused = (constraint) => (e) => { assert.equal(e.constraint, constraint, e.message); return true; };
let n = 0;
/** A hired project with a two-milestone schedule; accepted by the contractor unless told not to. */
const schedule = async ({ accept = true } = {}) => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `e7-${process.pid}-${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
  await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([
    { id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'التشطيب', amount: 200000 }])]);
  if (accept) await asApp(ids.contractor, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
  return { req, q };
};
const ask = (who, req) => asApp(who, 'SELECT plan_close_ask($1) AS at', [req]);
const withdraw = (who, req) => asApp(who, 'SELECT plan_close_withdraw($1) AS was', [req]);
const answer = (who, req, agree) => asApp(who, 'SELECT plan_close_answer($1, $2) AS closed', [req, agree]);
const stage = async (req, key) => (await db.query('SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = $2', [req, key])).rows[0].id;
const start = async (req, key = 's1') => asApp(ids.contractor, "SELECT plan_stage_move($1, 'inProgress') AS s", [await stage(req, key)]);
/** The schedule as it stands: what an agreeing or refusing answer must or must not touch. */
const state = async (req) => (await db.query(
  `SELECT p.close_asked_at IS NOT NULL AS asked, p.accepted_total::text AS agreed, p.accepted_by_contractor_at IS NOT NULL AS accepted,
          p.structure_version::text AS version, p.total_amount::text AS total,
          (SELECT jsonb_agg(jsonb_build_array(s.stage_key, s.title, s.amount::text, s.status::text) ORDER BY s.ordinal)
             FROM plan_stages s WHERE s.plan_id = p.request_id) AS stages
     FROM project_plans p WHERE p.request_id = $1`, [req])).rows[0] ?? null;
// 0386 renamed the agreement's notice («أُغلق جدول الدفعات» before it): the schedule is «خطة الدفعات» on every screen.
const TITLES = ['طلب حذف خطة الدفعات', 'سُحب طلب حذف الخطة', 'حُذفت خطة الدفعات', 'رُفض طلب حذف الخطة'];
const told = async (who, req) => (await db.query(
  `SELECT type::text, title, body, target_type::text, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND target_id = $2 AND title = ANY($3) ORDER BY id`, [who, req, TITLES])).rows;

describe('0385 an agreed schedule is deleted by both', () => {
  test('the customer asks: the ask is written and the contractor is told; asking again is the same ask and tells nobody', async () => {
    const { req } = await schedule();
    const before_ = await state(req);
    const at = (await ask(ids.customer, req)).rows[0].at;
    assert.ok(at instanceof Date);
    assert.deepEqual(await state(req), { ...before_, asked: true }, 'the ask changed more than the ask');
    assert.deepEqual(await told(ids.contractor, req), [{ type: 'serviceRequested', title: 'طلب حذف خطة الدفعات',
      body: 'يطلب العميل حذف خطة المراحل والدفعات، بانتظار موافقتك', target_type: 'request', actor_id: ids.customer, by_system: false }]);
    assert.deepEqual((await ask(ids.customer, req)).rows[0].at, at, 'a second ask is a new one');
    assert.equal((await told(ids.contractor, req)).length, 1, 'a second ask told the contractor again');
    assert.deepEqual(await told(ids.customer, req), []);
  });

  test('the contractor agrees: the schedule is deleted, milestones with it, and the customer is told', async () => {
    const { req } = await schedule();
    await ask(ids.customer, req);
    assert.equal((await answer(ids.contractor, req, true)).rows[0].closed, true);
    assert.equal(await state(req), null, 'the schedule is still there');
    assert.equal((await db.query('SELECT count(*)::int AS c FROM plan_stages WHERE plan_id = $1', [req])).rows[0].c, 0);
    assert.deepEqual(await told(ids.customer, req), [{ type: 'serviceRequested', title: 'حُذفت خطة الدفعات',
      body: 'وافق المقاول على حذف خطة الدفعات.', target_type: 'request', actor_id: ids.contractor, by_system: false }]);
    // The project goes on: a new schedule can be opened, and starts unagreed.
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    assert.equal((await state(req)).agreed, null);
  });

  test('the contractor refuses: the ask goes and nothing else on the schedule changes; the customer is told; the customer may ask again', async () => {
    const { req } = await schedule();
    const before_ = await state(req);
    await ask(ids.customer, req);
    assert.equal((await answer(ids.contractor, req, false)).rows[0].closed, false);
    assert.deepEqual(await state(req), before_, 'a refusal changed the schedule');
    assert.deepEqual(await told(ids.customer, req), [{ type: 'serviceRequested', title: 'رُفض طلب حذف الخطة',
      body: 'رفض المقاول حذف خطة المراحل والدفعات، فبقيت كما هي', target_type: 'request', actor_id: ids.contractor, by_system: false }]);
    await ask(ids.customer, req);
    assert.equal((await state(req)).asked, true);
    assert.equal((await told(ids.contractor, req)).length, 2, 'the second ask, after a refusal, told nobody');
  });

  test('the customer withdraws: the ask goes, the contractor is told; with nothing asked it is a no-op that tells nobody', async () => {
    const { req } = await schedule();
    assert.equal((await withdraw(ids.customer, req)).rows[0].was, false);
    assert.deepEqual(await told(ids.contractor, req), [], 'withdrawing nothing told the contractor');
    await ask(ids.customer, req);
    assert.equal((await withdraw(ids.customer, req)).rows[0].was, true);
    assert.equal((await state(req)).asked, false);
    assert.deepEqual((await told(ids.contractor, req)).map((r) => [r.title, r.body, r.actor_id]), [
      ['طلب حذف خطة الدفعات', 'يطلب العميل حذف خطة المراحل والدفعات، بانتظار موافقتك', ids.customer],
      ['سُحب طلب حذف الخطة', 'سحب العميل طلب حذف خطة المراحل والدفعات', ids.customer]]);
    // The contractor's page was open on the ask: their answer now finds none.
    await assert.rejects(() => answer(ids.contractor, req, true), refused('close_not_asked'));
    assert.notEqual(await state(req), null);
  });

  test('a never-accepted schedule is not asked about: plan_close deletes it alone, as before (E6)', async () => {
    const { req } = await schedule({ accept: false });
    await assert.rejects(() => ask(ids.customer, req), refused('plan_never_accepted'));
    assert.equal((await state(req)).asked, false);
    await asApp(ids.customer, 'SELECT plan_close($1)', [req]);
    assert.equal(await state(req), null);
  });

  test('after a redraft the schedule is still an agreed one: plan_close refuses, an ask is taken, and the redraft leaves an ask standing', async () => {
    const { req } = await schedule();
    const redraft = () => asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([
      { id: 's1', title: 'الأساسات', amount: 120000 }, { id: 's2', title: 'التشطيب', amount: 200000 }])]);
    await redraft();
    assert.equal((await state(req)).accepted, false, 'the redraft kept the acceptance');
    await assert.rejects(() => asApp(ids.customer, 'SELECT plan_close($1)', [req]), refused('plan_accepted'));
    await ask(ids.customer, req);
    await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 90000 }])]);
    assert.equal((await state(req)).asked, true, 'a redraft took the ask back');
    await asApp(ids.contractor, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
    assert.equal((await state(req)).asked, true, 'an acceptance took the ask back');
  });

  test('while an ask stands no milestone starts; once answered, it does; an ask after a start is refused', async () => {
    const { req } = await schedule();
    await ask(ids.customer, req);
    await assert.rejects(() => start(req), refused('plan_close_asked'));
    assert.deepEqual((await state(req)).stages.map((s) => s[3]), ['pending', 'pending']);
    await answer(ids.contractor, req, false);
    assert.equal((await start(req)).rows[0].s, 'inProgress');
    await assert.rejects(() => ask(ids.customer, req), refused('stage_started'));
    assert.equal((await state(req)).asked, false);
  });

  test('an ask and a start at once: the start waits on the plan row and then sees the ask (the lock 0385 added)', async () => {
    const { req } = await schedule();
    const s1 = await stage(req, 's1');
    const asker = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
    const starter = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
    await asker.connect(); await starter.connect();
    try {
      await asker.query('BEGIN');
      await asker.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.customer]);
      await asker.query('SELECT plan_close_ask($1)', [req]);
      const pid = (await starter.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      await starter.query('BEGIN');
      await starter.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.contractor]);
      let settled = null;
      const started = starter.query("SELECT plan_stage_move($1, 'inProgress') AS s", [s1])
        .then((r) => { settled = { ok: r.rows[0].s }; }, (e) => { settled = { refused: e.constraint }; });
      // The start is inside the window: waiting on a lock while the ask is uncommitted — or, without the lock, already done.
      let waiting = false;
      for (let i = 0; i < 100 && !settled && !waiting; i++) {
        // pg_locks, not pg_stat_activity: another role's wait_event is hidden from this login, an ungranted lock is not.
        waiting = (await db.query('SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS w', [pid])).rows[0].w;
        if (!waiting) await new Promise((r) => setTimeout(r, 50));
      }
      assert.deepEqual({ waiting, settled }, { waiting: true, settled: null }, 'the start did not wait for the ask');
      await asker.query('COMMIT');
      await started;
      await starter.query('ROLLBACK');
      assert.deepEqual(settled, { refused: 'plan_close_asked' });
      assert.deepEqual((await state(req)).stages.map((x) => x[3]), ['pending', 'pending']);
    } finally { await asker.end(); await starter.end(); }
  });

  test('an agreeing answer on a schedule written around the doors with a started milestone is refused, and the schedule stays', async () => {
    const { req } = await schedule();
    await ask(ids.customer, req);
    await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
    await db.query("SELECT plan_stage_move($1, 'inProgress')", [await stage(req, 's1')]);
    await db.query('COMMIT');
    await assert.rejects(() => answer(ids.contractor, req, true), refused('stage_started'));
    assert.equal((await state(req)).asked, true);
  });

  test('who may: the customer asks and withdraws, the contractor answers; a stranger is told there is no schedule', async () => {
    const { req } = await schedule();
    await assert.rejects(() => ask(ids.contractor, req), refused('plan_customer'));
    await assert.rejects(() => ask(ids.stranger, req), refused('plan_missing'));
    await ask(ids.customer, req);
    await assert.rejects(() => withdraw(ids.contractor, req), refused('plan_customer'));
    await assert.rejects(() => withdraw(ids.stranger, req), refused('plan_missing'));
    await assert.rejects(() => answer(ids.customer, req, true), refused('plan_contractor'));
    await assert.rejects(() => answer(ids.stranger, req, true), refused('plan_missing'));
    await assert.rejects(() => answer(ids.other, req, true), refused('plan_missing'));
    await assert.rejects(() => answer(ids.contractor, req, null), refused('answer_required'));
    await assert.rejects(() => ask(ids.customer, null), refused('plan_required'));
    const s = await state(req);
    assert.equal(s.asked, true); assert.notEqual(s, null);
  });

  test('an un-hired contractor answers nothing: plan_role_of needs the live engagement', async () => {
    const { req } = await schedule();
    await ask(ids.customer, req);
    // An approved quote is not un-approved through the customer's door (`quote_move`): the hire ends as a correction does.
    await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
    await db.query("UPDATE engagements SET cancelled_at = now(), cancelled_by = $2, cancel_reason = 'مشي' WHERE request_id = $1", [req, ids.customer]);
    await db.query('COMMIT');
    await assert.rejects(() => answer(ids.contractor, req, true), refused('plan_missing'));
    assert.equal((await state(req)).asked, true);
    // The customer can still take the ask back.
    assert.equal((await withdraw(ids.customer, req)).rows[0].was, true);
  });

  test('an ask exists only on an agreed schedule, whoever writes it', async () => {
    const { req } = await schedule({ accept: false });
    await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
    await assert.rejects(() => db.query('UPDATE project_plans SET close_asked_at = now() WHERE request_id = $1', [req]),
      refused('project_plans_close_ask_agreed'));
    await db.query('ROLLBACK');
  });

  test('catalogue: the three doors are definers with their search_path, the app\'s alone; the column is the app\'s to read', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, p.prosecdef AS definer, p.provolatile AS vol, p.proconfig AS cfg,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.proname IN ('plan_close_ask', 'plan_close_withdraw', 'plan_close_answer') ORDER BY 1`);
    assert.deepEqual(rows, ['plan_close_answer(uuid,boolean,text)', 'plan_close_ask(uuid)', 'plan_close_withdraw(uuid)'].map((sig) => ({
      sig, definer: true, vol: 'v', cfg: ['search_path=public'], app: true, worker: false, ro: false, anyone: false })));
    assert.equal((await db.query("SELECT has_column_privilege('mokawlon_app', 'project_plans', 'close_asked_at', 'SELECT') AS v")).rows[0].v, true);
    assert.equal((await db.query("SELECT has_column_privilege('mokawlon_app', 'project_plans', 'close_asked_at', 'UPDATE') AS v")).rows[0].v, false);
    // plan_stage_move kept its grant through the replace.
    assert.equal((await db.query("SELECT has_function_privilege('mokawlon_app', 'plan_stage_move(uuid,stage_status,text,text[])', 'EXECUTE') AS v")).rows[0].v, true);
  });
});
