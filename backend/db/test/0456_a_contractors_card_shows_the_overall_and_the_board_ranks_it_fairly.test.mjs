// منصة مقاولون — 0456: a contractor's stored overall rating (the card's stars and the star floor; through rating_fair the board's
// order) is its counters' overall after every rating of every kind, made the way production makes it; a profile is born with it; the
// profile is locked before the counters on every path; a rating and a profile's birth wait for each other; and the backfill, run
// again from the file, gives what the writer kept. The arithmetic is held to core's ratingSummaryColumns itself, imported.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { databaseUrl } from './database-url.mjs';
import { ratingSummaryColumns } from '../../core/src/ratings.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q455-${process.pid}-`;
// c: the contractor (a profile); r1..r3: project raters; taker: takes a property and a good and rates them; cust: a customer (rated,
// no profile); late, late2, blank: accounts given a profile during a test.
const KEYS = ['c', 'r1', 'r2', 'r3', 'taker', 'cust', 'late', 'late2', 'blank'];
const ids = {};
let db, app, w, b, n = 0;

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
const refusalOf = async (run) => { try { await run(); return { code: null }; } catch (e) { return { code: e.code }; } };
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;

async function cleanup() {
  // The counters first (0402's reason: a deleted rating subtracts from its subject's counter, and a drifted one would refuse it).
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`);
  await inEtl(`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`);
  await inEtl(`DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`);
  await inEtl(`DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`);
  await inEtl(`DELETE FROM properties WHERE owner_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`);
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  w = new pg.Client({ connectionString: OWNER_URL }); b = new pg.Client({ connectionString: OWNER_URL });
  for (const c of [db, app, w, b]) await c.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
  await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.c]);
});
after(async () => { try { if (db) await cleanup(); } finally { for (const c of [db, app, w, b]) await c?.end(); } });
beforeEach(async () => {
  await inEtl(`DELETE FROM account_ratings WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  // With the counters gone first, a deleted rating updated no stored overall: put the profiles back to «no rating».
  await inEtl(`UPDATE contractor_profiles SET rating_overall = NULL, rating_overall_count = 0 WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM contractor_profiles WHERE account_id = ANY($1)`, [[ids.late, ids.late2, ids.blank, ids.cust]]);
});

/** The profile's stored figures, as text, or null with no profile. */
const stored = async (who) => (await db.query(
  `SELECT rating_overall::text AS overall, rating_overall_count AS count, rating_fair::text AS fair
     FROM contractor_profiles WHERE account_id = $1`, [who])).rows[0] ?? null;
/** What the counters say the stored figures are, by the function itself: the drift check after every move. */
const fromCounters = async (who) => (await db.query(
  `SELECT rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum)::text AS overall,
          r.project_count + r.property_count + r.good_count AS count
     FROM account_ratings r WHERE r.account_id = $1`, [who])).rows[0] ?? { overall: null, count: 0 };
/** Asserts the stored figures, WRITTEN OUT, and that they agree with the counters. */
async function holds(who, overall, count, fair, why) {
  const s = await stored(who);
  assert.deepEqual(s, { overall, count, fair }, `the stored overall ${why}`);
  const want = await fromCounters(who);
  assert.deepEqual({ overall: s.overall, count: s.count }, want, `the stored overall disagrees with the counters ${why}`);
}

// Project ratings as the loader writes them (0402's test): the real triggers, reviews_aggregate then trg_rating_delta.
const legacyReview = async (subject, rater, stars) => (await inEtl(
  'INSERT INTO reviews (subject_id, rater_id, legacy, rate) VALUES ($1, $2, true, $3) RETURNING id', [subject, rater, stars])).rows[0].id;
const takeDown = (table, id) => inEtl(`UPDATE ${table} SET deleted_at = now(), deleted_by = $2, delete_reason = 'x' WHERE id = $1`, [id, ids.r3]);
const putBack = (table, id) => inEtl(`UPDATE ${table} SET deleted_at = NULL, deleted_by = NULL, delete_reason = NULL WHERE id = $1`, [id]);

// A property deal and a goods deal of the contractor's, confirmed through the doors, as 0402's and 0413's tests make them.
async function thread(a, z) {
  const [lo, hi] = [a, z].sort();
  const { rows: [t] } = await db.query('SELECT id FROM conversations WHERE party_low = $1 AND party_high = $2', [lo, hi]);
  if (t) return t.id;
  return (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;
}
async function propertyDeal(owner = ids.c) {
  const slug = `q455-${process.pid}-${++n}`;
  const city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  let ad;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    ad = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'شقة للبيع في حي الملقا', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, slug, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [ad]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [ad]);
  assert.equal((await asApp(ids.taker, "SELECT advert_contact_note('property', $1) AS v", [ad])).rows[0].v, true);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  const p = (await asApp(owner, 'SELECT outcome, deal_id FROM property_deal_propose($1, $2)', [ad, await thread(owner, ids.taker)])).rows[0];
  assert.equal(p.outcome, 'proposed');
  assert.equal((await asApp(ids.taker, 'SELECT outcome FROM property_deal_answer($1, true)', [p.deal_id])).rows[0].outcome, 'confirmed');
  return p.deal_id;
}
async function goodsDeal(owner = ids.c) {
  const tag = `${process.pid}-${++n}`;
  let ad;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    ad = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, `q455-${tag}`])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q455-' || $2 || '.webp')`, [ad, tag]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  assert.equal((await asApp(ids.taker, "SELECT advert_contact_note('listing', $1) AS v", [ad])).rows[0].v, true);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  const p = (await asApp(owner, 'SELECT * FROM listing_deal_propose($1, $2)', [ad, await thread(owner, ids.taker)])).rows[0];
  assert.equal(p.outcome, 'proposed');
  assert.equal((await asApp(ids.taker, 'SELECT * FROM listing_deal_answer($1, true)', [p.deal_id])).rows[0].outcome, 'confirmed');
  return p.deal_id;
}
const rateProperty = async (deal, stars) => (await asApp(ids.taker, 'SELECT outcome, review_id FROM property_review_write($1, $2, $3)', [deal, stars, 'ممتاز'])).rows[0];
const rateGood = async (deal, stars) => (await asApp(ids.taker, 'SELECT * FROM listing_review_write($1, $2, $3)', [deal, stars, 'تعامل ممتاز'])).rows[0];

/** Waits until `client`'s backend is blocked by `holder`'s, so the overlap is real and not a guess at timing. */
async function blockedBy(client, holder) {
  const [wp, hp] = [client.processID, holder.processID];
  for (let i = 0; i < 200; i++) {
    const { rows: [r] } = await db.query('SELECT $2::int = ANY(pg_blocking_pids($1::int)) AS v', [wp, hp]);
    if (r.v) return;
    await new Promise((res) => setTimeout(res, 25));
  }
  assert.fail('the racing call never waited on the holder');
}

describe('0456 the overall is core\'s, in SQL', () => {
  test('rating_overall_of equals ratingSummaryColumns over a grid of counters, the half cases among them', async () => {
    // Nine (count, sum) pairs per kind, every combination: 729 accounts' worth of counters. 8.5/2 = 4.25 is a kind's own half case;
    // 4.5 with 4.0 is the mean's (4.25).
    const { rows } = await db.query(
      `WITH pairs(c, s) AS (VALUES (0, 0::numeric), (1, 1), (1, 5), (2, 8.5), (4, 18), (3, 13), (2, 9), (8, 35), (2, 3)),
            r AS (SELECT p.c AS project_count, p.s AS project_sum, y.c AS property_count, y.s AS property_sum,
                         g.c AS good_count, g.s AS good_sum FROM pairs p, pairs y, pairs g)
       SELECT rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum)::text AS mine,
              ${ratingSummaryColumns('r')}
         FROM r`);
    assert.equal(rows.length, 729, 'the control: the grid');
    const off = rows.filter((r) => r.mine !== r.ratings_overall_avg);
    assert.deepEqual(off, [], 'rating_overall_of and core\'s overall disagree');
    assert.ok(rows.filter((r) => r.mine !== null).length >= 700 && rows.some((r) => r.mine === null), 'the control: both arms');
  });

  test('written out: the half cases, a kind left out, nothing rated, and the fair score of the owner\'s example', async () => {
    const one = async (...a) => (await db.query('SELECT rating_overall_of($1, $2, $3, $4, $5, $6)::text AS v', a)).rows[0].v;
    assert.equal(await one(1, 4.5, 1, 4, 0, 0), '4.3', '(4.5 + 4.0) / 2 = 4.25 rounds half away from zero');
    assert.equal(await one(2, 8.5, 0, 0, 0, 0), '4.3', 'a kind\'s own 4.25 rounds the same way');
    assert.equal(await one(40, 160, 1, 1, 0, 0), '2.5', 'the average of the KINDS (ratings.ts): forty at 4 and one at 1');
    assert.equal(await one(3, 15, 0, 0, 1, 3), '4.0', 'a kind nobody rated is left out, not a zero');
    assert.equal(await one(0, 0, 0, 0, 0, 0), null, 'no rating, no overall');
    const { rows: [f] } = await db.query('SELECT rating_score(5, 5.0)::text AS five, rating_score(20, 4.9)::text AS twenty');
    assert.deepEqual(f, { five: '4.5000', twenty: '4.7200' }, 'the owner\'s example: twenty at 4.9 above five at 5.0');
  });
});

describe('0456 the writer keeps the stored overall, every kind, made as production makes it', () => {
  test('projects: added, re-rated, taken down, put back, and moved to another account', async () => {
    await holds(ids.c, null, 0, null, 'before any rating');
    const a = await legacyReview(ids.c, ids.r1, 5);
    await holds(ids.c, '5.0', 1, '4.1667', 'after one project rating');
    const z = await legacyReview(ids.c, ids.r2, 4);
    await holds(ids.c, '4.5', 2, '4.1429', 'after two');
    await inEtl('UPDATE reviews SET rate = 3 WHERE id = $1', [z]);
    await holds(ids.c, '4.0', 2, '4.0000', 'after a re-rate');
    await takeDown('reviews', a);
    await holds(ids.c, '3.0', 1, '3.8333', 'after a takedown');
    await putBack('reviews', a);
    await holds(ids.c, '4.0', 2, '4.0000', 'after it was put back');
    await inEtl('UPDATE reviews SET subject_id = $2 WHERE id = $1', [z, ids.cust]);
    await holds(ids.c, '5.0', 1, '4.1667', 'after one of its reviews moved away');
    assert.equal(await stored(ids.cust), null, 'the control: the customer it moved to has no profile');
    assert.deepEqual(await fromCounters(ids.cust), { overall: '3.0', count: 1 });
  });

  test('a property and a good, through their doors, average with the projects as kinds', async () => {
    await legacyReview(ids.c, ids.r1, 5);
    const pd = await propertyDeal();
    const pr = await rateProperty(pd, 4);
    assert.equal(pr.outcome, 'written');
    await holds(ids.c, '4.5', 2, '4.1429', 'after a property rating (5.0 and 4.0)');
    const gd = await goodsDeal();
    assert.equal((await rateGood(gd, 3)).outcome, 'written');
    await holds(ids.c, '4.0', 3, '4.0000', 'after a goods rating (5.0, 4.0 and 3.0)');
    await takeDown('property_reviews', pr.review_id);
    await holds(ids.c, '4.0', 2, '4.0000', 'after the property rating was taken down (5.0 and 3.0)');
    await putBack('property_reviews', pr.review_id);
    await holds(ids.c, '4.0', 3, '4.0000', 'after it was put back');
    // The stored overall is the card's: a profile's update stamp moves with it (the touch trigger), so a property rating is a change.
    assert.equal((await db.query('SELECT updated_at > now() - interval \'1 minute\' AS v FROM contractor_profiles WHERE account_id = $1', [ids.c])).rows[0].v, true);
  });

  test('a customer, with no profile, is rated: the counters move and no profile appears', async () => {
    await legacyReview(ids.cust, ids.r1, 2);
    assert.deepEqual(await fromCounters(ids.cust), { overall: '2.0', count: 1 });
    assert.equal(await stored(ids.cust), null);
  });
});

describe('0456 a profile is born with the overall its account has', () => {
  test('born after its ratings, whatever the statement supplied; and re-pointed at a rated account, it takes that one\'s', async () => {
    await legacyReview(ids.late, ids.r1, 4); await legacyReview(ids.late, ids.r2, 5);
    // As the owner and not in ETL mode, the way core's registration inserts (the app role names only account_id, below).
    await db.query('INSERT INTO contractor_profiles (account_id, rating_overall, rating_overall_count) VALUES ($1, 1.0, 99)', [ids.late]);
    await holds(ids.late, '4.5', 2, '4.1429', 'at the birth of a rated account\'s profile');
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.blank]);
    await holds(ids.blank, null, 0, null, 'at the birth of an unrated account\'s profile');
    await legacyReview(ids.cust, ids.r3, 3);
    await db.query('UPDATE contractor_profiles SET account_id = $2 WHERE account_id = $1', [ids.blank, ids.cust]);
    await holds(ids.cust, '3.0', 1, '3.8333', 'after a profile was re-pointed at a rated account');
  });

  test('the app names only account_id at the birth and can write none of the three', async () => {
    const as = (sql, params) => refusalOf(() => asApp(ids.late2, sql, params));
    assert.equal((await as('INSERT INTO contractor_profiles (account_id, rating_overall, rating_overall_count) VALUES ($1, 5, 1)', [ids.late2])).code, '42501');
    for (const col of ['rating_overall = 5', 'rating_overall_count = 1']) {
      assert.equal((await as(`UPDATE contractor_profiles SET ${col} WHERE account_id = $1`, [ids.c])).code, '42501', col);
    }
    // A generated column is refused before any grant is read: for the app as for the owner.
    assert.equal((await as('UPDATE contractor_profiles SET rating_fair = 5 WHERE account_id = $1', [ids.c])).code, '428C9');
    assert.equal((await refusalOf(() => db.query('UPDATE contractor_profiles SET rating_fair = 5 WHERE account_id = $1', [ids.c]))).code, '428C9',
      'rating_fair is generated');
    assert.equal((await refusalOf(() => inEtl('UPDATE contractor_profiles SET rating_overall = 4 WHERE account_id = $1', [ids.c]))).code, '23514',
      'an overall without ratings');
    assert.equal((await refusalOf(() => inEtl('UPDATE contractor_profiles SET rating_overall_count = 2 WHERE account_id = $1', [ids.c]))).code, '23514',
      'ratings without an overall');
    const { rows: [g] } = await db.query(
      `SELECT has_column_privilege('mokawlon_ro', 'contractor_profiles', 'rating_overall', 'SELECT')
          AND has_column_privilege('mokawlon_ro', 'contractor_profiles', 'rating_overall_count', 'SELECT')
          AND has_column_privilege('mokawlon_ro', 'contractor_profiles', 'rating_fair', 'SELECT') AS ro,
              has_column_privilege('mokawlon_app', 'contractor_profiles', 'rating_fair', 'SELECT') AS app,
              bool_or(has_function_privilege(r, 'rating_overall_of(integer,numeric,integer,numeric,integer,numeric)', 'EXECUTE')
                   OR has_function_privilege(r, 'trg_profile_overall_start()', 'EXECUTE')) AS runs
         FROM unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) AS r`);
    assert.deepEqual(g, { ro: true, app: true, runs: false });
  });
});

describe('0456 the lock order, and the birth and a rating waiting for each other', () => {
  test('a property rating locks the profile BEFORE the counters: while the profile is held, the counters are free', async () => {
    await legacyReview(ids.c, ids.r1, 5);          // the counters' row exists, so a counter write would hold it
    const pd = await propertyDeal();
    await w.query('BEGIN');
    await w.query('SELECT 1 FROM contractor_profiles WHERE account_id = $1 FOR NO KEY UPDATE', [ids.c]);
    // A QUERY OBJECT, so the suite's null probe passes it through and the waiter is the door itself (LESSONS, 14 Nov).
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.taker]);
    const racing = app.query({ text: 'SELECT outcome FROM property_review_write($1, $2, $3)', values: [pd, 4, 'ممتاز'] });
    let free;
    try {
      await blockedBy(app, w);
      // The door waits at the profile; had it written its counter first, this would find the row locked.
      await b.query('BEGIN');
      free = await refusalOf(() => b.query('SELECT 1 FROM account_ratings WHERE account_id = $1 FOR NO KEY UPDATE NOWAIT', [ids.c]));
      await b.query('ROLLBACK');
    } finally {
      await w.query('COMMIT');
    }
    let outcome;
    try { outcome = (await racing).rows[0].outcome; } finally { await app.query('COMMIT').catch(() => app.query('ROLLBACK')); }
    assert.equal(free.code, null, 'the door took the counters before the profile');
    assert.equal(outcome, 'written');
    await holds(ids.c, '4.5', 2, '4.1429', 'after the rating that waited');
  });

  test('a rating in flight when a profile is born: the birth waits, then starts with it', async () => {
    await w.query('BEGIN');
    await w.query('SELECT account_rating_add($1, \'property\', 1, 4)', [ids.late]);
    await b.query('BEGIN');
    // A query object, for the reason above.
    const birth = b.query({ text: 'INSERT INTO contractor_profiles (account_id) VALUES ($1)', values: [ids.late] });
    try { await blockedBy(b, w); } finally { await w.query('COMMIT'); }
    await birth;
    await b.query('COMMIT');
    await holds(ids.late, '4.0', 1, '4.0000', 'at a birth that met a rating in flight');
  });

  test('a profile being born when a rating comes: the rating waits, then writes the new profile', async () => {
    await b.query('BEGIN');
    await b.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.late2]);
    await w.query('BEGIN');
    const rating = w.query({ text: 'SELECT account_rating_add($1, \'property\', 1, 4)', values: [ids.late2] });
    try { await blockedBy(w, b); } finally { await b.query('COMMIT'); }
    await rating;
    await w.query('COMMIT');
    await holds(ids.late2, '4.0', 1, '4.0000', 'after a rating that met a birth in flight');
  });

  test('in ETL mode no lock is taken for an account with no profile (the loader is one transaction)', async () => {
    const held = async (etl) => {
      await w.query('BEGIN');
      try {
        if (etl) await w.query("SELECT set_config('app.role','etl',true)");
        await w.query('SELECT account_rating_add($1, \'property\', 1, 4)', [ids.cust]);
        return Number((await w.query("SELECT count(*) AS n FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()")).rows[0].n);
      } finally { await w.query('ROLLBACK'); }
    };
    assert.equal(await held(true), 0, 'the loader took a lock per account');
    assert.equal(await held(false), 1, 'the control: outside the loader, the lock is taken');
  });
});

describe('0456 the backfill', () => {
  test('run again from this migration\'s own text over scrambled figures, it gives what the writer kept', async () => {
    // All three kinds, so a backfill that forgot one is seen (the mutation round's F1 survived a test with two).
    await legacyReview(ids.c, ids.r1, 5);
    await propertyDeal().then((d) => rateProperty(d, 4));
    await goodsDeal().then((d) => rateGood(d, 2));
    const kept = await stored(ids.c);
    const file = new URL('../migrations/0456_a_contractors_card_shows_the_overall_and_the_board_ranks_it_fairly.sql', import.meta.url);
    const sql = readFileSync(file, 'utf8').split('-- BACKFILL BEGIN')[1].split('-- BACKFILL END')[0];
    assert.match(sql, /UPDATE contractor_profiles/);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('UPDATE contractor_profiles SET rating_overall = NULL, rating_overall_count = 0 WHERE account_id = $1', [ids.c]);
      assert.equal((await stored(ids.c)).overall, null, 'the control: scrambled');
      await db.query(sql);
      assert.deepEqual(await stored(ids.c), kept);
      assert.deepEqual(kept, { overall: '3.7', count: 3, fair: '3.8875' }, 'mean(5.0, 4.0, 2.0) = 3.67 -> 3.7 of 3; (3.7*3 + 4*5) / 8');
    } finally { await db.query('ROLLBACK'); }
  });
});
