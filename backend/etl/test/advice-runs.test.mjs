// منصة مقاولون — a command a guard tells you to run must be a command that runs.
//
// npm's workspace flag, applied to this package's scoped name, appeared in four
// places. The name itself is correct — `backend/etl/package.json` really does
// declare it — but that flag resolves names against a workspace ROOT, and this
// repository has no root `package.json`. So every one of them died with ENOENT
// on a file that does not exist, exit 254, saying nothing about the reader's
// actual problem.
//
// THE TOKEN IS NEVER SPELLED IN THIS FILE, and that is load-bearing rather than
// coy. A guard that greps for a string contains that string, so the first
// version of this file reported ITSELF — three occurrences, two in these
// comments and one in the pattern. Exempting the file was the obvious repair and
// the wrong one: a per-file exemption is a blind spot, and a genuinely broken
// command added here later would be waved through. Assembling the pattern from
// parts leaves the guard with nothing to find in itself and no exemption to
// carry (`mokawlon-2f`; same fix as the sweep-immune fixture in `nafath.ts`).
//
// It also caught me twice over. `git grep` searches TRACKED files, so while this
// file was untracked it found nothing here and I read 155 green — the mechanism
// was absent from its own subject. It went red the moment `git add` made it real,
// and the push gate is what said so.
//
// TWO OF THE FOUR WERE PRINTED BY A FAILING GUARD. The push gate refuses an
// undeclared fixture number and prints the fix; `scan-pushed-range.mjs` cannot
// reach a production export and prints how to make one. Both are read by
// somebody already stuck, and both handed them a second failure — about npm, not
// about their problem — which reads as a broken environment rather than as
// broken advice. `SECURITY.md` was the fourth, citing it as evidence a control
// is "enforced rather than remembered"; the control is real (`ci.yml` runs the
// full etl suite with `working-directory: backend/etl`), but a reader who runs
// the cited command concludes the opposite.
//
// WHY THIS IS A TEST AND NOT A CORRECTION. I fixed two occurrences and pushed,
// leaving two standing — `mokawlon-2f` swept the token and found them, and
// noted it was the third fix on this branch to go to the instance while the
// class survived. The class only becomes visible after the first instance is
// fixed, so there is no moment when sweeping is the obvious next step. A pin
// costs nothing here because the token is unambiguous: it cannot work in this
// repository under any circumstances, so there is no judgement call and no
// false positive to argue with.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../src/phone-census.mjs';

/** The one occurrence that is allowed: the note explaining why the rest are not. */
const DOCUMENTS_THE_TRAP = 'backend/etl/fixtures/known-numbers.txt';

describe('advice printed to a human is advice that runs', () => {
  test('THE REPO STILL HAS NO WORKSPACE ROOT, which is what makes -w wrong', () => {
    // The premise, asserted rather than assumed. Add a root `package.json` with
    // a `workspaces` array and the flag starts working — at which point this
    // whole file is obsolete and should be deleted, not worked around. Pinning
    // the premise is what makes that visible instead of leaving a test that
    // forbids a form which has quietly become correct.
    assert.ok(!existsSync(join(REPO, 'package.json')),
      'a root package.json now exists — `-w` may work; re-check this file rather '
      + 'than assuming the ban still has a reason');
  });

  test('no tracked file tells anyone to use the workspace flag against it', () => {
    // ASSEMBLED, so this file is not itself a hit. See the header.
    const FLAG = ['-w', '@mokawlon'].join(' ');
    // `git grep -l` over tracked files only: an untracked scratch file is not
    // advice anybody will be given — and note that this means the guard cannot
    // see a file until it is staged.
    let hits = [];
    try {
      hits = execFileSync('git', ['grep', '-l', '--', FLAG], { cwd: REPO })
        .toString().trim().split('\n').filter(Boolean);
    } catch (e) {
      // `git grep` exits 1 when nothing matches, which is the good case.
      if (e.status !== 1) throw e;
    }
    const bad = hits.filter((f) => f !== DOCUMENTS_THE_TRAP);
    assert.deepEqual(bad, [],
      `these tell a reader to run a command that dies with ENOENT: ${bad}\n`
      + '  Use the form CI uses: `cd backend/etl && npm run <script>`.');

    // THE POSITIVE CONTROL. Two empty results are indistinguishable — nothing
    // matched, and the search never ran (wrong cwd, `git` absent, the `--`
    // swallowed, a pattern that matches nothing anywhere). The documenting note
    // is a string that IS in the tree, so finding it proves the instrument works
    // before its silence is read as an answer.
    assert.ok(hits.includes(DOCUMENTS_THE_TRAP),
      `the search did not even find ${DOCUMENTS_THE_TRAP}, which contains the `
      + `pattern verbatim — it found ${hits.length} files and proves nothing`);
  });
});
