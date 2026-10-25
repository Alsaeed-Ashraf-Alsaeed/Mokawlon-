// منصة مقاولون — 0336: a photo a replace keeps in an ideabook keeps its row.
//
// N3 now moves a kept photo to its new ordinal in place rather than deleting and re-inserting it (core's
// putIdeabook; what a replace keeps is held over HTTP in backend/api/test/social.db.test.ts). This file holds the
// database's half: the key those rows move under is deferrable and immediate by default, so every statement still
// checks it; a transaction that asks may pass two rows through one ordinal; and a collision still standing when it
// asks for the check again is refused there.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt; contractor-geo.db.test.ts uses it too, in the API's suite, which runs after this one.
const PHONE = '+966590008013';
const URL = (n) => `https://files.mokawlon.com/public/images/k336-${n}.webp`;

let db, book;
async function forget() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await forget();
  const me = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [PHONE, 'دفتر'])).rows[0].id;
  book = (await db.query("INSERT INTO ideabooks (account_id, title) VALUES ($1, 'مطبخ') RETURNING id", [me])).rows[0].id;
  for (const n of [1, 2, 3]) {
    await db.query('INSERT INTO ideabook_items (book_id, ordinal, image_url) VALUES ($1, $2, $3)', [book, n, URL(n)]);
  }
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

const order = async () => (await db.query('SELECT image_url FROM ideabook_items WHERE book_id = $1 ORDER BY ordinal', [book])).rows.map((r) => r.image_url.slice(-11));
const refusal = async (p) => { try { await p; return null; } catch (e) { return { code: e.code, constraint: e.constraint }; } };

describe('0336 a kept photo moves to its new ordinal in place', () => {
  test('the key is deferrable and immediate by default', async () => {
    const { rows: [k] } = await db.query(
      "SELECT condeferrable, condeferred, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'ideabook_items_pkey'");
    assert.deepEqual(k, { condeferrable: true, condeferred: false, def: 'PRIMARY KEY (book_id, ordinal) DEFERRABLE' });
  });

  test('a statement that puts two rows on one ordinal is refused at that statement, as before', async () => {
    assert.deepEqual(await refusal(db.query('UPDATE ideabook_items SET ordinal = 2 WHERE book_id = $1 AND image_url = $2', [book, URL(1)])),
      { code: '23505', constraint: 'ideabook_items_pkey' });
    assert.deepEqual(await order(), ['k336-1.webp', 'k336-2.webp', 'k336-3.webp']);
  });

  test('a transaction that defers it passes two rows through one ordinal, and the order it leaves is the order kept', async () => {
    await db.query('BEGIN');
    try {
      await db.query('SET CONSTRAINTS ideabook_items_pkey DEFERRED');
      await db.query('UPDATE ideabook_items SET ordinal = 3 WHERE book_id = $1 AND image_url = $2', [book, URL(1)]);
      await db.query('UPDATE ideabook_items SET ordinal = 1 WHERE book_id = $1 AND image_url = $2', [book, URL(3)]);
      await db.query('SET CONSTRAINTS ideabook_items_pkey IMMEDIATE');
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.deepEqual(await order(), ['k336-3.webp', 'k336-2.webp', 'k336-1.webp']);
  });

  test('a collision still standing when the check is asked for again is refused there', async () => {
    await db.query('BEGIN');
    try {
      await db.query('SET CONSTRAINTS ideabook_items_pkey DEFERRED');
      await db.query('UPDATE ideabook_items SET ordinal = 2 WHERE book_id = $1 AND image_url = $2', [book, URL(1)]);
      assert.deepEqual(await refusal(db.query('SET CONSTRAINTS ideabook_items_pkey IMMEDIATE')), { code: '23505', constraint: 'ideabook_items_pkey' });
    } finally { await db.query('ROLLBACK'); }
    assert.deepEqual(await order(), ['k336-3.webp', 'k336-2.webp', 'k336-1.webp']);
  });
});
