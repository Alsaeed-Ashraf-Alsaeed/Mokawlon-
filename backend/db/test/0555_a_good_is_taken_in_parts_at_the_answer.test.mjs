// منصة مقاولون — 0555 (goods PT1c-a): the answer door understands an amount. A yes to part of a good keeps the rest on sale, a yes to the rest closes it, a yes to more than is left is refused.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   T  the text: 0555's listing_deal_answer is 0454's body with the counted changes written here, apart from the migration (0454's
//      method); the database runs 0555's; the file holds that one statement and its grants; a definer of the owner, as before.
//   N  a deal with no amount (every deal written before goods PT1c-b): closed, or declined, exactly as before, in today's words.
//   P  a part: the stock, the lowest order, the sold amount and the price move; the approval and the deal status stay; the seller,
//      each saver and each contact told once (never the buyer, a blocked pair or a deleted account; once a quarter hour).
//   C  the rest: the good closes as before; each earlier buyer of the round told once (never this buyer, a blocked, a deleted, or
//      a past round's); two answers at once serialise on the good.
//   B  the belt: more than is left is refused as `stock_gone`, the proposal voided, the seller told; a block or a dead good first.
//   D  no: an amount says it, nothing changes.
// Every proposal is made through the propose door as production makes it; the amount is then written onto it as goods PT1c-b's
// door writes it (written before that door existed; 0556's own test holds the door that writes it). Every answer goes through the
// door on the app role. Inboxes are read.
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
const FILE = FILES.find((f) => f.endsWith('_a_good_is_taken_in_parts_at_the_answer.sql'));
const TAG = `q555-${process.pid}-`;
const TITLE = 'أسمنت بورتلاندي';
const KEYS = ['seller', 'a', 'b', 'c', 'd', 'e', 'sus', 'saver', 'contact', 'both', 'blocked', 'blocker', 'gone', 'late', 'mod'];
const ids = {};
let db, app, app2, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = [], client = app) => {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await client.query(sql, params); await client.query('COMMIT'); return r;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`,
    `DELETE FROM moderators WHERE account_id IN (${mine})`,
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

/** An approved, live sale of 500 sacks of `seller`'s; `cols` overrides its stock, lowest order, price and deal status. */
async function good(cols = {}) {
  const c = { category_key: 'cement', quantity: 500, unit_key: 'كيس', min_order: 0, price: 22, price_unit: 'perUnit', price_text: '', deal_status: 'available', ...cols };
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, reviewed_at, is_active, expires_at,
                             quantity, unit_key, min_order, price, price_unit, price_text, deal_status)
       VALUES ($1, $2, $3, $11, 'sale', 'sale', 'approved', now(), true, now() + interval '30 days',
               $4, $5, $6, $7, $8::price_unit, $9, $10::listing_deal_status) RETURNING id`,
      [ids.seller, `${TAG}${tag}`, TITLE, c.quantity, c.unit_key, c.min_order, c.price, c.price_unit, c.price_text, c.deal_status, c.category_key])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q555-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** The pair's one conversation (made the way the loader makes it). */
async function thread(a, b) {
  const [lo, hi] = [a, b].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
const contact = async (who, g) => assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, true);
const save = (who, g) => inEtl('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1, $2)', [who, g]);
/**
 * The seller proposes through the door to `who`, who contacted the good; then the amount goes onto the proposal as goods PT1c-b's
 * door will write it (`quantity` null leaves a deal with no amount, as every deal so far).
 */
async function proposal(g, who, quantity = null, unit = 'كيس') {
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  const p = (await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2)', [g, await thread(ids.seller, who)])).rows[0];
  assert.equal(p.outcome, 'proposed');
  if (quantity !== null) await db.query('UPDATE listing_deals SET quantity = $2, unit_key = $3 WHERE id = $1', [p.deal_id, quantity, unit]);
  return p.deal_id;
}
/** A second proposal open at once on the same good (goods PT1c-b's door will allow one per buyer): written as that door writes it. */
const alsoOpen = async (g, who, quantity) => (await inEtl(
  `INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, quantity, unit_key) VALUES ($1, $2, $3, $4, $5, 'كيس') RETURNING id`,
  [g, ids.seller, who, TITLE, quantity])).rows[0].id;
const answer = async (who, deal, yes, client = app) => (await asApp(who, 'SELECT * FROM listing_deal_answer($1, $2)', [deal, yes], client)).rows[0];
const row = async (g) => (await db.query(
  `SELECT trim_scale(quantity)::text AS quantity, trim_scale(min_order)::text AS min_order, trim_scale(sold_quantity)::text AS sold_quantity,
          trim_scale(price)::text AS price, price_unit::text, price_text, status::text, deal_status::text,
          EXISTS (SELECT 1 FROM listings_live v WHERE v.id = l.id) AS live
     FROM listings l WHERE id = $1`, [g])).rows[0];
const dealRow = async (id) => (await db.query(
  'SELECT state::text, trim_scale(left_after)::text AS left_after, answered_at IS NOT NULL AS answered FROM listing_deals WHERE id = $1', [id])).rows[0];
const inbox = async (who) => (await db.query(
  `SELECT type::text, title, body, target_type::text AS target, target_id, actor_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;
const titles = async (who) => (await inbox(who)).map((x) => x.title);

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); app2 = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect(); await app2.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
  await inEtl('INSERT INTO moderators (account_id) VALUES ($1)', [ids.mod]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await app2?.end(); } });
beforeEach(async () => {
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`);
  await inEtl('UPDATE accounts SET deleted_at = NULL, suspended_at = NULL, suspended_until = NULL WHERE id IN (' + mine + ')');
});

/**
 * A good that the buyers, the contact, `both`, `blocker` and `gone` contacted; that the saver, `both`, `blocked` and its own seller
 * saved; the seller blocked `blocked`, `blocker` blocked the seller (both directions of a block), and `gone` is deleted.
 */
async function watched(cols) {
  const g = await good(cols);
  for (const k of ['a', 'b', 'c', 'd', 'e', 'sus', 'contact', 'both', 'blocker', 'gone']) await contact(ids[k], g);
  for (const k of ['saver', 'both', 'blocked', 'seller']) await save(ids[k], g);
  await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2), ($3, $1)', [ids.seller, ids.blocked, ids.blocker]);
  await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.gone]);
  return g;
}
const PART_TITLE = `تغيّرت كمية «${TITLE}»`;
const part = (left, cleared = false) => ({ type: 'listingUpdate', title: PART_TITLE,
  body: `بيع جزء من «${TITLE}»، والمتوفر الآن ${left}${cleared ? '، ويظهر سعره «عند الطلب».' : '.'}`, by_system: true, actor_id: null });
const pick = (x) => ({ type: x.type, title: x.title, body: x.body, by_system: x.by_system, actor_id: x.actor_id });

// =====================================================================================================================================
describe('T: the text is 0454\'s with the counted changes; the database runs it; the attributes as before', () => {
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
  const code = (s) => s.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  const L = (...lines) => lines.join('\n') + '\n';
  const CUT = 'notice_cut(d.listing_title, 40)';
  const TARGET = "CASE WHEN v_chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(v_chat, d.listing_id)";
  // The changes, written here apart from the migration, code only (the migration's comments are its own).
  const SWAPS = [
    // 1. the variables.
    ['DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_chat uuid;\n',
      L('DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid; v_chat uuid;',
        '  l listings%ROWTYPE; v_left numeric; v_clears boolean; v_q text; v_left_words text; v_title text;'), 1],
    // 2. the good's row, under the lock the door already took.
    ['  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;\n', '  SELECT * INTO l FROM listings WHERE id = v_listing FOR UPDATE;\n', 1],
    // 3. the amount in words; the belt; what the deal leaves.
    ['  IF p_accept THEN\n', L(
      '  IF d.quantity IS NOT NULL THEN',
      "    v_q := listing_count_words(d.quantity, d.unit_key, d.unit_raw, 'gen');",
      '  END IF;',
      '  IF p_accept THEN',
      '    IF d.quantity > l.quantity THEN',
      "      UPDATE listing_deals SET state = 'voided', answered_at = now() WHERE id = d.id;",
      '      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)',
      "      VALUES (d.owner_id, 'system', 'أُلغي طلب التأكيد',",
      `              'لم تعد الكمية التي طلبت من الطرف الآخر تأكيدها متوفرة في «' || ${CUT} || '»، فأُلغي الطلب.',`,
      `              ${TARGET}, true);`,
      "      deal_state := 'voided'; outcome := 'stock_gone'; RETURN;",
      '    END IF;',
      '    v_left := CASE WHEN d.quantity IS NULL THEN 0 ELSE l.quantity - d.quantity END;'), 1],
    // 4. the deal confirmed with what it leaves; then it closes, or it is a part.
    [L("    UPDATE listing_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;",
      "    UPDATE listings SET deal_status = 'sold' WHERE id = d.listing_id;",
      '    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)',
      "    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',",
      `            'أُغلق إعلان «' || ${CUT} || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',`,
      `            ${TARGET}, me, false);`), L(
      "    UPDATE listing_deals SET state = 'confirmed', answered_at = now(), left_after = v_left WHERE id = d.id;",
      '    IF v_left = 0 THEN',
      "      UPDATE listings SET deal_status = 'sold', sold_quantity = sold_quantity + coalesce(d.quantity, quantity) WHERE id = d.listing_id;",
      '      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)',
      "      VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',",
      '              CASE WHEN d.quantity IS NULL',
      `                   THEN 'أُغلق إعلان «' || ${CUT} || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.'`,
      `                   ELSE 'أكد الطرف الآخر أخذ ' || v_q || ' من «' || ${CUT}`,
      "                        || '»، وبيعت الكمية كلها فأُغلق الإعلان. ويمكنه الآن تقييمك.' END,",
      `              ${TARGET}, me, false);`,
      '      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)',
      `      SELECT t.taker_id, 'listingUpdate', 'بيعت بقية «' || ${CUT} || '»',`,
      `             'بيعت بقية «' || ${CUT} || '» وأُغلق الإعلان، ويمكنكما متابعة المحادثة.',`,
      "             CASE WHEN t.chat IS NULL THEN 'listing' ELSE 'chat' END::notification_target, coalesce(t.chat, d.listing_id), true",
      "        FROM (SELECT e.taker_id, deal_conversation(d.owner_id, e.taker_id, 'listing', d.listing_id) AS chat",
      '                FROM (SELECT DISTINCT x.taker_id FROM listing_deals x',
      "                       WHERE x.listing_id = d.listing_id AND x.state = 'confirmed' AND x.reopened_at IS NULL",
      '                         AND x.left_after > 0 AND x.taker_id <> me) e',
      '               WHERE account_is_live(e.taker_id)',
      '                 AND NOT EXISTS (SELECT 1 FROM blocks k',
      '                                  WHERE (k.blocker_id = e.taker_id AND k.blocked_id = d.owner_id)',
      '                                     OR (k.blocker_id = d.owner_id AND k.blocked_id = e.taker_id))) t;',
      '    ELSE',
      "      v_clears := coalesce(l.price > 0 AND (l.price_unit IS NULL OR l.price_unit IN ('total', 'unstated')), false)",
      "                  OR l.price_text <> '';",
      '      UPDATE listings SET quantity = v_left, min_order = least(min_order, v_left), sold_quantity = sold_quantity + d.quantity,',
      '                          price = CASE WHEN v_clears THEN NULL ELSE price END,',
      "                          price_unit = CASE WHEN v_clears THEN 'unstated' ELSE price_unit END,",
      "                          price_text = CASE WHEN v_clears THEN '' ELSE price_text END",
      '       WHERE id = d.listing_id;',
      "      v_left_words := listing_count_words(v_left, d.unit_key, d.unit_raw, 'nom');",
      '      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)',
      "      VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ سلعتك',",
      `              'أكد الطرف الآخر أخذ ' || v_q || ' من «' || ${CUT} || '»، وبقي في إعلانك ' || v_left_words`,
      "              || CASE WHEN v_clears THEN '، ويظهر سعره «عند الطلب» حتى تعدّله' ELSE '' END || '. ويمكنه الآن تقييمك.',",
      `              ${TARGET}, me, false);`,
      `      v_title := 'تغيّرت كمية «' || ${CUT} || '»';`,
      '      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)',
      "      SELECT s.who, 'listingUpdate', v_title,",
      `             'بيع جزء من «' || ${CUT} || '»، والمتوفر الآن ' || v_left_words`,
      "             || CASE WHEN v_clears THEN '، ويظهر سعره «عند الطلب».' ELSE '.' END,",
      "             'listing', d.listing_id, true",
      '        FROM (SELECT x.account_id AS who FROM saved_listings x WHERE x.listing_id = d.listing_id',
      '              UNION',
      "              SELECT c.other_id FROM advert_contacts c WHERE c.kind = 'listing' AND c.advert_id = d.listing_id) s",
      '       WHERE s.who <> d.owner_id AND s.who <> me',
      '         AND NOT EXISTS (SELECT 1 FROM blocks k',
      '                          WHERE (k.blocker_id = s.who AND k.blocked_id = d.owner_id)',
      '                             OR (k.blocker_id = d.owner_id AND k.blocked_id = s.who))',
      '         AND NOT EXISTS (SELECT 1 FROM notifications n',
      '                          WHERE n.account_id = s.who AND n.target_id = d.listing_id AND n.title = v_title',
      "                            AND n.created_at > now() - interval '15 minutes');",
      '    END IF;'), 1],
    // 5. no: an amount says it.
    [`            'رفض الطرف الآخر تأكيد أخذ «' || ${CUT} || '». لم يُغلق الإعلان.',\n`, L(
      '            CASE WHEN d.quantity IS NULL',
      `                 THEN 'رفض الطرف الآخر تأكيد أخذ «' || ${CUT} || '». لم يُغلق الإعلان.'`,
      `                 ELSE 'رفض الطرف الآخر تأكيد أخذ ' || v_q || ' من «' || ${CUT} || '». لم يتغير إعلانك.' END,`), 1],
  ];

  test('0555\'s body is 0454\'s with the five counted changes; every 0454 comment line is kept; the database runs 0555\'s', async () => {
    const earlier = lastDefinition('listing_deal_answer', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0454_a_notice_quotes_a_title_cut_at_a_word.sql');
    let want = earlier.body;
    for (const [from, to, k] of SWAPS) {
      assert.equal(occurrences(want, from), k, `${JSON.stringify(from.slice(0, 70))} is not in 0454's body ${k} time(s)`);
      want = want.split(from).join(to);
    }
    const mine = bodies(FILE, 'listing_deal_answer');
    assert.equal(mine.length, 1);
    assert.equal(code(mine[0]), code(want), `${FILE} is not 0454's body with the counted changes`);
    const comments = (s) => s.split('\n').filter((l) => /^\s*--/.test(l));
    const kept = comments(mine[0]);
    for (const line of comments(earlier.body)) assert.ok(kept.includes(line), `0454's comment line is gone: ${line}`);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'listing_deal_answer' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    // The LAST migration that states it is the installed one: this file's until a later migration restates it (0561: a rental's
    // words), and then that one's, whose own test holds it.
    const last = lastDefinition('listing_deal_answer', FILES);
    assert.equal(rows[0].prosrc, last.file === FILE ? mine[0] : last.body, `the database does not run ${last.file}'s text`);
  });

  test('the file holds that one statement and its grants, as 0454 wrote them, and nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const body = bodies(FILE, 'listing_deal_answer')[0];
    const rest = sql.replace(body, '').split('\n').filter((l) => l.trim() !== '' && !/^\s*--/.test(l));
    assert.deepEqual(rest, [
      'CREATE OR REPLACE FUNCTION public.listing_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)',
      ' RETURNS record', ' LANGUAGE plpgsql', ' SECURITY DEFINER', " SET search_path TO 'public'", 'AS $function$$function$;',
      'REVOKE ALL ON FUNCTION listing_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;',
      'GRANT EXECUTE ON FUNCTION listing_deal_answer(uuid, boolean) TO mokawlon_app;',
    ]);
  });

  test('a definer of the owner, search_path = public, volatile; the owner and the app may execute it, nobody else', async () => {
    const { rows: [p] } = await db.query(
      `SELECT prosecdef, proowner::regrole::text AS owner, proconfig, provolatile, proacl::text[] AS acl
         FROM pg_proc WHERE oid = 'listing_deal_answer(uuid,boolean)'::regprocedure`);
    assert.deepEqual(p, { prosecdef: true, owner: 'mokawlon_owner', proconfig: ['search_path=public'], provolatile: 'v',
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner'] });
  });
});

// =====================================================================================================================================
describe('N: a deal with no amount closes, or is declined, as before', () => {
  test('yes: the good is sold, sold_quantity is its whole stock, the deal leaves 0; today\'s words; the savers told by 0471, not as a part', async () => {
    const g = await watched();
    const d = await proposal(g, ids.a);
    assert.deepEqual(await answer(ids.a, d, true), { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.deepEqual(await row(g), { quantity: '500', min_order: '0', sold_quantity: '500', price: '22', price_unit: 'perUnit', price_text: '',
      status: 'approved', deal_status: 'sold', live: false });
    assert.deepEqual(await dealRow(d), { state: 'confirmed', left_after: '0', answered: true });
    assert.deepEqual(await inbox(ids.seller), [{ type: 'dealConfirmed', title: 'تأكيد أخذ سلعتك',
      body: `أُغلق إعلان «${TITLE}» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.`, target: 'chat', target_id: await thread(ids.seller, ids.a),
      actor_id: ids.a, by_system: false }]);
    assert.deepEqual(await titles(ids.saver), ['إعلان محفوظ لم يعد متاحًا'], 'the saver hears 0471\'s notice, and no part notice');
  });

  test('no: declined in today\'s words; nothing about the good changes', async () => {
    const g = await watched();
    const d = await proposal(g, ids.a);
    assert.deepEqual(await answer(ids.a, d, false), { outcome: 'declined', deal_state: 'declined' });
    assert.equal((await row(g)).quantity, '500');
    assert.deepEqual((await inbox(ids.seller)).map(pick), [{ type: 'dealDeclined', title: 'لم يتم تأكيد أخذ السلعة',
      body: `رفض الطرف الآخر تأكيد أخذ «${TITLE}». لم يُغلق الإعلان.`, by_system: false, actor_id: ids.a }]);
    assert.deepEqual(await titles(ids.saver), []);
  });
});

// =====================================================================================================================================
describe('P: a part keeps the rest on sale', () => {
  test('120 of 500: 380 left, approved and live; the seller, each saver and each contact told once; nobody else', async () => {
    const g = await watched();
    const d = await proposal(g, ids.a, 120);
    assert.deepEqual(await answer(ids.a, d, true), { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.deepEqual(await row(g), { quantity: '380', min_order: '0', sold_quantity: '120', price: '22', price_unit: 'perUnit', price_text: '',
      status: 'approved', deal_status: 'available', live: true });
    assert.deepEqual(await dealRow(d), { state: 'confirmed', left_after: '380', answered: true });
    assert.deepEqual(await inbox(ids.seller), [{ type: 'dealConfirmed', title: 'تأكيد أخذ سلعتك',
      body: `أكد الطرف الآخر أخذ 120 كيسًا من «${TITLE}»، وبقي في إعلانك 380 كيسًا. ويمكنه الآن تقييمك.`, target: 'chat',
      target_id: await thread(ids.seller, ids.a), actor_id: ids.a, by_system: false }]);
    for (const k of ['saver', 'contact', 'both', 'b']) {
      assert.deepEqual(await inbox(ids[k]), [{ ...part('380 كيسًا'), target: 'listing', target_id: g }], `${k} is told once`);
    }
    assert.deepEqual((await inbox(ids.a)).map((x) => x.type), ['dealProposed'], 'the buyer, who acted, hears nothing more');
    for (const k of ['blocked', 'blocker', 'gone', 'mod']) assert.deepEqual(await inbox(ids[k]), [], `${k} hears nothing`);
  });

  test('once a quarter hour per person and good: a second part tells nobody told again; another notice, person or good does not count', async () => {
    const g = await watched();
    await db.query("UPDATE listings SET deal_status = 'reserved' WHERE id = $1", [g]);
    await answer(ids.a, await proposal(g, ids.a, 120), true);
    assert.deepEqual(await titles(ids.saver), ['أصبح الإعلان محجوزًا', PART_TITLE], '0468\'s notice about the good does not stand in for this one');
    await save(ids.late, g);
    assert.equal((await answer(ids.b, await proposal(g, ids.b, 80), true)).outcome, 'confirmed');
    assert.equal((await row(g)).quantity, '300');
    const parts = async (k) => (await inbox(ids[k])).filter((x) => x.title === PART_TITLE);
    assert.deepEqual((await parts('saver')).map((x) => x.body), [part('380 كيسًا').body], 'once a quarter hour');
    assert.deepEqual((await parts('late')).map((x) => x.body), [part('300 كيس').body], 'another person\'s notice does not stand in for theirs');
    assert.deepEqual((await inbox(ids.seller)).map((x) => x.body).at(-1), `أكد الطرف الآخر أخذ 80 كيسًا من «${TITLE}»، وبقي في إعلانك 300 كيس. ويمكنه الآن تقييمك.`);
    const h = await good();
    await contact(ids.a, h); await save(ids.saver, h);
    await answer(ids.a, await proposal(h, ids.a, 100), true);
    assert.deepEqual((await parts('saver')).map((x) => x.target_id), [g, h], 'a notice about another good of the same title does not stand in');
    await db.query("UPDATE notifications SET created_at = created_at - interval '16 minutes' WHERE account_id = $1", [ids.saver]);
    await answer(ids.c, await proposal(g, ids.c, 20), true);
    assert.deepEqual((await parts('saver')).map((x) => x.body), [part('380 كيسًا').body, part('400 كيس').body, part('280 كيسًا').body]);
  });

  test('the lowest order follows what is left; the deal status «محجوز» stays', async () => {
    const g = await good({ min_order: 200, deal_status: 'reserved' });
    await contact(ids.a, g);
    await answer(ids.a, await proposal(g, ids.a, 400), true);
    assert.deepEqual(await row(g), { quantity: '100', min_order: '100', sold_quantity: '400', price: '22', price_unit: 'perUnit', price_text: '',
      status: 'approved', deal_status: 'reserved', live: true });
    const h = await good({ min_order: 50 });
    await contact(ids.a, h);
    await answer(ids.a, await proposal(h, ids.a, 100), true);
    assert.deepEqual([(await row(h)).quantity, (await row(h)).min_order], ['400', '50']);
  });

  for (const [name, cols, after] of [
    ['a total', { price: 18000, price_unit: 'total' }, null],
    ['an unstated price with an amount', { price: 22, price_unit: 'unstated' }, null],
    ['a price with no unit', { price: 22, price_unit: null }, null],
    ['a price written in words', { price: null, price_unit: 'unstated', price_text: 'حسب الكمية' }, null],
    ['a price per unit', { price: 45, price_unit: 'perUnit' }, ['45', 'perUnit', '']],
  ]) {
    test(`${name}: ${after ? 'kept' : 'cleared to «السعر عند الطلب», and the seller and the savers told so'}; the approval kept`, async () => {
      const g = await good(cols);
      await contact(ids.a, g); await save(ids.saver, g);
      await answer(ids.a, await proposal(g, ids.a, 120), true);
      const r = await row(g);
      assert.deepEqual([r.price, r.price_unit, r.price_text, r.status, r.live], [...(after ?? [null, 'unstated', '']), 'approved', true]);
      const cleared = !after;
      assert.equal((await inbox(ids.seller)).at(-1).body, `أكد الطرف الآخر أخذ 120 كيسًا من «${TITLE}»، وبقي في إعلانك 380 كيسًا`
        + `${cleared ? '، ويظهر سعره «عند الطلب» حتى تعدّله' : ''}. ويمكنه الآن تقييمك.`);
      assert.deepEqual((await inbox(ids.saver)).map(pick), [part('380 كيسًا', cleared)]);
    });
  }

  test('another unit: the deal\'s own unit and case, in the seller\'s words', async () => {
    // Two is where the cases part: «مترين مربعين» after a preposition, «متران مربعان» as what is left.
    const g = await good({ category_key: 'redBrick', quantity: 4, unit_key: 'متر مربع' });
    await contact(ids.a, g); await save(ids.saver, g);
    await answer(ids.a, await proposal(g, ids.a, 2, 'متر مربع'), true);
    assert.equal((await inbox(ids.seller)).at(-1).body, `أكد الطرف الآخر أخذ مترين مربعين من «${TITLE}»، وبقي في إعلانك متران مربعان. ويمكنه الآن تقييمك.`);
    assert.equal((await inbox(ids.saver)).at(-1).body, `بيع جزء من «${TITLE}»، والمتوفر الآن متران مربعان.`);
  });
});

// =====================================================================================================================================
describe('C: the rest closes the good, and each earlier buyer of the round is told', () => {
  test('120 then 380: sold with no review, no moderator told; the seller\'s words; a told «بيعت بقية» in its chat; b not; the savers by 0471', async () => {
    const g = await watched();
    await answer(ids.a, await proposal(g, ids.a, 120), true);
    await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
    const d = await proposal(g, ids.b, 380);
    assert.deepEqual(await answer(ids.b, d, true), { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.deepEqual(await row(g), { quantity: '380', min_order: '0', sold_quantity: '500', price: '22', price_unit: 'perUnit', price_text: '',
      status: 'approved', deal_status: 'sold', live: false });
    assert.deepEqual(await dealRow(d), { state: 'confirmed', left_after: '0', answered: true });
    assert.deepEqual((await inbox(ids.seller)).map(pick), [{ type: 'dealConfirmed', title: 'تأكيد أخذ سلعتك',
      body: `أكد الطرف الآخر أخذ 380 كيسًا من «${TITLE}»، وبيعت الكمية كلها فأُغلق الإعلان. ويمكنه الآن تقييمك.`, by_system: false, actor_id: ids.b }]);
    assert.deepEqual(await inbox(ids.a), [{ type: 'listingUpdate', title: `بيعت بقية «${TITLE}»`,
      body: `بيعت بقية «${TITLE}» وأُغلق الإعلان، ويمكنكما متابعة المحادثة.`, target: 'chat', target_id: await thread(ids.seller, ids.a),
      actor_id: null, by_system: true }]);
    assert.deepEqual((await inbox(ids.b)).map((x) => x.type), ['dealProposed']);
    assert.deepEqual(await titles(ids.saver), ['إعلان محفوظ لم يعد متاحًا']);
    assert.deepEqual(await inbox(ids.mod), []);
  });

  test('a deal with no amount after a part closes the rest: sold_quantity is the whole round, today\'s words, the earlier buyer told', async () => {
    const g = await watched();
    await answer(ids.a, await proposal(g, ids.a, 120), true);
    await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
    await answer(ids.b, await proposal(g, ids.b), true);
    assert.deepEqual([(await row(g)).sold_quantity, (await row(g)).deal_status], ['500', 'sold']);
    assert.equal((await inbox(ids.seller))[0].body, `أُغلق إعلان «${TITLE}» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.`);
    assert.deepEqual(await titles(ids.a), [`بيعت بقية «${TITLE}»`]);
  });

  test('told once each: not this buyer\'s own earlier part, not a blocked (either way), a deleted, a suspended, or a past round\'s buyer', async () => {
    const g = await watched();
    // a past round: c took 50, then the seller marked it sold by hand and put it back (0447 stamps reopened_at).
    await answer(ids.c, await proposal(g, ids.c, 50), true);
    await db.query("UPDATE listings SET deal_status = 'sold' WHERE id = $1", [g]);
    await db.query("UPDATE listings SET deal_status = 'available' WHERE id = $1", [g]);
    assert.equal((await row(g)).sold_quantity, '0', 'the round starts again (0553)');
    // this round: a twice, d (then blocked with the seller), gone (then deleted), b (who closes it), each a part.
    await answer(ids.a, await proposal(g, ids.a, 50), true);
    await answer(ids.a, await proposal(g, ids.a, 50), true);
    await answer(ids.d, await proposal(g, ids.d, 50), true);
    await answer(ids.e, await proposal(g, ids.e, 50), true);
    await answer(ids.sus, await proposal(g, ids.sus, 50), true);
    await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.gone]);
    await answer(ids.gone, await proposal(g, ids.gone, 50), true);
    await answer(ids.b, await proposal(g, ids.b, 50), true);
    assert.equal((await row(g)).quantity, '100');
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2), ($2, $3)', [ids.d, ids.seller, ids.e]);
    await inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [ids.sus]);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.gone]);
    await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
    await answer(ids.b, await proposal(g, ids.b, 100), true);
    assert.equal((await row(g)).deal_status, 'sold');
    const told = async (k) => (await titles(ids[k])).filter((t) => t === `بيعت بقية «${TITLE}»`).length;
    assert.deepEqual({ a: await told('a'), b: await told('b'), c: await told('c'), d: await told('d'), e: await told('e'),
      sus: await told('sus'), gone: await told('gone') }, { a: 1, b: 0, c: 0, d: 0, e: 0, sus: 0, gone: 0 });
  });

  test('two yeses at once on 300 and 200 of 500 serialise on the good: the second reads what the first left, and closes it', async () => {
    const g = await watched();
    const first = await proposal(g, ids.a, 300);
    const second = await alsoOpen(g, ids.b, 200);
    // a's answer holds the good's row; b's answer, on another connection, must wait for it (the app role's waits are not visible
    // to the owner in pg_stat_activity, so the wait is read as «b has not returned while a holds the lock»).
    await app.query('BEGIN');
    let waiting, settled = false;
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.a]);
      assert.equal((await app.query('SELECT * FROM listing_deal_answer($1, true)', [first])).rows[0].outcome, 'confirmed');
      waiting = answer(ids.b, second, true, app2).finally(() => { settled = true; });
      waiting.catch(() => {});
      await new Promise((r) => setTimeout(r, 600));
      assert.equal(settled, false, 'the second answer waits on the good\'s lock');
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.deepEqual(await waiting, { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.deepEqual([(await row(g)).quantity, (await row(g)).sold_quantity, (await row(g)).deal_status], ['200', '500', 'sold']);
    assert.deepEqual([(await dealRow(first)).left_after, (await dealRow(second)).left_after], ['200', '0']);
  });
});

// =====================================================================================================================================
describe('B: the belt', () => {
  const GONE = { type: 'system', title: 'أُلغي طلب التأكيد',
    body: `لم تعد الكمية التي طلبت من الطرف الآخر تأكيدها متوفرة في «${TITLE}»، فأُلغي الطلب.`, by_system: true, actor_id: null };

  test('more than is left: `stock_gone`, the proposal voided, the good untouched, the seller told in the deal\'s chat; nobody else', async () => {
    const g = await watched();
    const first = await proposal(g, ids.a, 300);
    const late = await alsoOpen(g, ids.b, 300);
    await answer(ids.a, first, true);
    await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
    assert.deepEqual(await answer(ids.b, late, true), { outcome: 'stock_gone', deal_state: 'voided' });
    assert.deepEqual(await dealRow(late), { state: 'voided', left_after: null, answered: true });
    assert.deepEqual([(await row(g)).quantity, (await row(g)).sold_quantity, (await row(g)).deal_status], ['200', '300', 'available']);
    assert.deepEqual(await inbox(ids.seller), [{ ...GONE, target: 'chat', target_id: await thread(ids.seller, ids.b) }]);
    for (const k of ['a', 'saver', 'contact']) assert.deepEqual(await inbox(ids[k]), [], `${k} hears nothing`);
  });

  test('a blocked pair is `blocked` first, and a good off the live set is `voided` first: the belt says nothing then', async () => {
    const g = await watched();
    const d = await proposal(g, ids.a, 600);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.seller, ids.a]);
    assert.equal((await answer(ids.a, d, true)).outcome, 'blocked');
    assert.equal((await dealRow(d)).state, 'proposed');
    await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [ids.seller, ids.a]);
    await inEtl("UPDATE listings SET expires_at = now() - interval '1 minute' WHERE id = $1", [g]);
    assert.equal((await answer(ids.a, d, true)).outcome, 'voided');
    assert.deepEqual(await titles(ids.seller), []);
  });
});

// =====================================================================================================================================
describe('D: no', () => {
  test('a deal with an amount says it; nothing about the good changes', async () => {
    const g = await watched();
    const d = await proposal(g, ids.a, 120);
    assert.deepEqual(await answer(ids.a, d, false), { outcome: 'declined', deal_state: 'declined' });
    assert.deepEqual(await row(g), { quantity: '500', min_order: '0', sold_quantity: '0', price: '22', price_unit: 'perUnit', price_text: '',
      status: 'approved', deal_status: 'available', live: true });
    assert.deepEqual((await inbox(ids.seller)).map(pick), [{ type: 'dealDeclined', title: 'لم يتم تأكيد أخذ السلعة',
      body: `رفض الطرف الآخر تأكيد أخذ 120 كيسًا من «${TITLE}». لم يتغير إعلانك.`, by_system: false, actor_id: ids.a }]);
    assert.deepEqual(await inbox(ids.saver), []);
  });
});
