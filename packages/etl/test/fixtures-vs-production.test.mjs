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
// compares DIGITS, never text: Arabic-Indic folded to ASCII, digits joined
// across phone punctuation, then substring.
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
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const REPO = resolve(import.meta.dirname, '../../..');
const EXPORT_DIR = join(REPO, 'packages/etl/out/export');

const foldArabic = (s) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));

// Return the maximal digit runs in a line, joining digits that are separated
// ONLY by the characters people put inside a phone number. `50 00 00 185` and
// `050 000-0185` each become one run; `123 | 456` stays two, because `|` is
// not phone punctuation. Runs longer than E.164 are dropped: nothing that long
// is a phone number, and scanning them only invites coincidental matches.
const runsIn = (line) =>
  (foldArabic(line)
    .replace(/(?<=\d)[ \t\u00a0.\-()]+(?=\d)/g, '')
    .match(/\d+/g) || []
  ).filter((r) => r.length >= 9 && r.length <= 16);

// A Saudi mobile in E.164 is +9665 plus eight digits. The national part
// (9 digits, leading 5) is the identity: it is what survives every spelling.
const SAUDI_NATIONAL = /^(?:00)?(?:966)?0?(5\d{8})$/;

function numbersInProduction() {
  const found = new Set();
  for (const f of readdirSync(EXPORT_DIR)) {
    if (!f.endsWith('.jsonl')) continue;
    const text = readFileSync(join(EXPORT_DIR, f), 'utf8');
    for (const line of text.split('\n')) {
      for (const run of runsIn(line)) {
        const m = SAUDI_NATIONAL.exec(run);
        if (m) found.add(m[1]);
      }
    }
  }
  return found;
}

// The platform's OWN published contact numbers. These are in production (they
// have accounts) so membership flags them, and they are in the repository on
// purpose: the support number is the one printed in the site footer and on the
// support pages, which is what a support number is for.
//
// Every entry is the 9-digit national form, and every entry needs a reason. An
// entry whose reason is "the test was red" is the bug this file exists to stop.
const OURS = new Map([
  // Support number: SiteFooter.tsx, /support, /complaints; moderator; enrolled
  // by tools/enrol-moderator.mjs. Published since January 2024.
  ['559020008', 'the platform support number, published on purpose'],
  // Second moderator handset; same enrolment list.
  ['539783865', 'the second moderator number'],
]);
// PENDING: the owner has been asked to confirm both are theirs (YOUR-STEPS.md,
// item 1). Until they say so this allowlist is an assumption, not a fact — and
// if either turns out not to be theirs, DELETE THE ENTRY. The test going red is
// the point; it is how the number gets found and changed.

function trackedTextFiles() {
  const out = execFileSync('git', ['-C', REPO, 'ls-files', '-z'], { maxBuffer: 1 << 28 });
  return out.toString('utf8').split('\0').filter(Boolean).filter((p) => {
    // The export itself is gitignored; backups and binaries are not fixtures.
    if (p.startsWith('tools/backups/')) return false;
    if (/\.(png|jpg|jpeg|webp|gif|pdf|jks|keystore|ttf|otf|woff2?|ico|mp4|zip)$/i.test(p)) return false;
    return true;
  });
}

// LIMIT, stated so nobody reads a green run as more than it is: this checks
// SAUDI mobiles only. A foreign number in the export would not be parsed and so
// could not be flagged. Every customer number seen so far is Saudi; the one
// foreign number in this repository is the owner's own.
test('no tracked file carries a phone number that is in the production export', (t) => {
  if (!existsSync(EXPORT_DIR)) {
    // Not `t.skip()` with a shrug: say what was not checked, so a green run
    // never reads as "verified" when nothing was verified.
    t.diagnostic('NO EXPORT ON DISK — this check did NOT run.');
    t.diagnostic(`Put one at ${EXPORT_DIR} (npm run export -w @mokawlon/etl) to enforce it.`);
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
      for (const run of runsIn(line)) {
        for (const n of production) {
          if (OURS.has(n)) continue;
          if (run.includes(n)) {
            // Print the last four digits only: this message can end up in CI
            // logs, and the whole point is to stop spreading these.
            hits.push(`${path}:${i + 1}  (…${n.slice(-4)})`);
            return;
          }
        }
      }
    });
  }

  assert.deepEqual(hits, [],
    `A real person's phone number is in these tracked files.\n` +
    `Fix the fixture, never this test. Use +96650000000N.\n` +
    hits.join('\n'));
});
