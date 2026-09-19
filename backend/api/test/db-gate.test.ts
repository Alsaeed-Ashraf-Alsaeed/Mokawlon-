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
const STRIP = 'env -u MK_DB_OPTIONAL';

function scripts(from: string): Record<string, string> {
  const raw = readFileSync(new URL(from, import.meta.url), 'utf8');
  return (JSON.parse(raw) as { scripts?: Record<string, string> }).scripts ?? {};
}

describe('the database tests cannot be skipped where they are required', () => {
  // Both packages, from one place, because the invariant is the repo's and not
  // this package's — and because the import package is where it has already
  // gone wrong once. `ci.yml` records its six loader tests running in NO
  // environment for a commit.
  // THE API'S DATABASE FILES RUN ONE AT A TIME (14, mokawlon-a0). They share one database,
  // and several count or page the whole directory while others commit contractors. The
  // earlier fix was per fixture — canaries, which the directory leaves out — and it cannot
  // cover an account made through A3, which is a real contractor for the statements between
  // its commit and the test hiding it; that window was hit (C5's count read 4 for 3). The
  // flag closes the class, and this pin is what stops it un-fixing itself the day it is
  // dropped — the reason contractor-reviews.db.test.ts gave for not using it. 5 s → 14 s.
  test('backend/api: the database files run one at a time', () => {
    assert.match(scripts('../package.json')['test:db'], /--test-concurrency=1\b/,
      'backend/api "test:db" runs its database files in parallel again, and files that count or page '
      + 'the directory race the ones that commit contractors');
  });

  for (const [pkg, path] of [
    ['backend/api', '../package.json'],
    ['backend/etl', '../../../backend/etl/package.json'],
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
      // TWO CHANNELS, NOT ONE. `MK_DB_OPTIONAL` is an environment variable, so
      // the manifest is only half of where it can come from: exporting it in a
      // shell to get the fast loop disarms every later run from that shell,
      // including the `git push` an hour afterwards, and a CI job setting it at
      // job level does so permanently. `mokawlon-2f` measured it — the gate
      // line printed ok with six skips against a dead database, and this test
      // saw nothing, because `package.json` was untouched and that is all it
      // reads.
      //
      // So the db script strips the variable rather than merely not setting it,
      // and the strip is asserted here. Nobody reaches this by carelessness
      // about the gate; they reach it by having been convenient about their
      // shell earlier, which is why it cannot be left to discipline.
      assert.ok(s['test:db'].includes(STRIP),
        `${pkg}'s "test:db" no longer strips MK_DB_OPTIONAL, so an exported `
        + `variable disarms the push gate and CI's database job and they report `
        + `a pass having checked nothing: ${s['test:db']}`);

      // And the manifest channel, which is the silent edit: with the opt-out
      // SET on the db script, both gate readers skip six checks and exit 0.
      assert.ok(!s['test:db'].includes(OPT_OUT),
        `${pkg}'s "test:db" script now opts out of needing a database, so the `
        + `push gate and CI's database job would skip and report a pass having `
        + `checked nothing: ${s['test:db']}`);
    });
  }
});
