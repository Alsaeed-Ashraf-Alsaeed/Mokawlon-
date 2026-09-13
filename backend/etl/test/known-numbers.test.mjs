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
// THE SCAN IS NOT LOCAL ANY MORE. It lived here and, five identical steps at a
// time, also in `scripts/refresh-known-numbers.mjs`, which WRITES the ledger
// this reads — so the two had to walk the same file set for the comparison
// below to mean anything, and nothing made them (`mokawlon-2f`). Worse, the two
// failure directions are not symmetric: a narrowing in the writer reds this
// gate loudly, a narrowing HERE is silent. `numbersInTrackedFiles` carries the
// argument in full.
import { KNOWN_LIST as LIST, knownNumbers, numbersInTrackedFiles } from '../src/phone-census.mjs';

const known = knownNumbers();

// THE SCOPE IS SAUDI MOBILES, and the name of this suite used to imply
// otherwise. `locateNationals` recognises a nine-digit national beginning 5, or
// `966` and that — which is what a Saudi mobile is, and nothing else. A foreign
// number in a tracked file is not detected, so it is not declared either, and
// this gate would not notice a second one arriving.
//
// That is not hypothetical. `backend/tools/moderator-no-code.mjs` became tracked today
// and names three moderators: two are Saudi and both are declared below, and the
// third is a foreign number the detector cannot see. `mokawlon-2f` measured two
// and reported the file's own count as off by one — the count was right and the
// instrument is narrower than the claim, which is the same shape as everything
// else this gate has taught us, arriving in the gate's own name.
//
// Widening it is not obviously right: any `+` followed by a run of digits would
// match version strings, timestamps and identifiers, and a gate with false
// positives gets switched off. So the scope stays and the NAME stops overstating
// it, because "no phone number appears in a tracked file" is a claim somebody
// will lean on.
describe('no SAUDI MOBILE appears in a tracked file that was not there before', () => {
  const found = numbersInTrackedFiles();

  test('every number in the repository is one somebody already accounted for', () => {
    const fresh = [...found.entries()]
      .filter(([n]) => !known.has(n))
      .map(([n, files]) => `${n}  in ${[...files].slice(0, 3).join(', ')}`);
    assert.deepEqual(fresh, [],
      'these appeared in tracked files and are not in ' + LIST + ':\n  ' + fresh.join('\n  ')
      + '\n\n  If one is a FIXTURE, add it: cd backend/etl && npm run numbers:refresh'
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
      + '\n  Refresh it: cd backend/etl && npm run numbers:refresh');
  });

  test('the scan reached enough of the repository to mean anything', () => {
    // A `git ls-files` that returns nothing, or a scanner that stops matching,
    // makes both assertions above vacuously true.
    assert.ok(found.size >= 100,
      `only ${found.size} numbers found across the repository — the scanner has `
      + 'probably stopped matching, and an empty scan passes everything');
  });
});
