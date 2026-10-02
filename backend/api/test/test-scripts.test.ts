// منصة مقاولون — a test file whose teardown fails is a red, never a hang.
//
// A db test closes its connections in `after()`, after its `clean()`. When `clean()` throws, the
// connections stay open, and without `--test-force-exit` the runner waits on them forever: the
// file prints ✖, the error itself is never printed, no later file runs, and the pre-push hook
// never ends. That happened on 2 October 2026, in reviews.db.test.ts. backend/db's suite already
// forced the exit; backend/api's and backend/etl's did not.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const FIXTURES = ['fixtures/force-exit/hang.fixture.mjs', 'fixtures/force-exit/next.fixture.mjs'];
const scripts = (pkg: string): Record<string, string> =>
  JSON.parse(readFileSync(`${REPO}backend/${pkg}/package.json`, 'utf8')).scripts ?? {};
/** Each `node … --test …` command in a script, split at `;`, `&&` and `||`. */
const testRuns = (script: string): string[] =>
  script.split(/;|&&|\|\|/).map((c) => c.trim()).filter((c) => /(^|\s)node\s/.test(c) && /\s--test(\s|$)/.test(c));
/** The runner's own flags in a command — `--test` and every `--test-*`. */
const runnerFlags = (command: string): string[] => command.split(/\s+/).filter((w) => /^--test(-|$)/.test(w));

describe('a test file whose teardown fails is a red, never a hang', () => {
  test('EVERY node --test RUN in the backend packages forces the exit', () => {
    const seen: string[] = [];
    for (const pkg of ['api', 'etl', 'db']) {
      for (const [name, script] of Object.entries(scripts(pkg))) {
        for (const run of testRuns(script)) {
          seen.push(`${pkg} ${name}`);
          assert.ok(runnerFlags(run).includes('--test-force-exit'), `backend/${pkg} "${name}" runs node --test without --test-force-exit: ${run}`);
        }
      }
    }
    // The control: the parser found the runs it is meant to judge, not none.
    for (const run of ['api test', 'api test:db', 'api test:store', 'etl test', 'etl test:db', 'db test']) {
      assert.ok(seen.includes(run), `the script parser did not find ${run}; it found ${seen.join(', ')}`);
    }
  });

  // A runner started from inside a test inherits NODE_TEST_CONTEXT and reports to its parent as a
  // child instead of running the files itself (it exits 0 at once); it must start as a runner.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = (flags: string[], timeout: number) =>
    spawnSync(process.execPath, [...flags, ...FIXTURES], { cwd: HERE, env, encoding: 'utf8', timeout, killSignal: 'SIGKILL' });

  test('WITH THE FLAGS test:db RUNS WITH: the failed teardown is reported, with its error, and the next file runs', () => {
    const flags = runnerFlags(testRuns(scripts('api')['test:db'])[0]);
    const r = run(flags, 30_000);
    assert.equal(r.signal, null, `the run hung until it was killed (flags: ${flags.join(' ')})`);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /the cleanup failed/, 'the teardown\'s error was not printed');
    assert.match(r.stdout, /✔ the next file runs/, 'the file after the failed teardown never ran');
  });

  test('the control: without --test-force-exit the same files hang, so the fixture holds the handle it claims to', () => {
    const r = run(['--test', '--test-concurrency=1'], 3_000);
    assert.equal(r.signal, 'SIGKILL', `the fixture did not hang (exit ${r.status}): it no longer shows what the flag prevents`);
    assert.doesNotMatch(r.stdout, /the next file runs/);
  });
});
