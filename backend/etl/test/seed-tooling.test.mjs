// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The tooling that turns the app's Dart catalogue into the server's reference seed (goods review P1, 25 Nov 2026).
//
//   1. THE SEED READS THE DART, NEVER THE SITE'S MIRROR. `gen-seeds.mjs` takes the property, project and goods catalogues
//      from the app's Dart (`seeds/*-catalogue.mjs` run the generators with `--out` into a temporary file). It must not
//      go back to `webapp/src/lib/generated/*Schema.ts`: only the site lane writes under webapp/, the site is paused, and
//      a catalogue read from there reaches the server only after somebody regenerates it.
//   2. THE DART PARSER NEVER RETURNS A WRONG STRING. Dart joins two literals side by side (`'a' 'b'` is `'ab'`); the
//      parser used to return `a' 'b`. It throws now, naming the file and the line.
//   3. `--out` WITH NO PATH IS AN ERROR, never the site's mirror. Every generator fell back to the mirror it exists to
//      avoid writing.
//
// Pure file reading, plus child processes in a THROWAWAY TREE under the OS temp directory: no database, no network, and
// nothing under the repository is ever written (the generators run from a copy whose `webapp/` is an empty directory).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO } from '../src/phone-census.mjs';
import {
  balanced, collectNamedFieldLists, collectNamedFields, makeFieldListParser, outPath, readDart, str, strList,
} from '../../tools/lib/dart_catalogue.mjs';

// ---------------------------------------------------------------------------------------------------------------------
// 1. The seed reads the Dart

const SEEDS = join(REPO, 'backend/db/seeds');
const read = (name) => readFileSync(join(SEEDS, name), 'utf8');

/** The code of a module without its comments — a comment may NAME the mirror to say it is no longer read. */
// LINE comments first: a `//` line may itself contain `generated/*.ts`, whose `/*` would open a block comment that
// swallows the code below it (it did, on the first version of this).
const code = (src) => src
  .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
  .replace(/\/\*[\s\S]*?\*\//g, '');

/** A path into the site's generated Schema files, in any spelling an import or a read would write it. */
const MIRROR_PATH = /generated\/\w*Schema/;
/** gen-seeds.mjs has no business with the three mirrors' names at all: it can build such a path from pieces. */
const MIRROR_NAME = /\b(?:property|listing|project)Schema\b/;

describe('the seed reads the app\'s Dart, never the site\'s Schema mirrors', () => {
  test('the detector sees an import, a dynamic import and a built path, and not a comment about one', () => {
    const static_ = "import { PROPERTY_TYPES } from '@/lib/generated/propertySchema';\n";
    const dynamic = "const m = await import('../../../webapp/src/lib/generated/listingSchema.ts');\n";
    const built = "const f = join(ROOT, 'webapp', 'src', 'lib', 'generated', 'projectSchema.ts');\n";
    assert.match(code(static_), MIRROR_PATH);
    assert.match(code(dynamic), MIRROR_PATH);
    assert.match(code(built), MIRROR_NAME);
    for (const comment of ['// webapp/src/lib/generated/propertySchema.ts\n', '/* generated/listingSchema.ts */\n',
      'const x = 1; // was generated/projectSchema.ts\n']) {
      assert.doesNotMatch(code(comment), MIRROR_PATH, comment);
      assert.doesNotMatch(code(comment), MIRROR_NAME, comment);
    }
    // A `//` line holding `/*` must not swallow the code after it, or the pin reads nothing and passes.
    assert.match(code("// webapp/src/lib/generated/*.ts\nimport x from '@/lib/generated/listingSchema';\n"), MIRROR_PATH);
    // A temporary file NAMED like a mirror (the loaders write one) is not a read of the mirror.
    assert.doesNotMatch(code("const out = join(dir, 'listingSchema.ts');"), MIRROR_PATH);
  });

  test('gen-seeds.mjs imports no webapp/src/lib/generated/*Schema* file, and builds no path to one', () => {
    const src = code(read('gen-seeds.mjs'));
    assert.ok(src.length > 1000 && /loadListingCatalogue/.test(src), 'the module was not read, so the absence below is vacuous');
    assert.doesNotMatch(src, MIRROR_PATH);
    assert.doesNotMatch(src, MIRROR_NAME);
  });

  test('the three catalogue loaders read the Dart through their generator with --out, and none reads a mirror', () => {
    for (const [file, generator] of [
      ['property-catalogue.mjs', 'generate_property_schema.mjs'],
      ['listing-catalogue.mjs', 'generate_listing_schema.mjs'],
      ['project-catalogue.mjs', 'generate_project_schema.mjs'],
    ]) {
      const src = code(read(file));
      assert.ok(src.includes(`tools/${generator}`), `${file} does not run ${generator}`);
      assert.match(src, /\[GENERATOR, '--out', out\]/, `${file} does not build into a temporary file with --out`);
      assert.doesNotMatch(src, MIRROR_PATH, `${file} reads a site mirror`);
    }
  });

  test('gen-seeds.mjs takes each catalogue from its loader', () => {
    const src = code(read('gen-seeds.mjs'));
    for (const [loader, file] of [['loadPropertyCatalogue', 'property-catalogue.mjs'], ['loadListingCatalogue', 'listing-catalogue.mjs'],
      ['loadProjectCatalogue', 'project-catalogue.mjs']]) {
      assert.match(src, new RegExp(`import \\{[^}]*\\b${loader}\\b[^}]*\\} from '\\./${file.replace('.', '\\.')}'`), `${loader} is not imported from ${file}`);
      assert.match(src, new RegExp(`await ${loader}\\(\\)|= ${loader}\\(\\)`), `${loader} is not called`);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// 2. The Dart parser never returns a wrong string

describe('str() reads exactly one Dart string literal', () => {
  test('one literal: its value, with an escaped quote and an Arabic comma', () => {
    assert.equal(str("'abc'"), 'abc');
    assert.equal(str("''"), '');
    assert.equal(str("'it\\'s'"), "it's");
    assert.equal(str("'سباكة، وكهرباء'"), 'سباكة، وكهرباء');
    assert.equal(str(undefined), undefined);
  });

  test('two ADJACENT pieces throw, however they are spaced, and never return the garbled string', () => {
    for (const adjacent of ["'a' 'b'", "'a''b'", "'a'\n      'b'", "'a'   \t 'b'", "'one ' 'two ' 'three'"]) {
      assert.throws(() => str(adjacent), /two adjacent Dart string pieces/, JSON.stringify(adjacent));
    }
  });

  test('anything else after the literal, and anything that is not a literal, throws too', () => {
    for (const v of ["'a' + 'b'", "'a'.trim()", "'a' x", 'x', '"a"', "'unterminated", "'a\\'", '5']) {
      assert.throws(() => str(v), /expected (one )?string literal/, v);
    }
  });

  describe('through the parsers a generator uses, naming the file and the line', () => {
    let dir;
    before(() => { dir = mkdtempSync(join(tmpdir(), 'mk-dart-str-')); });
    after(() => { rmSync(dir, { recursive: true, force: true }); });

    test('a named field whose label is two pieces: dart_catalogue.mjs names the file and line of the first piece', () => {
      const file = join(dir, 'pieces.dart');
      writeFileSync(file, [
        '// a comment',                         // 1
        'const SpecField _a = SpecField(',      // 2
        "  key: 'k',",                          // 3
        "  label: 'first '",                    // 4
        "      'second',",                      // 5
        '  kind: SpecKind.text,',               // 6
        ');',                                   // 7
      ].join('\n'));
      assert.throws(() => collectNamedFields(readDart(file)), (e) => {
        assert.match(e.message, /two adjacent Dart string pieces/);
        assert.ok(e.message.includes(`${file}:4`), `the message names neither the file nor line 4: ${e.message}`);
        return true;
      });
    });

    test('a field in a list, with a // comment between the two pieces (the list body is read comment-stripped)', () => {
      const file = join(dir, 'in-a-list.dart');
      writeFileSync(file, [
        'const List<SpecField> _l = <SpecField>[',   // 1
        '  SpecField(',                              // 2
        "    key: 'k',",                             // 3
        "    label: 'one' // a note",                // 4
        "        'two',",                            // 5
        '    kind: SpecKind.text,',                  // 6
        '  ),',                                      // 7
        '];',                                        // 8
      ].join('\n'));
      const src = readDart(file);
      const parse = makeFieldListParser({}, {}, {});
      assert.throws(() => collectNamedFieldLists(src, parse), (e) => {
        assert.ok(e.message.includes(`${file}:4`), `the message does not name line 4: ${e.message}`);
        return true;
      });
    });

    test('an option list with two pieces in one entry', () => {
      const file = join(dir, 'options.dart');
      writeFileSync(file, "const List<String> _o = <String>[\n  'a', 'b' 'c',\n];\n");
      readDart(file);
      assert.throws(() => strList("<String>['a', 'b' 'c']"), (e) => {
        assert.ok(e.message.includes(`${file}:2`), e.message);
        return true;
      });
    });

    test('a piece that cannot be found again says so, and still throws', () => {
      const file = join(dir, 'elsewhere.dart');
      writeFileSync(file, 'nothing here\n');
      readDart(file);
      assert.throws(() => str("'x' 'y'"), (e) => e.message.includes(`${file} (line not found)`));
    });

    test('a well-formed field list still parses (the control: the throw above is the adjacency and not the fixture)', () => {
      const file = join(dir, 'ok.dart');
      writeFileSync(file, "const SpecField _a = SpecField(\n  key: 'k',\n  label: 'سؤال، ثانٍ',\n  kind: SpecKind.text,\n);\n");
      assert.deepEqual(collectNamedFields(readDart(file)), { _a: { key: 'k', label: 'سؤال، ثانٍ', kind: 'text' } });
      assert.equal(balanced('(a)', 0), 'a');
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// 3. `--out` with no path is an error

describe('outPath() answers the flag\'s value, or the fallback when the flag is absent, or throws', () => {
  test('absent: the fallback. Present with a path: the path', () => {
    assert.equal(outPath(['node', 'g.mjs'], '/mirror.ts'), '/mirror.ts');
    assert.equal(outPath(['node', 'g.mjs', '--check'], '/mirror.ts'), '/mirror.ts');
    assert.equal(outPath(['node', 'g.mjs', '--out', '/tmp/x.ts'], '/mirror.ts'), '/tmp/x.ts');
  });

  test('present with nothing usable after it: it throws and names the fallback it refuses', () => {
    for (const argv of [['node', 'g.mjs', '--out'], ['node', 'g.mjs', '--out', ''], ['node', 'g.mjs', '--out', '--check'],
      // A value that starts with ONE dash is no path either (the re-review's Q5): `--out -x` wrote a file named `-x`.
      ['node', 'g.mjs', '--out', '-x'], ['node', 'g.mjs', '--out', '-']]) {
      assert.throws(() => outPath(argv, '/mirror.ts'), /--out needs a path after it.*\/mirror\.ts/, JSON.stringify(argv));
    }
  });

  test('a path that starts with a dash is written with ./ in front, and is the path', () => {
    assert.equal(outPath(['node', 'g.mjs', '--out', './-x.ts'], '/mirror.ts'), './-x.ts');
    assert.equal(outPath(['node', 'g.mjs', '--out', 'a-b.ts'], '/mirror.ts'), 'a-b.ts');
  });
});

describe('the generators, run from a throwaway copy, never write their mirror for a bare --out', () => {
  const GENERATORS = [
    ['listing', 'mobile-app/lib/data/marketplace/listing_schema.dart'],
    ['property', 'mobile-app/lib/data/properties/property_schema.dart'],
    ['project', 'mobile-app/lib/data/projects/project_schema.dart'],
  ];
  let tree, mirror;
  before(() => {
    tree = mkdtempSync(join(tmpdir(), 'mk-generators-'));
    mkdirSync(join(tree, 'backend/tools'), { recursive: true });
    for (const f of readdirSync(join(REPO, 'backend/tools')).filter((n) => /^generate_\w+_schema\.mjs$/.test(n))) {
      cpSync(join(REPO, 'backend/tools', f), join(tree, 'backend/tools', f));
    }
    cpSync(join(REPO, 'backend/tools/lib'), join(tree, 'backend/tools/lib'), { recursive: true });
    for (const [, dart] of GENERATORS) {
      mkdirSync(join(tree, dart, '..'), { recursive: true });
      cpSync(join(REPO, dart), join(tree, dart));
    }
    mirror = join(tree, 'webapp/src/lib/generated');
    mkdirSync(mirror, { recursive: true });
  });
  after(() => { rmSync(tree, { recursive: true, force: true }); });
  const run = (name, args) => spawnSync(process.execPath, [join(tree, `backend/tools/generate_${name}_schema.mjs`), ...args],
    { cwd: tree, encoding: 'utf8' });
  const emptyMirror = () => { for (const f of readdirSync(mirror)) rmSync(join(mirror, f)); };

  for (const [name] of GENERATORS) {
    test(`${name}: --out <path> writes there and nowhere else (and the real Dart parses with the strict reader)`, () => {
      emptyMirror();
      const target = join(tree, 'elsewhere', `${name}Schema.ts`);
      mkdirSync(join(tree, 'elsewhere'), { recursive: true });
      const r = run(name, ['--out', target]);
      assert.equal(r.status, 0, `${name} failed on today's Dart: ${r.stderr}`);
      assert.ok(readFileSync(target, 'utf8').length > 1000, 'the output is empty');
      assert.deepEqual(readdirSync(mirror), [], 'the mirror was written as well');
    });

    test(`${name}: a bare --out, and --out followed by a flag, exit non-zero and write nothing`, () => {
      // `--out --out`: the flag after it is one the generator knows, whichever generator it is (`--check` is the project generator's alone: another generator refuses it as an unknown argument, exit 2,
      // before it gets to `--out`; generators-args.test.mjs holds that).
      for (const args of [['--out'], ['--out', '--out']]) {
        emptyMirror();
        const r = run(name, args);
        assert.notEqual(r.status, 0, `${name} ${args.join(' ')} exited 0`);
        assert.match(r.stderr, /--out needs a path after it/, `${name} ${args.join(' ')} failed for another reason: ${r.stderr.slice(0, 300)}`);
        assert.deepEqual(readdirSync(mirror), [], `${name} ${args.join(' ')} wrote the mirror`);
      }
    });

    test(`${name}: the control: with no --out at all it DOES write the mirror in this copy, so the empty mirror above judged something`, () => {
      emptyMirror();
      const r = run(name, []);
      assert.equal(r.status, 0, r.stderr);
      assert.ok(existsSync(join(mirror, `${name}Schema.ts`)), 'the fallback did not write its mirror: the copy is not a faithful one');
      emptyMirror();
    });
  }
});
