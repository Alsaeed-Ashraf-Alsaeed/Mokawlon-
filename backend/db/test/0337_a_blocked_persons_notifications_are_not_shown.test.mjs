// منصة مقاولون — 0337: a blocked person's notifications are not counted on the badge.
//
// The list's half (core's K1 leaving the same rows out, inside its query) is held over HTTP in
// backend/api/test/notifications.db.test.ts. This file holds the database's: the badge leaves out a row
// whose actor its reader has blocked, keeps counting a row with no actor and a row from somebody who
// blocked the reader, counts it again once the block is lifted, and is still the definer 0160 granted.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt; 0160_notifications.test.mjs uses them too, earlier in this
// suite, which runs one file at a time.
const A = '+966551100001', B = '+966551100002';

let db, a, b;
const asEtl = async (sql, params) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query(sql, params);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const forget = () => asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [[A, B]]);
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await forget();
  const acc = async (p, n) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [p, n])).rows[0].id;
  a = await acc(A, 'أحمد');
  b = await acc(B, 'بدر');
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

const notify = (to, actor) => db.query(
  "INSERT INTO notifications (account_id, type, title, body, actor_id) VALUES ($1, 'system', 'عنوان', 'نص', $2)", [to, actor]);
/** The badge, as the account asks it (0160's test asks it the same way). */
const badge = async (who) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    return (await db.query('SELECT count, capped FROM notifications_unread_count()')).rows[0];
  } finally { await db.query('COMMIT'); }
};
const block = (blocker, blocked) => asEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [blocker, blocked]);
const unblock = (blocker, blocked) => asEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [blocker, blocked]);

describe('0337 the badge leaves out a blocked person\'s notifications', () => {
  test('counted until the reader blocks their actor, counted again once the block is lifted; a row with no actor always', async () => {
    await notify(a, b); await notify(a, b); await notify(a, null);
    assert.deepEqual(await badge(a), { count: 3, capped: false });
    await block(a, b);
    assert.deepEqual(await badge(a), { count: 1, capped: false });
    // The rows are kept: lifting the block counts them again.
    assert.equal(Number((await db.query('SELECT count(*) AS n FROM notifications WHERE account_id = $1', [a])).rows[0].n), 3);
    await unblock(a, b);
    assert.deepEqual(await badge(a), { count: 3, capped: false });
  });

  test('a block is the reader\'s own: being blocked hides nothing from the one blocked, and one reader\'s block hides nothing from another', async () => {
    await notify(b, a);
    assert.deepEqual(await badge(b), { count: 1, capped: false });
    await block(a, b);
    try {
      assert.deepEqual(await badge(b), { count: 1, capped: false });
      assert.deepEqual(await badge(a), { count: 1, capped: false });
    } finally { await unblock(a, b); }
  });

  test('still the definer 0160 granted to the app role alone, stable, with its search_path', async () => {
    // The replace drops the grant (bootstrap's event trigger), so the migration restates it: the whole list, by name.
    const { rows: [f] } = await db.query(
      `SELECT prosecdef, provolatile, proconfig, proacl::text[] AS acl
         FROM pg_proc WHERE proname = 'notifications_unread_count'`);
    assert.deepEqual(f, {
      prosecdef: true, provolatile: 's', proconfig: ['search_path=public'],
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner'],
    });
  });
});
