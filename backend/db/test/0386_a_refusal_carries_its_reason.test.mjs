// منصة مقاولون — 0386: the contractor's refusal of the customer's ask to delete an agreed schedule may say why, and the
// customer's notice carries it; an agreement takes none. Every notice calls the schedule «خطة الدفعات», as the screens
// do. Through the doors as the app calls them, as the app login.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183735', contractor: '+966552183736', stranger: '+966552183737' };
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
/** A hired project with a schedule the contractor accepted, and the customer's standing ask to delete it. */
const asked = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `r-${process.pid}-${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
  await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }])]);
  await asApp(ids.contractor, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
  await asApp(ids.customer, 'SELECT plan_close_ask($1)', [req]);
  return req;
};
const answer = (req, agree, reason) => asApp(ids.contractor, 'SELECT plan_close_answer($1, $2, $3) AS closed', [req, agree, reason]);
const REFUSED = 'رفض المقاول حذف خطة المراحل والدفعات، فبقيت كما هي';
const toldCustomer = async (req) => (await db.query(
  `SELECT title, body, actor_id FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'رُفض طلب حذف الخطة' ORDER BY id`,
  [ids.customer, req])).rows;
const askStands = async (req) => (await db.query('SELECT close_asked_at IS NOT NULL AS a FROM project_plans WHERE request_id = $1', [req])).rows[0]?.a ?? null;

describe('0386 a refusal carries its reason', () => {
  test('a refusal with a reason: the customer is told it, on one line, trimmed; the ask goes as before', async () => {
    const req = await asked();
    assert.equal((await answer(req, false, '  تم شراء مواد\n\nالمرحلة الأولى\t ونتفاهم على تعديلها  ')).rows[0].closed, false);
    assert.equal(await askStands(req), false);
    assert.deepEqual(await toldCustomer(req), [{ title: 'رُفض طلب حذف الخطة',
      body: `${REFUSED}. السبب: تم شراء مواد المرحلة الأولى ونتفاهم على تعديلها`, actor_id: ids.contractor }]);
  });

  test('no reason, an empty one, or only whitespace: the notice is the one 0385 sent, word for word', async () => {
    for (const reason of [null, '', ' \n\t ']) {
      const req = await asked();
      await answer(req, false, reason);
      assert.deepEqual((await toldCustomer(req)).map((r) => r.body), [REFUSED], JSON.stringify(reason));
    }
    // The two-argument call the clients made before 0386 is the same door.
    const req = await asked();
    assert.equal((await asApp(ids.contractor, 'SELECT plan_close_answer($1, false) AS closed', [req])).rows[0].closed, false);
    assert.deepEqual((await toldCustomer(req)).map((r) => r.body), [REFUSED]);
  });

  test('a reason is cut at 300 characters, inside the notice body\'s 500', async () => {
    const req = await asked();
    await answer(req, false, `${'س'.repeat(300)}ص`);
    const [row] = await toldCustomer(req);
    // One long word: three hundred, then «…» (0454's notice_cut; until then cut with no mark).
    assert.equal(row.body, `${REFUSED}. السبب: ${'س'.repeat(300)}…`);
    assert.ok(row.body.length <= 500);
  });

  test('an agreement with a reason is refused by name, and deletes nothing: the ask and the schedule stand', async () => {
    const req = await asked();
    await assert.rejects(() => answer(req, true, 'لا بأس'), refused('reason_on_refusal'));
    assert.equal(await askStands(req), true);
    // CONTROL: whitespace is no reason, so the agreement is taken, and its notice is «حُذفت خطة الدفعات».
    assert.equal((await answer(req, true, '  ')).rows[0].closed, true);
    assert.equal(await askStands(req), null);
    assert.deepEqual((await db.query(
      `SELECT title, body FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'حُذفت خطة الدفعات'`, [ids.customer, req])).rows,
      [{ title: 'حُذفت خطة الدفعات', body: 'وافق المقاول على حذف خطة الدفعات.' }]);
  });

  test('who may is unchanged: the customer and a stranger are refused, with a reason or without', async () => {
    const req = await asked();
    await assert.rejects(() => asApp(ids.customer, 'SELECT plan_close_answer($1, false, $2)', [req, 'سبب']), refused('plan_contractor'));
    await assert.rejects(() => asApp(ids.stranger, 'SELECT plan_close_answer($1, false, $2)', [req, 'سبب']), refused('plan_missing'));
    assert.equal(await askStands(req), true);
    assert.deepEqual(await toldCustomer(req), []);
  });

  test('no function the database holds says «جدول الدفعات» any more: the schedule is «خطة الدفعات» in every notice', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
        WHERE ns.nspname = 'public' AND p.prosrc LIKE '%جدول الدفعات%' ORDER BY 1`);
    assert.deepEqual(rows, []);
    // CONTROL: the probe sees the words it looks for — the new ones are where 0386 wrote them.
    const { rows: now } = await db.query(
      `SELECT p.proname AS name FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
        WHERE ns.nspname = 'public' AND p.prosrc LIKE '%حُذفت خطة الدفعات%' ORDER BY 1`);
    assert.deepEqual(now.map((r) => r.name), ['plan_close', 'plan_close_answer']);
  });

  test('catalogue: one answer door, the three-argument one, a definer with its search_path, the app\'s alone', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, p.prosecdef AS definer, p.proconfig AS cfg,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.proname IN ('plan_close_answer', 'plan_close') ORDER BY 1`);
    assert.deepEqual(rows, ['plan_close(uuid)', 'plan_close_answer(uuid,boolean,text)'].map((sig) => ({
      sig, definer: true, cfg: ['search_path=public'], app: true, worker: false, ro: false, anyone: false })));
  });
});
