// منصة مقاولون — 0574 (goods B12a, the contract): every good is written in one of its four modes, and the goods written the old way are folded into them.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   P  listing_mode_problem: each rule of goods/b12 PLAN v2 §4 on both arms, in the write door's order (the FIRST problem is the one
//      named), a NULL said as none, and a retired pair (of an offer, of a unit) refused as a pair that never existed; an offer that is
//      not one of the four is refused whatever its flag says.
//   F  the fold (§3, F1-F13): goods planted in every old shape, folded by listing_fold_old_modes() in a transaction that is ROLLED
//      BACK, so no other file's goods move. Exactly the seven fold columns change, on exactly the goods that need it, to the values
//      written here by hand; nothing else moves (every other column of every good, every notice, outbox event, chat, message, deal,
//      saved row, contact and photo); the two triggers it switches off are on again; a second run changes 0; 0239's pair check stays
//      on through it; it refuses to run after a good was written in its transaction.
//   T  listings_fit_their_mode: a person's write (the app role, and a definer door's owner connection with the person set) outside
//      its mode is refused 23514 by the problem's name; the owner's own write, the loader's and a migrated good pass; an UPDATE that
//      sets none of the type, the offer and the unit is never asked, and a part take through the real doors takes an old good.
//   R  the reference seed's retired flags, counted per key by hand (433 offers, 433 units); none of the four modes is retired; the
//      migration writes no flag and runs the fold once.
//   G  who may run each of the four functions.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => /^\d{4}_a_good_is_written_in_one_of_its_four_modes\.sql$/.test(f));
const TAG = `m572-${process.pid}-`;
const TITLE = 'حفار للإيجار';
const KEYS = ['seller', 'saverA', 'saverB', 'taker'];
const NAMES = { seller: 'بائع المعدات', saverA: 'حافظ أول', saverB: 'حافظ ثان', taker: 'مشتري الأسمنت' };
const ids = {};
let db, app, n = 0;

// The offer types' groups (listing_offer_types, read 9 Dec): a good's group is its type's.
const GROUP = { sale: 'sale', clearance: 'sale', exchange: 'sale', rent: 'rent', dailyRent: 'rent', weeklyRent: 'rent',
  monthlyRent: 'rent', withOperator: 'rent', wantedBuy: 'wanted', wantedRent: 'wanted' };
const PERIODS = ['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear'];

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** One write in a transaction that is ALWAYS rolled back (nothing stays, and no deferred check runs at a commit): 'ok', or the
 *  refusal as code:constraint:detail. Who writes: 'app' (the app role, a person: what the API runs), 'person' (the owner connection
 *  with the person set: what a definer door runs), 'owner' (nobody set: a migration, an operator), 'etl' (the loader), and 'etl+person'
 *  (the loader with a person still set: the demo seed names each user in turn between its writes in ETL mode). */
async function attempt(as, who, sql, params = []) {
  const c = as === 'app' ? app : db;
  await c.query('BEGIN');
  try {
    if (as === 'app' || as === 'person') {
      await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    }
    if (as === 'etl' || as === 'etl+person') await c.query("SELECT set_config('app.role','etl',true)");
    if (as === 'etl+person') await c.query("SELECT set_config('app.account_id',$1,true)", [who]);
    await c.query(sql, params);
    return 'ok';
  } catch (e) {
    return `${e.code}:${e.constraint ?? ''}:${e.detail ?? ''}`;
  } finally {
    await c.query('ROLLBACK');
  }
}
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
const METERS = `scope IN ('deal_propose', 'deal_propose_pair')`;
/** Each test's goods, chats, inboxes and meters alone. */
async function fresh() {
  for (const sql of [
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE ${METERS}`,
  ]) await inEtl(sql);
}
async function cleanup() {
  await fresh();
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`);
}

/** A good of the seller's, written as the loader writes it (ETL: neither 0239 nor 0574 asks), approved and on the board, with a photo;
 *  `deleted` writes it deleted. Every column the fold reads is given, so each planted row says its whole old shape. */
async function plant(cols) {
  const r = { category_key: 'cement', offer_type: 'sale', quantity: 0, unit_key: null, unit_raw: null, min_order: 0, price: null,
    price_unit: null, specs: {}, migrated: false, deleted: false, ...cols };
  const tag = `${process.pid}-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, reviewed_at, is_active, expires_at,
                             quantity, unit_key, unit_raw, min_order, price, price_unit, specs, migrated, deleted_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'approved', now(), true, now() + interval '30 days',
               $7, $8, $9, $10, $11, $12::price_unit, $13, $14, CASE WHEN $15::boolean THEN now() END) RETURNING id`,
      [ids.seller, `${TAG}${tag}`, TITLE, r.category_key, r.offer_type, GROUP[r.offer_type], r.quantity, r.unit_key, r.unit_raw,
       r.min_order, r.price, r.price_unit, JSON.stringify(r.specs), r.migrated, r.deleted])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/m572-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}

// ---- P: the function, as the app role calls it (the trigger's caller) ------------------------------------------------------------
const problem = async (args, c = app) => (await c.query(
  'SELECT listing_mode_problem($1, $2, $3, $4, $5, $6, $7, $8::price_unit) AS p', args)).rows[0].p;
// The witnesses (the seed's pairs, pinned in R): cement sells by كيس, طبلية, طن (وحدة retired) and is sold or wanted to buy (clearance
// retired; never rented); an excavator is rented, wanted to rent, sold or wanted to buy (the four old rents retired) by وحدة (قطعة, يوم,
// ساعة retired); rebar's exchange is retired.
//                category     offer        unit_key unit_raw qty min price per
const SALE = ['cement', 'sale', 'كيس', null, 10, 0, 22, 'perUnit'];
const WISH = ['cement', 'wantedBuy', 'كيس', null, 10, 0, null, null];
const RENT = ['excavator', 'rent', null, null, 0, 0, 350, 'perDay'];
const WISH_RENT = ['excavator', 'wantedRent', null, null, 0, 0, null, 'perMonth'];
const AT = { cat: 0, offer: 1, unitKey: 2, unitRaw: 3, qty: 4, min: 5, price: 6, per: 7 };
const w = (base, changes) => { const a = [...base]; for (const [k, v] of Object.entries(changes)) a[AT[k]] = v; return a; };

const CASES = [
  // The four modes as the app sends them: no problem.
  ['a sale per unit', SALE, null],
  ['a sale with no price and no «per»', w(SALE, { price: null, per: null }), null],
  ['a sale with no price, «unstated» (the other spelling of no «per»)', w(SALE, { price: null, per: 'unstated' }), null],
  ['a sale whose lowest order is its whole quantity', w(SALE, { min: 10 }), null],
  ['a sale of a fraction', w(SALE, { qty: 0.001 }), null],
  ['a wish to buy', WISH, null],
  ['a wish to buy with a price per unit', w(WISH, { price: 20, per: 'perUnit' }), null],
  ['a wish to buy, its lowest order NULL (none)', w(WISH, { min: null }), null],
  ['a rental by the day', RENT, null],
  ...PERIODS.map((p) => [`a rental ${p}, no price`, w(RENT, { price: null, per: p }), null]),
  ['a rental, its quantity and lowest order NULL (none)', w(RENT, { qty: null, min: null }), null],
  ['a wish to rent by the month', WISH_RENT, null],
  ['an excavator for sale, in its one live unit', ['excavator', 'sale', 'وحدة', null, 1, 0, 900000, 'perUnit'], null],

  // Any mode: the offer is one of the four, and the type is offered under it today.
  ['no offer', w(SALE, { offer: null }), 'offer_not_for_category'],
  ['an offer nobody has', w(SALE, { offer: 'barter' }), 'offer_not_for_category'],
  ['a retired pair (cement, clearance)', w(SALE, { offer: 'clearance' }), 'offer_not_for_category'],
  ['a retired pair (rebar, exchange)', ['rebar', 'exchange', 'طن', null, 5, 0, 3000, 'perUnit'], 'offer_not_for_category'],
  ['a pair that never existed (cement, rent)', w(RENT, { cat: 'cement' }), 'offer_not_for_category'],
  ...['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator'].map((o) => [`an old rent on its own type (excavator, ${o})`, w(RENT, { offer: o }), 'offer_not_for_category']),
  ['no type', w(SALE, { cat: null }), 'offer_not_for_category'],
  ['a type nobody has', w(SALE, { cat: 'nope' }), 'offer_not_for_category'],
  ['the offer first: a retired pair priced by the day', w(SALE, { offer: 'clearance', per: 'perDay' }), 'offer_not_for_category'],

  // للبيع · مطلوب للشراء: no time unit.
  ...PERIODS.map((p) => [`a sale ${p}`, w(SALE, { per: p }), 'price_unit_not_for_offer']),
  ['a wish to buy by the hour, no price', w(WISH, { per: 'perHour' }), 'price_unit_not_for_offer'],
  ['the time unit before the unit: a sale by the day with no unit', w(SALE, { unitKey: null, per: 'perDay' }), 'price_unit_not_for_offer'],

  // للإيجار · مطلوب للإيجار: a period, even with no price.
  ['a rental with no «per»', w(RENT, { per: null }), 'rent_period_required'],
  ...['perUnit', 'total', 'unstated'].map((p) => [`a rental priced ${p}`, w(RENT, { per: p }), 'rent_period_required']),
  ['a wish to rent with no «per»', w(WISH_RENT, { per: null }), 'rent_period_required'],
  ['the period first: a rental with no «per» and a unit', w(RENT, { per: null, unitKey: 'وحدة' }), 'rent_period_required'],

  // للإيجار · مطلوب للإيجار: nothing counted.
  ['a rental in a unit', w(RENT, { unitKey: 'وحدة' }), 'rent_has_no_quantity'],
  ['a rental in its own unit words', w(RENT, { unitRaw: 'معدة' }), 'rent_has_no_quantity'],
  ['a rental with a quantity', w(RENT, { qty: 1 }), 'rent_has_no_quantity'],
  ['a rental with a fraction of a quantity', w(RENT, { qty: 0.001 }), 'rent_has_no_quantity'],
  ['a rental with a lowest order', w(RENT, { min: 1 }), 'rent_has_no_quantity'],
  ['a wish to rent in a unit', w(WISH_RENT, { unitKey: 'وحدة' }), 'rent_has_no_quantity'],
  ['a wish to rent with a quantity', w(WISH_RENT, { qty: 2 }), 'rent_has_no_quantity'],
  ['a rental in a retired unit is told it counts nothing, not that the unit is unknown', w(RENT, { unitKey: 'يوم' }), 'rent_has_no_quantity'],

  // للبيع · مطلوب للشراء: a unit of the type's list.
  ['a sale with no unit', w(SALE, { unitKey: null }), 'unit_required'],
  ['a sale in its own unit words and no unit', w(SALE, { unitKey: null, unitRaw: 'شيكارة' }), 'unit_required'],
  ['a wish to buy with no unit', w(WISH, { unitKey: null }), 'unit_required'],

  // للبيع · مطلوب للشراء: a quantity above 0.
  ['a sale of nothing', w(SALE, { qty: 0 }), 'quantity_required'],
  ['a sale, its quantity NULL (none)', w(SALE, { qty: null }), 'quantity_required'],
  ['a wish to buy nothing', w(WISH, { qty: 0 }), 'quantity_required'],
  ['the quantity before the price: a sale of nothing priced in total', w(SALE, { qty: 0, per: 'total' }), 'quantity_required'],
  ['the quantity before the unit: a sale of nothing in a retired unit', w(SALE, { qty: 0, unitKey: 'وحدة' }), 'quantity_required'],

  // مطلوب للشراء: no lowest order.
  ['a wish to buy with a lowest order', w(WISH, { min: 1 }), 'wish_has_no_lowest_order'],
  ['a wish to buy with a fraction of a lowest order', w(WISH, { min: 0.001 }), 'wish_has_no_lowest_order'],
  ['the lowest order before the price: a wish priced in total with a lowest order', w(WISH, { min: 1, price: 20, per: 'total' }), 'wish_has_no_lowest_order'],

  // للبيع · مطلوب للشراء: a price is per one unit; no price, no «per».
  ['a sale priced in total', w(SALE, { per: 'total' }), 'unit_price_required'],
  ['a sale priced with no «per»', w(SALE, { per: null }), 'unit_price_required'],
  ['a sale priced «unstated»', w(SALE, { per: 'unstated' }), 'unit_price_required'],
  ['a sale with no price, «per unit»', w(SALE, { price: null }), 'unit_price_required'],
  ['a sale with no price, «in total»', w(SALE, { price: null, per: 'total' }), 'unit_price_required'],
  ['a wish to buy priced with no «per»', w(WISH, { price: 20 }), 'unit_price_required'],
  ['a wish to buy priced in total', w(WISH, { price: 20, per: 'total' }), 'unit_price_required'],
  ['the price before the lowest order: a sale in total with a lowest order above its quantity', w(SALE, { per: 'total', min: 11 }), 'unit_price_required'],

  // للبيع: the lowest order is not above the quantity.
  ['a sale whose lowest order is above its quantity', w(SALE, { min: 11 }), 'min_order_above_quantity'],
  ['the lowest order before the unit: and in a retired unit', w(SALE, { min: 11, unitKey: 'وحدة' }), 'min_order_above_quantity'],

  // The unit's pair, asked last, as the door asks it.
  ['a sale in a retired unit (cement, وحدة)', w(SALE, { unitKey: 'وحدة' }), 'unknown_unit'],
  ['a sale in a unit the type never had (cement, ساعة)', w(SALE, { unitKey: 'ساعة' }), 'unknown_unit'],
  ['a wish to buy in a retired unit', w(WISH, { unitKey: 'وحدة' }), 'unknown_unit'],
  ['an excavator for sale in a retired unit (excavator, قطعة)', ['excavator', 'sale', 'قطعة', null, 1, 0, 900000, 'perUnit'], 'unknown_unit'],
];

// ---- F: the fold --------------------------------------------------------------------------------------------------------------------
const FOLD_COLS = ['offer_type', 'price_unit', 'unit_key', 'unit_raw', 'quantity', 'min_order', 'specs'];
const foldOf = (j) => Object.fromEntries(FOLD_COLS.map((k) => [k, j[k]]));
const restOf = (j) => Object.fromEntries(Object.entries(j).filter(([k]) => !FOLD_COLS.includes(k)));
/** What a folded good holds, written out (never computed from the function under test). */
const holds = (offer_type, price_unit, unit_key, unit_raw, quantity, min_order, specs = {}) =>
  ({ offer_type, price_unit, unit_key, unit_raw, quantity, min_order, specs });
const EMPTIED = [null, null, 0, 0];
// [label, the old row, what it holds after the fold; null = unchanged]
const OLD = [
  ['F1 clearance is for sale', { offer_type: 'clearance', unit_key: 'كيس', quantity: 10, min_order: 2, price: 22, price_unit: 'perUnit' },
    holds('sale', 'perUnit', 'كيس', null, 10, 2)],
  ['F2 exchange is for sale', { category_key: 'rebar', offer_type: 'exchange', unit_key: 'طن', quantity: 5, price: 3000, price_unit: 'perUnit' },
    holds('sale', 'perUnit', 'طن', null, 5, 0)],
  ['F3 a sale priced by the day keeps its price, in total', { unit_key: 'كيس', quantity: 10, price: 45, price_unit: 'perDay' },
    holds('sale', 'total', 'كيس', null, 10, 0)],
  ['F4 a wish to buy priced by the month: in total', { offer_type: 'wantedBuy', unit_key: 'طن', quantity: 20, price_unit: 'perMonth' },
    holds('wantedBuy', 'total', 'طن', null, 20, 0)],
  ['F5 dailyRent per unit: a rent by the day, nothing counted', { category_key: 'excavator', offer_type: 'dailyRent', unit_key: 'وحدة', quantity: 2, min_order: 1, price: 350, price_unit: 'perUnit' },
    holds('rent', 'perDay', ...EMPTIED)],
  ['F5b dailyRent with no «per» at all: by the day', { category_key: 'excavator', offer_type: 'dailyRent' },
    holds('rent', 'perDay', ...EMPTIED)],
  ['F6 weeklyRent in total, in its own words: by the week', { category_key: 'excavator', offer_type: 'weeklyRent', unit_raw: 'معدة', quantity: 1, price: 2000, price_unit: 'total' },
    holds('rent', 'perWeek', ...EMPTIED)],
  ['F7 monthlyRent per unit (the shared server\'s two): by the month', { category_key: 'excavator', offer_type: 'monthlyRent', unit_key: 'وحدة', quantity: 1, price: 9000, price_unit: 'perUnit' },
    holds('rent', 'perMonth', ...EMPTIED)],
  ['F8 monthlyRent by the year keeps its own period', { category_key: 'excavator', offer_type: 'monthlyRent', unit_key: 'وحدة', quantity: 1, price: 90000, price_unit: 'perYear' },
    holds('rent', 'perYear', ...EMPTIED)],
  ['F9a withOperator, its operator never answered: «مع مشغل», by the day, other answers kept', { category_key: 'excavator', offer_type: 'withOperator', unit_key: 'وحدة', quantity: 1, price: 400, price_unit: 'perUnit', specs: { model_year: '2019' } },
    holds('rent', 'perDay', ...EMPTIED, { model_year: '2019', withOperator: 'مع مشغل' })],
  ['F9b withOperator answered null: «مع مشغل»', { category_key: 'excavator', offer_type: 'withOperator', price: 400, price_unit: 'perDay', specs: { withOperator: null } },
    holds('rent', 'perDay', ...EMPTIED, { withOperator: 'مع مشغل' })],
  ['F9c withOperator answered blank: «مع مشغل»', { category_key: 'excavator', offer_type: 'withOperator', price: 400, price_unit: 'perDay', specs: { withOperator: '   ' } },
    holds('rent', 'perDay', ...EMPTIED, { withOperator: 'مع مشغل' })],
  ['F9d withOperator answered «بدون مشغل», by the week: its answer and its period kept', { category_key: 'excavator', offer_type: 'withOperator', price: 2500, price_unit: 'perWeek', specs: { withOperator: 'بدون مشغل' } },
    holds('rent', 'perWeek', ...EMPTIED, { withOperator: 'بدون مشغل' })],
  ['F9e a wish to rent in a unit, with a quantity and no «per»: nothing counted, still no period', { category_key: 'excavator', offer_type: 'wantedRent', unit_key: 'وحدة', quantity: 3 },
    holds('wantedRent', null, ...EMPTIED)],
  ['F9f a rent in its own words by the hour, with a quantity: nothing counted', { category_key: 'excavator', offer_type: 'rent', unit_raw: 'ساعة عمل', quantity: 5, price: 150, price_unit: 'perHour' },
    holds('rent', 'perHour', ...EMPTIED)],
  ['F9g a rent per unit keeps no period it never had (D6)', { category_key: 'excavator', offer_type: 'rent', unit_key: 'وحدة', quantity: 1, price: 500, price_unit: 'perUnit' },
    holds('rent', 'perUnit', ...EMPTIED)],
  ['F12 a deleted dailyRent is folded like a live one', { category_key: 'excavator', offer_type: 'dailyRent', unit_key: 'وحدة', quantity: 2, price: 350, price_unit: 'perUnit', deleted: true },
    holds('rent', 'perDay', ...EMPTIED)],
  // Kept as stored, on purpose (D6, D3): the edit form asks each of them again.
  ['U1 a sale in total', { unit_key: 'كيس', quantity: 10, price: 500, price_unit: 'total' }, null],
  ['U2 a sale in a retired unit', { unit_key: 'وحدة', quantity: 10, price: 22, price_unit: 'perUnit' }, null],
  ['U3 a wish to buy with no quantity and no unit', { offer_type: 'wantedBuy' }, null],
  ['U4 a rent already in its mode', { category_key: 'excavator', offer_type: 'rent', price: 350, price_unit: 'perDay' }, null],
  ['U5 a wish to rent with no period and nothing counted', { category_key: 'excavator', offer_type: 'wantedRent' }, null],
  ['F11 a migrated clearance priced by the day', { offer_type: 'clearance', unit_key: 'كيس', quantity: 10, price: 45, price_unit: 'perDay', migrated: true }, null],
  ['F11b a migrated dailyRent per unit', { category_key: 'excavator', offer_type: 'dailyRent', unit_key: 'وحدة', quantity: 2, price: 350, price_unit: 'perUnit', migrated: true }, null],
];
// Every table the fold must leave as it is (the plan's «not touched», b2), read whole.
const TABLES = ['notifications', 'outbox', 'conversations', 'messages', 'listing_deals', 'saved_listings', 'advert_contacts', 'listing_images'];
const digest = async (t) => (await db.query(
  `SELECT count(*)::int AS n, md5(coalesce(string_agg(to_jsonb(x)::text, '|' ORDER BY to_jsonb(x)::text), '')) AS h FROM ${t} x`)).rows[0];
const goodsNow = async () => new Map((await db.query('SELECT id, to_jsonb(l) AS j FROM listings l')).rows.map((r) => [r.id, r.j]));
const switchedOn = async () => (await db.query(
  `SELECT tgname, tgenabled::text AS e FROM pg_trigger WHERE tgrelid = 'listings'::regclass AND tgname IN ('listings_publish', 'listings_touch') ORDER BY 1`)).rows
  .map((r) => `${r.tgname}:${r.e}`);
const ON = ['listings_publish:O', 'listings_touch:O'];

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, NAMES[k]])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// =====================================================================================================================================
describe('0574 P listing_mode_problem names the first rule of its mode a good breaks, in the door\'s order', () => {
  test('every rule of §4 on both arms, each order the door asks in, and NULL as none', async () => {
    const got = [];
    for (const [label, args] of CASES) got.push([label, await problem(args)]);
    assert.deepEqual(got, CASES.map(([label, , want]) => [label, want]));
  });

  test('a retired pair is what its flag says (a live pair retired is refused, a retired one restored passes); an offer that is not one of the four is refused whatever its flag says (rolled back)', async () => {
    await db.query('BEGIN');
    try {
      await db.query(`UPDATE listing_type_offers SET retired = true WHERE type_key = 'cement' AND offer_key = 'sale'`);
      await db.query(`UPDATE listing_type_units SET retired = false WHERE type_key = 'cement' AND unit_key = 'وحدة'`);
      await db.query(`UPDATE listing_type_units SET retired = true WHERE type_key = 'cement' AND unit_key = 'كيس'`);
      await db.query(`UPDATE listing_type_offers SET retired = false WHERE type_key = 'excavator' AND offer_key = 'dailyRent'`);
      assert.deepEqual([
        await problem(SALE, db),
        await problem(w(WISH, { unitKey: 'وحدة' }), db),
        await problem(WISH, db),
        await problem(w(RENT, { offer: 'dailyRent' }), db),
      ], ['offer_not_for_category', null, 'unknown_unit', 'offer_not_for_category']);
    } finally { await db.query('ROLLBACK'); }
  });
});

// =====================================================================================================================================
describe('0574 F the fold: each old shape becomes its mode, quietly, once', () => {
  const planted = new Map(); // label -> id
  let before_, after_, n1, n2, on, onAfter, liveBefore, liveAfter, digestsBefore, digestsAfter, savedRental;

  before(async () => {
    await fresh();
    for (const [label, row] of OLD) planted.set(label, await plant(row));
    // F10: the old daily rental is saved by two people and talked about in a chat about it, and stays on the board.
    savedRental = planted.get('F5 dailyRent per unit: a rent by the day, nothing counted');
    for (const k of ['saverA', 'saverB']) await inEtl('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1, $2)', [ids[k], savedRental]);
    assert.equal((await asApp(ids.taker, 'SELECT advert_contact_note($1, $2) AS v', ['listing', savedRental])).rows[0].v, true);
    const [lo, hi] = [ids.seller, ids.taker].sort();
    const chat = (await inEtl(`INSERT INTO conversations (party_low, party_high, advert_kind, advert_id) VALUES ($1, $2, 'listing', $3) RETURNING id`,
      [lo, hi, savedRental])).rows[0].id;
    await inEtl('INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, $3)', [chat, ids.taker, 'هل الحفار متاح الأسبوع القادم؟']);

    // The fold runs in a transaction that is rolled back: what it did is read inside it, and nobody else's goods move.
    await db.query('BEGIN');
    try {
      before_ = await goodsNow();
      liveBefore = (await db.query('SELECT 1 FROM listings_live WHERE id = $1', [savedRental])).rowCount;
      digestsBefore = []; for (const t of TABLES) digestsBefore.push([t, await digest(t)]);
      n1 = (await db.query('SELECT listing_fold_old_modes() AS n')).rows[0].n;
      on = await switchedOn();
      await db.query('SET CONSTRAINTS ALL IMMEDIATE'); // what a COMMIT would run, run here
      after_ = await goodsNow();
      liveAfter = (await db.query('SELECT 1 FROM listings_live WHERE id = $1', [savedRental])).rowCount;
      digestsAfter = []; for (const t of TABLES) digestsAfter.push([t, await digest(t)]);
      n2 = (await db.query('SELECT listing_fold_old_modes() AS n')).rows[0].n;
      onAfter = await switchedOn();
    } finally { await db.query('ROLLBACK'); }
  });

  test('F1-F12: every old shape holds what §3 says, and U1-U5, F11 are kept as stored', () => {
    const got = OLD.map(([label]) => [label, foldOf(after_.get(planted.get(label)))]);
    const want = OLD.map(([label, , folded]) => [label, folded ?? foldOf(before_.get(planted.get(label)))]);
    assert.deepEqual(got, want);
  });

  test('nothing else moved: every other column of EVERY good is as it was (no review, no stamp), and the goods it changed are exactly the ones it counted', () => {
    assert.deepEqual([...after_.keys()].sort(), [...before_.keys()].sort());
    const moved = [];
    let changed = 0;
    for (const [id, was] of before_) {
      const now = after_.get(id);
      if (JSON.stringify(restOf(now)) !== JSON.stringify(restOf(was))) moved.push(id);
      if (JSON.stringify(foldOf(now)) !== JSON.stringify(foldOf(was))) changed++;
    }
    assert.deepEqual(moved, []);
    assert.equal(n1, changed);
    assert.ok(changed >= OLD.filter(([, , f]) => f).length, `it changed ${changed} goods, fewer than the ${OLD.filter(([, , f]) => f).length} planted to change`);
  });

  test('F10: nobody is told, and no chat, message, deal, saved row, contact or photo moves; the saved rental stays on the board', () => {
    assert.deepEqual(digestsAfter, digestsBefore);
    assert.deepEqual([liveBefore, liveAfter], [1, 1]);
  });

  test('F13: the two triggers it switched off are on again, and a second run changes nothing', () => {
    assert.deepEqual(on, ON);
    assert.deepEqual(onAfter, ON);
    assert.equal(n2, 0);
  });
});

describe('0574 F the fold stays under 0239, and in a transaction of its own', () => {
  test('0239 stays on through the fold: a good the loader wrote on a pair that never existed (cement, dailyRent) makes the fold refuse, and the triggers come back on with the rollback', async () => {
    await fresh();
    const orphan = await plant({ offer_type: 'dailyRent', unit_key: 'كيس', quantity: 2, price: 30, price_unit: 'perUnit' });
    try {
      assert.equal(await attempt('owner', null, 'SELECT listing_fold_old_modes()'), '23514:listing_offer_fits_type:');
      assert.deepEqual(await switchedOn(), ON);
    } finally { await inEtl('DELETE FROM listings WHERE id = $1', [orphan]); }
  });

  test('it refuses to run after a good was written in its transaction (a pending deferred check of listings), so the loader calls it first', async () => {
    await fresh();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity, unit_key, price, price_unit)
                      VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 10, 'كيس', 22, 'perUnit')`, [ids.seller, `${TAG}pending-${++n}`, TITLE]);
      await db.query('SELECT listing_fold_old_modes()').then(() => assert.fail('the fold ran beside a pending check'), (e) => assert.equal(e.code, '55006'));
    } finally { await db.query('ROLLBACK'); }
  });
});

// =====================================================================================================================================
describe('0574 T listings_fit_their_mode refuses a person\'s write outside its mode, by the problem\'s name', () => {
  // The door's own columns (core listing-write.ts createListing), as the app role writes them.
  const INSERT = `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity, unit_key, unit_raw, min_order, price, price_unit)
                  VALUES ($1, $2, $3, $4, $5, $6, coalesce($7, 0), $8, $9, coalesce($10, 0), $11, $12::price_unit)`;
  const insert = (as, args, who = ids.seller) => {
    const [cat, offer, unitKey, unitRaw, qty, min, price, per] = args;
    return attempt(as, who, INSERT, [who, `${TAG}t-${++n}`, TITLE, cat, offer, GROUP[offer] ?? 'sale', qty, unitKey, unitRaw, min, price, per]);
  };
  const REFUSED = (p) => `23514:listings_fit_their_mode:${p}`;

  test('a person\'s create through the app role: refused by name in each mode, and written when it fits; the arguments are read in their order', async () => {
    assert.deepEqual([
      await insert('app', SALE),
      await insert('app', w(SALE, { unitKey: null })),
      await insert('app', w(SALE, { min: 11 })),
      await insert('app', w(SALE, { qty: 11, min: 10 })),          // the same two numbers the other way round are a sale's
      await insert('app', w(SALE, { unitKey: null, unitRaw: 'شيكارة' })), // the seller's own words are not a unit
      await insert('app', w(SALE, { per: 'total' })),
      await insert('app', w(SALE, { offer: 'clearance' })),
      await insert('app', w(RENT, { offer: 'dailyRent' })),
      await insert('app', RENT),
      await insert('app', w(RENT, { unitKey: 'وحدة' })),
      await insert('app', w(RENT, { per: 'perUnit' })),
      await insert('app', WISH),
      await insert('app', w(WISH, { min: 1 })),
      await insert('app', WISH_RENT),
      await insert('app', w(SALE, { unitKey: 'وحدة' })),
    ], ['ok', REFUSED('unit_required'), REFUSED('min_order_above_quantity'), 'ok', REFUSED('unit_required'),
      REFUSED('unit_price_required'), REFUSED('offer_not_for_category'), REFUSED('offer_not_for_category'), 'ok',
      REFUSED('rent_has_no_quantity'), REFUSED('rent_period_required'), 'ok', REFUSED('wish_has_no_lowest_order'), 'ok',
      REFUSED('unknown_unit')]);
  });

  test('a pair that never existed stays 0239\'s (it fires first); a retired one that exists is this trigger\'s', async () => {
    assert.deepEqual([await insert('app', w(RENT, { cat: 'cement' })), await insert('app', w(SALE, { offer: 'clearance' }))],
      ['23514:listing_offer_fits_type:', REFUSED('offer_not_for_category')]);
  });

  // A migrated good is never a person's to create (listings_publish: «only the migration may author a migrated listing», 42501), so
  // its exemption is an UPDATE's: the next test edits one.
  test('whose write is asked: a definer door\'s (the person set on the owner connection) is; the owner\'s own and the loader\'s are not, a person named beside the loader included', async () => {
    const bad = w(SALE, { unitKey: null });
    assert.deepEqual([await insert('person', bad), await insert('owner', bad), await insert('etl', bad), await insert('etl+person', bad)],
      [REFUSED('unit_required'), 'ok', 'ok', 'ok']);
  });

  test('an UPDATE that sets the type, the offer or the unit is asked, even to the same value; one that sets none of them never is', async () => {
    await fresh();
    // An old good the fold keeps (a sale in total, in a retired unit), and a migrated one.
    const old = await plant({ unit_key: 'وحدة', quantity: 10, price: 500, price_unit: 'total' });
    const mig = await plant({ offer_type: 'clearance', unit_key: 'كيس', quantity: 10, price: 45, price_unit: 'perDay', migrated: true });
    const up = (as, set, id = old) => attempt(as, ids.seller, `UPDATE listings SET ${set} WHERE id = $1`, [id]);
    assert.deepEqual([
      await up('app', 'quantity = 4'),                       // a part take's columns
      await up('app', "price = 30, price_unit = 'total'"),
      await up('app', 'is_active = false'),                  // a pause
      await up('app', "deal_status = 'sold'"),               // «تم البيع»
      await up('person', "status = 'rejected'"),             // a moderation (its door is a definer)
      await up('app', 'unit_key = unit_key'),
      await up('app', 'offer_type = offer_type'),
      await up('app', 'category_key = category_key'),
      await up('app', 'unit_raw = NULL'),
      await up('app', "unit_key = 'كيس', price = 50, price_unit = 'perUnit'"),  // the edit that puts it in its mode
      await up('app', 'offer_type = offer_type', mig),
    ], ['ok', 'ok', 'ok', 'ok', 'ok', REFUSED('unit_price_required'), REFUSED('unit_price_required'), REFUSED('unit_price_required'),
      REFUSED('unit_price_required'), 'ok', 'ok']);
  });

  test('G11: a part take of an old good (a sale in total, in a retired unit) through the real doors is taken, as before', async () => {
    await fresh();
    const g = await plant({ unit_key: 'وحدة', quantity: 10, price: 500, price_unit: 'total' });
    assert.equal((await asApp(ids.taker, 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, true);
    const [lo, hi] = [ids.seller, ids.taker].sort();
    const chat = (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
    const p = (await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2, $3)', [g, chat, 3])).rows[0];
    assert.equal(p.outcome, 'proposed');
    assert.equal((await asApp(ids.taker, 'SELECT * FROM listing_deal_answer($1, $2)', [p.deal_id, true])).rows[0].outcome, 'confirmed');
    // The answer door moves the amounts and the price as it always has (what is left, and a total that no longer holds); what this
    // trigger reads it never sets, so the good keeps its type, its offer and its retired unit.
    const { rows: [now] } = await db.query(
      'SELECT sold_quantity::float8 AS sold, category_key, offer_type, unit_key, unit_raw FROM listings WHERE id = $1', [g]);
    assert.deepEqual(now, { sold: 3, category_key: 'cement', offer_type: 'sale', unit_key: 'وحدة', unit_raw: null });
  });
});

// =====================================================================================================================================
describe('0574 R the reference seed retires the old pairs; the migration writes none of it', () => {
  const byKey = async (table, col) => Object.fromEntries((await db.query(
    `SELECT ${col} AS k, count(*)::int AS n FROM ${table} WHERE retired GROUP BY 1 ORDER BY 1`)).rows.map((r) => [r.k, r.n]));
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

  test('R1: the retired offers, by key: 433, every pair of the six old offers, none of the four modes', async () => {
    const got = await byKey('listing_type_offers', 'offer_key');
    assert.deepEqual(sorted(got), sorted({ clearance: 97, dailyRent: 63, exchange: 65, monthlyRent: 70, weeklyRent: 74, withOperator: 64 }));
    assert.equal(Object.values(got).reduce((a, b) => a + b, 0), 433);
    const { rows: [r] } = await db.query(`SELECT count(*) FILTER (WHERE offer_key IN ('clearance','exchange','dailyRent','weeklyRent','monthlyRent','withOperator') AND NOT retired)::int AS old_live,
                                                 count(*) FILTER (WHERE offer_key IN ('sale','rent','wantedBuy','wantedRent') AND retired)::int AS mode_retired
                                            FROM listing_type_offers`);
    assert.deepEqual(r, { old_live: 0, mode_retired: 0 });
  });

  test('R1: the retired units, by key: 433', async () => {
    const got = await byKey('listing_type_units', 'unit_key');
    assert.deepEqual(sorted(got), sorted({
      'وحدة': 81, 'ساعة': 64, 'يوم': 64, 'قطعة': 44, 'كرتون': 16, 'متر مربع': 13, 'لتر': 10, 'طقم': 9,
      'جالون': 12, 'طبلية': 12, 'طن': 12, 'علبة': 12, 'كيس': 12, 'كيلوجرام': 12, 'لفة': 12, 'لوح': 12, 'متر طولي': 12, 'متر مكعب': 12, 'وجبة نقل': 12,
    }));
    assert.equal(Object.values(got).reduce((a, b) => a + b, 0), 433);
  });

  test('the witnesses this file reads are the seed\'s', async () => {
    const pairs = async (table, col, type) => (await db.query(
      `SELECT ${col} AS k, retired FROM ${table} WHERE type_key = $1 ORDER BY ordinal`, [type])).rows.map((r) => `${r.k}${r.retired ? ' (retired)' : ''}`);
    assert.deepEqual(await pairs('listing_type_units', 'unit_key', 'cement'), ['كيس', 'طبلية', 'طن', 'وحدة (retired)']);
    assert.deepEqual(await pairs('listing_type_offers', 'offer_key', 'cement'), ['sale', 'clearance (retired)', 'wantedBuy']);
    assert.deepEqual(await pairs('listing_type_units', 'unit_key', 'excavator'), ['قطعة (retired)', 'يوم (retired)', 'ساعة (retired)', 'وحدة']);
    assert.deepEqual(await pairs('listing_type_offers', 'offer_key', 'excavator'),
      ['dailyRent (retired)', 'weeklyRent (retired)', 'monthlyRent (retired)', 'withOperator (retired)', 'sale', 'wantedRent', 'wantedBuy', 'rent']);
    assert.deepEqual(await pairs('listing_type_offers', 'offer_key', 'rebar'), ['sale', 'clearance (retired)', 'exchange (retired)', 'wantedBuy']);
  });

  test('the migration writes no flag (the seed does), and runs the fold exactly once', () => {
    const code = readFileSync(join(MIGRATIONS, FILE), 'utf8').split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    assert.doesNotMatch(code, /\b(UPDATE|INSERT\s+INTO|DELETE\s+FROM)\s+listing_type_(offers|units)\b/i);
    assert.equal(code.match(/^SELECT listing_fold_old_modes\(\);$/gm)?.length, 1);
  });
});

// =====================================================================================================================================
describe('0574 G who may run each function', () => {
  const runners = async (sig) => (await db.query(
    `SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END AS who
       FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
      WHERE p.oid = $1::regprocedure AND a.privilege_type = 'EXECUTE'`, [sig])).rows.map((r) => r.who).sort();
  test('the app runs the rules (its trigger asks them); the fold, its rule and the trigger function are the owner\'s alone', async () => {
    assert.deepEqual({
      problem: await runners('listing_mode_problem(text, text, text, text, numeric, numeric, numeric, price_unit)'),
      folded: await runners('listing_mode_folded(text, price_unit, text, text, numeric, numeric, jsonb)'),
      fold: await runners('listing_fold_old_modes()'),
      trigger: await runners('trg_listings_fit_their_mode()'),
    }, {
      problem: ['mokawlon_app', 'mokawlon_owner'],
      folded: ['mokawlon_owner'],
      fold: ['mokawlon_owner'],
      trigger: ['mokawlon_owner'],
    });
  });
});
