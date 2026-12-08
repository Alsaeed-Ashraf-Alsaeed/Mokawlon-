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
//
// The second half holds the YEAR. The tool used to read it from the clock (`new Date().getFullYear()`), and so did this
// file's expected notice: from 1 January 2027 the tool's marker became «© 2027», `--check` called every file headerless
// and a stamping run wrote a second header onto every file of the set, while this test stayed green, because both sides
// moved together. The notice below is a literal. The clock cases run the tool under a MOVED clock, a preload module
// that replaces `Date` in the child process, and say how they know it took: the same preload prints the moved instant.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { REPO } from '../src/phone-census.mjs';

let tree;
const SOURCES = {
  'mobile-app/lib/a.dart': "void main() {}\n",
  'webapp/src/b.ts': "export const b = 1;\n",
  'backend/functions/c.js': '#!/usr/bin/env node\nconsole.log(1);\n', // a shebang has to stay on line one
};
// Written out, never built from the tool or from the clock: AGENTS.md names 2026 for every new file's header.
const NOTICE = '// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.';
/** The three lines a stamped file opens with, for a given year, written out by hand. */
const HEADER = (year = 2026) => `// منصة مقاولون\n// © ${year} مؤسسة فوز المدنية. جميع الحقوق محفوظة.\n// المؤلف: السيد بدير\n`;
/** The same three files as SOURCES, already stamped (the shebang stays on line one). */
const STAMPED = {
  'mobile-app/lib/a.dart': HEADER() + 'void main() {}\n',
  'webapp/src/b.ts': HEADER() + 'export const b = 1;\n',
  'backend/functions/c.js': '#!/usr/bin/env node\n' + HEADER() + 'console.log(1);\n',
};
/** How many lines of a file are the notice's marker line, counted here and not by the tool. */
const markerLines = (src) => (src.match(/^\/\/ © \d{4} مؤسسة فوز المدنية\./gm) ?? []).length;

/**
 * The preload that moves the clock: `new Date()` and `Date.now()` answer MK_FAKE_NOW, and `new Date(y, m, d)` and
 * `Date.parse` are the real ones. `Date()` called without `new` THROWS under the preload (a class constructor cannot be called without `new`); the
 * tool does not call it.
 */
const CLOCK = `const RealDate = Date;
const moved = RealDate.parse(process.env.MK_FAKE_NOW);
if (Number.isNaN(moved)) throw new Error('MK_FAKE_NOW is not a date: ' + process.env.MK_FAKE_NOW);
globalThis.Date = class extends RealDate {
  constructor(...args) { if (args.length === 0) super(moved); else super(...args); }
  static now() { return moved; }
};
`;
// The year the OLD tool read was the LOCAL one, so each clock names its time zone: the second is the owner's own, three hours
// ahead of UTC, where 1 January 2027 begins at 21:00 UTC on 31 December.
const CLOCKS = [
  { name: '1 Jan 2027 00:30 UTC', now: '2027-01-01T00:30:00Z', tz: 'UTC', year: 2027 },
  { name: '31 Dec 2026 22:30 UTC, already 1 Jan 2027 in Riyadh', now: '2026-12-31T22:30:00Z', tz: 'Asia/Riyadh', year: 2027 },
  { name: '15 Jun 2031 12:00 UTC', now: '2031-06-15T12:00:00Z', tz: 'UTC', year: 2031 },
];
const CLEAN_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SAIP_') && k !== 'MK_FAKE_NOW'));

/** Every file under the tree and its sha256, so a write, a new file or a deleted one all show. */
function snapshot(dir = tree, acc = {}) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) snapshot(full, acc);
    else acc[relative(tree, full)] = createHash('sha256').update(readFileSync(full)).digest('hex');
  }
  return acc;
}
// The shell's own SAIP_* or MK_FAKE_NOW must not reach the tool: SAIP_AUTHOR set in the shell made 8 cases red (review F4 N3).
const run = (...args) => spawnSync(process.execPath, [join(tree, 'backend/tools/copyright_headers.mjs'), ...args],
  { cwd: tree, encoding: 'utf8', env: CLEAN_ENV });
/** The tool run in the throwaway tree with `new Date()` answering `clock.now` in `clock.tz`. */
const runAt = (clock, ...args) => spawnSync(
  process.execPath, ['--import', pathToFileURL(join(tree, 'clock.mjs')).href, join(tree, 'backend/tools/copyright_headers.mjs'), ...args],
  { cwd: tree, encoding: 'utf8', env: { ...CLEAN_ENV, MK_FAKE_NOW: clock.now, TZ: clock.tz } });
const fresh = (sources = SOURCES) => {
  rmSync(join(tree, 'mobile-app'), { recursive: true, force: true });
  rmSync(join(tree, 'webapp'), { recursive: true, force: true });
  rmSync(join(tree, 'backend/functions'), { recursive: true, force: true });
  for (const [path, body] of Object.entries(sources)) {
    mkdirSync(join(tree, path, '..'), { recursive: true });
    writeFileSync(join(tree, path), body);
  }
};

before(() => {
  tree = mkdtempSync(join(tmpdir(), 'mk-headers-'));
  mkdirSync(join(tree, 'backend/tools'), { recursive: true });
  cpSync(join(REPO, 'backend/tools/copyright_headers.mjs'), join(tree, 'backend/tools/copyright_headers.mjs'));
  writeFileSync(join(tree, 'clock.mjs'), CLOCK); // beside the roots, not under one, so the tool never collects it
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
    assert.ok(readFileSync(join(tree, 'backend/functions/c.js'), 'utf8').startsWith('#!/usr/bin/env node\n// منصة مقاولون\n'));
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

// ---- the year is the fixed 2026, and any four-digit year already counts as stamped --------------------------------

  describe('under a moved clock', () => {
    for (const clock of CLOCKS) {
      describe(clock.name, () => {
        test('the preload took: a child with the same preload prints the moved instant, and without it the real one', () => {
          const show = 'console.log(new Date().toISOString() + " " + Date.now() + " " + new Date().getFullYear() + " " + new Date(2020, 5, 1).getFullYear())';
          const env = { ...CLEAN_ENV, MK_FAKE_NOW: clock.now, TZ: clock.tz };
          const moved = spawnSync(process.execPath, ['--import', pathToFileURL(join(tree, 'clock.mjs')).href, '-e', show], { cwd: tree, encoding: 'utf8', env });
          assert.equal(moved.status, 0, moved.stderr);
          const at = Date.parse(clock.now);
          assert.equal(moved.stdout.trim(), `${new Date(at).toISOString()} ${at} ${clock.year} 2020`,
            'new Date() and Date.now() answer the moved instant, getFullYear() reads the year the old tool read, and a dated constructor is untouched');
          const real = spawnSync(process.execPath, ['-e', 'console.log(Date.now())'], { cwd: tree, encoding: 'utf8', env });
          assert.ok(Math.abs(Number(real.stdout) - Date.now()) < 10 * 60 * 1000, 'without the preload the child reads the real clock');
        });

        test('a tree already stamped with 2026: --check says every file carries it, and a stamping run writes nothing', () => {
          fresh(STAMPED);
          const before_ = snapshot();
          const c = runAt(clock, '--check');
          assert.equal(c.status, 0, c.stdout + c.stderr);
          assert.match(c.stdout, /3 files, 3 carry the notice, 0 do not/);
          assert.deepEqual(snapshot(), before_, '--check wrote');
          const s = runAt(clock);
          assert.equal(s.status, 0, s.stderr);
          assert.match(s.stdout, /3 files: 0 stamped, 3 already had it/);
          assert.deepEqual(snapshot(), before_, 'a stamping run wrote a second header');
        });

        test('a new file without the notice is stamped with the 2026 line, once, and the stamped ones are untouched', () => {
          const NEW = 'export const n = 2;\n';
          fresh({ ...STAMPED, 'webapp/src/new.ts': NEW });
          const before_ = snapshot();
          const r = runAt(clock);
          assert.equal(r.status, 0, r.stderr);
          assert.match(r.stdout, /4 files: 1 stamped, 3 already had it/);
          const after_ = snapshot();
          for (const path of Object.keys(STAMPED)) assert.equal(after_[path], before_[path], `${path} changed`);
          const body = readFileSync(join(tree, 'webapp/src/new.ts'), 'utf8');
          assert.equal(body, HEADER(2026) + NEW, 'the new file opens with the three lines of 2026 and nothing else changed');
          assert.equal(body.split('\n')[1], NOTICE);
          assert.equal(markerLines(body), 1, 'one marker line');
          assert.deepEqual(snapshot(), after_, 'stamping is not repeated by a second run');
          assert.match(runAt(clock, '--check').stdout, /4 files, 4 carry the notice, 0 do not/);
        });
      });
    }
  });

  describe('a file stamped in another year counts as stamped', () => {
    test('2025, 2031 and 2019, a shebang one among them: --check passes and a stamping run writes no second header', () => {
      fresh({
        'mobile-app/lib/a.dart': HEADER(2025) + 'void main() {}\n',
        'webapp/src/b.ts': HEADER(2031) + 'export const b = 1;\n',
        'backend/functions/c.js': '#!/usr/bin/env node\n' + HEADER(2019) + 'console.log(1);\n',
      });
      const before_ = snapshot();
      const c = run('--check');
      assert.equal(c.status, 0, c.stdout + c.stderr);
      assert.match(c.stdout, /3 files, 3 carry the notice, 0 do not/);
      const s = run();
      assert.equal(s.status, 0, s.stderr);
      assert.match(s.stdout, /3 files: 0 stamped, 3 already had it/);
      assert.deepEqual(snapshot(), before_, 'a file stamped in another year was stamped again');
      for (const path of Object.keys(STAMPED)) assert.equal(markerLines(readFileSync(join(tree, path), 'utf8')), 1, path);
    });
  });

  // A file that only talks about the owner, or quotes the line, is not stamped: the marker is the comment line itself.
  const MENTIONS = [
    ['the owner named in a comment', '// the rights holder is مؤسسة فوز المدنية\nvoid main() {}\n'],
    ['the phrase alone, as the site footer has it', 'const footer = "جميع الحقوق محفوظة";\n'],
    ['the whole notice line quoted inside a string', 'const q = "// © 2026 مؤسسة فوز المدنية.";\n'],
    ['the notice line indented, not at the start of a line', '  // © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.\nvoid main() {}\n'],
    ['a year of five digits', '// © 20266 مؤسسة فوز المدنية. جميع الحقوق محفوظة.\nvoid main() {}\n'],
    ['a year of three digits', '// © 202 مؤسسة فوز المدنية. جميع الحقوق محفوظة.\nvoid main() {}\n'],
    ['no year', '// © مؤسسة فوز المدنية. جميع الحقوق محفوظة.\nvoid main() {}\n'],
    ['another rights holder', '// © 2026 شركة أخرى. جميع الحقوق محفوظة.\nvoid main() {}\n'],
    // Review F4 N1: the marker ends at the name's full stop, so a holder whose name only BEGINS with the owner's is another holder.
    ['another holder whose name begins with the owner\'s', '// © 2026 مؤسسة فوز المدنية للمقاولات العامة. جميع الحقوق محفوظة.\nvoid main() {}\n'],
    // Review F4 N2: the year is four DIGITS, not any four characters.
    ['a year that is not digits', '// © YYYY مؤسسة فوز المدنية. جميع الحقوق محفوظة.\nvoid main() {}\n'],
  ];
  for (const [name, body] of MENTIONS) {
    test(`not stamped, so it is stamped: ${name}`, () => {
      fresh({ 'mobile-app/lib/m.dart': body });
      const c = run('--check');
      assert.equal(c.status, 1, `counted as carrying the notice: ${c.stdout}`);
      assert.match(c.stdout, /1 files, 0 carry the notice, 1 do not/);
      const s = run();
      assert.equal(s.status, 0, s.stderr);
      assert.match(s.stdout, /1 files: 1 stamped, 0 already had it/);
      const after_ = readFileSync(join(tree, 'mobile-app/lib/m.dart'), 'utf8');
      assert.equal(after_, HEADER(2026) + body);
      assert.equal(markerLines(after_), 1, 'one marker line, the one the tool wrote');
      const again = snapshot();
      assert.equal(run().status, 0);
      assert.deepEqual(snapshot(), again, 'a second run stamped it again');
    });
  }

  // SAIP_OWNER is the owner's name as typed, and the marker is built from it: a name with regular-expression characters
  // in it has to be matched as the letters it is. Unescaped, `(Civil)` is a group and the stamped file is not recognised.
  test('an owner whose name holds regular-expression characters is matched literally: the second run stamps nothing', () => {
    const owner = 'Fawz (Civil) + Co.';
    const withOwner = (...args) => spawnSync(process.execPath, [join(tree, 'backend/tools/copyright_headers.mjs'), ...args],
      { cwd: tree, encoding: 'utf8', env: { ...CLEAN_ENV, SAIP_OWNER: owner } });
    fresh();
    const first = withOwner();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /3 files: 3 stamped, 0 already had it/);
    const a = readFileSync(join(tree, 'mobile-app/lib/a.dart'), 'utf8');
    assert.equal(a, `// منصة مقاولون\n// © 2026 Fawz (Civil) + Co.. جميع الحقوق محفوظة.\n// المؤلف: السيد بدير\nvoid main() {}\n`);
    const again = snapshot();
    const second = withOwner();
    assert.equal(second.status, 0, second.stderr);
    assert.match(second.stdout, /3 files: 0 stamped, 3 already had it/);
    assert.deepEqual(snapshot(), again, 'a second run stamped a file the first had stamped');
    assert.match(withOwner('--check').stdout, /3 files, 3 carry the notice, 0 do not/);
  });
});

// The tool read a root `functions` for months after the Cloud Functions moved to `backend/functions` (b2df18186): a root that is
// not there is skipped without a word, so the six files it should have checked were in no set (review F4, «not this batch»).
// Read from the real tool's own text, so a root renamed there is the root checked here.
describe('every root the real tool names is a directory of the repository, with files of its kinds in it', () => {
  const source = readFileSync(join(REPO, 'backend/tools/copyright_headers.mjs'), 'utf8');
  const block = source.match(/const ROOTS = \[\n([\s\S]*?)\n\];/);
  test('the ROOTS table is where this test reads it', () => assert.ok(block, 'no `const ROOTS = [ … ];` in the tool'));
  const roots = [...(block?.[1] ?? '').matchAll(/^\s*\["([^"]+)", \[([^\]]*)\]\],/gm)].map((m) => ({
    root: m[1],
    exts: [...m[2].matchAll(/"([^"]+)"/g)].map((e) => e[1]),
  }));
  test('three roots, as AGENTS.md\'s stamped set has them: the app, the site and the Cloud Functions', () => {
    assert.deepEqual(roots.map((r) => r.root), ['mobile-app/lib', 'webapp/src', 'backend/functions']);
  });
  for (const { root, exts } of roots) {
    test(`${root} exists and holds a ${exts.join(' or ')} file`, () => {
      assert.ok(existsSync(join(REPO, root)) && statSync(join(REPO, root)).isDirectory(), `${root} is not a directory of the repository`);
      const any = (dir) => readdirSync(dir, { withFileTypes: true }).some((d) =>
        d.isDirectory() ? d.name !== 'node_modules' && any(join(dir, d.name)) : exts.some((x) => d.name.endsWith(x)));
      assert.ok(any(join(REPO, root)), `${root} holds no ${exts.join('/')} file: the tool would check nothing there`);
    });
  }
});
