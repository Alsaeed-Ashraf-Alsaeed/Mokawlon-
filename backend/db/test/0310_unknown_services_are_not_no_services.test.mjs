// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0310_unknown_services_are_not_no_services.sql`, the catalogue half. What
// the mark DOES is driven where it is read and written: the board's trades clause and the
// customer's edit in backend/api's request-board-filters.db.test.ts, the loader's mark in
// backend/etl's load-values.test.mjs. Here: who may write it, and that the board view grew by one
// column without losing what a replace resets.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

let db;
before(async () => { db = new pg.Client({ connectionString: databaseUrl() }); await db.connect(); });
after(async () => { await db?.end(); });

test('the mark: not null, false unless the loader says otherwise', async () => {
  const { rows: [c] } = await db.query(
    `SELECT is_nullable, column_default FROM information_schema.columns
      WHERE table_name = 'requests' AND column_name = 'services_unmapped'`);
  assert.deepEqual(c, { is_nullable: 'NO', column_default: 'false' });
});

test('who may write it, read from the catalogue for every login: the app may UPDATE it (the edit clears it) and nothing else', async () => {
  const { rows } = await db.query(
    `SELECT r || ' ' || p AS held FROM unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) r,
            unnest(ARRAY['INSERT', 'UPDATE']) p
      WHERE has_column_privilege(r, 'requests', 'services_unmapped', p) ORDER BY 1`);
  assert.deepEqual(rows.map((x) => x.held), ['mokawlon_app UPDATE'], 'a project born marked, or a mark written by another login');
  // The lock around it is unchanged: the column beside it that the app must not write is still shut.
  const { rows: [shut] } = await db.query(
    "SELECT has_column_privilege('mokawlon_app', 'requests', 'status', 'UPDATE') AS v");
  assert.equal(shut.v, false, 'the grant reopened a locked column — was app_lock_cols run again?');
});

test('the board carries it AFTER every column it had before, still security_invoker, still readable by the app and analytics', async () => {
  // Appended, not inserted: a replace may only add columns at the end. It was the last until 0318
  // appended the poster's first name after it, so the claim is the order, not the position.
  const { rows: cols } = await db.query(
    `SELECT attname FROM pg_attribute WHERE attrelid = 'request_board'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`);
  const names = cols.map((c) => c.attname);
  assert.equal(names.indexOf('services_unmapped'), names.indexOf('views') + 1,
    `services_unmapped does not follow views, the last column before 0310: ${names.join(', ')}`);
  const { rows: [opts] } = await db.query("SELECT reloptions FROM pg_class WHERE relname = 'request_board'");
  assert.deepEqual(opts.reloptions, ['security_invoker=true'], 'the replace reset the option: the board would read as its owner');
  const { rows: [g] } = await db.query(
    `SELECT has_table_privilege('mokawlon_app', 'request_board', 'SELECT') AS app,
            has_table_privilege('mokawlon_ro', 'request_board', 'SELECT') AS ro,
            has_column_privilege('mokawlon_ro', 'requests', 'services_unmapped', 'SELECT') AS ro_mark`);
  // A grant on the view is not a read of it: a security_invoker view reads the base columns as the
  // caller, so the analytics login needs the new column too (0305's test is the behavioural half).
  assert.deepEqual(g, { app: true, ro: true, ro_mark: true });
});
