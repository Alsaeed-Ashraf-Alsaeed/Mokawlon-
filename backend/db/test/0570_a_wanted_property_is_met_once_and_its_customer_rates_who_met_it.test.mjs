// منصة مقاولون — 0570 (pathwalk, WANTEDPROP WP1): a wanted property is met once, through the chat, and its customer rates the person who met it.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 9 Dec 2026: «3-a wanted propterties like wanted goods the customer rates the supplier». Goods' 0568, rule for rule, for
// a property (pathwalk/wantedprop/PLAN.md, cases PW1-PW39).
//
//   T  each replaced function is its last migration's body with the counted changes and nothing else, file against file, WHOLE text
//      (code and comments: a comment that turned false is a counted change too); the database runs the LAST migration's text; who
//      may run each.
//   K  the comments the file states are the ones the database holds.
//   S  property_deals.offer_group: copied from the property by a trigger, whatever the INSERT named; rater_id / rated_id: STORED,
//      generated from it, NOT NULL, read as taker_id is; the rating's foreign key names them and refuses the reversal; the «to rate»
//      index is the rater's.
//   C  PW1-PW2: a wanted property's contact is recorded; the backfill, the migration's own statement, writes a door-shaped row only
//      for a live party of a chat about a wanted property that is not deleted.
//   D  PW4-PW10, PW30-PW32: through the doors on the app role, each notice read in its RECEIVER's inbox, in a wanted post's words; a
//      sale's words unchanged, byte for byte (PW39).
//   L  PW25: a met wanted property never leaves «مغلق», whoever writes it (the loader passes); keyed on the deal; a post closed by
//      hand, and a sale, still reopen.
//   R  PW15-PW24: the customer rates the person who met the post, once; that person is told, may not rate, replies once; the
//      reminder's words; a sale's reminder unchanged.
//   E  PW12, PW14: a block and a leaving account void a wanted property's deal in the wish's words; every other property deal's
//      words are unchanged (a property rental keeps «أخذ»).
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
const FILE = FILES.find((f) => /^\d{4}_a_wanted_property_is_met_once_and_its_customer_rates_who_met_it\.sql$/.test(f));
const TAG = `q570-${process.pid}-`;
const TITLE = 'مطلوب شقة قريبة من المدارس';
const KEYS = ['customer', 'supplier', 'other', 'nameless'];
const NAMES = { customer: 'صاحب طلب العقار', supplier: 'ملبّي الطلب', other: 'مهتم آخر', nameless: '' };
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

// What each fixture is offered as: a post wanted to buy or to rent, a sale, a rental, a partnership.
const MODES = {
  wantedBuy: ['wantedBuy', 'wanted'], wantedRent: ['wantedRent', 'wanted'], sale: ['sale', 'sale'], rent: ['yearlyRent', 'rent'],
  other: ['partnership', 'other'],
};
/** An approved, live property of `owner` in `mode` (0435's way: three photos, approved; a licence on all but a wanted post),
 *  contacted through the door by each of `contacts`. The licence is the mock family's (70000000XX). */
async function property(mode, { owner = ids.customer, contacts = ['supplier'] } = {}) {
  const [offerType, group] = MODES[mode];
  const wanted = group === 'wanted';
  const slug = `${TAG}p-${++n}`;
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', $4, $5, $6, 900000, '{}'::jsonb, $7, $8::date) RETURNING id`,
      [owner, slug, TITLE, offerType, group, city, wanted ? '' : '7000000001',
        wanted ? null : (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)::text AS d")).rows[0].d])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  ownerOf.set(id, owner);
  for (const k of contacts) {
    assert.equal((await asApp(ids[k], 'SELECT advert_contact_note($1, $2) AS v', ['property', id])).rows[0].v, true, `${k} contacts the property`);
  }
  return id;
}
/** The post's type changed to a sale, by the loader: a sale needs a current licence (the mock family's). */
const toSale = (p) => inEtl(
  `UPDATE properties SET offer_type = 'sale', offer_group = 'sale', ad_license_number = '7000000001',
          ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date + 400 WHERE id = $1`, [p]);
/** The pair's one conversation (made the way the loader makes it). */
async function thread(a, b) {
  const [lo, hi] = [a, b].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2 AND advert_id IS NULL', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
/** The owner asks `who` about the whole of `p`: the door's row. */
async function propose(p, who = ids.supplier, { owner = ownerOf.get(p) } = {}) {
  await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);
  return (await asApp(owner, 'SELECT * FROM property_deal_propose($1, $2)', [p, await thread(owner, who)])).rows[0];
}
async function proposed(p, who = ids.supplier, opts = {}) {
  const r = await propose(p, who, opts);
  assert.equal(r.outcome, 'proposed');
  return r.deal_id;
}
const answer = async (who, deal, yes) => (await asApp(who, 'SELECT * FROM property_deal_answer($1, $2)', [deal, yes])).rows[0];
const met = async (p, who = ids.supplier) => { const d = await proposed(p, who); assert.equal((await answer(who, d, true)).outcome, 'confirmed'); return d; };
/** What `who` was told, oldest first, as [type, title, body]. */
const inbox = async (who) => (await db.query(
  'SELECT type::text AS type, title, body FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows
  .map((r) => [r.type, r.title, r.body]);
const clear = () => inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
const live = async (p) => (await db.query('SELECT 1 FROM properties_live WHERE id = $1', [p])).rowCount === 1;
const status = async (p) => (await db.query('SELECT deal_status::text AS s FROM properties WHERE id = $1', [p])).rows[0].s;
const rate = async (who, deal, stars = 4.5, body = 'تعامل ممتاز') =>
  (await asApp(who, 'SELECT * FROM property_review_write($1, $2, $3)', [deal, stars, body])).rows[0];
const can = async (who, deal) => (await asApp(who, 'SELECT property_review_can_write($1) AS v', [deal])).rows[0].v;
const sweep = () => db.query('SELECT rating_reminders_sweep(200) AS n');
const intoTheWindow = (deal) => inEtl(
  `UPDATE property_deals SET answered_at = now() - interval '5 days', proposed_at = now() - interval '5.5 days' WHERE id = $1`, [deal]);
/** An error's code and constraint, or 'ok'. */
const refusal = async (p) => { try { await p; return 'ok'; } catch (e) { return `${e.code}:${e.constraint ?? ''}`; } };

// The words: a wanted property's are goods' wish words (0568); a sale's are 0454's / 0520's, byte for byte.
const W = {
  asked: ['dealProposed', 'هل لبّيت هذا الطلب؟',
    `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك لبّيت طلبه. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.`],
  yes: ['dealConfirmed', 'تأكيد تلبية طلبك', `أُغلق طلبك «${TITLE}» نهائيًا بعد تأكيد الطرف الآخر، ويمكنك الآن تقييمه.`],
  no: ['dealDeclined', 'لم يتم تأكيد تلبية الطلب', `رفض الطرف الآخر تأكيد تلبية «${TITLE}». لم يُغلق طلبك.`],
  withdrawn: ['system', 'سحب صاحب الإعلان طلب التأكيد', `لم يعد مطلوبًا منك تأكيد تلبية «${TITLE}».`],
  voided: ['system', 'أُلغي طلب التأكيد', `لم يعد مطلوبًا منك تأكيد تلبية «${TITLE}»، لأن الطلب لم يعد معروضًا.`],
  remindedBuy: ['system', 'لم تقيّم بعد', `تم الاتفاق على «${TITLE}». كيف كان التعامل مع البائع؟ تقييمك يظهر للجميع ويساعدهم.`],
  remindedRent: ['system', 'لم تقيّم بعد', `تم الاتفاق على «${TITLE}». كيف كان التعامل مع المؤجّر؟ تقييمك يظهر للجميع ويساعدهم.`],
};
const S = {
  asked: ['dealProposed', 'هل أخذت هذا العقار؟',
    `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.`],
  yes: ['dealConfirmed', 'تأكيد أخذ عقارك', `أُغلق إعلان «${TITLE}» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.`],
  no: ['dealDeclined', 'لم يتم تأكيد أخذ العقار', `رفض الطرف الآخر تأكيد أخذ «${TITLE}». لم يُغلق الإعلان.`],
  withdrawn: ['system', 'سحب صاحب الإعلان طلب التأكيد', `لم يعد مطلوبًا منك تأكيد أخذ «${TITLE}».`],
  voided: ['system', 'أُلغي طلب التأكيد', `لم يعد مطلوبًا منك تأكيد أخذ «${TITLE}»، لأن الإعلان لم يعد معروضًا.`],
  reminded: ['system', 'لم تقيّم بعد', `تم الاتفاق على «${TITLE}». كيف كان التعامل مع المعلن؟ تقييمك يظهر للجميع ويساعدهم.`],
};
// E: the verb a block's and a leaving account's notices say, per mode: the wish's «تلبية» for a wanted post, «أخذ» for every other
// property deal (a property rental is NOT given goods' «استئجار»: its words are unchanged).
const VERB = { wantedBuy: 'تلبية', wantedRent: 'تلبية', sale: 'أخذ', rent: 'أخذ', other: 'أخذ' };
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
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`);
  await clear();
  await inEtl(`DELETE FROM rating_reminders WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);
});

// =====================================================================================================================================
describe('0570 T each replaced function is its last body with the counted changes; the database runs the last migration\'s', () => {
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
  const L = (...lines) => lines.join('\n') + '\n';
  const WANTED = "d.offer_group = 'wanted'";
  // The changes, written here apart from the migration (the scratch generator that wrote it carries its own copy). Whole text:
  // a comment line that went is a counted change, so none goes unseen.
  const SWAPS = {
    advert_contact_note: [
      ["    SELECT l.owner_id INTO owner FROM properties_live l WHERE l.id = p_advert AND l.offer_group <> 'wanted';\n",
        L('    -- 0570 (pathwalk, wanted properties): a wanted property too: its customer agrees in the chat with the person who met it.',
          '    SELECT l.owner_id INTO owner FROM properties_live l WHERE l.id = p_advert;')],
      // 0568's line that said otherwise, false from here.
      ['    -- A wanted property is still not recorded (the property door refuses it).\n', ''],
    ],
    property_deal_propose: [
      ["  IF p.offer_group = 'wanted' THEN outcome := 'wanted'; RETURN; END IF;\n",
        "  -- 0570 (pathwalk, wanted properties): a wanted post too (the owner, 9 Dec 2026, «3-a»): its customer asks the person who met it.\n"],
      [L("VALUES (v_notice, taker, 'dealProposed', 'هل أخذت هذا العقار؟',",
        "          'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',"),
      L("VALUES (v_notice, taker, 'dealProposed',",
        "          -- 0570: a wanted post in goods' words (0568): the person asked met the customer's need, and the yes lets the customer rate them.",
        "          CASE WHEN p.offer_group = 'wanted' THEN 'هل لبّيت هذا الطلب؟' ELSE 'هل أخذت هذا العقار؟' END,",
        "          CASE WHEN p.offer_group = 'wanted'",
        "            THEN 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك لبّيت طلبه. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الطلب نهائيًا ويتيح له تقييمك.'",
        "            ELSE 'يفيد صاحب «' || notice_cut(v_title, 40) || '» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.' END,")],
    ],
    property_deal_answer: [
      [L("    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ عقارك',",
        "            'أُغلق إعلان «' || notice_cut(d.property_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',"),
      L("    -- 0570: a wanted post closes for good, and its customer may rate now (goods' words, 0568).",
        `    VALUES (d.owner_id, 'dealConfirmed', CASE WHEN ${WANTED} THEN 'تأكيد تلبية طلبك' ELSE 'تأكيد أخذ عقارك' END,`,
        `            CASE WHEN ${WANTED}`,
        "              THEN 'أُغلق طلبك «' || notice_cut(d.property_title, 40) || '» نهائيًا بعد تأكيد الطرف الآخر، ويمكنك الآن تقييمه.'",
        "              ELSE 'أُغلق إعلان «' || notice_cut(d.property_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.' END,")],
      [L("    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ العقار',",
        "            'رفض الطرف الآخر تأكيد أخذ «' || notice_cut(d.property_title, 40) || '». لم يُغلق الإعلان.',"),
      L(`    VALUES (d.owner_id, 'dealDeclined', CASE WHEN ${WANTED} THEN 'لم يتم تأكيد تلبية الطلب' ELSE 'لم يتم تأكيد أخذ العقار' END,`,
        `            CASE WHEN ${WANTED}`,
        "              THEN 'رفض الطرف الآخر تأكيد تلبية «' || notice_cut(d.property_title, 40) || '». لم يُغلق طلبك.'",
        "              ELSE 'رفض الطرف الآخر تأكيد أخذ «' || notice_cut(d.property_title, 40) || '». لم يُغلق الإعلان.' END,")],
    ],
    property_deal_withdraw: [
      ["          'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(d.property_title, 40) || '».',\n",
        L("          -- 0570: a wanted post's in goods' words (0568); the title stays: the customer does own the post.",
          `          'لم يعد مطلوبًا منك تأكيد ' || CASE WHEN ${WANTED} THEN 'تلبية' ELSE 'أخذ' END || ' «' || notice_cut(d.property_title, 40) || '».',`)],
    ],
    trg_properties_void_deals: [
      ["    RETURNING taker_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat\n",
        "    RETURNING taker_id, property_title, offer_group, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat\n"],
      ["         'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(v.property_title, 40) || '»، لأن الإعلان لم يعد معروضًا.',\n",
        L("         -- 0570: a wanted post's in goods' words (0568).",
          "         CASE WHEN v.offer_group = 'wanted'",
          "           THEN 'لم يعد مطلوبًا منك تأكيد تلبية «' || notice_cut(v.property_title, 40) || '»، لأن الطلب لم يعد معروضًا.'",
          "           ELSE 'لم يعد مطلوبًا منك تأكيد أخذ «' || notice_cut(v.property_title, 40) || '»، لأن الإعلان لم يعد معروضًا.' END,")],
    ],
    property_review_can_write: [
      ["WHERE d.id = p_deal AND d.taker_id = app_account_id() AND d.state = 'confirmed'",
        "WHERE d.id = p_deal AND d.rater_id = app_account_id() AND d.state = 'confirmed'"],
    ],
    property_review_write: [
      ['DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_owner uuid; my_name text;',
        'DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_rated uuid; my_name text;'],
      [L('  -- Only the person named, and ONE answer for not-yours and not-there.',
        '  SELECT x.property_id, x.owner_id INTO v_property, v_owner FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;'),
      L("  -- Only the deal's RATER (0570: its taker, or a wanted post's customer), and ONE answer for not-yours and not-there.",
        '  SELECT x.property_id, x.rated_id INTO v_property, v_rated FROM property_deals x WHERE x.id = p_deal AND x.rater_id = me;')],
      [L("  -- ACCOUNTS FIRST, then the ad's row, then the deal's (0406: the owner's own deletion takes `accounts` first).",
        '  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;'),
      L("  -- ACCOUNTS FIRST, then the ad's row, then the deal's (0406: the rated's own deletion takes `accounts` first).",
        '  PERFORM 1 FROM accounts WHERE id = v_rated FOR KEY SHARE;')],
      ["  VALUES (d.id, d.property_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))",
        "  VALUES (d.id, d.property_id, d.rated_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))"],
      ['  -- The rated owner is told,', '  -- The rated is told (0570: the owner, or the person who met a wanted post),'],
      ['    FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL;', '    FROM accounts a WHERE a.id = d.rated_id AND a.deleted_at IS NULL;'],
    ],
    property_review_reply: [
      ["  SELECT coalesce(nullif(app_trim(name), ''), 'صاحب الإعلان') INTO v_name FROM accounts WHERE id = me;\n",
        L('  -- 0570 (pathwalk, wanted properties): the person who met a wanted post owns no advert; nameless, they are «أحد المستخدمين»,',
          "  -- as goods' (0568).",
          "  SELECT coalesce(nullif(app_trim(name), ''),",
          "                  CASE WHEN (SELECT x.offer_group FROM property_deals x WHERE x.id = r.deal_id) = 'wanted' THEN 'أحد المستخدمين' ELSE 'صاحب الإعلان' END)",
          '    INTO v_name FROM accounts WHERE id = me;')],
    ],
    rating_reminders_sweep: [
      ["    (SELECT 'property', d.id, d.taker_id, 'taker',\n",
        L("    -- 0570 (pathwalk, wanted properties): the deal's rater is reminded (a wanted post's customer), of the person who sold to them",
          "    -- («البائع»: a post wanted to buy) or rented to them («المؤجّر»: wanted to rent); otherwise of the publisher, as before.",
          `    (SELECT 'property', d.id, d.rater_id, CASE WHEN ${WANTED} THEN p.offer_type ELSE 'taker' END,`)],
      [L('       FROM property_deals d',
        '       JOIN accounts me ON me.id = d.taker_id AND me.deleted_at IS NULL',
        '       JOIN accounts them ON them.id = d.owner_id AND them.deleted_at IS NULL'),
      L('       FROM property_deals d',
        '       JOIN properties p ON p.id = d.property_id',
        '       JOIN accounts me ON me.id = d.rater_id AND me.deleted_at IS NULL',
        '       JOIN accounts them ON them.id = d.rated_id AND them.deleted_at IS NULL')],
      ["AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'property' AND m.thing_id = d.id AND m.account_id = d.taker_id)",
        "AND NOT EXISTS (SELECT 1 FROM rating_reminders m WHERE m.kind = 'property' AND m.thing_id = d.id AND m.account_id = d.rater_id)"],
      ["               THEN 'تم الاتفاق على «' || d.title || '». كيف كان التعامل مع المعلن؟ تقييمك يظهر للجميع ويساعدهم.'",
        L("               THEN 'تم الاتفاق على «' || d.title || '». كيف كان التعامل مع '",
          "                    || CASE d.role WHEN 'wantedBuy' THEN 'البائع' WHEN 'wantedRent' THEN 'المؤجّر' ELSE 'المعلن' END || '؟ تقييمك يظهر للجميع ويساعدهم.'")
          .slice(0, -1)],
    ],
    trg_blocks_tell: [
      ["                deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat, NULL::text AS mode),\n",
        L("                -- 0570: a wanted property's deal in goods' wish words; every other property deal keeps NULL (its words unchanged).",
          "                deal_conversation(d.owner_id, d.taker_id, 'property', d.property_id) AS chat,",
          "                CASE WHEN d.offer_group = 'wanted' THEN 'wanted' END AS mode),")],
    ],
    account_delete: [
      ["    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat, NULL::text AS mode),\n",
        L("    -- 0570: a wanted property's deal in goods' wish words; every other property deal keeps NULL (its words unchanged).",
          "    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat,",
          "              CASE WHEN offer_group = 'wanted' THEN 'wanted' END AS mode),")],
    ],
  };
  // Who may run each, as live before 0570: the app's doors, the worker's sweep, and the definers' own.
  const APP = ['mokawlon_app=X/mokawlon_owner', 'mokawlon_owner=X/mokawlon_owner'];
  const OWNER = ['mokawlon_owner=X/mokawlon_owner'];
  const ACL = {
    advert_contact_note: APP, property_deal_propose: APP, property_deal_answer: APP, property_deal_withdraw: APP,
    property_review_can_write: APP, property_review_write: APP, property_review_reply: APP,
    trg_properties_void_deals: OWNER, trg_blocks_tell: OWNER, account_delete: OWNER,
    rating_reminders_sweep: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_worker=X/mokawlon_owner'],
  };

  for (const [name, swaps] of Object.entries(SWAPS)) {
    test(`${name}: the last body before 0570 with ${swaps.length} counted change(s), whole text; installed; who may run it`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `${name}: no earlier definition`);
      let want = earlier.body;
      for (const [from, to] of swaps) {
        assert.equal(want.split(from).length - 1, 1, `${JSON.stringify(from.slice(0, 70))} is not in ${earlier.file}'s ${name} once`);
        want = want.split(from).join(to);
      }
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1, `${FILE} states ${name} once`);
      assert.equal(mine[0], want, `${FILE}'s ${name} is not ${earlier.file}'s with the counted changes`);
      assert.ok(!mine[0].includes('اً'), 'a body writes «اً», not «ًا»');
      const { rows } = await db.query(
        "SELECT p.prosrc, p.prosecdef, p.proconfig, p.proacl::text[] AS acl FROM pg_proc p WHERE p.proname = $1 AND p.pronamespace = 'public'::regnamespace", [name]);
      assert.equal(rows.length, 1, `one ${name}`);
      // The LAST migration that states it is the installed one: this file's until a later one restates it, whose own test holds it.
      const last = lastDefinition(name, FILES);
      assert.equal(rows[0].prosrc, last.file === FILE ? mine[0] : last.body, `the database does not run ${last.file}'s text`);
      assert.deepEqual([rows[0].prosecdef, rows[0].proconfig], [true, ['search_path=public']]);
      assert.deepEqual([...rows[0].acl].sort(), [...ACL[name]].sort(), `${name}: who may run it`);
    });
  }

  test('the two new functions: definers on a fixed path, run by nobody but their owner (each fires from its trigger)', async () => {
    const { rows } = await db.query(
      `SELECT proname, prosecdef, proconfig, proacl::text[] AS acl FROM pg_proc
        WHERE proname IN ('trg_property_deals_mode', 'trg_properties_met_wish_stays_closed') AND pronamespace = 'public'::regnamespace ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.proname, r.prosecdef, r.proconfig, r.acl]), [
      ['trg_properties_met_wish_stays_closed', true, ['search_path=public'], OWNER],
      ['trg_property_deals_mode', true, ['search_path=public'], OWNER],
    ]);
  });
});

// =====================================================================================================================================
describe('0570 K the comments the file states are the ones the database holds', () => {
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

  test('each of the eight (three columns, five functions) is installed word for word, and none is empty', async () => {
    const all = stated(FILE);
    assert.deepEqual(all.map((c) => c.target), [
      'property_deals.offer_group', 'trg_property_deals_mode()', 'property_deals.rater_id', 'property_deals.rated_id',
      'trg_properties_met_wish_stays_closed()', 'advert_contact_note(text, uuid)', 'property_review_can_write(uuid)',
      'property_review_write(uuid, numeric, text)']);
    for (const { on, target, text } of all) {
      assert.ok(text.length > 40 && !/COMMENT ON|REVOKE|GRANT|;\s*$/.test(text), `${target}: the literal was not read alone: ${text.slice(-60)}`);
      // A later migration that states the same target again is the one installed; its own test holds it.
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
describe('0570 S the deal\'s own mode, and who rates whom on it', () => {
  test('offer_group / rater_id / rated_id: their types, NOT NULL, the two generated from the mode; read as taker_id is; written by nobody', async () => {
    const { rows } = await db.query(
      `SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS type, a.attgenerated::text AS gen, a.attnotnull AS not_null,
              pg_get_expr(d.adbin, d.adrelid) AS expr
         FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = 'property_deals'::regclass AND a.attname IN ('offer_group', 'rater_id', 'rated_id') ORDER BY 1`);
    const flat = (s) => (s === null ? null : s.replace(/\s+/g, ' ').trim());
    assert.deepEqual(rows.map((r) => [r.attname, r.type, r.gen, r.not_null, flat(r.expr)]), [
      ['offer_group', 'text', '', true, null],
      ['rated_id', 'uuid', 's', true, "CASE WHEN (offer_group = 'wanted'::text) THEN taker_id ELSE owner_id END"],
      ['rater_id', 'uuid', 's', true, "CASE WHEN (offer_group = 'wanted'::text) THEN owner_id ELSE taker_id END"],
    ]);
    const { rows: [c] } = await db.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'property_deals'::regclass AND conname = 'property_deals_offer_group_check'`);
    assert.equal(c.def, "CHECK ((offer_group = ANY (ARRAY['sale'::text, 'rent'::text, 'wanted'::text, 'other'::text])))");
    const priv = async (role, col, p) => (await db.query(`SELECT has_column_privilege($1, 'property_deals', $2, $3) AS v`, [role, col, p])).rows[0].v;
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      const taker = await priv(role, 'taker_id', 'SELECT');
      for (const col of ['offer_group', 'rater_id', 'rated_id']) assert.equal(await priv(role, col, 'SELECT'), taker, `${role} reads ${col} as taker_id`);
    }
    for (const col of ['offer_group', 'rater_id', 'rated_id']) assert.equal(await priv('mokawlon_app', col, 'UPDATE'), false, `the app updates ${col}`);
  });

  test('the deal copies its property\'s group, whatever the INSERT named; a later change of the post does not change the deal\'s', async () => {
    const p = await property('wantedBuy');
    const { rows: [d] } = await inEtl(
      `INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, offer_group) VALUES ($1, $2, $3, 'x', 'sale') RETURNING id, offer_group`,
      [p, ids.customer, ids.supplier]);
    assert.equal(d.offer_group, 'wanted');
    await toSale(p);
    assert.equal((await db.query('SELECT offer_group FROM property_deals WHERE id = $1', [d.id])).rows[0].offer_group, 'wanted');
    const { rows: [t] } = await db.query(`SELECT pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgrelid = 'property_deals'::regclass AND tgname = 'property_deals_mode'`);
    assert.equal(t.def, 'CREATE TRIGGER property_deals_mode BEFORE INSERT ON public.property_deals FOR EACH ROW EXECUTE FUNCTION trg_property_deals_mode()');
  });

  test('a deal\'s rater is its taker on a sale, a rental or a partnership, its owner (the customer) on a wanted post; a caller\'s value is refused', async () => {
    const parties = async (deal) => (await db.query('SELECT offer_group, rater_id, rated_id FROM property_deals WHERE id = $1', [deal])).rows[0];
    for (const mode of ['wantedBuy', 'wantedRent']) {
      assert.deepEqual(await parties(await met(await property(mode))), { offer_group: 'wanted', rater_id: ids.customer, rated_id: ids.supplier }, mode);
    }
    for (const [mode, group] of [['sale', 'sale'], ['rent', 'rent'], ['other', 'other']]) {
      const d = await met(await property(mode, { owner: ids.other }));
      assert.deepEqual(await parties(d), { offer_group: group, rater_id: ids.supplier, rated_id: ids.other }, mode);
    }
    const w = await met(await property('wantedBuy'));
    assert.equal(await refusal(inEtl('UPDATE property_deals SET rater_id = $2 WHERE id = $1', [w, ids.supplier])), '428C9:');
  });

  test('the rating\'s foreign key names the deal\'s rater and rated: each orientation stands, each reversal is refused', async () => {
    const { rows: [fk] } = await db.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'property_reviews'::regclass AND conname = 'property_reviews_deal_parties'`);
    assert.equal(fk.def, 'FOREIGN KEY (deal_id, subject_id, rater_id, property_id) REFERENCES property_deals(id, rated_id, rater_id, property_id) ON DELETE CASCADE');
    assert.deepEqual((await db.query(
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'property_deals'::regclass AND contype = 'u'`)).rows,
      [{ conname: 'property_deals_rating_parties', def: 'UNIQUE (id, rated_id, rater_id, property_id)' }], 'the old property_deals_parties is gone');
    const review = (deal, p, subject, rater) => inEtl(
      'INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate) VALUES ($1, $2, $3, $4, 4)', [deal, p, subject, rater]);
    const wp = await property('wantedBuy'); const w = await met(wp);
    const sp = await property('sale', { owner: ids.other }); const s = await met(sp);
    assert.equal(await refusal(review(w, wp, ids.customer, ids.supplier)), '23503:property_reviews_deal_parties', 'the person who met it rating the customer');
    assert.equal(await refusal(review(s, sp, ids.supplier, ids.other)), '23503:property_reviews_deal_parties', 'a seller rating the buyer');
    assert.equal(await refusal(review(w, wp, ids.supplier, ids.customer)), 'ok');
    assert.equal(await refusal(review(s, sp, ids.other, ids.supplier)), 'ok');
  });

  test('the «to rate» list\'s index is the rater\'s, ending in id; the taker\'s is gone', async () => {
    const { rows } = await db.query(`SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'property_deals' AND indexname LIKE 'property_deals_%_confirmed' ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.indexname, r.indexdef]), [['property_deals_rater_confirmed',
      "CREATE INDEX property_deals_rater_confirmed ON public.property_deals USING btree (rater_id, proposed_at DESC, id DESC) WHERE (state = 'confirmed'::property_deal_state)"]]);
  });
});

// =====================================================================================================================================
describe('0570 C a wanted property\'s contact is recorded, and the chats from before are backfilled door-shaped', () => {
  const contactOf = async (p, who) => (await db.query(
    `SELECT kind, advert_id, owner_id, other_id, first_at FROM advert_contacts WHERE kind = 'property' AND advert_id = $1 AND other_id = $2`, [p, who])).rows;

  test('PW1: the door records a live wanted property; it still refuses one\'s own post and a post off the board', async () => {
    for (const mode of ['wantedBuy', 'wantedRent']) {
      const p = await property(mode, { contacts: [] });
      assert.equal((await asApp(ids.supplier, 'SELECT advert_contact_note($1, $2) AS v', ['property', p])).rows[0].v, true, mode);
      assert.equal((await contactOf(p, ids.supplier)).length, 1, mode);
      assert.equal((await asApp(ids.customer, 'SELECT advert_contact_note($1, $2) AS v', ['property', p])).rows[0].v, false, `${mode}: one's own post`);
      await db.query('UPDATE properties SET is_active = false WHERE id = $1', [p]);
      assert.equal((await asApp(ids.other, 'SELECT advert_contact_note($1, $2) AS v', ['property', p])).rows[0].v, false, `${mode}: off the board`);
    }
  });

  test('PW2: the backfill, the migration\'s own statement: a door-shaped row from the chat\'s start, once, for a live party only', async () => {
    const statement = readFileSync(join(MIGRATIONS, FILE), 'utf8').match(
      /^INSERT INTO advert_contacts \(kind, advert_id, owner_id, other_id, first_at\)$[\s\S]*?^ON CONFLICT \(kind, advert_id, other_id\) DO NOTHING;$/m);
    assert.ok(statement, 'the backfill statement is not in the migration as written');
    const p = await property('wantedRent', { contacts: ['supplier'] });   // the door's row
    const sale = await property('sale', { contacts: [] });
    const gone = await property('wantedBuy', { contacts: [] });
    const chat = (a, b, ad, at) => inEtl(
      `INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, opened_by, created_at)
       VALUES (LEAST($1::uuid, $2::uuid), GREATEST($1::uuid, $2::uuid), 'property', $3, $2, $4) RETURNING created_at`, [a, b, ad, at]);
    const at = '2026-12-01T09:30:00.123Z';
    await chat(ids.customer, ids.other, p, at);                           // a chat from before: backfilled
    await chat(ids.customer, ids.nameless, sale, at);                     // about a sale: not this backfill's
    await chat(ids.customer, ids.nameless, gone, at);                     // about a deleted post: nothing
    await inEtl('UPDATE properties SET deleted_at = now() WHERE id = $1', [gone]);
    await chat(ids.other, ids.nameless, p, at);                           // two people, neither the post's owner: nothing
    await chat(ids.customer, ids.supplier, p, at);                        // the door's row already there: kept as it is
    const doorRow = (await contactOf(p, ids.supplier))[0];
    await inEtl(statement[0]);
    await inEtl(statement[0]);                                            // twice: nothing more
    const back = await contactOf(p, ids.other);
    assert.equal(back.length, 1);
    assert.deepEqual(Object.keys(back[0]), Object.keys(doorRow), 'the backfill writes the door\'s columns');
    assert.deepEqual({ ...back[0], other_id: null, first_at: null }, { ...doorRow, other_id: null, first_at: null }, 'kind, advert and owner as the door\'s');
    assert.equal(back[0].first_at.toISOString(), at, 'from the chat\'s start');
    assert.deepEqual(await contactOf(p, ids.supplier), [doorRow], 'the door\'s row is kept as it was');
    assert.deepEqual([(await contactOf(sale, ids.nameless)).length, (await contactOf(gone, ids.nameless)).length, (await contactOf(p, ids.nameless)).length], [0, 0, 0]);
    // A party who has left records nothing either: on p2 the one who left is the person who answered, on p3 the post's customer.
    const p2 = await property('wantedBuy', { contacts: [] });
    const p3 = await property('wantedBuy', { owner: ids.other, contacts: [] });
    await chat(ids.customer, ids.other, p2, at);
    await chat(ids.other, ids.customer, p3, at);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.other]);
    await inEtl(statement[0]);
    assert.deepEqual([(await contactOf(p2, ids.other)).length, (await contactOf(p3, ids.customer)).length], [0, 0],
      'an answerer who left, a customer who left');
  });
});

// =====================================================================================================================================
describe('0570 D through the doors, each notice in its receiver\'s inbox, in a wanted post\'s words', () => {
  test('PW4-PW5: asked (the person who met it), then the yes: closed for good, off the board, the customer told and may rate', async () => {
    const p = await property('wantedBuy');
    const d = await proposed(p);
    assert.deepEqual(await inbox(ids.supplier), [W.asked]);
    assert.deepEqual((await db.query('SELECT offer_group, owner_id, taker_id FROM property_deals WHERE id = $1', [d])).rows[0],
      { offer_group: 'wanted', owner_id: ids.customer, taker_id: ids.supplier });
    await clear();
    assert.equal((await answer(ids.supplier, d, true)).outcome, 'confirmed');
    assert.deepEqual(await inbox(ids.customer), [W.yes]);
    assert.deepEqual([await status(p), await live(p)], ['closed', false]);
    assert.deepEqual([await can(ids.customer, d), await can(ids.supplier, d)], [true, false]);
  });

  test('PW8: the no: the customer told, the post stays open, and the same person may be asked again', async () => {
    const p = await property('wantedRent');
    const d = await proposed(p);
    await clear();
    assert.equal((await answer(ids.supplier, d, false)).outcome, 'declined');
    assert.deepEqual(await inbox(ids.customer), [W.no]);
    assert.deepEqual([await status(p), await live(p)], ['available', true]);
    assert.equal((await propose(p)).outcome, 'proposed');
  });

  test('PW9: the withdrawal: the person asked is told', async () => {
    const p = await property('wantedBuy');
    const d = await proposed(p);
    await clear();
    assert.equal((await asApp(ids.customer, 'SELECT * FROM property_deal_withdraw($1)', [d])).rows[0].outcome, 'withdrawn');
    assert.deepEqual(await inbox(ids.supplier), [W.withdrawn]);
  });

  test('PW10: the post leaves the board while asked (paused: a plain row change): voided, the person asked told', async () => {
    const p = await property('wantedBuy');
    const d = await proposed(p);
    await clear();
    await db.query('UPDATE properties SET is_active = false WHERE id = $1', [p]);
    assert.deepEqual(await inbox(ids.supplier), [W.voided]);
    assert.equal((await db.query('SELECT state::text AS s FROM property_deals WHERE id = $1', [d])).rows[0].s, 'voided');
  });

  test('PW30-PW32: one open request per post; only its customer asks, and only someone who contacted it', async () => {
    const p = await property('wantedBuy', { contacts: ['supplier', 'other'] });
    await proposed(p);
    assert.equal((await propose(p, ids.other)).outcome, 'already_proposed', 'another person while one is asked');
    assert.equal((await propose(p, ids.customer, { owner: ids.supplier })).outcome, 'unknown', 'the person who answered proposing');
    const p2 = await property('wantedBuy', { contacts: [] });
    assert.equal((await propose(p2, ids.nameless)).outcome, 'unknown', 'someone who never contacted the post');
  });

  test('PW39: a sale\'s words are unchanged, byte for byte: asked, yes, no, withdrawn, voided', async () => {
    const s1 = await property('sale', { owner: ids.other });
    const d1 = await proposed(s1);
    assert.deepEqual(await inbox(ids.supplier), [S.asked]);
    await answer(ids.supplier, d1, true);
    assert.deepEqual(await inbox(ids.other), [S.yes]);
    await clear();
    const s2 = await property('rent', { owner: ids.other });
    const d2 = await proposed(s2);
    await clear();
    await answer(ids.supplier, d2, false);
    assert.deepEqual(await inbox(ids.other), [S.no]);
    const d3 = await proposed(s2);
    await clear();
    await asApp(ids.other, 'SELECT * FROM property_deal_withdraw($1)', [d3]);
    assert.deepEqual(await inbox(ids.supplier), [S.withdrawn]);
    await proposed(s2);
    await clear();
    await db.query('UPDATE properties SET is_active = false WHERE id = $1', [s2]);
    assert.deepEqual(await inbox(ids.supplier), [S.voided]);
  });
});

// =====================================================================================================================================
describe('0570 L a met wanted property stays closed', () => {
  const reopen = (p, to = 'available') => `UPDATE properties SET deal_status = '${to}' WHERE id = '${p}'`;

  test('PW25: its customer cannot reopen it, nor can the owner connection; the loader passes, as through every guard', async () => {
    const p = await property('wantedBuy');
    await met(p);
    assert.equal(await refusal(asApp(ids.customer, reopen(p))), '23514:wish_met');
    assert.equal(await refusal(asApp(ids.customer, reopen(p, 'reserved'))), '23514:wish_met');
    assert.equal(await refusal(db.query(reopen(p))), '23514:wish_met');
    assert.equal(await status(p), 'closed');
    assert.equal(await refusal(inEtl(reopen(p))), 'ok');
  });

  test('the lock keys on the deal: a met post whose type was changed to a sale still stays closed', async () => {
    const p = await property('wantedRent');
    await met(p);
    await toSale(p);
    assert.equal(await refusal(db.query(reopen(p))), '23514:wish_met');
  });

  test('a wanted post closed by hand (no deal), and a sale taken, still reopen; pausing and deleting a met post are not refused', async () => {
    const hand = await property('wantedBuy', { contacts: [] });
    await inEtl(`UPDATE properties SET deal_status = 'closed' WHERE id = $1`, [hand]);
    assert.equal(await refusal(db.query(reopen(hand))), 'ok');
    const s = await property('sale', { owner: ids.other });
    await met(s);
    assert.equal(await refusal(db.query(reopen(s))), 'ok');
    const p = await property('wantedBuy');
    await met(p);
    assert.equal(await refusal(db.query(`UPDATE properties SET is_active = false WHERE id = '${p}'`)), 'ok');
    assert.equal(await refusal(db.query(`UPDATE properties SET deleted_at = now() WHERE id = '${p}'`)), 'ok');
  });

  test('the trigger: BEFORE UPDATE OF deal_status, only leaving «مغلق», first in name among the row\'s BEFORE UPDATE triggers', async () => {
    const { rows: [t] } = await db.query(`SELECT pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgrelid = 'properties'::regclass AND tgname = 'properties_met_wish_stays_closed'`);
    assert.equal(t.def, "CREATE TRIGGER properties_met_wish_stays_closed BEFORE UPDATE OF deal_status ON public.properties FOR EACH ROW WHEN (((old.deal_status = 'closed'::property_deal_status) AND (new.deal_status IS DISTINCT FROM 'closed'::property_deal_status))) EXECUTE FUNCTION trg_properties_met_wish_stays_closed()");
    const { rows } = await db.query(
      `SELECT tgname FROM pg_trigger WHERE tgrelid = 'properties'::regclass AND NOT tgisinternal AND tgtype & 2 = 2 AND tgtype & 16 = 16 ORDER BY tgname`);
    assert.equal(rows[0].tgname, 'properties_met_wish_stays_closed', `first of: ${rows.map((r) => r.tgname).join(', ')}`);
  });
});

// =====================================================================================================================================
describe('0570 R the customer rates the person who met the post, once', () => {
  test('PW19-PW21: the customer rates; that person is told the name and the stars; a second rating and theirs are refused', async () => {
    const p = await property('wantedBuy');
    const d = await met(p);
    await clear();
    assert.equal((await rate(ids.supplier, d)).outcome, 'unknown', 'the person who met it never rates the customer');
    const r = await rate(ids.customer, d);
    assert.equal(r.outcome, 'written');
    assert.deepEqual((await db.query('SELECT subject_id, rater_id, rate::text AS rate FROM property_reviews WHERE id = $1', [r.review_id])).rows[0],
      { subject_id: ids.supplier, rater_id: ids.customer, rate: '4.5' });
    assert.deepEqual(await inbox(ids.supplier), [['propertyRated', 'وصلك تقييم جديد', `${NAMES.customer} قام بتقييمك بـ 4.5 من 5 على «${TITLE}»`]]);
    assert.deepEqual(await inbox(ids.customer), [], 'the rater is told nothing');
    assert.equal((await rate(ids.customer, d, 3)).outcome, 'already_rated');
    assert.equal(await can(ids.customer, d), false);
  });

  test('PW22: the person who met it replies once; the customer is told; nameless they are «أحد المستخدمين», a nameless seller still «صاحب الإعلان»', async () => {
    const reply = async (who, review) => (await asApp(who, 'SELECT * FROM property_review_reply($1, $2)', [review, 'شكرًا لتعاملك'])).rows[0].outcome;
    for (const [who, name] of [['supplier', NAMES.supplier], ['nameless', 'أحد المستخدمين']]) {
      const p = await property('wantedRent', { contacts: [who] });
      const d = await met(p, ids[who]);
      const { review_id } = await rate(ids.customer, d);
      await clear();
      assert.equal(await reply(ids.customer, review_id), 'not_the_subject');
      assert.equal(await reply(ids[who], review_id), 'replied');
      assert.deepEqual(await inbox(ids.customer), [['newComment', 'رد على تقييمك', `${name}: شكرًا لتعاملك`]], who);
      assert.equal(await reply(ids[who], review_id), 'already_replied');
    }
    const s = await property('sale', { owner: ids.nameless });
    const sd = await met(s);
    const { review_id } = await rate(ids.supplier, sd);
    await clear();
    assert.equal(await reply(ids.nameless, review_id), 'replied');
    assert.deepEqual(await inbox(ids.supplier), [['newComment', 'رد على تقييمك', 'صاحب الإعلان: شكرًا لتعاملك']]);
  });

  test('PW16-PW18: the person who met it left after the yes: still rated, told nothing; a deleted or taken-down post can still be rated', async () => {
    const p = await property('wantedBuy');
    const d = await met(p);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.supplier]);
    await inEtl('UPDATE properties SET deleted_at = now() WHERE id = $1', [p]);
    await clear();
    assert.equal((await rate(ids.customer, d)).outcome, 'written');
    assert.deepEqual(await inbox(ids.supplier), []);
    await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.supplier]);
    const q = await property('wantedBuy');
    const dq = await met(q);
    await inEtl(`UPDATE properties SET status = 'rejected' WHERE id = $1`, [q]);
    assert.equal((await rate(ids.customer, dq)).outcome, 'written', 'taken down');
  });

  test('PW15: a block after the yes leaves the rating possible, either way round', async () => {
    for (const [blocker, blocked] of [['customer', 'supplier'], ['supplier', 'customer']]) {
      await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine})`);
      const p = await property('wantedBuy');
      const d = await met(p);
      await asApp(ids[blocker], 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [ids[blocked]]);
      assert.equal((await rate(ids.customer, d)).outcome, 'written', `${blocker} blocked`);
    }
  });

  test('PW24: the customer is reminded once, in the words of what was wanted; the person who met it of nothing; a sale\'s taker as before', async () => {
    for (const [mode, words] of [['wantedBuy', W.remindedBuy], ['wantedRent', W.remindedRent]]) {
      const p = await property(mode);
      const d = await met(p);
      await clear();
      await intoTheWindow(d);
      await sweep();
      assert.deepEqual(await inbox(ids.customer), [words], mode);
      assert.deepEqual(await inbox(ids.supplier), [], `${mode}: the person who met it`);
      await sweep();
      assert.equal((await inbox(ids.customer)).length, 1, `${mode}: once`);
      await inEtl('DELETE FROM properties WHERE id = $1', [p]);
    }
    const s = await property('sale', { owner: ids.other });
    const sd = await met(s);
    await clear();
    await intoTheWindow(sd);
    await sweep();
    assert.deepEqual([await inbox(ids.supplier), await inbox(ids.other)], [[S.reminded], []], 'a sale: its taker, of the publisher');
  });
});

// =====================================================================================================================================
describe('0570 E a block and a leaving account void a wanted property\'s deal in the wish\'s words; every other property deal\'s unchanged', () => {
  for (const mode of ['wantedBuy', 'wantedRent', 'sale', 'rent', 'other']) {
    test(`${mode}: the customer blocks the person asked: that person (blocked) is told; the blocker nothing`, async () => {
      await proposed(await property(mode));
      await clear();
      await asApp(ids.customer, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [ids.supplier]);
      assert.deepEqual([sorted(await inbox(ids.supplier)), await inbox(ids.customer)], [sorted([blockedTakerWords(VERB[mode]), BLOCKED]), []]);
    });

    test(`${mode}: the person asked blocks the customer: the customer (blocked) is told; the blocker nothing`, async () => {
      await proposed(await property(mode));
      await clear();
      await asApp(ids.supplier, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [ids.customer]);
      assert.deepEqual([sorted(await inbox(ids.customer)), await inbox(ids.supplier)], [sorted([blockedOwnerWords(VERB[mode]), BLOCKED]), []]);
    });

    test(`${mode}: the person asked leaves (account_delete, as the person): the customer is told`, async () => {
      await proposed(await property(mode));
      await clear();
      await asPerson(ids.supplier, 'SELECT account_delete($1)', [ids.supplier]);
      assert.deepEqual(await inbox(ids.customer), [leftWords(VERB[mode])]);
    });
  }
});
