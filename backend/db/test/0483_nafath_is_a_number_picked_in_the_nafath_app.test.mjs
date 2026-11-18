// 0483 — نفاذ in the app: an attempt is opened by the API (the app role, the caller's own row), closed through
// `nafath_mfa_close` with what Elm said, or by the worker's sweep when nobody came back. What it must do:
//   * `ok` queues the same binding the redirect flow queues, and the worker's bind verifies the account;
//   * `rejected` and `expired` tell the person, in their own inbox (owner: every action notifies, an expiry too);
//   * the sealed national id is gone the moment the attempt closes, whatever the outcome;
//   * another account can close nothing of mine; no caller gets an answer at all;
//   * the attempt's identity columns are born with it and never rewritten by the app.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const TAG = `n483-${process.pid}-`;
let db, app, worker, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` on the app role, the way withActor runs one. */
const asApp = async (who, sql, params = [], role = 'user') => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role',$2,true), set_config('app.account_id',$1,true)", [who ?? '', role]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM account_identity WHERE account_id IN (${mine})`,
      `DELETE FROM nafath_transactions WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
/** What the API's start writes: the caller's own MFA attempt, born whole. */
const open = async (who, { hmac = randomBytes(32), enc = randomBytes(40), ttl = 180 } = {}) => (await asApp(who, `
  INSERT INTO nafath_transactions (account_id, state, nonce, provider, expires_at, kind, trans_id, random, nid_hmac, nid_enc)
  VALUES (app_account_id(), $1, $2, 'mock-mfa', now() + ($3 || ' seconds')::interval, 'mfa', $4, '47', $5, $6) RETURNING id`,
  [randomBytes(24).toString('base64url'), randomBytes(24).toString('base64url'), String(ttl), `t-${randomBytes(8).toString('hex')}`, hmac, enc])).rows[0].id;
const close = async (who, id, outcome) => (await asApp(who, 'SELECT nafath_mfa_close($1, $2) AS v', [id, outcome])).rows[0].v;
const row = async (id) => (await db.query('SELECT consumed_at, outcome, nid_enc, nid_hmac FROM nafath_transactions WHERE id = $1', [id])).rows[0];
const titles = async (who) => (await db.query('SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows.map((r) => r.title);

before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL); worker = await connect(WORKER_URL);
  assert.deepEqual([(await app.query('SELECT current_user AS u')).rows[0].u, (await worker.query('SELECT current_user AS u')).rows[0].u],
    ['mokawlon_app', 'mokawlon_worker']);
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

describe('an attempt closed with what Elm said', () => {
  test('rejected: the person is told, the seal is erased, and a second close changes nothing', async () => {
    const A = await mk('رافض');
    const id = await open(A);
    assert.ok((await row(id)).nid_enc, 'the attempt was not born holding its seal');
    assert.equal(await close(A, id, 'rejected'), 'rejected');
    const r = await row(id);
    assert.equal(r.outcome, 'rejected'); assert.ok(r.consumed_at); assert.equal(r.nid_enc, null, 'the seal outlived the attempt');
    assert.ok(r.nid_hmac, 'the identity key is what the meters read: it stays');
    assert.deepEqual(await titles(A), ['لم يكتمل التوثيق عبر نفاذ']);
    assert.equal(await close(A, id, 'ok'), 'closed', 'a closed attempt was closed again');
    assert.equal((await row(id)).outcome, 'rejected');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM outbox WHERE event_type = 'nafath.assert' AND payload->>'transaction' = $1", [id])).rows[0].n, 0);
  });

  test('expired: told as well', async () => {
    const A = await mk('منتهي');
    const id = await open(A);
    assert.equal(await close(A, id, 'expired'), 'expired');
    assert.deepEqual(await titles(A), ['انتهت مهلة التوثيق عبر نفاذ']);
    assert.equal((await row(id)).nid_enc, null);
  });

  test('error: closed quietly, the seal erased', async () => {
    const A = await mk('خطأ');
    const id = await open(A);
    assert.equal(await close(A, id, 'error'), 'error');
    assert.deepEqual(await titles(A), []);
    assert.equal((await row(id)).nid_enc, null);
  });

  test('ok: the same binding the redirect flow queues, and the worker verifies the account', async () => {
    const A = await mk('موثق');
    const hmac = randomBytes(32), enc = randomBytes(40);
    const id = await open(A, { hmac, enc });
    assert.equal((await asApp(A, 'SELECT nafath_mfa_precheck($1) AS v', [hmac])).rows[0].v, null, 'an unverified account was refused a start');
    assert.equal(await close(A, id, 'ok'), 'ok');
    assert.equal((await row(id)).nid_enc, null, 'the seal stayed on the row after it was handed to the binding');
    const { rows: [job] } = await db.query("SELECT payload FROM outbox WHERE event_type = 'nafath.assert' AND payload->>'transaction' = $1", [id]);
    assert.ok(job, 'no binding was queued');
    assert.equal(job.payload.hmac, hmac.toString('hex'));
    assert.equal(job.payload.enc, enc.toString('base64'));
    assert.equal(job.payload.account, A);
    // The worker's bind, as bindIdentities issues it.
    assert.equal((await worker.query('SELECT nafath_bind($1, $2, $3, $4) AS v', [id, hmac, enc, ''])).rows[0].v, 'verified');
    assert.ok((await db.query('SELECT nafath_verified_at FROM accounts WHERE id = $1', [A])).rows[0].nafath_verified_at, 'the badge did not follow');
    assert.ok((await titles(A)).includes('تم توثيق هويتك عبر نفاذ'), 'the verified person was not told');
    assert.equal((await asApp(A, 'SELECT nafath_mfa_precheck($1) AS v', [hmac])).rows[0].v, 'already_verified');
  });

  test('another account closes nothing of mine, in any outcome', async () => {
    const A = await mk('صاحب'), B = await mk('غريب');
    const id = await open(A);
    for (const o of ['ok', 'rejected', 'expired', 'error']) assert.equal(await close(B, id, o), 'unknown', `B closed A's attempt as ${o}`);
    const r = await row(id);
    assert.equal(r.consumed_at, null); assert.equal(r.outcome, null); assert.ok(r.nid_enc);
    assert.deepEqual(await titles(A), []); assert.deepEqual(await titles(B), []);
  });

  test('no caller, no answer; an outcome outside the four is refused by name', async () => {
    const A = await mk('مجهول');
    const id = await open(A);
    await assert.rejects(asApp(null, 'SELECT nafath_mfa_close($1, $2)', [id, 'ok'], 'anon'), (e) => e.code === '42501');
    await assert.rejects(asApp(null, 'SELECT nafath_mfa_precheck($1)', [randomBytes(32)], 'anon'), (e) => e.code === '42501');
    for (const bad of ['bad_code', 'identity_taken', '', null])
      await assert.rejects(close(A, id, bad), (e) => e.code === '22023' && e.constraint === 'nafath_outcome', `${bad} was accepted`);
    assert.equal((await row(id)).consumed_at, null);
  });
});

describe('the attempt\'s identity is born with it', () => {
  test('an MFA attempt without Elm\'s transaction, its number or its key is refused', async () => {
    const A = await mk('ناقص');
    const base = "INSERT INTO nafath_transactions (account_id, state, nonce, provider, expires_at, kind, trans_id, random, nid_hmac) VALUES (app_account_id(), $1, $2, 'mock-mfa', now() + interval '3 minutes', 'mfa', $3, $4, $5)";
    const s = () => randomBytes(24).toString('base64url');
    for (const [trans, random, hmac] of [[null, '47', randomBytes(32)], ['t', null, randomBytes(32)], ['t', '4', randomBytes(32)], ['t', '47', null], ['t', '47', randomBytes(16)]])
      await assert.rejects(asApp(A, base, [s(), s(), trans, random, hmac]), (e) => e.code === '23514', `born without its shape: ${trans} ${random} ${hmac?.length}`);
    // A redirect attempt carries none of it.
    await assert.rejects(asApp(A, "INSERT INTO nafath_transactions (account_id, state, nonce, provider, expires_at, random) VALUES (app_account_id(), $1, $2, 'mock', now() + interval '3 minutes', '47')", [s(), s()]),
      (e) => e.code === '23514');
  });

  test('the app rewrites none of it, and cannot put a seal back', async () => {
    const A = await mk('ثابت');
    const id = await open(A);
    for (const col of ['trans_id', 'random', 'nid_hmac', 'nid_enc', 'kind'])
      await assert.rejects(asApp(A, `UPDATE nafath_transactions SET ${col} = ${col} WHERE id = $1`, [id]), (e) => e.code === '42501', `${col} was app-updatable`);
    await close(A, id, 'rejected');
    // Closed with no seal: the seal cannot live on a closed row.
    await assert.rejects(inEtl("UPDATE nafath_transactions SET nid_enc = '\\x01' WHERE id = $1", [id]), (e) => e.code === '23514');
  });
});

describe('the sweep closes what nobody came back to', () => {
  test('past its time by a minute: expired, told, the seal erased; a live one is left alone; a deleted account is not told', async () => {
    const A = await mk('غائب'), L = await mk('حاضر'), D = await mk('محذوف');
    const old = await open(A), live = await open(L), gone = await open(D);
    await inEtl("UPDATE nafath_transactions SET created_at = now() - interval '10 minutes', expires_at = now() - interval '2 minutes' WHERE id = ANY($1)", [[old, gone]]);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [D]);
    await assert.rejects(asApp(A, 'SELECT nafath_mfa_expire_sweep(10)'), (e) => e.code === '42501', 'the app ran the worker\'s sweep');
    const swept = (await worker.query('SELECT nafath_mfa_expire_sweep(200) AS n')).rows[0].n;
    assert.ok(swept >= 2, `swept ${swept}`);
    assert.deepEqual([(await row(old)).outcome, (await row(old)).nid_enc], ['expired', null]);
    assert.deepEqual([(await row(gone)).outcome, (await row(gone)).nid_enc], ['expired', null]);
    assert.deepEqual([(await row(live)).outcome, (await row(live)).consumed_at], [null, null], 'a live attempt was swept');
    assert.deepEqual(await titles(A), ['انتهت مهلة التوثيق عبر نفاذ']);
    assert.deepEqual(await titles(D), [], 'a deleted account was told');
  });
});
