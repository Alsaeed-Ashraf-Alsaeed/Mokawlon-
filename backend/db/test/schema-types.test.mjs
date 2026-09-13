// منصة مقاولون — schema.ts is generated, and until now nothing said by what.
//
// 2,039 lines of it arrived inside `3e20242`, a commit whose message is
// entirely about three-valued logic, together with `kysely`, `kysely-codegen`
// and `typescript` and 862 lines of lockfile. `mokawlon-90` found it and asked
// the question that matters: not "is it right" — it was — but "what in this
// repository can produce it again". Nothing could. No npm script, no test, no
// CI step, no line in `pre-push`, no mention in any doc. They checked all five.
//
// The command is now `npm run db:types` in `package.json`, and THIS TEST RUNS
// THAT SCRIPT rather than a copy of it. Re-spelling the flags here would have
// been a second definition of the artefact, drifting silently from the first,
// which is the bug one layer up from the one being fixed.
//
// A near-miss while writing it, worth keeping because it is the same class as
// everything else this week: the first reproduction ran `kysely-codegen` with
// 90's flags and no `--out-file`, so it wrote into `node_modules/kysely-codegen/
// dist/db.d.ts` and left `schema.ts` untouched — and the diff that followed
// compared the committed file with itself and reported BYTE-IDENTICAL. A check
// whose subject was never written to says exactly what a passing check says.
//
// NOTHING IMPORTS schema.ts YET — `backend/api` does not exist. That is the
// argument FOR this check rather than against it: a drift between the schema
// and these types would stay invisible until the first handler is written, and
// would then read as the handler being wrong. A generated artefact with no
// consumer is the one that most needs a check, because nothing else is
// exercising it.
//
// IT REWRITES A TRACKED FILE ON PURPOSE. When the schema has moved, the useful
// state to be left in is one where the regenerated types are sitting in the
// working tree ready to read and commit — not one where a test reported a
// mismatch and threw the answer away. It is idempotent whenever it is green.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Client } from 'pg';

const PKG = resolve(import.meta.dirname, '..');
const REPO = resolve(PKG, '../..');
const REL = 'backend/db/schema.ts';

// The tables the generated types deliberately do not describe. Each needs a
// reason, and the set is checked against the database rather than asserted
// about, so a new `migration_*` table joining the exclusion — or one leaving it
// — is a visible edit here instead of a silent change in coverage.
const EXCLUDED = new Map([
  ['pgmigrations', 'node-pg-migrate’s own ledger; the API never reads it'],
  ['migration_files', 'which migration file ran when — read by the drift test, in SQL'],
  ['migration_runs', 'the ETL’s own run log; the loaders are .mjs and use no types'],
  ['migration_id_map', 'the ETL identity map, same'],
  ['migration_quarantine', 'the ETL quarantine, same'],
  ['app_write_surface', 'a test artefact: the declared write surface, read by the audit suite'],
]);

describe('the generated types can be produced by something other than memory', () => {
  test('npm run db:types reproduces schema.ts exactly', () => {
    const script = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8')).scripts['db:types'];
    assert.ok(script, 'there is no db:types script, which is the whole finding');
    assert.match(script, /--out-file schema\.ts/,
      'without --out-file this writes into node_modules and leaves schema.ts alone, '
      + 'which is how the first reproduction of it reported success');

    const run = spawnSync('npm', ['run', 'db:types', '--silent'],
      { cwd: PKG, encoding: 'utf8', env: process.env });
    assert.equal(run.status, 0, `db:types failed:\n${run.stderr}`);

    const diff = spawnSync('git', ['-C', REPO, 'diff', '--exit-code', '--', REL],
      { encoding: 'utf8' });
    assert.equal(diff.status, 0,
      'schema.ts does not match what the schema in this database generates. The '
      + 'regenerated file is now in your working tree — read the diff and commit it '
      + `if the migration behind it is intended:\n${diff.stdout.slice(0, 4000)}`);
  });

  test('and it describes every table except the ones named here', async () => {
    // A `--exclude-pattern` is a regex, and a regex that stops matching excludes
    // nothing while one that matches too much excludes silently. Both directions.
    const db = new Client(process.env.DATABASE_URL);
    await db.connect();
    try {
      const tables = (await db.query(`
        SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY 1`)).rows.map((r) => r.t);
      assert.ok(tables.length >= 80,
        `only ${tables.length} tables found — the catalogue query has stopped matching`);

      const ts = readFileSync(join(PKG, 'schema.ts'), 'utf8');
      // kysely-codegen emits `  tableName: TableName;` inside `export interface DB`.
      const described = new Set([...ts.matchAll(/^ {2}([a-z][A-Za-z0-9]*):/gm)].map((m) => m[1]));
      const camel = (t) => t.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

      const missing = tables.filter((t) => !EXCLUDED.has(t) && !described.has(camel(t)));
      assert.deepEqual(missing, [],
        `these tables exist and the generated types do not describe them, so a handler `
        + `touching one gets no type at all:\n  ${missing.join('\n  ')}`);

      const leaked = [...EXCLUDED.keys()].filter((t) => described.has(camel(t)));
      assert.deepEqual(leaked, [],
        `the exclusion pattern no longer excludes these:\n  ${leaked.join('\n  ')}`);

      const gone = [...EXCLUDED.keys()].filter((t) => !tables.includes(t));
      assert.deepEqual(gone, [],
        `these are excluded and no longer exist, so the pattern is carrying dead weight `
        + `and would silently cover a future table of the same name:\n  ${gone.join('\n  ')}`);
    } finally { await db.end(); }
  });
});
