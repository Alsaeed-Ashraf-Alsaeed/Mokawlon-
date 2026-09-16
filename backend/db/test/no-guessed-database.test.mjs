// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO CODE GUESSES A DATABASE.
//
// Forty-two sites in thirty files of this directory read `process.env.DATABASE_URL
// || '<a URL on 55432>'`, and so did the migration recorder, the ETL loader and its
// schema reader. 55432 is `mk-pg`: `dev-up.sh`'s default container, which no live
// session has claimed, and most of those files open by TRUNCATING `accounts`. So a
// run with the variable forgotten did not fail — it emptied, or loaded into, a
// database nobody had offered. Two files had been fixed one at a time
// (`load-plans.test.mjs`, `contractors.db.test.ts`) and the other forty sites kept
// the default, which is why this is a sweep and not a third fix.
//
// The patterns are assembled from pieces, so this file does not contain what it
// forbids.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const VAR = ['DATABASE', 'URL'].join('_');
const SCHEME = ['post', 'gres'].join('');
const NAME = ['mk', 'pg'].join('-');
const NUMBER = ['554', '32'].join('');
const UNCLAIMED = `${NAME}|${NUMBER}`;
const GUESSES = [
  // a JavaScript default: the variable, `||` or `??`, then a quoted URL
  [`a default after ${VAR}`, new RegExp(`${VAR}\\s*(\\|\\||\\?\\?)\\s*['"\`]${SCHEME}(ql)?://`)],
  // a shell default: ${VAR:-…} or ${VAR-…}
  ['a shell default', new RegExp(`\\$\\{${VAR}:?-`)],
  // a connection string written out
  ['a connection string written in', new RegExp(`connectionString\\s*:\\s*['"\`]${SCHEME}(ql)?://`)],
  // and a default that NAMES the unclaimed container or its port, for any variable:
  // `mokawlon-2f` found dev-up's CONTAINER and PORT still defaulting to them after
  // every URL default had gone, in a form none of the three above could see. By
  // value, not by variable — the restore drill defaults PORT to its own cluster on
  // the db box, and that is not a guess.
  ['a default naming the unclaimed container', new RegExp(`\\$\\{\\w+:?-(${UNCLAIMED})\\b`)],
  ['a default naming the unclaimed container', new RegExp(`(\\|\\||\\?\\?)\\s*['"\`](${UNCLAIMED})['"\`]`)],
];

/**
 * What a file's text guesses, as `[line, what]`. Read WHOLE, not line by line: the
 * defaults this replaced were written `process.env.X` on one line and `|| '<url>'`
 * on the next, and a line-by-line first version, run against the tree they were in,
 * found one of forty-six — the shell script, the only one on a single line. Lines
 * that are entirely comment are blanked first, keeping the line count, because a
 * comment describes a default and does not connect with it.
 */
const guessesIn = (text) => {
  const code = text.split('\n').map((l) => (/^\s*(\/\/|#|\*|\/\*)/.test(l) ? '' : l)).join('\n');
  const found = [];
  for (const [what, re] of GUESSES) {
    for (const m of code.matchAll(new RegExp(re.source, 'g'))) {
      found.push([code.slice(0, m.index).split('\n').length, what]);
    }
  }
  return found;
};

describe('the instrument that finds a guessed database', () => {
  const cases = [
    [`process.env.${VAR} || '${SCHEME}://u:p@localhost:5/x'`, true],
    [`db = new pg.Client({ connectionString: process.env.${VAR}\n    || '${SCHEME}://u@h/x' });`, true],
    [`process.env.${VAR}\t?? "${SCHEME}ql://u@h/x"`, true],
    [`export ${VAR}=\${${VAR}:-${SCHEME}://u@h/x}`, true],
    [`new pg.Client({ connectionString: '${SCHEME}://u@h/x' })`, true],
    [`const url = process.env.${VAR};`, false],
    [`const CONN = process.env.${VAR} ?? '';`, false],
    [`// it read process.env.${VAR} || '${SCHEME}://…' once`, false],
    [`# export ${VAR}=\${${VAR}:-${SCHEME}://u@h/x}`, false],
    [`CONTAINER=\${CONTAINER:-${NAME}}`, true],
    [`PORT=\${PORT-${NUMBER}}`, true],
    [`const port = process.env.PORT || '${NUMBER}';`, true],
    ['PORT=${PORT:-5433}', false],
    [': "${CONTAINER:?CONTAINER is required}"', false],
    [`C=${NAME}-prepush; P=55499`, false],
  ];
  for (const [text, guessed] of cases) {
    test(`${guessed ? 'finds' : 'passes'}: ${JSON.stringify(text)}`, () => {
      assert.equal(guessesIn(text).length > 0, guessed);
    });
  }
});

describe('no code in the backend or the website guesses which database to use', () => {
  test('every file, every line', () => {
    const SKIP = new Set(['node_modules', '.next', 'dist', 'out', 'functions', 'rules-tests']);
    const CODE = /\.(mjs|cjs|js|ts|tsx|sh)$/;
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (SKIP.has(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        // By extension, and by shebang: the pre-push gate is `backend/infra/scripts/
        // pre-push`, with no extension, and it is the one script that builds a database.
        else if (CODE.test(name) || (!name.includes('.') && readFileSync(p, 'utf8').startsWith('#!'))) files.push(p);
      }
    };
    walk(join(REPO, 'backend'));
    walk(join(REPO, 'webapp', 'src'));

    // CONTROLS: the walk reached the places the defaults lived, and enough of them
    // that an empty result is a finding and not a missed directory.
    const rel = files.map((f) => relative(REPO, f));
    for (const must of ['backend/db/test/0080_properties.test.mjs', 'backend/etl/src/load.mjs',
      'backend/db/sql/record-migrations.mjs', 'backend/db/test/run-each-alone.sh',
      'backend/api/test/contractors.db.test.ts', 'webapp/src/lib/postgres/reader.ts',
      'backend/infra/scripts/pre-push']) {
      assert.ok(rel.includes(must), `the scan did not reach ${must}`);
    }
    assert.ok(files.length > 200, `only ${files.length} files scanned`);

    const found = [];
    for (const f of files) {
      for (const [line, what] of guessesIn(readFileSync(f, 'utf8'))) found.push(`${relative(REPO, f)}:${line} — ${what}`);
    }
    assert.deepEqual(found, [],
      `these connect to a database nobody named (scanned ${files.length} files under backend/ and webapp/src/):\n  `
      + `${found.join('\n  ')}\n  Require the variable instead — \`databaseUrl()\` in backend/db/test.`);
  });
});
