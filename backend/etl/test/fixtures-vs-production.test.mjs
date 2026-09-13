// No fixture in this repository may be a real person's phone number.
//
// SECURITY.md records why a pattern check cannot find these: the number looks
// real because it is. Membership against the production export is the only
// test that works — and membership ALONE is not enough, which is the second
// half of that lesson and the reason this file exists.
//
// A sweep that searched for `+966500000185` replaced it and reported success
// while the same subscriber sat in the tree as `0500000185`, `500000185`,
// `50 00 00 185`, `050 000-0185`, `+966 500 000 185` and in Arabic-Indic
// digits. None of those contains the string it searched for. So this test
// compares DIGITS, never text. How that is done lives in
// `src/phone-identity.mjs` — one definition, so the thing that FINDS a number
// and the thing that would REWRITE it cannot disagree.
//
// (Those examples use the INVENTED number. Writing the real one here is a
// mistake this file caught three times while being written — twice in prose
// about removing it, and once in this very comment. Note also that it could
// not see itself until `git add`, because `git ls-files` does not list an
// untracked file: a new file is checked from the moment it is staged, which
// is before any commit, but not before that.)
//
// It runs against the export when one is on disk. When there is none it skips
// LOUDLY rather than passing — a silent pass here is the exact shape of the
// failure it exists to catch.
//
// The first draft of this file stripped every non-digit from the whole line
// and then looked for a boundary. Stripping fuses the line into one number,
// so no boundary survives and nothing matched — it parsed 0 numbers out of a
// 4.7 MB export and would have passed forever had the sanity assertion below
// not existed. Digits are joined ACROSS PHONE PUNCTUATION ONLY, never across
// arbitrary text.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nationalsIn } from '../src/phone-identity.mjs';
// The export reader, the `OURS` allowlist and the fixture ledger live in
// `phone-census.mjs` because three checks ask the same two questions — this
// one, `known-numbers`, and the pushed-range scanner — and a second copy of
// `OURS` here would go stale the first time the owner answers YOUR-STEPS item 1.
import { REPO, EXPORT_DIR, OURS, hasExport, numbersInProduction }
  from '../src/phone-census.mjs';

function trackedTextFiles() {
  const out = execFileSync('git', ['-C', REPO, 'ls-files', '-z'], { maxBuffer: 1 << 28 });
  return out.toString('utf8').split('\0').filter(Boolean).filter((p) => {
    // The export itself is gitignored; backups and binaries are not fixtures.
    if (p.startsWith('backend/tools/backups/')) return false;
    if (/\.(png|jpg|jpeg|webp|gif|pdf|jks|keystore|ttf|otf|woff2?|ico|mp4|zip)$/i.test(p)) return false;
    return true;
  });
}

// LIMIT, stated so nobody reads a green run as more than it is: this checks
// SAUDI mobiles only. A foreign number in the export would not be parsed and so
// could not be flagged. Every customer number seen so far is Saudi; the one
// foreign number in this repository is the owner's own.
test('no tracked file carries a phone number that is in the production export', (t) => {
  // GUARD ON WHAT THE TEST NEEDS, NOT ON THE DIRECTORY. `existsSync(EXPORT_DIR)`
  // never fired, because `out/export/manifest.json` is tracked — so git creates
  // the directory on every checkout and it is always there, empty. The guard
  // passed, the parse ran over nothing, and the assertion said "only 0 numbers
  // parsed out of the export — the parser is wrong, not the data", which is the
  // message for the opposite situation and the one a CI runner would show.
  // (`mokawlon-90`.)
  //
  // Same shape as a readability sweep needing a row: a check whose reach
  // depends on something it does not control, with a failure message pointing
  // away from the cause. A zero-row parse stays an assertion for the case where
  // there IS an export.
  if (!hasExport()) {
    // Not `t.skip()` with a shrug: say what was not checked, so a green run
    // never reads as "verified" when nothing was verified.
    t.diagnostic('NO EXPORT ON DISK — this check did NOT run.');
    t.diagnostic(`Put one at ${EXPORT_DIR} (cd backend/etl && npm run export) to enforce it.`);
    return t.skip('no production export available to compare against');
  }

  const production = numbersInProduction();
  assert.ok(production.size > 100,
    `only ${production.size} numbers parsed out of the export — the parser is wrong, not the data`);

  const hits = [];
  for (const path of trackedTextFiles()) {
    let text;
    try { text = readFileSync(join(REPO, path), 'utf8'); } catch { continue; }
    if (text.includes('\0')) continue;                       // binary that slipped the extension list
    text.split('\n').forEach((line, i) => {
      // Normalise the LINE once and look the result up, rather than testing
      // every known number against every line. The first version did the
      // latter — 2,436 numbers x every line of 1,080 files, compiling a
      // pattern each time — and simply never finished. Same answer, and it
      // is the shape the check should have had anyway: extract the identity,
      // then ask whether it is one of the leaked ones.
      for (const n of nationalsIn(line)) {
        if (OURS.has(n) || !production.has(n)) continue;
        // Print the last four digits only: this message can end up in CI
        // logs, and the whole point is to stop spreading these.
        hits.push(`${path}:${i + 1}  (…${n.slice(-4)})`);
        return;
      }
    });
  }

  assert.deepEqual(hits, [],
    `A real person's phone number is in these tracked files.\n` +
    `Fix the fixture, never this test. Use +96650000000N.\n` +
    hits.join('\n'));
});
