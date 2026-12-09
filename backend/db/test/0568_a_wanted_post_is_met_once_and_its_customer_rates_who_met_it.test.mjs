// منصة مقاولون — 0568 (goods B10, the wanted half, WT1): a wanted post is met once, through the chat, and its customer rates the supplier who met it.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   T  each replaced function is its last migration's body with the counted changes and nothing else (0301's method, file against
//      file, code only), every earlier comment line kept; the database runs the LAST migration's text; who may run each.
//   S  rater_id / rated_id: STORED, generated from the deal's own mode, NOT NULL; the rating's foreign key names them, both ways
//      round, and refuses the reversal; the old unique is gone; the «to rate» index is the rater's.
//   C  W1-W2: a wanted listing's contact is recorded (a wanted property's still is not); the backfill, the migration's own statement
//      on a fixture, writes a door-shaped row and only for a live party of a chat about a wanted listing that is not deleted.
//   D  W4-W12, W30-W34: through the doors on the app role, each notice read in its RECEIVER's inbox, in a wanted post's words.
//   L  W25, W36: a met post never leaves «تم البيع», whoever writes it (the loader passes); keyed on the deal, so an edit of its type
//      does not free it; a post closed by hand, and a sale, still reopen.
//   R  W15-W24: the customer rates the supplier once; the supplier is told, may not rate, replies once; the reminder's words.
//   E  E17 (offrw's yes): a block and a leaving account void a good's deal in its own mode's words; a sale's and a property's are
//      unchanged, byte for byte.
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
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => /^\d{4}_a_wanted_post_is_met_once_and_its_customer_rates_who_met_it\.sql$/.test(f));
const TAG = `q566-${process.pid}-`;
const TITLE = 'مطلوب أسمنت مقاوم للأملاح';
const KEYS = ['customer', 'supplier', 'other', 'nameless'];
const NAMES = { customer: 'عميل الطلب', supplier: 'مورد الطلب', other: 'مورد آخر', nameless: '' };
const ids = {};
/** Each advert's owner, so a proposal is made by whoever published it. */
const ownerOf = new Map();
let db, app, n = 0, city;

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
/** The owner connection as the person, not the loader (what a definer door runs): account_delete's own way (0435). */
const asPerson = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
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

const MODES = {
  wantedBuy: { offer_type: 'wantedBuy', offer_group: 'wanted', quantity: 0, unit_key: null, price_unit: 'unstated' },
  wantedRent: { offer_type: 'wantedRent', offer_group: 'wanted', quantity: 0, unit_key: null, price_unit: 'unstated' },
  sale: { offer_type: 'sale', offer_group: 'sale', quantity: 0, unit_key: null, price_unit: 'total' },
  rent: { offer_type: 'rent', offer_group: 'rent', quantity: 0, unit_key: null, price_unit: 'perDay' },
};
/** An approved, live good of `owner` in `mode` (0561's way), contacted through the door by each of `contacts`. */
async function good(mode, { owner = ids.customer, contacts = ['supplier'] } = {}) {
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
      [owner, `${TAG}${tag}`, TITLE, c.offer_type, c.offer_group, c.quantity, c.unit_key, c.price_unit])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q566-' || $2 || '.webp')`, [g, tag]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  ownerOf.set(g, owner);
  for (const k of contacts) {
    assert.equal((await asApp(ids[k], 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, true, `${k} contacts the good`);
  }
  return g;
}
/** A live property of the customer's (0435's way: three photos, approved, licence current), contacted by the supplier. */
async function property() {
  const slug = `${TAG}p-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [ids.customer, slug, TITLE, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  ownerOf.set(id, ids.customer);
  assert.equal((await asApp(ids.supplier, 'SELECT advert_contact_note($1, $2) AS v', ['property', id])).rows[0].v, true);
  return id;
}
/** The pair's one conversation (made the way the loader makes it). */
async function thread(a, b) {
  const [lo, hi] = [a, b].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2 AND advert_id IS NULL', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
/** The owner proposes the whole of `ad` (a good, or with board 'property' a property) to `who`: the door's row. */
async function propose(ad, who = ids.supplier, { owner = ownerOf.get(ad), board = 'listing', quantity } = {}) {
  await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);
  const args = board === 'listing' && quantity !== undefined ? [ad, await thread(owner, who), quantity] : [ad, await thread(owner, who)];
  const fn = board === 'listing' ? (args.length === 3 ? 'listing_deal_propose($1, $2, $3)' : 'listing_deal_propose($1, $2)') : 'property_deal_propose($1, $2)';
  return (await asApp(owner, `SELECT * FROM ${fn}`, args)).rows[0];
}
async function proposed(ad, who = ids.supplier, opts = {}) {
  const p = await propose(ad, who, opts);
  assert.equal(p.outcome, 'proposed');
  return p.deal_id;
}
const answer = async (who, deal, yes) => (await asApp(who, 'SELECT * FROM listing_deal_answer($1, $2)', [deal, yes])).rows[0];
const met = async (g, who = ids.supplier) => { const d = await proposed(g, who); assert.equal((await answer(who, d, true)).outcome, 'confirmed'); return d; };
/** What `who` was told, oldest first, as [type, title, body]. */
const inbox = async (who) => (await db.query(
  'SELECT type::text AS type, title, body FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows
  .map((r) => [r.type, r.title, r.body]);
const clear = () => inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
const live = async (g) => (await db.query('SELECT 1 FROM listings_live WHERE id = $1', [g])).rowCount === 1;
const status = async (g) => (await db.query('SELECT deal_status::text AS s FROM listings WHERE id = $1', [g])).rows[0].s;
const rate = async (who, deal, stars = 4.5, body = 'تعامل ممتاز') =>
  (await asApp(who, 'SELECT * FROM listing_review_write($1, $2, $3)', [deal, stars, body])).rows[0];
const can = async (who, deal, fn = 'listing_review_can_write') => (await asApp(who, `SELECT ${fn}($1) AS v`, [deal])).rows[0].v;
const sweep = () => db.query('SELECT rating_reminders_sweep(200) AS n');
const intoTheWindow = (deal) => inEtl(
  `UPDATE listing_deals SET answered_at = now() - interval '5 days', proposed_at = now() - interval '5.5 days' WHERE id = $1`, [deal]);
/** An error's code and constraint, or 'ok'. */
const refusal = async (p) => { try { await p; return 'ok'; } catch (e) { return `${e.code}:${e.constraint ?? ''}`; } };

// The words (goods/wanted PLAN v3 §6), a wanted post's; a sale's and a rental's are 0561's, byte for byte.
const W = {
  asked: ['dealProposed', 'هل لبّيت هذا الطلب؟',
    `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك لبّيت طلبه. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.`],
  yes: ['dealConfirmed', 'تأكيد تلبية طلبك', `أُغلق طلبك «${TITLE}» نهائيًا بعد تأكيد الطرف الآخر، ويمكنك الآن تقييمه.`],
  no: ['dealDeclined', 'لم يتم تأكيد تلبية الطلب', `رفض الطرف الآخر تأكيد تلبية «${TITLE}». لم يُغلق طلبك.`],
  withdrawn: ['system', 'سحب صاحب الإعلان طلب التأكيد', `لم يعد مطلوبًا منك تأكيد تلبية «${TITLE}».`],
  voided: ['system', 'أُلغي طلب التأكيد', `لم يعد مطلوبًا منك تأكيد تلبية «${TITLE}»، لأن الطلب لم يعد معروضًا.`],
  remindedBuy: ['system', 'لم تقيّم بعد', `تم الاتفاق على «${TITLE}». كيف كان التعامل مع البائع؟ تقييمك يظهر للجميع ويساعدهم.`],
  remindedRent: ['system', 'لم تقيّم بعد', `تم الاتفاق على «${TITLE}». كيف كان التعامل مع المؤجّر؟ تقييمك يظهر للجميع ويساعدهم.`],
  reserved: ['listingUpdate', 'أصبح الطلب قيد الاتفاق', `الطلب "${TITLE}" قيد الاتفاق الآن.`],
};
// E17, per mode: the verb a block's and a leaving account's notices say (a property's and a sale's «أخذ», as before 0568).
const VERB = { wantedBuy: 'تلبية', wantedRent: 'تلبية', rent: 'استئجار', sale: 'أخذ', property: 'أخذ' };
const blockedOwnerWords = (v) => ['system', 'أُلغي طلب التأكيد', `أُلغي طلب تأكيد ${v} «${TITLE}». يمكنك اختيار شخص آخر.`];
const blockedTakerWords = (v) => ['system', 'أُلغي طلب التأكيد', `لم يعد مطلوبًا منك تأكيد ${v} «${TITLE}».`];
const leftWords = (v) => ['system', 'أُلغي طلب التأكيد', `لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد ${v} «${TITLE}». يمكنك اختيار شخص آخر.`];
// 0467's notice to the person blocked, unchanged here; it lands in the same transaction as the void, so the two share created_at and
// their order is the ids': the blocked person's inbox is compared sorted.
const BLOCKED = ['system', 'تم حظرك', 'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.'];
const sorted = (xs) => [...xs].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, NAMES[k]])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
beforeEach(async () => {
  // Each test's adverts and inboxes alone; a leaving account of an earlier test is back.
  await inEtl(`UPDATE accounts SET deleted_at = NULL WHERE id IN (${mine})`);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`);
  await inEtl(`DELETE FROM listings WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`);
  await clear();
  await inEtl(`DELETE FROM rating_reminders WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);
});

// =====================================================================================================================================
describe('0568 T each replaced function is its last body with the counted changes; the database runs the last migration\'s', () => {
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
  const code = (s) => s.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  const comments = (s) => s.split('\n').filter((l) => /^\s*--/.test(l));
  const L = (...lines) => lines.join('\n') + '\n';
  const WISH_ASKED = "'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك لبّيت طلبه. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.'";
  // The changes, written here apart from the migration (the scratch generator that wrote it carries its own copy).
const SWAPS = {
    listing_deal_propose: [
      // the refusal goes: a wanted post is agreed through the chat too.
      ["  IF l.offer_group = 'wanted' THEN outcome := 'wanted'; RETURN; END IF;\n",
        L('  -- 0568 (goods B10, the wanted half): a wanted post is agreed here too: its customer asks the supplier who met it, who',
          '  -- answers as a taker does. It is taken whole (listing_takes_in_part), so one open proposal per post.')],
      ["          CASE WHEN l.offer_group = 'rent' THEN 'هل استأجرت هذه السلعة؟' ELSE 'هل أخذت هذه السلعة؟' END,\n",
        L('          -- 0568: a wanted post\'s words: the supplier met the customer\'s request, and the yes closes it for good.',
          "          CASE WHEN l.offer_group = 'wanted' THEN 'هل لبّيت هذا الطلب؟' WHEN l.offer_group = 'rent' THEN 'هل استأجرت هذه السلعة؟' ELSE 'هل أخذت هذه السلعة؟' END,")],
      ['          CASE WHEN v_q IS NULL\n',
        L("          CASE WHEN l.offer_group = 'wanted'",
          `               THEN ${WISH_ASKED}`,
          '               WHEN v_q IS NULL')],
    ],
    listing_deal_answer: [
      ["              CASE WHEN d.offer_group = 'rent' THEN 'تأكيد استئجار سلعتك' ELSE 'تأكيد أخذ سلعتك' END,\n",
        L('              -- 0568: a wanted post\'s: met for good, and its customer may rate the supplier now.',
          "              CASE WHEN d.offer_group = 'wanted' THEN 'تأكيد تلبية طلبك' WHEN d.offer_group = 'rent' THEN 'تأكيد استئجار سلعتك' ELSE 'تأكيد أخذ سلعتك' END,")],
      ["              CASE WHEN d.quantity IS NULL\n                   THEN 'أُغلق إعلان «'",
        L("              CASE WHEN d.offer_group = 'wanted'",
          "                   THEN 'أُغلق طلبك «' || notice_cut(d.listing_title, 40) || '» نهائيًا بعد تأكيد الطرف الآخر، ويمكنك الآن تقييمه.'",
          '                   WHEN d.quantity IS NULL') + "                   THEN 'أُغلق إعلان «'"],
      ["            CASE WHEN d.offer_group = 'rent' THEN 'لم يتم تأكيد استئجار السلعة' ELSE 'لم يتم تأكيد أخذ السلعة' END,\n",
        L('            -- 0568: a wanted post\'s.',
          "            CASE WHEN d.offer_group = 'wanted' THEN 'لم يتم تأكيد تلبية الطلب' WHEN d.offer_group = 'rent' THEN 'لم يتم تأكيد استئجار السلعة' ELSE 'لم يتم تأكيد أخذ السلعة' END,")],
      ["            CASE WHEN d.quantity IS NULL\n                 THEN 'رفض الطرف الآخر تأكيد '",
        L("            CASE WHEN d.offer_group = 'wanted'",
          "                 THEN 'رفض الطرف الآخر تأكيد تلبية «' || notice_cut(d.listing_title, 40) || '». لم يُغلق طلبك.'",
          '                 WHEN d.quantity IS NULL') + "                 THEN 'رفض الطرف الآخر تأكيد '"],
    ],
    listing_deal_withdraw: [
      ["          -- 0561: a rental's words.\n", L("          -- 0561: a rental's words.", "          -- 0568: a wanted post's.")],
      ["CASE WHEN d.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END",
        "CASE WHEN d.offer_group = 'wanted' THEN 'تلبية' WHEN d.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END"],
    ],
    trg_listings_void_deals: [
      ["         -- 0561: a rental's words.\n", L("         -- 0561: a rental's words.", "         -- 0568: a wanted post's (its customer's request left the board).")],
      ["CASE WHEN v.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END\n",
        "CASE WHEN v.offer_group = 'wanted' THEN 'تلبية' WHEN v.offer_group = 'rent' THEN 'استئجار' ELSE 'أخذ' END\n"],
      ["|| ' «' || notice_cut(v.listing_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',\n",
        "|| ' «' || notice_cut(v.listing_title, 40) || '»، لأن ' || CASE WHEN v.offer_group = 'wanted' THEN 'الطلب' ELSE 'الإعلان' END || ' لم يعد معروضًا.',\n"],
    ],
    advert_contact_note: [
      ["    SELECT l.owner_id INTO owner FROM listings_live l WHERE l.id = p_advert AND l.offer_group <> 'wanted';\n",
        L('    -- 0568 (goods B10, the wanted half): a wanted listing too: its customer agrees in the chat with the supplier who met it.',
          '    -- A wanted property is still not recorded (the property door refuses it).',
          '    SELECT l.owner_id INTO owner FROM listings_live l WHERE l.id = p_advert;')],
    ],
    listing_review_can_write: [
      ['d.taker_id = app_account_id()', 'd.rater_id = app_account_id()'],
    ],
    listing_review_asks: [
      ['WHERE d.id = p_deal AND d.taker_id = app_account_id()', 'WHERE d.id = p_deal AND d.rater_id = app_account_id()'],
      ['AND n.taker_id = d.taker_id', 'AND n.rater_id = d.rater_id'],
    ],
    listing_review_open: [
      ['AND r.rater_id = d.taker_id AND NOT r.per_deal', 'AND r.rater_id = d.rater_id AND NOT r.per_deal'],
    ],
    listing_review_write: [
      ['d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_per_deal boolean; my_name text;',
        'd listing_deals%ROWTYPE; v_listing uuid; v_rated uuid; v_per_deal boolean; my_name text;'],
      ['  SELECT x.listing_id, x.owner_id INTO v_listing, v_owner FROM listing_deals x WHERE x.id = p_deal AND x.taker_id = me;\n',
        L('  -- 0568 (goods B10, the wanted half): the deal\'s rater (rater_id: a sale\'s or a rental\'s taker, a wanted post\'s customer)',
          '  -- rates its rated (rated_id), whose account is locked first, as the publisher\'s was.',
          '  SELECT x.listing_id, x.rated_id INTO v_listing, v_rated FROM listing_deals x WHERE x.id = p_deal AND x.rater_id = me;')],
      ['  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;\n', '  PERFORM 1 FROM accounts WHERE id = v_rated FOR KEY SHARE;\n'],
      ['VALUES (d.id, d.listing_id, d.owner_id, me, p_rate,', 'VALUES (d.id, d.listing_id, d.rated_id, me, p_rate,'],
      ['FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL;', 'FROM accounts a WHERE a.id = d.rated_id AND a.deleted_at IS NULL;'],
    ],
    listing_review_reply: [
      ["  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;\n",
        L('  -- 0568 (goods B10, the wanted half): the supplier who met a wanted post owns no advert; nameless, they are «أحد المستخدمين»,',
          '  -- as a nameless rater is (0562).',
          "  SELECT coalesce(nullif(app_trim(name), ''),",
          "                  CASE WHEN (SELECT x.offer_group FROM listing_deals x WHERE x.id = r.deal_id) = 'wanted' THEN 'أحد المستخدمين' ELSE 'صاحب الإعلان' END)",
          '    INTO v_name FROM accounts WHERE id = me;')],
    ],
    rating_reminders_sweep: [
      ["    (SELECT 'good', d.id, d.taker_id, CASE WHEN d.offer_group = 'rent' THEN 'renter' ELSE 'taker' END, -- 0561\n",
        L("    -- 0568 (goods B10, the wanted half): the deal's rater is reminded (a wanted post's customer), of the person who rented to",
          "    -- them («المؤجّر»: a rental, or a post wanted to rent) or sold to them («البائع»).",
          "    (SELECT 'good', d.id, d.rater_id,",
          "            CASE WHEN d.offer_group = 'rent' OR (d.offer_group = 'wanted' AND l.offer_type = 'wantedRent') THEN 'renter' ELSE 'taker' END, -- 0561")],
      [L('       JOIN accounts me ON me.id = d.taker_id AND me.deleted_at IS NULL',
        '       JOIN accounts them ON them.id = d.owner_id AND them.deleted_at IS NULL',
        "       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat) c"),
      L('       JOIN accounts me ON me.id = d.rater_id AND me.deleted_at IS NULL',
        '       JOIN accounts them ON them.id = d.rated_id AND them.deleted_at IS NULL',
        "       CROSS JOIN LATERAL (SELECT deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat) c")],
      ['                             WHERE e.listing_id = d.listing_id AND e.taker_id = d.taker_id\n',
        '                             WHERE e.listing_id = d.listing_id AND e.rater_id = d.rater_id\n'],
      ["        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'good' AND m.thing_id = d.id AND m.account_id = d.taker_id)\n",
        "        AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'good' AND m.thing_id = d.id AND m.account_id = d.rater_id)\n"],
    ],
    // E17 (offrw's yes, 9 Dec 2026: «(a) yes. Goods restates trg_blocks_tell and account_delete … changing only the goods deal words»).
    trg_blocks_tell: [
      ["                deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat),\n",
        "                deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat, NULL::text AS mode),\n"],
      ["                deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat),\n",
        "                deal_conversation(d.owner_id, d.taker_id, 'listing', d.listing_id) AS chat, d.offer_group AS mode),\n"],
      ['      SELECT owner_id, advert_id, title, kind, chat FROM vp\n', '      SELECT owner_id, advert_id, title, kind, chat, mode FROM vp\n'],
      ['      SELECT owner_id, advert_id, title, kind, chat FROM vl)\n', '      SELECT owner_id, advert_id, title, kind, chat, mode FROM vl)\n'],
      [L('           CASE WHEN v.owner_id = NEW.blocked_id',
        "                THEN 'أُلغي طلب تأكيد أخذ «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.'",
        "                ELSE 'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(v.title, 40) || '».' END,"),
      L("           -- 0568 (goods B10, E17): a good's deal in its own mode's words (0561's copy on the deal): «تلبية» for a wanted post,",
        "           -- «استئجار» for a rental. A sale's and a property's (mode NULL) are unchanged, byte for byte.",
        '           CASE WHEN v.owner_id = NEW.blocked_id',
        "                THEN 'أُلغي طلب تأكيد ' || CASE v.mode WHEN 'wanted' THEN 'تلبية' WHEN 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.'",
        "                ELSE 'لم يعد مطلوبًا منك تأكيد ' || CASE v.mode WHEN 'wanted' THEN 'تلبية' WHEN 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(v.title, 40) || '».' END,")],
    ],
    account_delete: [
      ["    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat),\n",
        "    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat, NULL::text AS mode),\n"],
      ["    RETURNING owner_id, listing_id, listing_title, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat),\n",
        "    RETURNING owner_id, listing_id, listing_title, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat, offer_group AS mode),\n"],
      [L('  voided (owner_id, target_type, target_id, title, chat) AS (',
        "    SELECT owner_id, 'property'::notification_target, property_id, property_title, chat FROM voided_properties",
        '    UNION ALL',
        "    SELECT owner_id, 'listing'::notification_target, listing_id, listing_title, chat FROM voided_listings)"),
      L('  voided (owner_id, target_type, target_id, title, chat, mode) AS (',
        "    SELECT owner_id, 'property'::notification_target, property_id, property_title, chat, mode FROM voided_properties",
        '    UNION ALL',
        "    SELECT owner_id, 'listing'::notification_target, listing_id, listing_title, chat, mode FROM voided_listings)")],
      ["         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.',\n",
        L("         -- 0568 (goods B10, E17): a good's deal in its own mode's words (0561's copy on the deal): «تلبية» for a wanted post,",
          "         -- «استئجار» for a rental. A sale's and a property's (mode NULL) are unchanged, byte for byte.",
          "         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد ' || CASE v.mode WHEN 'wanted' THEN 'تلبية' WHEN 'rent' THEN 'استئجار' ELSE 'أخذ' END || ' «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.',")],
    ],
  };
  // Who may run each, as live before 0568: the app's doors, the worker's sweep, and the definers' own.
  const APP = ['mokawlon_app=X/mokawlon_owner', 'mokawlon_owner=X/mokawlon_owner'];
  const OWNER = ['mokawlon_owner=X/mokawlon_owner'];
  const ACL = {
    listing_deal_propose: APP, listing_deal_answer: APP, listing_deal_withdraw: APP, advert_contact_note: APP, listing_review_can_write: APP,
    listing_review_asks: APP, listing_review_write: APP, listing_review_reply: APP, trg_listings_void_deals: OWNER, listing_review_open: OWNER,
    trg_blocks_tell: OWNER, account_delete: OWNER, rating_reminders_sweep: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_worker=X/mokawlon_owner'],
  };

  for (const [name, swaps] of Object.entries(SWAPS)) {
    test(`${name}: the last body before 0568 with ${swaps.length} counted change(s), its comment lines kept; installed; who may run it`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `${name}: no earlier definition`);
      let want = earlier.body;
      for (const [from, to] of swaps) {
        assert.equal(want.split(from).length - 1, 1, `${JSON.stringify(from.slice(0, 70))} is not in ${earlier.file}'s ${name} once`);
        want = want.split(from).join(to);
      }
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1, `${FILE} states ${name} once`);
      assert.equal(code(mine[0]), code(want), `${FILE}'s ${name} is not ${earlier.file}'s with the counted changes`);
      const kept = comments(mine[0]);
      for (const line of comments(earlier.body)) assert.ok(kept.includes(line), `${earlier.file}'s comment line is gone: ${line}`);
      assert.ok(!mine[0].includes('اً'), 'a body writes «اً», not «ًا»');
      const { rows } = await db.query(
        "SELECT p.prosrc, p.prosecdef, p.proconfig, p.proacl::text[] AS acl FROM pg_proc p WHERE p.proname = $1 AND p.pronamespace = 'public'::regnamespace", [name]);
      assert.equal(rows.length, 1, `one ${name}`);
      // The LAST migration that states it is the installed one: this file's until a later one restates it, whose own test holds it.
      const last = lastDefinition(name, FILES);
      assert.equal(rows[0].prosrc, last.file === FILE ? mine[0] : last.body, `the database does not run ${last.file}'s text`);
      // A definer stays a definer; listing_review_open stays an invoker, read only inside definers (0558).
      assert.deepEqual([rows[0].prosecdef, rows[0].proconfig], [name !== 'listing_review_open', ['search_path=public']]);
      assert.deepEqual([...rows[0].acl].sort(), [...ACL[name]].sort(), `${name}: who may run it`);
    });
  }
});

// =====================================================================================================================================
describe('0568 K the comments the file states are the ones the database holds', () => {
  /** Every `COMMENT ON FUNCTION|COLUMN <target> IS '…';` in `file`, its literal joined across lines and its quotes undone (0450's reader). */
  const stated = (file) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const out = [];
    for (const m of sql.matchAll(/^COMMENT ON (FUNCTION|COLUMN) (\S+?(?:\([^)]*\))?) IS\s/gm)) {
      let i = sql.indexOf("'", m.index + m[0].length - 1), text = '';
      for (;;) {
        let j = i + 1;
        for (;;) { const q = sql.indexOf("'", j); if (sql[q + 1] === "'") { j = q + 2; } else { text += sql.slice(i + 1, q).replaceAll("''", "'"); i = q; break; } }
        const rest = /^\s*/.exec(sql.slice(i + 1))[0];
        if (sql[i + 1 + rest.length] === "'" && rest.includes('\n')) { i = i + 1 + rest.length; continue; }
        break;
      }
      out.push({ on: m[1], target: m[2], text });
    }
    return out;
  };

  test('each of the ten (two columns, eight functions) is installed word for word, and none is empty', async () => {
    const all = stated(FILE);
    assert.deepEqual(all.map((c) => c.target), [
      'listing_deals.rater_id', 'listing_deals.rated_id', 'trg_listings_met_wish_stays_closed()', 'advert_contact_note(text, uuid)',
      'listing_deal_propose(uuid, uuid, numeric)', 'listing_deal_answer(uuid, boolean)', 'listing_review_open(uuid)',
      'listing_review_can_write(uuid)', 'listing_review_write(uuid, numeric, text)', 'listing_review_reply(uuid, text)']);
    for (const { on, target, text } of all) {
      assert.ok(text.length > 40 && !/COMMENT ON|REVOKE|GRANT|;\s*$/.test(text), `${target}: the literal was not read alone: ${text.slice(-60)}`);
      // A later migration that states the same target again is the one installed (0570 restates advert_contact_note's: a wanted
      // property is recorded too); its own test holds it, as T holds a body.
      const later = FILES.filter((f) => f > FILE).flatMap((f) => stated(f)).filter((c) => c.target === target);
      const { rows: [r] } = on === 'FUNCTION'
        ? await db.query("SELECT obj_description($1::regprocedure, 'pg_proc') AS c", [target])
        : await db.query('SELECT col_description($1::regclass, a.attnum) AS c FROM pg_attribute a WHERE a.attrelid = $1::regclass AND a.attname = $2',
          target.split('.'));
      assert.equal(r.c, later.length ? later.at(-1).text : text, `${target}: the database holds another comment`);
    }
  });
});

// =====================================================================================================================================
describe('0568 S who rates whom, on the deal', () => {
  test('rater_id / rated_id: uuid, STORED, generated from the deal\'s mode, NOT NULL; the app reads them; nobody writes them', async () => {
    const { rows } = await db.query(
      `SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS type, a.attgenerated::text AS gen, a.attnotnull AS not_null,
              pg_get_expr(d.adbin, d.adrelid) AS expr
         FROM pg_attribute a JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = 'listing_deals'::regclass AND a.attname IN ('rater_id', 'rated_id') ORDER BY 1`);
    const flat = (s) => s.replace(/\s+/g, ' ').trim();
    assert.deepEqual(rows.map((r) => [r.attname, r.type, r.gen, r.not_null, flat(r.expr)]), [
      ['rated_id', 'uuid', 's', true, "CASE WHEN (offer_group = 'wanted'::text) THEN taker_id ELSE owner_id END"],
      ['rater_id', 'uuid', 's', true, "CASE WHEN (offer_group = 'wanted'::text) THEN owner_id ELSE taker_id END"],
    ]);
    const priv = async (role, col, p) => (await db.query(`SELECT has_column_privilege($1, 'listing_deals', $2, $3) AS v`, [role, col, p])).rows[0].v;
    for (const col of ['rater_id', 'rated_id']) {
      assert.deepEqual([await priv('mokawlon_app', col, 'SELECT'), await priv('mokawlon_app', col, 'UPDATE'), await priv('mokawlon_app', col, 'INSERT'),
        await priv('mokawlon_worker', col, 'SELECT'), await priv('mokawlon_ro', col, 'SELECT')], [true, false, false, false, false], col);
    }
  });

  test('a deal\'s rater is its taker on a sale or a rental, its owner (the customer) on a wanted post; a caller\'s value is refused', async () => {
    const parties = async (deal) => (await db.query('SELECT rater_id, rated_id FROM listing_deals WHERE id = $1', [deal])).rows[0];
    const w = await met(await good('wantedBuy'));
    const s = await met(await good('sale', { owner: ids.other, contacts: ['supplier'] }), ids.supplier);
    assert.deepEqual(await parties(w), { rater_id: ids.customer, rated_id: ids.supplier });
    assert.deepEqual(await parties(s), { rater_id: ids.supplier, rated_id: ids.other });
    assert.equal(await refusal(inEtl(`UPDATE listing_deals SET rater_id = $2 WHERE id = $1`, [w, ids.supplier])), '428C9:');
  });

  test('the rating\'s foreign key names the deal\'s rater and rated: each orientation stands, each reversal is refused', async () => {
    const { rows: [fk] } = await db.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'listing_reviews'::regclass AND conname = 'listing_reviews_deal_parties'`);
    assert.equal(fk.def, 'FOREIGN KEY (deal_id, subject_id, rater_id, listing_id) REFERENCES listing_deals(id, rated_id, rater_id, listing_id) ON DELETE CASCADE');
    assert.deepEqual((await db.query(
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'listing_deals'::regclass AND contype = 'u'`)).rows,
      [{ conname: 'listing_deals_rating_parties', def: 'UNIQUE (id, rated_id, rater_id, listing_id)' }], 'the old listing_deals_parties is gone');
    const review = (deal, listing, subject, rater) => inEtl(
      `INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate, per_deal) VALUES ($1, $2, $3, $4, 4, false)`, [deal, listing, subject, rater]);
    const wg = await good('wantedBuy'); const w = await met(wg);
    const sg = await good('sale', { owner: ids.other, contacts: ['supplier'] }); const s = await met(sg, ids.supplier);
    assert.equal(await refusal(review(w, wg, ids.customer, ids.supplier)), '23503:listing_reviews_deal_parties', 'a supplier rating the customer');
    assert.equal(await refusal(review(s, sg, ids.supplier, ids.other)), '23503:listing_reviews_deal_parties', 'a seller rating the buyer');
    assert.equal(await refusal(review(w, wg, ids.supplier, ids.customer)), 'ok');
    assert.equal(await refusal(review(s, sg, ids.other, ids.supplier)), 'ok');
  });

  test('the «to rate» list\'s index is the rater\'s, ending in id; the taker\'s is gone', async () => {
    const { rows } = await db.query(`SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'listing_deals' AND indexname LIKE 'listing_deals_%_confirmed' ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.indexname, r.indexdef]), [['listing_deals_rater_confirmed',
      "CREATE INDEX listing_deals_rater_confirmed ON public.listing_deals USING btree (rater_id, proposed_at DESC, id DESC) WHERE (state = 'confirmed'::property_deal_state)"]]);
  });
});

// =====================================================================================================================================
describe('0568 C a wanted listing\'s supplier is recorded, and the chats from before are backfilled door-shaped', () => {
  const contactOf = async (g, who) => (await db.query(
    `SELECT kind, advert_id, owner_id, other_id, first_at FROM advert_contacts WHERE kind = 'listing' AND advert_id = $1 AND other_id = $2`, [g, who])).rows;

  // A wanted property is recorded too since 0570 (wanted properties), whose own test holds it; this one keeps to listings.
  test('W1: the door records a live wanted listing; it still refuses one\'s own post, and a post off the board', async () => {
    const g = await good('wantedBuy', { contacts: [] });
    assert.equal((await asApp(ids.supplier, 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, true);
    assert.equal((await contactOf(g, ids.supplier)).length, 1);
    assert.equal((await asApp(ids.customer, 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, false, 'one\'s own post');
    await db.query('UPDATE listings SET is_active = false WHERE id = $1', [g]);
    assert.equal((await asApp(ids.other, 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, false, 'off the board');
  });

  test('W2: the backfill, the migration\'s own statement: a door-shaped row from the chat\'s start, once, for a live party only', async () => {
    const statement = readFileSync(join(MIGRATIONS, FILE), 'utf8').match(
      /^INSERT INTO advert_contacts \(kind, advert_id, owner_id, other_id, first_at\)$[\s\S]*?^ON CONFLICT \(kind, advert_id, other_id\) DO NOTHING;$/m);
    assert.ok(statement, 'the backfill statement is not in the migration as written');
    const g = await good('wantedRent', { contacts: ['supplier'] });     // the door's row
    const sale = await good('sale', { contacts: [] });
    const gone = await good('wantedBuy', { contacts: [] });
    const chat = (a, b, ad, at) => inEtl(
      `INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, opened_by, created_at)
       VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'listing', $3, $2, $4) RETURNING created_at`, [a, b, ad, at]);
    const at = '2026-12-01T09:30:00.123Z';
    await chat(ids.customer, ids.other, g, at);                          // a chat from before: backfilled
    await chat(ids.customer, ids.nameless, sale, at);                     // about a sale: not this backfill's
    await chat(ids.customer, ids.nameless, gone, at);                     // about a deleted post: nothing
    await inEtl('UPDATE listings SET deleted_at = now() WHERE id = $1', [gone]);
    await chat(ids.other, ids.nameless, g, at);                           // two people, neither the post's owner: nothing
    await chat(ids.customer, ids.supplier, g, at);                        // the door's row already there: kept as it is
    const doorRow = (await contactOf(g, ids.supplier))[0];
    await inEtl(statement[0]);
    await inEtl(statement[0]);                                            // twice: nothing more
    const back = await contactOf(g, ids.other);
    assert.equal(back.length, 1);
    assert.deepEqual(Object.keys(back[0]), Object.keys(doorRow), 'the backfill writes the door\'s columns');
    assert.deepEqual({ ...back[0], other_id: null, first_at: null }, { ...doorRow, other_id: null, first_at: null }, 'kind, advert and owner as the door\'s');
    assert.equal(back[0].first_at.toISOString(), at, 'from the chat\'s start');
    assert.deepEqual(await contactOf(g, ids.supplier), [doorRow], 'the door\'s row is kept as it was');
    assert.deepEqual([(await contactOf(sale, ids.nameless)).length, (await contactOf(gone, ids.nameless)).length, (await contactOf(g, ids.nameless)).length], [0, 0, 0]);
    // A party who has left records nothing either: on g2 the one who left is the supplier, on g3 the customer whose post it is.
    const g2 = await good('wantedBuy', { contacts: [] });
    const g3 = await good('wantedBuy', { owner: ids.other, contacts: [] });
    await chat(ids.customer, ids.other, g2, at);
    await chat(ids.other, ids.customer, g3, at);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.other]);
    await inEtl(statement[0]);
    assert.deepEqual([(await contactOf(g2, ids.other)).length, (await contactOf(g3, ids.customer)).length], [0, 0],
      'a supplier who left, a customer who left');
  });
});

// =====================================================================================================================================
describe('0568 D through the doors, each notice in its receiver\'s inbox, in a wanted post\'s words', () => {
  test('W4-W5: asked (the supplier), then the yes: closed for good, off the board, the customer told and asked to rate', async () => {
    const g = await good('wantedBuy');
    const d = await proposed(g);
    assert.deepEqual(await inbox(ids.supplier), [W.asked]);
    assert.deepEqual((await db.query('SELECT offer_group, owner_id, taker_id FROM listing_deals WHERE id = $1', [d])).rows[0],
      { offer_group: 'wanted', owner_id: ids.customer, taker_id: ids.supplier });
    await clear();
    assert.equal((await answer(ids.supplier, d, true)).outcome, 'confirmed');
    assert.deepEqual(await inbox(ids.customer), [W.yes]);
    assert.deepEqual([await status(g), await live(g)], ['sold', false]);
    assert.deepEqual([await can(ids.customer, d), await can(ids.customer, d, 'listing_review_asks'), await can(ids.supplier, d)], [true, true, false]);
  });

  test('W8: the no: the customer told, the post stays open, and the same supplier may be asked again', async () => {
    const g = await good('wantedRent');
    const d = await proposed(g);
    await clear();
    assert.equal((await answer(ids.supplier, d, false)).outcome, 'declined');
    assert.deepEqual(await inbox(ids.customer), [W.no]);
    assert.deepEqual([await status(g), await live(g)], ['available', true]);
    assert.equal((await propose(g)).outcome, 'proposed');
  });

  test('W9: the withdrawal: the supplier told', async () => {
    const g = await good('wantedBuy');
    const d = await proposed(g);
    await clear();
    assert.equal((await asApp(ids.customer, 'SELECT * FROM listing_deal_withdraw($1)', [d])).rows[0].outcome, 'withdrawn');
    assert.deepEqual(await inbox(ids.supplier), [W.withdrawn]);
  });

  test('W10: the post leaves the board while asked (paused: a plain row change): voided, the supplier told', async () => {
    const g = await good('wantedBuy');
    const d = await proposed(g);
    await clear();
    await db.query('UPDATE listings SET is_active = false WHERE id = $1', [g]);
    assert.deepEqual(await inbox(ids.supplier), [W.voided]);
    assert.equal((await db.query('SELECT state::text AS s FROM listing_deals WHERE id = $1', [d])).rows[0].s, 'voided');
  });

  test('W30-W33: one open request per post; only its customer asks, and only someone who contacted it; it is taken whole', async () => {
    const g = await good('wantedBuy', { contacts: ['supplier', 'other'] });
    assert.equal((await propose(g, ids.supplier, { quantity: '5' })).outcome, 'whole_only');
    await proposed(g);
    assert.equal((await propose(g, ids.other)).outcome, 'already_proposed', 'another supplier while one is asked');
    assert.equal((await propose(g, ids.customer, { owner: ids.supplier })).outcome, 'unknown', 'a supplier proposing');
    const g2 = await good('wantedBuy', { contacts: [] });
    assert.equal((await propose(g2, ids.nameless)).outcome, 'unknown', 'someone who never contacted the post');
  });

  test('W34: «قيد الاتفاق» tells the suppliers who contacted the post (now recorded)', async () => {
    const g = await good('wantedBuy');
    await clear();
    await asApp(ids.customer, `UPDATE listings SET deal_status = 'reserved' WHERE id = $1`, [g]);
    assert.deepEqual(await inbox(ids.supplier), [W.reserved]);
  });
});

// =====================================================================================================================================
describe('0568 L a met post stays closed', () => {
  const reopen = (g, to = 'available') => `UPDATE listings SET deal_status = '${to}' WHERE id = '${g}'`;

  test('W25: its customer cannot reopen it, nor can the owner connection; the loader passes, as through every guard', async () => {
    const g = await good('wantedBuy');
    await met(g);
    assert.equal(await refusal(asApp(ids.customer, reopen(g))), '23514:wish_met');
    assert.equal(await refusal(asApp(ids.customer, reopen(g, 'reserved'))), '23514:wish_met');
    assert.equal(await refusal(db.query(reopen(g))), '23514:wish_met');
    assert.equal(await status(g), 'sold');
    assert.equal(await refusal(inEtl(reopen(g))), 'ok');
  });

  test('the lock keys on the deal: a met post whose type was edited to a sale still stays closed', async () => {
    const g = await good('wantedRent');
    await met(g);
    await inEtl(`UPDATE listings SET offer_type = 'sale', offer_group = 'sale' WHERE id = $1`, [g]);
    assert.equal(await refusal(asApp(ids.customer, reopen(g))), '23514:wish_met');
  });

  // The owner connection, as the app's own door would after Nafath: the person's own write meets nafath_gate first on a fixture account.
  test('W36: a wanted post closed by hand (no deal), and a sale taken, still reopen; delete and pause a met post do not need to', async () => {
    const hand = await good('wantedBuy', { contacts: [] });
    await inEtl(`UPDATE listings SET deal_status = 'sold' WHERE id = $1`, [hand]);
    assert.equal(await refusal(db.query(reopen(hand))), 'ok');
    const s = await good('sale', { owner: ids.other, contacts: ['supplier'] });
    await met(s, ids.supplier);
    assert.equal(await refusal(db.query(reopen(s))), 'ok');
    const g = await good('wantedBuy');
    await met(g);
    assert.equal(await refusal(asApp(ids.customer, `UPDATE listings SET is_active = false WHERE id = '${g}'`)), 'ok');
    assert.equal(await refusal(db.query(`UPDATE listings SET deleted_at = now() WHERE id = '${g}'`)), 'ok');
  });

  test('the trigger: BEFORE UPDATE OF deal_status, only leaving «تم البيع», first in name among the row\'s BEFORE triggers on that move', async () => {
    const { rows: [t] } = await db.query(`SELECT pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgrelid = 'listings'::regclass AND tgname = 'listings_met_wish_stays_closed'`);
    assert.equal(t.def, "CREATE TRIGGER listings_met_wish_stays_closed BEFORE UPDATE OF deal_status ON public.listings FOR EACH ROW WHEN (((old.deal_status = 'sold'::listing_deal_status) AND (new.deal_status IS DISTINCT FROM 'sold'::listing_deal_status))) EXECUTE FUNCTION trg_listings_met_wish_stays_closed()");
    const { rows } = await db.query(
      `SELECT tgname FROM pg_trigger WHERE tgrelid = 'listings'::regclass AND NOT tgisinternal AND tgtype & 2 = 2 AND tgtype & 16 = 16 ORDER BY tgname`);
    const before = rows.map((r) => r.tgname).filter((x) => ['listings_met_wish_stays_closed', 'listings_republish_needs_nafath', 'listings_sold_round_resets'].includes(x));
    assert.deepEqual(before, ['listings_met_wish_stays_closed', 'listings_republish_needs_nafath', 'listings_sold_round_resets']);
    const { rows: [f] } = await db.query(`SELECT prosecdef, proconfig, proacl::text[] AS acl FROM pg_proc WHERE proname = 'trg_listings_met_wish_stays_closed'`);
    assert.deepEqual([f.prosecdef, f.proconfig, f.acl], [true, ['search_path=public'], ['mokawlon_owner=X/mokawlon_owner']]);
  });
});

// =====================================================================================================================================
describe('0568 R the customer rates the supplier once', () => {
  test('W19-W21: the customer rates; the supplier is told the name and the stars; a second rating and the supplier\'s are refused', async () => {
    const g = await good('wantedBuy');
    const d = await met(g);
    await clear();
    assert.equal((await rate(ids.supplier, d)).outcome, 'unknown', 'the supplier never rates the customer');
    const r = await rate(ids.customer, d);
    assert.equal(r.outcome, 'written');
    assert.deepEqual((await db.query('SELECT subject_id, rater_id, per_deal, rate::text AS rate FROM listing_reviews WHERE id = $1', [r.review_id])).rows[0],
      { subject_id: ids.supplier, rater_id: ids.customer, per_deal: false, rate: '4.5' });
    assert.deepEqual(await inbox(ids.supplier), [['newRating', 'وصلك تقييم جديد', `${NAMES.customer} قام بتقييمك بـ 4.5 من 5 على «${TITLE}»`]]);
    assert.deepEqual(await inbox(ids.customer), [], 'the rater is told nothing');
    assert.equal((await rate(ids.customer, d, 3)).outcome, 'already_rated');
    assert.deepEqual([await can(ids.customer, d), await can(ids.customer, d, 'listing_review_asks')], [false, false]);
  });

  test('W22: the supplier replies once; the customer is told; a nameless supplier is «أحد المستخدمين», a nameless seller still «صاحب الإعلان»', async () => {
    const reply = async (who, review) => (await asApp(who, 'SELECT * FROM listing_review_reply($1, $2)', [review, 'شكرًا لتعاملك'])).rows[0].outcome;
    for (const [who, name] of [['supplier', NAMES.supplier], ['nameless', 'أحد المستخدمين']]) {
      const g = await good('wantedBuy', { contacts: [who] });
      const d = await met(g, ids[who]);
      const { review_id } = await rate(ids.customer, d);
      await clear();
      assert.equal(await reply(ids.customer, review_id), 'not_the_subject');
      assert.equal(await reply(ids[who], review_id), 'replied');
      assert.deepEqual(await inbox(ids.customer), [['newComment', 'رد على تقييمك', `${name}: شكرًا لتعاملك`]], who);
      assert.equal(await reply(ids[who], review_id), 'already_replied');
    }
    const s = await good('sale', { owner: ids.nameless, contacts: ['supplier'] });
    const sd = await met(s, ids.supplier);
    const { review_id } = await rate(ids.supplier, sd);
    await clear();
    assert.equal(await reply(ids.nameless, review_id), 'replied');
    assert.deepEqual(await inbox(ids.supplier), [['newComment', 'رد على تقييمك', 'صاحب الإعلان: شكرًا لتعاملك']]);
  });

  test('W16-W17: a supplier who left after the yes can still be rated, and is told nothing; a deleted post can still be rated', async () => {
    const g = await good('wantedBuy');
    const d = await met(g);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.supplier]);
    await inEtl('UPDATE listings SET deleted_at = now() WHERE id = $1', [g]);
    await clear();
    assert.equal((await rate(ids.customer, d)).outcome, 'written');
    assert.deepEqual(await inbox(ids.supplier), []);
  });

  test('W15: a block after the yes leaves the rating possible, either way round', async () => {
    for (const [blocker, blocked] of [['customer', 'supplier'], ['supplier', 'customer']]) {
      await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine})`);
      const g = await good('wantedBuy');
      const d = await met(g);
      await asApp(ids[blocker], 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [ids[blocked]]);
      assert.equal((await rate(ids.customer, d)).outcome, 'written', `${blocker} blocked`);
    }
  });

  test('W24: the customer is reminded once, in the words of what was wanted; the supplier is reminded of nothing', async () => {
    for (const [mode, words] of [['wantedBuy', W.remindedBuy], ['wantedRent', W.remindedRent]]) {
      const g = await good(mode);
      const d = await met(g);
      await clear();
      await intoTheWindow(d);
      await sweep();
      assert.deepEqual(await inbox(ids.customer), [words], mode);
      assert.deepEqual(await inbox(ids.supplier), [], `${mode}: the supplier`);
      await sweep();
      assert.equal((await inbox(ids.customer)).length, 1, `${mode}: once`);
      await inEtl('DELETE FROM listings WHERE id = $1', [g]);
    }
  });

  test('W24: a deal already reminded does not hold the sweep\'s room: with room for one, the next sweep reminds the next deal', async () => {
    // The marker is the customer's (the rater's), not the supplier's: a deal reminded and still in the window must not stay first in
    // line, or with a batch of one it would be picked again, told nothing (its marker is there), and the next deal never reached.
    const g1 = await good('wantedBuy'), g2 = await good('wantedBuy');
    const d1 = await met(g1), d2 = await met(g2);
    await sweep();                                                        // whatever was due before this test is reminded first
    await inEtl(`UPDATE listing_deals SET answered_at = now() - interval '6 days', proposed_at = now() - interval '6.5 days' WHERE id = $1`, [d1]);
    await inEtl(`UPDATE listing_deals SET answered_at = now() - interval '5 days', proposed_at = now() - interval '5.5 days' WHERE id = $1`, [d2]);
    await clear();
    const one = () => db.query('SELECT rating_reminders_sweep(1) AS n');
    await one();
    assert.deepEqual(await inbox(ids.customer), [W.remindedBuy], 'the older deal first');
    await one();
    assert.deepEqual(await inbox(ids.customer), [W.remindedBuy, W.remindedBuy], 'then the next: the one reminded is not in the way');
    await one();
    assert.equal((await inbox(ids.customer)).length, 2, 'and each once');
    assert.deepEqual(await inbox(ids.supplier), [], 'the supplier, of neither');
  });
});

// =====================================================================================================================================
describe('0568 E E17: a block and a leaving account void a good\'s deal in its own mode\'s words; a sale\'s and a property\'s unchanged', () => {
  const ask = async (mode) => {
    if (mode === 'property') { const p = await property(); return proposed(p, ids.supplier, { board: 'property' }); }
    return proposed(await good(mode));
  };
  for (const mode of ['wantedBuy', 'rent', 'sale', 'property']) {
    test(`${mode}: the customer blocks the supplier: the supplier (blocked) is told; the blocker nothing`, async () => {
      await ask(mode);
      await clear();
      await asApp(ids.customer, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [ids.supplier]);
      assert.deepEqual([sorted(await inbox(ids.supplier)), await inbox(ids.customer)], [sorted([blockedTakerWords(VERB[mode]), BLOCKED]), []]);
    });

    test(`${mode}: the supplier blocks the customer: the customer (blocked) is told; the blocker nothing`, async () => {
      await ask(mode);
      await clear();
      await asApp(ids.supplier, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [ids.customer]);
      assert.deepEqual([sorted(await inbox(ids.customer)), await inbox(ids.supplier)], [sorted([blockedOwnerWords(VERB[mode]), BLOCKED]), []]);
    });

    test(`${mode}: the supplier leaves (account_delete, as the person): the customer is told`, async () => {
      await ask(mode);
      await clear();
      await asPerson(ids.supplier, 'SELECT account_delete($1)', [ids.supplier]);
      assert.deepEqual(await inbox(ids.customer), [leftWords(VERB[mode])]);
    });
  }
});
