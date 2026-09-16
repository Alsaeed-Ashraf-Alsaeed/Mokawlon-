// منصة مقاولون — the server the ENTRYPOINT builds, against a real database.
//
// Every other suite here builds a server with its own connection, and that is
// exactly how 23 routes were green while the running process served none: the
// suite never built the thing that differed. These tests build from
// `depsFromEnv` — what `main.ts` calls — and nothing else.
//
// Two ways a test like this goes green by absence, both from `mokawlon-2f`:
// - it has to be a `*.db.test.ts`, or `npm test` skips it with the other 152;
// - "a data route answered 200" is satisfied by pointing the entrypoint at the
//   OWNER, which is RLS-exempt and answers everything. So the role is asserted
//   beside the 200, and the owner case has a test of its own that expects a
//   refusal. The mutant that tells the two designs apart is the role check
//   removed: a bare-200 test stays green, this file goes red.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { depsFromEnv } from '../src/deps.ts';
import { StartupRefused } from '../../core/src/connection.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const appUrl = CONN.replace('mokawlon_owner', 'mokawlon_app');
const ownerUrl = CONN.replace('mokawlon_app', 'mokawlon_owner');
let why = '';

before(() => {
  if (CONN) return;
  why = 'DATABASE_URL is not set';
  if (REQUIRED) throw new Error(`no database was reached (${why})`);
});

function needDb(t: { skip(reason: string): void }): boolean {
  if (CONN) return false;
  console.log(`NO DATABASE — the entrypoint's wiring is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

describe('the entrypoint serves its data routes, as the app role, or does not start', () => {
  test("THE ENTRYPOINT'S OWN DEPS SERVE A DATA ROUTE — as the app role", async (t) => {
    if (needDb(t)) return;
    const built = await depsFromEnv({ DATABASE_URL: appUrl });
    const app = buildServer(built.deps);
    try {
      assert.ok(built.deps.db, 'the entrypoint handed the server no database — every data route answers 503');
      // A LIVE HANDLE, AND WHO IT IS, before any route is asked — so "no database"
      // and "the wrong database" cannot pass as each other. The pool's connections
      // share one URL, so the role read here is the role every route query runs as.
      const who = (await built.deps.db.query('SELECT current_user AS who')).rows[0]?.who;
      assert.equal(who, 'mokawlon_app', `the entrypoint connected as '${String(who)}'`);

      const res = await app.inject({ method: 'GET', url: '/api/v1/properties' });
      assert.equal(res.statusCode, 200, `a data route answered ${res.statusCode}: ${res.body.slice(0, 120)}`);
      assert.ok(Array.isArray(res.json().items), 'a 200 without the page it promises');
    } finally {
      await app.close();
      await built.close();
    }
  });

  test('POINTED AT THE OWNER, IT REFUSES TO START — and names the role, not the URL', async (t) => {
    if (needDb(t)) return;
    // CONTROL FIRST. A wrong password or an unreachable host is ALSO a refusal, so
    // without proof that this URL really logs in as the owner, the test below could
    // pass for a reason that has nothing to do with the role.
    const raw = new pg.Pool({ connectionString: ownerUrl });
    try {
      const who = (await raw.query('SELECT current_user AS who')).rows[0]?.who;
      assert.equal(who, 'mokawlon_owner', `the owner URL logs in as '${String(who)}', so this proves nothing`);
    } finally { await raw.end(); }

    const u = new URL(ownerUrl);
    const userinfo = `${u.username}:${u.password}@`;
    await assert.rejects(depsFromEnv({ DATABASE_URL: ownerUrl }), (err: unknown) => {
      assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
      assert.match(err.message, /'mokawlon_owner'/, 'it refused, but not because of the role');
      assert.ok(!err.message.includes(ownerUrl) && !err.message.includes(userinfo),
        'the refusal printed the connection string');
      return true;
    });
  });

  // THE LIMITS, against a real session. Each is switched off for ONE session by
  // the connection string rather than on the role — `ALTER ROLE` is cluster-wide
  // and these files run in parallel, so the role is left alone.
  for (const setting of ['statement_timeout', 'idle_in_transaction_session_timeout'] as const) {
    test(`A SESSION WITH ${setting.toUpperCase()} OFF IS REFUSED — and not for the role`, async (t) => {
      if (needDb(t)) return;
      const url = `${appUrl}${appUrl.includes('?') ? '&' : '?'}options=${encodeURIComponent(`-c ${setting}=0`)}`;
      // CONTROL: this session really is the app role with that limit off. Without
      // it a refusal could be for the role, or the option could be silently ignored
      // and the test would pass on a session that still had its limit.
      const raw = new pg.Pool({ connectionString: url });
      try {
        const r = (await raw.query(`SELECT current_user AS who, current_setting('${setting}') AS v`)).rows[0];
        assert.equal(r?.who, 'mokawlon_app', 'control: the session is not the app role, so this proves nothing');
        assert.equal(r?.v, '0', `control: ${setting} did not turn off, so this proves nothing`);
      } finally { await raw.end(); }

      await assert.rejects(depsFromEnv({ DATABASE_URL: url }), (err: unknown) => {
        assert.ok(err instanceof StartupRefused, `expected a refusal, got ${String(err)}`);
        assert.ok(err.message.includes(setting), `refused, but not for ${setting}: ${err.message}`);
        return true;
      });
    });
  }

  test('THE HEALTH PROBE WATCHES THE HANDLE THE ROUTES USE', async (t) => {
    if (needDb(t)) return;
    const built = await depsFromEnv({ DATABASE_URL: appUrl });
    const app = buildServer(built.deps);
    let open = true;
    try {
      const healthy = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(healthy.statusCode, 200, 'control: /health must be green while the handle is open');

      // End the pool the ROUTES read through, and nothing else. A probe with a
      // path of its own stays green here, which is the blindness this pins.
      await built.close(); open = false;
      const sick = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(sick.statusCode, 503,
        'the routes lost their database and /health still said ok — the probe is on some other connection');
    } finally {
      await app.close();
      if (open) await built.close();
    }
  });
});
