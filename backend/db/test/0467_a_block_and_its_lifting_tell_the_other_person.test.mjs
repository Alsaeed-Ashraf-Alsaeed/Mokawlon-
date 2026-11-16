// منصة مقاولون — 0467, a block and its lifting tell the person blocked (the owner, 16 Nov 2026: «tell everyone about
// everything»). Through the doors' own statements (the app role, a signed-in blocker, never ETL), the receiver's inbox read.
//
//   B  blocked: one «تم حظرك» to the person blocked, no actor (the blocker is not named); twice is once (ON CONFLICT inserts
//      no row, so no second notice); the blocker is told nothing.
//   U  lifted: one «أُلغي حظرك»; a lift of no block tells nobody.
//   E  the loader's history (ETL) tells nobody.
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
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_block_and_its_lifting_tell_the_other_person.sql'));
const TAG = `q467-${process.pid}-`;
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
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
// The doors' own statements (core/src/social.ts: M2 / M2b insert, M3 deletes).
const block = (who, whom) => asApp(who, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1) ON CONFLICT DO NOTHING', [whom]);
const lift = (who, whom) => asApp(who, 'DELETE FROM blocks WHERE blocker_id = app_account_id() AND blocked_id = $1', [whom]);
const inbox = async (who) => (await db.query(
  'SELECT title, actor_id, by_system, target_type, opens FROM notifications WHERE account_id = $1 ORDER BY created_at', [who])).rows;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

describe('B and U: the person blocked is told, once, and not by whom', () => {
  test('a block tells the person blocked once, naming nobody; the blocker is told nothing; a lift tells them once', async () => {
    const a = await mk('الحاظر'), b = await mk('المحظور');
    await block(a, b);
    await block(a, b);
    assert.deepEqual(await inbox(b), [{ title: 'تم حظرك', actor_id: null, by_system: true, target_type: null, opens: null }],
      'one notice, no actor: twice is once');
    assert.deepEqual(await inbox(a), [], 'the blocker is told nothing');
    await lift(a, b);
    await lift(a, b);
    assert.deepEqual((await inbox(b)).map((r) => r.title), ['تم حظرك', 'أُلغي حظرك'], 'a lift is told once; a lift of nothing tells nobody');
  });
});

describe('E: the loader\'s history', () => {
  test('a block loaded in ETL mode tells nobody', async () => {
    const a = await mk('أ'), b = await mk('ب');
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [a, b]);
    assert.deepEqual(await inbox(b), []);
  });
});
