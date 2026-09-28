// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The app's login runs with JIT off (rev, batch B): set on the role in sql/bootstrap.sql, beside its
// timeouts, because production's pgbouncer ignores a client's `options` and a per-connection setting
// would never arrive. Held two ways: the setting as the app's own session reads it and as the role
// carries it; and its effect — a plan forced past the JIT compile threshold compiles nothing as the app,
// while the SAME session with JIT turned back on does, so the instrument is seen to find JIT when it
// is there. The reporting login keeps the server's default.
//
// `pg_jit_available()` answers for the CALLER's session — false whenever that session's own `jit` is
// off — so it is asked with the session's setting neutralised (`SET LOCAL jit = on`), and the
// reporting login is held by what its ROLE carries, not by the server default it happens to meet
// (a stand-in reviewer's F4, batch J: on a server with `jit = off` the old control reported a server
// without LLVM, which was not what was wrong).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

let owner, app, ro;
before(async () => {
  owner = new pg.Client({ connectionString: databaseUrl() });
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  ro = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_ro') });
  await owner.connect(); await app.connect(); await ro.connect();
});
after(async () => { await owner?.end(); await app?.end(); await ro?.end(); });

/** Whether a plan compiled anything: EXPLAIN's JSON carries a `JIT` block only when it did. */
async function compiles(client, jit) {
  await client.query('BEGIN');
  try {
    if (jit !== undefined) await client.query(`SET LOCAL jit = ${jit}`);
    // Past the compile threshold, so any session with JIT on compiles this — and NOT past the
    // inlining and optimisation ones, which only add cost: a JIT block is what is being looked for,
    // and inlining plus optimisation takes seconds on a loaded machine, enough to meet the app
    // role's own 15 s statement_timeout and fail the control for the wrong reason (measured: one
    // 67 s red under a load average of 40). The timeout is lifted for this read alone.
    await client.query('SET LOCAL statement_timeout = 0');
    await client.query('SET LOCAL jit_above_cost = 0');
    await client.query('SET LOCAL jit_inline_above_cost = -1');
    await client.query('SET LOCAL jit_optimize_above_cost = -1');
    const { rows: [r] } = await client.query(
      'EXPLAIN (ANALYZE, FORMAT JSON) SELECT sum(g) FROM generate_series(1, 1000) g');
    return 'JIT' in r['QUERY PLAN'][0];
  } finally { await client.query('ROLLBACK'); }
}

test('the app\'s own session reads JIT off, and the role is what carries it', async () => {
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await app.query("SELECT current_setting('jit') AS v")).rows[0].v, 'off');
  const { rows: [role] } = await owner.query("SELECT rolconfig FROM pg_roles WHERE rolname = 'mokawlon_app'");
  assert.ok(role.rolconfig.includes('jit=off'), `the role carries ${JSON.stringify(role.rolconfig)}`);
});

test('A PLAN PAST THE COMPILE THRESHOLD compiles nothing as the app — and the same session with JIT turned on does, so the instrument sees JIT when it is there', async () => {
  await owner.query('BEGIN');
  let avail;
  try {
    await owner.query('SET LOCAL jit = on');
    ({ rows: [avail] } = await owner.query('SELECT pg_jit_available() AS v'));
  } finally { await owner.query('ROLLBACK'); }
  assert.equal(avail.v, true, 'this server cannot compile at all (no LLVM), so neither arm below means anything here');
  assert.equal(await compiles(app), false, 'the app compiled a plan: JIT is on for its login');
  assert.equal(await compiles(app, 'on'), true, 'CONTROL: the instrument does not see JIT even when it runs');
});

test('the reporting login keeps the server\'s default — analytics queries are the ones JIT is for', async () => {
  const { rows: [role] } = await owner.query("SELECT coalesce(rolconfig, '{}') AS c FROM pg_roles WHERE rolname = 'mokawlon_ro'");
  assert.ok(!role.c.some((entry) => entry.startsWith('jit=')), `the reporting role sets JIT itself: ${JSON.stringify(role.c)}`);
  const setting = async (client) => (await client.query("SELECT current_setting('jit') AS v")).rows[0].v;
  assert.equal(await setting(ro), await setting(owner), 'the reporting login does not meet the server\'s default');
  assert.equal(await compiles(ro, 'on'), true, 'CONTROL: the reporting login compiles when JIT is on');
});
