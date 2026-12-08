// منصة مقاولون — 0561 (goods B10, the rent half, RT1): a deal knows whether it was a sale or a rental, and a rental's notices say «استئجار».
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   S  listing_deals.offer_group: NOT NULL, bounded to the three modes, written by a BEFORE INSERT trigger from the listing whatever the
//      INSERT named, the trigger's function the definers' alone, the column readable by the app and writable by nobody but the owner
//      role; the backfill, the migration's own statement run on a fixture.
//   N  through the doors on the app role, each notice read in its RECEIVER's inbox: the proposal, the yes, the no, the withdrawal,
//      the void and the rating reminder, a rental in a rental's words and a sale in the sale's, byte for byte as before 0561.
//   M  the words are the DEAL's mode, not the listing's: a rental that later became a sale is reminded as a rental, and the other way.
//   C  D3's cycle: a rental confirmed is off the live set, put back, rented again by the same person, and told again in a rental's
//      words.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_a_rental_is_agreed_in_the_words_of_a_rental\.sql$/.test(f));
const TAG = `q561-${process.pid}-`;
const TITLE = 'حفار كاتربيلر 320';
const KEYS = ['seller', 'a', 'b'];
const ids = {};
let db, app, n = 0;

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
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
const METERS = `scope IN ('deal_propose', 'deal_propose_pair')`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM rate_limits WHERE ${METERS}`,
    `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

/** An approved, live good of the seller's, in `mode`: a sale of 500 sacks, a rental by the day, or a wanted post. */
const MODES = {
  sale: { offer_type: 'sale', offer_group: 'sale', quantity: 500, unit_key: 'كيس', price_unit: 'perUnit' },
  rent: { offer_type: 'rent', offer_group: 'rent', quantity: 0, unit_key: null, price_unit: 'perDay' },
  wanted: { offer_type: 'wantedBuy', offer_group: 'wanted', quantity: 0, unit_key: null, price_unit: 'unstated' },
};
async function good(mode) {
  const c = MODES[mode];
  const tag = `${process.pid}-${++n}`;
  let g;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    g = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, reviewed_at, is_active, expires_at,
                             quantity, unit_key, min_order, price, price_unit)
       VALUES ($1, $2, $3, 'cement', $4, $5, 'approved', now(), true, now() + interval '30 days', $6, $7, 0, 22, $8::price_unit) RETURNING id`,
      [ids.seller, `${TAG}${tag}`, TITLE, c.offer_type, c.offer_group, c.quantity, c.unit_key, c.price_unit])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q561-' || $2 || '.webp')`, [g, tag]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  // A wanted post is not contacted the way an offer is (and no deal is proposed on one): it only carries a deal row here.
  if (mode !== 'wanted') for (const k of ['a', 'b']) {
    assert.equal((await asApp(ids[k], 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, true, `${k} contacts the good`);
  }
  return g;
}
/** The pair's one conversation (made the way the loader makes it). */
async function thread(a, b) {
  const [lo, hi] = [a, b].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
/** The seller proposes the whole good to `who`: the open deal's id. */
async function proposed(g, who) {
  await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);
  const { rows: [p] } = await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2)', [g, await thread(ids.seller, who)]);
  assert.equal(p.outcome, 'proposed');
  return p.deal_id;
}
const answer = async (who, deal, yes) => {
  const { rows: [a] } = await asApp(who, 'SELECT * FROM listing_deal_answer($1, $2)', [deal, yes]);
  assert.equal(a.outcome, yes ? 'confirmed' : 'declined');
};
const taken = async (g, who) => { const d = await proposed(g, who); await answer(who, d, true); return d; };
/** Put back on offer the loader's way (the owner's own door asks Nafath of a fixture account that has none). */
const backOnOffer = (g) => inEtl(`UPDATE listings SET deal_status = 'available' WHERE id = $1`, [g]);
const becomes = (g, mode) => inEtl(
  `UPDATE listings SET offer_type = $2, offer_group = $3, deal_status = 'available', quantity = $4, unit_key = $5 WHERE id = $1`,
  [g, MODES[mode].offer_type, MODES[mode].offer_group, MODES[mode].quantity, MODES[mode].unit_key]);
/** What `who` was told, oldest first, as [type, title, body]. */
const inbox = async (who) => (await db.query(
  'SELECT type::text AS type, title, body FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows
  .map((r) => [r.type, r.title, r.body]);
const sweep = () => db.query('SELECT rating_reminders_sweep(200) AS n');
const intoTheWindow = (deal) => inEtl(
  `UPDATE listing_deals SET answered_at = now() - interval '5 days', proposed_at = now() - interval '5.5 days' WHERE id = $1`, [deal]);
const live = async (g) => (await db.query('SELECT 1 FROM listings_live WHERE id = $1', [g])).rowCount === 1;
const modeOf = async (deal) => (await db.query('SELECT offer_group FROM listing_deals WHERE id = $1', [deal])).rows[0].offer_group;

// The words, per mode: a sale's are the live ones of 0454/0555/0556/0558, byte for byte.
const WORDS = {
  sale: {
    asked: ['dealProposed', 'هل أخذت هذه السلعة؟',
      `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.`],
    yes: ['dealConfirmed', 'تأكيد أخذ سلعتك', `أُغلق إعلان «${TITLE}» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.`],
    no: ['dealDeclined', 'لم يتم تأكيد أخذ السلعة', `رفض الطرف الآخر تأكيد أخذ «${TITLE}». لم يُغلق الإعلان.`],
    withdrawn: ['system', 'سحب صاحب الإعلان طلب التأكيد', `لم يعد مطلوبًا منك تأكيد أخذ «${TITLE}».`],
    voided: ['system', 'أُلغي طلب التأكيد', `لم يعد مطلوبًا منك تأكيد أخذ «${TITLE}»، لأن الإعلان لم يعد معروضًا.`],
    reminded: ['system', 'لم تقيّم بعد', `تم الاتفاق على «${TITLE}». كيف كان التعامل مع البائع؟ تقييمك يظهر للجميع ويساعدهم.`],
  },
  rent: {
    asked: ['dealProposed', 'هل استأجرت هذه السلعة؟',
      `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك استأجرت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.`],
    yes: ['dealConfirmed', 'تأكيد استئجار سلعتك',
      `أُغلق إعلان «${TITLE}» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك. وحين تعود إليك السلعة اختر «متاح للتأجير مرة أخرى» في «عروضي».`],
    no: ['dealDeclined', 'لم يتم تأكيد استئجار السلعة', `رفض الطرف الآخر تأكيد استئجار «${TITLE}». لم يُغلق الإعلان.`],
    withdrawn: ['system', 'سحب صاحب الإعلان طلب التأكيد', `لم يعد مطلوبًا منك تأكيد استئجار «${TITLE}».`],
    voided: ['system', 'أُلغي طلب التأكيد', `لم يعد مطلوبًا منك تأكيد استئجار «${TITLE}»، لأن الإعلان لم يعد معروضًا.`],
    reminded: ['system', 'لم تقيّم بعد', `تم الاتفاق على «${TITLE}». كيف كان التعامل مع المؤجّر؟ تقييمك يظهر للجميع ويساعدهم.`],
  },
};

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
beforeEach(async () => {
  // Each test's goods alone: an earlier test's confirmed deal would be reminded again once rating_reminders is emptied.
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM rating_reminders WHERE account_id IN (${mine})`);
});

describe('0561 S the deal\'s mode', () => {
  test('offer_group is a NOT NULL text bounded to sale, rent and wanted; the app reads it and writes nothing of the table', async () => {
    assert.deepEqual((await db.query(
      `SELECT format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null, a.atthasdef AS has_default
         FROM pg_attribute a WHERE a.attrelid = 'listing_deals'::regclass AND a.attname = 'offer_group'`)).rows,
      [{ type: 'text', not_null: true, has_default: false }]);
    assert.deepEqual((await db.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'listing_deals'::regclass AND conname = 'listing_deals_offer_group_check'`)).rows,
      [{ def: "CHECK ((offer_group = ANY (ARRAY['sale'::text, 'rent'::text, 'wanted'::text])))" }]);
    const priv = async (role, p) => (await db.query(`SELECT has_column_privilege($1, 'listing_deals', 'offer_group', $2) AS v`, [role, p])).rows[0].v;
    assert.deepEqual([await priv('mokawlon_app', 'SELECT'), await priv('mokawlon_app', 'UPDATE'), await priv('mokawlon_app', 'INSERT'),
      await priv('mokawlon_worker', 'UPDATE'), await priv('mokawlon_ro', 'UPDATE')], [true, false, false, false, false]);
  });

  test('a BEFORE INSERT trigger writes it from the listing, whatever the INSERT named; its function is the definers\' alone', async () => {
    assert.deepEqual((await db.query(
      `SELECT pg_get_triggerdef(t.oid) AS def FROM pg_trigger t WHERE t.tgrelid = 'listing_deals'::regclass AND t.tgname = 'listing_deals_mode'`)).rows,
      [{ def: 'CREATE TRIGGER listing_deals_mode BEFORE INSERT ON public.listing_deals FOR EACH ROW EXECUTE FUNCTION trg_listing_deals_mode()' }]);
    const { rows: [f] } = await db.query(`SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'trg_listing_deals_mode'`);
    assert.deepEqual([f.prosecdef, f.proconfig], [true, ['search_path=public']]);
    assert.deepEqual((await db.query(`SELECT proacl::text[] AS acl FROM pg_proc WHERE proname = 'trg_listing_deals_mode'`)).rows[0].acl,
      ['mokawlon_owner=X/mokawlon_owner'], 'nobody but the owner role may run it (PUBLIC included)');
    const write = async (g, named) => (await inEtl(
      // Closed rows (withdrawn), so the one open proposal per buyer does not refuse the second write on a good.
      `INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, state, answered_at${named ? ', offer_group' : ''})
       VALUES ($1, $2, $3, 'x', 'withdrawn', now()${named ? ', $4' : ''}) RETURNING offer_group`,
      named ? [g, ids.seller, ids.a, named] : [g, ids.seller, ids.a])).rows[0].offer_group;
    const rent = await good('rent'); const sale = await good('sale'); const wanted = await good('wanted');
    assert.deepEqual([await write(rent), await write(rent, 'sale'), await write(sale, 'rent'), await write(sale), await write(wanted, 'sale')],
      ['rent', 'rent', 'sale', 'sale', 'wanted']);
  });

  test('the backfill (the migration\'s own statement, on a fixture): an existing deal takes its listing\'s mode', async () => {
    const statement = readFileSync(join(MIGRATIONS, FILE), 'utf8').match(/^UPDATE listing_deals d SET offer_group = l\.offer_group FROM listings l WHERE l\.id = d\.listing_id;$/m);
    assert.ok(statement, 'the backfill statement is not in the migration as written');
    const r = await good('rent');
    const d = await taken(r, ids.a);
    await inEtl(`UPDATE listing_deals SET offer_group = 'sale' WHERE id = $1`, [d]);
    assert.equal(await modeOf(d), 'sale', 'the fixture is not set up');
    await inEtl(statement[0]);
    assert.equal(await modeOf(d), 'rent');
  });
});

describe('0561 N each notice in its receiver\'s inbox, in its mode\'s words', () => {
  for (const mode of ['sale', 'rent']) {
    const w = WORDS[mode];
    test(`${mode}: asked, then the yes (owner told), then the reminder (taker)`, async () => {
      const g = await good(mode);
      const d = await proposed(g, ids.a);
      assert.equal(await modeOf(d), mode);
      assert.deepEqual(await inbox(ids.a), [w.asked]);
      await answer(ids.a, d, true);
      assert.deepEqual(await inbox(ids.seller), [w.yes]);
      await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
      await intoTheWindow(d);
      await sweep();
      assert.deepEqual(await inbox(ids.a), [w.reminded]);
      assert.deepEqual(await inbox(ids.seller), [], 'the seller is reminded of nothing');
    });

    test(`${mode}: the no (owner told)`, async () => {
      const g = await good(mode);
      const d = await proposed(g, ids.a);
      await answer(ids.a, d, false);
      assert.deepEqual(await inbox(ids.seller), [w.no]);
    });

    test(`${mode}: the withdrawal (taker told)`, async () => {
      const g = await good(mode);
      const d = await proposed(g, ids.a);
      await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
      assert.equal((await asApp(ids.seller, 'SELECT * FROM listing_deal_withdraw($1)', [d])).rows[0].outcome, 'withdrawn');
      assert.deepEqual(await inbox(ids.a), [w.withdrawn]);
    });

    test(`${mode}: the void when the owner pauses the good (taker told; a plain row change, not ETL)`, async () => {
      const g = await good(mode);
      await proposed(g, ids.a);
      await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
      await db.query('UPDATE listings SET is_active = false WHERE id = $1', [g]);
      assert.deepEqual(await inbox(ids.a), [w.voided]);
    });
  }
});

describe('0561 M the words are the deal\'s mode, not the listing\'s', () => {
  test('a rental that became a sale is reminded as a rental; a sale that became a rental as a sale', async () => {
    const r = await good('rent');
    const rd = await taken(r, ids.a);
    await becomes(r, 'sale');
    const s = await good('sale');
    const sd = await taken(s, ids.b);
    await becomes(s, 'rent');
    assert.deepEqual([await modeOf(rd), await modeOf(sd)], ['rent', 'sale'], 'a mode edit moved a deal\'s mode');
    await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
    await intoTheWindow(rd); await intoTheWindow(sd);
    await sweep();
    assert.deepEqual([await inbox(ids.a), await inbox(ids.b)], [[WORDS.rent.reminded], [WORDS.sale.reminded]]);
  });
});

describe('0561 C D3: rented, back on offer, rented again', () => {
  test('a confirmed rental leaves the live set; put back it is live, rented again by the same person, and told again as a rental', async () => {
    const g = await good('rent');
    await taken(g, ids.a);
    assert.equal(await live(g), false, 'a rented good is still on the board');
    await backOnOffer(g);
    assert.equal(await live(g), true);
    await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
    const again = await proposed(g, ids.a);
    assert.deepEqual(await inbox(ids.a), [WORDS.rent.asked]);
    await answer(ids.a, again, true);
    assert.deepEqual(await inbox(ids.seller), [WORDS.rent.yes]);
    assert.equal(await live(g), false);
  });
});
