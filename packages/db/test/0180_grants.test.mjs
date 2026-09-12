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

// ---------------------------------------------------------------------------

describe('P2 — a legacy column carries a Firestore identifier, and here those are phones', () => {
  // WHY THIS IS STRUCTURAL AND NOT A CONTENT SCAN.
  //
  // `P1` in `packages/etl/src/verifiers.mjs` scans the CONTENT of every text
  // column for a phone number, which is the stronger instrument, and it found
  // three of these. It also asks `has_column_privilege('mokawlon_ro', …)` — so
  // its subject is the analytics role, and its name says so honestly. The
  // sentence in it that overclaimed was the summary beside the exemption list:
  // "the chat `legacy_key`s, `notifications.legacy_target` and both listings
  // legacy columns were the findings, and all are hidden". All were hidden FROM
  // ANALYTICS. Every one of them stayed readable by `mokawlon_app`, the login
  // every HTTP response is served through, and four separate agents found them
  // one at a time because the check could not see the role that matters most.
  //
  // This one cannot scan content: the `packages/db` suite runs against a schema
  // with no rows. What it can do is hold the FAMILY closed. A `legacy_*` column
  // exists to keep a Firestore identifier, Firestore keyed its users by phone
  // number, and so the default for the family is that the application role may
  // not read one. The list below is the exceptions, each with the reason it is
  // safe — and adding to it is a deliberate act, which is the whole mechanism.
  //
  // IT IS NOT A NAME RULE. `P1`'s own worst moment was excluding `legacy_slug`
  // from a privacy check because it shares six characters with `slug`, inside
  // the check whose subject is that such boundaries fail. So this list names
  // whole `table.column` pairs and never a prefix or a suffix: fifteen separate
  // `legacy_date_text` entries rather than one rule about the word "date", so
  // that a sixteenth table gets a decision instead of a free pass.
  const A_DATE = 'a date string from the source document, CHECK-bounded to 60 chars';
  const APP_MAY_READ = new Map([
    ['accounts.legacy_date_text', A_DATE],
    ['applications.legacy_date_text', A_DATE],
    ['contractor_comments_legacy.legacy_date_text', A_DATE],
    ['contractor_jobs_done.legacy_date_text', A_DATE],
    ['contractor_portfolio.legacy_date_text', A_DATE],
    ['ideabook_items.legacy_date_text', A_DATE],
    ['listings.legacy_date_text', A_DATE],
    ['negotiation_rounds.legacy_date_text', A_DATE],
    ['notifications.legacy_date_text', A_DATE],
    ['properties.legacy_date_text', A_DATE],
    ['reports.legacy_date_text', A_DATE],
    ['requests.legacy_date_text', A_DATE],
    ['reviews.legacy_date_text', A_DATE],
    ['sponsored_ads.legacy_date_text', A_DATE],
    ['verification_requests.legacy_date_text', A_DATE],
    ['ideabook_items.legacy_saved_text', A_DATE],
    ['engagements.legacy_service_date', A_DATE],
    ['plan_stages.legacy_updated_text', A_DATE],
    // THE ONE THAT IS A PHONE NUMBER AND STAYS. `legacy_phone` is the `users`
    // document id verbatim, so it is exactly the hazard this list is about —
    // and `accounts.phone` sits on the same row, holds the same number in
    // normalised form, and `mokawlon_app` reads it because `/me`, the OTP door
    // and the contact reveal are its job. Hiding the raw copy while the
    // canonical one is served would be theatre, and measured they carry the
    // same grant: both `t` for the app, both `f` for analytics.
    ['accounts.legacy_phone', 'the app reads accounts.phone on the same row, and must'],
    ['accounts.legacy_serial', 'the old sequential id; not an identity number'],
    ['accounts.legacy_stars', 'a rating held as text, zeroed for every account by the reviews load'],
    // The two `legacy_key`s that are NOT a path. Firestore gives `d.id` as the
    // last segment and `d.ref.path` as the whole thing, and which one a loader
    // wrote is the difference between a date and a phone number: `reviews`,
    // `conversations` and `messages` wrote the PATH and are denied above.
    ['ideabooks.legacy_key', "the ideabook's own generated document id"],
    ['requests.legacy_key', 'the {date} segment of the source path, never the {customer} one'],
    // THESE TWO WERE HIDDEN AND PUT BACK, and the mistake is worth the lines.
    // I searched `packages/etl` for a writer, found none, called both columns
    // unwritten and denied them — and `legacy_job_id` is written by
    // `request_complete()` and `plan_complete()` IN SQL, as
    // `'request:' || <uuid>`, an idempotency key with no phone number in it.
    // The claim was "nothing writes this"; the measurement was "nothing in the
    // ETL writes this", and the scope went unstated between the two. This test
    // failing is how it was caught, on the run it was introduced.
    ['contractor_jobs_done.legacy_job_id',
      "an idempotency key the product writes as 'request:' || the request uuid"],
    ['contractor_portfolio.legacy_photo_id',
      'a percent-encoded storage URL, and the app reads it to serve the /ideas 301'],
  ]);

  const scan = async () => (await db.query(`
    SELECT c.relname AS tbl, a.attname AS col
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid
      JOIN pg_type t ON t.oid = a.atttypid
     WHERE c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
       AND t.typname IN ('text', 'varchar')
       AND a.attname LIKE 'legacy%'
       AND has_column_privilege('mokawlon_app', c.oid, a.attnum, 'SELECT')
     ORDER BY 1, 2`)).rows.map((r) => `${r.tbl}.${r.col}`);

  test('no legacy_* column is readable by the app role unless it is named, with a reason', async () => {
    const readable = await scan();

    // TWO POSITIVE CONTROLS, because every assertion below is an absence and an
    // absence is what a broken query returns. The first says the scan found
    // legacy columns at all — a typo in the pattern or the role name empties it
    // and every check passes. The second says the privilege predicate
    // DISCRIMINATES rather than answering `true` for everything: these four are
    // the findings this test exists for, and they must be missing from a list
    // built by asking what the app can read.
    assert.ok(readable.length > 10,
      `the scan found ${readable.length} legacy columns: the pattern or the role name is wrong`);
    for (const hidden of ['reviews.legacy_key', 'conversations.legacy_key',
                          'messages.legacy_key', 'notifications.legacy_target']) {
      assert.ok(!readable.includes(hidden),
        `${hidden} is readable by mokawlon_app; it holds a phone number by construction`);
    }

    const unnamed = readable.filter((k) => !APP_MAY_READ.has(k));
    assert.deepEqual(unnamed, [],
      `these legacy columns are readable by mokawlon_app and nobody has said why:\n  ${
        unnamed.join('\n  ')}\nTrace what the loader writes into each. If it is a Firestore `
        + `path or document id from a users subcollection it is a phone number: hide it with `
        + `app_hide_cols(tbl, 'mokawlon_app'::regrole, …). If it is a date or a generated id, `
        + `add it above with the reason.`);
  });

  test('and every name on the list is still a column the app can read', async () => {
    // A LIST ROTS IN THE OTHER DIRECTION TOO. An entry left behind after its
    // column is hidden or dropped reads to the next person as "this one was
    // considered and allowed", which is the opposite of what happened. It also
    // silently weakens the check above: a stale key can never fire, so the list
    // grows a region that means nothing.
    const readable = new Set(await scan());
    const dead = [...APP_MAY_READ.keys()].filter((k) => !readable.has(k));
    assert.deepEqual(dead, [],
      `named as readable-and-safe, but the app cannot read them: ${dead.join(', ')
      } — the column was hidden or dropped and the entry outlived it`);
  });
});
