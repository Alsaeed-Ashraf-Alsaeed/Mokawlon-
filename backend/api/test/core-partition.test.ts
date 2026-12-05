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
// rows, and a route or a page imports it directly — or a WRITE — it runs SQL inside
// the transaction `actor.ts` hands it, and a route or a page imports it directly
// (11b: the write services both callers share, as the plan's §2 puts them in core) —
// or a dependency directly imported by two or more of those; and in every case it
// reaches no world: no Fastify, pg or jose, no process.env, no fetch, no filesystem. The health probe
// runs `SELECT 1` behind a route and discards the answer; a read hands rows back.
// "Returns its rows" is the checkable form of "not a read anyone renders".
//
// The modules that sit in core against the rule are declared below with their reason, and
// the list is held in BOTH directions: a file the rule and its location disagree on
// must be declared, and a declared file must still disagree — so the list cannot
// outlive its reason.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const API_SRC = resolve(HERE, '../src');
const CORE = resolve(HERE, '../../core/src');
const WEB_SRC = resolve(HERE, '../../../webapp/src');

/** Why each exception sits in core although the rule would put it in the API. */
const EXCEPTIONS = new Map<string, string>([
  ['connection.ts', 'the checks every caller runs on its connection first — two callers, and two copies of a safety check drift'],
  ['errors.ts', 'describes a failure safely for whoever prints it — shared by the callers of the reads, not by the reads'],
  ['cookies.ts', 'the one reading of a Cookie header, the API\'s and the website\'s — two readers that pick different cookies out of one header are one request with two identities (W-1a, Z1)'],
  // pfields batch 4: the one reading of a board's `spec` filter against the catalogue, the API's for G1 and G3 and
  // the website's when its board calls listProperties in-process — two readers would be two meanings of one filter.
  ['property-spec-filter.ts', 'the one reading of a board\'s spec filter against the catalogue, the API\'s and the website\'s — two readers that check a filter differently are one board with two meanings'],
  ['search-key.ts', 'the one fold of Arabic letters and digits a search reads with (أ إ آ، ى، ة، the marks, case, ٠-٩ and ۰-۹ as 0-9), in TypeScript for what was typed and as SQL text for the column — two folds that differ are a search that finds nothing it should, so the route and the query share ONE (admin property queue, 10 Nov)'],
  // `actor.ts` (11a) and `auth.ts` (11b) were declared here until 11c's routes served
  // them, and the both-ways check forced them out. Both now meet the rule: `auth.ts` as a
  // WRITE, `actor.ts` as a served module that runs the transaction's own statements
  // (BEGIN, the identity, COMMIT) and hands the work's rows back.
]);

/** Source with comment lines removed: these files argue about their own SQL and imports in prose. */
function code(src: string): string {
  return src.split('\n').filter((line) => {
    const t = line.trimStart();
    return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*'));
  }).join('\n');
}

/**
 * Absolute paths of the relative `.ts`/`.tsx` modules a file imports, statically or
 * dynamically — NOT `import type`: a type import is erased and serves nothing at runtime.
 * Counting one made `actor.ts` "served" the day `server.ts` imported its `TxPool` type (11c).
 */
function importsOf(file: string, withTypes = false): Set<string> {
  const out = new Set<string>();
  const re = /(?:\bfrom\s+|\bimport\(\s*)(['"])(\.{1,2}\/[^'"]+\.tsx?)\1/g;
  const all = code(readFileSync(file, 'utf8'));
  const src = withTypes ? all : all.replace(/import\s+type\s+\{[^}]*\}\s+from\s+(['"])[^'"]+\1\s*;?/g, '');
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) out.add(normalize(join(dirname(file), m[2])));
  return out;
}

export const runsSql = (src: string) => /\bquery\(\s*[`'"]/.test(code(src));
/** Reads a query result's rows — `.rows`, or `{ rows }` destructured, which has no dot. */
export const returnsRows = (src: string) => /\.rows\b|\{\s*rows\s*[},:]/.test(code(src));
export const reachesWorld = (src: string) =>
  /from\s+['"](fastify|pg|jose)['"]|process\.env|\bfetch\(|['"]node:fs['"]/.test(code(src));

/**
 * The website's imports, resolved as Next resolves them: `@/x` is `webapp/src/x`, and a
 * path may omit its extension or name a directory's index. Without this every
 * website import is invisible — they are written `@/lib/data/properties`, not
 * `./properties.ts` — and a core read the website serves would count as served by
 * nothing (`mokawlon-3a`: extend the partition to webapp/src before the board reads
 * Postgres there).
 */
function webImportsOf(file: string): Set<string> {
  const out = new Set<string>();
  const re = /(?:\bfrom\s+|\bimport\(\s*)(['"])((?:\.{1,2}\/|@\/)[^'"]+)\1/g;
  const src = code(readFileSync(file, 'utf8'));
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const base = m[2].startsWith('@/') ? join(WEB_SRC, m[2].slice(2)) : join(dirname(file), m[2]);
    const found = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]
      .map((c) => normalize(c)).find((c) => existsSync(c) && statSync(c).isFile());
    if (found) out.add(found);
  }
  return out;
}

/** The website's source, without its tests: what ships and what a page can reach. */
const isWebTest = (f: string) => /__tests__|\.test\.tsx?$/.test(f);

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

  // Served: imported directly by the API's routes, or by the website's counterpart of a
  // route — a page (`app/`) or the data module a page calls (`lib/data/`), which is where
  // a website read of core sits. NOT every website module: `lib/postgres/reader.ts`
  // imports core's connection.ts to open the pool, and counting that as serving it made
  // the connection checks a read (measured: the exception below stopped disagreeing).
  const web = tsFiles(WEB_SRC, true).filter((f) => !isWebTest(f));
  const webServers = web.filter((f) => f.startsWith(join(WEB_SRC, 'app') + '/')
    || f.startsWith(join(WEB_SRC, 'lib/data') + '/'));
  // And the API's ROUTE MODULES: an API file `server.ts` imports is where routes are
  // registered once they outgrow server.ts itself (11c: `auth-routes.ts`), so what it
  // imports is served as surely as what server.ts imports.
  const apiServers = [join(API_SRC, 'server.ts'),
    ...[...importsOf(join(API_SRC, 'server.ts'))].filter((f) => dirname(f) === API_SRC)];
  const served = new Set<string>([
    ...apiServers.flatMap((f) => [...importsOf(f)]),
    ...webServers.flatMap((f) => [...webImportsOf(f)]),
  ]);
  const reads = new Set(population.filter((f) =>
    runsSql(source.get(f)!) && returnsRows(source.get(f)!) && served.has(f)));
  // A write takes the transaction core's actor.ts hands it — the import is the checkable
  // form, and it is a TYPE import (`Tx`), so here types count: what is asked is what the
  // module's functions take, not what it runs.
  const writes = new Set(population.filter((f) =>
    runsSql(source.get(f)!) && importsOf(f, true).has(join(CORE, 'actor.ts')) && served.has(f)));
  const sharedByReads = (f: string) =>
    [...reads, ...writes].filter((r) => importsOf(r).has(f)).length >= 2;
  const belongsInCore = (f: string) =>
    (reads.has(f) || writes.has(f) || sharedByReads(f)) && !reachesWorld(source.get(f)!);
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
    // The WRITE arm (11b) sees the write it exists for, through a route module (11c).
    assert.ok(writes.has(join(CORE, 'auth.ts')), 'auth.ts is a served write and the writes arm did not see it');
    assert.ok(apiServers.includes(join(API_SRC, 'auth-routes.ts')), 'the route module auth-routes.ts is not counted as serving');
    // A TYPE import serves nothing: core's auth.ts imports only types from actor.ts (Tx, SignInTx).
    // (server.ts was the example until 12 gave it a value import, isSessionEnded, and the
    // control went red on its premise rather than on the rule — so it is checked here too.)
    assert.ok(/^import type \{ [\w, ]+ \} from '\.\/actor\.ts';$/m.test(source.get(join(CORE, 'auth.ts'))!)
      && !/^import \{[^}]*\} from '\.\/actor\.ts';$/m.test(source.get(join(CORE, 'auth.ts'))!),
      'the control\'s premise moved: auth.ts no longer imports only a type from actor.ts');
    assert.ok(!importsOf(join(CORE, 'auth.ts')).has(join(CORE, 'actor.ts')),
      'auth.ts\'s `import type` from actor.ts was counted as serving it');
    assert.ok(importsOf(join(CORE, 'auth.ts'), true).has(join(CORE, 'actor.ts')),
      'with types counted, auth.ts\'s import of actor.ts was not seen at all');
    // And the detectors on the shapes that fooled earlier readings.
    assert.equal(returnsRows('const { rows } = await db.query(`SELECT 1`);'), true, 'destructured rows have no dot');
    assert.equal(runsSql('// db.query(`SELECT 1`) was the old shape'), false, 'a comment is not SQL');
    // The website half: its population, and both import spellings resolved.
    assert.ok(web.length >= 200, `only ${web.length} website source files`);
    // Every website module that spells the alias import has it resolved. (The property board's page was the one
    // example until the site's board rework moved it to @/lib/data/propertyCards, 19 Nov 2026, and this control went
    // red on its premise rather than on the rule; a set cannot move away the way one named page did.)
    const aliased = web.filter((f) => /\bfrom\s+["']@\/lib\/data\/properties["']/.test(code(readFileSync(f, 'utf8'))));
    assert.ok(aliased.length >= 1, 'no website module imports @/lib/data/properties by the alias, so this control reads nothing');
    for (const f of aliased) {
      assert.ok([...webImportsOf(f)].some((g) => g.endsWith('lib/data/properties.ts')),
        `${f.split('/webapp/')[1]} imports @/lib/data/properties and the alias was not resolved`);
    }
    assert.ok([...webImportsOf(join(WEB_SRC, 'lib/postgres/reader.ts'))].includes(join(CORE, 'connection.ts')),
      'webapp/src/lib/postgres/reader.ts imports core connection.ts relatively and it was not resolved');
    assert.ok(webServers.length >= 50 && webServers.length < web.length,
      `the website's serving modules are ${webServers.length} of ${web.length}`);
  });

  test('THE WEBSITE RUNS NO SQL OF ITS OWN: every statement lives in backend/core', () => {
    // Independent of the rule above, which excuses a module that reaches the world:
    // most website modules read process.env, so the rule alone would never place a
    // website query in core. A query written in webapp/src is a read the API cannot
    // serve and no core test runs.
    const withSql = web.filter((f) => runsSql(readFileSync(f, 'utf8'))).map((f) => f.split('/webapp/')[1]);
    assert.deepEqual(withSql, [], 'SQL in the website — move the statement into backend/core and call it');
    // CONTROL: Firestore's query(collection(…)) is not SQL, and a real statement is.
    assert.equal(runsSql("const q = query(collection(db, 'properties'), where('x', '==', 1));"), false);
    assert.equal(runsSql("await db.query('SELECT id FROM properties_live')"), true);
  });

  test('AND BY VALUE, NOT BY SPELLING: no .query( call in the website, and pg opened in one file', () => {
    // The literal detector above sees one spelling. A statement in a constant
    // (`db.query(SQL)`), a config object (`db.query({ text })`) and a pool of the
    // website's own all passed it (`mokawlon-3e`, three mutants). The website calls
    // core's reads, which take the connection; it has no reason to call `.query(` at
    // all, and one reason to import `pg`: opening the pool. One `.query(` is no
    // database's, declared here with its count, so a statement added beside it is
    // still seen: the browser's Web Locks API, which the sign-in asks who waits for its
    // lock (`navigator.locks.query()`, W-1h).
    const NOT_SQL = new Map([['src/lib/api/auth.ts', 1]]);
    const counts = new Map(web.map((f) => [f.split('/webapp/')[1], (code(readFileSync(f, 'utf8')).match(/\.query\(/g) ?? []).length]));
    const calls = [...counts].filter(([f, n]) => n > (NOT_SQL.get(f) ?? 0)).map(([f]) => f);
    assert.deepEqual(calls, [], 'a .query( call in the website — call a read in backend/core instead');
    for (const [f, n] of NOT_SQL) assert.equal(counts.get(f), n, `${f}: its declared .query( calls moved — update NOT_SQL, or move the call`);
    assert.match(code(readFileSync(join(WEB_SRC, 'lib/api/auth.ts'), 'utf8')), /= await locks\.query\(\);/,
      'the declared .query( in lib/api/auth.ts is no longer the Web Locks API\'s');
    const pgImports = web.filter((f) => /from\s+['"]pg['"]|require\(\s*['"]pg['"]\s*\)|import\(\s*['"]pg['"]\s*\)/
      .test(code(readFileSync(f, 'utf8')))).map((f) => f.split('/webapp/')[1]);
    assert.deepEqual(pgImports, ['src/lib/postgres/reader.ts'],
      'pg is imported somewhere other than the one module that opens the pool');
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

  // WHO A TRANSACTION IS, written in one file (13, mokawlon-47). Taking `as` off the route's
  // handle removed the NAME of the switch, not the switch: the handle runs any SQL, and
  // `SELECT set_config('app.account_id', …)` is a switch too — built, it renamed another
  // account after `withActor` had checked the caller's own sign-in. The database believes
  // any setting made from the app's login, so the only place to stop it is here: the
  // settings are written in core/src/actor.ts and nowhere else that can reach a pool, and
  // sign-in's handle, the one that can change identity, is opened only by the sign-in routes.
  //
  // A pin on source text, and its limit said: SQL assembled from pieces ('app.' + 'role')
  // would pass it. It stops the ordinary spelling, which is the one a route would write.
  test('THE IDENTITY SETTINGS ARE WRITTEN IN actor.ts ONLY, and withSignIn is opened by the sign-in routes only', () => {
    const IDENTITY = /set_config|\bapp\.(role|account_id|session_id)\b|\bSET\s+(LOCAL\s+|SESSION\s+)?app\./i;
    const everywhere = [...population, ...web];
    const writers = everywhere.filter((f) => IDENTITY.test(code(readFileSync(f, 'utf8'))))
      .map((f) => relative(resolve(HERE, '../../..'), f)).sort();
    assert.deepEqual(writers, ['backend/core/src/actor.ts'],
      'the transaction identity is written or named outside actor.ts — a route that sets it chooses who it is');
    const openers = everywhere.filter((f) => /\bwithSignIn\b/.test(code(readFileSync(f, 'utf8'))))
      .map((f) => relative(resolve(HERE, '../../..'), f)).sort();
    assert.deepEqual(openers, ['backend/api/src/auth-routes.ts', 'backend/core/src/actor.ts'],
      'withSignIn — the handle that can change who a transaction is — is used outside the sign-in routes');
    // Controls: the scan reads code, not comments (contractors.ts and connection.ts name
    // app.role in prose), and it sees the one writer that must exist.
    assert.ok(/set_config\('app\.account_id'/.test(code(readFileSync(join(CORE, 'actor.ts'), 'utf8'))), 'the one writer was not seen');
    assert.ok(/app\.role/.test(readFileSync(join(CORE, 'contractors.ts'), 'utf8')), 'the comment control lost its comment');
    assert.equal(IDENTITY.test("tx.query(\"SELECT set_config('app.role','user',true)\")"), true, 'the planted shape is not matched');
    assert.equal(IDENTITY.test('SET LOCAL app.account_id = 1'), true);
  });
});
