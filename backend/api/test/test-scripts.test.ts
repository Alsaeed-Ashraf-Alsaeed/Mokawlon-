// منصة مقاولون — a test file whose cleanup fails is a red, never a hang, and a late failure stays red.
//
// A db test closes its connections in `after()`, after its cleanup. When the cleanup threw first,
// the connections stayed open and the runner waited on them forever: the file printed ✖, its error
// was never printed, no later file ran, and the pre-push hook never ended (2 October 2026,
// reviews.db.test.ts). So every teardown closes in `finally`, as nafath.db.test.ts already did.
//
// `--test-force-exit` would have ended that hang too, and S-1 first added it here. It also ends a
// file the moment its last test finishes, so a failure that arrives later — work a test left
// running — is never seen: exit 0 and nothing printed, where the same file without it exits 1 with
// the error (rev, S-1 LOW, measured on Node 26.5). A green the runner manufactured is worse than a
// hang, which at least stops the push. So the flag is out of these suites, and this file pins both.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const HERE = fileURLToPath(new URL('./', import.meta.url));
const FIXTURE = (name: string) => `fixtures/teardown/${name}.fixture.mjs`;
const scripts = (pkg: string): Record<string, string> =>
  JSON.parse(readFileSync(`${REPO}backend/${pkg}/package.json`, 'utf8')).scripts ?? {};
/** Each `node … --test …` command in a script, split at `;`, `&&` and `||`. */
const testRuns = (script: string): string[] =>
  script.split(/;|&&|\|\|/).map((c) => c.trim()).filter((c) => /(^|\s)node\s/.test(c) && /\s--test(\s|$)/.test(c));
/** The runner's own flags in a command — `--test` and every `--test-*`. */
const runnerFlags = (command: string): string[] => command.split(/\s+/).filter((w) => /^--test(-|$)/.test(w));

/**
 * The runs still allowed to force the exit, each with why. A list that may only shrink: an entry
 * whose run no longer forces the exit is red until its line goes.
 */
const FORCES_EXIT: Record<string, string> = {
  'db test': 'backend/db forced the exit before S-1; its teardowns have not been shown to close when a cleanup fails, and that is its own batch',
};

/** Every top-level and nested `after`/`afterEach` hook in a file, as its text. */
function teardowns(source: string): string[] {
  const hooks: string[] = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*after(Each)?\(/.test(lines[i])) continue;
    let text = lines[i];
    // A hook on one line ends there; a longer one ends at the first line that closes it.
    for (let j = i + 1; !/\}\);\s*$/.test(text) && j < lines.length; j++) text += `\n${lines[j]}`;
    hooks.push(text);
  }
  return hooks;
}
/** Whether a hook can skip its closes: it awaits something before the first close, outside `finally`. */
function canSkipItsCloses(hook: string): boolean {
  const close = hook.search(/\.(end|close)\(\)/);
  if (close < 0) return false;
  const before = hook.slice(0, close).replace(/^\s*after(Each)?\(async \(\) => \{/, '');
  const firstClose = before.lastIndexOf('await');
  const ahead = firstClose < 0 ? before : before.slice(0, firstClose);
  return /\bawait\b/.test(ahead) && !/finally\s*\{/.test(before);
}

describe('a test file whose cleanup fails is a red, never a hang; a late failure stays red', () => {
  test('EVERY TEARDOWN that cleans before closing closes in `finally` — backend/api\'s db tests and backend/etl\'s', () => {
    const files = [
      ...readdirSync(`${REPO}backend/api/test`).filter((f) => f.endsWith('.db.test.ts')).map((f) => `backend/api/test/${f}`),
      ...readdirSync(`${REPO}backend/etl/test`).filter((f) => f.endsWith('.test.mjs')).map((f) => `backend/etl/test/${f}`),
    ];
    let hooks = 0, guarded = 0, closesOnly = 0;
    for (const file of files) {
      for (const hook of teardowns(readFileSync(`${REPO}${file}`, 'utf8'))) {
        if (!/\.(end|close)\(\)/.test(hook)) continue;
        hooks++;
        assert.ok(!canSkipItsCloses(hook), `${file}: this teardown awaits its cleanup before closing, outside \`finally\` — a cleanup that throws leaves the connection open and the run hung:\n${hook}`);
        if (/finally\s*\{/.test(hook)) guarded++; else closesOnly++;
      }
    }
    // The control: the reader found the hooks it judges, of both kinds — not none.
    assert.ok(hooks >= 60 && guarded >= 40 && closesOnly >= 15, `found ${hooks} teardowns (${guarded} in finally, ${closesOnly} closing only)`);
    assert.ok(canSkipItsCloses('after(async () => { if (owner && pool) await clean(); await pool?.end(); });'),
      'CONTROL: the shape every db test had before S-1 is the one refused');
  });

  test('NO RUN FORCES THE EXIT outside the declared list, and every declared run still does', () => {
    const forcing: string[] = [];
    for (const pkg of ['api', 'etl', 'db']) {
      for (const [name, script] of Object.entries(scripts(pkg))) {
        for (const run of testRuns(script)) if (runnerFlags(run).includes('--test-force-exit')) forcing.push(`${pkg} ${name}`);
      }
    }
    assert.deepEqual(forcing.sort(), Object.keys(FORCES_EXIT).sort());
    // The control: the parser finds the runs it judges.
    assert.ok(testRuns(scripts('api')['test:db']).length === 1 && testRuns(scripts('db').test).length === 1);
  });

  // A runner started from inside a test inherits NODE_TEST_CONTEXT and reports to its parent as a
  // child instead of running the files itself (it exits 0 at once); it must start as a runner.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const dbFlags = runnerFlags(testRuns(scripts('api')['test:db'])[0]);
  /** `aliveAtKill`: whether the fixture's own process, named by its MK_FIXTURE_PIDFILE, still ran when the kill
   *  came; unset when nothing was killed or no fixture said who it was. */
  type Ran = { status: number | null; killed: boolean; stdout: string; stderr: string; aliveAtKill?: boolean };
  /**
   * Runs a runner over fixtures in a process group of its own, and on time kills the whole group:
   * the runner AND the file process it started. Killing the runner alone leaves that one running,
   * its socket open, for good — 24 of them were found on 3 October 2026, one 25 hours old.
   *
   * `timeout` counts from the spawn, or, given `armedBy`, from the moment that file exists: a
   * fixture that says it is running by writing it is then given the whole window to show a hang,
   * however long a loaded machine took to start it. Timed from the spawn, a window of 3 s was
   * spent starting the runner at a load of about 40, the kill landed before the fixture had written
   * its pidfile, and an unrelated push was refused (3,152 ms, ENOENT; rev2's S-1, 24 Oct 2026).
   * The wait for the file is bounded too (ARM_WAIT_MS), so a fixture that never writes it still ends.
   *
   * The window still held everything from that file to the end, so a run that did not hang but was slow to finish
   * — a loaded machine — was killed all the same, and read as a hang on both arms (rev1's S1, the S-1b review). So
   * the hanging fixture writes its file where the hang begins, in its after() hook, and the kill records whether the
   * fixture's own process was still running (`aliveAtKill`): a hang is a process that outlived the whole window.
   */
  const ARM_WAIT_MS = 30_000;
  const run = (flags: string[], files: string[], timeout: number, extra: Record<string, string> = {}, armedBy?: string) => new Promise<Ran>((resolve) => {
    const child = spawn(process.execPath, [...flags, ...files.map(FIXTURE)], { cwd: HERE, env: { ...env, ...extra }, detached: true });
    let stdout = '', stderr = '', killed = false, aliveAtKill: boolean | undefined;
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      timer = setTimeout(() => {
        const pidfile = extra.MK_FIXTURE_PIDFILE;
        if (pidfile !== undefined && existsSync(pidfile)) {
          try { process.kill(Number(readFileSync(pidfile, 'utf8')), 0); aliveAtKill = true; } catch { aliveAtKill = false; }
        }
        killed = true; process.kill(-child.pid!, 'SIGKILL');
      }, timeout);
    };
    const since = Date.now();
    const waiting = armedBy === undefined ? undefined : setInterval(() => {
      if (!existsSync(armedBy) && Date.now() - since < ARM_WAIT_MS) return;
      clearInterval(waiting); arm();
    }, 50);
    if (armedBy === undefined) arm();
    child.on('close', (status) => { clearInterval(waiting); clearTimeout(timer); resolve({ status, killed, stdout, stderr, aliveAtKill }); });
  });
  /** Whether process [pid] is still running, asked for up to two seconds. */
  const stillRunning = async (pid: number): Promise<boolean> => {
    for (let i = 0; i < 20; i++) {
      try { process.kill(pid, 0); } catch { return false; }
      await new Promise((r) => setTimeout(r, 100));
    }
    return true;
  };

  test('WITH THE FLAGS test:db RUNS WITH: a cleanup that fails is reported with its error, the file is red, and the next file runs', async () => {
    const r = await run(dbFlags, ['teardown-closes', 'teardown-next'], 30_000);
    assert.equal(r.killed, false, `the run hung until it was killed (flags: ${dbFlags.join(' ')})`);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /the cleanup failed/, 'the cleanup\'s error was not printed');
    assert.match(r.stdout, /✔ the next file runs/, 'the file after the failed cleanup never ran');
    // AFTER it: the runner runs files in name order, and a file that runs first proves nothing about what follows a
    // failed cleanup (its first form, with `next`, ran first and passed for that reason).
    assert.ok(r.stdout.indexOf('✔ the work passes') < r.stdout.indexOf('✔ the next file runs'),
      `the next file ran before the failed cleanup:\n${r.stdout}`);
  });

  test('…AND A LATE FAILURE is red: a test that passes and fails 100 ms later exits 1, with its error', async () => {
    const r = await run(dbFlags, ['late-failure'], 30_000);
    assert.equal(r.status, 1, `a late failure read as green (flags: ${dbFlags.join(' ')}):\n${r.stdout}`);
    assert.match(r.stdout + r.stderr, /a late failure/);
  });

  test('the controls: the old teardown hangs, which is what `finally` prevents — and its process is gone afterwards; and a forced exit turns the late failure green, which is why it is out', async () => {
    const pidfile = join(tmpdir(), `mk-teardown-${randomUUID()}.pid`);
    const hookfile = `${pidfile}.hook`;
    try {
      const hangs = await run(['--test', '--test-concurrency=1'], ['teardown-hangs', 'teardown-next'], 3_000,
        { MK_FIXTURE_PIDFILE: pidfile, MK_FIXTURE_HOOKFILE: hookfile }, hookfile);
      assert.equal(hangs.killed, true, `the old teardown did not hang (exit ${hangs.status}): the fixture no longer shows what \`finally\` prevents`);
      assert.equal(hangs.aliveAtKill, true, 'the fixture\'s process had ended before the window closed: a slow run, not a hang');
      const pid = Number(readFileSync(pidfile, 'utf8'));
      assert.ok(pid > 0, 'the fixture never said who it was');
      assert.equal(await stillRunning(pid), false, `the hung file's process ${pid} outlived the kill: it would run on, its socket open`);
    } finally { rmSync(pidfile, { force: true }); rmSync(hookfile, { force: true }); }
    const forced = await run([...dbFlags, '--test-force-exit'], ['late-failure'], 30_000);
    assert.deepEqual([forced.status, /a late failure/.test(forced.stdout + forced.stderr)], [0, false],
      'a forced exit no longer hides a late failure: this file\'s reason for refusing the flag has changed');
  });
});
