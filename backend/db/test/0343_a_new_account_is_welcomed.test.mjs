// منصة مقاولون — 0343: a new account is welcomed, once, in the transaction that made it.
//
// A3's half (core's register calls the door, and the welcome is in the new account's inbox over HTTP) is held in
// backend/api/test/register-welcome.db.test.ts. This file holds the door's: the copy by role and the blank name's
// stand-in; once in a sign-up however often it is called; never in a later transaction, even after the row is deleted;
// nothing for nobody or for the ETL; and the definer granted to the app role alone.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt; 0160's, 0337's and 0342's tests use them too, earlier in this
// suite, which runs one file at a time.
const A = '+966551100001', B = '+966551100002';

let db;
const asEtl = async (sql, params) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query(sql, params);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const forget = () => asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [[A, B]]);
before(async () => { db = new pg.Client({ connectionString: databaseUrl() }); await db.connect(); await forget(); });
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

/** One transaction that makes an account (a contractor's with its profile) and then runs [then] as that account. */
async function signUp(phone, name, { contractor = false, role = null } = {}, then) {
  await db.query('BEGIN');
  try {
    const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
    if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    await db.query("SELECT set_config('app.account_id', $1, true)", [id]);
    if (role) await db.query("SELECT set_config('app.role', $1, true)", [role]);
    const out = await then(id);
    await db.query('COMMIT');
    return { id, out };
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const welcome = async () => (await db.query('SELECT account_welcome() AS n')).rows[0].n;
const inbox = async (id) => (await db.query(
  'SELECT type::text, title, body, by_system, actor_id, target_type, target_id FROM notifications WHERE account_id = $1', [id])).rows;
const CUSTOMER = 'انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم';
const CONTRACTOR = 'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك';

describe('0343 a new account is welcomed', () => {
  test('a customer and a contractor: the copy by role, by the system, no actor, no target — once, however often it is called', async () => {
    const c = await signUp(A, 'أحمد', {}, async () => [await welcome(), await welcome()]);
    assert.deepEqual(c.out, [1, 0], 'not once');
    assert.deepEqual(await inbox(c.id), [{ type: 'system', title: 'أهلًا بك في مقاولون، أحمد', body: CUSTOMER,
      by_system: true, actor_id: null, target_type: null, target_id: null }]);
    const k = await signUp(B, '  بدر  ', { contractor: true }, welcome);
    assert.equal(k.out, 1);
    assert.deepEqual((await inbox(k.id)).map((r) => [r.title, r.body]), [['أهلًا بك في مقاولون، بدر', CONTRACTOR]]);
    await forget();
  });

  test('NEVER A PUSH: the welcome takes its own push job back; another notice in the same transaction keeps its (CONTROL)', async () => {
    const c = await signUp(A, 'أحمد', {}, async (id) => {
      await welcome();
      await db.query("INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'system', 'تجربة', 'نص', true)", [id]);
    });
    try {
      const { rows } = await db.query(
        `SELECT n.title, EXISTS (SELECT 1 FROM outbox o WHERE o.dedupe_key = 'push:' || n.id::text) AS queued
           FROM notifications n WHERE n.account_id = $1`, [c.id]);
      assert.deepEqual(Object.fromEntries(rows.map((r) => [r.title, r.queued])),
        { 'أهلًا بك في مقاولون، أحمد': false, 'تجربة': true });
    } finally {
      await asEtl("DELETE FROM outbox WHERE aggregate = 'notification' AND payload->>'account' = $1", [c.id]);
      await forget();
    }
  });

  test('a blank name is «أحد المستخدمين», as the app\'s `_name` — blank as either client trims it (app_trim, 0339)', async () => {
    for (const [name, title] of [['', 'أحد المستخدمين'], ['\n\t\u00A0', 'أحد المستخدمين'], ['\u00A0بدر\n', 'بدر']]) {
      const c = await signUp(A, name, {}, welcome);
      assert.equal(c.out, 1, JSON.stringify(name));
      assert.equal((await inbox(c.id))[0].title, `أهلًا بك في مقاولون، ${title}`, JSON.stringify(name));
      await forget();
    }
  });

  test('NEVER IN A LATER TRANSACTION: not again, and not after the row is deleted', async () => {
    const c = await signUp(A, 'أحمد', {}, welcome);
    assert.equal(c.out, 1, 'CONTROL: welcomed in the transaction that made it');
    const later = async () => {
      await db.query('BEGIN');
      try { await db.query("SELECT set_config('app.account_id', $1, true)", [c.id]); return await welcome(); }
      finally { await db.query('COMMIT'); }
    };
    assert.equal(await later(), 0);
    await asEtl('DELETE FROM notifications WHERE account_id = $1', [c.id]);
    assert.equal(await later(), 0, 'a deleted welcome was written again');
    assert.deepEqual(await inbox(c.id), []);
    await forget();
  });

  test('nothing for nobody, and nothing from the ETL', async () => {
    await db.query('BEGIN');
    try { assert.equal(await welcome(), 0, 'nobody'); } finally { await db.query('COMMIT'); }
    const e = await signUp(A, 'أحمد', { role: 'etl' }, welcome);
    assert.equal(e.out, 0);
    assert.deepEqual(await inbox(e.id), []);
    await forget();
  });

  test('the definer granted to the app role alone, volatile, with its search_path, taking no argument', async () => {
    const { rows } = await db.query(
      `SELECT prosecdef, provolatile, proconfig, proacl::text[] AS acl, pronargs
         FROM pg_proc WHERE proname = 'account_welcome'`);
    assert.deepEqual(rows, [{
      prosecdef: true, provolatile: 'v', proconfig: ['search_path=public'],
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner'], pronargs: 0,
    }]);
  });
});
