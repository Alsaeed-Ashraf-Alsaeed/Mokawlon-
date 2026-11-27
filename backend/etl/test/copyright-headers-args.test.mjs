// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// `backend/tools/copyright_headers.mjs` refuses an argument it does not know, and writes nothing when it does.
//
// It used to read only `--check` and treat every other argument as «stamp the whole tree»: `--help` stamped 409 files,
// `webapp/` among them (docs/LESSONS.md, 25 Nov 2026), and it bit two agents. The script does its work when it is
// loaded, so it cannot be imported and asked; and it must never be run with a bad argument against the real tree to
// find out. So it runs here from a COPY: the script goes into a throwaway tree under the OS temp directory (it finds its
// root from its own location), beside three source files that carry no notice, and every file in that tree is read
// before and after. Nothing under the repository is touched.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO } from '../src/phone-census.mjs';

let tree;
const SOURCES = {
  'mobile-app/lib/a.dart': "void main() {}\n",
  'webapp/src/b.ts': "export const b = 1;\n",
  'functions/c.js': '#!/usr/bin/env node\nconsole.log(1);\n', // a shebang has to stay on line one
};
const NOTICE = `// © ${new Date().getFullYear()} مؤسسة فوز المدنية. جميع الحقوق محفوظة.`;

/** Every file under the tree and its sha256, so a write, a new file or a deleted one all show. */
function snapshot(dir = tree, acc = {}) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) snapshot(full, acc);
    else acc[relative(tree, full)] = createHash('sha256').update(readFileSync(full)).digest('hex');
  }
  return acc;
}
const run = (...args) => spawnSync(process.execPath, [join(tree, 'backend/tools/copyright_headers.mjs'), ...args],
  { cwd: tree, encoding: 'utf8' });
const fresh = () => {
  rmSync(join(tree, 'mobile-app'), { recursive: true, force: true });
  rmSync(join(tree, 'webapp'), { recursive: true, force: true });
  rmSync(join(tree, 'functions'), { recursive: true, force: true });
  for (const [path, body] of Object.entries(SOURCES)) {
    mkdirSync(join(tree, path, '..'), { recursive: true });
    writeFileSync(join(tree, path), body);
  }
};

before(() => {
  tree = mkdtempSync(join(tmpdir(), 'mk-headers-'));
  mkdirSync(join(tree, 'backend/tools'), { recursive: true });
  cpSync(join(REPO, 'backend/tools/copyright_headers.mjs'), join(tree, 'backend/tools/copyright_headers.mjs'));
});
after(() => { rmSync(tree, { recursive: true, force: true }); });

describe('copyright_headers.mjs, run from a throwaway copy', () => {
  test('the control: with no argument it stamps every file that lacks the notice, shebang kept on line one', () => {
    fresh();
    const before_ = snapshot();
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    const after_ = snapshot();
    for (const path of Object.keys(SOURCES)) assert.notEqual(after_[path], before_[path], `${path} was not stamped, so the tree is not one the script works on`);
    const dart = readFileSync(join(tree, 'mobile-app/lib/a.dart'), 'utf8');
    assert.equal(dart.split('\n')[1], `${NOTICE}`, 'the second line names the establishment');
    assert.ok(readFileSync(join(tree, 'functions/c.js'), 'utf8').startsWith('#!/usr/bin/env node\n// منصة مقاولون\n'));
  });

  test('stamping is idempotent: a second run changes nothing', () => {
    // continues from the previous test's tree
    const before_ = snapshot();
    const r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(snapshot(), before_);
  });

  // Each of these used to stamp the tree. Written out by hand, with what a person might type.
  const BAD = [
    ['--hlep', ['--hlep']],
    ['--help-me', ['--help-me']],
    ['-x', ['-x']],
    ['check, no dashes', ['check']],
    ['--check=1', ['--check=1']],
    ['--dry-run', ['--dry-run']],
    ['a path', ['mobile-app/lib']],
    ['a known flag beside an unknown one', ['--check', '--bogus']],
    ['an unknown one first, a known one after', ['--bogus', '--check']],
    ['a known flag then a path', ['--check', 'webapp']],
  ];
  for (const [name, args] of BAD) {
    test(`refused, with the usage and exit code 2, and nothing written: ${name}`, () => {
      fresh();
      const before_ = snapshot();
      const r = run(...args);
      assert.equal(r.status, 2, `exit ${r.status}; stdout: ${r.stdout.slice(0, 200)}`);
      assert.match(r.stderr, /unknown argument: /);
      assert.match(r.stderr, /usage: node backend\/tools\/copyright_headers\.mjs/);
      assert.match(r.stderr, /--check/);
      assert.deepEqual(snapshot(), before_, `${args.join(' ')} changed the tree`);
    });
  }

  test('--help and -h print the usage, exit 0 and write nothing', () => {
    for (const flag of ['--help', '-h']) {
      fresh();
      const before_ = snapshot();
      const r = run(flag);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /usage: node backend\/tools\/copyright_headers\.mjs/);
      assert.deepEqual(snapshot(), before_, `${flag} changed the tree`);
    }
  });

  test('--check lists the files that lack the notice, exits 1, and writes nothing; after stamping it exits 0', () => {
    fresh();
    const before_ = snapshot();
    const r = run('--check');
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /3 files, 0 carry the notice, 3 do not/);
    assert.deepEqual(snapshot(), before_, '--check wrote');
    assert.equal(run().status, 0);
    const stamped = run('--check');
    assert.equal(stamped.status, 0, stamped.stdout);
    assert.match(stamped.stdout, /3 files, 3 carry the notice, 0 do not/);
  });
});
