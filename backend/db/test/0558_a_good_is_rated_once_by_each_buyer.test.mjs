// منصة مقاولون — 0558 (goods PT1d): a good is rated once by each buyer, and a rental once per rental (owner, PD2 «1-b», 26 Nov 2026; D3, 25 Nov 2026).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   S  the schema: per_deal (NOT NULL, false by default), the partial index once by each buyer, one_per_listing gone and
//      one_per_deal kept; the rule for every offer type; the two helpers the definers' alone, the banner's question the app's; the
//      backfill, the migration's own statement run on a fixture.
//   R  through the doors on the app role: two buyers of one good each rate it, counted and told; one buyer who took a good twice
//      rates once, through either deal, and the banner asks on the newer; a rental is rated on each rental; a good that changed
//      mode keeps what each rating was, both ways; two ratings of one buyer at once write one row and one notice.
//   W  the reminder sweep: once per good of each buyer, on their first open deal; a rental on each; nobody who rated.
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
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_a_good_is_rated_once_by_each_buyer\.sql$/.test(f));
const TAG = `q558-${process.pid}-`;
const TITLE = 'أسمنت بورتلاندي';
const KEYS = ['seller', 'a', 'b', 'c', 'd'];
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
    await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await client.query(sql, params); await client.query('COMMIT'); return r;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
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

/** An approved, live good of the seller's: by default a sale of 500 sacks (taken in parts); `rent: true` a rental (taken whole). */
async function good({ rent = false } = {}) {
  const c = rent
    ? { offer_type: 'rent', offer_group: 'rent', quantity: 0, unit_key: null, price_unit: 'perDay' }
    : { offer_type: 'sale', offer_group: 'sale', quantity: 500, unit_key: 'كيس', price_unit: 'perUnit' };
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
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q558-' || $2 || '.webp')`, [g, tag]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  for (const k of ['a', 'b', 'c', 'd']) {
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
/** The seller proposes the good to `who` (an amount, or the whole good) and `who` says yes: the confirmed deal's id. */
async function taken(g, who, quantity) {
  await inEtl(`DELETE FROM rate_limits WHERE ${METERS}`);
  const th = await thread(ids.seller, who);
  const { rows: [p] } = quantity === undefined
    ? await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2)', [g, th])
    : await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2, $3)', [g, th, quantity]);
  assert.equal(p.outcome, 'proposed');
  const { rows: [a] } = await asApp(who, 'SELECT * FROM listing_deal_answer($1, $2)', [p.deal_id, true]);
  assert.equal(a.outcome, 'confirmed');
  return p.deal_id;
}
/** A rental taken whole is sold; the seller puts it back (the loader's way), so it may be rented again. */
const backOnOffer = (g) => inEtl(`UPDATE listings SET deal_status = 'available' WHERE id = $1`, [g]);
/** The good changes mode (the loader's way): a rental becomes a sale, or a sale a rental, and is on offer again. */
const becomes = (g, group) => inEtl(
  `UPDATE listings SET offer_type = $2, offer_group = $2, deal_status = 'available', quantity = 0, unit_key = NULL WHERE id = $1`, [g, group]);
const rate = (who, deal, r = 5, client = app) => asApp(who, 'SELECT * FROM listing_review_write($1, $2, $3)', [deal, r, 'تعامل ممتاز'], client)
  .then((x) => x.rows[0]);
const canRate = (who, deal) => asApp(who, 'SELECT listing_review_can_write($1) AS v', [deal]).then((x) => x.rows[0].v);
const asks = (who, deal) => asApp(who, 'SELECT listing_review_asks($1) AS v', [deal]).then((x) => x.rows[0].v);
const ratingsOf = async (g) => (await db.query(
  'SELECT deal_id, rater_id, per_deal FROM listing_reviews WHERE listing_id = $1 ORDER BY written_at, id', [g])).rows;
const told = async () => (await db.query(
  `SELECT target_id FROM notifications WHERE account_id = $1 AND type = 'newRating' ORDER BY created_at, id`, [ids.seller])).rows.map((r) => r.target_id);
const counter = async () => Number((await db.query('SELECT good_count FROM account_ratings WHERE account_id = $1', [ids.seller])).rows[0]?.good_count ?? 0);

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  app2 = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect(); await app2.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await app2?.end(); } });
beforeEach(async () => {
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM rating_reminders WHERE account_id IN (${mine})`);
});

describe('0558 S the schema', () => {
  test('per_deal is a NOT NULL boolean, false by default; once by each buyer is UNIQUE (listing_id, rater_id) WHERE NOT per_deal; one_per_listing is gone, one_per_deal stays', async () => {
    assert.deepEqual((await db.query(
      `SELECT format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null, pg_get_expr(d.adbin, d.adrelid) AS dflt
         FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attrelid = 'listing_reviews'::regclass AND a.attname = 'per_deal'`)).rows,
      [{ type: 'boolean', not_null: true, dflt: 'false' }]);
    assert.deepEqual((await db.query(
      `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'listing_reviews' AND indexname LIKE 'listing_reviews_one_per_%'
        ORDER BY indexname`)).rows,
      [{ indexname: 'listing_reviews_one_per_buyer',
         indexdef: 'CREATE UNIQUE INDEX listing_reviews_one_per_buyer ON public.listing_reviews USING btree (listing_id, rater_id) WHERE (NOT per_deal)' },
       { indexname: 'listing_reviews_one_per_deal',
         indexdef: 'CREATE UNIQUE INDEX listing_reviews_one_per_deal ON public.listing_reviews USING btree (deal_id)' }]);
  });

  test('a rental is rated per deal, every other offer once by each buyer; the rule and the open deal are the definers\' alone, the banner\'s question the app\'s', async () => {
    const types = (await db.query(
      'SELECT t.key, t.group_key, listing_rated_per_deal(t.group_key) AS per_deal FROM listing_offer_types t ORDER BY t.key')).rows;
    assert.ok(types.length >= 3, 'CONTROL: the offer types are there to ask about');
    for (const t of types) assert.equal(t.per_deal, t.group_key === 'rent', t.key);
    assert.deepEqual((await db.query("SELECT listing_rated_per_deal('rent') AS r, listing_rated_per_deal('sale') AS s, listing_rated_per_deal('wanted') AS w")).rows,
      [{ r: true, s: false, w: false }]);
    const may = async (role, fn) => (await db.query('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS v', [role, fn])).rows[0].v;
    const expect = {
      'listing_rated_per_deal(text)': [false, false, false],
      'listing_review_open(uuid)': [false, false, false],
      'listing_review_asks(uuid)': [true, false, false],
      'listing_review_can_write(uuid)': [true, false, false],
      'listing_review_write(uuid,numeric,text)': [true, false, false],
      'rating_reminders_sweep(integer)': [false, true, false],
    };
    for (const [fn, want] of Object.entries(expect)) {
      assert.deepEqual([await may('mokawlon_app', fn), await may('mokawlon_worker', fn), await may('mokawlon_ro', fn)], want, fn);
      // PUBLIC holds nothing: an ACL is written (NULL would be the default, PUBLIC's EXECUTE) and has no «=X» entry.
      const { rows: [acl] } = await db.query('SELECT array_to_string(proacl, \',\') AS acl FROM pg_proc WHERE oid = $1::regprocedure', [fn]);
      assert.ok(acl.acl !== null && !/(^|,)=X/.test(acl.acl), `${fn}: ${acl.acl}`);
    }
    assert.deepEqual((await db.query(
      "SELECT p.proname, p.prosecdef FROM pg_proc p WHERE p.proname IN ('listing_rated_per_deal', 'listing_review_open', 'listing_review_asks') ORDER BY 1")).rows,
      [{ proname: 'listing_rated_per_deal', prosecdef: false }, { proname: 'listing_review_asks', prosecdef: true },
       { proname: 'listing_review_open', prosecdef: false }]);
  });

  test('the backfill (the migration\'s own statement, on a fixture): a rental\'s rating is per deal, a sale\'s is not', async () => {
    const rental = await good({ rent: true });
    const sale = await good();
    const r1 = (await rate(ids.a, await taken(rental, ids.a))).review_id;
    const r2 = (await rate(ids.a, await taken(sale, ids.a, 10))).review_id;
    assert.ok(r1 && r2);
    const flag = async () => (await db.query('SELECT id, per_deal FROM listing_reviews WHERE id = ANY($1) ORDER BY per_deal DESC', [[r1, r2]])).rows;
    assert.deepEqual(await flag(), [{ id: r1, per_deal: true }, { id: r2, per_deal: false }], 'the door wrote each from its listing');
    await inEtl('UPDATE listing_reviews SET per_deal = false WHERE id = ANY($1)', [[r1, r2]]);
    const text = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const m = text.match(/^UPDATE listing_reviews r SET per_deal = true\n[\s\S]*?;$/m);
    assert.ok(m, 'the backfill statement is not in the migration');
    await inEtl(m[0].replace(/;$/, ' AND r.id = ANY($1::uuid[])'), [[r1, r2]]);
    assert.deepEqual(await flag(), [{ id: r1, per_deal: true }, { id: r2, per_deal: false }]);
  });
});

describe('0558 R through the doors', () => {
  test('two buyers of one good each rate it: two ratings, each counted and told; another buyer\'s rating does not close a deal (P14)', async () => {
    const g = await good();
    const A = await taken(g, ids.a, 10);
    const B = await taken(g, ids.b, 20);
    const before = await counter();
    assert.deepEqual([await canRate(ids.a, A), await canRate(ids.b, B)], [true, true]);
    assert.deepEqual([await asks(ids.a, A), await asks(ids.b, B)], [true, true], 'each buyer is asked on their own deal; another buyer\'s newer deal is not theirs');
    const wa = await rate(ids.a, A, 4);
    assert.equal(wa.outcome, 'written');
    assert.deepEqual([await canRate(ids.b, B), await asks(ids.b, B)], [true, true], 'a\'s rating leaves b\'s deal open');
    const wb = await rate(ids.b, B, 5);
    assert.equal(wb.outcome, 'written');
    assert.deepEqual(await ratingsOf(g), [{ deal_id: A, rater_id: ids.a, per_deal: false }, { deal_id: B, rater_id: ids.b, per_deal: false }]);
    assert.equal(await counter(), before + 2);
    assert.deepEqual(await told(), [wa.review_id, wb.review_id], 'the seller is told of each');
    assert.deepEqual([(await rate(ids.a, A)).outcome, await canRate(ids.a, A), await canRate(ids.b, B)], ['already_rated', false, false]);
  });

  test('one buyer who took a good twice rates once: the banner asks on the newer deal, either deal carries the rating, then both are closed (P15)', async () => {
    const g = await good();
    const A = await taken(g, ids.a, 10);
    const B = await taken(g, ids.a, 15);
    assert.deepEqual([await canRate(ids.a, A), await canRate(ids.a, B)], [true, true], 'the strip offers it on each');
    assert.deepEqual([await asks(ids.a, A), await asks(ids.a, B)], [false, true], 'the banner asks once, on the newer');
    assert.deepEqual([await asks(ids.b, B), await asks(ids.seller, B), await asks(null, B)], [false, false, false], 'only of the taker');
    const w = await rate(ids.a, A, 3);
    assert.equal(w.outcome, 'written', 'through the older deal');
    assert.deepEqual([await canRate(ids.a, A), await canRate(ids.a, B), await asks(ids.a, A), await asks(ids.a, B)], [false, false, false, false]);
    assert.deepEqual(await rate(ids.a, B, 5), { outcome: 'already_rated', review_id: null });
    assert.deepEqual(await ratingsOf(g), [{ deal_id: A, rater_id: ids.a, per_deal: false }]);
    assert.deepEqual(await told(), [w.review_id], 'told once');
  });

  test('a rental is rated on each rental: the banner asks on each, two ratings per deal, a rated deal is already_rated (D3)', async () => {
    const g = await good({ rent: true });
    const D = await taken(g, ids.a);
    await backOnOffer(g);
    const E = await taken(g, ids.a);
    assert.deepEqual([await asks(ids.a, D), await asks(ids.a, E)], [true, true]);
    const wd = await rate(ids.a, D, 4);
    assert.equal(wd.outcome, 'written');
    assert.deepEqual([await canRate(ids.a, D), await canRate(ids.a, E), await asks(ids.a, E)], [false, true, true]);
    const we = await rate(ids.a, E, 5);
    assert.equal(we.outcome, 'written');
    assert.deepEqual(await ratingsOf(g), [{ deal_id: D, rater_id: ids.a, per_deal: true }, { deal_id: E, rater_id: ids.a, per_deal: true }]);
    assert.deepEqual([(await rate(ids.a, D)).outcome, await canRate(ids.a, D), await canRate(ids.a, E)], ['already_rated', false, false]);
    assert.deepEqual(await told(), [wd.review_id, we.review_id]);
  });

  test('a good that changes mode keeps what each rating was: a rental rated per deal becomes a sale and is rated once more; a sale rated once becomes a rental and each rental is rated', async () => {
    // A rental, rented twice; the NEWER rental is rated (per deal); then it is a sale.
    const g = await good({ rent: true });
    const F = await taken(g, ids.a);
    await backOnOffer(g);
    const G = await taken(g, ids.a);
    assert.equal((await rate(ids.a, G)).outcome, 'written');
    await becomes(g, 'sale');
    assert.deepEqual([await canRate(ids.a, F), await asks(ids.a, F)], [true, true],
      'a rating per deal is not a rating once for all, and a rated newer deal does not take the banner\'s question away');
    assert.equal((await rate(ids.a, F)).outcome, 'written');
    const H = await taken(g, ids.a);
    assert.deepEqual([await canRate(ids.a, H), (await rate(ids.a, H)).outcome], [false, 'already_rated'], 'now once for all');
    assert.deepEqual((await ratingsOf(g)).map((r) => [r.deal_id, r.per_deal]), [[G, true], [F, false]]);
    // A sale, bought and rated once for all; then it is a rental, and the same buyer rents it.
    const s = await good();
    const J = await taken(s, ids.b, 10);
    assert.equal((await rate(ids.b, J)).outcome, 'written');
    await becomes(s, 'rent');
    const K = await taken(s, ids.b);
    assert.deepEqual([await canRate(ids.b, K), await asks(ids.b, K)], [true, true], 'a rental is rated per deal, whatever was rated before');
    assert.equal((await rate(ids.b, K)).outcome, 'written');
    assert.deepEqual((await ratingsOf(s)).map((r) => [r.deal_id, r.per_deal]), [[J, false], [K, true]]);
  });

  test('the same buyer rates two deals of one good at once: one waits for the good, then already_rated; one row, one notice (P29)', async () => {
    const g = await good();
    const A = await taken(g, ids.c, 10);
    const B = await taken(g, ids.c, 10);
    const pid1 = (await app.query('SELECT pg_backend_pid() AS p')).rows[0].p;
    const pid2 = (await app2.query('SELECT pg_backend_pid() AS p')).rows[0].p;
    const lock = new pg.Client({ connectionString: OWNER_URL });
    await lock.connect();
    try {
      await lock.query('BEGIN');
      await lock.query('SELECT 1 FROM listings WHERE id = $1 FOR UPDATE', [g]);
      const one = rate(ids.c, A, 4, app).then((v) => v, (e) => ({ error: e.message }));
      const two = rate(ids.c, B, 2, app2).then((v) => v, (e) => ({ error: e.message }));
      let waiting = 0;
      for (let k = 0; k < 200 && waiting < 2; k++) {
        waiting = Number((await db.query('SELECT count(DISTINCT pid) AS n FROM pg_locks WHERE pid = ANY($1) AND NOT granted', [[pid1, pid2]])).rows[0].n);
        if (waiting < 2) await new Promise((r) => setTimeout(r, 20));
      }
      assert.equal(waiting, 2, 'CONTROL: both raters wait for the good');
      await lock.query('COMMIT');
      const outs = [await one, await two];
      assert.deepEqual(outs.map((o) => o.outcome).sort(), ['already_rated', 'written'], JSON.stringify(outs));
    } finally { await lock.query('ROLLBACK').catch(() => {}); await lock.end(); }
    assert.equal((await ratingsOf(g)).length, 1);
    assert.equal((await told()).length, 1);
  });
});

describe('0558 W the reminder', () => {
  test('once per good of each buyer, on their first open deal; another buyer on theirs; a rental on each; nobody who rated', async () => {
    const sweep = async () => Number((await db.query('SELECT rating_reminders_sweep(200) AS n')).rows[0].n);
    // Everything is decided BEFORE any deal is moved into the window, and all are moved in one statement, so a sweep anywhere sees
    // the final state.
    const g = await good();
    const A = await taken(g, ids.a, 10);
    const B = await taken(g, ids.a, 10);
    const C = await taken(g, ids.b, 10);
    const I = await taken(g, ids.d, 10);
    assert.equal((await rate(ids.d, I)).outcome, 'written');
    const r = await good({ rent: true });
    const D = await taken(r, ids.a);
    await backOnOffer(r);
    const E = await taken(r, ids.a);
    // A rental rented twice by c, the first rental rated (per deal), then a sale: the second is c's first OPEN deal on it.
    const r2 = await good({ rent: true });
    const F = await taken(r2, ids.c);
    assert.equal((await rate(ids.c, F)).outcome, 'written');
    await backOnOffer(r2);
    const G = await taken(r2, ids.c);
    await becomes(r2, 'sale');
    const days = { [A]: 6, [B]: 5, [C]: 5, [I]: 5, [D]: 6, [E]: 5, [F]: 6, [G]: 5 };
    await inEtl(
      `UPDATE listing_deals d SET answered_at = now() - x.n * interval '1 day', proposed_at = now() - (x.n + 0.5) * interval '1 day'
         FROM jsonb_each_text($1::jsonb) AS j(id, v), LATERAL (SELECT j.v::numeric AS n) x
        WHERE d.id = j.id::uuid`, [JSON.stringify(days)]);
    await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
    await sweep();
    const reminded = async () => (await db.query(
      `SELECT thing_id, account_id FROM rating_reminders WHERE kind = 'good' AND account_id IN (${mine}) ORDER BY thing_id`)).rows;
    const want = [[A, ids.a], [C, ids.b], [D, ids.a], [E, ids.a], [G, ids.c]].map(([t, a]) => ({ thing_id: t, account_id: a }))
      .sort((x, y) => (x.thing_id < y.thing_id ? -1 : 1));
    assert.deepEqual(await reminded(), want, 'not B (a\'s second take of the good), not I (d rated), not F (rated)');
    const inbox = async (who) => Number((await db.query(
      `SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND title = 'لم تقيّم بعد'`, [who])).rows[0].n);
    assert.deepEqual([await inbox(ids.a), await inbox(ids.b), await inbox(ids.c), await inbox(ids.d)], [3, 1, 1, 0]);
    await sweep();
    assert.deepEqual(await reminded(), want, 'sent once: a second sweep adds nothing');
    assert.deepEqual([await inbox(ids.a), await inbox(ids.b), await inbox(ids.c), await inbox(ids.d)], [3, 1, 1, 0]);
  });
});
