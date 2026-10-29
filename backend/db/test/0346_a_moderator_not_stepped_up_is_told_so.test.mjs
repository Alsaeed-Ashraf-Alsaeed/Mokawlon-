// منصة مقاولون — 0346: the caller's own place on the moderators list, apart from the step-up.
//
// The site's gate over it (W-12a1's adminGate, through core's moderatorStanding) is held over real rows in
// backend/api/test/moderator-standing.db.test.ts. This file holds the database's: on real rows — a stranger, a
// moderator listed and not stepped up, the same moderator stepped up on one sign-in and not on another, a moderator
// revoked with a live elevation, and nobody signed in — app_is_listed_moderator() is the list and app_is_moderator()
// the step-up, and the two differ exactly where the gate needs them to; and the function is a definer that takes no
// argument, granted to the app role alone.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Accounts by a tag on `legacy_phone`, no number: nothing here is phone-shaped.
const TAG = 'mk-0346-';

let db, m, r, s, mOne, mTwo, rOne, sOne;
const asEtl = async (sql, params) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query(sql, params);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const forget = () => asEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await forget();
  const acc = async (tag, n) => (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + tag, n])).rows[0].id;
  const session = async (who) => (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '90 days') RETURNING id`,
    [who, Buffer.from(String(Math.random()))])).rows[0].id;
  // Written as the data load writes accounts with no number to prove.
  await db.query('BEGIN'); await db.query("SELECT set_config('app.role', 'etl', true)");
  try { m = await acc('m', 'مشرف'); r = await acc('r', 'مشرف سابق'); s = await acc('s', 'غريب'); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [m, r]);
  mOne = await session(m); mTwo = await session(m); rOne = await session(r); sOne = await session(s);
  // M stepped up on the first sign-in only; R stepped up, then taken off the list.
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [m, mOne]);
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [r, rOne]);
  await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [r]);
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

/** Both answers, as [who] on [session] — or as nobody. */
const standing = async (who, session) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', 'user', true), set_config('app.session_id', $2, true)",
      [who ?? '', session ?? '']);
    const { rows: [x] } = await db.query('SELECT app_is_listed_moderator() AS listed, app_is_moderator() AS elevated');
    return x;
  } finally { await db.query('ROLLBACK'); }
};

describe('0346 the list, apart from the step-up', () => {
  test('a moderator not stepped up is listed and not elevated — the state the gate draws the step-up form for', async () => {
    assert.deepEqual(await standing(m, mTwo), { listed: true, elevated: false });
  });

  test('the same moderator stepped up on another sign-in: listed and elevated there', async () => {
    assert.deepEqual(await standing(m, mOne), { listed: true, elevated: true });
  });

  test('a moderator taken off the list is neither, though their elevation has not run out', async () => {
    assert.deepEqual(await standing(r, rOne), { listed: false, elevated: false });
    // CONTROL: the elevation is live, so it is the list that says no.
    assert.equal((await db.query('SELECT count(*)::int AS n FROM moderator_elevations WHERE account_id = $1 AND revoked_at IS NULL AND expires_at > now()', [r])).rows[0].n, 1);
  });

  test('a stranger, and nobody signed in, are neither', async () => {
    assert.deepEqual(await standing(s, sOne), { listed: false, elevated: false });
    assert.deepEqual(await standing(null, null), { listed: false, elevated: false });
  });

  test('a definer that takes no argument, STABLE, its search_path pinned, executable by the app role alone', async () => {
    const { rows: [f] } = await db.query(
      `SELECT p.pronargs, p.prosecdef, p.provolatile, p.proconfig FROM pg_proc p
        WHERE p.oid = 'app_is_listed_moderator()'::regprocedure`);
    assert.deepEqual(f, { pronargs: 0, prosecdef: true, provolatile: 's', proconfig: ['search_path=public'] });
    const { rows } = await db.query(
      `SELECT r AS role, has_function_privilege(r, 'app_is_listed_moderator()', 'EXECUTE') AS may
         FROM unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) r ORDER BY r`);
    assert.deepEqual(rows, [{ role: 'mokawlon_app', may: true }, { role: 'mokawlon_ro', may: false }, { role: 'mokawlon_worker', may: false }]);
  });
});
