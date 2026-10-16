// منصة مقاولون — 0222: a typed contact number is shown only once proved (owner decision BE).
//
// What only the database can show: who may touch what, that the trigger clears a proof for
// ANY writer, and the argument guards. The HTTP sequence is in backend/api (me-routes.db).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

// Declared in backend/etl/fixtures/known-numbers.txt.
const CONTRACTOR = '+966552170046';
const TYPED = '+966552170047';
const OTHER = '+966552170048';

let db, app, id;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await db.query('DELETE FROM accounts WHERE phone = $1', [CONTRACTOR]);
  await db.query("DELETE FROM rate_limits WHERE key = ANY($1)", [[TYPED, OTHER]]);
  id = (await db.query(`INSERT INTO accounts (phone, name, signed_up_as, is_canary)
    VALUES ($1, 'مثبت', 'contractor', true) RETURNING id`, [CONTRACTOR])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id, contact_phone) VALUES ($1, $2)', [id, TYPED]);
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = $1', [CONTRACTOR]);
  await db?.query("DELETE FROM rate_limits WHERE key = ANY($1) OR (scope = 'contact_proof' AND key LIKE $2)", [[TYPED, OTHER], `${id}:%`]);
  await db?.end(); await app?.end();
});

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
const hash = async (s) => (await db.query('SELECT sha256($1::bytea) AS h', [Buffer.from(s)])).rows[0].h;
const proved = async () => (await db.query('SELECT contact_phone_proved_at AS p FROM contractor_profiles WHERE account_id = $1', [id])).rows[0].p;

describe('0222 contact number proof', () => {
  test('the app may READ a proof and never WRITE one, and never touch the pending codes', async () => {
    const col = async (priv) => (await db.query(
      "SELECT has_column_privilege('mokawlon_app', 'contractor_profiles', 'contact_phone_proved_at', $1) AS v", [priv])).rows[0].v;
    assert.deepEqual([await col('SELECT'), await col('UPDATE'), await col('INSERT')], [true, false, false]);
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      for (const priv of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        // Of any column where a column grant can carry the privilege; DELETE has no column form.
        const ask = priv === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
        assert.equal((await db.query(`SELECT ${ask}($1, $2, $3) AS v`, [role, 'contact_proofs', priv])).rows[0].v,
          false, `${role} has ${priv} on contact_proofs`);
      }
    }
    for (const fn of ['contact_proof_issue(text,bytea)', 'contact_proof_verify(text,bytea)']) {
      const may = async (role) => (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, fn, 'EXECUTE'])).rows[0].v;
      assert.deepEqual([await may('mokawlon_app'), await may('mokawlon_worker'), await may('mokawlon_ro')], [true, false, false], fn);
    }
    // Built, not only read from the catalogue: the app's own UPDATE of the column is refused.
    await assert.rejects(() => asApp(id, 'UPDATE contractor_profiles SET contact_phone_proved_at = now() WHERE account_id = $1', [id]),
      (e) => e.code === '42501');
  });

  test('a proof is OF the number in the column: any writer changing it clears it, the owner included', async () => {
    await db.query('UPDATE contractor_profiles SET contact_phone_proved_at = now() WHERE account_id = $1', [id]);
    assert.ok(await proved());
    // Unchanged number, other column: the proof stays.
    await db.query('UPDATE contractor_profiles SET team_size = 3 WHERE account_id = $1', [id]);
    assert.ok(await proved(), 'an unrelated write cleared the proof');
    await db.query('UPDATE contractor_profiles SET contact_phone = $2 WHERE account_id = $1', [id, OTHER]);
    assert.equal(await proved(), null, 'the owner changed the number and the proof stayed');
    // Clearing the number and setting a proof in ONE statement: the trigger wins, no proof.
    await db.query('UPDATE contractor_profiles SET contact_phone = NULL, contact_phone_proved_at = now() WHERE account_id = $1', [id]);
    assert.equal(await proved(), null, 'a proof survived its number being cleared');
    // And a proof set on a row that has no number is refused by the table itself.
    try {
      await assert.rejects(() => db.query(
        'UPDATE contractor_profiles SET contact_phone_proved_at = now() WHERE account_id = $1', [id]),
        (e) => e.code === '23514');
    } finally {
      await db.query('UPDATE contractor_profiles SET contact_phone = $2 WHERE account_id = $1', [id, TYPED]);
    }
  });

  test('a NEW row carries no proof, whoever inserts it — the owner and the loader included', async () => {
    const other = (await db.query(`INSERT INTO accounts (phone, name, signed_up_as, is_canary)
      VALUES ($1, 'آخر', 'contractor', true) RETURNING id`, [OTHER])).rows[0].id;
    try {
      await db.query(`INSERT INTO contractor_profiles (account_id, contact_phone, contact_phone_proved_at,
                        whatsapp_phone, whatsapp_phone_proved_at) VALUES ($1, $2, now(), $2, now())`, [other, TYPED]);
      const r = (await db.query('SELECT contact_phone_proved_at AS c, whatsapp_phone_proved_at AS w FROM contractor_profiles WHERE account_id = $1', [other])).rows[0];
      assert.deepEqual(r, { c: null, w: null }, 'a row was inserted already proved');
    } finally {
      await db.query('DELETE FROM accounts WHERE id = $1', [other]);
    }
  });

  test('the doors refuse a caller with no account and arguments that are not ones, before anything', async () => {
    for (const sql of ["SELECT * FROM contact_proof_issue('contact', sha256('x'))", "SELECT * FROM contact_proof_verify('contact', sha256('x'))"]) {
      await assert.rejects(() => asApp(null, sql), (e) => e.code === '42501', sql);
    }
    for (const [sql, params] of [
      ['SELECT * FROM contact_proof_issue($1, sha256($2::bytea))', ['sms', 'x']],
      ['SELECT * FROM contact_proof_issue($1, NULL)', ['contact']],
      ["SELECT * FROM contact_proof_issue($1, '\\x01'::bytea)", ['contact']],
      ['SELECT * FROM contact_proof_verify($1, NULL)', ['contact']],
      ['SELECT * FROM contact_proof_verify(NULL, sha256($1::bytea))', ['x']],
    ]) {
      await assert.rejects(() => asApp(id, sql, params), (e) => e.code === '22023', sql);
    }
  });

  test('five wrong codes lock the pending code; the right one after that proves nothing', async () => {
    const right = await hash('right');
    assert.equal((await asApp(id, 'SELECT outcome FROM contact_proof_issue($1, $2)', ['contact', right])).rows[0].outcome, 'sent');
    const wrong = await hash('wrong');
    for (let i = 4; i >= 0; i--) {
      const r = (await asApp(id, 'SELECT * FROM contact_proof_verify($1, $2)', ['contact', wrong])).rows[0];
      assert.deepEqual([r.outcome, r.attempts_remaining], ['wrong_code', i]);
    }
    assert.equal((await asApp(id, 'SELECT outcome FROM contact_proof_verify($1, $2)', ['contact', right])).rows[0].outcome, 'too_many_attempts');
    assert.equal(await proved(), null);
    // Expired: the right code, too late.
    await db.query(`UPDATE contact_proofs SET attempts = 0, issued_at = now() - interval '10 minutes', expires_at = now() - interval '1 minute' WHERE account_id = $1`, [id]);
    assert.equal((await asApp(id, 'SELECT outcome FROM contact_proof_verify($1, $2)', ['contact', right])).rows[0].outcome, 'expired');
    assert.equal(await proved(), null);
  });
});
