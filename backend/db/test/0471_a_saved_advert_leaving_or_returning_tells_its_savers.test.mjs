// منصة مقاولون — 0471, a saved property or listing leaving the board, or coming back, tells its savers (the owner, 16 Nov 2026:
// «tell everyone about evevrything», savers included). Writes as the doors make them (the owner on the app role, never ETL),
// the savers' inboxes read.
//
//   P  paused: «إعلان محفوظ لم يعد متاحًا» to each saver, the advert as target, no actor; unpaused: «عاد إعلان محفوظ متاحًا».
//   Q  a pause and an unpause again within the quarter hour tell nothing more.
//   S  sold (closed): the savers are told; «محجوز» (still on the board) is 0468's, not this.
//   N  the owner and a stranger are told nothing; a write that keeps it on the board tells nobody.
//   L  a listing the same; E  the loader's history tells nobody.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_saved_advert_leaving_or_returning_tells_its_savers.sql'));
const TAG = `q471-${process.pid}-`;
let db, app, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const inEtlAll = async (steps) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    let first;
    for (const [sql, params] of steps) { const r = await db.query(sql, typeof params === 'function' ? params(first) : params); first ??= r.rows[0]?.id; }
    await db.query('COMMIT'); return first;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM saved_properties WHERE account_id IN (${mine})`,
    `DELETE FROM saved_listings WHERE account_id IN (${mine})`,
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
async function property(owner, title) {
  const c = await city();
  return inEtlAll([
    [`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
      VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
      RETURNING id`, [owner, `${TAG}${++n}`, title, c]],
    [`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, (id) => [id]],
    [`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, (id) => [id]],
  ]);
}
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  return inEtlAll([
    [`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
      VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `${TAG}${tag}`, title]],
    [`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q471-' || $2 || '.webp')`, (id) => [id, tag]],
    [`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, (id) => [id]],
  ]);
}
const write = (owner, table, id, set) => asApp(owner, `UPDATE ${table} SET ${set} WHERE id = $1 AND owner_id = app_account_id()`, [id]);
const inbox = async (who) => (await db.query(
  'SELECT title, target_type::text AS t, target_id::text AS id, actor_id FROM notifications WHERE account_id = $1 ORDER BY created_at', [who])).rows;

let O, S1, S2, X;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  O = await mk('المعلن 471'); S1 = await mk('حافظ أول'); S2 = await mk('حافظ ثان'); X = await mk('غريب');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

describe('a property', () => {
  test('P, Q and N: paused tells each saver, unpaused tells them it is back; again within the quarter hour, nothing more', async () => {
    const p = await property(O, 'شقة في الملقا');
    await inEtl('INSERT INTO saved_properties (account_id, property_id) VALUES ($1, $3), ($2, $3)', [S1, S2, p]);
    // (An edit of its content sends it back to review, off the board: that IS news to a saver, and is told.)
    await write(O, 'properties', p, "deal_status = 'available', is_active = true");
    assert.deepEqual(await inbox(S1), [], 'N: a write that keeps it on the board tells nobody');
    await write(O, 'properties', p, 'is_active = false');
    for (const s of [S1, S2]) assert.deepEqual(await inbox(s), [{ title: 'إعلان محفوظ لم يعد متاحًا', t: 'property', id: p, actor_id: null }]);
    await write(O, 'properties', p, 'is_active = true');
    assert.deepEqual((await inbox(S1)).map((r) => r.title), ['إعلان محفوظ لم يعد متاحًا', 'عاد إعلان محفوظ متاحًا']);
    await write(O, 'properties', p, 'is_active = false');
    await write(O, 'properties', p, 'is_active = true');
    assert.equal((await inbox(S1)).length, 2, 'Q: the quarter hour holds');
    for (const who of [O, X]) assert.deepEqual(await inbox(who), [], 'N: the owner and a stranger');
  });

  test('S: sold tells the savers; reserved (still on the board) is not this', async () => {
    const p = await property(O, 'فيلا في حطين');
    await inEtl('INSERT INTO saved_properties (account_id, property_id) VALUES ($1, $2)', [X, p]);
    await write(O, 'properties', p, "deal_status = 'reserved'");
    assert.deepEqual((await inbox(X)).map((r) => r.title).filter((t) => t.includes('محفوظ')), [], 'reserved: none of 0471');
    await write(O, 'properties', p, "deal_status = 'closed'");
    assert.ok((await inbox(X)).some((r) => r.title === 'إعلان محفوظ لم يعد متاحًا' && r.id === p), 'sold: told');
  });
});

describe('L and E', () => {
  test('a listing paused tells its saver', async () => {
    const l = await listing(O, 'حديد تسليح');
    const s = await mk('حافظ سلعة');
    await inEtl('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1, $2)', [s, l]);
    await write(O, 'listings', l, 'is_active = false');
    assert.deepEqual(await inbox(s), [{ title: 'إعلان محفوظ لم يعد متاحًا', t: 'listing', id: l, actor_id: null }]);
  });

  test('a pause the loader writes tells nobody', async () => {
    const p = await property(O, 'أرض للبيع');
    const s = await mk('حافظ قديم');
    await inEtl('INSERT INTO saved_properties (account_id, property_id) VALUES ($1, $2)', [s, p]);
    await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [p]);
    assert.deepEqual(await inbox(s), []);
  });
});
