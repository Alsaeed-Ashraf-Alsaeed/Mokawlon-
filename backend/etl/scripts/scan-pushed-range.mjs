#!/usr/bin/env node
// منصة مقاولون — what this PUSH puts into the history, not what is in the tree.
//
// Both existing phone checks scan the working tree: `known-numbers` walks
// `git ls-files`, `fixtures-vs-production` does the same. A pre-push hook is
// handed a RANGE on stdin, and a push carries every commit in it. So a number
// added in one commit and tidied away in the next passes every check on this
// machine and lands in pushed history anyway — green tip, leaked range.
//
// `mokawlon-90` demonstrated it rather than described it: two commits, a number
// in and a number out, `git log -p` over the range finds it twice, the suite at
// the tip is 83/83 green. That is not one route into pushed history, it is the
// ONLY remaining one, because a number still in the tree is caught by the tip
// ratchet. It is also, going by `1e6bbfe`, probably how the numbers already in
// this history got there.
//
// The two scans are not redundant and neither replaces the other:
//   the tip answers  "is it in the repository"
//   the range answers "did this push put it in the history"
// and only the second matches what is being defended against.
//
// Same module as the tests, deliberately. A grep in the hook would have been a
// second definition of "what a Saudi mobile looks like", and the reason
// `phone-identity.mjs` exists at all is that the first sweep searched for
// `+966500000185` while the same subscriber sat in the tree six other ways.
import { readFileSync } from 'node:fs';
import {
  KNOWN_LIST, OURS, knownNumbers, hasExport, numbersInProduction, numbersAddedIn, revsFor,
  authorsIn, PLACEHOLDER_EMAIL,
} from '../src/phone-census.mjs';

export function parseStdin(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const [, localSha, , remoteSha] = line.trim().split(/\s+/);
    const plan = revsFor(localSha, remoteSha);
    if (plan) out.push(plan);
  }
  return out;
}

function report(added) {
  const known = knownNumbers();
  const production = hasExport() ? numbersInProduction() : null;
  const undeclared = [];
  const real = [];
  for (const [n, shas] of added) {
    const where = [...shas].slice(0, 3).join(' ');
    // REAL FIRST, and reported even when the number IS in the fixture ledger:
    // a number can be listed as a fixture and still be somebody's, which is
    // precisely the mistake `fixtures-vs-production` was written to catch. Last
    // four digits only — this text can reach a terminal log.
    if (production && production.has(n) && !OURS.has(n)) real.push(`…${n.slice(-4)}  ${where}`);
    else if (!known.has(n)) undeclared.push(`…${n.slice(-4)}  ${where}`);
  }
  return { undeclared, real, checkedRealness: production !== null };
}

const args = process.argv.slice(2);
// `readFileSync(0)`, not a `cat` subprocess: `execFileSync` inherits this
// process's stdin, so it worked and was one option flag away from silently
// reading nothing. A check that reads an empty range reports ok.
const ranges = args.length && args[0] !== '--stdin'
  ? [{ revs: args }]
  : parseStdin(process.stdin.isTTY ? '' : readFileSync(0, 'utf8'));

if (!ranges.length) {
  console.log('  (no refs on stdin — nothing being pushed to scan)');
  process.exit(0);
}

let bad = 0;
for (const plan of ranges) {
  if (plan.skip) {
    // LOUD, and not a failure. Refusing a push because the clone is shaped
    // unusually would get the hook removed; passing in silence would report a
    // check nobody had. Say what was not checked.
    console.error(`NOT CHECKED: ${plan.skip}.`);
    console.error('  The tip scan in the ETL suite still ran; this one did not.');
    continue;
  }
  const { revs } = plan;

  // AUTHORSHIP, over the same range. Not a phone number, and in the same pass
  // because it is the same question — what does this push put into the history
  // — and it is the mistake this hook has actually seen. The tip looks fine;
  // the range is what carries a bad author, and by the time anybody reads a
  // commit's author line the commit is published and rewriting it is a decision
  // about history rather than a fix. `e315fdd` is that commit.
  const placeholders = authorsIn(revs).filter((c) => PLACEHOLDER_EMAIL.test(c.email));
  if (placeholders.length) {
    bad = 1;
    console.error('These commits are authored by a placeholder identity:');
    for (const c of placeholders) console.error(`  ${c.sha}  ${c.email}`);
    console.error('  Set the identity first. NOTE: this repository has no GLOBAL identity,');
    console.error('  so unsetting the local one leaves none at all —');
    console.error('    git config --local user.email <you>');
    console.error('  then re-author what is not yet pushed:  git commit --amend --reset-author');
  }

  const { undeclared, real, checkedRealness } = report(numbersAddedIn(revs));
  if (real.length) {
    bad = 1;
    console.error(`A REAL subscriber's number is added by a commit in this push:\n  ${real.join('\n  ')}`);
    console.error('It is in the production export. Rewriting the commit is the only fix;');
    console.error('deleting the line in a later commit leaves it in the history being pushed.');
  }
  if (undeclared.length) {
    bad = 1;
    console.error(`These numbers are added by a commit in this push and nothing declares them:\n  ${undeclared.join('\n  ')}`);
    console.error(`  If a FIXTURE, it belongs in ${KNOWN_LIST} — and in the tree, not only in`);
    console.error('  a commit that a later commit removes, or the tip ratchet calls it stale.');
    if (!checkedRealness) {
      console.error('  NO EXPORT ON DISK, so this run could not tell a fixture from a real');
      console.error('  subscriber. Run `cd backend/etl && npm run export` on a machine that can.');
    }
  }
}
process.exit(bad);
