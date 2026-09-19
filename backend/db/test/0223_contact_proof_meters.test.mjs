// منصة مقاولون — 0223: one lock order, meters across accounts, nothing charged on a refusal.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

// Declared in backend/etl/fixtures/known-numbers.txt.
const A_PHONE = '+966552170049';
const B_PHONE = '+966552170050';
const VICTIM = '+966552170051';
const OTHER = '+966552170052';

let db, a, b;
const clients = [];
const appClient = async () => { const c = new pg.Client({ connectionString: APP_URL }); await c.connect(); clients.push(c); return c; };
const contractor = async (phone, contact) => {
  const id = (await db.query(`INSERT INTO accounts (phone, name, signed_up_as, is_canary)
    VALUES ($1, 'عداد', 'contractor', true) RETURNING id`, [phone])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id, contact_phone) VALUES ($1, $2)', [id, contact]);
  return id;
};
const cleanMeters = () => db.query(
  `DELETE FROM rate_limits WHERE (scope = 'contact_proof_to' AND key = ANY($1))
      OR (scope IN ('contact_proof', 'contact_proof_pair') AND split_part(key, ':', 1) = ANY($2))`,
  [[VICTIM, OTHER], [a, b].filter(Boolean)]);

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[A_PHONE, B_PHONE]]);
  a = await contractor(A_PHONE, VICTIM);
  b = await contractor(B_PHONE, VICTIM);
  await cleanMeters();
});
after(async () => {
  await cleanMeters();
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[A_PHONE, B_PHONE]]);
  await db?.end();
  for (const c of clients) await c.end();
});

/** One statement as `who`, in its own transaction, on `client`. */
const as = async (client, who, sql, params = []) => {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    const r = await client.query(sql, params);
    await client.query('COMMIT');
    return r.rows[0];
  } catch (e) { await client.query('ROLLBACK'); throw e; }
};
const hash = async (s) => (await db.query('SELECT sha256($1::bytea) AS h', [Buffer.from(s)])).rows[0].h;
const issue = (client, who, code) => as(client, who, "SELECT * FROM contact_proof_issue('contact', $1)", [code]);
const backdate = (who) => db.query(`UPDATE contact_proofs SET issued_at = now() - interval '2 minutes' WHERE account_id = $1`, [who]);
const meters = async () => (await db.query(
  `SELECT scope, split_part(key, ':', 1) = $1::text AS mine, day_count FROM rate_limits
    WHERE scope IN ('contact_proof', 'contact_proof_pair', 'contact_proof_to')
      AND (key = $2 OR split_part(key, ':', 1) = $1::text) ORDER BY scope`, [b, VICTIM])).rows;

describe('0223 contact proof meters and lock order', () => {
  test('THE STRANGER\'S CEILING IS ACROSS ACCOUNTS: another account\'s code counts toward it, and the refused ask costs nothing', async () => {
    const app = await appClient();
    await cleanMeters();
    // Nine codes to VICTIM today from elsewhere; A sends the tenth, for real.
    await db.query(`INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, updated_at)
      VALUES ('contact_proof_to', $1, now(), 0, (now() AT TIME ZONE 'Asia/Riyadh')::date, 9, now())`, [VICTIM]);
    assert.equal((await issue(app, a, await hash('a1'))).outcome, 'sent');
    // B has asked nothing today, and is refused: the ceiling is the number's, not B's.
    const before = await meters();
    assert.equal((await issue(app, b, await hash('b1'))).outcome, 'daily_limit');
    // And B's refused ask spent nothing on any meter (a0: it spent B's account token).
    assert.deepEqual(await meters(), before, 'a refused ask charged a meter');
  });

  test('one account may send one number two codes a day; another number is still open to it', async () => {
    const app = await appClient();
    await cleanMeters();
    for (let i = 1; i <= 2; i++) {
      await backdate(a);
      assert.equal((await issue(app, a, await hash(`p${i}`))).outcome, 'sent', `send ${i}`);
    }
    await backdate(a);
    assert.equal((await issue(app, a, await hash('p3'))).outcome, 'daily_limit', 'a third to the same number');
    await db.query('UPDATE contractor_profiles SET contact_phone = $2 WHERE account_id = $1', [a, OTHER]);
    await backdate(a);
    assert.equal((await issue(app, a, await hash('p4'))).outcome, 'sent', 'another number was refused');
    await db.query('UPDATE contractor_profiles SET contact_phone = $2 WHERE account_id = $1', [a, VICTIM]);
  });

  test('verify takes the locks in issue\'s order: with issue\'s first lock held, verify waits holding NOTHING, so issue finishes', async () => {
    // Deterministic, not a race left to chance: 25 random rounds did not deadlock against
    // 0222's order once, so a loop could pass with the bug present. Here the other side is
    // placed exactly — issue's own sequence, profile row, then the proof upsert — and verify
    // is seen WAITING before the second lock is asked for. With 0222's order (proof row,
    // then profile) this is a deadlock every time.
    await cleanMeters();
    await db.query('UPDATE contractor_profiles SET contact_phone_proved_at = NULL, contact_phone = $2 WHERE account_id = $1', [a, VICTIM]);
    const x = await appClient();
    const right = await hash('lock-order');
    await backdate(a);
    assert.equal((await issue(x, a, right)).outcome, 'sent');
    const other = new pg.Client({ connectionString: OWNER_URL });
    await other.connect(); clients.push(other);

    let waiting = false, secondLock = null, verifying = null;
    await other.query('BEGIN');
    // ALWAYS ended: a failure below must not leave this transaction holding the row, or the
    // file's cleanup waits on it for ever (it did, once).
    try {
      await other.query('SELECT 1 FROM contractor_profiles WHERE account_id = $1 FOR UPDATE', [a]);
      verifying = as(x, a, "SELECT * FROM contact_proof_verify('contact', $1)", [right])
        .then((r) => ({ ok: r }), (e) => ({ err: e }));
      // Proven inside the window: verify's backend holds an UNGRANTED lock. Read from
      // pg_locks, which every role sees; pg_stat_activity hides another role's wait from a
      // non-superuser, and a first version of this test read NULL there and never began.
      for (let i = 0; i < 150 && !waiting; i++) {
        waiting = (await db.query('SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS w', [x.processID])).rows[0].w;
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      if (waiting) {
        try {
          await other.query(`INSERT INTO contact_proofs (account_id, kind, phone, code_hash, expires_at)
            VALUES ($1, 'contact', $2, sha256('other'::bytea), now() + interval '5 minutes')
            ON CONFLICT (account_id, kind) DO UPDATE SET issued_at = now()`, [a, VICTIM]);
        } catch (e) { secondLock = e; }
      }
    } finally {
      await other.query(secondLock || !waiting ? 'ROLLBACK' : 'COMMIT').catch(() => {});
    }
    const v = verifying ? await verifying : null;
    assert.ok(waiting, 'verify never waited on the held profile lock — the test did not reach the window');
    assert.equal(secondLock?.code, undefined, `issue's second lock failed: ${secondLock?.code}`);
    assert.equal(v?.err?.code, undefined, `verify failed: ${v?.err?.code}`);
  });
});
