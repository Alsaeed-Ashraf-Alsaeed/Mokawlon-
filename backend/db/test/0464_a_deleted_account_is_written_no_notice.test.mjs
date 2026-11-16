// منصة مقاولون — 0464, a deleted account is written no notice, by any writer (the owner, 16 Nov 2026: deleted accounts get no
// notice; AGENTS.md: «an account that is deleted (nobody reads it)»). The end-to-end check of the same day found sixteen writers
// with no filter (.git/mokawlon-2a/e2e-notify/server-actions.md 3c-3); one guard on the table now answers for all of them.
//
//   D  a deleted account: a notice written the way production writes one (not ETL) leaves no row, no outbox event — so no push —
//      and the write that carried it still goes through, one row or many in one statement. The guard is on the table, so it
//      answers for every writer alike.
//   L  the CONTROL: the same writes to a living account are written and evented, so the guard is what made D empty.
//   E  the loader's history: in ETL mode a deleted account's old notice is still loaded as it was.
//   M  the guard: a BEFORE INSERT row trigger, its function a definer with the fixed search_path, executable by no app role.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_deleted_account_is_written_no_notice.sql'));

const TAG = `q464-${process.pid}-`;
let db, n = 0;
const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inRole = async (role, sql, params = [], who = '') => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true)", [role, who]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM sessions WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inRole('etl', sql);
}
const person = async (name) =>
  (await inRole('etl', 'INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
const gone = async (who) => {
  await inRole('user', 'SELECT account_delete($1)', [who], who);
  assert.equal((await db.query('SELECT deleted_at IS NOT NULL AS g FROM accounts WHERE id = $1', [who])).rows[0].g, true, 'CONTROL: it left');
};
/** A notice as a door writes one: a plain INSERT outside ETL mode (the owner login, which every definer runs as). */
const tell = (who, title) => inRole('user',
  "INSERT INTO notifications (account_id, type, title, body, opens, by_system) VALUES ($1, 'system', $2, 'نص', 'account', true) RETURNING id",
  [who, title]);
const rows = async (who) => (await db.query('SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at', [who])).rows.map((r) => r.title);
const events = async (who) => (await db.query(
  "SELECT count(*)::int AS c FROM outbox WHERE event_type = 'notification.created' AND payload->>'account' = $1", [who])).rows[0].c;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL);
  await cleanup();
});
after(async () => { await cleanup(); await db.end(); });

describe('D and L: a deleted account is written nothing; the living still are', () => {
  test('a notice to a deleted account leaves no row and no event, and its write goes through; the living CONTROL is written', async () => {
    const left = await person('غادر'), here = await person('باق');
    await gone(left);
    const before = await events(left);
    const r = await tell(left, 'إلى من غادر');
    assert.equal(r.rowCount, 0, 'the INSERT itself succeeded and returned no row');
    assert.deepEqual(await rows(left), [], 'no row');
    assert.equal(await events(left), before, 'no outbox event, so no push');

    const c = await tell(here, 'إلى الباقي');
    assert.equal(c.rowCount, 1, 'CONTROL: the living are written');
    assert.deepEqual(await rows(here), ['إلى الباقي']);
    assert.equal(await events(here), 1, 'CONTROL: and evented');
  });

  test('a writer that inserts many at once (INSERT … SELECT) writes the living and skips the deleted, in one statement', async () => {
    const a = await person('أ'), b = await person('ب');
    await gone(b);
    const r = await inRole('user',
      "INSERT INTO notifications (account_id, type, title, body, opens, by_system) SELECT x, 'system', 'دفعة', 'نص', 'account', true FROM unnest($1::uuid[]) x",
      [[a, b]]);
    assert.equal(r.rowCount, 1);
    assert.deepEqual(await rows(a), ['دفعة']);
    assert.deepEqual(await rows(b), []);
  });
});

describe('E: the history the loader writes is kept', () => {
  test('in ETL mode a deleted account\'s old notice is loaded as it was', async () => {
    const left = await person('غادر قديما');
    await gone(left);
    await inRole('etl',
      "INSERT INTO notifications (account_id, type, title, body, opens, by_system) VALUES ($1, 'system', 'من الأرشيف', 'نص', 'account', true)",
      [left]);
    assert.deepEqual(await rows(left), ['من الأرشيف']);
  });
});

describe('M: the guard', () => {
  test('a BEFORE INSERT row trigger on notifications; a definer with the fixed search_path; no app role may call it', async () => {
    const t = (await db.query(`SELECT tgtype, tgenabled FROM pg_trigger WHERE tgname = 'notifications_skip_deleted'
      AND tgrelid = 'notifications'::regclass`)).rows;
    assert.equal(t.length, 1);
    // tgtype bits: 1 = ROW, 2 = BEFORE, 4 = INSERT.
    assert.equal(t[0].tgtype & 7, 7);
    assert.equal(t[0].tgenabled, 'O');
    const f = (await db.query(`SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'trg_notifications_skip_deleted'`)).rows[0];
    assert.equal(f.prosecdef, true);
    assert.deepEqual(f.proconfig, ['search_path=public']);
    for (const role of ['public', 'mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      const can = (await db.query(`SELECT has_function_privilege($1, 'trg_notifications_skip_deleted()', 'EXECUTE') AS c`,
        [role === 'public' ? 'mokawlon_ro' : role])).rows[0].c;
      assert.equal(can, false, role);
    }
  });
});
