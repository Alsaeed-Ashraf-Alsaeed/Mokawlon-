// منصة مقاولون — the tip is green and the push is not.
//
// Both other phone checks scan the working tree. A push carries a range, so a
// number added in one commit and tidied away in the next passes every one of
// them and lands in pushed history anyway. `mokawlon-90` demonstrated it with
// two commits rather than describing it; this test is that demonstration,
// nailed down, so the range scan cannot quietly stop looking.
//
// THE FIRST TEST BUILDS ITS OWN REPOSITORY. A test about what a scan MISSES
// cannot be run against a tree that a working scan keeps clean — it would have
// nothing to miss, and would pass whether or not the scanner worked. Same rule
// as the RLS test that had to create the block it was asserting about instead
// of picking two accounts that happened to have none between them.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO, numbersAddedIn, revsFor, hasRemoteRefs, knownNumbers, hasExport,
  numbersInProduction, OURS, authorsIn, PLACEHOLDER_EMAIL } from '../src/phone-census.mjs';

// INVENTED, and the one the rest of the repository uses for exactly this. The
// leak these checks exist to stop has been introduced twice by prose ABOUT
// removing a number, so nothing here is ever a real one. This one is DECLARED
// in `known-numbers.txt`, which is why it can be written down.
const PLANTED = '+966500000185';
const NATIONAL = '500000185';

/** A Saudi mobile that is neither a declared fixture nor a real subscriber.
 *
 * DERIVED, NEVER WRITTEN DOWN. The first version of this file wrote one as a
 * literal, and three rules then met that cannot all hold at once — every number
 * in a tracked file must be declared; THIS number must not be declared, or the
 * test asserts nothing; and no unpushed commit may add an undeclared one. So
 * the tip ratchet and this file's own range scanner both refused the commit
 * that introduced them, which is the best evidence either has produced that it
 * works. (`mokawlon-40` and `mokawlon-90`, within minutes of each other.)
 *
 * Assembling it from pieces would also have worked, and 90 measured where the
 * seam has to go rather than guessing: cutting at the country code is still
 * found, because `nationalsIn` matches the NATIONAL part — the cut has to go
 * through that. Deriving it avoids needing to know, and avoids this paragraph
 * having to demonstrate the point by containing one, which is the way a number
 * has got into this repository twice before.
 *
 * LIMIT: without an export on disk this cannot check realness, only
 * declaredness. The band is the invented `5000000xx` one the suite already
 * uses, and the number never reaches the tree or a pushed commit either way.
 */
function undeclaredNumber() {
  const known = knownNumbers();
  const production = hasExport() ? numbersInProduction() : new Set();
  for (let i = 1; i < 100000; i++) {
    const n = '5' + String(i).padStart(8, '0');
    if (!known.has(n) && !production.has(n)) return n;
  }
  throw new Error('no unused number in the invented band — the ledger is implausibly full');
}

describe('a number added and tidied away inside one push', () => {
  let dir;
  // Identity per invocation rather than per repository, for the same reason as
  // below: `git config` in a worktree writes the shared config, and reaching
  // for the same idiom in two places is how that mistake gets made twice.
  const ID = ['-c', 'user.name=mokawlon-test', '-c', 'user.email=test@example.invalid'];
  const git = (...a) => execFileSync('git', ['-C', dir, ...ID, ...a], { encoding: 'utf8' }).trim();

  test('is invisible to a scan of the tree, and visible to a scan of the range', () => {
    dir = mkdtempSync(join(tmpdir(), 'mk-range-'));
    try {
      git('init', '-q', '-b', 'main');
      git('commit', '-q', '--allow-empty', '-m', 'base');
      const base = git('rev-parse', 'HEAD');

      writeFileSync(join(dir, 'leak.txt'), `contact ${PLANTED} about the quote\n`);
      git('add', '-A'); git('commit', '-q', '-m', 'add');
      writeFileSync(join(dir, 'leak.txt'), 'contact the customer about the quote\n');
      git('add', '-A'); git('commit', '-q', '-m', 'tidy');

      // The tip, which is what every other check looks at.
      const tracked = git('ls-files').split('\n').filter(Boolean);
      const tree = tracked.map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
      assert.ok(!tree.includes(NATIONAL) && !tree.includes(PLANTED),
        'the fixture is wrong: the number is still in the tree, so this proves nothing');

      // The range, which is what is actually being pushed.
      const added = numbersAddedIn([`${base}..HEAD`], { cwd: dir });
      assert.ok(added.has(NATIONAL),
        'a number added and removed inside the pushed range was not seen');
      assert.equal(added.get(NATIONAL).size, 1, 'it should be attributed to the one commit that added it');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('and a line that merely sits near an edit is not an arrival', () => {
    // `--unified=0`. With default context, every number within three lines of
    // any change would be reported as newly added, and a check that cries at
    // every edit near a fixture is one that gets bypassed within a week.
    dir = mkdtempSync(join(tmpdir(), 'mk-range-'));
    try {
      git('init', '-q', '-b', 'main');
      writeFileSync(join(dir, 'f.txt'), `${PLANTED}\na\nb\n`);
      git('add', '-A'); git('commit', '-q', '-m', 'base');
      const base = git('rev-parse', 'HEAD');
      writeFileSync(join(dir, 'f.txt'), `${PLANTED}\na\nCHANGED\n`);
      git('add', '-A'); git('commit', '-q', '-m', 'edit nearby');
      assert.deepEqual([...numbersAddedIn([`${base}..HEAD`], { cwd: dir }).keys()], []);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('the hook refuses the push, not just the scanner the number', () => {
  // Everything above tests `numbersAddedIn`. This runs the file `pre-push`
  // actually runs, over a real commit in this repository, fed the stdin git
  // feeds a hook — because a scanner that finds a number and an exit code of 0
  // is the same push as a scanner that finds nothing.
  //
  // A DETACHED WORKTREE, never a branch and never this tree: the commit exists
  // long enough to be scanned and is gone before the test returns, so a failure
  // mid-test cannot leave a planted number behind on anything reachable.
  test('an undeclared number in a pushed commit exits non-zero', () => {
    const REPO_ROOT = REPO;
    const national = undeclaredNumber();
    const UNDECLARED = `+966${national}`;
    const wt = mkdtempSync(join(tmpdir(), 'mk-hookwt-'));
    const g = (...a) => execFileSync('git', ['-C', REPO_ROOT, ...a], { encoding: 'utf8' }).trim();
    // `-c`, NEVER `git config`. A WORKTREE SHARES `.git/config` WITH THE
    // REPOSITORY: `git -C <worktree> config user.email …` writes the real one.
    // The first version of this test did exactly that, and every commit made
    // afterwards — including the one that added this file — was authored by
    // `test <test@example.invalid>` until `mokawlon-40` noticed the author line
    // and checked `git config --local`. A per-invocation `-c` cannot persist.
    const ID = ['-c', 'user.name=mokawlon-test', '-c', 'user.email=test@example.invalid'];
    const gw = (...a) => execFileSync('git', ['-C', wt, ...a], { encoding: 'utf8' }).trim();
    try {
      g('worktree', 'add', '-q', '--detach', wt, 'HEAD');
      writeFileSync(join(wt, 'probe.txt'), `call ${UNDECLARED} back\n`);
      gw('add', 'probe.txt'); gw(...ID, 'commit', '-q', '-m', 'probe in');
      gw('rm', '-q', 'probe.txt'); gw(...ID, 'commit', '-q', '-m', 'probe out');
      const head = gw('rev-parse', 'HEAD');

      const res = spawnSync(process.execPath,
        [join(REPO_ROOT, 'packages/etl/scripts/scan-pushed-range.mjs'), '--stdin'],
        { input: `refs/heads/probe ${head} refs/heads/probe ${'0'.repeat(40)}\n`,
          encoding: 'utf8' });
      assert.equal(res.status, 1, 'the hook would have let this push through');
      assert.match(res.stderr, /nothing declares them/);
      assert.match(res.stderr, new RegExp(`…${national.slice(-4)}`),
        'it should say which, by its last four digits');
      assert.ok(!res.stderr.includes(national) && !res.stderr.includes(UNDECLARED),
        'the message printed the whole number; these messages reach terminal logs');
    } finally {
      try { g('worktree', 'remove', '--force', wt); } catch { /* already gone */ }
      rmSync(wt, { recursive: true, force: true });
      try { g('worktree', 'prune'); } catch { /* nothing to prune */ }
    }
  });
});

describe('who a push says wrote it', () => {
  // The same range, a different field, and the mistake this repository has
  // actually made twice: `git -C <worktree> config user.email …` writes the
  // REPOSITORY's config, because a worktree shares it. Every commit afterwards
  // inherits the placeholder, and by the time anybody reads an author line the
  // commit is published — at which point rewriting it is a decision about
  // history rather than a fix. `e315fdd` is that commit, and it is why this
  // check is over the range: the tip looked fine both times.
  test('a placeholder identity in the pushed range is refused', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mk-author-'));
    try {
      execFileSync('git', ['-C', dir, 'init', '-q', '-b', 'main']);
      const commit = (email, msg) => execFileSync('git', ['-C', dir,
        '-c', 'user.name=x', '-c', `user.email=${email}`,
        'commit', '-q', '--allow-empty', '-m', msg]);
      commit('someone@mokawlon.com', 'a person');
      const base = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
      commit('test@example.invalid', 'a placeholder');
      const found = authorsIn([`${base}..HEAD`], { cwd: dir })
        .filter((c) => PLACEHOLDER_EMAIL.test(c.email));
      assert.equal(found.length, 1, 'the placeholder author was not seen in the range');
      assert.equal(found[0].email, 'test@example.invalid');
      // ...and the range before it is clean, so this is not matching everything.
      assert.deepEqual(authorsIn([base], { cwd: dir })
        .filter((c) => PLACEHOLDER_EMAIL.test(c.email)), []);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  test('and the spellings it treats as placeholders', () => {
    // `.invalid` is reserved by RFC 2606 for exactly this. The rest are what
    // git and its tooling produce when nobody said who they are.
    for (const e of ['t@example.invalid', 'x@test.invalid', '', 'a@example.com',
                     'root@box', 'me@laptop.local', 'me@host.lan']) {
      assert.ok(PLACEHOLDER_EMAIL.test(e), `${e} should read as a placeholder`);
    }
    for (const e of ['alsaidbedir@gmail.com', 'someone@mokawlon.com',
                     'noreply@anthropic.com', 'a@invalid.co']) {
      assert.ok(!PLACEHOLDER_EMAIL.test(e), `${e} is a person and was refused`);
    }
  });

  test('and this repository is not currently about to push one', (t) => {
    if (!hasRemoteRefs()) {
      t.diagnostic('NO REMOTE-TRACKING REFS — this check did NOT run.');
      return t.skip('nothing to subtract; the range would be the whole history');
    }
    const bad = authorsIn(['HEAD', '--not', '--remotes'])
      .filter((c) => PLACEHOLDER_EMAIL.test(c.email))
      .map((c) => `${c.sha} ${c.email}`);
    assert.deepEqual(bad, [], `unpushed commits are authored by a placeholder:\n  ${bad.join('\n  ')}`);
  });
});

describe('the range a push actually carries', () => {
  const ZEROS = '0'.repeat(40);
  test('a deletion pushes no content', () => {
    assert.equal(revsFor(ZEROS, 'abc123'), null);
    assert.equal(revsFor('', 'abc123'), null);
  });
  test('a new ref is everything no remote already has, not the whole history', () => {
    // `[local]` alone would be every commit ever written on that branch,
    // including the numbers already known to be back there — which would make
    // the check red on the first push of any new branch and therefore off.
    assert.deepEqual(revsFor('abc123', ZEROS), { revs: ['abc123', '--not', '--remotes'] });
  });
  test('an update excludes the remote explicitly as well', () => {
    // `--remotes` covers it, unless nobody has fetched lately.
    assert.deepEqual(revsFor('abc123', 'def456'),
      { revs: ['abc123', '--not', '--remotes', 'def456'] });
  });

  test('and a clone with no remote-tracking refs is a SKIP, not a scan of everything', () => {
    // `--not --remotes` subtracts nothing when `--remotes` matches nothing, so
    // the range silently becomes the whole history. `mokawlon-90` measured it:
    // 1 commit here, 501 with no remote refs, and 153 undeclared numbers
    // reported over those 501 — the oldest being the real ones already in
    // `1e6bbfe`. Permanently red, truthfully, about a leak that is already
    // history, in the one place where that can only read as noise.
    //
    // ITS OWN CLONE, because the property under test is the clone's ref layout
    // and there is no way to assert it about a repository that has remotes.
    const dir = mkdtempSync(join(tmpdir(), 'mk-noremote-'));
    try {
      execFileSync('git', ['-C', dir, 'init', '-q', '-b', 'main']);
      execFileSync('git', ['-C', dir, ...['-c', 'user.name=t', '-c', 'user.email=t@example.invalid'],
                           'commit', '-q', '--allow-empty', '-m', 'base']);
      assert.equal(hasRemoteRefs({ cwd: dir }), false, 'the fixture has a remote, so it proves nothing');
      const plan = revsFor('abc123', ZEROS, { cwd: dir });
      assert.ok(plan.skip, 'it planned a scan of the whole history instead of skipping');
      assert.equal(plan.revs, undefined);
      // ...and an UPDATE still scans, because `$remote..$local` needs no remotes.
      assert.deepEqual(revsFor('abc123', 'def456', { cwd: dir }).revs,
        ['abc123', '--not', '--remotes', 'def456']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('over this repository, right now', () => {
  test('nothing unpushed adds a number nothing declares', (t) => {
    // The live wiring, over whatever is not yet on a remote. Green normally;
    // red exactly when this session is about to push a number.
    //
    // Skipped LOUDLY where there is nothing to subtract, for the reason the
    // unit test above measures — otherwise this reports the whole history as
    // "about to be pushed", which is a different claim from the one it makes.
    if (!hasRemoteRefs()) {
      t.diagnostic('NO REMOTE-TRACKING REFS — this check did NOT run.');
      return t.skip('nothing to subtract; the range would be the whole history');
    }
    const known = knownNumbers();
    const production = hasExport() ? numbersInProduction() : null;
    const bad = [];
    for (const [n, shas] of numbersAddedIn(['HEAD', '--not', '--remotes'])) {
      if (production && production.has(n) && !OURS.has(n)) bad.push(`…${n.slice(-4)} REAL ${[...shas][0]}`);
      else if (!known.has(n)) bad.push(`…${n.slice(-4)} undeclared ${[...shas][0]}`);
    }
    assert.deepEqual(bad, [], `unpushed commits add these:\n  ${bad.join('\n  ')}`);
  });
});
