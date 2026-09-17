// منصة مقاولون — no backticks inside a SQL template literal.
//
// A tagged-template SQL string is delimited BY backticks, so one inside a
// comment in that string terminates it. The typechecker catches it every time
// and the error is unhelpful — `TS1121: Octal literals are not allowed` for a
// migration number, four lines from the real cause — so the round trip is spent
// reading a parse error rather than a message.
//
// I wrote this defect four times in one day, in four different files, always the
// same way: quoting an identifier the way the surrounding prose quotes it. This
// turns the fourth occurrence into the last.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// The statements live in `backend/core` now; the API keeps its server wiring.
// Scan both. Pointed at `../src` alone this reads four files and fails its own
// floor below — the loud version of the wrong answer, but still the wrong one.
const DIRS = [
  new URL('../src', import.meta.url).pathname,
  new URL('../../core/src', import.meta.url).pathname,
];
// And the website, recursively and without its tests: the property board is about to
// read Postgres there (`mokawlon-3a`: extend the scan BEFORE it does). It holds no
// statement today — `core-partition.test.ts` asserts it holds none at all — so this
// reach is for the day one arrives anyway.
const WEB_SRC = new URL('../../../webapp/src', import.meta.url).pathname;

/**
 * Every `db.query(\`…\`)` literal in a file, as (line, text) pairs.
 *
 * Deliberately crude: it takes the text from `db.query(` to the closing
 * backtick, which is exactly the region where a stray backtick does its damage.
 * A literal that has ALREADY been broken by one cannot be found by a parser
 * anyway — the file does not parse — so the instrument has to be textual.
 */
function sqlLiterals(src: string): { line: number; body: string }[] {
  const out: { line: number; body: string }[] = [];
  const re = /\.query\(\s*`/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    const start = m.index + m[0].length;
    const end = src.indexOf('`', start);
    if (end === -1) continue;
    out.push({ line: src.slice(0, start).split('\n').length, body: src.slice(start, end) });
  }
  return out;
}

describe('a SQL literal contains no backtick', () => {
  const files = [
    ...DIRS.flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.ts'))
      .map((f) => ({ f: join(dir, f).split('/backend/')[1] ?? f,
                     src: readFileSync(join(dir, f), 'utf8') }))),
    ...(readdirSync(WEB_SRC, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !/__tests__|\.test\.tsx?$/.test(f))
      .map((f) => ({ f: `webapp/src/${f}`, src: readFileSync(join(WEB_SRC, f), 'utf8') })),
  ];

  test('the scan reaches the statements it is about', () => {
    // An absence sited in an empty search is not an absence.
    const total = files.reduce((n, { src }) => n + sqlLiterals(src).length, 0);
    assert.ok(files.length >= 15, `only ${files.length} source files`);
    // And core specifically: it is where every query lives, so a scan that
    // stopped reaching it would still clear a floor counted across both.
    const inCore = files.filter(({ f }) => f.startsWith('core/'));
    assert.ok(inCore.length >= 15, `only ${inCore.length} files scanned in backend/core`);
    assert.ok(total >= 25, `only ${total} SQL literals found — the matcher missed some`);
    // And the website is in the population, not only named in DIRS.
    const inWeb = files.filter(({ f }) => f.startsWith('webapp/'));
    assert.ok(inWeb.length >= 200, `only ${inWeb.length} website files scanned`);
  });

  test('NO BACKTICK SURVIVES INSIDE ONE', () => {
    const bad: string[] = [];
    for (const { f, src } of files) {
      for (const { line, body } of sqlLiterals(src)) {
        // The literal ENDS at the first backtick, so a comment quoting an
        // identifier shows up as a truncated body whose tail is that comment.
        // What is actually asserted is that the SQL parses as SQL: the region
        // between `.query(\`` and the next backtick must look like a statement,
        // not like the first half of one.
        if (/--[^\n]*$/.test(body) && !/;\s*$/.test(body) && body.trim().length > 0) {
          const tail = body.split('\n').pop()!.trim();
          if (tail.startsWith('--')) bad.push(`${f}:${line} — literal ends inside a comment: ${tail.slice(0, 60)}`);
        }
      }
    }
    assert.deepEqual(bad, [],
      'a backtick inside a SQL template literal terminated it early:\n  ' + bad.join('\n  '));
  });

  test('THE DETECTOR FIRES on the shape that keeps happening', () => {
    // The positive control, verbatim from the fourth occurrence.
    const broken = 'await db.query(`SELECT a\n  -- see `0200` for why\n`);';
    const lits = sqlLiterals(broken);
    assert.equal(lits.length, 1);
    // NOT `trimEnd()` — the literal ends on a SPACE and trimming it removed the
    // very character the assertion was reading. The control caught that before
    // the guard was trusted, which is what a control is for.
    assert.ok(lits[0].body.endsWith('-- see '),
      'the literal did not end inside the comment, so this control proves nothing');
    // And a healthy literal with a comment is not flagged.
    const fine = 'await db.query(`SELECT a\n  -- see 0200 for why\n  FROM t`);';
    assert.ok(sqlLiterals(fine)[0].body.includes('FROM t'));
  });
});
