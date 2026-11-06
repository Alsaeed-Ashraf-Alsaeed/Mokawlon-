// منصة مقاولون — 0333: the app removes no completed job and no contractor profile.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const CONTRACTOR = '+966552180165';
// What deleting a profile would reach, as (parent, child, action), written out rather than read from the
// catalogue it is checked against: the owner was told the six tables it erases (LB-6g F4), and the
// portfolio's deletion unlinks saved photos in other accounts' ideabooks.
const CLOSURE = [
  'contractor_portfolio > contractor_portfolio_photos CASCADE', 'contractor_portfolio > ideabook_items SET NULL',
  'contractor_profiles > contact_proofs CASCADE',
  'contractor_profiles > contractor_criteria_avg CASCADE',
  'contractor_profiles > contractor_jobs_done CASCADE',
  'contractor_profiles > contractor_portfolio CASCADE',
  'contractor_profiles > contractor_service_areas CASCADE',
  'contractor_profiles > contractor_trades CASCADE',
];

let db, app, me;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = $1', [CONTRACTOR]);
  me = (await db.query(
    "INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مقاول', true) RETURNING id", [CONTRACTOR])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [me]);
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = $1', [CONTRACTOR]);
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
// Refused BY THE GRANT: row security refuses with the same code, and only the message tells them apart.
const refusedOn = (t) => (e) => e.code === '42501' && e.message === `permission denied for table ${t}`;

describe('0333: the app removes no completed job and no contractor profile', () => {
  test('the app holds no DELETE on either table, and keeps what it uses', async () => {
    // DELETE has no column form, and has_table_privilege folds PUBLIC's and an inherited membership, so
    // the table-level question is complete for it.
    for (const t of ['contractor_jobs_done', 'contractor_profiles']) {
      assert.equal((await db.query("SELECT has_table_privilege('mokawlon_app', $1, 'DELETE') AS v", [t])).rows[0].v,
        false, `the app may still DELETE from ${t}`);
      assert.equal((await db.query("SELECT has_any_column_privilege('mokawlon_app', $1, 'SELECT') AS v", [t])).rows[0].v,
        true, `the revoke took the app's read of ${t}`);
    }
    for (const p of ['INSERT', 'UPDATE']) {
      assert.equal((await db.query(
        "SELECT has_any_column_privilege('mokawlon_app', 'contractor_profiles', $1) AS v", [p])).rows[0].v,
        true, `the revoke took the ${p} a contractor edits their profile with`);
    }
  });

  test('as the app, signed in as the contractor, each delete is refused by the grant, and the rows stay', async () => {
    const job = (await db.query(
      `INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, legacy_date_text)
       VALUES ($1, $2, 'ترميم واجهة', '2026-03-01T09:00:00+03:00', 'مارس 2026') RETURNING id`,
      [me, `0333-${Date.now()}`])).rows[0].id;
    await assert.rejects(() => asApp(me, 'DELETE FROM contractor_jobs_done WHERE id = $1', [job]),
      refusedOn('contractor_jobs_done'), 'the app removed its own completed job');
    await assert.rejects(() => asApp(me, 'DELETE FROM contractor_profiles WHERE account_id = $1', [me]),
      refusedOn('contractor_profiles'), 'the app removed its own contractor profile');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM contractor_jobs_done WHERE id = $1', [job])).rows[0].n, 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM contractor_profiles WHERE account_id = $1', [me])).rows[0].n, 1);
  });

  test('and the declaration says so, with its reasons', async () => {
    const rows = Object.fromEntries((await db.query(
      `SELECT table_name, ins, upd, del, why FROM app_write_surface
        WHERE table_name IN ('contractor_jobs_done', 'contractor_profiles')`)).rows.map((r) => [r.table_name, r]));
    assert.deepEqual([rows.contractor_jobs_done.ins, rows.contractor_jobs_done.upd, rows.contractor_jobs_done.del],
      [false, false, false]);
    assert.match(rows.contractor_jobs_done.why, /removes none, since a completed job stays/);
    assert.deepEqual([rows.contractor_profiles.ins, rows.contractor_profiles.upd, rows.contractor_profiles.del],
      [true, true, false]);
    assert.match(rows.contractor_profiles.why, /never removed, since that would erase their jobs, portfolio/);
  });

  test('a profile\'s deletion would erase the six tables the owner was told of, and unlink saved photos', async () => {
    // The reason the profile's DELETE went is what the cascade reaches, so the reason is pinned to the
    // catalogue, the whole closure and not only the profile's own children: a table cascading from any
    // table a deletion reaches turns this red, a grandchild of contractor_trades as much as a seventh
    // child of the profile (mokawlon-2a's reviewer, LB-6h L1), and the owner hears of it. Every foreign
    // key on a reached table is listed with its action; only a CASCADE reaches further.
    const reached = (await db.query(`
      WITH RECURSIVE edge AS (
        SELECT c.confrelid AS parent, c.conrelid AS child, c.confdeltype AS act FROM pg_constraint c
         WHERE c.contype = 'f' AND c.confrelid = 'contractor_profiles'::regclass
        UNION
        SELECT c.confrelid, c.conrelid, c.confdeltype FROM edge e
          JOIN pg_constraint c ON c.contype = 'f' AND c.confrelid = e.child
         WHERE e.act = 'c')
      SELECT parent::regclass::text || ' > ' || child::regclass::text || ' '
             || CASE act WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT'
                         WHEN 'r' THEN 'RESTRICT' ELSE 'NO ACTION' END AS e
        FROM edge ORDER BY 1`)).rows.map((r) => r.e);
    assert.deepEqual(reached, CLOSURE);
  });

  test('the declaration\'s own comment says what holds it, where it said it could not drift', async () => {
    const c = (await db.query("SELECT obj_description('app_write_surface'::regclass, 'pg_class') AS c")).rows[0].c;
    assert.doesNotMatch(c, /cannot drift/);
    assert.match(c, /0180_grants's test holds it since/);
    // The comment names a file, which a rename would leave it pointing past (LB-6h L2).
    assert.ok(existsSync(new URL('./0180_grants.test.mjs', import.meta.url)), 'the comment names a test that is gone');
  });
});
