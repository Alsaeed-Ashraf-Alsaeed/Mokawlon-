// منصة مقاولون — 0376 (NOTIFY-ALL B): the other side of a payment schedule is told when it is closed or a milestone
// gets its pictures — called as the clients call them. Opening one is told by the first draft's own notice (0267), so
// the open itself adds none.
// 0376 also made `quote_refiled_tells_customer`, the re-filed quote's door; nothing has called it since 0515 (an offer is
// sent once) and the migration that drops it (found by its name, `…the_two_notice_writers_nothing_calls_are_dropped`) took
// its test with it; that migration's own test says it is gone. The two schedule grants it asserted alongside stay below.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183685', contractor: '+966552183686', stranger: '+966552183687' };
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
let n = 0;
/** A hired project, through the doors; the quote's id with it. */
const hired = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `b-${process.pid}-${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  return { req, q };
};
const told = async (who, req) => (await db.query(
  `SELECT type::text, title, body, target_type::text, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND target_id = $2 AND title = ANY($3) ORDER BY id`,
  [who, req, ['فُتح جدول الدفعات', 'خطة دفعات جديدة', 'حُذفت خطة الدفعات', 'صور جديدة لمرحلة في مشروعك', 'تم تحديث عرض سعر على مشروعك']])).rows;
let u = 0;
const upload = async (who) => (await db.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
   VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [who, `stages/${who}/b-${++u}.webp`])).rows[0].id;

describe('0376 the other side of a schedule is told', () => {
  test('B3: closing a schedule tells the hired contractor, as the customer\'s doing; opening adds nothing to the draft\'s own notice; the customer is not told', async () => {
    const { req } = await hired();
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    assert.deepEqual(await told(ids.contractor, req), [], 'the open told the contractor on top of the draft');
    await asApp(ids.customer, 'SELECT plan_close($1)', [req]);
    assert.deepEqual(await told(ids.contractor, req), [{ type: 'serviceRequested', title: 'حُذفت خطة الدفعات', body: 'حذف العميل خطة الدفعات.',
      target_type: 'request', actor_id: ids.customer, by_system: false }]);
    assert.deepEqual(await told(ids.customer, req), []);
  });

  test('a refused open or close tells nobody: a stranger\'s, a second open, a close after acceptance', async () => {
    const { req } = await hired();
    await assert.rejects(() => asApp(ids.stranger, 'SELECT plan_open($1)', [req]));
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    await assert.rejects(() => asApp(ids.customer, 'SELECT plan_open($1)', [req]));
    await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }])]);
    await asApp(ids.contractor, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
    await assert.rejects(() => asApp(ids.customer, 'SELECT plan_close($1)', [req]), (e) => e.constraint === 'plan_accepted');
    assert.deepEqual((await told(ids.contractor, req)).map((r) => r.title), ['خطة دفعات جديدة']);
  });

  test('B4: a milestone\'s pictures tell the customer, its title in the body — once a quarter hour per milestone; a set left empty, or the customer\'s refused try, tells nobody', async () => {
    const { req } = await hired();
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'الهيكل', amount: 100000 }])]);
    const [s1, s2] = await Promise.all(['s1', 's2'].map(async (k) => (await db.query('SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = $2', [req, k])).rows[0].id));
    const set = (who, ups, stage = s1) => asApp(who, 'SELECT outcome FROM plan_stage_photos_set($1, $2::uuid[])', [stage, ups]);
    assert.equal((await set(ids.contractor, [])).rows[0].outcome, 'set');
    assert.deepEqual(await told(ids.customer, req), [], 'an empty set told the customer');
    await set(ids.contractor, [await upload(ids.contractor)]);
    await set(ids.contractor, [await upload(ids.contractor), await upload(ids.contractor)]);
    assert.deepEqual(await told(ids.customer, req), [{ type: 'serviceRequested', title: 'صور جديدة لمرحلة في مشروعك', body: 'أضاف المقاول صورًا لمرحلة "الأساسات".',
      target_type: 'request', actor_id: ids.contractor, by_system: false }]);
    assert.equal((await set(ids.customer, [await upload(ids.customer)])).rows[0].outcome, 'not_the_contractor');
    await set(ids.contractor, [await upload(ids.contractor)], s2);
    assert.deepEqual((await told(ids.customer, req)).map((r) => r.body), ['أضاف المقاول صورًا لمرحلة "الأساسات".', 'أضاف المقاول صورًا لمرحلة "الهيكل".'],
      'another milestone\'s pictures inside the quarter hour told nobody');
    await db.query("UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = $1 AND target_id = $2", [ids.customer, req]);
    await set(ids.contractor, [await upload(ids.contractor)]);
    assert.equal((await told(ids.customer, req)).length, 3, 'a set a quarter hour later told nobody');
  });

  test('the ETL\'s load tells nobody', async () => {
    const { req } = await hired();
    await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
    await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('SELECT plan_close($1)', [req]);
    await db.query('COMMIT');
    assert.deepEqual(await told(ids.contractor, req), []);
  });
});

describe('0376 the schedule doors keep the app role\'s grant', () => {
  test('plan_close and plan_stage_photos_set: the app role may execute them', async () => {
    for (const f of ['plan_close(uuid)', 'plan_stage_photos_set(uuid,uuid[])']) {
      assert.equal((await db.query("SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS v", [f])).rows[0].v, true, `${f} lost the app's grant`);
    }
  });
});
