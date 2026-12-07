// منصة مقاولون — 0552 (goods PT1e): a good sold in parts keeps an open chat with each buyer who took a part (goods partial plan §2.5).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The deals a part take will write (two confirmed deals on one good, neither put back on sale since) cannot be made by any door yet:
// they are planted, as the loader writes, and every move that follows is production's (conversation_open on the app role; the owner's
// plain UPDATE of deal_status, G9; the COMMIT-time sync it wakes).
//
//   M  marked at the sale: every buyer with such a deal 'agreed' and not told; a buyer whose deal was put back on sale, one who was
//      refused, and one with no deal 'readOnly' and told «تم إغلاق الإعلان».
//   R  put back on sale, then sold by hand: every chat opens and is told; then none is agreed (the trigger stamped both deals).
//   B  born closed: chats opened after the sale are 'agreed' for each buyer with such a deal, 'readOnly' for the rest.
//   P  CONTROL a property keeps ONE pair, the latest confirmed deal: the earlier one reads only.
//   G  both functions stay the owner's alone.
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
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_good_sold_in_parts_keeps_a_chat_with_each_buyer.sql'));
const TAG = `qpt1e-${process.pid}-`;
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
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine}))`,
    `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;

/** A live good of `owner`, for sale, approved. */
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  return inEtlAll([
    [`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active, quantity)
      VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true, 500) RETURNING id`, [owner, `${TAG}${tag}`, title]],
    [`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/qpt1e-' || $2 || '.webp')`, (id) => [id, tag]],
    [`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, (id) => [id]],
  ]);
}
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
/** What a part take will write: a deal of `taker` on the good, in `state`; `reopened` = the good was put back on sale since. */
const goodDeal = (ad, owner, taker, state, { reopened = false, ago = 0 } = {}) => inEtl(
  `INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, proposed_at, answered_at, reopened_at)
   VALUES ($1, $2, $3, 'أسمنت', $4::property_deal_state, now() - make_interval(hours => $5 + 1), now() - make_interval(hours => $5),
           CASE WHEN $6 THEN now() END)`, [ad, owner, taker, state, ago, reopened]);
const propertyDeal = (ad, owner, taker, ago) => inEtl(
  `INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, proposed_at, answered_at)
   VALUES ($1, $2, $3, 'شقة', 'confirmed', now() - make_interval(hours => $4 + 1), now() - make_interval(hours => $4))`, [ad, owner, taker, ago]);
/** `who` opens the chat about the advert, as the app does. */
const chat = async (kind, ad, owner, who) => (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
/** G9: the owner's plain UPDATE on the app role. */
const flag = (owner, table, id, deal) => asApp(owner,
  `UPDATE ${table} SET deal_status = $2::${table === 'properties' ? 'property' : 'listing'}_deal_status WHERE id = $1 AND owner_id = app_account_id()`, [id, deal]);
const marks = async (threads) => {
  const out = {};
  for (const [k, id] of Object.entries(threads)) out[k] = (await db.query('SELECT closed_as FROM conversations WHERE id = $1', [id])).rows[0].closed_as;
  return out;
};
/** How many notices titled `title` each person was sent about their chat. */
const toldOf = async (threads, people, title) => {
  const out = {};
  for (const [k, id] of Object.entries(threads)) {
    out[k] = Number((await db.query('SELECT count(*) AS c FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = $3',
      [people[k], id, title])).rows[0].c);
  }
  return out;
};

let S, P;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  // A before the seller and B after: a pair compared as (owner, taker) instead of (least, greatest) is wrong for exactly one of them.
  const A = await mk('أخذ جزءًا أولًا');
  S = await mk('البائع');
  P = { A, B: await mk('أخذ جزءًا ثانيًا'), C: await mk('أخذ في جولة سابقة'), D: await mk('رُفض طلبه'), E: await mk('سأل فقط') };
  const order = (await db.query('SELECT $1::uuid < $2::uuid AS a, $2::uuid < $3::uuid AS b', [A, S, P.B])).rows[0];
  assert.deepEqual(order, { a: true, b: true }, 'the fixture needs A < seller < B, or the least/greatest mutant is not killable');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

describe('PT1e: a good sold keeps a chat with every buyer whose confirmed take it has not been put back on sale since', () => {
  let G, T;
  test('M: at the sale A and B are agreed and not told; C (an earlier round), D (refused) and E (no deal on it) read only, and are told', async () => {
    // E took from ANOTHER good of the same seller: that deal is not this good's, here or in B.
    await goodDeal(await listing(S, 'رمل مغسول'), S, P.E, 'confirmed', { ago: 5 });
    G = await listing(S, 'أسمنت مقاوم');
    T = {};
    for (const k of ['A', 'B', 'C', 'D', 'E']) T[k] = await chat('listing', G, S, P[k]);
    await goodDeal(G, S, P.A, 'confirmed', { ago: 2 });
    await goodDeal(G, S, P.B, 'confirmed', { ago: 1 });
    await goodDeal(G, S, P.C, 'confirmed', { ago: 3, reopened: true });
    await goodDeal(G, S, P.D, 'declined', { ago: 1 });
    assert.deepEqual(await marks(T), { A: null, B: null, C: null, D: null, E: null }, 'the control: every chat is open before the sale');
    await flag(S, 'listings', G, 'sold');
    assert.deepEqual(await marks(T), { A: 'agreed', B: 'agreed', C: 'readOnly', D: 'readOnly', E: 'readOnly' });
    assert.deepEqual(await toldOf(T, P, 'تم إغلاق الإعلان'), { A: 0, B: 0, C: 1, D: 1, E: 1 });
  });
  test('R: put back on sale every chat opens and everyone is told; sold again by hand, nobody is agreed (both deals were stamped)', async () => {
    await flag(S, 'listings', G, 'available');
    assert.deepEqual(await marks(T), { A: null, B: null, C: null, D: null, E: null });
    assert.deepEqual(await toldOf(T, P, 'أُعيد فتح الإعلان'), { A: 1, B: 1, C: 1, D: 1, E: 1 });
    const stamped = (await db.query(
      `SELECT taker_id, reopened_at IS NOT NULL AS r FROM listing_deals WHERE listing_id = $1 AND taker_id IN ($2, $3)`, [G, P.A, P.B])).rows;
    assert.deepEqual(stamped.map((r) => r.r), [true, true], 'the reopen trigger stamps every confirmed deal of the good');
    await flag(S, 'listings', G, 'sold');
    assert.deepEqual(await marks(T), { A: 'readOnly', B: 'readOnly', C: 'readOnly', D: 'readOnly', E: 'readOnly' });
    assert.deepEqual(await toldOf(T, P, 'تم إغلاق الإعلان'), { A: 1, B: 1, C: 2, D: 2, E: 2 });
  });
  test('B: chats opened after the sale are born agreed for A and B; C (an earlier round), D (refused) and E (no deal on it) read only', async () => {
    const G2 = await listing(S, 'حديد تسليح');
    await goodDeal(G2, S, P.A, 'confirmed', { ago: 2 });
    await goodDeal(G2, S, P.B, 'confirmed', { ago: 1 });
    await goodDeal(G2, S, P.C, 'confirmed', { ago: 3, reopened: true });
    await goodDeal(G2, S, P.D, 'declined', { ago: 1 });
    await flag(S, 'listings', G2, 'sold');
    const T2 = {};
    for (const k of ['A', 'B', 'C', 'D', 'E']) T2[k] = await chat('listing', G2, S, P[k]);
    assert.deepEqual(await marks(T2), { A: 'agreed', B: 'agreed', C: 'readOnly', D: 'readOnly', E: 'readOnly' });
  });
  test('P: CONTROL a property keeps one pair, the latest confirmed deal: the earlier taker reads only and is told; a chat born after is agreed', async () => {
    const H = await property(S, 'شقة للبيع');
    const T3 = { A: await chat('property', H, S, P.A), B: await chat('property', H, S, P.B) };
    await propertyDeal(H, S, P.A, 2);
    await propertyDeal(H, S, P.B, 1);
    await flag(S, 'properties', H, 'closed');
    assert.deepEqual(await marks(T3), { A: 'readOnly', B: 'agreed' });
    assert.deepEqual(await toldOf(T3, P, 'تم إغلاق الإعلان'), { A: 1, B: 0 });
    // Born closed: the pair of a property closed before their chat was opened.
    const H2 = await property(S, 'فيلا للبيع');
    await propertyDeal(H2, S, P.E, 1);
    await flag(S, 'properties', H2, 'closed');
    assert.deepEqual(await marks({ E: await chat('property', H2, S, P.E) }), { E: 'agreed' });
  });
  test('G: both functions stay the owner\'s alone', async () => {
    const rows = (await db.query(
      `SELECT proname, proacl::text AS acl FROM pg_proc WHERE pronamespace = 'public'::regnamespace
          AND proname IN ('advert_chats_sync', 'trg_conversation_born_closed') ORDER BY 1`)).rows;
    assert.deepEqual(rows, [
      { proname: 'advert_chats_sync', acl: '{mokawlon_owner=X/mokawlon_owner}' },
      { proname: 'trg_conversation_born_closed', acl: '{mokawlon_owner=X/mokawlon_owner}' },
    ]);
  });
});
