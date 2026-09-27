// منصة مقاولون — the refusals in `deps.ts`, with no database.
//
// What needs a real one — the entrypoint's deps serving a route, the owner URL
// refused by a real server, the probe watching the routes' handle — is in
// `entrypoint.db.test.ts`. These are the decisions that do not.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { depsFromEnv } from '../src/deps.ts';
import { assertAppRole, assertSessionBounds, StartupRefused, APP_ROLE } from '../../core/src/connection.ts';

const as = (who: unknown) => ({ query: async () => ({ rows: who === undefined ? [] : [{ who }] }) });

describe('the role is asserted, and anything else is a refusal', () => {
  test('the app role passes', async () => {
    await assertAppRole(as(APP_ROLE));
  });

  for (const who of ['mokawlon_owner', 'mokawlon_worker', 'mokawlon_ro', 'postgres']) {
    test(`'${who}' is refused, by name`, async () => {
      await assert.rejects(assertAppRole(as(who)), (err: unknown) =>
        err instanceof StartupRefused && err.message.includes(`'${who}'`));
    });
  }

  test('no answer at all is refused — absent is not the app role', async () => {
    await assert.rejects(assertAppRole(as(undefined)), StartupRefused);
  });
});

describe('the environment is not guessed at', () => {
  test('no DATABASE_URL is a refusal, not a pool pointed at pg\'s defaults', async () => {
    await assert.rejects(depsFromEnv({}), (err: unknown) =>
      err instanceof StartupRefused && /DATABASE_URL/.test(err.message));
  });

  test('an unreachable database is a refusal that carries the reason and not the password', async () => {
    const PW = 'Unr3achable_pw_probe';
    await assert.rejects(depsFromEnv({ DATABASE_URL: `postgres://someone:${PW}@127.0.0.1:1/x` }),
      (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.match(err.message, /could not be reached: .+/, 'the reason was lost');
        assert.ok(!err.message.includes(PW), 'the refusal printed the password');
        assert.equal(err.cause, undefined, 'a cause would print pg\'s error object whole');
        return true;
      });
  });
});

describe('the session must carry its limits', () => {
  const session = (statement_timeout: unknown, idle_in_transaction_session_timeout: unknown, jit: unknown = 'off') => ({
    query: async () => ({ rows: [{ statement_timeout, idle_in_transaction_session_timeout, jit }] }),
  });

  test('both limits set passes — whatever their values, which are tuning', async () => {
    await assertSessionBounds(session('15s', '30s'));
    await assertSessionBounds(session('2min', '500ms'));
  });

  for (const name of ['statement_timeout', 'idle_in_transaction_session_timeout'] as const) {
    test(`${name} = '0' is no limit, and is refused by name`, async () => {
      const s = name === 'statement_timeout' ? session('0', '30s') : session('15s', '0');
      await assert.rejects(assertSessionBounds(s), (err: unknown) =>
        err instanceof StartupRefused && err.message.includes(name) && !err.message.includes(
          name === 'statement_timeout' ? 'idle_in_transaction_session_timeout' : 'statement_timeout is'));
    });
  }

  test('JIT on is refused by name, with both limits set — the role carries it off (rev, batch B)', async () => {
    await assert.rejects(assertSessionBounds(session('15s', '30s', 'on')), (err: unknown) =>
      err instanceof StartupRefused && err.message.startsWith("jit is 'on'") && err.kind === 'limits');
  });

  test('no answer, or one that is not a duration, is not a limit', async () => {
    await assert.rejects(assertSessionBounds({ query: async () => ({ rows: [] }) }), StartupRefused);
    await assert.rejects(assertSessionBounds(session('', 'off')), StartupRefused);
  });
});
