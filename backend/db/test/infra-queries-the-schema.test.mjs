// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The one assertion that crosses from `infra/` into the schema.
//
// `backend/infra/scripts/test/restore-drill-e2e.test.sh` runs the whole restore drill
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
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DRILL_FILE = readFileSync(join(REPO, 'backend/infra/scripts/restore-drill.sh'), 'utf8');
// Comment lines out. That script explains itself at length, and the explanations
// name the columns it deliberately does NOT read — so extracting over the whole
// file made a paragraph about `max(created_at)` indistinguishable from a query
// using it. Full-line comments only: this file has no trailing ones inside SQL,
// and the shape assertion below fails if that stops being true.
const DRILL = DRILL_FILE.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
const OWNER_URL = databaseUrl();

let db;
before(async () => { db = new pg.Client({ connectionString: OWNER_URL }); await db.connect(); });
after(async () => { await db.end(); });

const uniq = (a) => [...new Set(a)].sort();

describe('every query the drill actually issues is one the schema can answer', () => {
  // The instrument, rather than the regexes below.
  //
  // `mokawlon-40` wrote a statement that got past all five of those:
  //
  //   SELECT count(*) FROM accounts a JOIN ideabooks i ON i.owner_id = a.id
  //    WHERE a.wishlist_at <= now()
  //
  // `ideabooks` is invisible to a `FROM (\w+)` pattern because it arrives by
  // JOIN, and `a.wishlist_at` is invisible to the column pattern because the
  // class stops at the dot. And the shape assertion cannot save it: a query the
  // regexes CANNOT see leaves the found set identical, so it passes. Both
  // repairs made to that extraction so far were on the false-positive side.
  //
  // So this reads the queries the drill ISSUES. `restore-drill-e2e.test.sh`
  // already runs the whole script against a fake psql that sees every statement
  // on every branch a scenario reaches; it now dumps them, and each is EXPLAINed
  // here — which parses and plans against the real catalogue, resolving every
  // table, column and function, without executing anything.
  //
  // The honest boundary this replaces the regex one with: coverage is "every
  // query an e2e scenario reaches", which is narrower than "every query two
  // regexes recognise" and, unlike it, assertable — the count below fails if the
  // scenario set stops exercising the script.
  let observed = [];
  before(() => {
    const dir = mkdtempSync(join(tmpdir(), 'drill-q-'));
    const dump = join(dir, 'queries.sql');
    try {
      // A failing e2e run still logged the statements it issued before it died,
      // and those are exactly the ones worth checking — a drill that asks for a
      // column the schema has not got fails the run AND is the thing this test
      // is for. The e2e suite reports its own failures; this one reads the
      // evidence either way.
      try {
        execFileSync('bash', [join(REPO, 'backend/infra/scripts/test/restore-drill-e2e.test.sh')],
          { env: { ...process.env, DRILL_QUERY_DUMP: dump }, stdio: 'pipe' });
      } catch { /* its own suite is the one that reports that */ }
      observed = [...new Set(readFileSync(dump, 'utf8').split('\n;;;\n')
        .map((q) => q.trim()).filter(Boolean))];
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('the harness reached enough of the drill to be worth checking', () => {
    // A dump that collapses to nothing passes every assertion below it.
    assert.ok(observed.length >= 6,
      `only ${observed.length} distinct statements observed — the e2e scenarios stopped `
      + 'exercising the drill, and this whole check silently covers less');
  });

  test('each one plans against a migrated database', async () => {
    for (const q of observed) {
      await assert.doesNotReject(() => db.query(`EXPLAIN ${q}`),
        `the drill issues a statement this schema cannot answer:\n${q}`);
    }
  });
});

describe('every table and column the restore drill names is real', () => {
  // Three assertions that used to sit here — that the extraction recognised the
  // drill's queries, that each table it named exists, and that each column
  // exists — are gone. EXPLAINing the statements the drill actually issues
  // covers all three strictly better, and `mokawlon-40` showed the regexes
  // could not see a table arriving by JOIN or a qualified `a.column` at all.
  //
  // What stays below is the part regex is the RIGHT tool for: these do not ask
  // whether a column exists, they assert which column was chosen. EXPLAIN is
  // perfectly happy to plan `max(created_at)`; that is the bug, not a typo.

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

  // The SECOND crossing from infra into the schema, and it arrived the same way: the store's
  // front door decides what is served, the schema decides which keys exist, and nothing said so.
  // `mokawlon-a0`, batch 19b: 0233 minted `incoming/` while the old deny list named prefixes from
  // before. Since 59e the door is an ALLOWLIST — two `handle` blocks, the public bucket for GET and
  // HEAD and the private bucket only with a signature — and the property is the same one, restated:
  // nothing the schema mints for an upload is reachable without a signature.
  //
  // Two halves, both read here. The KEYS: `s3-store.ts` puts `public/<rest>` in the public bucket
  // and every other key, whole, in the private one (`locate`, pinned by `s3-store.test.ts`), so a
  // signed key must never begin `public/` — it would be a PUT into the bucket anonymous may read.
  // The DOOR: the Caddyfile's allowlist is exactly those two doors, read from the file. The list
  // of prefixes cannot be derived from the list, so the database is asked what it mints, by
  // minting one of each.
  test('nothing the schema mints for an upload is reachable without a signature', async () => {
    const CADDY = readFileSync(join(REPO, 'backend/infra/caddy/Caddyfile.store'), 'utf8')
      .split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    // Completeness is keyed on what FORWARDS, not on the `handle` keyword. A `deepEqual` over
    // `handle <matcher>` blocks read past a third door spelled `handle_path /b/*` — a different
    // directive the pattern never matched — while a live proxy forwarded /b/* to the backups
    // (mokawlon-c8, 59e F3). Every door that reaches the store needs a `reverse_proxy`, so the
    // count of that is the spelling-independent guard; store-proxy.test.sh counts the same handlers
    // in the ADAPTED config, which is proof against structure too, where caddy is installed.
    const forwards = [...CADDY.matchAll(/\breverse_proxy\b/g)].length;
    assert.equal(forwards, 2,
      `the store forwards through ${forwards} doors, not two — a third forwarding door is new however it is spelled`);
    const matcher = (name) => {
      const m = new RegExp(`@${name}\\s*\\{([^}]*)\\}`).exec(CADDY);
      assert.ok(m, `the @${name} matcher is not in the shape this reads`);
      return m[1].split('\n').map((l) => l.trim()).filter(Boolean);
    };
    assert.deepEqual(matcher('public'), ['path /public/*', 'method GET HEAD'],
      'the public door is GET and HEAD of the public bucket, and nothing else');
    const signed = matcher('signed');
    assert.ok(signed.includes('path /private/*') && signed.includes('query X-Amz-Signature=*'),
      `the private bucket is reached only with a signature: ${JSON.stringify(signed)}`);

    const phone = '+966552170069';  // declared in backend/etl/fixtures/known-numbers.txt
    await db.query('DELETE FROM accounts WHERE phone = $1', [phone]);
    const me = (await db.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'رافع', true) RETURNING id`, [phone])).rows[0].id;
    try {
      await db.query("SELECT set_config('app.account_id', $1, false)", [me]);
      const minted = [];
      for (const [kind, type] of [['public_image', 'image/webp'], ['verification_doc', 'application/pdf'],
                                  ['stage_evidence', 'image/png'], ['chat_image', 'image/webp']]) {
        const { rows: [r] } = await db.query(
          'SELECT outcome, object_key FROM upload_sign($1::upload_kind, $2, 100)', [kind, type]);
        assert.equal(r.outcome, 'signed', `upload_sign refused ${kind}, so this measured nothing`);
        minted.push(String(r.object_key).split('/')[0] + '/');
      }
      assert.equal(uniq(minted).length, 4, 'four kinds must live in four places, or this check is weaker than it reads');
      for (const prefix of uniq(minted)) {
        assert.notEqual(prefix, 'public/',
          'the schema signs a PUT into the public bucket — the one anonymous may read. A public image '
          + 'is signed into incoming/ and reaches public/ only by U2\'s copy, after the check (0233).');
      }
    } finally {
      await db.query("SELECT set_config('app.account_id', '', false)");
      await db.query('DELETE FROM accounts WHERE phone = $1', [phone]);
      await db.query("DELETE FROM rate_limits WHERE scope = 'uploads' AND key = $1", [me]);
    }
  });

  test('the floor is counted by arrival, not by the date the ETL carried over', async () => {
    // The drill must ask `row_created_at`. `created_at` for a migrated account
    // is the original Firestore date, so a restore aimed before the ETL fails
    // against a floor derived from rows it correctly does not contain.
    assert.match(DRILL, /count\(\*\) FROM accounts WHERE row_created_at <= /,
      'the count floor must be counted by row_created_at');
  });
});
