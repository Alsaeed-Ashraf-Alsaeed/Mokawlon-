// منصة مقاولون — who the numbers in this repository are, in one place.
//
// Three checks ask the same two questions and used to answer them three ways:
// `known-numbers` asks "was this number already accounted for", and both
// `fixtures-vs-production` and the pushed-range scanner ask "is this number a
// real subscriber". The lists behind those answers — the fixture ledger, the
// production export, the platform's own published handsets — belong to the
// repository rather than to any one test, and a second copy of `OURS` in the
// scanner would have gone stale the first time the owner answered item 1 of
// YOUR-STEPS.md. Same argument as `nationalsIn` living in `phone-identity.mjs`:
// the thing that FINDS a number and the thing that EXCUSES one cannot be
// allowed to disagree.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { nationalsIn } from './phone-identity.mjs';

export const REPO = resolve(import.meta.dirname, '../../..');

/** Where the production export is, and `EXPORT_DIR` decides — the same way
 *  `verifiers.mjs` decides, because there cannot be two answers to «where is
 *  the data».
 *
 * This was repo-relative and ignored the variable, which `mokawlon-3a` caught
 * by running the suite from a worktree with `EXPORT_DIR` pointed at a real
 * export: every `L` verifier read it happily and this said «no production
 * export available to compare against». The message was true about the
 * directory it looked in and false about the question it was asked.
 *
 * And it failed in the silent direction, on the half of the PII protection that
 * can tell a real number from an invented one — so anybody auditing from a
 * worktree, or a runner that mounts the export elsewhere, got the green without
 * the check. The data-free ratchet still runs everywhere, so the first line
 * held; this is the second, and it exists precisely because the first cannot
 * tell real from fake. */
export const EXPORT_DIR = process.env.EXPORT_DIR
  ? resolve(process.env.EXPORT_DIR)
  : join(REPO, 'backend/etl/out/export');
export const KNOWN_LIST = 'backend/etl/fixtures/known-numbers.txt';

/** The platform's OWN published contact numbers.
 *
 * These are in production — they have accounts — so membership flags them, and
 * they are in the repository on purpose: the support number is the one printed
 * in the site footer and on the support pages, which is what a support number
 * is for.
 *
 * Every entry needs a reason. An entry whose reason is "the test was red" is
 * the bug these checks exist to stop.
 *
 * CONFIRMED by the owner on 11 September 2026 (YOUR-STEPS.md, item E): both
 * numbers are theirs. If that ever stops being true, DELETE THE ENTRY: the
 * check going red is how a number gets found and changed.
 */
export const OURS = new Map([
  // Support number: SiteFooter.tsx, /support, /complaints; moderator; enrolled
  // by backend/tools/enrol-moderator.mjs. Published since January 2024.
  ['559020008', 'the platform support number, published on purpose'],
  // Second moderator handset; same enrolment list.
  ['539783865', 'the second moderator number'],
]);

/** The fixture ledger: numbers somebody has already accounted for. */
export const knownNumbers = () => new Set(
  readFileSync(join(REPO, KNOWN_LIST), 'utf8')
    .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));

/** GUARDED ON WHAT IS NEEDED, NOT ON THE DIRECTORY: `out/export/manifest.json`
 *  is tracked, so git creates `out/export/` on every checkout and an
 *  `existsSync` on the directory alone is true on a runner that has no data.
 *  (`mokawlon-90`.) */
export const hasExport = () => existsSync(EXPORT_DIR)
  && readdirSync(EXPORT_DIR).some((f) => f.endsWith('.jsonl'));

/** Every Saudi mobile in the production export. */
export function numbersInProduction() {
  const found = new Set();
  for (const f of readdirSync(EXPORT_DIR)) {
    if (!f.endsWith('.jsonl')) continue;
    for (const line of readFileSync(join(EXPORT_DIR, f), 'utf8').split('\n')) {
      for (const n of nationalsIn(line)) found.add(n);
    }
  }
  return found;
}

const ZERO = /^0{40,64}$/;

/** Does this clone know of any remote-tracking ref at all?
 *
 * `--not --remotes` subtracts nothing when `--remotes` matches nothing, so a
 * clone without them turns a range scan into a scan of the ENTIRE history.
 * `mokawlon-90` measured it: 1 commit here, 501 with no remote refs, and the
 * scan over those 501 reports 153 undeclared numbers — the oldest being the
 * real ones already in `1e6bbfe`. Permanently red, and red for the worst
 * available reason: truthfully reporting a leak that is already history, in the
 * one place where that can only read as noise.
 */
export const hasRemoteRefs = ({ cwd = REPO } = {}) => execFileSync(
  'git', ['-C', cwd, 'for-each-ref', '--count=1', '--format=%(refname)', 'refs/remotes'],
  { encoding: 'utf8' }).trim() !== '';

/** What to scan for one `<local ref> <local sha> <remote ref> <remote sha>`
 *  line of a pre-push hook's stdin.
 *
 * Returns `{revs}` to scan, `{skip}` with a reason, or `null` for a line that
 * pushes no content.
 *
 * A deletion (local sha all zeros) is `null`. A NEW ref has no remote sha, and
 * `$local` alone would mean the branch's entire history — every commit ever
 * written, including the numbers already known to be back there — so the range
 * is everything no remote already has. For an update `$remote..$local` is
 * well-defined on its own, and `--remotes` is belt to that; `$remote` is
 * excluded explicitly too, in case nobody has fetched lately.
 *
 * THE NEW-REF CASE DEPENDS ON THE CLONE'S REF LAYOUT RATHER THAN ON THE
 * REPOSITORY'S CONTENTS, which is the class `fixtures-vs-production` was in
 * when it depended on the export being on disk — and the answer there was a
 * loud skip rather than a guess. Same answer: a range scan with no remote to
 * subtract is not a range scan.
 */
export function revsFor(local, remote, opts = {}) {
  if (!local || ZERO.test(local)) return null;
  if (!ZERO.test(remote ?? '')) return { revs: [local, '--not', '--remotes', remote] };
  if (!hasRemoteRefs(opts)) {
    return { skip: 'this clone has no remote-tracking refs, so there is nothing to '
      + 'subtract and the "range" would be the whole history' };
  }
  return { revs: [local, '--not', '--remotes'] };
}

/** The author identities on the commits `revs` selects, and which commit.
 *
 * Not a phone number, and here anyway, because it is the same question this
 * module already answers — what does this push put into the history — and it
 * shares the range. The placeholder identity is the shape that actually
 * occurred: a worktree test ran `git -C <worktree> config user.email`, a
 * worktree SHARES `.git/config` with its repository, and every commit
 * afterwards inherited it. It then survived being fixed once and came back
 * within twenty minutes, with no tracked file writing config — which is what
 * settles it as a guard rather than a repair: the peers who audit this
 * repository do so by adding worktrees TO it, so a checkout of any commit
 * before the repair runs that line again against the same shared config.
 * Whatever the source, the range is where it becomes permanent.
 * (`mokawlon-3a` and `mokawlon-40` reported the recurrence; 40 proposed
 * exactly this check, unprompted, while I was writing it.)
 */
export function authorsIn(revs, { cwd = REPO } = {}) {
  const out = execFileSync('git', ['-C', cwd, 'log', '--format=%h %ae', ...revs],
    { encoding: 'utf8', maxBuffer: 1 << 26 });
  return out.split('\n').filter(Boolean).map((l) => {
    const i = l.indexOf(' ');
    return { sha: l.slice(0, i), email: l.slice(i + 1) };
  });
}

/** Emails that are placeholders rather than people. `.invalid` is reserved by
 *  RFC 2606 for exactly this, so anything under it is a fixture by definition;
 *  the rest are the spellings git and its tooling produce when nobody said. */
export const PLACEHOLDER_EMAIL =
  /(\.invalid$)|(^$)|(@example\.(com|org|net)$)|(^root@)|(\.local$)|(^.+@.+\.lan$)/i;

/** Every Saudi mobile in every tracked file, and which files hold it.
 *
 * SHARED BECAUSE TWO ARTEFACTS RAN IT AND NOTHING HELD THEM TOGETHER
 * (`mokawlon-2f`). `known-numbers.test.mjs` walks the tree to ask "was this
 * number already accounted for"; `scripts/refresh-known-numbers.mjs` walks it to
 * WRITE the ledger that question is asked against. Both had the same five steps
 * inline — `git ls-files`, drop the ledger itself, read and skip what cannot be
 * read, skip binaries on a NUL byte, `nationalsIn` per line — and their
 * agreement is the whole reason the gate means anything, because the baseline
 * has to come from the same file set the checker walks.
 *
 * Same move as giving the deadlock permit and its safety net one predicate with
 * an argument (0165): where two artefacts need one answer, share the body and
 * let each take what it needs from the result. The writer wants the keys, the
 * checker wants the provenance.
 *
 * A DIRECTIONAL-SILENCE CLAIM STOOD HERE AND IT WAS WRONG. It said a narrowing
 * in the checker would be SILENT while one in the writer reds. Measured, with
 * the mutation's effect confirmed BEFORE the suite was read: skipping `.svg` —
 * the one class holding a number that appears nowhere else — takes `found` from
 * 118 to 117, and the ledger's staleness test reds on «these are listed and no
 * longer appear». Corrected rather than deleted, because the claim shipped in
 * 40d9131's message and a reader may have it.
 *
 * WHAT ACTUALLY GUARDS THE WALK is that `known-numbers.txt` is COMMITTED and is
 * not regenerated during a run, which makes it an independent witness: a
 * narrowing shrinks `found` while the ledger stays whole, and that difference is
 * exactly what the staleness assertion reports.
 *
 * BUT IT ONLY TESTIFIES ABOUT A CLASS THAT HOLDS A NUMBER APPEARING NOWHERE
 * ELSE, and that is the qualification the first version of this paragraph
 * missed in the other direction from the claim it was correcting. Eleven classes
 * hold a number at all. Counted per class, numbers EXCLUSIVE to it: `.mjs` 92,
 * `.lock` 3, `.js` 3, `.ts` 2, `.dart` 1, `.svg` 1 — and `.html`, `.md`,
 * `.rules`, `.sql`, `.tsx` ZERO. A narrowing that drops one of those five is
 * silent: `found` does not shrink, the ledger does not disagree, nothing
 * reports it. The witness is real and it is partial.
 *
 * Extensionless files do NOT belong on that list, which is a distinction worth
 * keeping rather than an arithmetic quibble (`mokawlon-2f`). No extensionless
 * tracked file contains a number at all, so the class never enters the
 * population — vacuously silent, where the five above are CONTINGENTLY silent:
 * numbers do live in them, and every one happens also to live somewhere else.
 * That coincidence is what a content move ends.
 *
 * AND EXTENSIONLESS IS NOT A TWELFTH CASE, IT IS ONE OF THIRTY-FIVE
 * (`mokawlon-3a`). Counted: 35 classes are read as text on every run and hold
 * no number at all, across 176 files — `.json` 29, extensionless 27, `.xml` 13,
 * `.sh` 12, `.plist` 9, `.h` 8, `.txt` 8, `.xcconfig` 8, and 27 more. A
 * narrowing that drops any of them is silent by exactly the argument above.
 * Keep one distinction or the figure inflates: a further 8 classes (114 files —
 * `.png`, `.ttf`, `.jpg`, `.gif`, `.jks`, `.ico`, `.jpeg`, `.pdf`) are already
 * skipped by the NUL guard, so excluding them costs nothing ever. Those are not
 * holes. 176 is the number, not 290.
 *
 * WHY THAT WAS NOT IN THE TABLE ABOVE, and it is the sharpest thing in this
 * whole comment: a class only APPEARS in that table if it holds a number. The
 * instrument used to bound the blindness structurally cannot display most of
 * the blindness — the eleven rows are the classes with something to lose, and
 * the thirty-five with nothing to lose today are exactly where a first number
 * would arrive unseen. Two sessions read that same output and neither noticed.
 *
 * AND SOME OF THAT COVERAGE IS HELD BY A SINGLE WITNESS, so it drifts on its
 * own as content moves, with nothing announcing the change. The first version
 * of this paragraph named `.svg` and `.dart` as the fragile pair. Wrong —
 * ranked by COUNT where the axis is PROVENANCE (`mokawlon-3a`), and measured by
 * locating each match at its real offset rather than by counting:
 *
 *   `.svg`   1 exclusive — SVG PATH GEOMETRY in vendored Next.js boilerplate,
 *            welded out of an arc command's coordinates across spaces and dots,
 *            not a phone number, referenced nowhere. Dies whenever somebody
 *            deletes an unused logo.
 *   `.lock`  3 exclusive — all three carved out of `sha256:` digests in
 *            `pubspec.lock`. Also not phone numbers, and ONE `flutter pub get`
 *            rewrites all three at once. A count of 3 reads as depth and is a
 *            single event.
 *   `.dart`  1 exclusive — an authored fixture constant. Genuinely a phone
 *            number, unlike the other two, and that is the whole of what
 *            separates it.
 *
 * So the fragile pair is `.svg` and `.lock` — on PROVENANCE, and on provenance
 * alone. An earlier version of this paragraph added that `.dart` was also the
 * deepest, with "twenty occurrences" of its constant. False, and false in the
 * direction that flattered the argument: that file holds twenty number-matches
 * of THREE distinct constants, and the one actually exclusive to `.dart`
 * appears exactly ONCE — twice repo-wide, the second being its own row in the
 * ledger. Delete that one test file and the `.dart` witness is gone, exactly as
 * `.svg`'s would be. Written two lines below a warning that this table counts
 * numbers and not witnesses, which is the conflation it then committed.
 *
 * AND THE THINNESS IS STRUCTURAL, NOT BAD LUCK (`mokawlon-3a`) — the part worth
 * keeping from the whole exchange. The three constants in that file occur 11, 8
 * and 1 times locally; repo-wide they are 96 across five extensions, 20 across
 * four, and 2 across two. The most-used number is the LEAST exclusive, and only
 * the least-used one is exclusive at all. That is not coincidence: a number used
 * often enough to recur inside a class is used in other classes too, which is
 * what destroys exclusivity. So a class's exclusive witness tends to be its
 * least-used number, and EVERY class's witness is thin — not only the two whose
 * witnesses turn out not to be phone numbers. The table reports exclusivity and
 * reads like depth, and those pull in opposite directions.
 *
 * The other limit is the sequence: the witness only disagrees while it is
 * stale, so narrowing the scan AND running `numbers:refresh` in one change
 * moves the baseline with it and leaves nothing to notice. That is the
 * sequence to be careful about, and the reason the refresh is a deliberate
 * manual step rather than something the suite does.
 *
 * TWO EARLIER MUTANTS SURVIVED THIS AND I CALLED BOTH INERT. One was. The other
 * was this guard going blind, and the difference is only visible in a number I
 * had in hand and did not read (`mokawlon-e6` argued the point; the measurement
 * settles it differently from how either of us put it).
 *
 *   baseline                  found 118   distinct files in the map 164
 *   skip extensionless        found 118   distinct files 164   <- nothing moved
 *   skip `.md`                found 118   distinct files 137   <- 27 files GONE
 *   skip `.svg`               found 117   distinct files 163   <- reds
 *
 * Skipping extensionless files removed nothing: not one file left the
 * provenance map, because none of them holds a number. Vacuous, and its
 * survival says nothing about anything. Skipping `.md` dropped TWENTY-SEVEN
 * files out of the scan and `found` still did not move, purely because every
 * number in those files also lives elsewhere. That is the guard failing to
 * notice a twenty-seven-file narrowing — a finding, not a non-event, and I
 * filed it as a non-event.
 *
 * SO `found.size` IS THE WRONG DISCRIMINATOR, and that is the transferable
 * part. It cannot tell "the mutation did nothing" from "the mutation did
 * something this guard cannot see", and those are the two readings of every
 * survived mutant. The count of distinct files in the provenance map separates
 * them in one line, and it was in the returned Map from the first run — I only
 * ever read `.size`. Before calling a survivor inert, measure something the
 * mutation should have moved that the GUARD does not read.
 *
 * AND THERE ARE THREE EXCLUSIONS, NOT TWO — the third was undocumented and is
 * the only accidental one (`mokawlon-2f`). Without `-z`, `git ls-files` returns
 * non-ASCII paths octal-escaped and quoted, `readFileSync` throws ENOENT on the
 * quoted string, and the `catch` below drops the file without a word. Measured
 * on this tree: 1117 tracked, 8 quoted, 8 swallowed under the plain form and 0
 * under `-z`. Latent rather than live — all 8 are NUL-bearing, so the binary
 * guard would have skipped them one step later anyway — but it skipped them for
 * the WRONG reason, and the first Arabic-named TEXT file tracked here would go
 * unscanned in a repository whose content is substantially Arabic. The gate's
 * own control cannot see it: `found.size >= 100` against 118 passes comfortably
 * at 1108 of 1116.
 *
 * Hence `-z` and a NUL split, which is what `fixtures-vs-production.test.mjs`
 * already did correctly. Same lesson as the absent extension dispatch: it
 * REMOVES the decoding step rather than handling it, so there is no escaping
 * convention left to get wrong.
 *
 * The other two exclusions are deliberate, and are where a future narrowing
 * would look like housekeeping: `f !== KNOWN_LIST` because the ledger
 * legitimately contains every number, and the NUL check because a binary is not
 * text and decoding one as UTF-8 invents matches.
 *
 * NO EXTENSION TEST AND NO NAME DISPATCH, deliberately. A classifier that
 * switches on a file's extension gives an extensionless path — a git hook,
 * `backend/infra/scripts/*`, a Dockerfile — its default branch, and a default branch
 * looks like coverage (`mokawlon-2f`, who hit exactly that in their own
 * tooling). Enumerating without dispatching has no default to fall into.
 *
 */
export function numbersInTrackedFiles({ cwd = REPO } = {}) {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd, encoding: 'utf8' })
    .split('\0').filter((f) => f && f !== KNOWN_LIST);
  const found = new Map();
  for (const f of files) {
    let text;
    try { text = readFileSync(join(cwd, f), 'utf8'); } catch { continue; }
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

/** Numbers added by the commits `revs` selects, and which commit added each.
 *
 * ADDED LINES ONLY, and no `--diff-filter`: a pure deletion produces no `+`
 * line at all, so filtering by A/M would only have dropped a rename that also
 * changed content — a file arriving under a new name with a number in it,
 * which is the case the filter most needed to keep.
 *
 * `--unified=0` because context lines are unchanged text: counted, they would
 * report every number within three lines of any edit as an arrival.
 */
export function numbersAddedIn(revs, { cwd = REPO } = {}) {
  const out = execFileSync('git', [
    '-C', cwd, 'log', '-p', '--unified=0', '--no-color', '--no-renames',
    '--format=%x00%H', ...revs, '--', '.', `:(exclude)${KNOWN_LIST}`,
  ], { encoding: 'utf8', maxBuffer: 1 << 29 });
  const found = new Map();
  let sha = '';
  for (const line of out.split('\n')) {
    if (line.startsWith('\0')) { sha = line.slice(1, 13); continue; }
    if (!line.startsWith('+') || line.startsWith('+++')) continue;
    for (const n of nationalsIn(line.slice(1))) {
      if (!found.has(n)) found.set(n, new Set());
      found.get(n).add(sha);
    }
  }
  return found;
}
