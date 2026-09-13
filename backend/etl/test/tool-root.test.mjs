// منصة مقاولون — every tool's ROOT must be the repository root.
//
// `backend/tools/*.mjs` build their paths from a ROOT computed by climbing out
// of their own directory. When the tools lived at `tools/`, one `..` reached the
// repository root. `e82f8bcd` moved them to `backend/tools/` and ROOT silently
// became `backend/` — the literal stayed valid and started pointing somewhere
// else.
//
// WHAT THAT COST, and why a guard rather than a note. Twelve tools were
// affected, and the loudest were the four schema generators: they write
// `webapp/src/lib/generated/*.ts` and `mobile-app/lib/data/**`, which are the
// source of truth the spec catalogue and the Dart models come from. Under the
// broken ROOT they would have written a parallel tree at `backend/webapp/…`
// while the real generated files went stale, and nothing would have said so —
// the run succeeds, it just builds the wrong tree. Nobody had run one since the
// move, so no damage; the next person would have found it the hard way.
//
// THE CLASS IS "A PATH THAT DOES NOT LOOK LIKE A PATH", and it is the third
// instance on this branch. `provision-db.sh` reached `bootstrap.sql` with a
// relative climb and broke when `infra` moved; three `.gitignore` rules named
// `saip/` and stopped matching when it moved; and now `..`. None is findable by
// sweeping for path strings, because `".."`, an ignore rule and an `@/` import
// alias are all paths expressed as something else. A guard is the only thing
// that catches the next one. (`mokawlon-2f` found this one and proposed exactly
// this check.)
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO } from '../src/phone-census.mjs';

const TOOLS = join(REPO, 'backend/tools');

describe("every tool's ROOT is the repository root", () => {
  test('the climb reaches a directory holding .git, for every tool that climbs', () => {
    const files = readdirSync(TOOLS).filter((f) => f.endsWith('.mjs'));
    assert.ok(files.length > 5, `only ${files.length} tools found; the scan has stopped matching`);

    // Both idioms in use, matched on the literal each writes rather than on a
    // computed value — a test that re-derived ROOT the way the tool does would
    // agree with the tool about being wrong.
    const climb = /new URL\("((?:\.\.\/?)+)",\s*import\.meta\.url\)|fileURLToPath\(import\.meta\.url\)\),\s*((?:'\.\.',?\s*)+)\)/;
    const wrong = [], checked = [];
    for (const f of files) {
      const src = readFileSync(join(TOOLS, f), 'utf8');
      const m = src.match(/^const ROOT = .*$/m);
      if (m === null) continue;              // a tool that names no ROOT
      checked.push(f);
      // How many levels does it climb? Count the `..` segments in the line.
      const levels = (m[0].match(/\.\./g) ?? []).length;
      const resolved = join(TOOLS, ...Array(levels).fill('..'));
      if (!existsSync(join(resolved, '.git'))) wrong.push(`${f}: climbs ${levels} to ${resolved}`);
    }
    // THE CONTROL FIRST: an empty file list satisfies the assertion below, and a
    // regex that stopped matching `const ROOT` is exactly how that happens.
    assert.ok(checked.length >= 10,
      `only ${checked.length} tools declare a ROOT; the matcher has stopped matching`);
    assert.deepEqual(wrong, [],
      `these tools' ROOT is not the repository root — every path they build is `
      + `wrong by one directory:\n  ${wrong.join('\n  ')}`);
  });

  test('and the repo root is where this test thinks it is', () => {
    // The premise. `REPO` comes from `phone-census.mjs`, which climbs too, so if
    // IT is wrong the assertion above compares two wrong answers and passes.
    assert.ok(existsSync(join(REPO, '.git')), `REPO is not a git root: ${REPO}`);
    assert.ok(existsSync(join(REPO, 'backend')) && existsSync(join(REPO, 'webapp')),
      `REPO does not hold the four top-level folders: ${REPO}`);
  });
});
