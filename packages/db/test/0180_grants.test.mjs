// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0180_grants.sql`.
//
// The migration already refuses to apply if the declared write surface is not
// the one the database has, so most of what could be asserted here is asserted
// there — at migration time, where a mismatch stops the deploy rather than a
// test run. What is left is the part a DO block cannot say: that the
// declaration is worth reading, and that it caught something.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let db, app;
before(async () => {
  const url = process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon';
  db = new pg.Client({ connectionString: url });
  app = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect();
  await app.connect();
});
after(async () => { await app?.end(); await db?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;

// ---------------------------------------------------------------------------

describe('the write surface is one list, and the database agrees with it', () => {
  test('every table the app can write is declared, and every declared one exists', async () => {
    // The DO block in the migration is what enforces this — it runs at
    // migration time, so a mismatch is a failed deploy rather than a red test.
    // Asserted again here because a check nothing exercises is a check nobody
    // notices has stopped running.
    const drift = await db.query(`
      WITH actual AS (
        SELECT c.relname AS t,
               -- Both at column level, because that is what app_lock_cols
               -- grants. Asked at table level, ins reads false for every table
               -- this schema protects properly, and the declaration was written
               -- to match: it said the application could not create an account
               -- or send a message.
               EXISTS (SELECT 1 FROM information_schema.column_privileges p
                        WHERE p.grantee = 'mokawlon_app' AND p.table_name = c.relname
                          AND p.privilege_type = 'INSERT') AS ins,
               EXISTS (SELECT 1 FROM information_schema.column_privileges p
                        WHERE p.grantee = 'mokawlon_app' AND p.table_name = c.relname
                          AND p.privilege_type = 'UPDATE') AS upd,
               has_table_privilege('mokawlon_app', c.oid, 'DELETE') AS del
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         -- The migrator's own bookkeeping, excluded from the product's write
         -- surface and revoked from the app role in the migration, which is
         -- what makes excluding it safe rather than convenient.
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'pgmigrations')
      SELECT coalesce(d.table_name, a.t) AS t FROM actual a
      FULL JOIN app_write_surface d ON d.table_name = a.t
       WHERE (a.ins OR a.upd OR a.del OR d.table_name IS NOT NULL)
         AND (d.table_name IS NULL OR a.t IS NULL
              OR d.ins IS DISTINCT FROM a.ins OR d.upd IS DISTINCT FROM a.upd
              OR d.del IS DISTINCT FROM a.del)`);
    assert.deepEqual(drift.rows.map((r) => r.t), []);
  });

  test('and every entry says why, in a sentence rather than a word', async () => {
    // The reason is the artefact. A list of table names is a grep; a list with
    // a sentence beside each one is something a person can review.
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM app_write_surface WHERE length(why) < 20`), 0);
    assert.ok(await one('SELECT count(*)::int AS v FROM app_write_surface') >= 40);
  });

  test('the declaration itself is not writable by the application', async () => {
    for (const p of ['INSERT', 'UPDATE', 'DELETE']) {
      assert.equal(await one(
        `SELECT has_table_privilege('mokawlon_app','app_write_surface',$1) AS v`, [p]), false);
    }
  });
});

describe('what the declaration found on its first run', () => {
  test('seven closed vocabularies were writable, and one of them aims a takedown', async () => {
    // `report_targets` names the table and the column `report_resolve` writes
    // to. An UPDATE on it is a takedown pointed anywhere — at `accounts`, for
    // instance. It had no REVOKE, and no test looked, because every test that
    // looks at a vocabulary looks at its contents.
    for (const t of ['report_targets', 'report_reasons', 'registry_decisions',
                     'view_targets', 'complaint_categories', 'complaint_statuses',
                     'complaint_actions']) {
      for (const p of ['INSERT', 'UPDATE', 'DELETE']) {
        assert.equal(await one(`SELECT has_table_privilege('mokawlon_app',$1,$2) AS v`, [t, p]),
                     false, `the app role can ${p} ${t}`);
      }
    }
  });

  test('so a takedown cannot be re-aimed', async () => {
    await assert.rejects(() => app.query(
      `UPDATE report_targets SET target_table='accounts', hide_at_column='deleted_at'
        WHERE kind='ideaPhoto'`), (e) => e.code === '42501');
  });
});

describe('the migrator’s bookkeeping is not the application’s', () => {
  test('because one row would skip the migration RLS is deferred to', async () => {
    // `pgmigrations` matches by name with no checksum, so
    // `INSERT INTO pgmigrations (name, run_on) VALUES ('0190_rls', now())`
    // makes the next deploy consider row-level security applied and report
    // success.
    for (const p of ['INSERT', 'UPDATE', 'DELETE']) {
      for (const role of ['mokawlon_app', 'mokawlon_worker']) {
        assert.equal(await one(`SELECT has_table_privilege($1,'pgmigrations',$2) AS v`, [role, p]),
                     false, `${role} can ${p} pgmigrations`);
      }
    }
    await assert.rejects(() => app.query(
      `INSERT INTO pgmigrations (name, run_on) VALUES ('0190_rls', now())`),
      (e) => e.code === '42501');
  });
});

describe('the three other roles are rules, not lists', () => {
  test('analytics reads and only reads', async () => {
    assert.equal(await one(`SELECT count(*)::int AS v FROM information_schema.role_table_grants
       WHERE grantee='mokawlon_ro' AND privilege_type <> 'SELECT'`), 0);
  });

  test('the worker writes nothing of its own', async () => {
    assert.equal(await one(`SELECT count(*)::int AS v FROM information_schema.role_table_grants
       WHERE grantee='mokawlon_worker' AND privilege_type IN ('INSERT','UPDATE','DELETE')`), 0);
  });

  test('PUBLIC holds no table, and no function this schema created', async () => {
    assert.equal(await one(`SELECT count(*)::int AS v FROM information_schema.role_table_grants
       WHERE grantee='PUBLIC'`), 0);
    // Scoped, and said that way. `pgcrypto` and `pg_trgm` install into this
    // schema before bootstrap's event trigger exists, so their functions keep
    // the default grant — which is not a hole (analytics can call `hmac()` with
    // nothing to compare against, because it cannot read a hash) and is not
    // something this assertion should pretend it covers.
    assert.equal(await one(`SELECT count(*)::int AS v FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname='public' AND has_function_privilege('public', p.oid, 'EXECUTE')
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype='e')
        AND p.prorettype <> 'event_trigger'::regtype`), 0);
    assert.ok(await one(`SELECT count(*)::int AS v FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname='public' AND has_function_privilege('public', p.oid, 'EXECUTE')
        AND EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype='e')`) > 0,
      'the extension functions this exclusion names are not there');
    assert.match(read('packages/db/sql/bootstrap.sql'), /No function is born public/);
  });
});
