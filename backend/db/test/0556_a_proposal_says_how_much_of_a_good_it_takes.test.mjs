// منصة مقاولون — 0556 (goods PT1c-b): a proposal says how much of a good it takes. The propose door takes an amount, refuses one that is not free, and a good taken whole stays as it was.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   T  the text: 0556's listing_deal_propose is 0520's body with the counted changes written here, apart from the migration (0454's
//      method); the database runs 0556's, and only it (the two-argument door is gone, a two-argument call is this one); the file
//      holds the two new functions, the DROP and the door, with their grants, and nothing else; who may execute each.
//   K  listing_takes_in_part: a sale with a stated quantity and a unit (a key, or the seller's own words) is taken in parts.
//   F  listing_free: the caller's own good only; what open proposals ask (no amount = the whole stock) comes off its quantity; a
//      buyer who left, is suspended or is blocked with the seller (either way round) asks for nothing; never below 0.
//   W  a good taken whole: an amount other than its own is `whole_only`; one open proposal per GOOD; no amount stored; a wanted
//      post is refused as before.
//   Q  a good taken in parts: one open proposal per BUYER; an amount over what is free is `stock_short`; a bad amount is
//      `bad_quantity` (a fraction on a counted unit, unless it is all that is free); no amount (an app before goods PT2) is a whole
//      take, as before, while nothing is asked; the amount and the unit stored; the buyer's notice says the amount, and «يُغلق الإعلان»
//      only when it is the whole stock. No refusal spends a meter. Two proposals at once serialise on the good.
// Every proposal is made through the door on the app role, as production makes it. Inboxes are read.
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
const FILE = FILES.find((f) => f.endsWith('_a_proposal_says_how_much_of_a_good_it_takes.sql'));
const TAG = `q556-${process.pid}-`;
const TITLE = 'أسمنت بورتلاندي';
const KEYS = ['seller', 'stranger', 'a', 'b', 'c', 'd'];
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
/** `sql` on the owner's connection with `who` as the session's account (NULL: no session), for the functions only the doors call. */
const asOwnerFor = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
const METERS = `scope IN ('deal_propose', 'deal_propose_pair')`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM rate_limits WHERE ${METERS}`,
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

/** An approved, live good of `owner`'s (the seller's): by default a sale of 500 sacks; `cols` overrides any column named. */
async function good(cols = {}) {
  const c = { owner: ids.seller, category_key: 'cement', offer_type: 'sale', offer_group: 'sale', quantity: 500, unit_key: 'كيس', unit_raw: null,
    min_order: 0, price: 22, price_unit: 'perUnit', ...cols };
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, reviewed_at, is_active, expires_at,
                             quantity, unit_key, unit_raw, min_order, price, price_unit)
       VALUES ($1, $2, $3, $4, $5, $6, 'approved', now(), true, now() + interval '30 days', $7, $8, $9, $10, $11, $12::price_unit) RETURNING id`,
      [c.owner, `${TAG}${tag}`, TITLE, c.category_key, c.offer_type, c.offer_group, c.quantity, c.unit_key, c.unit_raw, c.min_order, c.price,
        c.price_unit])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q556-' || $2 || '.webp')`, [id, tag]);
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
/** `who` contacts the good (the door the chat calls), so the seller may name them. */
const contact = async (who, g) => assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, true);
/** A good the four buyers contacted. */
async function contacted(cols) {
  const g = await good(cols);
  for (const k of ['a', 'b', 'c', 'd']) await contact(ids[k], g);
  return g;
}
/**
 * The seller proposes the good to `who` through the door, on the app role: with an amount (sent as text, so the database reads
 * exactly what was written), or, with `quantity` undefined, through the two-argument call an app before goods PT2 makes.
 */
async function propose(g, who, quantity, client = app) {
  const th = await thread(ids.seller, who);
  const { rows: [r] } = quantity === undefined
    ? await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2)', [g, th], client)
    : await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2, $3)', [g, th, quantity], client);
  return r;
}
const outcome = async (...args) => (await propose(...args)).outcome;
const dealRow = async (id) => (await db.query(
  'SELECT state::text, trim_scale(quantity)::text AS quantity, unit_key, unit_raw FROM listing_deals WHERE id = $1', [id])).rows[0];
const asked = async (who) => (await db.query(
  `SELECT title, body, target_type::text AS target, target_id FROM notifications WHERE account_id = $1 AND type = 'dealProposed' ORDER BY created_at, id`,
  [who])).rows;
const free = async (g, who = ids.seller) => (await asOwnerFor(who, 'SELECT trim_scale(listing_free($1))::text AS v', [g])).rows[0].v;
const meters = async () => (await db.query(
  `SELECT coalesce(sum(window_count), 0)::int AS w, coalesce(sum(day_count), 0)::int AS d FROM rate_limits WHERE ${METERS}`)).rows[0];
const withdraw = (deal) => asApp(ids.seller, 'SELECT * FROM listing_deal_withdraw($1)', [deal]);

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); app2 = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect(); await app2.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await app2?.end(); } });
beforeEach(async () => {
  await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`);
  await inEtl('UPDATE accounts SET deleted_at = NULL, suspended_at = NULL, suspended_until = NULL WHERE id IN (' + mine + ')');
});

// =====================================================================================================================================
describe('T: the text is 0520\'s with the counted changes; the database runs it, and only it; who may execute each', () => {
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
  const CUT = 'notice_cut(v_title, 40)';
  // The door's comment as 0440 left it (0413's duty, 0440's lock), which the DROP takes away and the file restates.
  const DOOR_COMMENT = 'S-G1 (0413): the publisher of a live, non-wanted listing proposes a deal to the other party of their thread, who must have '
    + 'contacted THIS listing. Refusals are outcomes and write nothing. 0440: the person named\'s account row is taken FOR SHARE before they are read '
    + 'as live, so a deletion or a suspension of that account that is still open is waited for, and a proposal never names an account that left in the same moment.';
  // The changes, written here apart from the migration, code only (the migration's comments are its own).
  const SWAPS = [
    // 1. the variables.
    ['v_title text; v_chat uuid; v_notice uuid;\n',
      L('v_title text; v_chat uuid; v_notice uuid;', '  v_part boolean; v_free numeric; v_q numeric; v_unit_key text; v_unit_raw text; v_decimals smallint;'), 1],
    // 2. «any open proposal on the good» becomes the whole / part branch.
    [L("  IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = p_listing AND d.state = 'proposed') THEN",
      "    outcome := 'already_proposed'; RETURN;",
      '  END IF;'), L(
      '  v_part := listing_takes_in_part(l.offer_group, l.quantity, l.unit_key, l.unit_raw);',
      '  IF NOT v_part THEN',
      "    IF p_quantity IS NOT NULL AND p_quantity IS DISTINCT FROM l.quantity THEN outcome := 'whole_only'; RETURN; END IF;",
      "    IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = p_listing AND d.state = 'proposed') THEN",
      "      outcome := 'already_proposed'; RETURN;",
      '    END IF;',
      '  ELSE',
      "    IF EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = p_listing AND d.taker_id = taker AND d.state = 'proposed') THEN",
      "      outcome := 'already_proposed'; RETURN;",
      '    END IF;',
      '    v_free := listing_free(p_listing);',
      '    IF p_quantity IS NULL THEN',
      "      IF v_free < l.quantity THEN outcome := 'already_proposed'; RETURN; END IF;",
      '    ELSE',
      '      SELECT u.decimals INTO v_decimals FROM listing_units u WHERE u.key = l.unit_key;',
      '      IF p_quantity <= 0 OR p_quantity <> round(p_quantity, 3)',
      '         OR (v_decimals = 0 AND p_quantity <> trunc(p_quantity) AND p_quantity <> v_free) THEN',
      "        outcome := 'bad_quantity'; RETURN;",
      '      END IF;',
      "      IF p_quantity > v_free THEN outcome := 'stock_short'; RETURN; END IF;",
      "      v_q := p_quantity; v_unit_key := l.unit_key; v_unit_raw := nullif(l.unit_raw, '');",
      '    END IF;',
      '  END IF;'), 1],
    // 3. the deal stores the amount and the unit.
    [L('  INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, proposal_notice_id)',
      '  VALUES (p_listing, me, taker, v_title, v_notice) RETURNING id INTO deal_id;'), L(
      '  INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title, proposal_notice_id, quantity, unit_key, unit_raw)',
      '  VALUES (p_listing, me, taker, v_title, v_notice, v_q, v_unit_key, v_unit_raw) RETURNING id INTO deal_id;'), 1],
    // 4. the notice says the amount; «يُغلق الإعلان» only for the whole stock; no amount keeps today's words.
    [`          'يفيد صاحب «' || ${CUT} || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',\n`, L(
      '          CASE WHEN v_q IS NULL',
      `               THEN 'يفيد صاحب «' || ${CUT} || '» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.'`,
      `               ELSE 'يفيد صاحب «' || ${CUT} || '» بأنكما اتفقتما وأنك أخذت منه ' || listing_count_words(v_q, v_unit_key, v_unit_raw, 'acc')`,
      "                    || '. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك ' || CASE WHEN v_q = l.quantity THEN 'يُغلق الإعلان و' ELSE '' END",
      "                    || 'يتيح لك تقييم صاحبه.' END,"), 1],
  ];

  test('0556\'s door is 0520\'s body with the four counted changes; every 0520 comment line is kept; the database runs 0556\'s, and only it', async () => {
    const earlier = lastDefinition('listing_deal_propose', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0520_a_deal_that_stops_being_proposed_reads_its_question_and_tells_its_chat.sql');
    let want = earlier.body;
    for (const [from, to, k] of SWAPS) {
      assert.equal(occurrences(want, from), k, `${JSON.stringify(from.slice(0, 70))} is not in 0520's body ${k} time(s)`);
      want = want.split(from).join(to);
    }
    const mine = bodies(FILE, 'listing_deal_propose');
    assert.equal(mine.length, 1);
    assert.equal(code(mine[0]), code(want), `${FILE} is not 0520's body with the counted changes`);
    const comments = (s) => s.split('\n').filter((l) => /^\s*--/.test(l));
    const kept = comments(mine[0]);
    for (const line of comments(earlier.body)) assert.ok(kept.includes(line), `0520's comment line is gone: ${line}`);
    const { rows } = await db.query(
      "SELECT p.oid::regprocedure::text AS sig, p.prosrc FROM pg_proc p WHERE p.proname = 'listing_deal_propose' AND p.pronamespace = 'public'::regnamespace");
    assert.deepEqual(rows.map((r) => r.sig), ['listing_deal_propose(uuid,uuid,numeric)'], 'one door, with three arguments');
    // The LAST migration that states it is the installed one: this file's until a later migration restates it (0561: a rental's
    // words), and then that one's, whose own test holds it.
    const last = lastDefinition('listing_deal_propose', FILES);
    assert.equal(rows[0].prosrc, last.file === FILE ? mine[0] : last.body, `the database does not run ${last.file}'s text`);
    assert.equal((await db.query("SELECT to_regprocedure('listing_deal_propose(uuid,uuid)') AS f")).rows[0].f, null, 'the two-argument door is still there');
    // the DROP took the door's comment with it: restated word for word as 0440 left it, until a later migration restates the comment
    // (0568: a wanted post is proposed too), whose own test holds it word for word.
    const restated = FILES.filter((f) => f > FILE
      && readFileSync(join(MIGRATIONS, f), 'utf8').includes('COMMENT ON FUNCTION listing_deal_propose(uuid, uuid, numeric) IS'));
    if (restated.length === 0) {
      assert.equal((await db.query("SELECT obj_description('listing_deal_propose(uuid,uuid,numeric)'::regprocedure, 'pg_proc') AS c")).rows[0].c, DOOR_COMMENT);
    }
  });

  test('the database runs the file\'s two new functions', async () => {
    for (const name of ['listing_takes_in_part', 'listing_free']) {
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1, name);
      const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace", [name]);
      assert.deepEqual(rows.map((r) => r.prosrc), [mine[0]], name);
    }
  });

  test('the file holds the two functions, the DROP and the door, with their comments and grants, and nothing else', () => {
    let sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    for (const name of ['listing_takes_in_part', 'listing_free', 'listing_deal_propose']) sql = sql.replace(bodies(FILE, name)[0], '');
    const rest = sql.split('\n').filter((l) => l.trim() !== '' && !/^\s*--/.test(l));
    assert.deepEqual(rest, [
      'CREATE FUNCTION listing_takes_in_part(p_offer_group text, p_quantity numeric, p_unit_key text, p_unit_raw text)',
      '  RETURNS boolean', '  LANGUAGE sql', '  IMMUTABLE', "  SET search_path TO 'public'", 'AS $function$$function$;',
      'COMMENT ON FUNCTION listing_takes_in_part(text, numeric, text, text) IS',
      "  '0556 (goods PT1c-b): whether a good is taken in parts: a sale with a stated quantity and a unit (a key or its own words). Every other good is taken whole. Plain arguments, so a reader of listings_live can ask it.';",
      'REVOKE ALL ON FUNCTION listing_takes_in_part(text, numeric, text, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;',
      'GRANT EXECUTE ON FUNCTION listing_takes_in_part(text, numeric, text, text) TO mokawlon_app;',
      'CREATE FUNCTION listing_free(p_listing uuid)',
      '  RETURNS numeric', '  LANGUAGE sql', '  STABLE', '  SECURITY DEFINER', "  SET search_path TO 'public'", 'AS $function$$function$;',
      'COMMENT ON FUNCTION listing_free(uuid) IS',
      "  '0556 (goods PT1c-b): how much of the caller''s own good is free: its quantity less what its open proposals ask (no amount = the whole stock; a buyer who left, is suspended or is blocked with the seller = nothing), never below 0. NULL for a good that is not the caller''s.';",
      'REVOKE ALL ON FUNCTION listing_free(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;',
      'DROP FUNCTION listing_deal_propose(uuid, uuid);',
      'CREATE FUNCTION public.listing_deal_propose(p_listing uuid, p_thread uuid, p_quantity numeric DEFAULT NULL, OUT outcome text, OUT deal_id uuid)',
      ' RETURNS record', ' LANGUAGE plpgsql', ' SECURITY DEFINER', " SET search_path TO 'public'", 'AS $function$$function$;',
      'REVOKE ALL ON FUNCTION listing_deal_propose(uuid, uuid, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;',
      'GRANT EXECUTE ON FUNCTION listing_deal_propose(uuid, uuid, numeric) TO mokawlon_app;',
      'COMMENT ON FUNCTION listing_deal_propose(uuid, uuid, numeric) IS',
      `  '${DOOR_COMMENT.replaceAll("'", "''")}';`,
    ]);
  });

  // listing_free was the doors' alone here; 0557 (goods PT1c-c) grants it to the app for the deal strip, and its own test holds
  // what the app is then told. This reads the database as it stands after every migration.
  test('who may execute: the app the door and the whole-or-parts test; listing_free its owner, and the app since 0557', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, prosecdef, proowner::regrole::text AS owner, proconfig, provolatile, proacl::text[] AS acl
         FROM pg_proc p WHERE p.proname IN ('listing_deal_propose', 'listing_free', 'listing_takes_in_part') ORDER BY 1`);
    const OWNER = 'mokawlon_owner=X/mokawlon_owner', APP = 'mokawlon_app=X/mokawlon_owner';
    const common = { owner: 'mokawlon_owner', proconfig: ['search_path=public'] };
    assert.deepEqual(rows, [
      { sig: 'listing_deal_propose(uuid,uuid,numeric)', prosecdef: true, provolatile: 'v', acl: [OWNER, APP], ...common },
      { sig: 'listing_free(uuid)', prosecdef: true, provolatile: 's', acl: [OWNER, APP], ...common },
      { sig: 'listing_takes_in_part(text,numeric,text,text)', prosecdef: false, provolatile: 'i', acl: [OWNER, APP], ...common },
    ]);
  });
});

// =====================================================================================================================================
describe('K: listing_takes_in_part', () => {
  test('a sale with a stated quantity and a unit; nothing else', async () => {
    const cases = [
      [['sale', 500, 'كيس', null], true],
      [['sale', 0.5, null, 'شوال'], true],              // the seller's own words for the unit
      [['rent', 500, 'كيس', null], false],
      [['wanted', 500, 'كيس', null], false],
      [['sale', 0, 'كيس', null], false],                // no stated quantity
      [['sale', null, 'كيس', null], false],
      [['sale', 500, null, null], false],               // no unit
      [['sale', 500, null, ''], false],
      [['sale', 500, null, '  \t'], false],        // what Dart's trim() strips is no unit (app_trim, not btrim)
      [[null, 500, 'كيس', null], false],
    ];
    for (const [args, want] of cases) {
      const { rows: [r] } = await asApp(ids.seller, 'SELECT listing_takes_in_part($1, $2, $3, $4) AS v', args);
      assert.equal(r.v, want, JSON.stringify(args));
    }
  });
});

// =====================================================================================================================================
describe('F: listing_free', () => {
  test('the caller\'s own good: its quantity less what is asked; another\'s, or no session, NULL', async () => {
    const g = await contacted();
    assert.equal(await free(g), '500');
    const a = await propose(g, ids.a, 300);
    assert.equal(a.outcome, 'proposed');
    assert.equal(await free(g), '200');
    assert.equal(await free(g, ids.stranger), null, 'a stranger is told nothing');
    assert.equal(await free(g, ids.a), null, 'nor is a buyer');
    assert.equal(await free(g, null), null, 'nor a caller with no session');
    // the app asks it too since 0557 (the deal strip), with the same answers: 0557's test.
    // closed proposals ask nothing.
    await withdraw(a.deal_id);
    assert.equal(await free(g), '500');
  });

  test('a proposal with no amount asks for the whole stock; never below 0', async () => {
    const g = await contacted();
    assert.equal(await outcome(g, ids.a), 'proposed');
    assert.equal(await free(g), '0');
    const h = await contacted();
    assert.equal(await outcome(h, ids.a, 300), 'proposed');
    await inEtl('UPDATE listings SET quantity = 100 WHERE id = $1', [h]);
    assert.equal(await free(h), '0', 'what is asked over the stock leaves nothing, not less');
  });

  test('a buyer who left, is suspended, or is blocked with the seller either way round asks for nothing', async () => {
    for (const [why, set] of [
      ['the seller blocked them', (who) => inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.seller, who])],
      ['they blocked the seller', (who) => inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [who, ids.seller])],
      ['they are suspended', (who) => inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [who])],
      ['they left', (who) => inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [who])],
    ]) {
      await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);  // three a day to one person: each round starts with none spent
      const g = await contacted();
      assert.equal(await outcome(g, ids.a, 300), 'proposed');
      assert.equal(await outcome(g, ids.b, 100), 'proposed');
      await set(ids.a);
      assert.equal(await free(g), '400', why);
      // and the door reads the same: b may not ask again, c may have the 400.
      assert.equal(await outcome(g, ids.c, 401), 'stock_short', why);
      assert.equal(await outcome(g, ids.c, 400), 'proposed', why);
      await inEtl('DELETE FROM blocks WHERE blocker_id IN ($1, $2) OR blocked_id IN ($1, $2)', [ids.a, ids.seller]);
      await inEtl('UPDATE accounts SET deleted_at = NULL, suspended_at = NULL, suspended_until = NULL WHERE id = $1', [ids.a]);
    }
  });
});

// =====================================================================================================================================
describe('W: a good taken whole', () => {
  // Today's words: a sale's, and since 0561 (goods B10, RT2) a rental's, which says «استأجرت» where a sale says «أخذت».
  const today = (verb) => `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك ${verb} السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.`;
  const SALE = ['هل أخذت هذه السلعة؟', today('أخذت')];
  const RENT = ['هل استأجرت هذه السلعة؟', today('استأجرت')];
  for (const [what, cols, TODAY] of [
    ['a rent', { offer_type: 'monthlyRent', offer_group: 'rent' }, RENT],
    ['a sale with no unit', { unit_key: null }, SALE],
    ['a sale whose own unit words are only spaces', { unit_key: null, unit_raw: '  ' }, SALE],
  ]) {
    test(`${what}: an amount other than its own is whole_only; its own, or none, is a whole take with no amount stored, in today's words`, async () => {
      const g = await contacted(cols);
      assert.equal(await outcome(g, ids.a, '120'), 'whole_only');
      assert.equal(await outcome(g, ids.a, '500.5'), 'whole_only');
      const p = await propose(g, ids.a, '500');
      assert.equal(p.outcome, 'proposed');
      assert.deepEqual(await dealRow(p.deal_id), { state: 'proposed', quantity: null, unit_key: null, unit_raw: null });
      assert.deepEqual((await asked(ids.a)).map((x) => [x.title, x.body]), [TODAY]);
      // one open proposal per GOOD: nobody else, with an amount or without.
      assert.equal(await outcome(g, ids.b), 'already_proposed');
      assert.equal(await outcome(g, ids.b, '500'), 'already_proposed');
      await withdraw(p.deal_id);
      const q = await propose(g, ids.b);
      assert.equal(q.outcome, 'proposed');
      assert.equal((await dealRow(q.deal_id)).quantity, null);
    });
  }

  test('a good with no stated quantity takes no amount at all', async () => {
    const g = await contacted({ quantity: 0 });
    assert.equal(await outcome(g, ids.a, '1'), 'whole_only');
    assert.equal(await outcome(g, ids.a), 'proposed');
  });

  test('a wanted post takes no amount: refused whole_only with one, proposed whole without (refused as «wanted» until 0568)', async () => {
    // The contact is written as the loader writes it, as before; since 0568 the chat's door notes it too (0568's own test, W1).
    const g = await good({ offer_type: 'wantedBuy', offer_group: 'wanted' });
    await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('listing', $1, $2, $3)", [g, ids.seller, ids.a]);
    assert.equal(await outcome(g, ids.a, '120'), 'whole_only');
    assert.equal(await outcome(g, ids.a), 'proposed');
  });
});

// =====================================================================================================================================
describe('Q: a good taken in parts', () => {
  const words = (q, closes) => `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك أخذت منه ${q}. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك ${closes ? 'يُغلق الإعلان و' : ''}يتيح لك تقييم صاحبه.`;

  test('120 of 500: proposed with the amount and the unit; the buyer told the amount, in the chat; nobody else told', async () => {
    const g = await contacted();
    const p = await propose(g, ids.a, '120');
    assert.equal(p.outcome, 'proposed');
    assert.deepEqual(await dealRow(p.deal_id), { state: 'proposed', quantity: '120', unit_key: 'كيس', unit_raw: null });
    assert.deepEqual(await asked(ids.a), [{ title: 'هل أخذت هذه السلعة؟', body: words('120 كيسًا', false), target: 'chat',
      target_id: await thread(ids.seller, ids.a) }]);
    for (const k of ['seller', 'b', 'c', 'd']) {
      assert.equal((await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = $1', [ids[k]])).rows[0].n, 0, k);
    }
  });

  test('the whole stock says it closes the good; one sack is «كيسًا واحدًا»; the seller\'s own unit words', async () => {
    const g = await contacted();
    assert.equal(await outcome(g, ids.a, '500'), 'proposed');
    assert.equal((await asked(ids.a))[0].body, words('500 كيس', true));
    const h = await contacted();
    assert.equal(await outcome(h, ids.b, '1'), 'proposed');
    assert.equal((await asked(ids.b))[0].body, words('كيسًا واحدًا', false));
    const k = await contacted({ unit_key: null, unit_raw: 'شوال', quantity: 10 });
    const p = await propose(k, ids.c, '2.5');
    assert.equal(p.outcome, 'proposed');
    assert.deepEqual(await dealRow(p.deal_id), { state: 'proposed', quantity: '2.5', unit_key: null, unit_raw: 'شوال' });
    assert.equal((await asked(ids.c))[0].body, words('2.5 شوال', false));
  });

  test('one open proposal per BUYER, and only what is free: 300 to a, then b 250 is stock_short, b 200 proposed, c 1 stock_short', async () => {
    const g = await contacted();
    assert.equal(await outcome(g, ids.a, '300'), 'proposed');
    assert.equal(await outcome(g, ids.a, '1'), 'already_proposed', 'the same buyer twice');
    assert.equal(await outcome(g, ids.b, '250'), 'stock_short');
    assert.equal(await outcome(g, ids.b, '200'), 'proposed');
    assert.equal((await asked(ids.b))[0].body, words('200 كيس', false), '200 is not the whole stock, so it does not say it closes');
    assert.equal(await outcome(g, ids.c, '1'), 'stock_short');
    assert.equal(await outcome(g, ids.a, '1'), 'already_proposed', 'the same buyer is told that first, even with nothing free');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM listing_deals WHERE listing_id = $1 AND state = 'proposed'", [g])).rows[0].n, 2);
    // only an OPEN proposal bars the same buyer: withdrawn, a may be asked again, for what is free.
    const open = (await db.query("SELECT id FROM listing_deals WHERE listing_id = $1 AND taker_id = $2 AND state = 'proposed'", [g, ids.a])).rows[0].id;
    await withdraw(open);
    assert.equal(await outcome(g, ids.a, '301'), 'stock_short');
    assert.equal(await outcome(g, ids.a, '300'), 'proposed');
  });

  test('no amount (an app before goods PT2): a whole take with no amount stored, in today\'s words, only while nothing is asked', async () => {
    const g = await contacted();
    const p = await propose(g, ids.a);
    assert.equal(p.outcome, 'proposed');
    assert.deepEqual(await dealRow(p.deal_id), { state: 'proposed', quantity: null, unit_key: null, unit_raw: null });
    assert.equal((await asked(ids.a))[0].body,
      `يفيد صاحب «${TITLE}» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.`);
    assert.equal(await outcome(g, ids.b), 'already_proposed');
    assert.equal(await outcome(g, ids.b, '1'), 'stock_short', 'a proposal with no amount asks for the whole stock');
    const h = await contacted();
    assert.equal(await outcome(h, ids.a, '1'), 'proposed');
    assert.equal(await outcome(h, ids.b), 'already_proposed', 'an old app cannot take the whole of a good that is partly asked');
  });

  test('bad_quantity: zero or less, more than three decimals, a fraction on a counted unit; before stock_short', async () => {
    const g = await contacted();
    for (const q of ['0', '-5', '1.2345', '2.5', '0.001']) assert.equal(await outcome(g, ids.a, q), 'bad_quantity', q);
    assert.equal(await outcome(g, ids.a, '1000.5'), 'bad_quantity', 'a bad amount is said before a short stock');
    assert.equal(await outcome(g, ids.a, '-1000'), 'bad_quantity');
    assert.equal(await outcome(g, ids.a, '2.000'), 'proposed', 'trailing zeros are a whole number');
    assert.equal((await db.query("SELECT trim_scale(quantity)::text AS q FROM listing_deals WHERE listing_id = $1 AND state = 'proposed'", [g])).rows[0].q, '2');
  });

  test('a measured unit takes up to three decimals: 0.7 and 1.4 and 2.5 tonnes, and 1.234', async () => {
    const g = await contacted({ unit_key: 'طن', quantity: 5 });
    for (const [who, q, said] of [['a', '0.7', '0.7 طن'], ['b', '1.4', '1.4 طن'], ['c', '2.5', '2.5 طن']]) {
      assert.equal(await outcome(g, ids[who], q), 'proposed', q);
      assert.equal((await asked(ids[who])).at(-1).body, words(said, false), q);
    }
    assert.equal(await free(g), '0.4');
    assert.equal(await outcome(g, ids.d, '0.4001'), 'bad_quantity');
    assert.equal(await outcome(g, ids.d, '0.401'), 'stock_short');
    const h = await contacted({ unit_key: 'طن', quantity: 5 });
    assert.equal(await outcome(h, ids.d, '1.234'), 'proposed');
  });

  test('a good written as «2.5 كيس» before the units counted is taken whole by its 2.5, and by nothing else fractional', async () => {
    const g = await contacted({ quantity: 2.5 });
    assert.equal(await outcome(g, ids.a, '1.5'), 'bad_quantity');
    assert.equal(await outcome(g, ids.a, '1'), 'proposed');
    assert.equal(await outcome(g, ids.b, '1.5'), 'proposed', 'what is free is exactly 1.5, so it may be taken');
    const h = await contacted({ quantity: 2.5 });
    const p = await propose(h, ids.c, '2.5');
    assert.equal(p.outcome, 'proposed');
    assert.equal((await dealRow(p.deal_id)).quantity, '2.5');
    assert.equal((await asked(ids.c))[0].body, words('2.5 كيس', true));
  });

  test('no refusal spends a meter; a proposal spends one of each', async () => {
    const g = await contacted();
    const w = await contacted({ offer_type: 'monthlyRent', offer_group: 'rent' });
    assert.deepEqual(await meters(), { w: 0, d: 0 });
    for (const [ad, who, q, want] of [[g, 'a', '0', 'bad_quantity'], [g, 'a', '501', 'stock_short'], [w, 'a', '7', 'whole_only']]) {
      assert.equal(await outcome(ad, ids[who], q), want);
    }
    assert.deepEqual(await meters(), { w: 0, d: 0 }, 'a refusal spent a meter');
    assert.equal(await outcome(g, ids.a, '500'), 'proposed');
    const after = await meters();
    assert.ok(after.w > 0 && after.d > 0, 'the proposal spent nothing');
    assert.equal(await outcome(g, ids.b, '1'), 'stock_short');
    assert.equal(await outcome(g, ids.a, '1'), 'already_proposed');
    assert.deepEqual(await meters(), after, 'a refusal after a proposal spent a meter');
  });

  test('two proposals at once of 300 each on 500 serialise on the good: the second reads what the first asked', async () => {
    const g = await contacted();
    const [tha, thb] = [await thread(ids.seller, ids.a), await thread(ids.seller, ids.b)];
    await app.query('BEGIN');
    let waiting, settled = false;
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.seller]);
      assert.equal((await app.query('SELECT * FROM listing_deal_propose($1, $2, $3)', [g, tha, '300'])).rows[0].outcome, 'proposed');
      waiting = asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2, $3)', [g, thb, '300'], app2).finally(() => { settled = true; });
      waiting.catch(() => {});
      await new Promise((r) => setTimeout(r, 600));
      assert.equal(settled, false, 'the second proposal waits on the good\'s lock');
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.equal((await waiting).rows[0].outcome, 'stock_short');
    assert.equal(await free(g), '200');
  });
});
