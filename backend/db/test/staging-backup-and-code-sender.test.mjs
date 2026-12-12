// منصة مقاولون — legal issue 31 (a, c) on the shared test server: the nightly database copy and the code sender a server may run.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 12 Dec 2026: «31-fix them all». Nothing here needs a database: the scripts are RUN, with stand-in `pg_dump` and
// `pg_restore` on the PATH, so what is held is what they do, not what they say.
//   B1  backup.sh with no copy less than a day old takes one at start, keeps the newest BACKUP_KEEP, removes a cut `.part`,
//       and touches nothing else in the directory; the copy is readable by its owner only.
//   B2  a copy that does not read back IN FULL is not kept, and every earlier copy stays.
//   B3  a copy less than a day old means none is taken at start.
//   B4  a BACKUP_KEEP that is not a whole number of at least 1 is refused before anything is written.
//   C1  compose.yml gives OTP_SENDER no default: an .env without it stops the stack instead of logging codes.
//   C2  deploy-staging.sh's sender check: a server refuses `log` (quoted or spaced) unless MKSTAGE_ALLOW_CODE_LOG=1, refuses an
//       unset sender, and passes appsenders; your own machine (`local`) passes `log`.
//   C3  box.sh writes OTP_SENDER into a new .env only when the deploy names one (`local` names `log`).
//   R1  backup-check rewrites the restore's empty search_path to 'public' and nothing else (docs/LESSONS.md, 12 Dec).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync, utimesSync, chmodSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const STAGING = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'staging');
const BACKUP = join(STAGING, 'backup.sh');

/** A directory of stand-ins: `pg_dump --file=X` writes X; `pg_restore` exits with STUB_RESTORE_EXIT (0 unless set). */
function stubs() {
  const bin = mkdtempSync(join(tmpdir(), 'mk31-bin-'));
  writeFileSync(join(bin, 'pg_dump'), '#!/bin/sh\nfor a in "$@"; do case "$a" in --file=*) printf DUMP > "${a#--file=}";; esac; done\n');
  writeFileSync(join(bin, 'pg_restore'), '#!/bin/sh\nexit "${STUB_RESTORE_EXIT:-0}"\n');
  chmodSync(join(bin, 'pg_dump'), 0o755);
  chmodSync(join(bin, 'pg_restore'), 0o755);
  return bin;
}

const OLD = new Date('2026-01-01T00:00:00Z');
function backupsDir(names = []) {
  const dir = mkdtempSync(join(tmpdir(), 'mk31-copies-'));
  for (const n of names) { writeFileSync(join(dir, n), 'old'); utimesSync(join(dir, n), OLD, OLD); }
  return dir;
}

/** Runs backup.sh until it says when the next copy is (or exits), then stops it the way docker does. */
function runBackup(dir, env = {}) {
  return new Promise((resolve) => {
    const p = spawn('/bin/sh', [BACKUP], { env: { ...process.env, PATH: `${stubs()}:${process.env.PATH}`, BACKUP_DIR: dir, ...env } });
    let out = '';
    const onData = (b) => {
      out += b;
      if (/next copy in \d+ seconds/.test(out)) p.kill('SIGTERM');
    };
    p.stdout.on('data', onData);
    p.stderr.on('data', onData);
    const timer = setTimeout(() => p.kill('SIGKILL'), 15000);
    p.on('exit', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out }); });
  });
}

const copies = (dir) => readdirSync(dir).filter((n) => /^mokawlon-\d{8}T\d{6}Z\.dump$/.test(n)).sort();

describe('legal issue 31a: the nightly database copy (backup.sh)', () => {
  test('B1: a first copy at start, the newest BACKUP_KEEP kept, a cut .part removed, nothing else touched, owner-only', async () => {
    const dir = backupsDir(['mokawlon-20260101T000000Z.dump', 'mokawlon-20260102T000000Z.dump', 'mokawlon-20260103T000000Z.dump',
      'notes.txt', '.mokawlon-20260104T000000Z.dump.part']);
    const r = await runBackup(dir, { BACKUP_KEEP: '2' });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /stopping/, 'a stop signal ends the wait at once');
    const kept = copies(dir);
    assert.equal(kept.length, 2, `the newest 2 are kept: ${kept}`);
    assert.equal(kept[0], 'mokawlon-20260103T000000Z.dump', 'the newest old copy stays beside the new one');
    assert.ok(kept[1] > 'mokawlon-2026121', 'the new copy is dated now');
    assert.equal(readFileSync(join(dir, kept[1]), 'utf8'), 'DUMP');
    assert.equal(statSync(join(dir, kept[1])).mode & 0o777, 0o600, 'a copy is readable by its owner only');
    assert.ok(readdirSync(dir).includes('notes.txt'), 'a file that is not a copy is never removed');
    assert.ok(!readdirSync(dir).some((n) => n.endsWith('.part')), 'a cut .part is never left as a copy');
  });

  test('B2: a copy that does not read back in full is not kept, and every earlier copy stays', async () => {
    const before = ['mokawlon-20260101T000000Z.dump', 'mokawlon-20260102T000000Z.dump'];
    const dir = backupsDir(before);
    const r = await runBackup(dir, { BACKUP_KEEP: '1', STUB_RESTORE_EXIT: '1' });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /FAILED: no copy was kept/);
    assert.deepEqual(copies(dir), before, 'nothing new, and retention does not run without a new copy');
    assert.ok(!readdirSync(dir).some((n) => n.endsWith('.part')), 'the unreadable dump is removed');
  });

  test('B3: a copy less than a day old means none is taken at start', async () => {
    const dir = backupsDir([]);
    // Two hours old, not seconds: the window is a day, and a copy made a moment ago would pass a window of one minute too.
    const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000);
    writeFileSync(join(dir, 'mokawlon-20261212T000000Z.dump'), 'fresh');
    utimesSync(join(dir, 'mokawlon-20261212T000000Z.dump'), twoHoursAgo, twoHoursAgo);
    const r = await runBackup(dir, { BACKUP_KEEP: '7' });
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /kept /);
    assert.deepEqual(copies(dir), ['mokawlon-20261212T000000Z.dump']);
  });

  for (const keep of ['x', '0', '', '-1', '2 3']) {
    test(`B4: BACKUP_KEEP=${JSON.stringify(keep)} is refused before anything is written`, async () => {
      const dir = backupsDir([]);
      const r = await runBackup(dir, { BACKUP_KEEP: keep });
      if (keep === '') {
        // Empty is the default (7), as `${BACKUP_KEEP:-7}` reads it: not a refusal.
        assert.equal(r.code, 0, r.out);
        return;
      }
      assert.equal(r.code, 2, r.out);
      assert.match(r.out, /BACKUP_KEEP must be/);
      assert.deepEqual(readdirSync(dir), []);
    });
  }
});

describe('legal issue 31c: no server sends sign-in codes to its log', () => {
  test('C1: compose.yml gives OTP_SENDER no default', () => {
    const compose = readFileSync(join(STAGING, 'compose.yml'), 'utf8');
    const lines = compose.split('\n').filter((l) => /^\s*OTP_SENDER:/.test(l));
    assert.equal(lines.length, 1, 'one OTP_SENDER line, in the API');
    assert.match(lines[0], /\$\{OTP_SENDER:\?/, 'required: an .env without it stops the stack');
    assert.doesNotMatch(compose, /OTP_SENDER:-/, 'no default anywhere');
  });

  const DEPLOY = readFileSync(join(STAGING, 'deploy-staging.sh'), 'utf8');
  const start = DEPLOY.indexOf('# THE CODE SENDER, before anything starts');
  const block = (() => {
    if (start < 0) return null;
    const rest = DEPLOY.slice(start);
    const first = rest.indexOf('\nfi\n');
    const second = rest.indexOf('\nfi\n', first + 1);
    return rest.slice(0, second + 4);
  })();
  const check = (local, allow, value) => {
    const stub = value === null
      ? 'box() { return 1; }'
      : `box() { printf 'OTP_SENDER=%s\\n' ${JSON.stringify(value)} | cut -d= -f2-; }`;
    const r = spawnSync('/bin/bash', ['-c', `set -euo pipefail; LOCAL=${local}; DIR=/opt/x; MKSTAGE_ALLOW_CODE_LOG=${allow}; ${stub}\n${block}\necho PASSED`], { encoding: 'utf8' });
    return r.stdout.includes('PASSED') ? 'passed' : (r.status === 7 ? 'refused' : `exit ${r.status}: ${r.stderr}`);
  };

  test('C2: a server refuses log and an unset sender; appsenders passes; your own machine may log', () => {
    assert.ok(block, 'deploy-staging.sh has the sender check');
    assert.equal(check(0, 0, 'appsenders'), 'passed');
    assert.equal(check(0, 0, 'log'), 'refused');
    assert.equal(check(0, 0, '"log"'), 'refused', 'compose strips the quotes, so the check must too');
    assert.equal(check(0, 0, " 'log' "), 'refused');
    assert.equal(check(0, 0, null), 'refused', 'no line at all');
    assert.equal(check(0, 0, ''), 'refused', 'an empty line');
    assert.equal(check(0, 1, 'log'), 'passed', 'MKSTAGE_ALLOW_CODE_LOG=1 is the deliberate override');
    assert.equal(check(1, 0, 'log'), 'passed', 'deploy-staging.sh local');
    assert.equal(check(1, 0, null), 'refused', 'even locally the sender is named');
    // The check sits before the data services start, so a refused deploy changes nothing on the box.
    assert.ok(start < DEPLOY.indexOf('box up-data'), 'checked before anything starts');
  });

  test('C3: box.sh writes OTP_SENDER into a new .env only when the deploy names one', () => {
    for (const [given, want] of [['log', 'OTP_SENDER=log'], [null, null]]) {
      const dir = mkdtempSync(join(tmpdir(), 'mk31-env-'));
      copyFileSync(join(STAGING, 'box.sh'), join(dir, 'box.sh'));
      copyFileSync(join(STAGING, 'gen-env.sh'), join(dir, 'gen-env.sh'));
      const env = { ...process.env };
      delete env.OTP_SENDER;
      if (given) env.OTP_SENDER = given;
      const r = spawnSync('/bin/bash', ['box.sh', 'env', 'api.test', 'files.test', 'https://site.test'], { cwd: dir, env, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      const lines = readFileSync(join(dir, '.env'), 'utf8').split('\n').filter((l) => l.startsWith('OTP_SENDER='));
      assert.deepEqual(lines, want ? [want] : [], `given ${given}`);
    }
  });
});

describe('legal issue 31a: the restore check', () => {
  test('R1: backup-check rewrites the empty search_path to public, and only that line', () => {
    const box = readFileSync(join(STAGING, 'box.sh'), 'utf8');
    const m = box.match(/\| sed "(s\/\^SELECT pg_catalog\.set_config[^"]*)"/);
    assert.ok(m, 'backup-check pipes the restore through the rewrite');
    const expr = m[1].replace(/\\\$/g, '$');
    const input = [
      "SELECT pg_catalog.set_config('search_path', '', false);",
      "CREATE FUNCTION public.f() RETURNS int LANGUAGE sql SET search_path TO '' AS $$ SELECT 1 $$;",
      "  SELECT pg_catalog.set_config('search_path', '', false);",
    ].join('\n') + '\n';
    const r = spawnSync('sed', [expr], { input, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.stdout.split('\n').slice(0, 3), [
      "SELECT pg_catalog.set_config('search_path', 'public', false);",
      "CREATE FUNCTION public.f() RETURNS int LANGUAGE sql SET search_path TO '' AS $$ SELECT 1 $$;",
      "  SELECT pg_catalog.set_config('search_path', '', false);",
    ], 'the top-level line only: a function\'s own setting and an indented copy are left as they are');
  });
});
