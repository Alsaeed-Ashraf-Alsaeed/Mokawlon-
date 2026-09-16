// منصة مقاولون — `openConnection` ends what it opened whenever it refuses.
//
// Not an error when it fails: a refused start that leaks its pool raises nothing,
// it just holds connections — and on the website, whose startup runs again on
// every development restart, they accumulate. The property worked before this
// file existed and nothing asserted it. (`mokawlon-2f`, who measured it working
// against the real driver before calling it unguarded.)
//
// The pool is a fake handed in through the factory, so every refusal is
// deterministic and needs no network or database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { openConnection, StartupRefused, APP_ROLE } from '../../core/src/connection.ts';

interface FakePool {
  ended: boolean;
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
  end(): Promise<void>;
}

/** A pool that answers the two startup checks with what it is told, and records `end()`. */
function fakePool(answers: { who?: unknown; statement_timeout?: string; idle?: string; raw?: Error }): FakePool {
  const pool: FakePool = {
    ended: false,
    async query(sql) {
      if (answers.raw) throw answers.raw;
      if (sql.includes('current_user')) return { rows: [{ who: answers.who ?? APP_ROLE }] };
      return { rows: [{
        statement_timeout: answers.statement_timeout ?? '15s',
        idle_in_transaction_session_timeout: answers.idle ?? '30s',
      }] };
    },
    async end() { pool.ended = true; },
  };
  return pool;
}

describe('openConnection ends the pool whenever it refuses', () => {
  const URL = 'postgres://someone:not-a-password@db.invalid/x';

  for (const [name, answers] of [
    ['the wrong role', { who: 'mokawlon_owner' }],
    ['a session with no statement limit', { statement_timeout: '0' }],
    ['a raw failure from the database', { raw: new Error('connection reset') }],
  ] as const) {
    test(`${name}: refused, and the pool is ended`, async () => {
      const pool = fakePool(answers);
      await assert.rejects(openConnection(URL, () => pool), StartupRefused);
      assert.equal(pool.ended, true, `refused on ${name} and left its pool open`);
    });
  }

  test('a connection that passes is returned OPEN, and close() ends it', async () => {
    // The control: without it, "ended" could be true because every path ends
    // the pool — including the one that is meant to hand it back live.
    const pool = fakePool({});
    const { db, close } = await openConnection(URL, () => pool);
    assert.equal(pool.ended, false, 'a passing connection came back already closed');
    assert.equal((await db.query('SELECT current_user')).rows[0]?.who, APP_ROLE);
    await close();
    assert.equal(pool.ended, true);
  });

  test('a factory that throws is refused too — there is no pool to end', async () => {
    await assert.rejects(openConnection(URL, () => { throw new Error('bad options'); }), (err: unknown) =>
      err instanceof StartupRefused && /could not be reached: bad options/.test(err.message));
  });

  test('no URL is refused before any pool exists', async () => {
    let made = 0;
    await assert.rejects(openConnection(undefined, () => { made += 1; return fakePool({}); }), StartupRefused);
    assert.equal(made, 0, 'a pool was made for an absent URL');
  });
});
