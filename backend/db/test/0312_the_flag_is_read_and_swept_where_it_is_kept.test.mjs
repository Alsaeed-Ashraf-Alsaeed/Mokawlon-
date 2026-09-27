// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0312_the_flag_is_read_and_swept_where_it_is_kept.sql`: the reporting login
// reads every column of `requests` but the ones hidden on purpose (the set, written out); the repair
// sweep puts back a lapsed suspension's hidden project and directory row; its grants survive the
// replace; and the suspension test that reads the clock is labelled STABLE in both forms.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Written out, and declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = '+966552312001';

let db, worker;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
  await worker.connect();
});
after(async () => { await db?.end(); await worker?.end(); });

test('THE REPORTING LOGIN reads every column of `requests` but the ones hidden on purpose — the set written out, so a new column cannot drop out of reporting silently', async () => {
  // 0040's app_hide_cols: free text that held phone numbers and national-ID-shaped values.
  const HIDDEN = ['location_raw'];
  const { rows } = await db.query(
    `SELECT attname,
            has_column_privilege('mokawlon_ro', 'requests', attname, 'SELECT') AS readable
       FROM pg_attribute WHERE attrelid = 'requests'::regclass AND attnum > 0 AND NOT attisdropped
      ORDER BY attname`);
  assert.ok(rows.length > 30, `CONTROL: the query saw the table's columns (${rows.length})`);
  assert.ok(rows.some((r) => r.attname === 'details' && r.readable), 'CONTROL: a readable column reads as readable');
  assert.deepEqual(rows.filter((r) => !r.readable).map((r) => r.attname), HIDDEN);
});

test("THE REPAIR SWEEP puts back a lapsed suspension's hidden project and directory row — the two tables it did not know", async () => {
  await db.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
  const id = (await db.query(`INSERT INTO accounts (phone, name, slug) VALUES ($1, 'عميل', 'acc-0312') RETURNING id`, [PHONE])).rows[0].id;
  try {
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    const project = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1, 'r-0312', 'عظم فيلا', 'open', now()) RETURNING id`, [id])).rows[0].id;
    const flags = async () => (await db.query(
      `SELECT (SELECT owner_visible FROM requests WHERE id = $2) AS project,
              (SELECT owner_visible FROM contractor_profiles WHERE account_id = $1) AS profile`, [id, project])).rows[0];
    await db.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 second',
                           suspension_reason = 'تجربة' WHERE id = $1`, [id]);
    assert.deepEqual(await flags(), { project: false, profile: false }, 'CONTROL: hidden while suspended');
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(await flags(), { project: false, profile: false }, 'CONTROL: the clock alone changes nothing stored');
    const { rows: [s] } = await worker.query('SELECT owner_visibility_sweep() AS changed');
    assert.equal(s.changed, 2, 'the sweep wrote a different number of rows than the two it hid');
    assert.deepEqual(await flags(), { project: true, profile: true });
    assert.equal((await worker.query('SELECT owner_visibility_sweep() AS changed')).rows[0].changed, 0, 'a second run changes nothing');
  } finally {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query('DELETE FROM accounts WHERE id = $1', [id]);
    await db.query('COMMIT');
  }
});

test("the sweep's grants survive the replace: the worker's alone, as 0206 and 0258 wrote them", async () => {
  const { rows: [f] } = await db.query(
    `SELECT proacl::text AS acl,
            has_function_privilege('mokawlon_app', 'owner_visibility_sweep(int)', 'EXECUTE') AS app,
            has_function_privilege('mokawlon_ro', 'owner_visibility_sweep(int)', 'EXECUTE') AS ro
       FROM pg_proc WHERE proname = 'owner_visibility_sweep'`);
  assert.equal(f.acl, '{mokawlon_owner=X/mokawlon_owner,mokawlon_worker=X/mokawlon_owner}');
  assert.deepEqual([f.app, f.ro], [false, false]);
});

test('the suspension test that reads the clock says so: STABLE in both forms, never IMMUTABLE', async () => {
  const { rows } = await db.query(
    `SELECT pg_get_function_identity_arguments(oid) AS args, provolatile::text AS v
       FROM pg_proc WHERE proname = 'account_is_suspended' ORDER BY 1`);
  assert.deepEqual(rows, [
    { args: 'a accounts', v: 's' },
    { args: 'susp_at timestamp with time zone, susp_until timestamp with time zone', v: 's' },
  ]);
});
