// منصة مقاولون — the database gate stays armed.
//
// `contractors.db.test.ts` skips when it cannot reach a database, and a skip
// exits 0. That is right for the broad suite, which runs in environments with
// no database at all, and wrong everywhere else: the push gate and CI's
// database job read an exit code and nothing else, so a skip there is a step
// reporting a pass having checked nothing.
//
// The file therefore requires a database unless `MK_DB_OPTIONAL=1` says
// otherwise, and exactly one script sets it. THIS TEST GUARDS THAT ARRANGEMENT,
// because nothing else does: the flag lives in a `package.json` string and is
// read in a `.ts` file, and no compiler, linter or test relates the two.
//
// `mokawlon-e6` measured the hole in the first version, which had the default
// the other way round — `MK_DB_REQUIRED=1` on the db script:
//
//     node --test test/contractors.db.test.ts   ->   skipped 6, exit 0
//
// Running the file directly is the first thing a new caller reaches for, and it
// bypassed the arming. Inverting the default fixed that; this pins the
// inversion, so dropping the opt-out — or, the silent direction, adding it to
// the db script — reds here instead of quietly restoring skip-and-pass.
//
// IT READS THE MANIFEST, NOT THE ENVIRONMENT. Asserting on
// `process.env.MK_DB_OPTIONAL` would derive the expectation from the mechanism
// under guard and pass however the scripts drifted.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const OPT_OUT = 'MK_DB_OPTIONAL=1';

function scripts(from: string): Record<string, string> {
  const raw = readFileSync(new URL(from, import.meta.url), 'utf8');
  return (JSON.parse(raw) as { scripts?: Record<string, string> }).scripts ?? {};
}

describe('the database tests cannot be skipped where they are required', () => {
  // Both packages, from one place, because the invariant is the repo's and not
  // this package's — and because the import package is where it has already
  // gone wrong once. `ci.yml` records its six loader tests running in NO
  // environment for a commit.
  for (const [pkg, path] of [
    ['apps/api', '../package.json'],
    ['packages/etl', '../../../packages/etl/package.json'],
  ] as const) {
    test(`${pkg}: the broad suite opts out, and the db script does not`, () => {
      const s = scripts(path);
      assert.ok(s.test, `${pkg} has no "test" script`);
      assert.ok(s['test:db'], `${pkg} has no "test:db" script`);

      // The broad suite runs where there is no database — pre-push's fast line,
      // CI's non-database jobs — so it must keep saying skipping is acceptable.
      // Dropping this is the loud direction: those runs go red rather than
      // silent. Pinned anyway so the red arrives as a sentence.
      assert.ok(s.test.includes(OPT_OUT),
        `${pkg}'s "test" script lost ${OPT_OUT}, so the database tests will now `
        + `FAIL wherever no database exists: ${s.test}`);

      // And this is the silent direction, which is the one worth the file.
      // `test:db` is called only by the push gate and CI's database job. With
      // the opt-out on it, both would skip six checks and exit 0, and neither
      // reader can tell that from having run them.
      assert.ok(!s['test:db'].includes('MK_DB_OPTIONAL'),
        `${pkg}'s "test:db" script now opts out of needing a database, so the `
        + `push gate and CI's database job would skip and report a pass having `
        + `checked nothing: ${s['test:db']}`);
    });
  }
});
