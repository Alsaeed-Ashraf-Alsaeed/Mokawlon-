// منصة مقاولون — 0380 (FIREBASE-SMS, owner 7 Nov: "sms with firebase"): a number the API proved with a Firebase ID
// token is recorded as verified under A2's proof — once per token, within A1's daily meter — and what follows is A2's.
// Called as the API calls it, as the app role.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const A = '+966552183707', B = '+966552183708';
let db, app;
const h = (s) => createHash('sha256').update(s).digest();
const fresh = () => h(randomBytes(16).toString('hex'));
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect(); await app.connect();
  await cleanup();
});
async function cleanup() {
  await db.query('DELETE FROM signup_tickets WHERE phone = ANY($1)', [[A, B]]);
  await db.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[A, B]]);
  await db.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[A, B]]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1) AND is_canary', [[A, B]]);
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });
const verify = async (phone, proof, token, ip = null) =>
  (await app.query('SELECT outcome FROM otp_verify_firebase($1, $2, $3, $4::inet)', [phone, proof, token, ip])).rows[0].outcome;

describe('0380 a number Firebase verified signs in as a checked code does', () => {
  test('the door is the app\'s alone, and the token table nobody\'s', async () => {
    const { rows: [g] } = await db.query(`SELECT
      has_function_privilege('mokawlon_app', 'otp_verify_firebase(text, bytea, bytea, inet)', 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', 'otp_verify_firebase(text, bytea, bytea, inet)', 'EXECUTE') AS worker,
      has_function_privilege('mokawlon_ro', 'otp_verify_firebase(text, bytea, bytea, inet)', 'EXECUTE') AS ro,
      has_table_privilege('mokawlon_app', 'firebase_token_uses', 'SELECT') AS app_reads,
      has_table_privilege('mokawlon_app', 'firebase_token_uses', 'INSERT') AS app_writes,
      (SELECT prosecdef FROM pg_proc WHERE proname = 'otp_verify_firebase') AS definer`);
    assert.deepEqual(g, { app: true, worker: false, ro: false, app_reads: false, app_writes: false, definer: true });
    await assert.rejects(() => app.query('SELECT otp_verify_firebase(NULL, $1, $1)', [fresh()]), (e) => e.code === '22023');
  });

  test('verified under the proof: otp_account answers for it, the row says sms, and a pending WhatsApp code is replaced', async () => {
    // A WhatsApp code pending for the number, issued by A1's door.
    const code = h('a code nobody will type');
    assert.equal((await app.query("SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '60 seconds')", [A, code])).rows[0].outcome, 'sent');
    // A binding left from an earlier sign-in, to an account that is not the number's now: the new proof must not
    // inherit it, or otp_bind_account would refuse the account the number signs in to.
    const other = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'سابق', true) RETURNING id", [B])).rows[0].id;
    await db.query('UPDATE otp_requests SET verified_account = $2 WHERE phone = $1', [A, other]);
    const proof = fresh();
    assert.equal(await verify(A, proof, fresh(), '10.0.0.7'), 'ok');
    const { rows: [o] } = await db.query('SELECT channel::text AS channel, verified_at IS NOT NULL AS verified, proof_hash = $2 AS mine, attempts, request_ip::text AS ip, verified_account FROM otp_requests WHERE phone = $1', [A, proof]);
    assert.deepEqual(o, { channel: 'sms', verified: true, mine: true, attempts: 0, ip: '10.0.0.7/32', verified_account: null });
    await db.query('DELETE FROM accounts WHERE id = $1', [other]);
    // otp_account answers the verifier, as after A2 (no account: null), and refuses another proof.
    assert.equal((await app.query('SELECT otp_account($1, $2) AS id', [A, proof])).rows[0].id, null);
    await assert.rejects(() => app.query('SELECT otp_account($1, $2)', [A, fresh()]), /proof_missing/);
    // The WhatsApp code is gone: checking it now finds nothing pending.
    assert.equal((await app.query('SELECT outcome FROM otp_verify($1, $2, $3)', [A, code, fresh()])).rows[0].outcome, 'no_pending_code');
  });

  test('a token signs in once, and its replay spends none of the day\'s meter; a new token for the same number does', async () => {
    const token = fresh();
    const spent = async () => (await db.query("SELECT coalesce(sum(day_count), 0)::int AS n FROM rate_limits WHERE scope = 'otp_send' AND key = $1", [B])).rows[0].n;
    assert.equal(await verify(B, fresh(), token), 'ok');
    const before = await spent();
    assert.ok(before >= 1, 'CONTROL: the sign-in took from the meter');
    assert.equal(await verify(B, fresh(), token), 'token_used');
    assert.equal(await spent(), before);
    assert.equal(await verify(B, fresh(), fresh()), 'ok');
    assert.equal(await spent(), before + 1);
  });

  test('two sign-ins racing with one token: the second waits for the first and is its replay', async () => {
    await db.query('DELETE FROM rate_limits WHERE key = $1', [B]);
    const token = fresh();
    const first = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
    const second = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') });
    await first.connect(); await second.connect();
    try {
      await first.query('BEGIN');
      assert.equal((await first.query('SELECT outcome FROM otp_verify_firebase($1, $2, $3)', [B, fresh(), token])).rows[0].outcome, 'ok');
      const pid = (await second.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const racing = second.query('SELECT outcome FROM otp_verify_firebase($1, $2, $3)', [B, fresh(), token]);
      // Inside the window: the second call has passed the check for a seen token (the first's is not committed) and
      // waits on the first's lock.
      let waiting = false;
      for (let i = 0; i < 100 && !waiting; i++) {
        // As the app role: pg_stat_activity shows a session's wait to its own role, not to the owner.
        waiting = (await app.query("SELECT wait_event_type = 'Lock' AS w FROM pg_stat_activity WHERE pid = $1", [pid])).rows[0]?.w === true;
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      assert.ok(waiting, 'CONTROL: the second call was waiting on the first');
      await first.query('COMMIT');
      assert.equal((await racing).rows[0].outcome, 'token_used');
    } finally { await first.end(); await second.end(); }
  });

  test('A1\'s daily meter is shared: SMS sign-ins and WhatsApp sends count together, and a refused one spends no token', async () => {
    await cleanup();
    for (let i = 0; i < 9; i++) assert.equal(await verify(A, fresh(), fresh()), 'ok', `sign-in ${i + 1}`);
    assert.equal((await app.query("SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '0 seconds')", [A, h('x')])).rows[0].outcome, 'sent', 'the tenth of the day');
    const token = fresh();
    assert.equal(await verify(A, fresh(), token), 'daily_limit');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM firebase_token_uses WHERE token_hash = $1', [token])).rows[0].n, 0);
    assert.equal((await app.query("SELECT outcome FROM otp_issue($1, $2, 'whatsapp', interval '5 minutes', interval '0 seconds')", [A, h('y')])).rows[0].outcome, 'daily_limit');
  });

  test('the door sweeps the tokens it no longer needs: past two hours a token is forgotten', async () => {
    const old = fresh();
    await db.query("INSERT INTO firebase_token_uses (token_hash, used_at) VALUES ($1, now() - interval '3 hours')", [old]);
    await db.query('DELETE FROM rate_limits WHERE key = $1', [B]);
    assert.equal(await verify(B, fresh(), fresh()), 'ok');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM firebase_token_uses WHERE token_hash = $1', [old])).rows[0].n, 0);
  });
});
