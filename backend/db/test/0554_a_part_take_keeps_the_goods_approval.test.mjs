// منصة مقاولون — 0554 (goods PT1b): a part take of a good keeps its approval; the review reset reads it as the system's write.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   T  the text: 0554's trg_listings_publish is 0198's body with the counted changes written here, apart from the migration (0454's
//      method); the database runs 0554's; the file holds that one statement; a definer of the owner now, with search_path.
//   E  sold_quantity is the system's: written alone it keeps the approval. CONTROL: the title, written the same way, does not.
//   P  the proof. Each case is one transaction written as PT1c's door will write it: a confirmed deal planted first (the door
//      that writes one with an amount is PT1c's), then the good's own UPDATE outside the load. A take that passes every rule keeps
//      the approval and tells the moderators nothing (their inbox read); a write that fails any one rule goes back for review.
//   S  the seller, on the app role: lowering the quantity with no deal, or editing the title, goes back for review, as before.
//   L  the load: unchanged.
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
const FILE = FILES.find((f) => f.endsWith('_a_part_take_keeps_the_goods_approval.sql'));
const TAG = `q554-${process.pid}-`;
const BACK = 'عرض أُعيد إرساله للمراجعة';
let db, app, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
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
    `DELETE FROM moderators WHERE account_id IN (${mine})`,
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;

/** An approved, live good of 500 sacks; `cols` overrides its price and min_order. */
async function good(cols = {}) {
  const c = { min_order: 0, price: 22, price_unit: 'total', price_text: '', ...cols };
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, reviewed_at, is_active, expires_at,
                             quantity, unit_key, min_order, price, price_unit, price_text)
       VALUES ($1, $2, 'أسمنت بورتلاندي', 'cement', 'sale', 'sale', 'approved', now(), true, now() + interval '30 days',
               500, 'كيس', $3, $4, $5::price_unit, $6) RETURNING id`,
      [O, `${TAG}${tag}`, c.min_order, c.price, c.price_unit, c.price_text])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q554-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const status = async (id) => (await db.query('SELECT status::text AS s FROM listings WHERE id = $1', [id])).rows[0].s;
const back = async () => (await db.query(
  `SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND type = 'system' AND by_system AND title = $2`, [M, BACK])).rows[0].n;

/**
 * One transaction, as PT1c's answer door will write it: the deal (planted in the load's mode: no door writes one with an amount
 * yet), then the good's UPDATE outside the load. `deal` null plants none; `answered` is the SQL of its answered_at.
 */
async function take(G, set, deal = {}) {
  const d = deal && { on: G, state: 'confirmed', answered: 'now()', quantity: 120, ...deal };
  await db.query('BEGIN');
  try {
    if (d) {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(
        `INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, answered_at, quantity)
         VALUES ($1, $2, $3, 'أسمنت', $4::property_deal_state, ${d.answered}, $5)`, [d.on, O, B, d.state, d.quantity]);
    }
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [O]);
    await db.query(`UPDATE listings SET ${set} WHERE id = $1`, [G]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return status(G);
}

let O, B, M;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  O = await mk('البائع'); B = await mk('المشتري'); M = await mk('المراجع');
  await inEtl('INSERT INTO moderators (account_id) VALUES ($1)', [M]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// =====================================================================================================================================
describe('T: the text is 0198\'s with the counted changes; the database runs it; a definer now', () => {
  const bodies = (file, name) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const out = [];
    for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
      const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
      assert.ok(open, `${file}: no body found after ${name}(`);
      const start = m.index + open.index + open[0].length;
      const end = sql.indexOf(open[1], start);
      assert.ok(end > start, `${file}: the body of ${name} is not closed`);
      out.push(sql.slice(start, end));
    }
    return out;
  };
  const lastDefinition = (name, files) => {
    for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
    return null;
  };
  const occurrences = (text, part) => text.split(part).length - 1;
  const SHAPE = "- 'is_active' - 'deal_status' - 'updated_at' - 'search'\n"
    + "                      - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'\n"
    + "                      - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible'\n"
    + "                      - 'brand_folded' - 'sold_quantity' - 'quantity' - 'min_order'\n"
    + "                      - 'price' - 'price_unit' - 'price_text'";
  const WAY_OUT = [
    "    IF (to_jsonb(NEW) " + SHAPE + ")",
    '       IS NOT DISTINCT FROM',
    "       (to_jsonb(OLD) " + SHAPE + ") THEN",
    '      IF NEW.quantity > 0 AND NEW.quantity < OLD.quantity',
    '         AND NEW.min_order = least(OLD.min_order, NEW.quantity)',
    '         AND ((NEW.price IS NOT DISTINCT FROM OLD.price AND NEW.price_unit IS NOT DISTINCT FROM OLD.price_unit',
    '               AND NEW.price_text = OLD.price_text)',
    "              OR (NEW.price IS NULL AND NEW.price_unit = 'unstated' AND NEW.price_text = ''",
    "                  AND ((OLD.price > 0 AND (OLD.price_unit IS NULL OR OLD.price_unit IN ('total', 'unstated')))",
    "                       OR OLD.price_text <> ''))) THEN",
    '        IF EXISTS (SELECT 1 FROM public.listing_deals d',
    "                    WHERE d.listing_id = NEW.id AND d.state = 'confirmed' AND d.answered_at = now()",
    '                      AND d.quantity = OLD.quantity - NEW.quantity) THEN',
    '          RETURN NEW;',
    '        END IF;',
    '      END IF;',
    '    END IF;',
  ].join('\n');

  test('0554\'s body is 0198\'s with sold_quantity exempt and the one way out; the database runs 0554\'s', async () => {
    const earlier = lastDefinition('trg_listings_publish', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0198_listings_brand_folded.sql');
    let want = earlier.body;
    // 1. sold_quantity joins the exempt list, on both sides of the comparison.
    assert.equal(occurrences(want, "- 'brand_folded')"), 2);
    want = want.split("- 'brand_folded')").join("- 'brand_folded' - 'sold_quantity')");
    // 2. the way out.
    // The way out sits after the comparison and before the reset, under its comment (the comment is the migration's, so only
    // the code is written here: the comment lines are cut from both sides before they are compared).
    const at = "- 'sold_quantity') THEN\n";
    assert.equal(occurrences(want, at + "    NEW.status := 'pending';"), 1);
    want = want.replace(at + "    NEW.status := 'pending';", at + WAY_OUT + "\n    NEW.status := 'pending';");
    const mine = bodies(FILE, 'trg_listings_publish');
    assert.equal(mine.length, 1);
    const code = (s) => s.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    assert.equal(code(mine[0]), code(want), `${FILE} is not 0198's body with the counted changes`);
    // Only comment lines told apart: the comment lines of 0198 are all still there, in order.
    const comments = (s) => s.split('\n').filter((l) => /^\s*--/.test(l));
    const kept = comments(mine[0]);
    for (const line of comments(earlier.body)) assert.ok(kept.includes(line), `0198's comment line is gone: ${line}`);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'trg_listings_publish' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].prosrc, mine[0], 'the database does not run 0554\'s text');
  });

  test('the file holds that one statement and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|CREATE TRIGGER|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)]
      .map((m) => m[1]), ['CREATE OR REPLACE FUNCTION']);
  });

  test('now a definer of the owner, search_path = public, volatile; nobody may execute it by name (it only fires)', async () => {
    // 0198 left it INVOKER with no settings. It reads listing_deals to decide now, and schema-audit's rule (no trigger reads a
    // table under row security as its caller) has no exemptions; the event trigger takes a definer's app and worker grants.
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol, p.proacl::text AS acl
         FROM pg_proc p WHERE p.oid = 'trg_listings_publish()'::regprocedure`);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', acl: '{mokawlon_owner=X/mokawlon_owner}' });
  });
});

// =====================================================================================================================================
describe('E: sold_quantity is the system\'s', () => {
  test('written alone, outside the load, the good keeps its approval; CONTROL: the title written the same way goes back', async () => {
    const G = await good();
    assert.equal(await take(G, 'sold_quantity = 120', null), 'approved');
    assert.equal(await take(G, "title = 'أسمنت بورتلاندي مقاوم'", null), 'pending', 'the control: the reset runs on this path');
  });
});

// =====================================================================================================================================
describe('P: a proven part take keeps the approval; a write that fails any one rule goes back for review', () => {
  const TAKE = 'quantity = 380, min_order = least(min_order, 380), sold_quantity = sold_quantity + 120';
  test('P1: 120 of 500, confirmed now, for exactly what went: approved, and the moderators are told nothing', async () => {
    const before0 = await back();
    const G = await good();
    assert.equal(await take(G, TAKE), 'approved');
    assert.equal(await back(), before0, 'a part take told the moderators the good came back for review');
    // CONTROL: the same moderator IS told when a good goes back, on this path.
    const H = await good();
    assert.equal(await take(H, TAKE, null), 'pending');
    assert.equal(await back(), before0 + 1, 'the control: a good sent back tells the moderator');
  });
  test('passes: min_order kept by least (50 stays, 400 becomes 380); a total, unstated, unit-less or free-text price cleared', async () => {
    assert.equal(await take(await good({ min_order: 50 }), TAKE), 'approved');
    assert.equal(await take(await good({ min_order: 400 }), TAKE), 'approved');
    const CLEAR = `${TAKE}, price = NULL, price_unit = 'unstated', price_text = ''`;
    assert.equal(await take(await good({ price_unit: 'total' }), CLEAR), 'approved', 'a total price');
    assert.equal(await take(await good({ price_unit: 'unstated' }), CLEAR), 'approved', 'an unstated unit with a price');
    assert.equal(await take(await good({ price_unit: null }), CLEAR), 'approved', 'a price with no unit');
    assert.equal(await take(await good({ price: null, price_unit: 'perUnit', price_text: 'حسب الكمية' }), CLEAR), 'approved', 'a free-text price');
  });
  test('passes: the sell-out shape changes only exempt columns (deal_status, sold_quantity)', async () => {
    assert.equal(await take(await good(), "deal_status = 'sold', sold_quantity = sold_quantity + 500", { quantity: 500 }), 'approved');
  });
  test('goes back: no deal; one answered in an earlier transaction; another amount; not confirmed; on another good', async () => {
    assert.equal(await take(await good(), TAKE, null), 'pending', 'no deal');
    assert.equal(await take(await good(), TAKE, { answered: "now() - interval '1 second'" }), 'pending', 'answered before this transaction');
    assert.equal(await take(await good(), TAKE, { quantity: 100 }), 'pending', 'a deal of 100 for 120 gone');
    assert.equal(await take(await good(), TAKE, { state: 'declined' }), 'pending', 'a declined deal');
    const other = await good();
    assert.equal(await take(await good(), TAKE, { on: other }), 'pending', 'a deal on another good of the seller');
  });
  test('goes back: the stock to 0, the stock up, min_order not least, the title too, the price changed, a perUnit price cleared', async () => {
    assert.equal(await take(await good(), 'quantity = 0, sold_quantity = 500', { quantity: 500 }), 'pending', 'quantity 0');
    assert.equal(await take(await good(), 'quantity = 620'), 'pending', 'quantity up, with a deal of 120 confirmed now');
    assert.equal(await take(await good({ min_order: 50 }), 'quantity = 380, min_order = 10, sold_quantity = 120'), 'pending', 'min_order 50 -> 10');
    assert.equal(await take(await good(), `${TAKE}, title = 'أسمنت بورتلاندي مقاوم'`), 'pending', 'the title with the take');
    assert.equal(await take(await good(), `${TAKE}, price = 30`), 'pending', 'the price changed');
    const CLEAR = `${TAKE}, price = NULL, price_unit = 'unstated', price_text = ''`;
    assert.equal(await take(await good({ price_unit: 'perUnit' }), CLEAR), 'pending', 'a perUnit price cleared');
  });
  test('goes back: a price half cleared or half changed (each column of the price is read)', async () => {
    assert.equal(await take(await good(), `${TAKE}, price = 30, price_unit = 'unstated'`), 'pending', 'a new price under «unstated»');
    assert.equal(await take(await good(), `${TAKE}, price = NULL`), 'pending', 'the price gone, its unit kept');
    assert.equal(await take(await good({ price: null, price_unit: 'perUnit', price_text: 'حسب الكمية' }),
      `${TAKE}, price_unit = 'unstated'`), 'pending', 'a free-text price whose words are kept');
    assert.equal(await take(await good(), `${TAKE}, price_unit = 'perUnit'`), 'pending', 'the same price, now per unit');
    assert.equal(await take(await good(), `${TAKE}, price_text = 'سعر جيد'`), 'pending', 'the same price, new words beside it');
  });
});

// =====================================================================================================================================
describe('S: the seller\'s own edit, on the app role, goes back as before', () => {
  test('the quantity lowered with no deal; the title', async () => {
    const G = await good();
    await asApp(O, 'UPDATE listings SET quantity = 380 WHERE id = $1 AND owner_id = app_account_id()', [G]);
    assert.equal(await status(G), 'pending');
    const H = await good();
    await asApp(O, "UPDATE listings SET title = 'أسمنت بورتلاندي مقاوم' WHERE id = $1 AND owner_id = app_account_id()", [H]);
    assert.equal(await status(H), 'pending');
  });
});

describe('L: the load is unchanged', () => {
  test('a title written in the load keeps the approval', async () => {
    const G = await good();
    await inEtl("UPDATE listings SET title = 'أسمنت بورتلاندي مقاوم' WHERE id = $1", [G]);
    assert.equal(await status(G), 'approved');
  });
});
