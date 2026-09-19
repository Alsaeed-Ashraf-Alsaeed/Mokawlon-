// منصة مقاولون — 0224: deleting an account needs a code sent to the login number (owner decision BG).
//
// What only the database can show: the app lost the direct door, the new doors refuse what
// they must, and a wrong code is counted and locks. The HTTP sequence is in backend/api.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = '+966552170055';

let db, app, id;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await db.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
  id = (await db.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'حذف', true) RETURNING id`, [PHONE])).rows[0].id;
  await db.query("DELETE FROM rate_limits WHERE scope = 'account_delete_code' AND key = $1", [id]);
});
after(async () => {
  await db?.query("DELETE FROM rate_limits WHERE scope = 'account_delete_code' AND key = $1", [id]);
  await db?.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
  await db?.end(); await app?.end();
});

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
    if (who) await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r.rows[0];
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const alive = async () => (await db.query('SELECT deleted_at IS NULL AS a FROM accounts WHERE id = $1', [id])).rows[0].a;

describe('0224 deleting an account needs a code', () => {
  test('the app may ask for a code and confirm one, and may NOT delete directly; nobody else may do either', async () => {
    const may = async (role, fn) => (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, fn, 'EXECUTE'])).rows[0].v;
    assert.equal(await may('mokawlon_app', 'account_delete(uuid)'), false, 'the app can still delete without a code');
    for (const fn of ['account_delete_code_issue(bytea)', 'account_delete_confirm(bytea)']) {
      assert.deepEqual([await may('mokawlon_app', fn), await may('mokawlon_worker', fn), await may('mokawlon_ro', fn)], [true, false, false], fn);
    }
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      assert.equal((await db.query("SELECT has_table_privilege($1, 'account_delete_codes', 'SELECT') AS v", [role])).rows[0].v, false, role);
    }
    // Built, not only read: the app's direct call is refused.
    await assert.rejects(() => asApp(id, 'SELECT account_delete($1)', [id]), (e) => e.code === '42501');
    assert.equal(await alive(), true);
  });

  test('no caller, and a NULL or short hash, are refused before anything', async () => {
    await assert.rejects(() => asApp(null, "SELECT * FROM account_delete_code_issue(sha256('x'))"), (e) => e.code === '42501');
    await assert.rejects(() => asApp(null, "SELECT * FROM account_delete_confirm(sha256('x'))"), (e) => e.code === '42501');
    await assert.rejects(() => asApp(id, 'SELECT * FROM account_delete_code_issue(NULL)'), (e) => e.code === '22023');
    await assert.rejects(() => asApp(id, "SELECT * FROM account_delete_code_issue('\\x01'::bytea)"), (e) => e.code === '22023');
    await assert.rejects(() => asApp(id, 'SELECT * FROM account_delete_confirm(NULL)'), (e) => e.code === '22023');
  });

  test('five wrong codes lock it, an expired right one deletes nothing, and the right one in time deletes', async () => {
    const right = "sha256('right'::bytea)";
    assert.equal((await asApp(id, `SELECT outcome FROM account_delete_code_issue(${right})`)).outcome, 'sent');
    for (let i = 4; i >= 0; i--) {
      const r = await asApp(id, "SELECT * FROM account_delete_confirm(sha256('wrong'::bytea))");
      assert.deepEqual([r.outcome, r.attempts_remaining], ['wrong_code', i]);
    }
    assert.equal((await asApp(id, `SELECT outcome FROM account_delete_confirm(${right})`)).outcome, 'too_many_attempts');
    assert.equal(await alive(), true, 'deleted past the lockout');
    await db.query(`UPDATE account_delete_codes SET attempts = 0, issued_at = now() - interval '10 minutes', expires_at = now() - interval '1 minute' WHERE account_id = $1`, [id]);
    assert.equal((await asApp(id, `SELECT outcome FROM account_delete_confirm(${right})`)).outcome, 'expired');
    assert.equal(await alive(), true, 'deleted by an expired code');
    await db.query(`UPDATE account_delete_codes SET issued_at = now(), expires_at = now() + interval '5 minutes' WHERE account_id = $1`, [id]);
    assert.equal((await asApp(id, `SELECT outcome FROM account_delete_confirm(${right})`)).outcome, 'deleted');
    assert.equal(await alive(), false);
    // And a deleted account cannot be sent another code: there is nothing left to delete.
    assert.equal((await asApp(id, `SELECT outcome FROM account_delete_code_issue(${right})`)).outcome, 'no_number');
  });
});
