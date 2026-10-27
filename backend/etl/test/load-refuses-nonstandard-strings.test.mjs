// منصة مقاولون — the loader refuses to load with standard_conforming_strings off (the review of W-7c, N1): the schema's
// functions are parsed under the loading session's settings, and with the setting off parse_loose_price, which feeds a
// generated column, reads '\d' as 'd' and stores a wrong value without an error. Core's check, run where the loader
// connects, before it reads a file.
//
// The loader is run as a process, as an operator runs it, with its export pointed at an EMPTY directory of its own: the
// default is the repository's backend/etl/out/export, where a real export may sit. The setting is turned by the
// connection string for that one session; the role is left alone. So the remedy printed is the connection's own — a
// setting the connection carries outranks every role setting, and the role's remedy printed for it was refused again
// (the review of N1, F1) — and the CONTROL is that remedy run as printed: the same run with the option removed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONN = process.env.DATABASE_URL ?? '';
const OPTIONAL = process.env.MK_DB_OPTIONAL === '1';
const LOAD = fileURLToPath(new URL('../src/load.mjs', import.meta.url));

function load(setting) {
  const url = setting === null ? CONN
    : `${CONN}${CONN.includes('?') ? '&' : '?'}options=${encodeURIComponent(`-c standard_conforming_strings=${setting}`)}`;
  const empty = mkdtempSync(join(tmpdir(), 'n1-load-'));
  try {
    return spawnSync(process.execPath, [LOAD, 'accounts'], {
      env: { ...process.env, DATABASE_URL: url, EXPORT_DIR: empty }, encoding: 'utf8', timeout: 60_000,
    });
  } finally { rmSync(empty, { recursive: true, force: true }); }
}
function needDb(t) {
  if (CONN) return false;
  if (OPTIONAL) { t.skip('no database'); return true; }
  assert.fail('DATABASE_URL is not set: the loader\'s refusal is NOT checked');
}

test('with the setting off the loader refuses before it reads anything, its remedy the connection\'s own', (t) => {
  if (needDb(t)) return;
  const r = load('off');
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /^refusing to load: standard_conforming_strings is 'off'/);
  assert.ok(r.stderr.includes("remove standard_conforming_strings from DATABASE_URL's options and from PGOPTIONS"), r.stderr);
  assert.ok(!r.stderr.includes('ALTER ROLE'), 'it prints a role remedy, which this cause outranks');
  assert.equal(r.stdout, '', 'it loaded something before refusing');
});

test('CONTROL, and the remedy run as printed — without the option, the same run passes the check and stops on the empty export instead', (t) => {
  if (needDb(t)) return;
  const r = load(null);
  assert.ok(!r.stderr.includes('refusing to load'), r.stderr);
  assert.notEqual(r.status, 0, 'an empty export loaded');
});
