// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The app's login runs with JIT off (rev, batch B): set on the role in sql/bootstrap.sql, beside its
// timeouts, because production's pgbouncer ignores a client's `options` and a per-connection setting
// would never arrive. Held two ways: the setting as the app's own session reads it and as the role
// carries it; and its effect — a plan forced past every JIT threshold compiles nothing as the app,
// while the SAME session with JIT turned back on does, so the instrument is seen to find JIT when it
// is there. The reporting login keeps the server's default.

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
    // Past every threshold, so any session with JIT on compiles this.
    await client.query('SET LOCAL jit_above_cost = 0');
    await client.query('SET LOCAL jit_inline_above_cost = 0');
    await client.query('SET LOCAL jit_optimize_above_cost = 0');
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

test('A PLAN PAST EVERY THRESHOLD compiles nothing as the app — and the same session with JIT turned on does, so the instrument sees JIT when it is there', async () => {
  const { rows: [avail] } = await owner.query('SELECT pg_jit_available() AS v');
  assert.equal(avail.v, true, 'this server cannot compile at all, so neither arm below means anything here');
  assert.equal(await compiles(app), false, 'the app compiled a plan: JIT is on for its login');
  assert.equal(await compiles(app, 'on'), true, 'CONTROL: the instrument does not see JIT even when it runs');
});

test('the reporting login keeps the server\'s default — analytics queries are the ones JIT is for', async () => {
  assert.equal((await ro.query("SELECT current_setting('jit') AS v")).rows[0].v, 'on');
  assert.equal(await compiles(ro), true);
});
