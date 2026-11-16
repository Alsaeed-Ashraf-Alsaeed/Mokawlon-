// منصة مقاولون — 0468, «محجوز» on or off tells the advert's contacts and savers (the owner, 16 Nov 2026: «tell everyone about
// everything»). The door's own statement (G9: a plain UPDATE of deal_status, by the owner on the app role, never ETL), then the
// receivers' inboxes.
//
//   R  reserved: one «أصبح الإعلان محجوزًا» to each contact and each saver (one to someone who is both), opening the advert,
//      the owner as actor; the owner is told nothing; a stranger nothing.
//   A  available again: one «لم يعد الإعلان محجوزًا».
//   C  reserved, then closed (sold): nothing from this (the close tells the contacts on its own path).
//   L  a listing the same.
//   E  the loader's history (ETL) tells nobody.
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
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_reserved_advert_tells_its_contacts_and_savers.sql'));
const TAG = `q468-${process.pid}-`;
let db, app, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** Several statements in ONE loading transaction (an advert and its photos are checked together at commit). */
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
    `DELETE FROM advert_contacts WHERE owner_id IN (${mine})`,
    `DELETE FROM saved_properties WHERE account_id IN (${mine})`,
    `DELETE FROM saved_listings WHERE account_id IN (${mine})`,
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
/** A live property of `owner` (0454's test's way: three photos, licence current, approved). */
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
/** A live goods listing of `owner` (0454's test's way). */
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  return inEtlAll([
    [`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
      VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `${TAG}${tag}`, title]],
    [`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q468-' || $2 || '.webp')`, (id) => [id, tag]],
    [`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, (id) => [id]],
  ]);
}
const flag = (owner, table, id, deal) => asApp(owner,
  `UPDATE ${table} SET deal_status = $2::${table === 'properties' ? 'property' : 'listing'}_deal_status WHERE id = $1 AND owner_id = app_account_id()`, [id, deal]);
const inbox = async (who) => (await db.query(
  'SELECT title, target_type::text AS t, target_id::text AS id, actor_id::text AS actor FROM notifications WHERE account_id = $1 ORDER BY created_at', [who])).rows;

let O, K, S, B, X;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  O = await mk('المعلن'); K = await mk('تواصل معه'); S = await mk('حفظه'); B = await mk('تواصل وحفظ'); X = await mk('غريب');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

describe('R, A and C: a property', () => {
  test('reserved tells each contact and saver once, the owner nothing; available again tells them; reserved then sold tells nothing more', async () => {
    const p = await property(O, 'شقة للبيع في النرجس');
    await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', $1, $2, $3), ('property', $1, $2, $4)", [p, O, K, B]);
    await inEtl('INSERT INTO saved_properties (account_id, property_id) VALUES ($1, $2), ($3, $2)', [S, p, B]);
    await flag(O, 'properties', p, 'reserved');
    for (const who of [K, S, B]) {
      assert.deepEqual(await inbox(who), [{ title: 'أصبح الإعلان محجوزًا', t: 'property', id: p, actor: O }], 'one each, opening the advert');
    }
    assert.deepEqual(await inbox(O), [], 'the owner is told nothing');
    assert.deepEqual(await inbox(X), [], 'a stranger nothing');
    await flag(O, 'properties', p, 'available');
    assert.deepEqual((await inbox(K)).map((r) => r.title), ['أصبح الإعلان محجوزًا', 'لم يعد الإعلان محجوزًا']);
    await flag(O, 'properties', p, 'reserved');
    await flag(O, 'properties', p, 'closed');
    // Only this file's two titles: the close itself now tells the savers too, on 0471's path («إعلان محفوظ لم يعد متاحًا»).
    const ours = new Set(['أصبح الإعلان محجوزًا', 'لم يعد الإعلان محجوزًا']);
    assert.deepEqual((await inbox(S)).map((r) => r.title).filter((t) => ours.has(t)), ['أصبح الإعلان محجوزًا', 'لم يعد الإعلان محجوزًا', 'أصبح الإعلان محجوزًا'],
      'reserved then sold: nothing from this trigger for the close');
  });
});

describe('L: a listing', () => {
  test('reserved tells its saver', async () => {
    const l = await listing(O, 'أسمنت مقاوم للرطوبة');
    await inEtl('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1, $2)', [X, l]);
    await flag(O, 'listings', l, 'reserved');
    assert.deepEqual(await inbox(X), [{ title: 'أصبح الإعلان محجوزًا', t: 'listing', id: l, actor: O }]);
  });
});

describe('E: the loader\'s history', () => {
  test('a reserve loaded in ETL mode tells nobody', async () => {
    const p = await property(O, 'فيلا للتجربة');
    const y = await mk('حفظ قديم');
    await inEtl('INSERT INTO saved_properties (account_id, property_id) VALUES ($1, $2)', [y, p]);
    await inEtl("UPDATE properties SET deal_status = 'reserved' WHERE id = $1", [p]);
    assert.deepEqual(await inbox(y), []);
  });
});
