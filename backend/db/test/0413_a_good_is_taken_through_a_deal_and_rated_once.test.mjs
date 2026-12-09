// منصة مقاولون — 0413 (S-G1): a good is taken through a deal in the chat and its publisher is rated ONCE PER GOOD (owner, 12 Nov
// 2026: «goods too … like property … both accept, then the one who buys can rate the one who published»; «only once per thing»).
// Each door's answers by value, every refusal writing nothing, the void, the sale, the counter, row security, the grants, and the
// lock order (accounts first) of every door that writes a notice, measured against a deletion holding the account.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q413-${process.pid}-`;
const KEYS = ['owner', 'taker', 'other', 'stranger', 'gone'];
const ids = {};
let db, app, lock, n = 0;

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
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;

async function cleanup() {
  await inEtl(`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE $1)`, [`${TAG}%`]);
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE $1`, [`${TAG}%`]);
}

/** A goods listing of `owner`, approved and live, with its one photograph (the floor is a deferred constraint). */
async function listing({ owner = ids.owner, title = 'أسمنت مقاوم للكبريتات', wanted = false } = {}) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', $4, $5, $6, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, `q413-${tag}`, title, wanted ? 'wantedBuy' : 'sale', wanted ? 'wanted' : 'sale', wanted ? null : 22])).rows[0].id;
    if (!wanted) await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q413-' || $2 || '.webp')`, [id, tag]);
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
const note = (who, kind, ad) => asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad]).then((r) => r.rows[0].v);
/** A live listing that `taker` contacted through the app, and the pair's thread. */
async function contacted({ taker = ids.taker, ...o } = {}) {
  const ad = await listing(o);
  assert.equal(await note(taker, 'listing', ad), true);
  return { ad, thread: await thread(o.owner ?? ids.owner, taker) };
}
const propose = (who, ad, th) => asApp(who, 'SELECT * FROM listing_deal_propose($1, $2)', [ad, th]).then((r) => r.rows[0]);
const answer = (who, deal, yes) => asApp(who, 'SELECT * FROM listing_deal_answer($1, $2)', [deal, yes]).then((r) => r.rows[0]);
const withdraw = (who, deal) => asApp(who, 'SELECT * FROM listing_deal_withdraw($1)', [deal]).then((r) => r.rows[0]);
const rate = (who, deal, r, body = 'تعامل ممتاز') => asApp(who, 'SELECT * FROM listing_review_write($1, $2, $3)', [deal, r, body]).then((x) => x.rows[0]);
const reply = (who, review, text) => asApp(who, 'SELECT * FROM listing_review_reply($1, $2)', [review, text]).then((x) => x.rows[0]);
const canRate = (who, deal) => asApp(who, 'SELECT listing_review_can_write($1) AS v', [deal]).then((x) => x.rows[0].v);
const dealOf = async (id) => (await db.query('SELECT state::text AS state, listing_title, answered_at IS NOT NULL AS answered FROM listing_deals WHERE id = $1', [id])).rows[0];
const notices = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;
const live = async (ad) => (await db.query('SELECT EXISTS (SELECT 1 FROM listings_live WHERE id = $1) AS v', [ad])).rows[0].v;
const counter = async (who) => (await db.query('SELECT good_count, good_sum::text AS good_sum FROM account_ratings WHERE account_id = $1', [who])).rows[0] ?? null;
const dealsOf = async (ad) => Number((await db.query('SELECT count(*) AS n FROM listing_deals WHERE listing_id = $1', [ad])).rows[0].n);

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); lock = new pg.Client({ connectionString: OWNER_URL });
  await db.connect(); await app.connect(); await lock.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of KEYS) ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await lock?.end(); } });
beforeEach(async () => {
  await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  await inEtl(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`);
  await inEtl(`UPDATE accounts SET deleted_at = NULL WHERE id = $1`, [ids.gone]);
});

describe('0413 who contacted a listing', () => {
  // 0568 (goods B10, the wanted half): a wanted LISTING is noted too since then, its customer agreeing in the chat with the supplier
  // who met it (0568's own test holds it); a wanted property still is not.
  test('a listing\'s contact is noted once, and not for one\'s own, a paused, or a kind that has no deal; a wanted one is, since 0568', async () => {
    const ad = await listing();
    assert.equal(await note(ids.taker, 'listing', ad), true);
    assert.equal(await note(ids.taker, 'listing', ad), true, 'a second contact is the same row');
    assert.deepEqual((await db.query('SELECT kind, owner_id, other_id FROM advert_contacts WHERE advert_id = $1', [ad])).rows,
      [{ kind: 'listing', owner_id: ids.owner, other_id: ids.taker }]);
    assert.equal(await note(ids.owner, 'listing', ad), false, 'one\'s own listing');
    const wanted = await listing({ wanted: true });
    assert.equal(await note(ids.taker, 'listing', wanted), true, 'a wanted listing (0568)');
    const paused = await listing();
    await inEtl('UPDATE listings SET is_active = false WHERE id = $1', [paused]);
    assert.equal(await note(ids.taker, 'listing', paused), false, 'a paused listing');
    assert.equal(await note(ids.taker, 'property', ad), false, 'a listing named as a property is no property');
    assert.equal(await note(ids.taker, 'sponsoredAd', ad), false, 'a kind with no deal');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM advert_contacts WHERE advert_id = ANY($1)', [[wanted, paused]])).rows[0].n, 1, 'the wanted one\'s, not the paused one\'s');
    assert.equal((await refusalOf(() => db.query("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('sponsoredAd', $1, $2, $3)", [ad, ids.owner, ids.other]))).code, '23514');
    assert.equal((await refusalOf(() => asApp(ids.taker, "INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('listing', $1, $2, $3)", [ad, ids.owner, ids.other]))).code, '42501');
  });
});

describe('0413 the publisher proposes', () => {
  test('the happy path: one open deal, and the person named is told, by value', async () => {
    const { ad, thread: th } = await contacted({ title: 'حديد تسليح سابك' });
    const p = await propose(ids.owner, ad, th);
    assert.equal(p.outcome, 'proposed');
    assert.deepEqual(await dealOf(p.deal_id), { state: 'proposed', listing_title: 'حديد تسليح سابك', answered: false });
    assert.deepEqual(await notices(ids.taker), [{ type: 'dealProposed', title: 'هل أخذت هذه السلعة؟',
      body: 'يفيد صاحب «حديد تسليح سابك» بأنكما اتفقتما وأنك أخذت السلعة. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
      // 0450: a tap opens the deal's chat, the pair's one thread here (deal_conversation; 0450's test holds its rule).
      opens: null, target_type: 'chat', target_id: th, actor_id: ids.owner, by_system: false }]);
    assert.equal((await propose(ids.owner, ad, th)).outcome, 'already_proposed');
  });

  test('every refusal is an outcome, and writes nothing', async () => {
    const check = async (name, run, ad, outcome) => {
      const before = await dealsOf(ad);
      const r = await run();
      assert.equal(r.outcome, outcome, name);
      assert.equal(r.deal_id, null, name);
      assert.equal(await dealsOf(ad), before, `${name}: a deal was written`);
      assert.deepEqual(await notices(ids.taker), [], `${name}: somebody was told`);
    };
    const { ad, thread: th } = await contacted();
    await check('not the publisher', () => propose(ids.stranger, ad, th), ad, 'unknown');
    await check('a thread not theirs', async () => propose(ids.owner, ad, await thread(ids.taker, ids.stranger)), ad, 'unknown');
    await check('a thread that is not there', () => propose(ids.owner, ad, '01890a5d-ac96-774b-bcce-b30209a00413'), ad, 'unknown');
    await check('never contacted THIS listing', async () => propose(ids.owner, ad, await thread(ids.owner, ids.other)), ad, 'unknown');
    // 0568 (goods B10, the wanted half): a wanted listing is no longer refused; it is proposed like an offer, to the supplier who met
    // it (0568's own test holds it).
    const paused = (await contacted()).ad;
    await inEtl('UPDATE listings SET is_active = false WHERE id = $1', [paused]);
    await check('a listing no longer live', () => propose(ids.owner, paused, th), paused, 'not_live');
    const gone = await contacted({ taker: ids.gone });
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.gone]);
    const r = await propose(ids.owner, gone.ad, gone.thread);
    assert.equal(r.outcome, 'taker_gone'); assert.equal(await dealsOf(gone.ad), 0);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.taker, ids.owner]);
    await check('a blocked pair', () => propose(ids.owner, ad, th), ad, 'blocked');
    await inEtl('DELETE FROM blocks WHERE blocker_id = $1', [ids.taker]);
    // a «لا» is no longer a refusal here (0445, its own test below)
  });

  // 0445 (owner, 13 Nov 2026, first-hand: «if they refused allow the first one to send another request the rejection maybe a
  // mistake»). Until 0445 a «لا» barred the same publisher from asking the same person about the same good for 24 hours.
  test('0445: after a «لا» the publisher asks the same person about the same good again AT ONCE, the person is told again, and their «نعم» takes it', async () => {
    const { ad, thread: th } = await contacted();
    const d = await propose(ids.owner, ad, th);
    assert.equal(d.outcome, 'proposed');
    assert.equal((await answer(ids.taker, d.deal_id, false)).outcome, 'declined');
    await inEtl('DELETE FROM notifications WHERE account_id = $1', [ids.taker]);
    const again = await propose(ids.owner, ad, th);
    assert.equal(again.outcome, 'proposed', 'a «لا» still bars asking the same person again');
    assert.deepEqual((await notices(ids.taker)).map((x) => [x.type, x.title, x.actor_id]), [['dealProposed', 'هل أخذت هذه السلعة؟', ids.owner]],
      'the person was not asked again');
    assert.equal(await dealsOf(ad), 2);
    assert.deepEqual(await answer(ids.taker, again.deal_id, true), { outcome: 'confirmed', deal_state: 'confirmed' });
  });

  test('the meters are the property\'s own and are taken last: three a day per pair, whatever the advert', async () => {
    const asks = [];
    for (let k = 0; k < 4; k++) asks.push(await contacted());
    for (let k = 0; k < 3; k++) {
      const p = await propose(ids.owner, asks[k].ad, asks[k].thread);
      assert.equal(p.outcome, 'proposed');
      await withdraw(ids.owner, p.deal_id);
    }
    assert.equal((await propose(ids.owner, asks[3].ad, asks[3].thread)).outcome, 'rate_limited');
    assert.equal(await dealsOf(asks[3].ad), 0);
    // a refusal above the meters spends nothing: an unknown thread did not take the pair's count
    await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
    await propose(ids.stranger, asks[3].ad, asks[3].thread);
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM rate_limits WHERE scope LIKE 'deal_propose%'`)).rows[0].n, 0);
    // the property's door and this one share the pair's meter: two taken by property proposals leave one for a good
    await inEtl(`INSERT INTO rate_limits (scope, key, day_count) VALUES ('deal_propose_pair', $1, 3)`, [`${ids.owner}:${ids.taker}`]);
    assert.equal((await propose(ids.owner, asks[3].ad, asks[3].thread)).outcome, 'rate_limited');
  });
});

describe('0413 the person named answers, the publisher withdraws, the listing voids', () => {
  test('yes sells the listing and tells the publisher; the deal is then answered', async () => {
    const { ad, thread: th } = await contacted({ title: 'خلاطة خرسانة' });
    const p = await propose(ids.owner, ad, th);
    assert.deepEqual(await answer(ids.other, p.deal_id, true), { outcome: 'unknown', deal_state: null }, 'not the person named');
    assert.deepEqual(await answer(ids.owner, p.deal_id, true), { outcome: 'unknown', deal_state: null }, 'not the publisher either');
    assert.deepEqual(await answer(ids.taker, p.deal_id, true), { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.equal((await db.query('SELECT deal_status::text AS s FROM listings WHERE id = $1', [ad])).rows[0].s, 'sold');
    assert.equal(await live(ad), false);
    assert.deepEqual(await notices(ids.owner), [{ type: 'dealConfirmed', title: 'تأكيد أخذ سلعتك',
      body: 'أُغلق إعلان «خلاطة خرسانة» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.', opens: null,
      target_type: 'chat', target_id: th, actor_id: ids.taker, by_system: false }]);
    assert.deepEqual(await answer(ids.taker, p.deal_id, false), { outcome: 'not_open', deal_state: 'confirmed' });
    assert.deepEqual(await withdraw(ids.owner, p.deal_id), { outcome: 'not_open', deal_state: 'confirmed' });
  });

  test('no tells the publisher and leaves the listing; a blocked pair is refused', async () => {
    const { ad, thread: th } = await contacted({ title: 'بلك أسمنتي' });
    const p = await propose(ids.owner, ad, th);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.owner, ids.taker]);
    assert.deepEqual(await answer(ids.taker, p.deal_id, true), { outcome: 'blocked', deal_state: 'proposed' });
    await inEtl('DELETE FROM blocks WHERE blocker_id = $1', [ids.owner]);
    assert.deepEqual(await answer(ids.taker, p.deal_id, false), { outcome: 'declined', deal_state: 'declined' });
    assert.equal(await live(ad), true);
    assert.deepEqual((await notices(ids.owner)).map((x) => [x.type, x.title, x.body, x.target_type, x.target_id]),
      [['dealDeclined', 'لم يتم تأكيد أخذ السلعة', 'رفض الطرف الآخر تأكيد أخذ «بلك أسمنتي». لم يُغلق الإعلان.', 'chat', th]]);
    await refusalOf(() => asApp(ids.taker, 'SELECT * FROM listing_deal_answer($1, NULL)', [p.deal_id])).then((r) => assert.equal(r.constraint, 'answer_required'));
  });

  // The causes below are written in ETL mode, where a void tells nobody (0434: `NOT app_is_etl()`). Outside ETL mode the same void
  // tells the person named once, by the system: 0434's test reads every cause of it on both boards.
  test('a listing that left BY TIME is voided at the answer; one that left by a row change is voided at once, and in ETL mode tells nobody', async () => {
    const a = await contacted();
    const p = await propose(ids.owner, a.ad, a.thread);
    await inEtl("UPDATE listings SET expires_at = now() - interval '1 minute' WHERE id = $1", [a.ad]);
    assert.equal((await dealOf(p.deal_id)).state, 'proposed', 'time changed no row the void reads');
    assert.deepEqual(await answer(ids.taker, p.deal_id, true), { outcome: 'voided', deal_state: 'voided' });
    assert.deepEqual(await dealOf(p.deal_id), { state: 'voided', listing_title: 'أسمنت مقاوم للكبريتات', answered: true });
    for (const [why, sql] of [['paused', 'UPDATE listings SET is_active = false WHERE id = $1'],
      ['deleted', 'UPDATE listings SET deleted_at = now() WHERE id = $1'],
      ['sent back', "UPDATE listings SET status = 'pending' WHERE id = $1"],
      ['sold elsewhere', "UPDATE listings SET deal_status = 'sold' WHERE id = $1"],
      ['its publisher hidden', 'UPDATE listings SET owner_visible = false WHERE id = $1']]) {
      const b = await contacted();
      await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
      const q = await propose(ids.owner, b.ad, b.thread);
      await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[ids.owner, ids.taker]]);
      await inEtl(sql, [b.ad]);
      assert.equal((await dealOf(q.deal_id)).state, 'voided', why);
      assert.deepEqual([...await notices(ids.owner), ...await notices(ids.taker)], [], `${why}: somebody was told in ETL mode`);
    }
    // 'reserved' is still live: no void
    const c = await contacted();
    await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
    const r = await propose(ids.owner, c.ad, c.thread);
    await inEtl("UPDATE listings SET deal_status = 'reserved' WHERE id = $1", [c.ad]);
    assert.equal((await dealOf(r.deal_id)).state, 'proposed');
  });

  test('the publisher withdraws an open deal, and only theirs; the person named is told', async () => {
    const { ad, thread: th } = await contacted({ title: 'مولد كهرباء' });
    const p = await propose(ids.owner, ad, th);
    await inEtl('DELETE FROM notifications WHERE account_id = $1', [ids.taker]);
    assert.deepEqual(await withdraw(ids.taker, p.deal_id), { outcome: 'unknown', deal_state: null });
    assert.deepEqual(await withdraw(ids.owner, p.deal_id), { outcome: 'withdrawn', deal_state: 'withdrawn' });
    assert.deepEqual((await notices(ids.taker)).map((x) => [x.type, x.title, x.body, x.target_type, x.target_id, x.opens, x.actor_id]),
      [['system', 'سحب صاحب الإعلان طلب التأكيد', 'لم يعد مطلوبًا منك تأكيد أخذ «مولد كهرباء».', 'chat', th, null, ids.owner]]);
    assert.deepEqual(await withdraw(ids.owner, p.deal_id), { outcome: 'not_open', deal_state: 'withdrawn' });
  });

  test('a listing sold, reopened and sold again: the second deal is confirmed too', async () => {
    const { ad, thread: th } = await contacted();
    assert.equal((await answer(ids.taker, (await propose(ids.owner, ad, th)).deal_id, true)).outcome, 'confirmed');
    await inEtl("UPDATE listings SET deal_status = 'available' WHERE id = $1", [ad]);
    assert.equal(await note(ids.other, 'listing', ad), true);
    const again = await propose(ids.owner, ad, await thread(ids.owner, ids.other));
    assert.equal((await answer(ids.other, again.deal_id, true)).outcome, 'confirmed');
  });
});

describe('0413 the person named rates the publisher, once per good (once by each buyer since 0558)', () => {
  test('a rating is written once per LISTING by each buyer (0558), counted, told, and replied to once', async () => {
    const { ad, thread: th } = await contacted({ title: 'رمل أحمر مغسول' });
    const p = await propose(ids.owner, ad, th);
    assert.equal(await canRate(ids.taker, p.deal_id), false, 'a deal still proposed');
    assert.equal((await rate(ids.taker, p.deal_id, 5)).outcome, 'not_confirmed');
    await answer(ids.taker, p.deal_id, true);
    await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[ids.owner, ids.taker]]);
    assert.equal(await canRate(ids.taker, p.deal_id), true);
    assert.equal(await canRate(ids.owner, p.deal_id), false, 'the publisher does not rate');
    assert.equal(await canRate(ids.stranger, p.deal_id), false);
    for (const bad of [0.5, 0.7, 5.5]) assert.equal((await rate(ids.taker, p.deal_id, bad)).outcome, 'bad_rate', String(bad));
    assert.equal((await rate(ids.stranger, p.deal_id, 5)).outcome, 'unknown');
    assert.equal((await rate(ids.owner, p.deal_id, 5)).outcome, 'unknown');
    const before = await counter(ids.owner);
    const w = await rate(ids.taker, p.deal_id, 4.5, '  جودة ممتازة  ');
    assert.equal(w.outcome, 'written');
    assert.deepEqual((await db.query('SELECT listing_id, subject_id, rater_id, rate::text AS rate, body FROM listing_reviews WHERE id = $1', [w.review_id])).rows,
      [{ listing_id: ad, subject_id: ids.owner, rater_id: ids.taker, rate: '4.5', body: 'جودة ممتازة' }]);
    assert.deepEqual(await counter(ids.owner), { good_count: (before?.good_count ?? 0) + 1, good_sum: String(Number(before?.good_sum ?? 0) + 4.5) });
    // The ratings page, on THIS review, whose id it carries (0458).
    assert.deepEqual(await notices(ids.owner), [{ type: 'newRating', title: 'وصلك تقييم جديد', body: 'حساب taker قام بتقييمك بـ 4.5 من 5 على «رمل أحمر مغسول»', // 0562: who rated and the stars
      opens: 'ratings', target_type: null, target_id: w.review_id, actor_id: ids.taker, by_system: false }]);
    assert.deepEqual(await rate(ids.taker, p.deal_id, 3), { outcome: 'already_rated', review_id: null });
    assert.equal(await canRate(ids.taker, p.deal_id), false);
    // sold again after a reopen: 0413 rated a good once per THING, and the second buyer found it already rated. Since 0558 (owner,
    // 26 Nov 2026, PD2 «1-b») a good is rated once by EACH BUYER: the second buyer rates it too, once, and the seller is told again.
    await inEtl("UPDATE listings SET deal_status = 'available' WHERE id = $1", [ad]);
    await note(ids.other, 'listing', ad);
    const again = await propose(ids.owner, ad, await thread(ids.owner, ids.other));
    await answer(ids.other, again.deal_id, true);
    assert.equal(await canRate(ids.other, again.deal_id), true);
    assert.equal((await rate(ids.other, again.deal_id, 5)).outcome, 'written');
    assert.equal((await rate(ids.other, again.deal_id, 4)).outcome, 'already_rated');
    assert.equal(await canRate(ids.other, again.deal_id), false);
    // the reply: the publisher only, once, not blank; the rater is told, and the tap opens THIS rating, its reply under it, on the
    // publisher's ratings page (0460: `ratingGiven` with the rating's id; 0450 opened the deal's chat, `th`, whose strip draws no reply)
    await inEtl('DELETE FROM notifications WHERE account_id = $1', [ids.taker]);
    assert.equal((await reply(ids.owner, w.review_id, '   ')).outcome, 'blank');
    assert.equal((await reply(ids.owner, '01890a5d-ac96-774b-bcce-b30209a00413', 'شكرًا')).outcome, 'unknown');
    assert.equal((await reply(ids.taker, w.review_id, 'شكرًا')).outcome, 'not_the_subject');
    const rp = await reply(ids.owner, w.review_id, 'شكرًا لتعاملك');
    assert.equal(rp.outcome, 'replied'); assert.ok(rp.replied);
    assert.deepEqual((await notices(ids.taker)).map((x) => [x.type, x.title, x.body, x.target_type, x.target_id, x.opens, x.actor_id]),
      [['newComment', 'رد على تقييمك', 'حساب owner: شكرًا لتعاملك', null, w.review_id, 'ratingGiven', ids.owner]]);
    assert.equal((await reply(ids.owner, w.review_id, 'مرة أخرى')).outcome, 'already_replied');
  });

  test('the counter follows a takedown and its undoing, and refuses a kind it does not have', async () => {
    const { ad, thread: th } = await contacted();
    const p = await propose(ids.owner, ad, th); await answer(ids.taker, p.deal_id, true);
    const before = await counter(ids.owner);
    const w = await rate(ids.taker, p.deal_id, 3);
    await inEtl('UPDATE listing_reviews SET deleted_at = now() WHERE id = $1', [w.review_id]);
    assert.deepEqual(await counter(ids.owner), before ?? { good_count: 0, good_sum: '0.0' });
    await inEtl('UPDATE listing_reviews SET deleted_at = NULL WHERE id = $1', [w.review_id]);
    assert.equal((await counter(ids.owner)).good_count, (before?.good_count ?? 0) + 1);
    assert.equal((await refusalOf(() => db.query("SELECT account_rating_add($1, 'goods', 1, 5)", [ids.owner]))).constraint, 'rating_kind');
    assert.equal((await refusalOf(() => inEtl('UPDATE account_ratings SET good_sum = good_count * 5 + 1 WHERE account_id = $1', [ids.owner]))).code, '23514');
  });

  test('what each role reads and may write', async () => {
    const { ad, thread: th } = await contacted();
    const p = await propose(ids.owner, ad, th); await answer(ids.taker, p.deal_id, true);
    await rate(ids.taker, p.deal_id, 5);
    const deals = async (who) => (await asApp(who, 'SELECT id FROM listing_deals WHERE id = $1', [p.deal_id])).rows.length;
    assert.equal(await deals(ids.owner), 1); assert.equal(await deals(ids.taker), 1); assert.equal(await deals(ids.stranger), 0);
    assert.equal((await asApp(ids.stranger, 'SELECT id FROM listing_reviews WHERE deal_id = $1', [p.deal_id])).rows.length, 1, 'a live publisher\'s rating is public');
    for (const sql of ['INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title) VALUES ($1, $2, $3, \'x\')',
      'INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate) SELECT id, listing_id, owner_id, taker_id, 5 FROM listing_deals WHERE listing_id = $1 AND $2::uuid IS NOT NULL AND $3::uuid IS NOT NULL',
      'UPDATE listing_deals SET state = \'confirmed\' WHERE listing_id = $1 AND $2::uuid IS NOT NULL AND $3::uuid IS NOT NULL']) {
      assert.equal((await refusalOf(() => asApp(ids.taker, sql, [ad, ids.owner, ids.taker]))).code, '42501', sql.slice(0, 40));
    }
    for (const role of ['mokawlon_worker', 'mokawlon_ro']) {
      // 0556 (goods PT1c-b): the propose door has a third argument, the amount (DEFAULT NULL, so the two-argument call is this one).
      for (const fn of ['listing_deal_propose(uuid,uuid,numeric)', 'listing_deal_answer(uuid,boolean)', 'listing_deal_withdraw(uuid)',
        'listing_review_write(uuid,numeric,text)', 'listing_review_reply(uuid,text)', 'listing_review_can_write(uuid)', 'advert_contact_note(text,uuid)']) {
        assert.equal((await db.query('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS v', [role, fn])).rows[0].v, false, `${role} ${fn}`);
        assert.equal((await db.query('SELECT has_function_privilege(\'mokawlon_app\', $1, \'EXECUTE\') AS v', [fn])).rows[0].v, true, `app ${fn}`);
      }
    }
    for (const fn of ['account_rating_add(uuid,text,integer,numeric)', 'trg_listings_void_deals()']) {
      assert.equal((await db.query('SELECT has_function_privilege(\'mokawlon_app\', $1, \'EXECUTE\') AS v', [fn])).rows[0].v, false, fn);
    }
    assert.equal((await refusalOf(() => asApp(null, 'SELECT * FROM listing_deal_propose($1, $2)', [ad, th]))).constraint, 'signed_in');
  });
});

describe('0413 accounts first: no door holds the listing while it waits for the account a deletion holds', () => {
  // Before 0412 a deletion took the account's row FOR UPDATE and then the person's adverts, and a door that held the listing's row
  // while it waited for the account (the notice's foreign key) met it head-on (0406). 0412 moved the deletion to FOR NO KEY UPDATE,
  // which these doors' FOR KEY SHARE does not wait for. The ORDER is still pinned: a second connection holds the account FOR UPDATE
  // (the old deletion's lock, and any holder's that takes one); the door must queue BEHIND it without holding the listing, so the
  // holder can then take the listing within a second.
  const appPid = async () => (await app.query('SELECT pg_backend_pid() AS p')).rows[0].p;
  async function queuesBehind(account, row, door) {
    const pid = await appPid();
    await lock.query('BEGIN');
    try {
      await lock.query('SELECT 1 FROM accounts WHERE id = $1 FOR UPDATE', [account]);
      const running = door().then((v) => ({ v }), (e) => ({ e }));
      for (let k = 0; k < 100; k++) {
        const { rows: [w] } = await db.query('SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS v', [pid]);
        if (w.v) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await lock.query("SET LOCAL lock_timeout = '1s'");
      const took = await refusalOf(() => lock.query(row.sql, [row.id]));
      await lock.query('ROLLBACK');
      const out = await running;
      return { took: took.code === null, out };
    } catch (e) { await lock.query('ROLLBACK').catch(() => {}); throw e; }
  }
  const onListing = (id) => ({ sql: 'SELECT 1 FROM listings WHERE id = $1 FOR UPDATE', id });
  test('propose, answer, withdraw, rate and reply each wait at the account and hold nothing else', async () => {
    let a = await contacted();
    let r = await queuesBehind(ids.taker, onListing(a.ad), () => propose(ids.owner, a.ad, a.thread));
    assert.equal(r.took, true, 'propose held the listing'); assert.equal(r.out.v?.outcome, 'proposed');
    const p = r.out.v;
    r = await queuesBehind(ids.owner, onListing(a.ad), () => answer(ids.taker, p.deal_id, true));
    assert.equal(r.took, true, 'answer held the listing'); assert.equal(r.out.v?.outcome, 'confirmed');
    r = await queuesBehind(ids.owner, onListing(a.ad), () => rate(ids.taker, p.deal_id, 5));
    assert.equal(r.took, true, 'rate held the listing'); assert.equal(r.out.v?.outcome, 'written');
    const review = r.out.v.review_id;
    r = await queuesBehind(ids.taker, { sql: 'SELECT 1 FROM listing_reviews WHERE id = $1 FOR UPDATE', id: review }, () => reply(ids.owner, review, 'شكرًا'));
    assert.equal(r.took, true, 'reply held the rating'); assert.equal(r.out.v?.outcome, 'replied');
    a = await contacted();
    const q = await propose(ids.owner, a.ad, a.thread);
    r = await queuesBehind(ids.taker, onListing(a.ad), () => withdraw(ids.owner, q.deal_id));
    assert.equal(r.took, true, 'withdraw held the listing'); assert.equal(r.out.v?.outcome, 'withdrawn');
  });
});
