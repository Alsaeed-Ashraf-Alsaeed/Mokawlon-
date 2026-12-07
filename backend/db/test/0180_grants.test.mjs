// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0180_grants.sql`.
//
// The migration's DO blocks checked the declared write surface, and the rules
// for the other three roles, once: when 0180 applied. Every later migration
// that grants or revokes is held to them by this file alone, on every run. The
// DO blocks also read `column_privileges` for the app and `role_table_grants`
// for the rest, and neither sees a column grant to PUBLIC, the worker or
// analytics (mokawlon-2a's reviewer, LB-6g F3). So this file asks through the
// functions that fold a whole-table grant, a column grant, PUBLIC's, and one
// inherited from a role the asked-about role belongs to. Each rule shows it can
// see a grant made by the path the old readings missed, on a table made for it in
// a transaction that is rolled back. A role a login holds WITHOUT inheriting it is
// folded by none of those functions, and SET ROLE still uses it, so the last rule
// here is that no login belongs to any role (mokawlon-2a's reviewer, GR-1 F3).

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let db, app;
before(async () => {
  const url = databaseUrl();
  db = new pg.Client({ connectionString: url });
  app = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect();
  await app.connect();
});
after(async () => { await app?.end(); await db?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;

// A table made for a control, with nothing granted on it: the default
// privileges hand the app and analytics their share, so it is taken back first.
// `grant` then runs, and `sql` reads the catalogue, inside a transaction that is
// always rolled back.
const PROBE = 'zz_grant_probe';
const planted = async (grant, sql, p = []) => {
  await db.query('BEGIN');
  try {
    await db.query(`CREATE TABLE ${PROBE} (id int PRIMARY KEY, note text);
                    REVOKE ALL ON ${PROBE} FROM mokawlon_app, mokawlon_ro; ${grant}`);
    return (await db.query(sql, p)).rows;
  } finally { await db.query('ROLLBACK'); }
};

// ---------------------------------------------------------------------------

describe('the write surface is one list, and the database agrees with it', () => {
  // INSERT and UPDATE through `has_any_column_privilege`, which folds a
  // whole-table grant, a column grant, PUBLIC's and one inherited from a role the
  // app belongs to. They are asked of any column, because that is what
  // app_lock_cols grants: asked at table level, ins reads false for every table
  // this schema protects properly, and the declaration was written to match —
  // it said the application could not create an account or send a message.
  // Until GR-1 they read `column_privileges` where the grantee is the app, which
  // drops PUBLIC's rows: with `GRANT UPDATE (label) ON trades TO PUBLIC`
  // committed, the app renamed a trade and this test passed (mokawlon-2a's
  // reviewer, LB-6g F3). DELETE has no column form, and `has_table_privilege`
  // folds PUBLIC's and an inherited membership already.
  const DRIFT = `
    WITH actual AS (
      SELECT c.relname AS t,
             has_any_column_privilege('mokawlon_app', c.oid, 'INSERT') AS ins,
             has_any_column_privilege('mokawlon_app', c.oid, 'UPDATE') AS upd,
             has_table_privilege('mokawlon_app', c.oid, 'DELETE') AS del
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       -- The migrator's own bookkeeping, excluded from the product's write
       -- surface and revoked from the app role in the migration, which is
       -- what makes excluding it safe rather than convenient. What holds that
       -- revoke is the pin under the migrator's bookkeeping below, which asks
       -- through these same functions: until GR-1 F1 it asked the whole-table
       -- question, and a column UPDATE on this table passed every test.
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'pgmigrations')
    SELECT coalesce(d.table_name, a.t) AS t FROM actual a
    FULL JOIN app_write_surface d ON d.table_name = a.t
     WHERE (a.ins OR a.upd OR a.del OR d.table_name IS NOT NULL)
       AND (d.table_name IS NULL OR a.t IS NULL
            OR d.ins IS DISTINCT FROM a.ins OR d.upd IS DISTINCT FROM a.upd
            OR d.del IS DISTINCT FROM a.del)`;

  test('every table the app can write is declared, and every declared one exists', async () => {
    assert.deepEqual((await db.query(DRIFT)).rows.map((r) => r.t), []);
    // One control per privilege the surface asks, each by both paths: a check whose control
    // plants one privilege cannot tell when another is dropped from it (mokawlon-2a's reviewer,
    // GR-1 P1).
    for (const grantee of ['mokawlon_app', 'PUBLIC']) {
      for (const grant of ['INSERT (note)', 'UPDATE (note)', 'DELETE']) {
        assert.ok((await planted(`GRANT ${grant} ON ${PROBE} TO ${grantee}`, DRIFT)).map((r) => r.t).includes(PROBE),
          `\`GRANT ${grant}\` to ${grantee} was not seen as a write`);
      }
    }
  });

  test('and the app holds none of the other four privileges a relation can carry', async () => {
    // The write surface asks INSERT, UPDATE and DELETE, and nothing asked the
    // rest. With `GRANT TRUNCATE ON messages TO mokawlon_app` committed, the app
    // emptied every conversation's messages, since TRUNCATE skips row security and
    // row triggers, and all 1,772 database tests passed. And `GRANT ALL` on a table
    // the app already writes adds TRUNCATE, TRIGGER, REFERENCES and MAINTAIN
    // without moving the declared surface at all (mokawlon-2a's reviewer, GR-1 N1).
    // The app holds none of the four on any relation, so the rule is that it holds
    // none: REFERENCES asked of any column, the other three of the relation. The
    // controls grant each path on a table made for them, to the app and to PUBLIC.
    const OTHER = `
      SELECT c.relname || ' ' || p AS v
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
             unnest(ARRAY['REFERENCES', 'TRUNCATE', 'TRIGGER', 'MAINTAIN']) AS p
       WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
         AND CASE WHEN p = 'REFERENCES' THEN has_any_column_privilege('mokawlon_app', c.oid, p)
                  ELSE has_table_privilege('mokawlon_app', c.oid, p) END
       ORDER BY 1`;
    assert.deepEqual((await db.query(OTHER)).rows.map((r) => r.v), []);
    // Each of the four, to the app and to PUBLIC: with TRUNCATE and REFERENCES planted alone,
    // TRIGGER or MAINTAIN could leave the list unnoticed (mokawlon-2a's reviewer, GR-1 P1).
    for (const grantee of ['mokawlon_app', 'PUBLIC']) {
      for (const [grant, p] of [['TRUNCATE', 'TRUNCATE'], ['TRIGGER', 'TRIGGER'], ['MAINTAIN', 'MAINTAIN'],
                                ['REFERENCES (note)', 'REFERENCES']]) {
        assert.ok((await planted(`GRANT ${grant} ON ${PROBE} TO ${grantee}`, OTHER)).map((r) => r.v)
          .includes(`${PROBE} ${p}`), `control: \`GRANT ${grant}\` to ${grantee} was not seen`);
      }
    }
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
      // Of any column where a column grant can carry the privilege; DELETE has no column form.
      const ask = p === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
      assert.equal(await one(
        `SELECT ${ask}('mokawlon_app','app_write_surface',$1) AS v`, [p]), false);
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
        // Of any column where a column grant can carry the privilege; DELETE has no column form.
        const ask = p === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
        assert.equal(await one(`SELECT ${ask}('mokawlon_app',$1,$2) AS v`, [t, p]),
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
    // success, and renaming a row does the same.
    //
    // INSERT and UPDATE are asked of any column, by `has_any_column_privilege`.
    // Until GR-1 F1 this asked `has_table_privilege`, which reads a whole-table
    // grant alone: with `GRANT UPDATE (name) ON pgmigrations TO mokawlon_app`
    // committed, the app renamed a migration row and the whole db suite passed,
    // because the write surface above excludes this table by name and this pin
    // was the only thing left watching it (mokawlon-2a's reviewer). TRUNCATE is
    // asked of every relation, this one among them, by the write surface's rule
    // for the other four privileges.
    for (const role of ['mokawlon_app', 'mokawlon_worker']) {
      for (const p of ['INSERT', 'UPDATE']) {
        assert.equal(await one(`SELECT has_any_column_privilege($1,'pgmigrations',$2) AS v`, [role, p]),
                     false, `${role} can ${p} a column of pgmigrations`);
      }
      assert.equal(await one(`SELECT has_table_privilege($1,'pgmigrations','DELETE') AS v`, [role]),
                   false, `${role} can DELETE pgmigrations`);
    }
    // In a transaction that is always rolled back: run in autocommit, an insert
    // this pin failed to refuse committed a second `0190_rls` row, and three
    // migration-consistency tests went red beside it for a reason of its making.
    await app.query('BEGIN');
    try {
      await assert.rejects(() => app.query(
        `INSERT INTO pgmigrations (name, run_on) VALUES ('0190_rls', now())`),
        (e) => e.code === '42501');
    } finally { await app.query('ROLLBACK'); }
  });
});

describe('the three other roles are rules, not lists', () => {
  // Each rule keeps its breadth: every privilege a relation can carry for
  // PUBLIC, every one but SELECT for analytics, and every write for the worker.
  // Until GR-1 they read `role_table_grants`, which lists whole-table grants
  // alone, so a column grant to any of the three passed: a worker's or
  // analytics' write on a completed job's title, and PUBLIC's or the worker's
  // UPDATE (label) on trades, each passed every database test (mokawlon-2a's
  // reviewer, LB-6g F3). The four privileges with a column form are asked
  // through `has_any_column_privilege`, the four without through
  // `has_table_privilege`, and both fold PUBLIC's and an inherited membership; a
  // membership held without inheritance is the next rule's. Relations only: a
  // sequence carries its own privileges, and no rule here asks them.
  const COLUMN_FORM = ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'];
  const EVERY = [...COLUMN_FORM, 'DELETE', 'TRUNCATE', 'TRIGGER', 'MAINTAIN'];
  const HELD = `
    SELECT c.relname || ' ' || p AS v
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
           unnest($2::text[]) AS p
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
       AND CASE WHEN p = ANY ($3::text[]) THEN has_any_column_privilege($1::name, c.oid, p)
                ELSE has_table_privilege($1::name, c.oid, p) END
     ORDER BY 1`;
  const RULES = {
    'mokawlon_ro': EVERY.filter((p) => p !== 'SELECT'),
    'mokawlon_worker': ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'],
    'public': EVERY,
  };
  const held = async (role) => (await db.query(HELD, [role, RULES[role], COLUMN_FORM])).rows.map((r) => r.v);

  test('analytics reads and only reads', async () => {
    assert.deepEqual(await held('mokawlon_ro'), []);
  });

  test('the worker writes nothing of its own', async () => {
    assert.deepEqual(await held('mokawlon_worker'), []);
  });

  test('each rule sees every privilege it names, granted to its own role', async () => {
    // Every privilege the rule must ask, each planted alone: one planted privilege cannot tell
    // when another is dropped from the list (mokawlon-2a's reviewer, GR-1 P1). WRITTEN OUT HERE,
    // not read from RULES or EVERY: a control looping over the rule's own list loses a privilege's
    // plant the moment the privilege leaves the list, and GR-2's mutation round watched the
    // worker's rule drop TRUNCATE and stay green that way. A privilege with a column form is
    // granted on one column, the path the old readings missed.
    const MUST_ASK = {
      mokawlon_ro: ['INSERT', 'UPDATE', 'REFERENCES', 'DELETE', 'TRUNCATE', 'TRIGGER', 'MAINTAIN'],
      mokawlon_worker: ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'],
      public: ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES', 'DELETE', 'TRUNCATE', 'TRIGGER', 'MAINTAIN'],
    };
    for (const [role, grantee] of [['mokawlon_ro', 'mokawlon_ro'], ['mokawlon_worker', 'mokawlon_worker'],
                                   ['public', 'PUBLIC']]) {
      for (const p of MUST_ASK[role]) {
        const grant = COLUMN_FORM.includes(p) ? `${p} (note)` : p;
        const seen = (await planted(`GRANT ${grant} ON ${PROBE} TO ${grantee}`, HELD,
          [role, RULES[role], COLUMN_FORM])).map((r) => r.v);
        assert.ok(seen.includes(`${PROBE} ${p}`), `${role}'s rule did not see \`GRANT ${grant}\` to it`);
      }
    }
  });

  test('PUBLIC holds no table, and no function this schema created', async () => {
    assert.deepEqual(await held('public'), []);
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
    assert.match(read('backend/db/sql/bootstrap.sql'), /No function is born public/);
  });

  test('and no login belongs to a role, inherited or not', async () => {
    // The folds above see a membership only when the member inherits it. Granted
    // `WITH INHERIT FALSE, SET TRUE`, a role's privileges are folded by none of
    // the has_*_privilege functions, and the member still uses them after `SET
    // ROLE`: planted for analytics on a table of its own, its rule above found
    // nothing and analytics wrote the row (mokawlon-2a's reviewer, GR-1 F3). No
    // login belongs to any role, so the rule is that none does: whatever a login
    // holds it then holds by grant, and the folds read every grant. Direct
    // memberships are enough to ask, because an indirect one runs through one.
    // The control asks the same question of `pg_monitor`, which Postgres makes a
    // member of three roles: the owner this suite connects as cannot grant a role,
    // so it cannot plant one.
    const MEMBERSHIPS = `
      SELECT m.rolname || ' in ' || g.rolname AS v
        FROM pg_auth_members a
        JOIN pg_roles m ON m.oid = a.member JOIN pg_roles g ON g.oid = a.roleid
       WHERE m.rolname = ANY ($1::text[]) ORDER BY 1`;
    const of = async (roles) => (await db.query(MEMBERSHIPS, [roles])).rows.map((r) => r.v);
    assert.deepEqual(await of(['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']), []);
    assert.ok((await of(['pg_monitor'])).includes('pg_monitor in pg_read_all_stats'),
      'control: the query did not see a membership Postgres itself makes');
  });
});

// ---------------------------------------------------------------------------

describe('P2 — a legacy column carries a Firestore identifier, and here those are phones', () => {
  // WHY THIS IS STRUCTURAL AND NOT A CONTENT SCAN.
  //
  // `P1` in `backend/etl/src/verifiers.mjs` scans the CONTENT of every text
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
  // This one cannot scan content: the `backend/db` suite runs against a schema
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
  // EACH REASON NAMES THE WRITER AND WHAT IT ASSIGNS, because that is the thing
  // a later reader can check. This one said "CHECK-bounded to 60 chars", which
  // is true and useless: the CHECK bounds LENGTH, and would be equally satisfied
  // by a phone number. What makes the family safe is that every one of the
  // fifteen loaders takes a source field called `date`, `createdAt`,
  // `submittedAt` or `savedAt` — `data.date ?? null` in ads, listings,
  // properties and requests; `str(d.submittedAt ?? d.createdAt, 60)` in
  // moderation; `str(it.photo?.date, 60)` and `str(it.savedAt, 60)` in social.
  // (`mokawlon-2f` traced all fifteen.) `contractor_jobs_done.legacy_date_text` was safe by vacancy until
  // LB-6e, when the jobs loader began writing a record's `completedAt` there, cut to 60 (`writtenText`).
  const A_DATE = 'the loader assigns a source date field: date / createdAt / submittedAt / savedAt / completedAt';
  const MAY_READ = new Map([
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
    // `plan_stages.legacy_updated_text` left with 0544: the payment plan's five tables are the owner's alone to
    // read now (pathwalk D5b), so no role this list is about can read it, and the entry would be dead.
    // `contractor_legacy_assessments.legacy_date_text` WAS HERE FOR ONE COMMIT.
    // It was reachable by exactly one role — `mokawlon_worker`, through the
    // blanket default SELECT in `bootstrap.sql` — and removing that default took
    // the worker from 117 readable relations to 1. So the entry went dead the
    // moment the grant it described did, and the dead-entry check below is what
    // said so. That check earning its keep on the commit after it was written is
    // the argument for having it: without it the list would now carry a line
    // reading "considered and allowed" about access nobody has.
    // `accounts.legacy_phone` WAS HERE AND IS GONE, and the entry it used to
    // carry is the best argument in this file for writing reasons down. It read
    // "the app reads accounts.phone on the same row, and must" — true of most
    // rows, and false for exactly the rows the column exists for.
    // `CHECK (phone IS NOT NULL OR legacy_phone IS NOT NULL)` is in the schema
    // because either can be NULL, and `phone` is the nullable one: `norm_phone`
    // refuses real numbers, and those accounts load with the raw document id
    // kept here and no normalised copy anywhere. So the "same number twice"
    // premise fails on the subset that matters. (`mokawlon-3a` found the CHECK.)
    ['accounts.legacy_serial', 'the old sequential id; not an identity number'],
    // NOT "zeroed by the reviews load", which is what this said. I lifted that
    // from the column's own comment in `0020` and `mokawlon-2f` went looking
    // for the pass: `accounts.mjs` writes it on insert, `0175` nulls it in the
    // deletion scrub, and nothing in the reviews load touches it. The
    // conclusion never needed the zeroing — a rating is not a phone number.
    ['accounts.legacy_stars', "accounts.mjs writes the source's stars field: a rating, not a number"],
    // The two `legacy_key`s whose SOURCE COLLECTION is not keyed by a person.
    //
    // I FIRST WROTE THAT THE LINE WAS `d.id` VERSUS `d.ref.path`, and it is not.
    // `conversations.legacy_key` is `d.id` too, and it is two phone numbers,
    // because the `chats` collection keys its documents `{phoneA}_{phoneB}`.
    // What decides it is the COLLECTION'S KEY SCHEME, which `d.id` only tells you
    // about when you already know the collection. `requests` and `ideabooks` are
    // safe because askedServices is keyed by date and ideabooks by a generated
    // id — measured, not because of which expression the loader wrote.
    // (`mokawlon-e6`, who value-scanned the export: `conversations.legacy_key` is
    // 5/5 phone composites and `notifications.legacy_target` 114 of 205.)
    ['ideabooks.legacy_key', "the ideabook's own generated document id"],
    // Analytics only — the app is denied it. `properties` is a TOP-LEVEL
    // Firestore collection, so its `d.id` is a generated id, unlike the
    // `listings` key next door which is `{seller phone}__{date}`. The
    // asymmetry between the two files is correct rather than an oversight.
    // (`mokawlon-3a` chased it and closed it.)
    ['properties.legacy_key', 'a generated id from a top-level collection, not a phone'],
    // "THE {date} SEGMENT" WAS AN INVENTION and this is the entry that shows
    // why the style matters. The loader writes `d.id` and the source is
    // `*/askedServices`, so the value is the askedServices document's own id —
    // the half that carries the safety is that it is NOT the `{customer}`
    // segment, and nothing establishes it is a date. Predicting the value
    // instead of reading the writer is the habit this list must not teach.
    // (`mokawlon-2f`.)
    ['requests.legacy_key', "the askedServices document's own id, never the {customer} segment"],
    // THESE TWO WERE HIDDEN AND PUT BACK, and the mistake is worth the lines.
    // I searched `backend/etl` for a writer, found none, called both columns
    // unwritten and denied them — and `legacy_job_id` is written by
    // `request_complete()` and `plan_complete()` IN SQL, as
    // `'request:' || <uuid>`, an idempotency key with no phone number in it.
    // The claim was "nothing writes this"; the measurement was "nothing in the
    // ETL writes this", and the scope went unstated between the two. This test
    // failing is how it was caught, on the run it was introduced.
    ['contractor_jobs_done.legacy_job_id',
      "an idempotency key the product writes as 'request:' || the request uuid, and the load as 'legacy:' || a "
      + "job's place among its contractor's unlinked records (LB-6e); L18 holds every row to the two shapes"],
    // AND THE REASON HERE IS ABOUT AN INTENT, NOT A VALUE, which is the same
    // trap as `legacy_job_id` one step further along: there the writer was in
    // SQL I had not grepped, here there is NO writer anywhere. The column is
    // NULL in every row, so exposing it discloses nothing and the entry is
    // safe — but it is safe by vacancy, not by the sentence I first wrote,
    // which said the app reads it to serve a 301. It would read NULL.
    // If a loader ever populates it, re-derive this line from the VALUE.
    // (`mokawlon-e6`.)
    ['contractor_portfolio.legacy_photo_id',
      'nothing writes it: NULL in every row, and the /ideas 301 loader is unbuilt'],
  ]);

  // EVERY NON-OWNER ROLE, and the plural is the whole correction. The first
  // version of this test asked `has_column_privilege('mokawlon_app', …)` — which
  // is precisely the defect it was written to stop, committed inside the fix for
  // it. `P1` could see only `mokawlon_ro`; I widened it by one role and stopped,
  // and `mokawlon-3a` then measured `mokawlon_worker` holding every column both
  // rounds had closed, twelve of them, plus a table the app cannot see at all.
  //
  // There are three roles that are not the owner. A subtraction naming one of
  // them is not a boundary, so the loop is the assertion.
  const ROLES = ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro'];

  const scan = async (role) => (await db.query(`
    SELECT c.relname AS tbl, a.attname AS col
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid
      JOIN pg_type t ON t.oid = a.atttypid
     WHERE c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
       AND t.typname IN ('text', 'varchar')
       AND a.attname LIKE 'legacy%'
       AND has_column_privilege($1, c.oid, a.attnum, 'SELECT')
     ORDER BY 1, 2`, [role])).rows.map((r) => `${r.tbl}.${r.col}`);

  test('no legacy_* column is readable by any non-owner role unless it is named', async () => {
    for (const role of ROLES) await oneRole(role);
  });

  async function oneRole(role) {
    const readable = await scan(role);

    // TWO POSITIVE CONTROLS, because every assertion below is an absence and an
    // absence is what a broken query returns. The first says the scan found
    // legacy columns at all — a typo in the pattern or the role name empties it
    // and every check passes. The second says the privilege predicate
    // DISCRIMINATES rather than answering `true` for everything: these four are
    // the findings this test exists for, and they must be missing from a list
    // built by asking what the app can read.
    // THE PATTERN-WORKS CONTROL BELONGS TO ONE ROLE, not to each. It asserted
    // `> 10` for every role, which was true while all three held a blanket
    // default SELECT and became wrong the moment `mokawlon_worker` stopped: a
    // role that legitimately reads almost nothing would have failed a control
    // written to catch a typo'd pattern. The typo is a property of the QUERY, so
    // it is checked once, against the role that does read broadly.
    if (role === 'mokawlon_app') {
      assert.ok(readable.length > 10,
        `the scan found ${readable.length} legacy columns for ${role}: `
        + 'the pattern or the role name is wrong');
    }
    for (const hidden of ['reviews.legacy_key', 'conversations.legacy_key',
                          'messages.legacy_key', 'notifications.legacy_target',
                          'listings.legacy_slug', 'listings.legacy_contact_phone',
                          'accounts.legacy_phone']) {
      assert.ok(!readable.includes(hidden),
        `${hidden} is readable by ${role}; it holds a phone number by construction`);
    }

    const unnamed = readable.filter((k) => !MAY_READ.has(k));
    assert.deepEqual(unnamed, [],
      `these legacy columns are readable by ${role} and nobody has said why:\n  ${
        unnamed.join('\n  ')}\nTrace what writes each one, ACROSS THE WHOLE REPO and not just `
        + `backend/etl — request_complete() writes one of these in SQL. If it is a Firestore `
        + `path or document id from a users subcollection it is a phone number: hide it with `
        + `app_hide_cols(tbl, '${role}'::regrole, …). If it is a date or a generated id, add `
        + `it above with the reason.`);
  }

  test('and every name on the list is still readable by at least one of them', async () => {
    // A LIST ROTS IN THE OTHER DIRECTION TOO. An entry left behind after its
    // column is hidden or dropped reads to the next person as "this one was
    // considered and allowed", which is the opposite of what happened. It also
    // silently weakens the check above: a stale key can never fire, so the list
    // grows a region that means nothing.
    // SEQUENTIAL, not `Promise.all`. One `pg.Client` is a single connection and
    // running three scans concurrently on it warns "client.query() when the
    // client is already executing a query" and interleaves them — which also ate
    // two of the null-probe's slots. Concurrency here bought nothing.
    const readable = new Set();
    for (const role of ROLES) for (const k of await scan(role)) readable.add(k);
    const dead = [...MAY_READ.keys()].filter((k) => !readable.has(k));
    assert.deepEqual(dead, [],
      `named as readable-and-safe, but no non-owner role can read them: ${dead.join(', ')
      } — the column was hidden or dropped and the entry outlived it`);
  });
});

// ---------------------------------------------------------------------------

describe('the worker’s blanket read is taken away from databases that already exist', () => {
  // WRITTEN BECAUSE NOTHING ELSE HERE COULD FAIL ON IT. `bootstrap.sql` no longer
  // grants `mokawlon_worker` a default SELECT — but `ALTER DEFAULT PRIVILEGES`
  // only reaches tables created after it runs, and `bootstrap.sql` is not a
  // migration: it runs once at cluster creation, so a database built before the
  // edit never sees it. Every test database here is built from empty, so the
  // suite is green on that fix for ever without ever testing the half that
  // matters. The drift pin cannot help either — it compares `migration_files`,
  // and `bootstrap.sql` is not one of the 24 rows.
  //
  // So this test manufactures the pre-fix state and requires `0180`'s two lines
  // to undo it. Everything happens inside a transaction that is rolled back.
  // (`mokawlon-2f` measured the forward-only behaviour, with the control.)
  test('a database built before the fix loses it when the migration is applied', async () => {
    const reach = async () => (await db.query(
      `SELECT count(*)::int AS v FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        WHERE c.relkind = 'r' AND has_table_privilege('mokawlon_worker', c.oid, 'SELECT')`
    )).rows[0].v;

    // Every column the worker can read anywhere, as one sorted list. A count
    // would hide a table swapped for another of the same size.
    const fingerprint = async () => (await db.query(
      `SELECT c.relname || '.' || a.attname AS k
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
         JOIN pg_attribute a ON a.attrelid = c.oid
        WHERE c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
          AND has_column_privilege('mokawlon_worker', c.oid, a.attnum, 'SELECT')
        ORDER BY 1`)).rows.map((r) => r.k);

    // NONE since 0332. It was one, `project_plans`, which 0195 granted for the policy that names
    // the worker; the policy admits a party to the plan and `app_account_id()` never believes the
    // worker, so the read showed it nothing and 0332 revoked it (mokawlon-2a's reviewer, GR-1 G3).
    const settled = await reach();
    assert.equal(settled, 0, `the worker reads ${settled} tables, not none`);
    const settledPrint = await fingerprint();
    assert.deepEqual(settledPrint, [], `the settled read surface is ${settledPrint.join(', ')}, expected nothing`);

    await db.query('BEGIN');
    try {
      // 1. Put it back the way a pre-695c2d3 database is.
      await db.query(`ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
                        GRANT SELECT ON TABLES TO mokawlon_worker`);
      await db.query('GRANT SELECT ON ALL TABLES IN SCHEMA public TO mokawlon_worker');
      const before = await reach();
      // POSITIVE CONTROL. Without this the revoke below could be undoing nothing
      // and every assertion would still pass — the exact shape the whole test
      // exists to rule out.
      assert.ok(before > 100,
        `the pre-fix state was not reproduced: the worker reads ${before} tables, expected 100+`);

      // 2. Apply exactly what the migration applies, and nothing else.
      await db.query(`ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
                        REVOKE SELECT ON TABLES FROM mokawlon_worker`);
      await db.query('REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM mokawlon_worker');
      await db.query('GRANT SELECT ON project_plans TO mokawlon_worker');
      // And 0332's revoke of the one 0195 granted.
      await db.query('REVOKE SELECT ON project_plans FROM mokawlon_worker');

      // AGREEMENT, NOT A NUMBER MOVING THE RIGHT WAY. `mokawlon-fa`'s check, and
      // it caught a bad instrument of their own on the way: they read
      // `has_table_privilege(worker,'project_plans')` as `t` on an upgraded
      // database and nearly reported the new grant as landed — it was `t`
      // because the OLD blanket default already covered it, and a bit cannot
      // tell the two apart. Comparing the whole fingerprint can.
      assert.deepEqual(await fingerprint(), settledPrint,
        'the remedied database does not match a fresh one, it merely moved closer');

      // 3. AND FORWARD TOO, which is the half `bootstrap.sql` alone provides.
      await db.query('CREATE TABLE zz_after_the_revoke (id int)');
      assert.equal(await db.query(
        `SELECT has_table_privilege('mokawlon_worker','zz_after_the_revoke','SELECT') AS v`)
        .then((r) => r.rows[0].v), false, 'a table created after the revoke is worker-readable');
    } finally {
      await db.query('ROLLBACK');
    }

    // The rollback really did put it back; otherwise this file leaves the
    // database it shares with every other suite in a state it did not find it in.
    assert.equal(await reach(), settled, 'the transaction did not roll back cleanly');
  });

  test('and it is in a migration nothing has applied yet, not an applied one', () => {
    // A FILE ASSERTION BESIDE THE BEHAVIOURAL ONE, and they are not redundant.
    // The test above issues the statements itself, so it proves they WORK and
    // says nothing about the schema containing them. The mutation control makes
    // the split visible: delete the statements from the migration and only this
    // test fails.
    //
    // AND THE FILE IT NAMES IS THE POINT, not a detail. These lines were in
    // `0180_grants.sql` for one commit, where they reached a fresh database and
    // nothing else — `node-pg-migrate` matches applied migrations by NAME and
    // keeps no checksum, and `0180_grants` is applied everywhere. So a test
    // asserting "the revoke is in a migration" would have passed on a fix that
    // could never run. It has to name a file that is NEW.
    const NEW_FILE = 'backend/db/migrations/0195_worker_read_surface.sql';
    const sql = read(NEW_FILE);
    assert.match(sql, /REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM mokawlon_worker/,
      `the existing-tables revoke is not in ${NEW_FILE}`);
    assert.match(sql, /GRANT SELECT ON project_plans TO mokawlon_worker/,
      `0195's grant of the worker's plan read is not in ${NEW_FILE}`);
    // That read is revoked by a file newer still, for the same reason: a statement in an applied
    // migration reaches only fresh databases.
    assert.match(read('backend/db/migrations/0332_a_read_that_can_return_no_row_is_revoked.sql'),
      /^REVOKE SELECT ON project_plans FROM mokawlon_worker;$/m, 'the plan read is not revoked by 0332');
    // The already-applied files must NOT carry them, or the next reader copies
    // the pattern that did not work.
    for (const applied of ['0180_grants.sql', '0190_rls.sql']) {
      assert.doesNotMatch(read(`backend/db/migrations/${applied}`),
        /^(?!--).*\b(REVOKE SELECT ON ALL TABLES|GRANT SELECT ON project_plans)/m,
        `${applied} is already applied everywhere; a statement here reaches only fresh databases`);
    }
  });
});
