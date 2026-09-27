// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0309_a_project_carries_its_customers_visibility.sql`.
//
// A WRITTEN CACHE of "the customer is neither deleted nor suspended", so every path that changes
// the answer is driven here, and what an anonymous reader of the board sees — the project on
// `request_board`, and its trade and photo rows, whose policies re-enter the project's — is
// asserted to follow it: suspend, lift, an end date passing and the sweep running, delete, a
// project created by a customer already suspended, and a project moved to another customer. The
// backfill is replayed from the migration's own text against a stale row.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Written out, and declared in backend/etl/fixtures/known-numbers.txt.
const PHONES = ['+966552309001', '+966552309002', '+966552309003', '+966552309004',
  '+966552309005', '+966552309006', '+966552309007', '+966552309008', '+966552309009',
  '+966552309010'];

let db, app, worker, trade;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
  await app.connect(); await worker.connect();
  trade = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { await db?.end(); await app?.end(); await worker?.end(); });

let accounts = 0, projects = 0;
const account = async () => {
  const i = accounts++;
  assert.ok(i < PHONES.length, 'more accounts than declared numbers');
  return (await db.query(`INSERT INTO accounts (phone, name, slug) VALUES ($1, 'عميل', $2) RETURNING id`,
    [PHONES[i], `acc-0309-${i}`])).rows[0].id;
};
/** An open project on the board, with one trade row and one photo row. */
const project = async (customer) => {
  const i = projects++;
  const id = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at)
     VALUES ($1, $2, 'عظم فيلا', 'open', now()) RETURNING id`, [customer, `r-0309-${i}`])).rows[0].id;
  await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1)', [id, trade]);
  await db.query(`INSERT INTO request_photos (request_id, kind, ordinal, url)
                  VALUES ($1, 'site', 1, 'https://files.mokawlon.com/public/images/x.webp')`, [id]);
  return id;
};
const flag = async (id) => (await db.query('SELECT owner_visible AS v FROM requests WHERE id = $1', [id])).rows[0]?.v;

/** What the API's login reads, as [who] (a guest when null): the board row, its trades, its photos. */
const seen = async (id, who = null) => {
  await app.query('BEGIN');
  try {
    assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
    if (who) await app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    const count = async (sql) => (await app.query(sql, [id])).rowCount;
    return {
      board: await count('SELECT 1 FROM request_board WHERE id = $1'),
      row: await count('SELECT 1 FROM requests WHERE id = $1'),
      trades: await count('SELECT 1 FROM request_trades WHERE request_id = $1'),
      photos: await count('SELECT 1 FROM request_photos WHERE request_id = $1'),
    };
  } finally { await app.query('ROLLBACK'); }
};
const ALL = { board: 1, row: 1, trades: 1, photos: 1 };
const NONE = { board: 0, row: 0, trades: 0, photos: 0 };

test("a live customer's open project is on the board — stored, and read with its trades and photos", async () => {
  const id = await project(await account());
  assert.equal(await flag(id), true);
  assert.deepEqual(await seen(id), ALL);
});

test('suspending the customer hides the project and its children from everyone else; the customer still reads their own; lifting shows it again', async () => {
  const customer = await account();
  const id = await project(customer);
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [customer]);
  assert.equal(await flag(id), false);
  assert.deepEqual(await seen(id), NONE);
  const own = await seen(id, customer);
  assert.deepEqual([own.row, own.trades, own.photos], [1, 1, 1], 'the owner arm is not the flag\'s');
  await db.query('UPDATE accounts SET suspended_at = NULL, suspension_reason = NULL WHERE id = $1', [customer]);
  assert.equal(await flag(id), true);
  assert.deepEqual(await seen(id), ALL);
});

test('an end date passing and the sweep running shows it again', async () => {
  const customer = await account();
  const id = await project(customer);
  await db.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 second',
                         suspension_reason = 'تجربة' WHERE id = $1`, [customer]);
  assert.equal(await flag(id), false, 'CONTROL: hidden while suspended');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await flag(id), false, 'CONTROL: the clock alone changes nothing stored');
  assert.deepEqual(await seen(id), NONE, 'and so the board still hides it until the sweep — the declared behaviour');
  assert.equal((await worker.query('SELECT suspension_end_sweep() AS v')).rows[0].v, 1);
  assert.equal(await flag(id), true);
  assert.deepEqual(await seen(id), ALL);
});

test('deleting the account through the door clears the flag', async () => {
  const customer = await account();
  const id = await project(customer);
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id', $1, true)", [customer]);
  await db.query('SELECT account_delete($1)', [customer]);
  await db.query('COMMIT');
  assert.equal(await flag(id), false);
  assert.equal((await seen(id)).board, 0);
});

test('a project created by a customer already suspended is hidden from its first row', async () => {
  const customer = await account();
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [customer]);
  const id = await project(customer);
  assert.equal(await flag(id), false);
  assert.deepEqual(await seen(id), NONE);
});

test("a project moved to another customer takes the new customer's answer, in both directions", async () => {
  const live = await account(), suspended = await account();
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [suspended]);
  const id = await project(live);
  await db.query('UPDATE requests SET customer_id = $1 WHERE id = $2', [suspended, id]);
  assert.equal(await flag(id), false);
  await db.query('UPDATE requests SET customer_id = $1 WHERE id = $2', [live, id]);
  assert.equal(await flag(id), true);
});

test('no login can write the flag — read from the catalogue for every login, and refused when the app tries', async () => {
  const { rows } = await db.query(
    `SELECT r AS login, p AS privilege FROM unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) r,
            unnest(ARRAY['INSERT', 'UPDATE']) p
      WHERE has_column_privilege(r, 'requests', 'owner_visible', p)`);
  assert.deepEqual(rows, []);
  // The control: the same query names a privilege a login does hold, so an empty answer is not the
  // query matching nothing.
  const { rows: [held] } = await db.query(
    "SELECT has_column_privilege('mokawlon_app', 'requests', 'details', 'UPDATE') AS v");
  assert.equal(held.v, true);
  const customer = await account();
  const id = await project(customer);
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [customer]);
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [customer]);
    await assert.rejects(app.query('UPDATE requests SET owner_visible = true WHERE id = $1', [id]),
      (e) => e.code === '42501', 'the customer put their own project back on the board');
  } finally { await app.query('ROLLBACK'); }
  assert.equal(await flag(id), false);
});

test('the board policy reads the flag, not the function, as written', async () => {
  const { rows: [p] } = await db.query(
    "SELECT pg_get_expr(polqual, polrelid) AS q FROM pg_policy WHERE polname = 'requests_board'");
  assert.equal(p.q, "(((status <> ALL (ARRAY['pending'::request_status, 'rejected'::request_status])) AND owner_visible) "
    + 'OR (customer_id = app_account_id()) OR app_is_moderator())');
});

test("THE BACKFILL, replayed from the migration's own text, writes what the accounts say onto a stale row — and leaves a live customer's rows alone", async () => {
  const sql = readFileSync(new URL('../migrations/0309_a_project_carries_its_customers_visibility.sql', import.meta.url), 'utf8');
  const backfill = sql.match(/^UPDATE requests r[\s\S]*?;$/m)?.[0];
  assert.ok(backfill, 'the backfill statement was not found in the migration');
  const live = await account(), suspended = await account();
  const kept = await project(live), stale = await project(suspended);
  await db.query('BEGIN');
  try {
    // A database from before 0309: the default said visible, and nothing had written it since.
    await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [suspended]);
    await db.query('UPDATE requests SET owner_visible = true WHERE id = $1', [stale]);
    assert.equal(await flag(stale), true, 'CONTROL: the row is stale before the replay');
    const { rows: [before] } = await db.query('SELECT updated_at FROM requests WHERE id = $1', [kept]);
    await db.query(backfill);
    assert.equal(await flag(stale), false);
    assert.equal(await flag(kept), true);
    const { rows: [after] } = await db.query('SELECT updated_at FROM requests WHERE id = $1', [kept]);
    assert.deepEqual(after, before, 'a live customer\'s project was rewritten by the backfill');
  } finally { await db.query('ROLLBACK'); }
});
