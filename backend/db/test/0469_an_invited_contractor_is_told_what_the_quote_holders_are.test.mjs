// منصة مقاولون — 0469, a contractor invited to quote who never did is told what the quote holders are (the owner, 16 Nov 2026:
// «tell everyone about everything»). The three writers called as the doors call them (the customer on the app role, never ETL).
//
//   E  an edit tells the invited contractor, opening the project; one who was invited AND quoted is told once, as a holder.
//   C  closed, then reopened: told each time.
//   W  withdrawn: told, with no place; the door's count is still the quote holders'.
//   N  a stranger, the customer, and a contractor whose quote was withdrawn are not told by this.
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
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_an_invited_contractor_is_told_what_the_quote_holders_are.sql'));
const TAG = `q469-${process.pid}-`;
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
/** 0511 (L4): request_resubmit and request_edit_tells_applicants have no caller, and EXECUTE is revoked from every app-facing role. What these tests hold is
 *  the BODY, so it is called as the owner role (the definer runs as its owner either way), with the session settings the API gives a request. */
const asBody = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM request_invitations WHERE contractor_id IN (${mine})`,
    `DELETE FROM applications WHERE contractor_id IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM contractor_profiles WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name, contractor = false) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const inbox = async (who) => (await db.query(
  'SELECT title, body, target_type::text AS t, opens::text AS opens FROM notifications WHERE account_id = $1 ORDER BY created_at', [who])).rows;

let C, K, I, J, W, X;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  C = await mk('عميل الدعوة'); K = await mk('صاحب عرض', true); I = await mk('مدعو بلا عرض', true);
  J = await mk('مدعو وقدّم', true); W = await mk('سحب عرضه', true); X = await mk('غريب', true);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

/** An open project of C with: K's pending quote, I invited (no quote), J invited AND quoted, W's withdrawn quote. */
const project = async () => {
  const req = (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين', 'open', now(), now()) RETURNING id`, [C, `${TAG}${++n}`])).rows[0].id;
  for (const k of [K, J]) await inEtl("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 50000)", [req, k]);
  await inEtl("INSERT INTO applications (request_id, contractor_id, message, price, status, withdrawn_at) VALUES ($1, $2, 'عرض', 50000, 'withdrawn', now())", [req, W]);
  for (const k of [I, J]) await inEtl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [req, k]);
  await db.query('DELETE FROM notifications WHERE account_id IN (' + mine + ')');
  return req;
};

describe('E, C, W and N', () => {
  test('an edit tells the invited contractor once, opening the project; the invited holder once, as a holder', async () => {
    const req = await project();
    await asBody(C, 'SELECT request_edit_tells_applicants($1)', [req]);
    assert.deepEqual(await inbox(I), [{ title: 'تم تعديل تفاصيل الطلب', body: 'عدّل عميل الدعوة تفاصيل الطلب الذي دُعيت إليه', t: 'request', opens: null }]);
    assert.equal((await inbox(J)).length, 1, 'invited and quoted: told once, as a holder');
    assert.equal((await inbox(K)).length, 1, 'CONTROL: the holder is told as before');
    for (const who of [C, W, X]) assert.deepEqual(await inbox(who), [], 'N: not the customer, a withdrawn quote, a stranger');
  });

  test('closed, then reopened: the invited contractor is told each time', async () => {
    const req = await project();
    await asApp(C, 'SELECT request_set_open($1, false)', [req]);
    await asApp(C, 'SELECT request_set_open($1, true)', [req]);
    assert.deepEqual((await inbox(I)).map((r) => r.title), ['تم إغلاق الطلب', 'تم إعادة فتح الطلب']);
  });

  test('withdrawn: the invited contractor is told with no place, and the door still counts the quote holders', async () => {
    const req = await project();
    const told = (await asApp(C, 'SELECT request_withdraw_tells_applicants($1) AS n', [req])).rows[0].n;
    assert.equal(Number(told), 2, 'K and J: the holders');
    assert.deepEqual(await inbox(I), [{ title: 'تم حذف الطلب', body: 'تم حذف الطلب الذي دُعيت إليه من قبل عميل', t: null, opens: null }]);
  });
});
