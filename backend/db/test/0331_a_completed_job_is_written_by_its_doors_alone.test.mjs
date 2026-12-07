// منصة مقاولون — 0331: a completed job is written by the doors that complete it; since 0333 the app removes none.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const CONTRACTOR = '+966552180162';
const CUSTOMER = '+966552180164';
// The three columns the app could rewrite (LB-6e F7), written out rather than read from the grants.
const COLUMNS = ['title', 'completed_at', 'legacy_date_text'];

let db, app, me, customer;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CONTRACTOR, CUSTOMER]]);
  const contractor = async (phone, name) => {
    const id = (await db.query(
      'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    return id;
  };
  me = await contractor(CONTRACTOR, 'مقاول');
  customer = (await db.query(
    "INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'عميل', true) RETURNING id", [CUSTOMER])).rows[0].id;
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CONTRACTOR, CUSTOMER]]);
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

describe('0331: the app cannot write a completed job, and since 0333 cannot remove one', () => {
  test('the grants: no INSERT or UPDATE on any column, and since 0333 no DELETE', async () => {
    // Of any column, by a whole-table grant, a column grant, PUBLIC's, or one inherited from a role the
    // app belongs to. `column_privileges` read for the app by name drops PUBLIC's (LB-6g F3).
    for (const p of ['INSERT', 'UPDATE']) {
      assert.equal((await db.query(
        "SELECT has_any_column_privilege('mokawlon_app', 'contractor_jobs_done', $1) AS v", [p])).rows[0].v,
        false, `the app may still ${p} a column of a completed job`);
    }
    for (const col of COLUMNS) {
      for (const p of ['INSERT', 'UPDATE']) {
        assert.equal((await db.query(
          "SELECT has_column_privilege('mokawlon_app', 'contractor_jobs_done', $1, $2) AS v", [col, p])).rows[0].v,
          false, `the app may still ${p} ${col}`);
      }
    }
    // 0331 kept the DELETE as the "hide" 0180's declaration meant; 0333 took it, since a completed job
    // stays (the owner, 15 October 2026).
    assert.equal((await db.query(
      "SELECT has_table_privilege('mokawlon_app', 'contractor_jobs_done', 'DELETE') AS v")).rows[0].v, false,
      'the app may still remove a completed job');
  });

  test('and the declaration says the same, with its reason', async () => {
    const row = (await db.query(
      "SELECT ins, upd, del, why FROM app_write_surface WHERE table_name = 'contractor_jobs_done'")).rows[0];
    assert.deepEqual({ ins: row.ins, upd: row.upd, del: row.del }, { ins: false, upd: false, del: false });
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

  test('and since 0333 it removes no job, its own included', async () => {
    const mine = await job(me);
    await assert.rejects(() => asApp(me, 'DELETE FROM contractor_jobs_done WHERE id = $1', [mine]),
      refused, 'the app removed its own completed job');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM contractor_jobs_done WHERE id = $1', [mine])).rows[0].n, 1);
  });

  // `plan_recount` was a second door that wrote a job, when a schedule's last stage was paid, and a test here walked
  // the app's own path to it (mokawlon-2a's reviewer, LB-6g F5). 0544 dropped it and every door that reached it with the
  // payment plan (pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove it»), so `request_complete` is the one
  // door left, and the test went with the doors it walked.
  test('the one door that writes a job runs as the owner, so the revoke cannot reach it', async () => {
    // What it writes is the 0256 and 0306 suites' to prove. For `request_complete`, which the app calls, being a
    // definer is what keeps the revoke away.
    const { rows } = await db.query(
      `SELECT p.proname, p.prosecdef, pg_get_userbyid(p.proowner) AS owner
         FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
        WHERE ns.nspname = 'public' AND p.proname IN ('request_complete', 'plan_recount')
        ORDER BY p.proname`);
    assert.deepEqual(rows, [
      { proname: 'request_complete', prosecdef: true, owner: 'mokawlon_owner' },
    ]);
  });
});
