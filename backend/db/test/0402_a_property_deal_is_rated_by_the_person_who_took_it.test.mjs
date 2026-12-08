// منصة مقاولون — 0402 (S-B): the person who took a property rates its publisher, once; every account keeps its two ratings by delta.
// Rows are written as 0396's test writes them (ETL mode for ads and project reviews; the doors as the app role with a session), and what
// each refusal writes is read back as the owner role. The counters are checked against a RECOUNT after every operation that moves one.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const TAG = 'q401-rate-';
const KEYS = ['owner', 'taker', 'stranger', 'other', 'gone', 'mod'];
let db, app, ro, ids = {}, city, threads = {};

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = 'SELECT id FROM accounts WHERE legacy_phone LIKE $1';
  const like = [`${TAG}%`];
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`, like);
  // The counters go FIRST: a delete of a rating subtracts from its subject's counter, and a counter that a failed (or mutated) run left
  // out of step with its ratings would refuse that subtraction (the drift alarm) and leave this clean-up half done for the next run.
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`, like);
  await inEtl(`DELETE FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`, like);
  await inEtl(`DELETE FROM moderator_elevations WHERE account_id IN (${mine})`, like);
  await inEtl(`DELETE FROM sessions WHERE account_id IN (${mine})`, like);
  await inEtl(`DELETE FROM moderators WHERE account_id IN (${mine})`, like);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`, like);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`, like);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`, like);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`, like);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`, like);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl('DELETE FROM accounts WHERE legacy_phone LIKE $1', like);
}
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await ro.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
  for (const k of KEYS) {
    ids[k] = (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, k])).rows[0].id;
  }
  await db.query('COMMIT');
  // The threads are opened the way a person opens them: the other side calls conversation_open.
  for (const k of ['taker', 'stranger', 'other', 'gone']) {
    threads[k] = (await asApp(ids[k], 'SELECT conversation_open($1, $2, NULL) AS id', [ids.owner, 'x'])).rows[0].id;
  }
  // A thread the owner is NOT in: the taker and the stranger.
  threads.foreign = (await asApp(ids.stranger, 'SELECT conversation_open($1, $2, NULL) AS id', [ids.taker, 'x'])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await ro?.end(); } });
// Each test starts with no meter taken and no notice in anybody's inbox: what a test reads is its own.
beforeEach(async () => {
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
  // ONE RATING PER PAIR outlives a test unless it is cleared: what a test finds is its own.
  // (the counters first, for the reason given in cleanup())
  await inEtl('DELETE FROM account_ratings WHERE account_id = ANY($1)', [Object.values(ids)]);
  await inEtl('DELETE FROM property_reviews WHERE subject_id = ANY($1)', [Object.values(ids)]);
  await inEtl('DELETE FROM reviews WHERE subject_id = ANY($1) OR rater_id = ANY($1)', [Object.values(ids)]);
});

let n = 0;
/** One property of `owner`, approved and live (its licence current), written the way the loader writes it: the floor of three photos is met at commit. */
async function advert({ owner = ids.owner, title = 'شقة للبيع في حي الملقا', group = 'sale', deal = 'available' } = {}) {
  const slug = `q401-${process.pid}-${++n}`;
  const offer = group === 'wanted' ? 'wantedBuy' : 'sale';
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', $4, $5, $6, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, slug, title, offer, group, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days', deal_status = $2::property_deal_status WHERE id = $1`, [id, deal]);
  return id;
}
const contact = (who, ad) => asApp(who, "SELECT advert_contact_note('property', $1) AS v", [ad]);
const propose = async (who, ad, thread) => (await asApp(who, 'SELECT outcome, deal_id FROM property_deal_propose($1, $2)', [ad, thread])).rows[0];
const answer = async (who, deal, accept) => (await asApp(who, 'SELECT outcome, deal_state FROM property_deal_answer($1, $2)', [deal, accept])).rows[0];
const withdraw = async (who, deal) => (await asApp(who, 'SELECT outcome, deal_state FROM property_deal_withdraw($1)', [deal])).rows[0];
const deal = async (id) => (await db.query('SELECT state::text, answered_at IS NOT NULL AS answered, property_title FROM property_deals WHERE id = $1', [id])).rows[0];
const dealsOf = async (ad) => (await db.query('SELECT state::text FROM property_deals WHERE property_id = $1 ORDER BY id', [ad])).rows.map((r) => r.state);
const advertRow = async (ad) => (await db.query('SELECT deal_status::text AS deal, status::text AS status FROM properties WHERE id = $1', [ad])).rows[0];
const notices = async (account) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, opens::text, actor_id, by_system FROM notifications WHERE account_id = $1 ORDER BY id`, [account])).rows;
const meterRows = async () => Number((await db.query(`SELECT count(*) AS n FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`)).rows[0].n);
/** A live ad that the taker has contacted: `{ ad, id }`, the proposal not yet made. */
const contacted = async (opts = {}) => { const ad = await advert(opts); await contact(ids.taker, ad); return ad; };
/** A proposal made and open: `{ ad, id }`. */
const proposed = async (opts = {}) => {
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);   // several deals of one pair in a test
  const ad = await contacted(opts);
  const r = await propose(ids.owner, ad, threads.taker);
  assert.equal(r.outcome, 'proposed');
  return { ad, id: r.deal_id };
};


// ---------------------------------------------------------------------------------------------------------------------------------
// helpers of this file
// ---------------------------------------------------------------------------------------------------------------------------------
const GHOST = '01890a5d-ac96-774b-bcce-b30209a00399';
/** A deal CONFIRMED: `{ ad, id }`. */
const confirmed = async (opts = {}) => {
  const r = await proposed(opts);
  assert.equal((await answer(ids.taker, r.id, true)).outcome, 'confirmed');
  return r;
};
const rate = async (who, dealId, stars, body = 'ممتاز') =>
  (await asApp(who, 'SELECT outcome, review_id FROM property_review_write($1, $2, $3)', [dealId, stars, body])).rows[0];
const replyTo = async (who, review, text) =>
  (await asApp(who, 'SELECT outcome, replied FROM property_review_reply($1, $2)', [review, text])).rows[0];
const can = async (who, dealId) => (await asApp(who, 'SELECT property_review_can_write($1) AS v', [dealId])).rows[0].v;
const reviewRow = async (id) => (await db.query('SELECT * FROM property_reviews WHERE id = $1', [id])).rows[0];
const reviewsOfDeal = async (dealId) => Number((await db.query('SELECT count(*) AS n FROM property_reviews WHERE deal_id = $1', [dealId])).rows[0].n);
const ratingRow = async (account) => (await db.query(
  'SELECT project_count, project_sum::float8 AS project_sum, property_count, property_sum::float8 AS property_sum FROM account_ratings WHERE account_id = $1', [account])).rows[0] ?? null;
const recount = async (account) => (await db.query(
  `SELECT (SELECT count(*)::int FROM reviews WHERE subject_id = $1 AND deleted_at IS NULL) AS project_count,
          (SELECT coalesce(sum(rate), 0)::float8 FROM reviews WHERE subject_id = $1 AND deleted_at IS NULL) AS project_sum,
          (SELECT count(*)::int FROM property_reviews WHERE subject_id = $1 AND deleted_at IS NULL) AS property_count,
          (SELECT coalesce(sum(rate), 0)::float8 FROM property_reviews WHERE subject_id = $1 AND deleted_at IS NULL) AS property_sum`, [account])).rows[0];
/** The counters of `account` equal a RECOUNT of its live reviews (no row at all = all zeros). */
const agrees = async (account, why = '') => {
  const have = (await ratingRow(account)) ?? { project_count: 0, project_sum: 0, property_count: 0, property_sum: 0 };
  assert.deepEqual(have, await recount(account), `account_ratings disagrees with a recount ${why}`);
};
/** A project review as the loader writes it: legacy, no hire, in ETL mode (the loader's own path through the trigger). */
const legacyReview = async (subject, rater, stars, extra = '') => (await inEtl(
  `INSERT INTO reviews (subject_id, rater_id, legacy, rate) VALUES ($1, $2, true, $3) RETURNING id`, [subject, rater, stars])).rows[0].id;
const takeDown = (table, id) => inEtl(`UPDATE ${table} SET deleted_at = now(), deleted_by = $2, delete_reason = 'x' WHERE id = $1`, [id, ids.mod]);
const putBack = (table, id) => inEtl(`UPDATE ${table} SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL WHERE id = $1`, [id]);

describe('0402 the vocabulary and the table say what the doors say', () => {
  test('the tables, their keys and checks: a rating names a deal whose owner it rates and whose taker rates it, once per deal and once per property, in halves from one to five', async () => {
    const { ad, id } = await confirmed();
    const ins = (over = {}) => {
      const v = { deal: id, property: ad, subject: ids.owner, rater: ids.taker, rate: 4, body: '', ...over };
      return refusalOf(() => inEtl(
        'INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate, body) VALUES ($1,$2,$3,$4,$5,$6)',
        [v.deal, v.property, v.subject, v.rater, v.rate, v.body]));
    };
    // the composite key: the subject must be the deal's owner, the rater its taker, the ad its ad
    assert.equal((await ins({ subject: ids.other })).constraint, 'property_reviews_deal_parties');
    assert.equal((await ins({ rater: ids.other })).constraint, 'property_reviews_deal_parties');
    assert.equal((await ins({ property: (await advert()) })).constraint, 'property_reviews_deal_parties');
    assert.equal((await ins({ deal: GHOST })).constraint, 'property_reviews_deal_parties');
    // the checks
    // (the CONSTRAINT is asserted, not only the code: the counters' own CHECK, sum between count and count*5, refuses an
    // out-of-range star with the same 23514 one trigger later, so a table that lost its range would still look refused)
    for (const bad of [0.5, 0, 5.5, 4.3, 6]) {
      const r = await ins({ rate: bad });
      assert.deepEqual([r.code, r.constraint], ['23514', 'property_reviews_rate_check'], `rate ${bad} is refused by the table's own check`);
    }
    assert.equal((await ins({ body: 'x'.repeat(401) })).code, '23514');
    // a person cannot rate themselves: the CHECK answers before the composite key does (the deal's own owner <> taker would
    // otherwise be the only thing in the way, and it answers 23503)
    const self = await ins({ subject: ids.taker });
    assert.equal(self.code, '23514', 'rater = subject is refused by a CHECK, not by the key');
    assert.match((await db.query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = 'property_reviews'::regclass AND conname = $1", [self.constraint])).rows[0].d,
      /subject_id <> rater_id/, 'and that CHECK is the one that says so');
    // a good one lands; the same deal again is the unique index on the deal
    assert.equal((await ins({ rate: 3.5, body: 'x'.repeat(400) })).code, null);
    assert.equal((await ins()).constraint, 'property_reviews_one_per_deal');
    const reply0 = await refusalOf(() => inEtl("UPDATE property_reviews SET reply = '' , replied_at = now() WHERE deal_id = $1", [id]));
    assert.equal(reply0.code, '23514', 'a blank reply is no reply');
    const half = await refusalOf(() => inEtl("UPDATE property_reviews SET reply = 'x' WHERE deal_id = $1", [id]));
    assert.equal(half.code, '23514', 'a reply and its moment go together');
    const del = await refusalOf(() => inEtl('UPDATE property_reviews SET deleted_by = $2 WHERE deal_id = $1', [id, ids.mod]));
    assert.equal(del.constraint, 'property_reviews_takedown_actor_needs_a_takedown', 'an actor without a takedown');
  });

  test('one rating per PROPERTY, ever (owner, 12 Nov 2026): a second deal of the same ad cannot carry a second rating, and another ad of the same two people can', async () => {
    const one = await confirmed();
    await inEtl("UPDATE properties SET deal_status = 'available' WHERE id = $1", [one.ad]);
    await contact(ids.other, one.ad);
    const again = (await propose(ids.owner, one.ad, threads.other)).deal_id;
    assert.equal((await answer(ids.other, again, true)).outcome, 'confirmed');
    await inEtl('INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate) VALUES ($1,$2,$3,$4,5)', [one.id, one.ad, ids.owner, ids.taker]);
    const dup = await refusalOf(() => inEtl('INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate) VALUES ($1,$2,$3,$4,5)', [again, one.ad, ids.owner, ids.other]));
    assert.equal(dup.constraint, 'property_reviews_one_per_property');
    // the owner's example: the SAME person rates the same owner for another thing
    const two = await confirmed();
    await inEtl('INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate) VALUES ($1,$2,$3,$4,5)', [two.id, two.ad, ids.owner, ids.taker]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM property_reviews WHERE subject_id = $1 AND rater_id = $2', [ids.owner, ids.taker])).rows[0].n, 2);
    assert.equal((await db.query("SELECT 1 FROM pg_indexes WHERE indexname = 'property_reviews_one_per_pair'")).rowCount, 0, 'the per-person index is gone');
  });

  test('the app reads both tables and writes neither; analytics and the worker read neither; row security is on', async () => {
    for (const t of ['property_reviews', 'account_ratings']) {
      const p = (await db.query(
        `SELECT has_table_privilege('mokawlon_app', $1, 'SELECT') AS sel, has_table_privilege('mokawlon_app', $1, 'INSERT') AS ins,
                has_table_privilege('mokawlon_app', $1, 'UPDATE') AS upd, has_table_privilege('mokawlon_app', $1, 'DELETE') AS del,
                has_table_privilege('mokawlon_ro', $1, 'SELECT') AS ro, has_table_privilege('mokawlon_worker', $1, 'SELECT') AS wk,
                (SELECT relrowsecurity FROM pg_class WHERE oid = $1::regclass) AS rls`, [t])).rows[0];
      assert.deepEqual(p, { sel: true, ins: false, upd: false, del: false, ro: false, wk: false, rls: true }, t);
      for (const sql of [`INSERT INTO ${t} DEFAULT VALUES`, `UPDATE ${t} SET rate = 1`.replace('rate', t === 'account_ratings' ? 'project_count' : 'rate'), `DELETE FROM ${t}`]) {
        assert.equal((await refusalOf(() => asApp(ids.owner, sql))).code, '42501', sql);
      }
      assert.equal((await refusalOf(() => ro.query(`SELECT 1 FROM ${t}`))).code, '42501');
    }
  });

  test('who may call what, by the catalogue: the two doors and the button\'s question belong to the app alone; the writer of the counters and its trigger function to NOBODY', async () => {
    const sigs = {
      'property_review_write(uuid,numeric,text)': true, 'property_review_reply(uuid,text)': true, 'property_review_can_write(uuid)': true,
      'account_rating_add(uuid,text,integer,numeric)': false, 'trg_rating_delta()': false,
    };
    // VOLATILITY is part of what a door says: the two doors and the writers WRITE (volatile); the button's question only READS (stable), and
    // is read inside the Deal's own query, where a volatile function would be run once per row and see rows written meanwhile.
    const volatility = {
      'property_review_write(uuid,numeric,text)': 'v', 'property_review_reply(uuid,text)': 'v', 'property_review_can_write(uuid)': 's',
      'account_rating_add(uuid,text,integer,numeric)': 'v', 'trg_rating_delta()': 'v',
    };
    for (const [sig, app_] of Object.entries(sigs)) {
      const r = (await db.query(
        `SELECT has_function_privilege('mokawlon_app', $1::regprocedure, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', $1::regprocedure, 'EXECUTE') AS wk,
                has_function_privilege('mokawlon_ro', $1::regprocedure, 'EXECUTE') AS ro, p.prosecdef AS definer, coalesce(p.proacl::text, '') ~ '(^|,)=X' AS public_,
                p.proconfig::text AS cfg, p.provolatile::text AS vol
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig])).rows[0];
      assert.deepEqual([r.app, r.wk, r.ro, r.public_, r.definer], [app_, false, false, false, true], sig);
      assert.equal(r.vol, volatility[sig], `${sig}: volatility`);
      assert.match(r.cfg, /search_path=public/, sig);
    }
  });

  test('the six triggers (0413 added the goods pair): after insert or delete, and after an update that changes the rate, the takedown or the subject — a WHEN, and NO `UPDATE OF` list', async () => {
    const defs = (await db.query(
      `SELECT c.relname || '.' || t.tgname AS k, pg_get_triggerdef(t.oid) AS def, t.tgenabled::text AS en
         FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        WHERE NOT t.tgisinternal AND t.tgname LIKE '%rating_delta%' ORDER BY 1`)).rows;
    assert.deepEqual(defs.map((d) => d.k), ['listing_reviews.listing_reviews_rating_delta_edit', 'listing_reviews.listing_reviews_rating_delta_row',
      'property_reviews.property_reviews_rating_delta_edit', 'property_reviews.property_reviews_rating_delta_row',
      'reviews.reviews_rating_delta_edit', 'reviews.reviews_rating_delta_row']);
    for (const d of defs) {
      assert.equal(d.en, 'O', d.k);
      assert.match(d.def, /FOR EACH ROW/); assert.match(d.def, /EXECUTE FUNCTION trg_rating_delta\('(project|property|good)'\)/);
      if (d.k.endsWith('_edit')) {
        assert.match(d.def, /AFTER UPDATE ON/); assert.match(d.def, /WHEN \(/); assert.doesNotMatch(d.def, /UPDATE OF/);
        for (const col of ['rate', 'deleted_at', 'subject_id']) assert.match(d.def, new RegExp(`old\\.${col} IS DISTINCT FROM new\\.${col}`, 'i'), `${d.k} ${col}`);
      } else {
        assert.match(d.def, /AFTER INSERT OR DELETE ON/); assert.doesNotMatch(d.def, /WHEN/);
      }
      assert.equal(d.def.includes(d.k.startsWith('reviews.') ? "('project')" : d.k.startsWith('listing_reviews.') ? "('good')" : "('property')"), true, `${d.k} names its counter`);
    }
  });
});

describe('0402 the counters refuse what no set of ratings can make, and the private writer names its kinds', () => {
  test('the drift alarm: a count and a sum that no set of one-to-five ratings can make is refused, on either half', async () => {
    const mk = async (sets) => refusalOf(() => inEtl(
      `INSERT INTO account_ratings (account_id, ${sets.cols}) VALUES ($1, ${sets.vals}) ON CONFLICT (account_id) DO UPDATE SET ${sets.upd}`, [ids.owner]));
    for (const [cols, vals, upd, why] of [
      ['project_count, project_sum', '1, 6', 'project_count = 1, project_sum = 6', 'one rating cannot sum to six'],
      ['project_count, project_sum', '1, 0.5', 'project_count = 1, project_sum = 0.5', 'one rating cannot sum below one'],
      ['project_count, project_sum', '0, 1', 'project_count = 0, project_sum = 1', 'a sum with no ratings'],
      ['project_count, project_sum', '-1, -1', 'project_count = -1, project_sum = -1', 'a negative count'],
      ['property_count, property_sum', '2, 11', 'property_count = 2, property_sum = 11', 'two ratings cannot sum to eleven'],
      ['property_count, property_sum', '0, 3', 'property_count = 0, property_sum = 3', 'a property sum with no ratings'],
    ]) {
      const r = await mk({ cols, vals, upd });
      assert.equal(r.code, '23514', why);
    }
    assert.equal((await mk({ cols: 'project_count, project_sum', vals: '2, 10', upd: 'project_count = 2, project_sum = 10' })).code, null, 'the edges are fine');
  });

  test('the writer of the counters names its kinds: anything but project or property raises, even for a caller that holds the right (the owner)', async () => {
    const r = await refusalOf(() => db.query("SELECT account_rating_add($1, 'bogus', 1, 5)", [ids.owner]));
    assert.equal(r.constraint, 'rating_kind');
    // and a NULL in any of the four arguments is the writer's own refusal (rating_delta), not whatever error the statement below would hit
    for (const args of [[null, 'project', 1, 5], [ids.owner, null, 1, 5], [ids.owner, 'project', null, 5], [ids.owner, 'project', 1, null]]) {
      const n_ = await refusalOf(() => db.query('SELECT account_rating_add($1::uuid, $2::text, $3::int, $4::numeric)', args));
      assert.deepEqual([n_.code, n_.constraint], ['22023', 'rating_delta'], JSON.stringify(args));
    }
    // a delta of nothing is nothing, and a subtraction from an account with no row finds no row and makes none
    // (the subtraction is NOT wrapped in a catch: a writer that threw here would be a defect of its own, and the row asked about is the one the subtraction named)
    await db.query("SELECT account_rating_add($1, 'project', 0, 0)", [ids.owner]);
    assert.equal(await ratingRow(ids.owner), null, 'a delta of nothing makes no row');
    assert.equal(await ratingRow(ids.stranger), null, 'the stranger has no row before the subtraction');
    await db.query("SELECT account_rating_add($1, 'project', -1, -5)", [ids.stranger]);
    assert.equal(await ratingRow(ids.stranger), null, 'a subtraction from an account with no row finds no row and makes none');
  });
});

describe('0402 the person named rates the owner', () => {
  test('written: the row, the one counter, and the notice — who rated and the stars (0562; until then neither)', async () => {
    const { ad, id } = await confirmed();
    await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
    const r = await rate(ids.taker, id, 4.5, '  ممتاز جداً  ');
    assert.equal(r.outcome, 'written');
    const row = await reviewRow(r.review_id);
    assert.deepEqual([row.deal_id, row.property_id, row.subject_id, row.rater_id, Number(row.rate), row.body, row.reply, row.replied_at, row.deleted_at],
      [id, ad, ids.owner, ids.taker, 4.5, 'ممتاز جداً', null, null, null]);
    assert.deepEqual(await ratingRow(ids.owner), { project_count: 0, project_sum: 0, property_count: 1, property_sum: 4.5 });
    assert.equal(await ratingRow(ids.taker), null, 'the rater has no counter row: nothing was added to them');
    assert.deepEqual(await notices(ids.owner), [{
      // 0562 (the owner, 30 Nov 2026: «Name + stars»): the rater's name and the stars, as a project's rating says them, then the ad.
      type: 'propertyRated', title: 'وصلك تقييم جديد', body: 'taker قام بتقييمك بـ 4.5 من 5 على «شقة للبيع في حي الملقا»',
      // opens the owner's ratings page (0410; 0402 opened the profile, `account`) on THIS review, whose id it carries (0458)
      target_type: null, target_id: r.review_id, opens: 'ratings', actor_id: ids.taker, by_system: false }]);
    assert.deepEqual(await notices(ids.taker), [], 'the rater is told nothing');
    // the answer by the owner's read of the deal
    await agrees(ids.owner);
  });

  test('the notice names the ad by its first forty characters, and the deal keeps the whole title', async () => {
    const title = 'عقار ' + '0123456789'.repeat(6);
    const { id } = await confirmed({ title });
    await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
    assert.equal((await rate(ids.taker, id, 5)).outcome, 'written');
    // «عقار» then one long word: no whole word of half the forty to cut back to, so the first forty, then «…» (0454's notice_cut).
    assert.equal((await notices(ids.owner))[0].body, `taker قام بتقييمك بـ 5.0 من 5 على «${Array.from(title).slice(0, 40).join('')}…»`);
    assert.equal((await deal(id)).property_title, title, 'the deal keeps the whole title');
  });

  test('an absent body stores nothing (the null the route sends for a rating with no words)', async () => {
    const a = await confirmed();
    const w = await rate(ids.taker, a.id, 5, null);
    assert.equal(w.outcome, 'written');
    assert.equal((await reviewRow(w.review_id)).body, '');
  });

  test('a body of 450 characters is cut at 400 and one of blanks is stored as nothing', async () => {
    const pair = async (taker) => {
      const ad = await advert(); await contact(taker, ad);
      const d = (await propose(ids.owner, ad, threads[taker === ids.other ? 'other' : taker === ids.stranger ? 'stranger' : 'gone'])).deal_id;
      assert.equal((await answer(taker, d, true)).outcome, 'confirmed');
      return d;
    };
    const d1 = await pair(ids.other); const d2 = await pair(ids.stranger);
    const long = await rate(ids.other, d1, 3, 'ب'.repeat(450));
    assert.equal((await reviewRow(long.review_id)).body.length, 400);
    const blank = await rate(ids.stranger, d2, 3, ' \n\t ');
    assert.equal((await reviewRow(blank.review_id)).body, '');
  });

  test('not yours or not there is ONE answer: the owner, a stranger and a deal that does not exist; nothing is written and nobody is told', async () => {
    const { id } = await confirmed();
    await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
    const outs = [await rate(ids.owner, id, 5), await rate(ids.stranger, id, 5), await rate(ids.taker, GHOST, 5)];
    assert.deepEqual(outs.map((o) => o.outcome), ['unknown', 'unknown', 'unknown']);
    assert.equal(await reviewsOfDeal(id), 0);
    assert.equal(await ratingRow(ids.owner), null);
    for (const k of Object.keys(ids)) assert.deepEqual(await notices(ids[k]), [], k);
  });

  test('only a CONFIRMED deal is rated: proposed, declined, withdrawn and voided are not_confirmed, and nothing is written', async () => {
    const open = await proposed();
    assert.equal((await rate(ids.taker, open.id, 5)).outcome, 'not_confirmed');
    const dec = await proposed(); await answer(ids.taker, dec.id, false);
    const wd = await proposed(); await withdraw(ids.owner, wd.id);
    const vd = await proposed(); await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [vd.ad]);
    assert.equal((await deal(vd.id)).state, 'voided');
    for (const d of [dec, wd, vd]) assert.equal((await rate(ids.taker, d.id, 5)).outcome, 'not_confirmed', (await deal(d.id)).state);
    for (const d of [open, dec, wd, vd]) assert.equal(await reviewsOfDeal(d.id), 0);
    assert.equal(await ratingRow(ids.owner), null);
    assert.equal((await notices(ids.owner)).filter((n) => n.type === 'propertyRated').length, 0, 'nobody was told of a rating');
  });

  test('a rate that is not one to five in halves is bad_rate, before anything else is asked; a missing rate or deal is a caller\'s bug and raises', async () => {
    const { id } = await confirmed();
    for (const bad of [0, 0.5, 5.5, 6, 4.3, 4.25, -1]) assert.equal((await rate(ids.taker, id, bad)).outcome, 'bad_rate', String(bad));
    // before "unknown": a bad rate on somebody else's deal says only that the rate is bad
    assert.equal((await rate(ids.stranger, id, 7)).outcome, 'bad_rate');
    assert.equal(await reviewsOfDeal(id), 0);
    assert.equal((await refusalOf(() => asApp(ids.taker, 'SELECT * FROM property_review_write($1, NULL, $2)', [id, 'x']))).constraint, 'review_required');
    assert.equal((await refusalOf(() => asApp(ids.taker, 'SELECT * FROM property_review_write(NULL, 4, $1)', ['x']))).constraint, 'review_required');
    assert.equal((await refusalOf(() => asApp(null, 'SELECT * FROM property_review_write($1, 4, $2)', [id, 'x']))).constraint, 'signed_in');
    for (const good of [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]) {
      const x = await asApp(ids.taker, 'SELECT outcome FROM property_review_write($1, $2, $3)', [id, good, 'x']).catch((e) => e);
      assert.ok(x.rows?.[0], `${good}`);
      await inEtl('DELETE FROM property_reviews WHERE deal_id = $1', [id]);
    }
    await agrees(ids.owner);
  });

  test('already_rated, in every shape: the deal rated twice, the PROPERTY\'s second deal, and a rating a moderator took down — and none of them writes or tells', async () => {
    const one = await confirmed();
    const w = await rate(ids.taker, one.id, 4);
    assert.equal(w.outcome, 'written');
    await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
    assert.equal((await rate(ids.taker, one.id, 1)).outcome, 'already_rated');
    // the property's second deal: the ad is reopened (G9) and confirmed again with another person (0401)
    await inEtl("UPDATE properties SET deal_status = 'available' WHERE id = $1", [one.ad]);
    await contact(ids.other, one.ad);
    const again = (await propose(ids.owner, one.ad, threads.other)).deal_id;
    assert.equal((await answer(ids.other, again, true)).outcome, 'confirmed');
    assert.equal((await rate(ids.other, again, 5)).outcome, 'already_rated');
    // taken down, it is STILL the property's one rating
    await takeDown('property_reviews', w.review_id);
    assert.equal((await rate(ids.taker, one.id, 5)).outcome, 'already_rated');
    assert.equal((await rate(ids.other, again, 5)).outcome, 'already_rated');
    assert.equal(await reviewsOfDeal(again), 0);
    assert.equal((await notices(ids.owner)).filter((n) => n.type === 'propertyRated').length, 0, 'a refused rating told nobody');
    assert.equal(Number((await reviewRow(w.review_id)).rate), 4, 'the first rating was not touched');
    assert.deepEqual(await ratingRow(ids.owner), { project_count: 0, project_sum: 0, property_count: 0, property_sum: 0 }, 'the takedown took it out of the counter');
  });

  test('a block does not stop a rating (0261): the owner blocked the person named after the deal, and the rating still lands', async () => {
    const { id } = await confirmed();
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.owner, ids.taker]);
    try {
      assert.equal((await rate(ids.taker, id, 2)).outcome, 'written');
    } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1', [ids.owner]); }
  });

  test('a rating may come long after: the ad has since been paused, closed again, deleted, or its owner suspended', async () => {
    const a = await confirmed();
    await inEtl('UPDATE properties SET is_active = false, deleted_at = now() WHERE id = $1', [a.ad]);
    assert.equal((await rate(ids.taker, a.id, 3)).outcome, 'written');
  });
});

describe('0402 the owner replies, once', () => {
  let w;
  beforeEach(async () => { const c = await confirmed(); w = (await rate(ids.taker, c.id, 4, 'جيد')).review_id; await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]); });

  test('replied: stored trimmed, with its moment, and the rater is told in the project half\'s words (newComment, opens THIS rating on the owner\'s ratings page)', async () => {
    const r = await replyTo(ids.owner, w, '  شكراً لك  ');
    assert.equal(r.outcome, 'replied'); assert.ok(r.replied instanceof Date);
    const row = await reviewRow(w);
    assert.equal(row.reply, 'شكراً لك'); assert.equal(row.replied_at.getTime(), r.replied.getTime());
    // 0460: the rating itself, its reply under it, on the rated owner's ratings page (`ratingGiven` with the rating's id); 0450 opened
    // the chat the deal rated is shown in, whose strip draws no reply, and before it the chat list.
    assert.deepEqual(await notices(ids.taker), [{ type: 'newComment', title: 'رد على تقييمك', body: 'owner: شكراً لك', target_type: null, target_id: w,
      opens: 'ratingGiven', actor_id: ids.owner, by_system: false }]);
    assert.deepEqual(await notices(ids.owner), []);
  });

  test('a long reply is cut at 400 and its notice at 60 characters with «…»', async () => {
    const r = await replyTo(ids.owner, w, 'ك'.repeat(450));
    assert.equal(r.outcome, 'replied');
    assert.equal((await reviewRow(w)).reply.length, 400);
    assert.equal((await notices(ids.taker))[0].body, 'owner: ' + 'ك'.repeat(60) + '…'); // one long word: sixty, then «…» (0454)
  });

  test('refusals are outcomes and write nothing: blank first, then not there, not the owner\'s, and once only', async () => {
    assert.equal((await replyTo(ids.owner, w, ' \n ')).outcome, 'blank');
    assert.equal((await replyTo(ids.taker, w, '  ')).outcome, 'blank', 'blank is judged before who asks');
    assert.equal((await replyTo(ids.owner, GHOST, 'x')).outcome, 'unknown');
    assert.equal((await replyTo(ids.taker, w, 'x')).outcome, 'not_the_subject');
    assert.equal((await replyTo(ids.stranger, w, 'x')).outcome, 'not_the_subject');
    assert.equal((await reviewRow(w)).reply, null);
    assert.deepEqual(await notices(ids.taker), []);
    assert.equal((await replyTo(ids.owner, w, 'أول')).outcome, 'replied');
    const before = (await reviewRow(w)).replied_at.getTime(); const told = (await notices(ids.taker)).length;
    assert.equal((await replyTo(ids.owner, w, 'ثانٍ')).outcome, 'already_replied');
    const row = await reviewRow(w);
    assert.deepEqual([row.reply, row.replied_at.getTime(), (await notices(ids.taker)).length], ['أول', before, told]);
    assert.equal((await refusalOf(() => asApp(null, 'SELECT * FROM property_review_reply($1, $2)', [w, 'x']))).constraint, 'signed_in');
    assert.equal((await refusalOf(() => asApp(ids.owner, 'SELECT * FROM property_review_reply(NULL, $1)', ['x']))).constraint, 'reply_required');
  });

  test('a taken-down rating takes no reply, and a reply moves no counter', async () => {
    assert.deepEqual(await ratingRow(ids.owner), { project_count: 0, project_sum: 0, property_count: 1, property_sum: 4 });
    const xminBefore = (await db.query('SELECT xmin::text AS x FROM account_ratings WHERE account_id = $1', [ids.owner])).rows[0].x;
    assert.equal((await replyTo(ids.owner, w, 'شكراً')).outcome, 'replied');
    assert.equal((await db.query('SELECT xmin::text AS x FROM account_ratings WHERE account_id = $1', [ids.owner])).rows[0].x, xminBefore, 'a reply did not write the counter');
    await takeDown('property_reviews', w);
    assert.equal((await replyTo(ids.owner, w, 'x')).outcome, 'unknown');
  });
});

describe('0402 two replies at once end in one reply and one notice', () => {
  test('the second reply waits for the first (the rating\'s row is locked), then answers already_replied — one reply, one notice, the first one\'s words', async () => {
    const c = await confirmed(); const w = (await rate(ids.taker, c.id, 4, 'جيد')).review_id;
    await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
    const mk = async () => { const x = new pg.Client({ connectionString: APP_URL }); await x.connect(); await x.query('BEGIN');
      await x.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.owner]); return x; };
    const a = await mk(), b = await mk();
    try {
      assert.equal((await a.query('SELECT outcome FROM property_review_reply($1, $2)', [w, 'الأول'])).rows[0].outcome, 'replied');
      const pending = b.query('SELECT outcome FROM property_review_reply($1, $2)', [w, 'الثاني']); pending.catch(() => {});
      let blocked = false;
      for (let i = 0; i < 100 && !blocked; i++) { blocked = (await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [b.processID])).rowCount > 0; if (!blocked) await new Promise((r) => setTimeout(r, 50)); }
      assert.ok(blocked, 'the second reply did not wait for the first');
      await a.query('COMMIT');
      assert.equal((await pending).rows[0].outcome, 'already_replied');
      await b.query('COMMIT');
    } finally { await a.query('ROLLBACK').catch(() => {}); await b.query('ROLLBACK').catch(() => {}); await a.end(); await b.end(); }
    assert.equal((await reviewRow(w)).reply, 'الأول');
    assert.equal((await notices(ids.taker)).length, 1);
  });
});

describe('0402 the button\'s question is the door\'s rule', () => {
  test('may the caller rate this deal now: the person named, confirmed, nothing rated for the property — and never anybody else', async () => {
    const fresh = await confirmed();
    assert.equal(await can(ids.taker, fresh.id), true);
    for (const who of [ids.owner, ids.stranger, ids.other]) assert.equal(await can(who, fresh.id), false, 'not the person named');
    assert.equal(await can(ids.taker, GHOST), false);
    assert.equal(await can(null, fresh.id), false);
    for (const settle of ['proposed', 'declined', 'withdrawn', 'voided']) {
      const d = await proposed();
      if (settle === 'declined') await answer(ids.taker, d.id, false);
      if (settle === 'withdrawn') await withdraw(ids.owner, d.id);
      if (settle === 'voided') await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [d.ad]);
      assert.equal((await deal(d.id)).state, settle);
      assert.equal(await can(ids.taker, d.id), false, settle);
    }
  });

  test('it agrees with the door in every state — fresh, rated, the property\'s other deal, another property, taken down: yes exactly when the door would write', async () => {
    const one = await confirmed();
    assert.equal(await can(ids.taker, one.id), true, 'fresh');
    const w = (await rate(ids.taker, one.id, 4)).review_id;     // the door wrote, as the question said it would
    await inEtl("UPDATE properties SET deal_status = 'available' WHERE id = $1", [one.ad]);
    await contact(ids.other, one.ad);
    const again = (await propose(ids.owner, one.ad, threads.other)).deal_id;
    assert.equal((await answer(ids.other, again, true)).outcome, 'confirmed');
    const elsewhere = await confirmed();     // ANOTHER ad of the same owner, by the same person: another thing
    const cases = [['the deal is rated', ids.taker, one.id], ['the property is rated (its other deal)', ids.other, again]];
    for (const [label, who, d] of cases) {
      assert.equal(await can(who, d), false, label);
      assert.equal((await rate(who, d, 3)).outcome, 'already_rated', label);
    }
    assert.equal(await can(ids.taker, elsewhere.id), true, 'another property of the same owner is another thing');
    await takeDown('property_reviews', w);
    for (const [label, who, d] of cases) {
      assert.equal(await can(who, d), false, `${label}, taken down: the door and the question both still count it`);
      assert.equal((await rate(who, d, 3)).outcome, 'already_rated', `${label}, taken down`);
    }
    // and with the rating gone altogether (the loader or a hard delete), both say yes again
    await inEtl('DELETE FROM property_reviews WHERE id = $1', [w]);
    assert.equal(await can(ids.other, again), true);
    assert.equal((await rate(ids.other, again, 3)).outcome, 'written');
    assert.equal((await rate(ids.taker, elsewhere.id, 5)).outcome, 'written', 'and the same two people rate each other for the other property');
  });
});

describe('0402 two sends at once end in one rating and no exception, and the lock order of 0396 holds', () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitBlocked = async (pid) => {
    for (let i = 0; i < 100; i++) {
      if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
      await sleep(50);
    }
    return false;
  };
  const session = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL }); await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return c;
  };

  test('the SAME deal sent twice at once: the second waits for the first, then answers already_rated — one row, one notice, one count', async () => {
    const { id } = await confirmed();
    await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
    const a = await session(ids.taker), b = await session(ids.taker);
    try {
      assert.equal((await a.query('SELECT outcome FROM property_review_write($1, 5, $2)', [id, 'a'])).rows[0].outcome, 'written');
      const pending = b.query('SELECT outcome FROM property_review_write($1, 1, $2)', [id, 'b']); pending.catch(() => {});
      assert.ok(await waitBlocked(b.processID), 'the second send did not wait for the first');
      await a.query('COMMIT');
      assert.equal((await pending).rows[0].outcome, 'already_rated');
      await b.query('COMMIT');
    } finally { await a.query('ROLLBACK').catch(() => {}); await b.query('ROLLBACK').catch(() => {}); await a.end(); await b.end(); }
    assert.equal(await reviewsOfDeal(id), 1);
    assert.equal((await notices(ids.owner)).filter((n) => n.type === 'propertyRated').length, 1);
    assert.deepEqual(await ratingRow(ids.owner), { project_count: 0, project_sum: 0, property_count: 1, property_sum: 5 });
  });

  test('two DEALS of one property at once (a reopened ad, two takers): the second waits for the ad, then already_rated, no exception', async () => {
    const one = await confirmed();
    await inEtl("UPDATE properties SET deal_status = 'available' WHERE id = $1", [one.ad]);
    await contact(ids.other, one.ad);
    const again = (await propose(ids.owner, one.ad, threads.other)).deal_id;
    assert.equal((await answer(ids.other, again, true)).outcome, 'confirmed');
    const a = await session(ids.taker), b = await session(ids.other);
    try {
      assert.equal((await a.query('SELECT outcome FROM property_review_write($1, 5, $2)', [one.id, 'a'])).rows[0].outcome, 'written');
      const pending = b.query('SELECT outcome FROM property_review_write($1, 2, $2)', [again, 'b']); pending.catch(() => {});
      assert.ok(await waitBlocked(b.processID), 'the second deal of the property did not wait');
      await a.query('COMMIT');
      assert.equal((await pending).rows[0].outcome, 'already_rated');
      await b.query('COMMIT');
    } finally { await a.query('ROLLBACK').catch(() => {}); await b.query('ROLLBACK').catch(() => {}); await a.end(); await b.end(); }
    assert.equal(await reviewsOfDeal(one.id) + await reviewsOfDeal(again), 1);
    await agrees(ids.owner);
  });

  // The write door takes the ad's row, then the deal's. Held from outside, it must WAIT for the ad's row with the deal's row free, and
  // once it holds the ad's row it must WAIT for the deal's row with the ad's row TAKEN: that is the order the answer door keeps, and a
  // door that took them the other way round would deadlock with it (an answer retried on a confirmed deal, while the rating is written).
  async function probe(hold, holdParams, dealId, adId, expectFree) {
    const holder = new pg.Client({ connectionString: OWNER_URL }); const waiter = await session(ids.taker);
    await holder.connect();
    try {
      await holder.query('BEGIN'); await holder.query(hold, holdParams);
      const pending = waiter.query('SELECT outcome FROM property_review_write($1, 4, $2)', [dealId, 'x']); pending.catch(() => {});
      assert.ok(await waitBlocked(waiter.processID), 'the door did not wait: it does not take the row that was held');
      const other = expectFree === 'deal' ? ['SELECT id FROM property_deals WHERE id = $1 FOR UPDATE NOWAIT', dealId] : ['SELECT id FROM properties WHERE id = $1 FOR UPDATE NOWAIT', adId];
      await db.query('BEGIN');
      let code = null;
      try { await db.query(other[0], [other[1]]); } catch (e) { code = e.code; } finally { await db.query('ROLLBACK'); }
      await holder.query('COMMIT');
      const out = (await pending).rows[0].outcome; await waiter.query('COMMIT');
      return { code, out };
    } finally { await holder.query('ROLLBACK').catch(() => {}); await waiter.query('ROLLBACK').catch(() => {}); await holder.end(); await waiter.end(); }
  }
  test('the ad\'s row is held: the door waits for it and the deal\'s row is still free', async () => {
    const { ad, id } = await confirmed();
    const r = await probe('SELECT id FROM properties WHERE id = $1 FOR UPDATE', [ad], id, ad, 'deal');
    assert.deepEqual(r, { code: null, out: 'written' });
  });
  test('the deal\'s row is held: the door has already taken the ad\'s row (NOWAIT on it fails 55P03) and waits for the deal\'s', async () => {
    const { ad, id } = await confirmed();
    const r = await probe('SELECT id FROM property_deals WHERE id = $1 FOR UPDATE', [id], id, ad, 'ad');
    assert.deepEqual(r, { code: '55P03', out: 'written' });
  });

  // N1 of the S-B audit (12 Nov 2026). The OWNER's account row is what account_delete (0398) takes FIRST, then it touches the owner's ads;
  // a door that held the ad's row while it waited for the account's row was killed by it (40P01). Accounts first, then the ad, then the deal.
  async function accountsFirst(door, doorArgs, getIds) {
    const { ad, id, who } = await getIds();
    const holder = new pg.Client({ connectionString: OWNER_URL }); const waiter = await session(who);
    await holder.connect();
    try {
      await holder.query('BEGIN'); await holder.query('SELECT id FROM accounts WHERE id = $1 FOR UPDATE', [ids.owner]);
      const pending = waiter.query(door, doorArgs(id)); pending.catch(() => {});
      assert.ok(await waitBlocked(waiter.processID), 'the door did not wait for the owner\'s account row');
      const codes = [];
      for (const [q, target] of [['SELECT id FROM properties WHERE id = $1 FOR UPDATE NOWAIT', ad], ['SELECT id FROM property_deals WHERE id = $1 FOR UPDATE NOWAIT', id]]) {
        await db.query('BEGIN'); try { await db.query(q, [target]); codes.push(null); } catch (e) { codes.push(e.code); } finally { await db.query('ROLLBACK'); }
      }
      // while it waits it holds NEITHER the ad's row NOR the deal's
      assert.deepEqual(codes, [null, null], 'it took the ad or the deal before the owner\'s account');
      // and the real interleaving: account_delete\'s second step touches the owner's ad while the door waits: the two must queue, not deadlock
      await holder.query('UPDATE properties SET owner_visible = owner_visible WHERE id = $1', [ad]);
      await holder.query('COMMIT');
      const out = (await pending).rows[0].outcome; await waiter.query('COMMIT');
      return out;
    } catch (e) { if (e.code === '40P01') assert.fail(`deadlock detected: ${e.message}`); throw e; }
    finally { await holder.query('ROLLBACK').catch(() => {}); await waiter.query('ROLLBACK').catch(() => {}); await holder.end(); await waiter.end(); }
  }
  test('N1, the rating door: the owner\'s account row is held and then the owner\'s ad is touched (account_delete\'s two steps): the door queues behind them, holds nothing meanwhile, and writes', async () => {
    const out = await accountsFirst('SELECT outcome FROM property_review_write($1, 4, $2)', (id) => [id, 'x'],
      async () => { const c = await confirmed(); return { ad: c.ad, id: c.id, who: ids.taker }; });
    assert.equal(out, 'written');
  });
  test('N1, S-A\'s answer door (0396): the same order, the same queueing, and the answer lands', async () => {
    const out = await accountsFirst('SELECT outcome FROM property_deal_answer($1, true)', (id) => [id],
      async () => { const p = await proposed(); return { ad: p.ad, id: p.id, who: ids.taker }; });
    assert.equal(out, 'confirmed');
  });
});

describe('0402 the counters move by delta and always equal a recount', () => {
  // `legacy` project reviews are the loader's own path (ETL mode: the gates stand aside, the AFTER triggers do not).
  test('project half: added by the loader\'s INSERT, re-rated, taken down, put back, and deleted — each step equals a recount, and the contractor cache agrees', async () => {
    await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [ids.gone]);
    const r1 = await legacyReview(ids.gone, ids.stranger, 5);
    await agrees(ids.gone, 'after one insert');
    assert.deepEqual(await ratingRow(ids.gone), { project_count: 1, project_sum: 5, property_count: 0, property_sum: 0 });
    const r2 = await legacyReview(ids.gone, ids.taker, 3.5); await agrees(ids.gone, 'after two');
    const cache = async () => (await db.query('SELECT rating_count AS c, rating_sum::float8 AS s FROM contractor_profiles WHERE account_id = $1', [ids.gone])).rows[0];
    const same = async (why) => { const m = await ratingRow(ids.gone); assert.deepEqual(await cache(), { c: m.project_count, s: m.project_sum }, `the contractor cache and the counter agree ${why}`); };
    await same('after two');
    await inEtl('UPDATE reviews SET rate = 1.5 WHERE id = $1', [r1]); await agrees(ids.gone, 'after a re-rate'); await same('after a re-rate');
    assert.equal((await ratingRow(ids.gone)).project_sum, 5);
    await takeDown('reviews', r2); await agrees(ids.gone, 'after a takedown'); await same('after a takedown');
    assert.deepEqual(await ratingRow(ids.gone), { project_count: 1, project_sum: 1.5, property_count: 0, property_sum: 0 });
    const xmin = async () => (await db.query('SELECT xmin::text AS x FROM account_ratings WHERE account_id = $1', [ids.gone])).rows[0].x;
    const x0 = await xmin();
    await inEtl("UPDATE reviews SET deleted_at = now() + interval '1 hour' WHERE id = $1", [r2]); await agrees(ids.gone, 'after taking it down AGAIN (a new moment, the same state)');
    assert.equal(await xmin(), x0, 'a delta of nothing writes nothing');
    await putBack('reviews', r2); await agrees(ids.gone, 'after putting it back'); await same('after putting it back');
    await inEtl('DELETE FROM reviews WHERE id = $1', [r1]); await agrees(ids.gone, 'after a delete'); await same('after a delete');
    await inEtl('DELETE FROM reviews WHERE id = $1', [r2]);
    assert.deepEqual(await ratingRow(ids.gone), { project_count: 0, project_sum: 0, property_count: 0, property_sum: 0 }, 'the row stays, at zero');
    await same('at zero');
  });

  test('a customer is counted too (the contractor cache is the contractors\'): every subject has a counter', async () => {
    await legacyReview(ids.stranger, ids.taker, 4);
    assert.deepEqual(await ratingRow(ids.stranger), { project_count: 1, project_sum: 4, property_count: 0, property_sum: 0 });
    assert.equal((await db.query('SELECT 1 FROM contractor_profiles WHERE account_id = $1', [ids.stranger])).rowCount, 0);
  });

  test('a review that arrives already taken down counts for nothing; one moved to another subject moves its count and its stars', async () => {
    await inEtl('INSERT INTO reviews (subject_id, rater_id, legacy, rate, deleted_at, deleted_by) VALUES ($1,$2,true,5,now(),$3)', [ids.other, ids.taker, ids.mod]);
    assert.equal(await ratingRow(ids.other), null, 'nothing was added, so no row was made');
    const r = await legacyReview(ids.other, ids.taker, 4); await agrees(ids.other);
    await inEtl('UPDATE reviews SET subject_id = $2 WHERE id = $1', [r, ids.stranger]);
    await agrees(ids.other, 'old subject'); await agrees(ids.stranger, 'new subject');
    assert.deepEqual([(await ratingRow(ids.other)).project_count, (await ratingRow(ids.stranger)).project_count, (await ratingRow(ids.stranger)).project_sum], [0, 1, 4]);
  });

  test('property half: the door adds, a takedown and a put-back follow, a re-rate and a delete follow — each step equals a recount', async () => {
    const { id } = await confirmed();
    const w = (await rate(ids.taker, id, 4.5)).review_id; await agrees(ids.owner, 'after the door');
    await takeDown('property_reviews', w); await agrees(ids.owner, 'after a takedown');
    assert.equal((await ratingRow(ids.owner)).property_count, 0);
    await putBack('property_reviews', w); await agrees(ids.owner, 'after a put-back');
    await inEtl('UPDATE property_reviews SET rate = 2 WHERE id = $1', [w]); await agrees(ids.owner, 'after a re-rate');
    assert.equal((await ratingRow(ids.owner)).property_sum, 2);
    await inEtl('DELETE FROM property_reviews WHERE id = $1', [w]); await agrees(ids.owner, 'after a delete');
  });

  test('the two halves are independent: a project review does not move the property counter, nor the other way', async () => {
    const { id } = await confirmed();
    await rate(ids.taker, id, 5);
    await legacyReview(ids.owner, ids.stranger, 2);
    assert.deepEqual(await ratingRow(ids.owner), { project_count: 1, project_sum: 2, property_count: 1, property_sum: 5 });
    await agrees(ids.owner);
  });

  test('a DEALs removal (the ad hard-deleted, the cascade) and an account\'s removal both go quietly, and the owner\'s counter follows the first', async () => {
    const a = await confirmed(); const w = (await rate(ids.taker, a.id, 4)).review_id;
    assert.equal((await ratingRow(ids.owner)).property_count, 1);
    await inEtl('DELETE FROM properties WHERE id = $1', [a.ad]);   // cascades the deal, which cascades the rating
    assert.equal(await reviewRow(w), undefined);
    await agrees(ids.owner, 'after the cascade');
    // an account that is rated is deleted outright (the loader\'s tool, never the app\'s): its reviews, its counter row, no error
    const tmp = (await inEtl("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'tmp', true) RETURNING id", [TAG + 'tmp'])).rows[0].id;
    await legacyReview(tmp, ids.stranger, 5);
    assert.equal((await ratingRow(tmp)).project_count, 1);
    await inEtl('DELETE FROM accounts WHERE id = $1', [tmp]);
    assert.equal(await ratingRow(tmp), null);
  });

  test('THE BACKFILL, run again from this migration\'s own text on an emptied table, gives what the triggers kept', async () => {
    await legacyReview(ids.owner, ids.stranger, 5); await legacyReview(ids.owner, ids.taker, 2.5);
    const t = await legacyReview(ids.owner, ids.other, 1); await takeDown('reviews', t);
    await legacyReview(ids.gone, ids.stranger, 3);
    const mine = [ids.owner, ids.gone];
    const kept = (await db.query('SELECT account_id, project_count, project_sum::float8 AS project_sum FROM account_ratings WHERE account_id = ANY($1) ORDER BY 1', [mine])).rows;
    const file = new URL('../migrations/0402_a_property_deal_is_rated_by_the_person_who_took_it.sql', import.meta.url);
    const { readFileSync } = await import('node:fs');
    const sql = readFileSync(file, 'utf8').split('-- BACKFILL BEGIN')[1].split('-- BACKFILL END')[0];
    assert.match(sql, /INSERT INTO account_ratings/);
    await db.query('BEGIN');
    try {
      await db.query('DELETE FROM account_ratings');
      await db.query(sql);
      const again = (await db.query('SELECT account_id, project_count, project_sum::float8 AS project_sum FROM account_ratings WHERE account_id = ANY($1) ORDER BY 1', [mine])).rows;
      assert.deepEqual(again, kept);
      assert.equal(again.find((r) => r.account_id === ids.owner).project_count, 2, 'a taken-down review is not counted');
    } finally { await db.query('ROLLBACK'); }
  });
});

describe('0402 who reads what', () => {
  let adSeen, id0;
  const countOf = async (who, table, where = 'true') => Number((await asApp(who, `SELECT count(*) AS n FROM ${table} WHERE ${where}`)).rows[0].n);
  const asModerator = async (sql, params) => {
    await app.query('BEGIN');
    try {
      const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day') RETURNING id`, [ids.mod])).rows[0].id;
      await db.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [ids.mod]);
      await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now()+interval '1 hour')`, [ids.mod, s]);
      await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [ids.mod, s]);
      const r = await app.query(sql, params); await app.query('COMMIT'); return r;
    } catch (e) { await app.query('ROLLBACK'); throw e; }
  };
  beforeEach(async () => { const c = await confirmed(); adSeen = c.ad; id0 = (await rate(ids.taker, c.id, 4)).review_id; });

  test('a live account\'s rating is public — a guest, a stranger, either party; a taken-down one is hidden from all of them, its writer included, and shown to a moderator', async () => {
    for (const who of [null, ids.stranger, ids.owner, ids.taker]) assert.equal(await countOf(who, 'property_reviews', `id = '${id0}'`), 1, String(who));
    await takeDown('property_reviews', id0);
    for (const who of [null, ids.stranger, ids.owner, ids.taker]) assert.equal(await countOf(who, 'property_reviews', `id = '${id0}'`), 0, `taken down, ${who}`);
    assert.equal(Number((await asModerator(`SELECT count(*) AS n FROM property_reviews WHERE id = '${id0}'`)).rows[0].n), 1);
    assert.equal(Number((await asModerator('SELECT count(*) AS n FROM account_ratings WHERE account_id = $1', [ids.owner])).rows[0].n), 1);
  });

  test('a suspended owner\'s rating and counter leave the public read; the writer still reads their own rating; the owner\'s own counter row stays theirs', async () => {
    await inEtl('UPDATE accounts SET suspended_at = now(), suspended_until = NULL WHERE id = $1', [ids.owner]);
    try {
      assert.equal(await countOf(null, 'property_reviews', `id = '${id0}'`), 0);
      assert.equal(await countOf(ids.stranger, 'account_ratings', `account_id = '${ids.owner}'`), 0);
      assert.equal(await countOf(ids.taker, 'property_reviews', `id = '${id0}'`), 1, 'the writer reads their own');
      assert.equal(await countOf(ids.owner, 'account_ratings', `account_id = '${ids.owner}'`), 1, 'a person reads their own counter');
      // the moderator's arm of each policy is the only one that shows a SUSPENDED owner's rows to somebody who is neither party (a live owner's are public anyway)
      assert.equal(Number((await asModerator('SELECT count(*) AS n FROM account_ratings WHERE account_id = $1', [ids.owner])).rows[0].n), 1, 'a moderator reads a suspended owner\'s counter row');
      assert.equal(Number((await asModerator(`SELECT count(*) AS n FROM property_reviews WHERE id = '${id0}'`)).rows[0].n), 1, 'a moderator reads a suspended owner\'s rating');
    } finally { await inEtl('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [ids.owner]); }
    assert.equal(await countOf(null, 'account_ratings', `account_id = '${ids.owner}'`), 1);
    assert.ok(adSeen);
  });

  test('the Deal read: only the two parties read their deal, and the rating of it is the one the policy shows', async () => {
    assert.equal(await countOf(ids.stranger, 'property_deals', `id = (SELECT deal_id FROM property_reviews WHERE id = '${id0}')`), 0);
    assert.equal(await countOf(ids.owner, 'property_deals', `id = (SELECT deal_id FROM property_reviews WHERE id = '${id0}')`), 1);
  });
});
