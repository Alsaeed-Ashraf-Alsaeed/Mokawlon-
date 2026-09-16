// منصة مقاولون — what belongs in `backend/core`, as a test rather than a paragraph.
//
// The rule was written seven times in prose, and every verifier who re-derived it
// landed somewhere different and confidently wrong: "imports nothing" admitted the
// health check, counting importers readmitted it, "a module server.ts imports"
// classified errors.ts as a read, and the fourth wording — "runs SQL and is served
// by a route" — admitted the health check AGAIN, from inside the definition, where
// a wrong answer is authoritative. That one was found in a single run over every
// file (`mokawlon-3a`), which is the argument for the run being the rule.
//
// THE RULE. A module belongs in core when it is a READ — it runs SQL, returns its
// rows, and a route or a page imports it directly — or a dependency directly
// imported by two or more reads; and in either case it reaches no world: no
// Fastify, pg or jose, no process.env, no fetch, no filesystem. The health probe
// runs `SELECT 1` behind a route and discards the answer; a read hands rows back.
// "Returns its rows" is the checkable form of "not a read anyone renders".
//
// Two modules sit in core against the rule, declared below with their reason, and
// the list is held in BOTH directions: a file the rule and its location disagree on
// must be declared, and a declared file must still disagree — so the list cannot
// outlive its reason.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, normalize, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_SRC = resolve(HERE, '../src');
const CORE = resolve(HERE, '../../core/src');
const WEB_APP = resolve(HERE, '../../../webapp/src/app');

/** Why each exception sits in core although the rule would put it in the API. */
const EXCEPTIONS = new Map<string, string>([
  ['connection.ts', 'the checks every caller runs on its connection first — two callers, and two copies of a safety check drift'],
  ['errors.ts', 'describes a failure safely for whoever prints it — shared by the callers of the reads, not by the reads'],
]);

/** Source with comment lines removed: these files argue about their own SQL and imports in prose. */
function code(src: string): string {
  return src.split('\n').filter((line) => {
    const t = line.trimStart();
    return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
  }).join('\n');
}

/** Absolute paths of the relative `.ts`/`.tsx` modules a file imports, statically or dynamically. */
function importsOf(file: string): Set<string> {
  const out = new Set<string>();
  const re = /(?:\bfrom\s+|\bimport\(\s*)(['"])(\.{1,2}\/[^'"]+\.tsx?)\1/g;
  const src = code(readFileSync(file, 'utf8'));
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) out.add(normalize(join(dirname(file), m[2])));
  return out;
}

export const runsSql = (src: string) => /\bquery\(\s*[`'"]/.test(code(src));
/** Reads a query result's rows — `.rows`, or `{ rows }` destructured, which has no dot. */
export const returnsRows = (src: string) => /\.rows\b|\{\s*rows\s*[},:]/.test(code(src));
export const reachesWorld = (src: string) =>
  /from\s+['"](fastify|pg|jose)['"]|process\.env|\bfetch\(|['"]node:fs['"]/.test(code(src));

function tsFiles(dir: string, recursive: boolean): string[] {
  if (!existsSync(dir)) return [];
  return (readdirSync(dir, { recursive }) as string[])
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(dir, f))
    .filter((f) => statSync(f).isFile());
}

describe('each module sits where the partition rule puts it', () => {
  const population = [...tsFiles(API_SRC, false), ...tsFiles(CORE, false)];
  const source = new Map(population.map((f) => [f, readFileSync(f, 'utf8')]));

  // Served: imported directly by the API's routes, or by a website page.
  const served = new Set<string>([
    ...importsOf(join(API_SRC, 'server.ts')),
    ...tsFiles(WEB_APP, true).flatMap((f) => [...importsOf(f)]),
  ]);
  const reads = new Set(population.filter((f) =>
    runsSql(source.get(f)!) && returnsRows(source.get(f)!) && served.has(f)));
  const sharedByReads = (f: string) => [...reads].filter((r) => importsOf(r).has(f)).length >= 2;
  const belongsInCore = (f: string) => (reads.has(f) || sharedByReads(f)) && !reachesWorld(source.get(f)!);
  const sitsInCore = (f: string) => dirname(f) === CORE;
  const disagreements = population.filter((f) => belongsInCore(f) !== sitsInCore(f)).map((f) => basename(f)).sort();

  test('the instrument sees what it is about', () => {
    // An empty population agrees with any rule.
    assert.ok(population.length >= 25, `only ${population.length} files in the population`);
    assert.ok(reads.size >= 15, `only ${reads.size} reads found — a detector matched nothing`);
    // Each detector, on a file whose answer is known without it.
    const properties = source.get(join(CORE, 'properties.ts'))!;
    const health = source.get(join(API_SRC, 'health.ts'))!;
    assert.ok(runsSql(properties) && returnsRows(properties), 'properties.ts is a read and was not seen as one');
    assert.ok(runsSql(health) && !returnsRows(health),
      'health.ts runs SELECT 1 and discards it — the one distinction this rule turns on');
    assert.ok(reachesWorld(source.get(join(API_SRC, 'main.ts'))!), 'main.ts reads process.env and was not seen to');
    // And the detectors on the shapes that fooled earlier readings.
    assert.equal(returnsRows('const { rows } = await db.query(`SELECT 1`);'), true, 'destructured rows have no dot');
    assert.equal(runsSql('// db.query(`SELECT 1`) was the old shape'), false, 'a comment is not SQL');
  });

  test('NO FILE SITS AGAINST THE RULE EXCEPT THE DECLARED EXCEPTIONS', () => {
    assert.deepEqual(disagreements, [...EXCEPTIONS.keys()].sort(),
      'the partition rule and the tree disagree about a file that is not a declared exception, '
      + 'or a declared exception no longer disagrees — fix the file\'s location, or the rule, or the list');
  });

  test('every declared exception is still in core, and still against the rule', () => {
    for (const name of EXCEPTIONS.keys()) {
      const file = join(CORE, name);
      assert.ok(source.has(file), `${name} is declared an exception and is not in backend/core`);
      assert.equal(belongsInCore(file), false, `${name} now satisfies the rule — its exception should be removed`);
    }
  });
});
