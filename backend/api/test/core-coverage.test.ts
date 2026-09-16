// منصة مقاولون — every query in `backend/core` is imported by a test here.
//
// The queries moved to `backend/core`; their tests stayed in `backend/api`. So
// core's coverage became a side effect of these files reaching across with a
// relative import, and nothing asserted it. Every module has an importer today.
// The day that stops being true is the day the move pays off: a query added for
// the WEBSITE to call has no API route, so no reason to be imported here, and
// nothing would say so. (`mokawlon-2f`.)
//
// An import counts only if it is code. These files argue about their own
// imports in comments, and a commented-out import is not a test — the same
// fault as a source scan matching the prose that warns against what it scans
// for (`mokawlon-e6`). The controls below hold both halves.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CORE = resolve(HERE, '../../core/src');

/** Relative `.ts` specifiers imported by CODE in `src` — static or dynamic — unresolved. */
export function specifiersIn(src: string): string[] {
  const out: string[] = [];
  for (const line of src.split('\n')) {
    const t = line.trimStart();
    // A line comment, or a line inside a block comment by this repo's
    // convention (` * …`), is prose however much it looks like an import.
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) continue;
    const re = /(?:\bfrom\s+|\bimport\(\s*)(['"])(\.{1,2}\/[^'"]+\.ts)\1/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) out.push(m[2]);
  }
  return out;
}

function tsFilesUnder(dir: string): string[] {
  return (readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(dir, f));
}

describe('every backend/core module is imported by a backend/api test', () => {
  const modules = readdirSync(CORE).filter((f) => f.endsWith('.ts')).map((f) => join(CORE, f));
  const imported = new Set<string>();
  let intoCore = 0;
  // Not this file: its own control below is import-shaped text by design, and
  // would count five imports of modules that do not exist toward the floor.
  const SELF = fileURLToPath(import.meta.url);
  for (const file of tsFilesUnder(HERE).filter((f) => f !== SELF)) {
    for (const spec of specifiersIn(readFileSync(file, 'utf8'))) {
      const target = normalize(join(dirname(file), spec));
      if (dirname(target) === CORE) { imported.add(target); intoCore += 1; }
    }
  }

  test('the scan reaches what it is about', () => {
    // An empty search reports no orphans too.
    assert.ok(modules.length >= 15, `only ${modules.length} modules found in backend/core/src`);
    assert.ok(intoCore >= 40, `only ${intoCore} test imports into backend/core — the matcher missed some`);
  });

  test('NO CORE MODULE IS WITHOUT A TEST THAT IMPORTS IT', () => {
    const orphans = modules.filter((m) => !imported.has(m)).map((m) => m.slice(CORE.length + 1));
    assert.deepEqual(orphans, [],
      'these backend/core modules are imported by no test in backend/api — a query '
      + 'the website calls and the API does not serve would land exactly here:\n  '
      + orphans.join('\n  '));
  });

  test('THE MATCHER COUNTS CODE, and only code', () => {
    const src = [
      "import { a } from '../../core/src/static.ts';",
      "  const { b } = await import('../../core/src/dynamic.ts');",
      "// import { c } from '../../core/src/line-comment.ts';",
      " * see `from '../../core/src/jsdoc.ts'` for why",
      "/* from '../../core/src/block.ts' */",
    ].join('\n');
    assert.deepEqual(specifiersIn(src),
      ['../../core/src/static.ts', '../../core/src/dynamic.ts'],
      'the matcher either missed an import in code or counted one in a comment');
  });
});
