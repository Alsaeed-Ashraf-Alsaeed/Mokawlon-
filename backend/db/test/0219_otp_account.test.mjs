// منصة مقاولون — 0219: which account a verified number signs in to, told only to its verifier.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552170016';
const STRANGER = '+966552170017';
const STALE = '+966552170018';
const SPENT = '+966552170019';
const OTHER = '+966552170020';

let db, app;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await db.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[CUSTOMER, STRANGER, STALE, SPENT, OTHER]]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CUSTOMER, STRANGER, STALE, SPENT, OTHER]]);
});
after(async () => {
  await db?.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[CUSTOMER, STRANGER, STALE, SPENT, OTHER]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CUSTOMER, STRANGER, STALE, SPENT, OTHER]]);
  await db?.end(); await app?.end();
});

const bytes = async () => (await db.query('SELECT gen_random_bytes(32) AS v')).rows[0].v;
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
    if (who) await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** A code for the number, issued and verified through the real functions; returns the proof. */
const prove = async (phone) => {
  const code = await bytes();
  const proof = await bytes();
  assert.equal((await asApp(null,
    `SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '60 seconds')`,
    [phone, code])).rows[0].outcome, 'sent');
  assert.equal((await asApp(null, 'SELECT outcome FROM otp_verify($1, $2, sha256($3))', [phone, code, proof]))
    .rows[0].outcome, 'ok');
  return proof;
};
const lookup = (phone, proof) => asApp(null, 'SELECT otp_account($1, sha256($2)) AS v', [phone, proof]);
const refused = (e) => e.code === '42501' && /proof_missing/.test(e.message);

describe('0219 otp_account', () => {
  test('a returning CUSTOMER is found by the caller holding the live proof — and invisible otherwise', async () => {
    const id = (await db.query('INSERT INTO accounts (phone) VALUES ($1) RETURNING id', [CUSTOMER])).rows[0].id;
    // CONTROL: the app role, with no identity, cannot see this account — which is why this exists.
    assert.equal((await asApp(null, 'SELECT count(*)::int AS n FROM accounts WHERE phone = $1', [CUSTOMER]))
      .rows[0].n, 0, 'the app role can see a customer: this function would not be needed');
    const proof = await prove(CUSTOMER);
    assert.equal((await lookup(CUSTOMER, proof)).rows[0].v, id);
  });

  test('a number with no account answers NULL, the "new" answer', async () => {
    assert.equal((await lookup(STRANGER, await prove(STRANGER))).rows[0].v, null);
  });

  test('WITHOUT the proof it answers nothing, alike for a registered number and an unknown one', async () => {
    // A proof nobody minted, for a registered number and for one with no code at all:
    // one error, so the answer cannot tell whether a number has an account.
    await assert.rejects(() => lookup(CUSTOMER, Buffer.alloc(32, 1)), refused);
    await assert.rejects(() => lookup('+966552170099', Buffer.alloc(32, 1)), refused);
    // Another number's proof does not answer for this one.
    await assert.rejects(async () => lookup(CUSTOMER, await prove(OTHER)), refused);
  });

  test('a proof older than fifteen minutes, or already spent on a sign-in, answers nothing', async () => {
    const proof = await prove(STALE);
    await db.query(`UPDATE otp_requests SET verified_at = verified_at - interval '16 minutes' WHERE phone = $1`, [STALE]);
    await assert.rejects(() => lookup(STALE, proof), refused);

    const id = (await db.query('INSERT INTO accounts (phone) VALUES ($1) RETURNING id', [SPENT])).rows[0].id;
    const spent = await prove(SPENT);
    assert.equal((await lookup(SPENT, spent)).rows[0].v, id, 'CONTROL: the proof answered before it was spent');
    await asApp(id, 'SELECT * FROM session_start($1, sha256($2))', [await bytes(), spent]);
    await assert.rejects(() => lookup(SPENT, spent), refused);
  });

  test('a missing argument is refused as a caller error, never answered', async () => {
    const bad = (e) => e.code === '22023';
    await assert.rejects(() => asApp(null, 'SELECT otp_account(NULL, sha256($1))', [Buffer.alloc(32)]), bad);
    await assert.rejects(() => asApp(null, 'SELECT otp_account($1, NULL)', [CUSTOMER]), bad);
  });

  test('granted to the application alone', async () => {
    const may = async (role) => (await db.query(
      `SELECT has_function_privilege($1, 'otp_account(text, bytea)', 'EXECUTE') AS v`, [role])).rows[0].v;
    assert.deepEqual([await may('mokawlon_app'), await may('mokawlon_worker'), await may('mokawlon_ro')],
      [true, false, false]);
  });
});
