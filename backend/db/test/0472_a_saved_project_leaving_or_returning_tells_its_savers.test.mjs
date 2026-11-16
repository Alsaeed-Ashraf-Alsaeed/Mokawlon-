// منصة مقاولون — 0472, a contractor who saved a project is told when it leaves the board or comes back (the owner, 16 Nov 2026:
// «tell everyone about evevrything», savers included). The customer's own door (request_set_open) on the app role, never ETL.
//
//   P  closed: «مشروع محفوظ لم يعد متاحًا» to a saver with no stake, the project as target; reopened: «عاد مشروع محفوظ متاحًا».
//   D  a saver who holds a quote, or an invitation, is not told by this (their own path tells them), so never twice.
//   N  the customer and a stranger are told nothing by this; E  the loader's history tells nobody.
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
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_saved_project_leaving_or_returning_tells_its_savers.sql'));
const TAG = `q472-${process.pid}-`;
let db, app, n = 0;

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
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM saved_requests WHERE account_id IN (${mine})`,
    `DELETE FROM request_invitations WHERE contractor_id IN (${mine})`,
    `DELETE FROM applications WHERE contractor_id IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM contractor_profiles WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const titles = async (who, req) => (await db.query(
  "SELECT title FROM notifications WHERE account_id = $1 AND target_id = $2 AND title LIKE '%محفوظ%' ORDER BY created_at", [who, req])).rows.map((r) => r.title);

let C, S, Q, I, X;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  C = await mk('عميل 472', false); S = await mk('حافظ فقط'); Q = await mk('حافظ ومقدّم'); I = await mk('حافظ ومدعو'); X = await mk('غريب');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const project = async () => {
  const req = (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'ترميم واجهة فيلا', 'open', now(), now()) RETURNING id`, [C, `${TAG}${++n}`])).rows[0].id;
  for (const who of [S, Q, I]) await inEtl('INSERT INTO saved_requests (account_id, request_id) VALUES ($1, $2)', [who, req]);
  await inEtl("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 40000)", [req, Q]);
  await inEtl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [req, I]);
  return req;
};

describe('P, D and N', () => {
  test('closed then reopened tells the saver with no stake; a quote holder and an invitee are not told by this', async () => {
    const req = await project();
    await asApp(C, 'SELECT request_set_open($1, false)', [req]);
    await asApp(C, 'SELECT request_set_open($1, true)', [req]);
    assert.deepEqual(await titles(S, req), ['مشروع محفوظ لم يعد متاحًا', 'عاد مشروع محفوظ متاحًا']);
    for (const who of [Q, I, C, X]) assert.deepEqual(await titles(who, req), [], 'told on their own path, or not at all');
  });
});

describe('E', () => {
  test('a close the loader writes tells nobody', async () => {
    const req = await project();
    await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [req]);
    assert.deepEqual(await titles(S, req), []);
  });
});
