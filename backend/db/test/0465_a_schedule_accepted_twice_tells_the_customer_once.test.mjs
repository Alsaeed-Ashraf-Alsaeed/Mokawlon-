// منصة مقاولون — 0465: a schedule accepted twice tells the customer once (the owner's 16 Nov end-to-end check of
// notifications; .git/mokawlon-2a/e2e-notify/server-actions.md 3c-1). Through the doors, as the app role, never in ETL mode.
//
//   O  the contractor accepts, then accepts again (a double tap, a retry): both answer the FIRST stamp, and the customer's
//      inbox holds one «تمت الموافقة على الخطة».
//   M  the file: 0267's statement with the one guard line, and the grants as before.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS);
const FILE = FILES.find((f) => f.endsWith('_a_schedule_accepted_twice_tells_the_customer_once.sql'));
const TAG = `q465-${process.pid}-`;
let db, app, n = 0;
const ids = {};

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
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM project_plans WHERE request_id IN (SELECT id FROM requests WHERE customer_id IN (${mine}))`,
    `DELETE FROM engagements WHERE customer_id IN (${mine}) OR contractor_id IN (${mine})`,
    `DELETE FROM applications WHERE contractor_id IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM contractor_profiles WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await asEtl(sql);
}
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  for (const [k, name] of [['customer', 'عميل الخطة'], ['contractor', 'مقاول الخطة']]) {
    ids[k] = (await asEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  }
  await asEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.contractor]);
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const THREE = JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'العظم', amount: 120000 }]);
/** A hired project with a drafted schedule, through the doors. */
const drafted = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين', 'open', now(), now()) RETURNING id`, [ids.customer, `q465-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 220000) RETURNING id`,
    [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
  await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, THREE]);
  return req;
};
const version = async (req) => (await db.query('SELECT structure_version::text AS v FROM project_plans WHERE request_id = $1', [req])).rows[0].v;
const accept = async (req) => (await asApp(ids.contractor, 'SELECT plan_accept($1, $2::bigint)::text AS at', [req, await version(req)])).rows[0].at;
const toldAccepted = async (req) => (await db.query(
  "SELECT count(*)::int AS c FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'تمت الموافقة على الخطة'",
  [ids.customer, req])).rows[0].c;

describe('O: told once per acceptance', () => {
  test('accepted twice: both calls answer the first stamp, and the customer is told once', async () => {
    const req = await drafted();
    const first = await accept(req);
    assert.equal(await toldAccepted(req), 1, 'CONTROL: the first acceptance is told');
    const again = await accept(req);
    assert.equal(again, first, 'the second call answers the first stamp');
    assert.equal(await toldAccepted(req), 1, 'and tells nobody again');
  });
});

describe('M: the file', () => {
  test('0267\'s statement with the one guard line', () => {
    const src = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const prior = readFileSync(join(MIGRATIONS, FILES.find((f) => f.startsWith('0267_'))), 'utf8');
    const fn = (s) => s.match(/CREATE OR REPLACE FUNCTION plan_accept\([\s\S]*?END \$\$;/)[0];
    const strip = (s) => s.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    const added = strip(fn(src)).split('\n').filter((l) => !strip(fn(prior)).split('\n').includes(l));
    assert.deepEqual(added.map((l) => l.trim()), ['IF at_ <> now() THEN RETURN at_; END IF;']);
  });

  test('grants as before: the app may call it, no other role', async () => {
    for (const [role, can] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal((await db.query("SELECT has_function_privilege($1, 'plan_accept(uuid, bigint)', 'EXECUTE') AS c", [role])).rows[0].c, can, role);
    }
  });
});
