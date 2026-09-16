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
import { readFileSync, readdirSync, statSync, lstatSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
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
  ['a shell default', new RegExp(`\\$\\{${VAR}:?[-=]`)],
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

describe('no tracked file names the unclaimed container or its port, outside CI', () => {
  // BY VALUE, BESIDE THE SPELLINGS BELOW. `mokawlon-3e` wrote ten realistic defaults
  // the spelling list passed — a constant, a destructuring default, `${X:=…}`, a pg
  // config object, PGPORT, an npm script, a Next.js env file, a script outside
  // webapp/src — and every one names the same value. That value appeared in four
  // non-comment lines of the whole tracked tree, all in the CI workflow, where the
  // runner's own machine builds it. A list of places a value may appear has one
  // entry; a list of spellings has to foresee every one. The spellings stay for a
  // guess at somebody ELSE's container, which no value names.
  //
  // TRACKED FILES ONLY, on purpose: `backend/etl/out` holds the production export,
  // which nobody reads, and ignored `.env` files hold secrets. `git ls-files` in a
  // checkout; in a copy made with `git archive` — how reviewers run this — every
  // file present is a tracked one, so the copy is walked instead.
  //
  // MARKDOWN IS READ. Runbooks and READMEs are what an agent pastes, and 19e4acc4 had
  // to correct three of them by hand for exactly that (`mokawlon-3e`).
  const ALLOWED = new Map([
    ['.github/workflows/ci.yml', 'the CI runner builds that container on its own machine, where it is its own'],
  ]);
  // And the lessons file is read too, its history allowed LINE BY LINE, by text:
  // allowed whole, a new runnable line appended to it passed, and it is the file every
  // reviewer is told to read (`mokawlon-84`). By text rather than line number, since
  // it grows every round; each entry must still be found.
  const ALLOWED_LINES = new Map([
    ['docs/LESSONS.md', [
      `\`${NAME}\`/${NUMBER} was reported as "the live owner DB"`,
      `so \`--port=${NUMBER}\` passed in a tracked script`,
    ]],
  ]);
  // A COMMENT MARKER BELONGS TO A LANGUAGE. The first version skipped any line
  // starting with `--`, which in a shell script is a long option on a continuation
  // line, so `--port=<the port>` passed in a tracked script (`mokawlon-3e`). So the
  // markers are chosen by the file's kind, and a kind with none skips no line.
  // DEFERRED: a comment is recognised only at the start of a line, so a trailing
  // `# note` after code is read as code. That errs toward reporting, not hiding.
  const commentLine = (f) => {
    const base = f.split('/').pop();
    if (/\.sql$/i.test(base)) return /^\s*--/;
    if (/\.(m?js|cjs|tsx?|dart|kt|swift|java|gradle)$/i.test(base)) return /^\s*(\/\/|\*|\/\*)/;
    if (/\.(sh|ya?ml|toml|py|rb|properties|conf)$/i.test(base) || /^(Dockerfile|\.env|\.gitignore|\.dockerignore)/.test(base)
      || !base.includes('.')) return /^\s*#/;
    return null;
  };
  test('every tracked file, every non-comment line', () => {
    const listed = spawnSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8' });
    let files;
    if (listed.status === 0) {
      files = listed.stdout.split('\0').filter(Boolean);
    } else {
      files = [];
      const walk = (dir) => {
        for (const name of readdirSync(join(REPO, dir))) {
          if (name === 'node_modules' || name === '.git') continue;
          const p = dir ? `${dir}/${name}` : name;
          if (lstatSync(join(REPO, p)).isDirectory()) walk(p);
          else files.push(p);
        }
      };
      walk('');
    }
    const value = new RegExp(`(^|[^0-9])${NUMBER}([^0-9]|$)|(^|[^A-Za-z0-9_-])${NAME}([^A-Za-z0-9_-]|$)`);
    const found = [];
    let read = 0;
    for (const f of files) {
      if (ALLOWED.has(f) || f.startsWith('backend/etl/out/')) continue;
      const p = join(REPO, f);
      if (!existsSync(p) || lstatSync(p).isSymbolicLink() || statSync(p).size > 2_000_000) continue;
      const text = readFileSync(p, 'utf8');
      if (text.includes('\0')) continue;
      read++;
      const comment = commentLine(f);
      const allowedLines = ALLOWED_LINES.get(f) ?? [];
      text.split('\n').forEach((line, i) => {
        if (comment && comment.test(line)) return;
        if (allowedLines.some((a) => line.includes(a))) return;
        if (value.test(line)) found.push(`${f}:${i + 1}`);
      });
    }
    // CONTROLS: the file list is the whole tree, not a directory of it, and the
    // allowlisted file really does name the value — so an empty result means the
    // rest of the tree does not.
    assert.ok(read > 1000, `only ${read} files read`);
    assert.ok(files.includes('webapp/package.json') && files.includes('backend/db/sql/dev-up.sh'),
      'the file list is missing the places a default would live');
    // ci.yml is allowed because its runner is a machine of its own. That holds on a
    // hosted runner only: a job moved to a self-hosted runner on a developer machine
    // would build the container that machine's sessions have not claimed (`mokawlon-84`).
    const runners = [...readFileSync(join(REPO, '.github/workflows/ci.yml'), 'utf8').matchAll(/^\s*runs-on:\s*(.+)$/gm)]
      .map((m) => m[1].trim());
    assert.ok(runners.length > 0 && runners.every((r) => /^ubuntu-/.test(r)),
      `ci.yml's allowance assumes hosted runners, and these jobs run on: ${runners.join(', ')}`);
    for (const [f, texts] of ALLOWED_LINES) {
      const t = readFileSync(join(REPO, f), 'utf8');
      for (const a of texts) {
        assert.ok(t.includes(a), `${f} no longer holds an allowed line, so its allowance describes nothing: ${a}`);
      }
    }
    for (const f of ALLOWED.keys()) {
      assert.ok(value.test(readFileSync(join(REPO, f), 'utf8')), `${f} no longer names the value, so its allowance describes nothing`);
    }
    // And the markers are the language's: `--` is a comment in SQL and not in a shell script.
    assert.ok(commentLine('x.sql').test('-- a note') && !commentLine('x.sh').test('  --port=1 \\'),
      'comment markers are not being chosen by file kind');
    assert.deepEqual(found, [],
      `these name the unclaimed container or its port (${read} tracked files read): a guess at a database `
      + 'no live session has claimed. Name your own, or require the caller to.');
  });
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
