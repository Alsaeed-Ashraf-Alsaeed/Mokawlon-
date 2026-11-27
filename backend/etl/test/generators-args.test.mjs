// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE THREE CATALOGUE GENERATORS REFUSE AN ARGUMENT THEY DO NOT KNOW (goods B5 fix F10; the review's R6).
//
// `backend/tools/generate_{listing,property,project}_schema.mjs` write the paused site's mirror under `webapp/` when they are run with no argument, so an argument they ignored was a way to write it. The review found
// `--out=/path` (the `=` form: `outPath` looks for the bare `--out`, finds none, and falls back to the mirror) writing the mirror and never the path. A generator now refuses any argument it does not know, with the usage and exit
// code 2, BEFORE it reads or writes anything: the shape of `copyright_headers.mjs` (`copyright-headers-args.test.mjs`), which stamped 409 files for `--help`.
//
// A script that acts when it is loaded cannot be imported and asked, and must never be run with a bad argument in the real tree to find out: it runs here from a COPY in a throwaway tree under the OS temp directory, with
// every file of that tree read before and after (the mirror's own three files among them). Nothing under the repository is touched.
//
// Two trees: one WITHOUT the Dart sources, so a refusal that comes after the read dies with something other than 2 (the proof that it came first), and one WITH them, for the controls that show the same generators do write
// when the arguments are good, so a refusal that wrote nothing is a refusal and not a broken copy.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO } from '../src/phone-census.mjs';

const GENERATORS = [
  ['listing', 'mobile-app/lib/data/marketplace/listing_schema.dart', []],
  ['property', 'mobile-app/lib/data/properties/property_schema.dart', []],
  ['project', 'mobile-app/lib/data/projects/project_schema.dart', ['--check']],
];

/** The mirror each writes with no argument, in the copy. Its content here is a sentinel: a write shows as a changed checksum. */
const mirrorOf = (name) => `webapp/src/lib/generated/${name}Schema.ts`;

function makeTree(withDart) {
  const tree = mkdtempSync(join(tmpdir(), withDart ? 'mk-gen-args-full-' : 'mk-gen-args-bare-'));
  mkdirSync(join(tree, 'backend/tools'), { recursive: true });
  for (const f of readdirSync(join(REPO, 'backend/tools')).filter((n) => /^generate_\w+_schema\.mjs$/.test(n))) {
    cpSync(join(REPO, 'backend/tools', f), join(tree, 'backend/tools', f));
  }
  cpSync(join(REPO, 'backend/tools/lib'), join(tree, 'backend/tools/lib'), { recursive: true });
  mkdirSync(join(tree, 'webapp/src/lib/generated'), { recursive: true });
  for (const [name, dart] of GENERATORS) {
    writeFileSync(join(tree, mirrorOf(name)), `// a sentinel for ${name}: the generator has not written here\n`);
    if (withDart) {
      mkdirSync(join(tree, dart, '..'), { recursive: true });
      cpSync(join(REPO, dart), join(tree, dart));
    }
  }
  mkdirSync(join(tree, 'elsewhere'), { recursive: true });
  return tree;
}

/** Every file under [dir] and its sha256, so a write, a new file or a deleted one all show. */
function snapshot(dir, acc = {}, root = dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) snapshot(full, acc, root);
    else acc[relative(root, full)] = createHash('sha256').update(readFileSync(full)).digest('hex');
  }
  return acc;
}

let bare, full;
before(() => { bare = makeTree(false); full = makeTree(true); });
after(() => { rmSync(bare, { recursive: true, force: true }); rmSync(full, { recursive: true, force: true }); });

const run = (tree, name, ...args) => spawnSync(process.execPath, [join(tree, `backend/tools/generate_${name}_schema.mjs`), ...args], { cwd: tree, encoding: 'utf8' });

// Each used to be ignored, and the generator wrote the mirror. Written out by hand, with what a person might type.
const BAD_FOR_ALL = [
  ['--out=/elsewhere/x.ts (the = form: the review\'s case)', ['--out=elsewhere/x.ts']],
  ['--out= with nothing after the =', ['--out=']],
  ['--hlep', ['--hlep']],
  ['--help-me', ['--help-me']],
  ['-x', ['-x']],
  ['--dry-run', ['--dry-run']],
  ['check, no dashes', ['check']],
  ['a positional path', ['elsewhere/x.ts']],
  ['a path, then --out and a path', ['elsewhere/x.ts', '--out', 'elsewhere/y.ts']],
  ['--out and a path, then an unknown flag', ['--out', 'elsewhere/y.ts', '--bogus']],
  ['an unknown flag, then --out and a path', ['--bogus', '--out', 'elsewhere/y.ts']],
  ['--Out (case)', ['--Out', 'elsewhere/y.ts']],
  ['--out followed by an unknown flag (the flag is not its value)', ['--out', '--bogus']],
  // The re-review's Q5 (fix round 2). Each of these exited 0 and wrote: `--out -x` a file NAMED `-x`, the second `--out` was ignored without a word.
  ['--out -x: a value that starts with a dash is not a path (it wrote a file named -x)', ['--out', '-x'], /--out needs a path, and "-x" starts with a dash/],
  ['--out - (a lone dash)', ['--out', '-'], /--out needs a path, and "-" starts with a dash/],
  ['--out -x after a path and a good --out is still refused', ['--out', 'elsewhere/a.ts', '--out', '-x'], /--out was given twice/],
  ['a SECOND --out with a path (the first was used and the second ignored)', ['--out', 'elsewhere/a.ts', '--out', 'elsewhere/b.ts'], /--out was given twice; give it once/],
  ['a second --out with nothing after it', ['--out', 'elsewhere/a.ts', '--out'], /--out was given twice/],
  ['three --out in a row', ['--out', 'elsewhere/a.ts', '--out', 'elsewhere/b.ts', '--out', 'elsewhere/c.ts'], /--out was given twice/],
  // The pre-push review's S2: the second `--out` was not counted when a flag followed it, so the project generator ran its check against a.ts.
  ['a second --out followed by a flag (--check, which the project generator knows)', ['--out', 'elsewhere/a.ts', '--out', '--check'], /--out was given twice/],
];
// `--check` is the project generator's own, and nobody else's: on the other two it was ignored and the mirror was written.
const BAD_FOR = {
  listing: [['--check, which this generator does not have', ['--check']]],
  property: [['--check, which this generator does not have', ['--check']]],
  project: [['--check=1', ['--check=1']], ['--chek', ['--chek']], ['--check and a positional path', ['--check', 'elsewhere/x.ts']]],
};

describe('a generator refuses an argument it does not know: the usage, exit code 2, nothing read and nothing written', () => {
  for (const [name] of GENERATORS) {
    for (const [what, args, message] of [...BAD_FOR_ALL, ...BAD_FOR[name]]) {
      test(`${name}: ${what}`, () => {
        // The bare tree has no Dart: a refusal that came after the read would die on the missing file, with another exit code and another message.
        const before_ = snapshot(bare);
        const r = run(bare, name, ...args);
        assert.equal(r.status, 2, `exit ${r.status}; stderr: ${r.stderr.slice(0, 300)}`);
        assert.match(r.stderr, message ?? /unknown argument: /);
        assert.match(r.stderr, new RegExp(`usage: node backend/tools/generate_${name}_schema\\.mjs`));
        assert.match(r.stderr, /--out <path>/);
        assert.match(r.stderr, /Any other argument is refused with exit code 2/);
        assert.deepEqual(snapshot(bare), before_, `${args.join(' ')} changed the tree`);
      });
    }

    test(`${name}: the same bad arguments, with the Dart present, change no file of the tree either (the mirror among them)`, () => {
      const before_ = snapshot(full);
      for (const [, args] of [...BAD_FOR_ALL, ...BAD_FOR[name]]) {
        const r = run(full, name, ...args);
        assert.equal(r.status, 2, `${args.join(' ')}: exit ${r.status}`);
      }
      assert.deepEqual(snapshot(full), before_);
    });
  }

  test('the unknown word is named in the message, every one of them', () => {
    const r = run(bare, 'listing', '--bogus', '--out', 'elsewhere/y.ts', '-q');
    assert.equal(r.status, 2);
    assert.match(r.stderr, /unknown argument: --bogus -q\n/);
  });
});

describe('--help and -h print the usage, exit 0 and write nothing, even with the sources absent', () => {
  for (const [name, , flags] of GENERATORS) {
    for (const flag of ['--help', '-h']) {
      test(`${name} ${flag}`, () => {
        const before_ = snapshot(bare);
        const r = run(bare, name, flag);
        assert.equal(r.status, 0, r.stderr);
        assert.match(r.stdout, new RegExp(`usage: node backend/tools/generate_${name}_schema\\.mjs`));
        for (const f of flags) assert.match(r.stdout, new RegExp(f));
        assert.deepEqual(snapshot(bare), before_);
      });
    }
  }
});

describe('CONTROLS: the same generators, in the same copy, do write when the arguments are good', () => {
  for (const [name, , flags] of GENERATORS) {
    test(`${name}: with no argument it writes its mirror in this copy (so a refusal that wrote nothing was a refusal, and the copy is a faithful one)`, () => {
      const before_ = snapshot(full);
      const r = run(full, name);
      assert.equal(r.status, 0, r.stderr);
      assert.notEqual(snapshot(full)[mirrorOf(name)], before_[mirrorOf(name)], `${name} did not write its mirror`);
      assert.ok(readFileSync(join(full, mirrorOf(name)), 'utf8').length > 1000);
      writeFileSync(join(full, mirrorOf(name)), `// a sentinel for ${name}: the generator has not written here\n`);
    });

    test(`${name}: --out <path> writes there and nowhere else`, () => {
      const target = join(full, 'elsewhere', `${name}Schema.ts`);
      const before_ = snapshot(full);
      const r = run(full, name, '--out', target);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(existsSync(target));
      assert.equal(snapshot(full)[mirrorOf(name)], before_[mirrorOf(name)], 'the mirror was written as well');
      rmSync(target);
    });

    test(`${name}: --out <path> with a dot in front of a dash writes there (the way to name a file that starts with one), and only once`, () => {
      const target = join(full, 'elsewhere', `-${name}Schema.ts`);
      const before_ = snapshot(full);
      const r = run(full, name, '--out', `./elsewhere/-${name}Schema.ts`);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(existsSync(target), 'the file named with a leading dash after the ./ was not written');
      assert.equal(snapshot(full)[mirrorOf(name)], before_[mirrorOf(name)], 'the mirror was written as well');
      rmSync(target);
    });

    test(`${name}: --out=<path> is NOT --out <path>: refused, and the file is not written (the review's R6)`, () => {
      const target = join(full, 'elsewhere', `${name}Schema.ts`);
      const r = run(full, name, `--out=${target}`);
      assert.equal(r.status, 2);
      assert.ok(!existsSync(target));
    });

    if (flags.includes('--check')) {
      test(`${name}: --check is its own flag: it compares and writes nothing (exit 1 here: the sentinel mirror is stale, which is what the check says)`, () => {
        const before_ = snapshot(full);
        const r = run(full, name, '--check');
        assert.equal(r.status, 1, `${r.stdout} ${r.stderr}`);
        assert.match(r.stderr, /is stale/);
        assert.deepEqual(snapshot(full), before_);
      });
    }
  }
});
