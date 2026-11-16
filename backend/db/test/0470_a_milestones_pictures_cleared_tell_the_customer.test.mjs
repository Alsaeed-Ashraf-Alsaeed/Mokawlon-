// منصة مقاولون — 0470, a milestone's pictures cleared tell the customer (the owner, 16 Nov 2026: «tell everyone about
// everything»). Through the doors (0376's way: a hire by the customer's decision, a schedule opened and saved, pictures set by
// the hired contractor), as the app role, never ETL.
//
//   P  pictures set, then cleared: the customer gets «صور جديدة لمرحلة في مشروعك», then «حُذفت صور مرحلة في مشروعك».
//   Z  an empty save of an empty milestone tells nobody (0376's rule stands).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_milestones_pictures_cleared_tell_the_customer.sql'));
const TAG = `q470-${process.pid}-`;
let db, app, n = 0, u = 0;
const ids = {};

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED');
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM plan_stage_photos WHERE stage_id IN (SELECT s.id FROM plan_stages s JOIN requests r ON r.id = s.plan_id WHERE r.customer_id IN (${mine}))`,
      `DELETE FROM project_plans WHERE request_id IN (SELECT id FROM requests WHERE customer_id IN (${mine}))`,
      `DELETE FROM engagements WHERE customer_id IN (${mine}) OR contractor_id IN (${mine})`,
      `DELETE FROM applications WHERE contractor_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM uploads WHERE account_id IN (${mine})`,
      `DELETE FROM contractor_profiles WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  for (const [k, name] of [['customer', 'عميل الصور'], ['contractor', 'مؤسسة البناء']]) {
    ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  }
  await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.contractor]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

/** A hired project with a schedule of one milestone, through the doors (0376's way); its stage id. */
const stage = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `${TAG}${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
    [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
  await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }])]);
  const s = (await db.query("SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = 's1'", [req])).rows[0].id;
  await db.query('DELETE FROM notifications WHERE account_id IN (' + mine + ')');
  return { req, s };
};
const upload = async (who) => (await db.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
   VALUES ($1, 'stage_evidence', $2, 'image/webp', 64, now()) RETURNING id`, [who, `stages/${who}/q470-${++u}.webp`])).rows[0].id;
const set = (s, ups) => asApp(ids.contractor, 'SELECT outcome FROM plan_stage_photos_set($1, $2::uuid[])', [s, ups]);
const told = async (req) => (await db.query(
  'SELECT title, body FROM notifications WHERE account_id = $1 AND target_id = $2 ORDER BY created_at', [ids.customer, req])).rows;

describe('P and Z', () => {
  test('pictures set, then cleared: the customer is told of each', async () => {
    const { req, s } = await stage();
    await set(s, [await upload(ids.contractor), await upload(ids.contractor)]);
    await set(s, []);
    assert.deepEqual(await told(req), [
      { title: 'صور جديدة لمرحلة في مشروعك', body: 'أضاف المقاول صورًا لمرحلة "الأساسات".' },
      { title: 'حُذفت صور مرحلة في مشروعك', body: 'حذف المقاول صور مرحلة "الأساسات".' },
    ]);
  });

  test('an empty save of an empty milestone tells nobody', async () => {
    const { req, s } = await stage();
    assert.equal((await set(s, [])).rows[0].outcome, 'set');
    assert.deepEqual(await told(req), []);
  });
});
