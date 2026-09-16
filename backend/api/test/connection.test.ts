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

describe('a refusal never carries the password — whatever shape the failure takes', () => {
  // `describeRejection` is a TOTALITY function: for a rejection that is not an
  // Error it returns every property as JSON, which is right for the health probe
  // and wrong for a redaction boundary. `mokawlon-e6` measured three of four
  // shapes printing the password through `openConnection`. The pool factory is
  // the caller's, so any of these is one wrapper away.
  const PW = 'PW-SENTINEL-8842';
  const url = `postgres://app:${PW}@127.0.0.1:1/mokawlon_staging`;
  const leaks = (text: string, ...secrets: string[]) => secrets.filter((s) => text.includes(s));

  const failing = (reject: unknown, at: 'factory' | 'query') => () => {
    if (at === 'factory') throw reject;
    return { query: async () => { throw reject; }, end: async () => {} };
  };

  for (const [name, reject, at] of [
    ['an object carrying the connection string', { message: 'nope', config: { connectionString: url } }, 'factory'],
    ['a string naming the url', `failed for ${url}`, 'factory'],
    ['a query rejecting with an object', { detail: url }, 'query'],
    ['an Error whose message names the url', new Error(`could not connect to ${url}`), 'query'],
  ] as const) {
    test(`${name}: refused, with neither the password nor the url in the message`, async () => {
      await assert.rejects(openConnection(url, failing(reject, at)), (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.deepEqual(leaks(err.message, PW, url), [], `the refusal printed a secret: ${err.message}`);
        return true;
      });
    });
  }

  test('a percent-encoded password is removed in both its forms', async () => {
    const encoded = 'p%40ss-SENTINEL-77';            // what the URL carries
    const decoded = 'p@ss-SENTINEL-77';              // what a parsed config carries
    const u = `postgres://app:${encoded}@db.invalid/x`;
    await assert.rejects(openConnection(u, failing({ raw: u, config: { password: decoded } }, 'factory')),
      (err: unknown) => err instanceof StartupRefused && leaks(err.message, encoded, decoded).length === 0);
  });

  test('a url that does not parse withholds the reason rather than guessing what is secret', async () => {
    const bad = `not a url ${PW}`;
    await assert.rejects(openConnection(bad, failing({ echo: bad }, 'factory')), (err: unknown) =>
      err instanceof StartupRefused && !err.message.includes(PW) && /withheld/.test(err.message));
  });

  test('CONTROL — a reason with no secret in it survives the scrub', async () => {
    // Without this, a scrub that deleted the whole reason would pass every test above.
    await assert.rejects(openConnection(url, failing(new Error('connect ECONNREFUSED 127.0.0.1:1'), 'query')),
      (err: unknown) => err instanceof StartupRefused && err.message.includes('connect ECONNREFUSED 127.0.0.1:1'));
  });
});
