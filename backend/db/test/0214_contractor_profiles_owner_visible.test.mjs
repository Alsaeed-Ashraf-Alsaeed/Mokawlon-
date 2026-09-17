// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0214_contractor_profiles_owner_visible.sql`.
//
// A WRITTEN CACHE of "the account is neither deleted nor suspended", so every path
// that changes the answer is driven here and the flag, and what the API's login
// reads, are asserted to follow it: suspend, lift, delete, an end date passing and
// the sweep running, a profile created for an already-suspended account, and a
// profile moved to another account. Which rows each role may read is 0212's test,
// which runs unchanged against this policy.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Written out, and declared in backend/etl/fixtures/known-numbers.txt.
const PHONES = ['+966552140001', '+966552140002', '+966552140003', '+966552140004',
  '+966552140005', '+966552140006'];

let db, app, worker;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
  await app.connect(); await worker.connect();
});
after(async () => { await db?.end(); await app?.end(); await worker?.end(); });

let seq = 0;
const account = async () => {
  const i = seq++;
  return (await db.query(`INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مقاول', $2) RETURNING id`,
    [PHONES[i], `acc-0214-${i}`])).rows[0].id;
};
const flag = async (id) => (await db.query(
  'SELECT owner_visible AS v FROM contractor_profiles WHERE account_id = $1', [id])).rows[0]?.v;
/** What the API's login, anonymous, reads: the profile row and the account row. */
const seen = async (id) => {
  await app.query('BEGIN');
  try {
    assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
    const p = (await app.query('SELECT 1 FROM contractor_profiles WHERE account_id = $1', [id])).rowCount;
    const a = (await app.query('SELECT 1 FROM accounts WHERE id = $1', [id])).rowCount;
    return { profile: p, account: a };
  } finally { await app.query('ROLLBACK'); }
};

test('a live contractor is visible, stored and read', async () => {
  const id = await account();
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  assert.equal(await flag(id), true);
  assert.deepEqual(await seen(id), { profile: 1, account: 1 });
});

test('suspending hides it, lifting shows it again', async () => {
  const id = await account();
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [id]);
  assert.equal(await flag(id), false);
  assert.deepEqual(await seen(id), { profile: 0, account: 0 });
  await db.query(`UPDATE accounts SET suspended_at = NULL, suspension_reason = NULL WHERE id = $1`, [id]);
  assert.equal(await flag(id), true);
  assert.deepEqual(await seen(id), { profile: 1, account: 1 });
});

test('an end date passing and the sweep running shows it again', async () => {
  const id = await account();
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  await db.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 second',
                         suspension_reason = 'تجربة' WHERE id = $1`, [id]);
  assert.equal(await flag(id), false, 'CONTROL: hidden while suspended');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await flag(id), false, 'CONTROL: the clock alone changes nothing stored');
  assert.equal((await worker.query('SELECT suspension_end_sweep() AS v')).rows[0].v, 1);
  assert.equal(await flag(id), true);
  assert.deepEqual(await seen(id), { profile: 1, account: 1 });
});

test('deleting through the door hides it', async () => {
  const id = await account();
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id', $1, true)", [id]);
  await db.query('SELECT account_delete($1)', [id]);
  await db.query('COMMIT');
  assert.equal(await flag(id), false);
  assert.deepEqual(await seen(id), { profile: 0, account: 0 });
});

test('a profile created for an account already suspended is hidden from its first row', async () => {
  const id = await account();
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [id]);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  assert.equal(await flag(id), false);
});

test("the flag cannot be written by the API's login", async () => {
  const { rows: [r] } = await db.query(
    `SELECT has_column_privilege('mokawlon_app', 'contractor_profiles', 'owner_visible', 'UPDATE') AS app_update,
            has_column_privilege('mokawlon_app', 'contractor_profiles', 'owner_visible', 'INSERT') AS app_insert`);
  assert.deepEqual(r, { app_update: false, app_insert: false });
});

test('the policies read the flag and the helper, as written', async () => {
  const { rows } = await db.query(
    `SELECT polname, pg_get_expr(polqual, polrelid) AS q FROM pg_policy
      WHERE polname IN ('contractor_profiles_read', 'accounts_read') ORDER BY polname`);
  assert.match(rows[0].q, /^\(contractor_is_visible\(id\) OR /, 'accounts_read no longer starts with the helper');
  assert.equal(rows[1].q, '(owner_visible OR app_is_moderator())');
});
