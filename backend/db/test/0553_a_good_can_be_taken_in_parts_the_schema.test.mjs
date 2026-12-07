// منصة مقاولون — 0553 (goods PT1a): what a take of part of a good will need, added and read by nobody yet (goods partial plan §1.1, §1.3, §4).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   W  the count words: the seed gave every unit its words and decimals, and listing_count_words says EVERY string the app's own test
//      holds listingCount to (mobile-app/test/listing_count_words_test.dart, read here: its 945-row table and each single expect), so
//      Dart and SQL say the same words against text a person wrote. A unit with no words yet reads as digits and its single word; a
//      count with no case, or a case that is not one, is refused.
//   C  the deal's amount columns hold what their CHECKs say.
//   S  listings.sold_quantity: 0 by default; the app and ro read it; the app can neither write nor insert it.
//   R  the round reset: leaving «تم البيع» sets it back to 0, on the app role and in the load; nothing else touches it.
//   I  one open proposal per good AND buyer: two buyers' rows can be stored, one buyer's twice cannot. The door still refuses a
//      second buyer on the same good (0520's own check): nothing anybody can do changes today.
//   G  who may call and read what.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const FILE = readdirSync(join(HERE, '..', 'migrations')).find((f) => f.endsWith('_a_good_can_be_taken_in_parts_the_schema.sql'));
const DART_TEST = join(HERE, '..', '..', '..', 'mobile-app', 'test', 'listing_count_words_test.dart');
const TAG = `q553-${process.pid}-`;
let db, app, ro, n = 0;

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
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine}))`,
    `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at, quantity, unit_key)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days', 500, 'كيس') RETURNING id`,
      [owner, `${TAG}${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q553-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const deal = (ad, owner, taker, cols = {}) => {
  const names = Object.keys(cols);
  return inEtl(`INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title${names.map((c) => `, ${c}`).join('')})
                VALUES ($1, $2, $3, 'أسمنت'${names.map((_, i) => `, $${i + 4}`).join('')}) RETURNING id`, [ad, owner, taker, ...Object.values(cols)]);
};
const sold = async (id) => (await db.query('SELECT sold_quantity::text AS q FROM listings WHERE id = $1', [id])).rows[0].q;

// ---- the app's own expectations, read from its test ------------------------------------------------------------------------------
const DART_STR = "'([^'\\\\]*)'";
function dartExpectations() {
  const src = readFileSync(DART_TEST, 'utf8');
  const counts = /const List<num> _counts = <num>\[([^\]]*)\];/.exec(src);
  assert.ok(counts, 'the Dart test no longer declares _counts as this reader expects');
  const ns = counts[1].split(',').map((s) => s.trim());
  const out = [];
  const table = src.slice(src.indexOf('const Map<String, List<List<String>>> _expected'), src.indexOf('\n};', src.indexOf('_expected')));
  const units = [...table.matchAll(new RegExp(`\\n  ${DART_STR}: <List<String>>\\[\\n((?:    <String>\\[[^\\n]*\\],\\n){3})  \\],`, 'g'))];
  for (const [, key, rows] of units) {
    const lines = rows.trimEnd().split('\n');
    ['nom', 'acc', 'gen'].forEach((c, ci) => {
      const words = [...lines[ci].matchAll(new RegExp(DART_STR, 'g'))].map((m) => m[1]);
      assert.equal(words.length, ns.length, `${key} x ${c}: a row of the table is not one string per count`);
      words.forEach((text, i) => out.push({ n: ns[i], key, raw: null, c, text }));
    });
  }
  const tableRows = out.length;
  const single = new RegExp(`expect\\(listingCount\\(([0-9.]+), (null|${DART_STR}), (null|${DART_STR}), grammaticalCase: ArCase\\.(nom|acc|gen)\\), ${DART_STR}`, 'g');
  for (const m of src.matchAll(single)) {
    out.push({ n: m[1], key: m[2] === 'null' ? null : m[3], raw: m[4] === 'null' ? null : m[5], c: m[6], text: m[7] });
  }
  return { all: out, tableRows, singles: out.length - tableRows, units: units.length };
}

let O, A, B;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await ro.connect();
  await cleanup();
  O = await mk('البائع'); A = await mk('مشتر أول'); B = await mk('مشتر ثان');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await ro?.end(); } });

describe('W: the count words say what the app says', () => {
  test('the seed gave every unit its seven words and its decimals', async () => {
    const rows = (await db.query(
      `SELECT key, decimals FROM listing_units WHERE word_single IS NULL OR word_one IS NULL OR word_one_acc IS NULL OR word_two_obl IS NULL
          OR word_two_nom IS NULL OR word_plural IS NULL OR word_acc IS NULL OR decimals IS NULL`)).rows;
    assert.deepEqual(rows, [], 'a unit the seed left without words reads as digits and its key');
    const measured = (await db.query("SELECT string_agg(key, ' ' ORDER BY ordinal) AS k FROM listing_units WHERE decimals = 3")).rows[0].k;
    assert.equal(measured, 'طن كيلوجرام متر مكعب متر مربع متر طولي لتر جالون');
    assert.equal((await db.query('SELECT count(*)::int AS c FROM listing_units')).rows[0].c, 21);
  });
  test('listing_count_words says every string the app\'s test holds listingCount to', async () => {
    const { all, tableRows, singles, units } = dartExpectations();
    assert.equal(units, 21, 'the Dart table is read whole: 21 units');
    assert.equal(tableRows, 21 * 3 * 15, 'the Dart table is read whole: 945 strings');
    assert.ok(singles >= 35, `only ${singles} single expectations read from the Dart test: the reader has drifted from it`);
    const wrong = [];
    for (const e of all) {
      const got = (await db.query('SELECT listing_count_words($1::numeric, $2, $3, $4) AS t', [e.n, e.key, e.raw, e.c])).rows[0].t;
      if (got !== e.text) wrong.push(`${e.n} x ${e.key} x ${e.raw} x ${e.c}: «${got}», the app says «${e.text}»`);
    }
    assert.deepEqual(wrong, []);
  });
  test('a unit whose words are not seeded yet reads as digits and its single word; no case, or a wrong one, is refused; no number is NULL', async () => {
    await db.query('BEGIN');
    try {
      // The single word is set apart from the key here, so «its single word» and «its key» are two answers.
      await db.query("UPDATE listing_units SET word_one = NULL, word_single = 'طن مفرد' WHERE key = 'طن'");
      assert.equal((await db.query("SELECT listing_count_words(3, 'طن', NULL, 'nom') AS t")).rows[0].t, '3 طن مفرد');
      await db.query("UPDATE listing_units SET word_single = NULL WHERE key = 'طن'");
      assert.equal((await db.query("SELECT listing_count_words(3, 'طن', NULL, 'nom') AS t")).rows[0].t, '3 طن', 'with no single word, the key');
    } finally { await db.query('ROLLBACK'); }
    for (const c of ['dual', null, '']) {
      await assert.rejects(db.query("SELECT listing_count_words(3, 'طن', NULL, $1)", [c]), { code: '22023' }, `case ${c}`);
    }
    assert.equal((await db.query("SELECT listing_count_words(NULL, 'طن', NULL, 'nom') AS t")).rows[0].t, null);
  });
});

describe('C: the deal\'s amount', () => {
  test('quantity above 0, left_after 0 or more, a unit 1 to 40 characters; every one may be NULL', async () => {
    const G = await listing(O, 'أسمنت أبيض');
    await deal(G, O, A, { state: 'declined', answered_at: new Date(), quantity: '120.5', unit_key: 'كيس', unit_raw: 'كيس كبير', left_after: '0' });
    await deal(G, O, A, { state: 'declined', answered_at: new Date(), quantity: '0.001', unit_key: 'س'.repeat(40), unit_raw: 'س', left_after: '0' });
    await deal(G, O, A, { state: 'declined', answered_at: new Date() });
    for (const [cols, what] of [[{ quantity: '0' }, 'quantity 0'], [{ quantity: '-1' }, 'quantity -1'], [{ left_after: '-1' }, 'left_after -1'],
      [{ unit_key: '' }, 'an empty unit key'], [{ unit_key: 'س'.repeat(41) }, 'a unit key of 41 characters'],
      [{ unit_raw: '' }, 'an empty unit'], [{ unit_raw: 'س'.repeat(41) }, 'a unit of 41 characters']]) {
      await assert.rejects(deal(G, O, A, { state: 'declined', answered_at: new Date(), ...cols }), { code: '23514' }, what);
    }
  });
});

describe('S: listings.sold_quantity', () => {
  let G;
  test('0 by default; the app reads it on its own good, ro reads it', async () => {
    G = await listing(O, 'بلاط سيراميك');
    assert.equal(await sold(G), '0.000');
    assert.equal((await asApp(O, 'SELECT sold_quantity::text AS q FROM listings WHERE id = $1', [G])).rows[0].q, '0.000');
    assert.equal((await ro.query('SELECT sold_quantity::text AS q FROM listings WHERE id = $1', [G])).rows[0].q, '0.000');
  });
  test('never below 0, even written by the owner', async () => {
    await assert.rejects(inEtl('UPDATE listings SET sold_quantity = -1 WHERE id = $1', [G]), { code: '23514' });
  });
  test('the app can neither write it nor insert it, even on its own good', async () => {
    await assert.rejects(asApp(O, 'UPDATE listings SET sold_quantity = 5 WHERE id = $1 AND owner_id = app_account_id()', [G]), { code: '42501' });
    await assert.rejects(asApp(O,
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, sold_quantity)
       VALUES (app_account_id(), $1, 'رمل مغسول', 'cement', 'sale', 'sale', 22, 5)`, [`${TAG}ins`]), { code: '42501' });
  });
});

describe('R: the round starts again when the good leaves «تم البيع»', () => {
  const at = async (deal_status, q) => {
    const G = await listing(O, 'حديد مبروم');
    await inEtl('UPDATE listings SET deal_status = $2::listing_deal_status, sold_quantity = $3 WHERE id = $1', [G, deal_status, q]);
    return G;
  };
  const flag = (id, status) => asApp(O,
    'UPDATE listings SET deal_status = $2::listing_deal_status WHERE id = $1 AND owner_id = app_account_id()', [id, status]);
  test('sold -> available and sold -> reserved, by the owner on the app role: back to 0', async () => {
    const G1 = await at('sold', 5); assert.equal(await sold(G1), '5.000', 'the control: the planted round');
    await flag(G1, 'available'); assert.equal(await sold(G1), '0.000');
    // listings_publish reads any column it does not exempt as the seller's edit and sends the good back for review; it fires
    // before the reset (BEFORE triggers run by name), so it never sees the reset's write.
    assert.equal((await db.query('SELECT status::text AS s FROM listings WHERE id = $1', [G1])).rows[0].s, 'approved');
    const G2 = await at('sold', 5);
    await flag(G2, 'reserved'); assert.equal(await sold(G2), '0.000');
  });
  test('a write that does not leave «تم البيع» keeps it: sold -> sold, another column while sold, available -> reserved', async () => {
    const G1 = await at('sold', 5);
    await inEtl("UPDATE listings SET deal_status = 'sold', title = 'حديد تسليح مجلفن' WHERE id = $1", [G1]);
    assert.equal(await sold(G1), '5.000');
    const G2 = await at('available', 3);
    await flag(G2, 'reserved'); assert.equal(await sold(G2), '3.000');
  });
  test('in the load too: it is the row\'s own state, not a notice', async () => {
    const G = await at('sold', 5);
    await inEtl("UPDATE listings SET deal_status = 'available' WHERE id = $1", [G]);
    assert.equal(await sold(G), '0.000');
  });
});

describe('I: one open proposal per good and buyer', () => {
  test('two buyers\' open proposals on one good can be stored; one buyer\'s twice cannot', async () => {
    const G = await listing(O, 'جبس بورد');
    await deal(G, O, A);
    await deal(G, O, B);
    await assert.rejects(deal(G, O, A), { code: '23505', constraint: 'listing_deals_one_open_per_taker' });
  });
  test('the door still refuses a second buyer on the same good (0520\'s own check): nothing changes today', async () => {
    const G = await listing(O, 'رخام كرارة');
    const chat = async (who) => {
      const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [O, '', 'listing', G])).rows[0].id;
      assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', ['listing', G])).rows[0].v, true);
      return id;
    };
    const tA = await chat(A); const tB = await chat(B);
    const first = (await asApp(O, 'SELECT outcome FROM listing_deal_propose($1, $2)', [G, tA])).rows[0].outcome;
    assert.equal(first, 'proposed', 'the control: the first buyer\'s proposal is made');
    const second = (await asApp(O, 'SELECT outcome FROM listing_deal_propose($1, $2)', [G, tB])).rows[0].outcome;
    assert.equal(second, 'already_proposed');
  });
});

describe('G: who may call and read what', () => {
  test('sold_quantity: SELECT to the app and ro, nothing else to anybody', async () => {
    const rows = (await db.query(
      `SELECT grantee, privilege_type FROM information_schema.column_privileges
        WHERE table_name = 'listings' AND column_name = 'sold_quantity' AND grantee <> 'mokawlon_owner' ORDER BY 1, 2`)).rows;
    assert.deepEqual(rows, [{ grantee: 'mokawlon_app', privilege_type: 'SELECT' }, { grantee: 'mokawlon_ro', privilege_type: 'SELECT' }]);
  });
  test('the two new functions are INVOKER, with the schema\'s default grant and no more: never PUBLIC, never ro', async () => {
    // An INVOKER function runs with the caller's own rights, so the default EXECUTE to the app and the worker reaches nothing they
    // could not read already (listing_units is reference data); a trigger function cannot be called at all. A definer would lose
    // that grant to the event trigger and need a named one.
    const rows = (await db.query(
      `SELECT proname, prosecdef, proacl::text AS acl FROM pg_proc WHERE pronamespace = 'public'::regnamespace
          AND proname IN ('listing_count_words', 'trg_listings_sold_round_resets') ORDER BY 1`)).rows;
    const acl = '{mokawlon_owner=X/mokawlon_owner,mokawlon_app=X/mokawlon_owner,mokawlon_worker=X/mokawlon_owner}';
    assert.deepEqual(rows, [
      { proname: 'listing_count_words', prosecdef: false, acl },
      { proname: 'trg_listings_sold_round_resets', prosecdef: false, acl },
    ]);
  });
});
