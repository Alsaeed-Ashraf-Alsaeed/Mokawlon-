// منصة مقاولون — 0331: a completed job is written by the doors that complete it; the app may only remove its own.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const CONTRACTOR = '+966552180162';
const OTHER = '+966552180163';
// The three columns the app could rewrite (LB-6e F7), written out rather than read from the grants.
const COLUMNS = ['title', 'completed_at', 'legacy_date_text'];

let db, app, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CONTRACTOR, OTHER]]);
  const contractor = async (phone, name) => {
    const id = (await db.query(
      'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    return id;
  };
  me = await contractor(CONTRACTOR, 'مقاول');
  other = await contractor(OTHER, 'مقاول آخر');
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CONTRACTOR, OTHER]]);
  await db?.end(); await app?.end();
});

// One statement as the app, signed in as `who`, in a transaction that is always rolled back.
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    return await app.query(sql, params);
  } finally { await app.query('ROLLBACK'); }
};
let n = 0;
// A completed job of `who`'s, written as the owner, the way the load and the doors write one.
const job = async (who) => (await db.query(
  `INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, legacy_date_text)
   VALUES ($1, $2, 'ترميم واجهة', '2026-03-01T09:00:00+03:00', 'مارس 2026') RETURNING id`,
  [who, `0331-${++n}-${Date.now()}`])).rows[0].id;
// Refused BY THE GRANT. The INSERT was refused before this file too, but by row security, with the
// same code: only the message tells a privilege from a policy.
const refused = (e) => e.code === '42501' && /^permission denied for table contractor_jobs_done$/.test(e.message);

describe('0331: the app cannot write a completed job, and may still remove its own', () => {
  test('the grants: no INSERT or UPDATE on any column, and DELETE still', async () => {
    const { rows } = await db.query(
      `SELECT column_name, privilege_type FROM information_schema.column_privileges
        WHERE grantee = 'mokawlon_app' AND table_name = 'contractor_jobs_done'
          AND privilege_type IN ('INSERT', 'UPDATE')`);
    assert.deepEqual(rows, [], 'the app still holds a column grant to write a completed job');
    for (const col of COLUMNS) {
      for (const p of ['INSERT', 'UPDATE']) {
        assert.equal((await db.query(
          "SELECT has_column_privilege('mokawlon_app', 'contractor_jobs_done', $1, $2) AS v", [col, p])).rows[0].v,
          false, `the app may still ${p} ${col}`);
      }
    }
    assert.equal((await db.query(
      "SELECT has_table_privilege('mokawlon_app', 'contractor_jobs_done', 'DELETE') AS v")).rows[0].v, true,
      'the app lost the DELETE that removing its own job needs');
  });

  test('and the declaration says the same, with its reason', async () => {
    const row = (await db.query(
      "SELECT ins, upd, del, why FROM app_write_surface WHERE table_name = 'contractor_jobs_done'")).rows[0];
    assert.deepEqual({ ins: row.ins, upd: row.upd, del: row.del }, { ins: false, upd: false, del: true });
    assert.match(row.why, /request_complete and plan_recount/);
  });

  test('as the app, on its own job: none of the three can be rewritten, and no job can be born', async () => {
    const id = await job(me);
    for (const col of COLUMNS) {
      const value = col === 'completed_at' ? '2020-01-01T00:00:00Z' : 'نص آخر';
      await assert.rejects(() => asApp(me, `UPDATE contractor_jobs_done SET ${col} = $2 WHERE id = $1`, [id, value]),
        refused, `the app rewrote its own job's ${col}`);
    }
    await assert.rejects(() => asApp(me,
      "INSERT INTO contractor_jobs_done (title, completed_at, legacy_date_text) VALUES ('مشروع', now(), 'اليوم')"),
      refused, 'the app wrote a completed job of its own');
    const row = (await db.query('SELECT title, legacy_date_text FROM contractor_jobs_done WHERE id = $1', [id])).rows[0];
    assert.deepEqual(row, { title: 'ترميم واجهة', legacy_date_text: 'مارس 2026' });
  });

  test('and it still removes its own job, and only its own', async () => {
    const mine = await job(me), theirs = await job(other);
    assert.equal((await asApp(me, 'DELETE FROM contractor_jobs_done WHERE id = $1', [mine])).rowCount, 1);
    assert.equal((await asApp(me, 'DELETE FROM contractor_jobs_done WHERE id = $1', [theirs])).rowCount, 0,
      'the app removed another contractor\'s completed job');
  });

  test('the two doors that write a job run as the owner, so the revoke cannot reach them', async () => {
    // What they write is the 0256, 0306 and 0329 suites' to prove; this pins why taking the app's
    // grants away leaves them working.
    const { rows } = await db.query(
      `SELECT p.proname, p.prosecdef, pg_get_userbyid(p.proowner) AS owner
         FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
        WHERE ns.nspname = 'public' AND p.proname IN ('request_complete', 'plan_recount')
        ORDER BY p.proname`);
    assert.deepEqual(rows, [
      { proname: 'plan_recount', prosecdef: true, owner: 'mokawlon_owner' },
      { proname: 'request_complete', prosecdef: true, owner: 'mokawlon_owner' },
    ]);
  });
});
