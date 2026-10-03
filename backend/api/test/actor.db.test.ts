// منصة مقاولون — core/src/actor.ts against a real pool, logged in as the app role.
//
// The property the helper exists for is one no fake can show: a pooled CONNECTION outlives
// the request, so the identity must not. The pool here holds ONE connection, so every
// request below runs on the same one the previous request used.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { isSessionEnded, withActor, withSignIn } from '../../core/src/actor.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app'), max: 1 });
    await pool.query('SELECT 1');
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    await clean();
    // Declared in backend/etl/fixtures/known-numbers.txt.
    await owner.query(`INSERT INTO accounts (id, phone, name) VALUES ($1, '+966552170033', 'هوية'), ($2, '+966552170034', 'آخر')`,
      [ACCOUNT, OTHER]);
    SESSION = await session(ACCOUNT);
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner) await clean(); } finally { await pool?.end(); await owner?.end(); } });

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM accounts WHERE id = ANY($1)', [[ACCOUNT, OTHER]]);
}
/** A live session of `account`, made as the owner, as `session_start` would. */
async function session(account: string): Promise<string> {
  return (await owner!.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '90 days') RETURNING id`,
    [account])).rows[0].id as string;
}

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

const ACCOUNT = '01890a5d-ac96-774b-bcce-b30209a00001';
const OTHER = '01890a5d-ac96-774b-bcce-b30209a00003';
let SESSION = '';
const who = async () => (await pool!.query(
  `SELECT current_user AS u, app_role() AS role, app_account_id()::text AS account, app_session_id()::text AS sess`)).rows[0];

describe('withActor on a real connection, as the app role', () => {
  test('the identity is there inside, and GONE from the same connection after COMMIT', async (t) => {
    if (needDb(t)) return;
    const inside = await withActor(pool!, { role: 'user', accountId: ACCOUNT, sessionId: SESSION }, async (tx) =>
      (await tx.query(`SELECT current_user AS u, app_role() AS role, app_account_id()::text AS account`)).rows[0]);
    assert.deepEqual(inside, { u: 'mokawlon_app', role: 'user', account: ACCOUNT });
    // The next request on the ONE pooled connection: nobody.
    assert.deepEqual(await who(), { u: 'mokawlon_app', role: 'anon', account: null, sess: null });
  });

  test('and gone after a ROLLBACK, with the work undone', async (t) => {
    if (needDb(t)) return;
    await assert.rejects(() => withActor(pool!, { role: 'user', accountId: ACCOUNT, sessionId: SESSION }, async (tx) => {
      await tx.query("SELECT set_config('mk.test_marker', 'written', true)");
      throw new Error('the work failed');
    }), /the work failed/);
    assert.deepEqual(await who(), { u: 'mokawlon_app', role: 'anon', account: null, sess: null });
    const marker = (await pool!.query("SELECT current_setting('mk.test_marker', true) AS v")).rows[0].v;
    assert.ok(marker === '' || marker === null, `the rolled-back write survived: ${marker}`);
  });

  test('tx.as changes identity inside the one transaction, and an anonymous step names nobody', async (t) => {
    if (needDb(t)) return;
    const steps = await withSignIn(pool!, async (tx) => {
      const read = async () => (await tx.query(
        'SELECT app_role() AS role, app_account_id()::text AS account')).rows[0];
      const first = await read();
      await tx.as({ role: 'user', accountId: ACCOUNT });
      const second = await read();
      await tx.as({ role: 'anon' });
      return [first, second, await read()];
    });
    assert.deepEqual(steps, [
      { role: 'anon', account: null }, { role: 'user', account: ACCOUNT }, { role: 'anon', account: null },
    ]);
  });

  test('a sign-in that has ENDED is refused before the work, in every way it can end (0221)', async (t) => {
    if (needDb(t)) return;
    const refused = async (sessionId: string, label: string) => {
      let ran = false;
      await assert.rejects(() => withActor(pool!, { role: 'user', accountId: ACCOUNT, sessionId }, async () => { ran = true; }),
        (e) => isSessionEnded(e), label);
      assert.equal(ran, false, `${label}: the work ran`);
    };
    const ok = async (label: string) =>
      assert.equal(await withActor(pool!, { role: 'user', accountId: ACCOUNT, sessionId: SESSION }, async () => 'ran'), 'ran', label);
    await ok('a live sign-in');
    const s = await session(ACCOUNT);
    await owner!.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1`, [s]);
    await refused(s, 'revoked');
    const e = await session(ACCOUNT);
    await owner!.query(`UPDATE sessions SET created_at = now() - interval '91 days', expires_at = now() - interval '1 second' WHERE id = $1`, [e]);
    await refused(e, 'past its ninety days');
    await refused(await session(OTHER), "another account's session");
    await refused('01890a5d-ac96-774b-bcce-b30209a00099', 'a session that does not exist');
    // The account, not the session: suspended, then deleted, each ends every sign-in at once.
    await owner!.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1`, [ACCOUNT]);
    await refused(SESSION, 'a suspended account');
    await owner!.query('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [ACCOUNT]);
    await ok('the suspension lifted');
    await owner!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ACCOUNT]);
    await refused(SESSION, 'a deleted account');
    await owner!.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ACCOUNT]);
    await ok('restored');
  });
});
