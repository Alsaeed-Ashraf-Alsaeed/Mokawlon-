// منصة مقاولون — `npm run migrate` refuses to migrate with standard_conforming_strings off (the review of N1, F2). A
// migration parses its string constants under the migrating session's settings and stores what it parsed — a view's
// constants, a CHECK, a DEFAULT, a generated column, an index expression, a policy — so with the setting off '\d' is
// stored as 'd', and nothing errors. sql/preflight.mjs runs core's check first.
//
// Run as a process, as an operator runs it, the setting turned by the connection string for that one session. With
// it off, `npm run migrate` stops at the preflight: node-pg-migrate never starts, so this database, fully migrated
// already, is not touched. The CONTROL is the printed remedy run as printed — the option removed — on the preflight
// alone, which writes nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { databaseUrl } from './database-url.mjs';

const DB = fileURLToPath(new URL('..', import.meta.url));
const withOff = (url) => `${url}${url.includes('?') ? '&' : '?'}options=${encodeURIComponent('-c standard_conforming_strings=off')}`;
const run = (cmd, args, url) => spawnSync(cmd, args, {
  cwd: DB, env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8', timeout: 120_000,
});

test('the migrate script runs the preflight first, and nothing after it unless it passes', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.match(scripts.migrate, /^node sql\/preflight\.mjs && node-pg-migrate up /);
});

test('with the setting off, npm run migrate refuses before node-pg-migrate starts, its remedy the connection\'s own', () => {
  const url = databaseUrl();
  const r = run('npm', ['run', '--silent', 'migrate'], withOff(url));
  assert.notEqual(r.status, 0, 'it migrated with the setting off');
  assert.match(r.stderr, /refusing to migrate: standard_conforming_strings is 'off'/);
  assert.ok(r.stderr.includes("remove standard_conforming_strings from DATABASE_URL's options and from PGOPTIONS"), r.stderr);
  assert.ok(!r.stderr.includes('ALTER ROLE'), 'it prints a role remedy, which this cause outranks');
  // node-pg-migrate prints "No migrations to run!" on a database migrated already, and "Migrating files" otherwise.
  assert.ok(!/No migrations to run|Migrating files/.test(r.stdout + r.stderr), `node-pg-migrate ran: ${r.stdout}`);
});

test('CONTROL, and the remedy run as printed — without the option, the preflight passes', () => {
  const r = run(process.execPath, ['sql/preflight.mjs'], databaseUrl());
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
});
