// منصة مقاولون — core/src/actor.ts against a real pool, logged in as the app role.
//
// The property the helper exists for is one no fake can show: a pooled CONNECTION outlives
// the request, so the identity must not. The pool here holds ONE connection, so every
// request below runs on the same one the previous request used.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { withActor } from '../../core/src/actor.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app'), max: 1 });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

const ACCOUNT = '01890a5d-ac96-774b-bcce-b30209a00001';
const who = async () => (await pool!.query(
  `SELECT current_user AS u, app_role() AS role, app_account_id()::text AS account, app_session_id()::text AS sess`)).rows[0];

describe('withActor on a real connection, as the app role', () => {
  test('the identity is there inside, and GONE from the same connection after COMMIT', async (t) => {
    if (needDb(t)) return;
    const inside = await withActor(pool!, { role: 'user', accountId: ACCOUNT }, async (tx) =>
      (await tx.query(`SELECT current_user AS u, app_role() AS role, app_account_id()::text AS account`)).rows[0]);
    assert.deepEqual(inside, { u: 'mokawlon_app', role: 'user', account: ACCOUNT });
    // The next request on the ONE pooled connection: nobody.
    assert.deepEqual(await who(), { u: 'mokawlon_app', role: 'anon', account: null, sess: null });
  });

  test('and gone after a ROLLBACK, with the work undone', async (t) => {
    if (needDb(t)) return;
    await assert.rejects(() => withActor(pool!, { role: 'user', accountId: ACCOUNT }, async (tx) => {
      await tx.query("SELECT set_config('mk.test_marker', 'written', true)");
      throw new Error('the work failed');
    }), /the work failed/);
    assert.deepEqual(await who(), { u: 'mokawlon_app', role: 'anon', account: null, sess: null });
    const marker = (await pool!.query("SELECT current_setting('mk.test_marker', true) AS v")).rows[0].v;
    assert.ok(marker === '' || marker === null, `the rolled-back write survived: ${marker}`);
  });

  test('tx.as changes identity inside the one transaction, and an anonymous step names nobody', async (t) => {
    if (needDb(t)) return;
    const steps = await withActor(pool!, { role: 'anon' }, async (tx) => {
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
});
