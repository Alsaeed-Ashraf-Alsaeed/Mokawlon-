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

  /**
   * A startup that must be refused. Not `assert.rejects`: a startup that WRONGLY succeeds holds a
   * pool and a LISTEN connection, and left open they keep this file alive forever — the mutation
   * round hung 796 s with the JIT check removed, and every other refusal here would hang the same
   * way (a stand-in reviewer's F5, batch J). What opened is closed before the failure is reported.
   */
  async function refusedStartup(env: Record<string, string>): Promise<StartupRefused> {
    const outcome = await depsFromEnv(env).then((built) => built, (err: unknown) => err);
    if (!(outcome instanceof StartupRefused)) {
      await (outcome as { close?: () => Promise<void> })?.close?.();
      assert.fail(`expected a refusal, got ${outcome instanceof Error ? outcome.message : 'a started API'}`);
    }
    return outcome;
  }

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
    const err = await refusedStartup({ DATABASE_URL: ownerUrl });
    assert.match(err.message, /'mokawlon_owner'/, 'it refused, but not because of the role');
    assert.ok(!err.message.includes(ownerUrl) && !err.message.includes(userinfo),
      'the refusal printed the connection string');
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

      const err = await refusedStartup({ DATABASE_URL: url });
      assert.ok(err.message.includes(setting), `refused, but not for ${setting}: ${err.message}`);
    });
  }

  // JIT, the same way (rev, batch B): switched ON for one session by the connection string, since
  // the role carries it off — and refused by name, not for the role or a limit.
  test('A SESSION WITH JIT ON IS REFUSED — and not for the role or a limit', async (t) => {
    if (needDb(t)) return;
    const url = `${appUrl}${appUrl.includes('?') ? '&' : '?'}options=${encodeURIComponent('-c jit=on')}`;
    const raw = new pg.Pool({ connectionString: url });
    try {
      const r = (await raw.query(`SELECT current_user AS who, current_setting('jit') AS v, current_setting('statement_timeout') AS st`)).rows[0];
      assert.equal(r?.who, 'mokawlon_app', 'control: the session is not the app role, so this proves nothing');
      assert.equal(r?.v, 'on', 'control: JIT did not turn on, so this proves nothing');
      assert.notEqual(r?.st, '0', 'control: the limits are still set, so a refusal can only be for JIT');
    } finally { await raw.end(); }
    const outcome = await refusedStartup({ DATABASE_URL: url });
    assert.ok(outcome.message.startsWith("jit is 'on'"), `refused, but not for JIT: ${outcome.message}`);
  });

  // STANDARD STRINGS, the same way (the review of W-7c, N1): switched OFF for one session by the connection string, and
  // refused by name — not for the role, a limit or JIT. Its remedy is the connection's own, since a setting the
  // connection carries outranks every role setting (the review of N1, F1, measured: the role's remedy, printed for this
  // cause, was refused again); and the remedy run as printed — the option removed — starts.
  test('A SESSION WITH STANDARD STRINGS OFF IS REFUSED — and not for the role, a limit or JIT — and its remedy, run as printed, starts', async (t) => {
    if (needDb(t)) return;
    const url = `${appUrl}${appUrl.includes('?') ? '&' : '?'}options=${encodeURIComponent('-c standard_conforming_strings=off')}`;
    const raw = new pg.Pool({ connectionString: url });
    try {
      const r = (await raw.query(`SELECT current_user AS who, current_setting('standard_conforming_strings') AS v,
                                         current_setting('statement_timeout') AS st, current_setting('jit') AS jit,
                                         (SELECT source FROM pg_settings WHERE name = 'standard_conforming_strings') AS source`)).rows[0];
      assert.equal(r?.who, 'mokawlon_app', 'control: the session is not the app role, so this proves nothing');
      assert.deepEqual([r?.v, r?.source], ['off', 'client'], 'control: the setting did not turn off by the connection, so this proves nothing');
      assert.deepEqual([r?.st !== '0', r?.jit], [true, 'off'], 'control: the limits and JIT hold, so a refusal can only be for the setting');
    } finally { await raw.end(); }
    const outcome = await refusedStartup({ DATABASE_URL: url });
    assert.ok(outcome.message.startsWith("standard_conforming_strings is 'off'"), `refused, but not for the setting: ${outcome.message}`);
    assert.ok(outcome.message.includes("remove standard_conforming_strings from DATABASE_URL's options and from PGOPTIONS"),
      `the refusal does not name the connection's own remedy: ${outcome.message}`);
    assert.ok(!outcome.message.includes('ALTER ROLE'), 'it prints a role remedy, which this cause outranks');
    // The remedy, as printed: the option out of DATABASE_URL (PGOPTIONS is not set here), and start again.
    assert.equal(new URL(url).searchParams.get('options'), '-c standard_conforming_strings=off');
    const fixed = new URL(url); fixed.searchParams.delete('options');
    const built = await depsFromEnv({ DATABASE_URL: fixed.toString() });
    await built.close();
  });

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

describe('an idle connection killed under the pool does not take the process with it', () => {
  // `pg` emits an idle client's failure on the POOL. With no 'error' listener Node
  // treats it as unhandled: `mokawlon-2f` measured the process EXITING with the raw
  // pg error printed — outside the refusal boundary — when a backend was terminated
  // while its client sat idle. A database restart, a failover or an admin kill
  // would take every API process down at once.
  test('THE POOL SURVIVES A TERMINATED IDLE BACKEND, and answers the next query', async (t) => {
    if (needDb(t)) return;
    const failures: string[] = [];
    // ONLY THE POOL'S OWN REPORT, named 'db'. The sink hears other things too — from 11c a
    // process with no sign-in configuration reports 'auth' at startup — and counting that
    // ended the wait below before the pool had noticed anything, handing the next query the
    // killed client: 57P01, on a fresh database, where the race goes the wrong way.
    const built = await depsFromEnv({ DATABASE_URL: appUrl }, {
      onFailure: (probe, detail) => { if (probe === 'db') failures.push(detail); },
    });
    // THE KILLER IS THE APP ROLE. A role may terminate its own role's backends; the
    // owner may not terminate the app's — the first run of this test failed on
    // exactly that, before touching the defect. (The control below catches it now.)
    const killer = new pg.Pool({ connectionString: appUrl });
    try {
      // A client that has run a query and gone back to the pool, idle.
      const pid = (await built.deps.db!.query('SELECT pg_backend_pid() AS pid')).rows[0]?.pid;
      assert.ok(typeof pid === 'number', 'control: no backend pid came back');
      const killed = (await killer.query('SELECT pg_terminate_backend($1) AS ok', [pid])).rows[0]?.ok;
      assert.equal(killed, true, 'control: the idle backend was not terminated, so this proves nothing');
      // Wait for the pool to NOTICE — the report reaching the sink — not for a fixed
      // time. A fixed 500ms was a race on a loaded machine: the next query could be
      // handed the dead client before the pool had heard, and fail for a reason that
      // is not the defect. The pool drops the client before it emits, so once the
      // sink has heard, the next query gets a new connection. Without a listener the
      // process exits during this wait; with one that never reports, the deadline
      // fails the test by name.
      for (const deadline = Date.now() + 15_000; failures.length === 0 && Date.now() < deadline;) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      assert.ok(failures.length >= 1, 'the lost connection was not reported to the failure sink within 15s');
      const again = (await built.deps.db!.query('SELECT 1 AS one')).rows[0]?.one;
      assert.equal(again, 1, 'the pool did not recover a working connection');
      // No "the report carries no secret" check here: a real 57P01 message never names
      // the URL, so that check could not fail (`mokawlon-2f`). The scrub is pinned in
      // connection.test.ts, "the report is scrubbed like a refusal", with a password
      // planted where it would otherwise be printed.
    } finally {
      await killer.end();
      await built.close();
    }
  });
});

// 0403 (A5). The owner's decision that a listed moderator needs no authenticator code is said at every start while it is in force — in the
// operator's log, through the sink main.ts wires — and in no response anyone can read. Built from `depsFromEnv`, as the entrypoint builds.
describe("the moderators' code is off: said at every start, and only while it is off (0403)", () => {
  const KEY = 'moderator_second_factor';
  test("the start reports probe 'moderators' once while the row says false, and never when it is absent or says true — and /health says nothing of it", async (t) => {
    if (needDb(t)) return;
    const owner = new pg.Client({ connectionString: ownerUrl });
    await owner.connect();
    const kept = (await owner.query('SELECT value, note, is_public FROM app_config WHERE key = $1', [KEY])).rows[0] ?? null;
    const set = async (state: 'absent' | 'false' | 'true') => {
      await owner.query('DELETE FROM app_config WHERE key = $1', [KEY]);
      if (state !== 'absent') await owner.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, false)', [KEY, JSON.stringify({ required: state === 'true' }), 'test']);
    };
    const start = async (state: 'absent' | 'false' | 'true') => {
      await set(state);
      const said: string[] = [];
      const built = await depsFromEnv({ DATABASE_URL: appUrl }, { onFailure: (probe, detail) => { if (probe === 'moderators') said.push(detail); } });
      const app = buildServer(built.deps);
      try {
        const health = await app.inject({ method: 'GET', url: '/health' });
        assert.ok(!/moderator/i.test(health.body), `/health is public and said something of the moderators: ${health.body}`);
      } finally { await app.close(); await built.close(); }
      return said;
    };
    try {
      assert.deepEqual(await start('absent'), [], 'no row: the code is required, nothing to say');
      assert.deepEqual(await start('true'), [], 'a row that says true: the code is required, nothing to say');
      const open = await start('false');
      assert.equal(open.length, 1, `said ${open.length} times while the code was off`);
      assert.match(open[0], /WITHOUT an authenticator code/);
      assert.match(open[0], /moderator_second_factor/);
      assert.equal((await start('false')).length, 1, 'said again at the next start');
    } finally {
      try {
        await owner.query('DELETE FROM app_config WHERE key = $1', [KEY]);
        if (kept) await owner.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, $4)', [KEY, JSON.stringify(kept.value), kept.note, kept.is_public]);
      } finally { await owner.end(); }
    }
  });
});
