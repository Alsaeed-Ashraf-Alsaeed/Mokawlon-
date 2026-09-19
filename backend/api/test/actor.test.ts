// منصة مقاولون — core/src/actor.ts: one transaction, carrying who is asking. No database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { withActor, ActorInvalid, type TxClient } from '../../core/src/actor.ts';

const ACCOUNT = '01890a5d-ac96-774b-bcce-b30209a00001';
const SESSION = '01890a5d-ac96-774b-bcce-b30209a00002';

function fakePool(opts: { failOn?: RegExp } = {}) {
  const seen: { sql: string; params: unknown[] }[] = [];
  const released: unknown[] = [];
  const client: TxClient = {
    query: async (sql, params = []) => {
      seen.push({ sql, params });
      if (opts.failOn?.test(sql)) throw new Error(`failed: ${sql}`);
      return { rows: [] };
    },
    release: (d) => { released.push(d ?? false); },
  };
  return { pool: { connect: async () => client }, seen, released };
}

describe('withActor', () => {
  test('begins, sets EVERY identity setting transaction-locally, runs, commits, releases once', async () => {
    const { pool, seen, released } = fakePool();
    const out = await withActor(pool, { role: 'user', accountId: ACCOUNT, sessionId: SESSION },
      async (tx) => { await tx.query('SELECT 1'); return 'done'; });
    assert.equal(out, 'done');
    assert.deepEqual(seen.map((s) => s.sql.trim().split(/\s+/)[0]), ['BEGIN', 'SELECT', 'SELECT', 'COMMIT']);
    assert.match(seen[1].sql, /set_config\('app\.role', \$1, true\)/);
    assert.match(seen[1].sql, /set_config\('app\.account_id', \$2, true\)/);
    assert.match(seen[1].sql, /set_config\('app\.session_id', \$3, true\)/);
    assert.deepEqual(seen[1].params, ['user', ACCOUNT, SESSION]);
    assert.deepEqual(released, [false]);
  });

  test('a throw rolls back, is rethrown unchanged, and the client goes back to the pool', async () => {
    const { pool, seen, released } = fakePool();
    const boom = new Error('the work failed');
    await assert.rejects(() => withActor(pool, { role: 'anon' }, async () => { throw boom; }), (e) => e === boom);
    assert.equal(seen.at(-1)?.sql, 'ROLLBACK');
    assert.ok(!seen.some((s) => s.sql === 'COMMIT'));
    assert.deepEqual(released, [false]);
  });

  test('a ROLLBACK that fails DESTROYS the client, so no request inherits an open transaction', async () => {
    const { pool, released } = fakePool({ failOn: /^ROLLBACK$/ });
    await assert.rejects(() => withActor(pool, { role: 'anon' }, async () => { throw new Error('x'); }));
    assert.equal(released.length, 1);
    assert.ok(released[0] instanceof Error, 'the broken client was returned to the pool');
  });

  test('a BEGIN that fails destroys the client too, and runs no work', async () => {
    const { pool, released } = fakePool({ failOn: /^BEGIN$/ });
    let ran = false;
    await assert.rejects(() => withActor(pool, { role: 'anon' }, async () => { ran = true; }));
    assert.equal(ran, false);
    assert.ok(released[0] instanceof Error);
  });

  test('tx.as re-sets ALL settings: an anonymous step after a signed-in one names no account', async () => {
    const { pool, seen } = fakePool();
    await withActor(pool, { role: 'user', accountId: ACCOUNT }, async (tx) => { await tx.as({ role: 'anon' }); });
    assert.deepEqual(seen[2].params, ['anon', '', '']);
  });

  test('an impossible actor is refused before any connection is taken', async () => {
    let connected = 0;
    const pool = { connect: async () => { connected++; return fakePool().pool.connect(); } };
    for (const bad of [
      { role: 'anon', accountId: ACCOUNT }, { role: 'anon', sessionId: SESSION },
      { role: 'user' }, { role: 'user', accountId: 'not-a-uuid' }, { role: 'moderator', accountId: null },
      { role: 'user', accountId: ACCOUNT, sessionId: 'x' }, { role: 'etl' }, { role: 'system', accountId: ACCOUNT },
    ]) {
      await assert.rejects(() => withActor(pool, bad as never, async () => {}), ActorInvalid, JSON.stringify(bad));
    }
    assert.equal(connected, 0);
  });
});
