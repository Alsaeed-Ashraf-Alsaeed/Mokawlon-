// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The one assertion that crosses from `infra/` into the schema.
//
// `infra/scripts/test/restore-drill-e2e.test.sh` runs the whole restore drill
// against a fake `psql` whose answers are keyed on the query text the drill
// sends. That proves what the drill does GIVEN an answer, and nothing about
// whether a real database would answer at all — and the fake's branch and the
// drill's query are written in the same commit, so they always agree.
//
// The concrete near-miss (`mokawlon-40`): the drill's count floor queries
// `accounts.row_created_at`. If that column did not exist, the real psql would
// error, `primary_floor` would go empty, the floor would fall back to the
// ledger — and on the fresh box that gates Phase A there is no ledger, so the
// ratchet would be inert. Precisely the defect the floor was added to fix, with
// the shell suite green throughout.
//
// So: read the tables and columns out of the drill's own SQL and check them
// against the live database. Extraction is approximate on purpose — it also
// asserts the SHAPE of what it found, so a query written in a form this does
// not recognise fails here rather than passing unread.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DRILL_FILE = readFileSync(join(REPO, 'infra/scripts/restore-drill.sh'), 'utf8');
// Comment lines out. That script explains itself at length, and the explanations
// name the columns it deliberately does NOT read — so extracting over the whole
// file made a paragraph about `max(created_at)` indistinguishable from a query
// using it. Full-line comments only: this file has no trailing ones inside SQL,
// and the shape assertion below fails if that stops being true.
const DRILL = DRILL_FILE.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
const OWNER_URL = process.env.DATABASE_URL
  || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon';

let db;
before(async () => { db = new pg.Client({ connectionString: OWNER_URL }); await db.connect(); });
after(async () => { await db.end(); });

const uniq = (a) => [...new Set(a)].sort();
const found = (re) => uniq([...DRILL.matchAll(re)].map((m) => m[1]));

// `FROM accounts`, `FROM requests`, ...
const tables = found(/\bFROM\s+([a-z_][a-z0-9_]*)\b/g).filter((t) => t !== 'pg_database');
// `max(created_at)`, `WHERE row_created_at <=`
const columns = uniq([
  ...found(/\bmax\(([a-z_][a-z0-9_]*)\)/g),
  ...found(/\bWHERE\s+([a-z_][a-z0-9_]*)\s*<=/g),
]).filter((c) => c !== 't');

describe('every table and column the restore drill names is real', () => {
  test('the extraction found what the drill is known to query', () => {
    // If this fails, the drill grew a query in a shape the regexes above do not
    // see, and the rest of this file silently stopped covering it. Failing here
    // is the point: a check that quietly covers less is the thing this whole
    // week has been about.
    assert.deepEqual(tables, ['accounts', 'complaints', 'requests'],
      `the drill's FROM clauses changed: ${tables}`);
    // One column, on both tables, for both bounds. Everything else in this
    // schema that looks like a date is history the ETL replayed.
    assert.deepEqual(columns, ['row_created_at'],
      `the drill's column references changed: ${columns}`);
  });

  test('each table exists', async () => {
    for (const t of tables) {
      const { rows } = await db.query('SELECT to_regclass($1) IS NOT NULL AS ok', [`public.${t}`]);
      assert.equal(rows[0].ok, true, `restore-drill.sh queries ${t}, which does not exist`);
    }
  });

  test('each column exists on a table the drill names', async () => {
    for (const c of columns) {
      const { rows } = await db.query(
        `SELECT array_agg(table_name ORDER BY table_name) AS on_tables
           FROM information_schema.columns
          WHERE table_schema = 'public' AND column_name = $1 AND table_name = ANY($2)`,
        [c, tables]);
      assert.ok(rows[0].on_tables,
        `restore-drill.sh reads ${c}, which is on none of ${tables}. ` +
        'The drill would lose its floor silently: psql errors, primary_floor goes ' +
        'empty, and on a fresh box there is no ledger to fall back to.');
    }
  });

  test('both bounds on the target read arrival, not history', () => {
    // `mokawlon-40`: the UPPER bound read `max(created_at)`/`max(posted_at)`,
    // which for a migrated row are Firestore dates. A restore that overshoots
    // past cutover and brings the whole migration back then reports a newest
    // row of 2021 against a 2026 target and passes — the same category error
    // as the floor's, in the check that a real drill actually exercised.
    assert.match(DRILL, /max\(row_created_at\) AS t FROM accounts/);
    assert.match(DRILL, /UNION ALL SELECT max\(row_created_at\) FROM requests/);
    assert.doesNotMatch(DRILL, /max\(created_at\)|max\(posted_at\)/,
      'a bound on the target may not read a date the ETL carried over');
  });

  test('the tables with an arrival column are exactly the ones the drill dates', async () => {
    // Two lists that have to be the same list, in two files, with nothing
    // saying so. `mokawlon-90`: the maintenance rule is not "every table with a
    // migrated date" — it is "every table the drill reads a date from", which
    // is a much smaller rule, and it can be one assertion instead of a habit.
    // Adding a third table to either side turns this red until both move.
    const union = /coalesce\(max\(t\)[\s\S]*?\) s/.exec(DRILL);
    assert.ok(union, 'the drill no longer has a union of date sources in the shape this reads');
    const dated = uniq([...union[0].matchAll(/\bFROM\s+([a-z_][a-z0-9_]*)/g)].map((m) => m[1]));

    const { rows } = await db.query(
      `SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'row_created_at'
        ORDER BY table_name`);
    assert.deepEqual(rows.map((r) => r.table_name), dated,
      'a table carries row_created_at and the drill does not date it, or the reverse. '
      + 'Both are wrong: an unused arrival column is a rule nobody remembers, and a '
      + 'dated table without one sends the drill back to reading a Firestore date.');
  });

  test('the floor is counted by arrival, not by the date the ETL carried over', async () => {
    // The drill must ask `row_created_at`. `created_at` for a migrated account
    // is the original Firestore date, so a restore aimed before the ETL fails
    // against a floor derived from rows it correctly does not contain.
    assert.match(DRILL, /count\(\*\) FROM accounts WHERE row_created_at <= /,
      'the count floor must be counted by row_created_at');
  });
});
