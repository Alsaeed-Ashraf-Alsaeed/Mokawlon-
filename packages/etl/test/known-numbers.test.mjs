// منصة مقاولون — a number appeared that was not here before.
//
// `fixtures-vs-production` is the check that has caught a real customer number
// going into a tracked file four times in one session. It needs the production
// export to compare against, and a CI runner has none — the export is
// gitignored — so it SKIPS there, loudly and correctly. `mokawlon-3a` planted a
// real production number in a tracked source file, ran the suite the way the
// `etl` job runs it, and it went green.
//
// So the chain was: `gate` requires `etl`, `etl` passes, and the one check that
// would have caught the incident cannot run where the incident happens, which
// is a push. And it was not in `pre-push` either, so it ran nowhere
// automatically — only when somebody typed it. That is the "102 assertions that
// only ran when I remembered" shape, pointed at the check that found a real leak.
//
// THIS NEEDS NO PRODUCTION DATA, so it runs everywhere. It cannot tell a real
// number from a fixture. What it can tell is that a number appeared which was
// not here before, and that is the event — a number arriving in a tracked file
// becomes a visible edit to a list rather than a line in a diff nobody reads.
// The export-backed check, which CAN tell real from fake, still runs wherever
// the data is.
//
// Not a hash set of the export, which was the other option: without a secret
// salt a committed hash set of Saudi mobiles is brute-forceable in seconds —
// the space is 10^8 — and with one it needs a secret on the runner, which is an
// owner action for a weaker check. This asserts something the repository can
// know about itself.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { nationalsIn } from '../src/phone-identity.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const LIST = 'packages/etl/fixtures/known-numbers.txt';

const known = new Set(readFileSync(join(REPO, LIST), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));

/** Every Saudi mobile in every tracked file, and where it is. */
function scan() {
  const files = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8' })
    .trim().split('\n').filter((f) => f && f !== LIST);
  const found = new Map();
  for (const f of files) {
    let text;
    try { text = readFileSync(join(REPO, f), 'utf8'); } catch { continue; }
    if (text.includes('\0')) continue;
    for (const line of text.split('\n')) {
      for (const n of nationalsIn(line)) {
        if (!found.has(n)) found.set(n, new Set());
        found.get(n).add(f);
      }
    }
  }
  return found;
}

describe('no phone number appears in a tracked file that was not there before', () => {
  const found = scan();

  test('every number in the repository is one somebody already accounted for', () => {
    const fresh = [...found.entries()]
      .filter(([n]) => !known.has(n))
      .map(([n, files]) => `${n}  in ${[...files].slice(0, 3).join(', ')}`);
    assert.deepEqual(fresh, [],
      'these appeared in tracked files and are not in ' + LIST + ':\n  ' + fresh.join('\n  ')
      + '\n\n  If one is a FIXTURE, add it: npm run numbers:refresh -w @mokawlon/etl'
      + '\n  If one is REAL, it does not belong in the repository — and the export-backed'
      + '\n  check in fixtures-vs-production.test.mjs is what can tell you which it is,'
      + '\n  on a machine that has the export.');
  });

  test('and the list has not outlived the fixtures it describes', () => {
    // Otherwise it accumulates: a number removed from the repository stays
    // permitted forever, and the next real one that happens to match it is
    // waved through. Same reason MAY_STAMP has a staleness assert under it.
    const stale = [...known].filter((n) => !found.has(n));
    assert.deepEqual(stale, [],
      'these are listed and no longer appear anywhere, so the list is permitting '
      + 'numbers nothing uses:\n  ' + stale.join('\n  ')
      + '\n  Refresh it: npm run numbers:refresh -w @mokawlon/etl');
  });

  test('the scan reached enough of the repository to mean anything', () => {
    // A `git ls-files` that returns nothing, or a scanner that stops matching,
    // makes both assertions above vacuously true.
    assert.ok(found.size >= 100,
      `only ${found.size} numbers found across the repository — the scanner has `
      + 'probably stopped matching, and an empty scan passes everything');
  });
});
