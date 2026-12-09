// منصة مقاولون — 0396 (S-A): the property deal. The owner of a LIVE, non-wanted property proposes «تم الاتفاق مع فلان» to a person who
// contacted THAT ad through the app; only the person named closes the ad. Rows are written the way the loader writes them (ETL mode:
// the publish guards stand aside) so an ad can be made to lapse by time; everything the deal does is then done through its doors, as
// the app role with a session, and what each refusal writes is read back as the owner role.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const TAG = 'q396-deal-';
const KEYS = ['owner', 'taker', 'stranger', 'other', 'gone'];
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
});

let n = 0;
/** One property of `owner`, approved and live (its licence current), written the way the loader writes it: the floor of three photos is met at commit. */
async function advert({ owner = ids.owner, title = 'شقة للبيع في حي الملقا', group = 'sale', deal = 'available' } = {}) {
  const slug = `q396-${process.pid}-${++n}`;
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
  const ad = await contacted(opts);
  const r = await propose(ids.owner, ad, threads.taker);
  assert.equal(r.outcome, 'proposed');
  return { ad, id: r.deal_id };
};

describe('0396 the vocabulary', () => {
  test('notification_type gained the four after the thirteen, in the order the apps declare them; the deal state is five words', async () => {
    const types = (await db.query('SELECT unnest(enum_range(NULL::notification_type))::text AS v')).rows.map((r) => r.v);
    // slice(13, 17), not slice(13): the four are what THIS migration added; a later value (0404 `moderation`) follows them and is
    // pinned where it is added (0015_enums.test.mjs holds the whole set and its order equal to the apps').
    assert.deepEqual(types.slice(13, 17), ['dealProposed', 'dealConfirmed', 'dealDeclined', 'propertyRated']);
    assert.equal(types[12], 'system');
    const states = (await db.query('SELECT unnest(enum_range(NULL::property_deal_state))::text AS v')).rows.map((r) => r.v);
    assert.deepEqual(states, ['proposed', 'confirmed', 'declined', 'withdrawn', 'voided']);
  });
});

describe('0396 who contacted an ad', () => {
  test('a person who contacts a live, non-wanted ad that is not theirs is recorded once; the owner reads it, nobody else does', async () => {
    const ad = await advert();
    assert.equal((await contact(ids.taker, ad)).rows[0].v, true);
    assert.equal((await contact(ids.taker, ad)).rows[0].v, true);
    const rows = (await db.query("SELECT owner_id, other_id FROM advert_contacts WHERE advert_id = $1", [ad])).rows;
    assert.deepEqual(rows, [{ owner_id: ids.owner, other_id: ids.taker }]);
    assert.equal((await asApp(ids.owner, 'SELECT count(*)::int AS n FROM advert_contacts WHERE advert_id = $1', [ad])).rows[0].n, 1);
    assert.equal((await asApp(ids.taker, 'SELECT count(*)::int AS n FROM advert_contacts WHERE advert_id = $1', [ad])).rows[0].n, 0, 'the contacting side reads nothing');
    assert.equal((await asApp(ids.stranger, 'SELECT count(*)::int AS n FROM advert_contacts WHERE advert_id = $1', [ad])).rows[0].n, 0);
  });
  // 0570 (wanted properties): a wanted ad IS recorded now: its customer agrees in the chat with the person who met it (0570's test
  // holds it). The rest record nothing, as before.
  test('the owner\'s own ad, an ad that is not live and a signed-out caller record nothing; a wanted ad is recorded (0570)', async () => {
    const own = await advert();
    assert.equal((await contact(ids.owner, own)).rows[0].v, false);
    const wanted = await advert({ group: 'wanted' });
    assert.equal((await contact(ids.taker, wanted)).rows[0].v, true);
    const paused = await advert();
    await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [paused]);
    assert.equal((await contact(ids.taker, paused)).rows[0].v, false);
    const unknown = await refusalOf(() => asApp(null, "SELECT advert_contact_note('property', $1)", [own]));
    assert.equal(unknown.code, '42501');
    assert.equal((await contact(ids.taker, '01890a5d-ac96-774b-bcce-b30209a00396')).rows[0].v, false);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM advert_contacts WHERE advert_id = ANY($1)', [[own, paused]])).rows[0].n, 0);
  });
  test('a property names only a property, a kind with no deal is refused, and the table cannot be written to by the app', async () => {
    const ad = await advert();
    assert.equal((await asApp(ids.taker, "SELECT advert_contact_note('listing', $1) AS v", [ad])).rows[0].v, false);
    const w = await refusalOf(() => asApp(ids.taker, "INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', $1, $2, $3)", [ad, ids.owner, ids.taker]));
    assert.equal(w.code, '42501');
    // 0413 widened the kinds to a listing's; a sponsored ad has no deal, so its kind is still refused.
    const c = await refusalOf(() => db.query("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('sponsoredAd', $1, $2, $3)", [ad, ids.owner, ids.taker]));
    assert.equal(c.code, '23514');
  });
});

describe('0396 the owner proposes', () => {
  test('the happy path: a deal is open and the person named is told, by value', async () => {
    const ad = await contacted({ title: 'شقة للبيع في حي الملقا' });
    const r = await propose(ids.owner, ad, threads.taker);
    assert.equal(r.outcome, 'proposed');
    assert.deepEqual(await deal(r.deal_id), { state: 'proposed', answered: false, property_title: 'شقة للبيع في حي الملقا' });
    // 0450: a tap opens the deal's chat, the pair's one thread here (deal_conversation; 0450's test holds its rule).
    assert.deepEqual(await notices(ids.taker), [{
      type: 'dealProposed', title: 'هل أخذت هذا العقار؟',
      body: 'يفيد صاحب «شقة للبيع في حي الملقا» بأنكما اتفقتما وأنك أخذت العقار. أكّد ذلك أو ارفضه من المحادثة؛ تأكيدك يُغلق الإعلان ويتيح لك تقييم صاحبه.',
      target_type: 'chat', target_id: threads.taker, opens: null, actor_id: ids.owner, by_system: false }]);
    assert.deepEqual(await notices(ids.owner), [], 'the owner is not told of their own proposal');
    assert.deepEqual(await advertRow(ad), { deal: 'available', status: 'approved' }, 'proposing closes nothing');
  });
  test('a person who never contacted THIS ad is a stranger: one answer, and nothing is written, no notice, no meter take', async () => {
    const ad = await contacted();
    const before = await meterRows();
    // the stranger has a thread with the owner, but never contacted this ad
    assert.equal((await propose(ids.owner, ad, threads.stranger)).outcome, 'unknown');
    // contacted ANOTHER ad of the owner's is not this one
    const elsewhere = await advert(); await contact(ids.other, elsewhere);
    assert.equal((await propose(ids.owner, ad, threads.other)).outcome, 'unknown');
    assert.deepEqual(await dealsOf(ad), []);
    assert.deepEqual(await notices(ids.stranger), []);
    assert.deepEqual(await notices(ids.other), []);
    assert.equal(await meterRows(), before, 'a refusal spends no take');
  });
  test('not the owner, no such ad, no such thread, a thread the owner is not in: all `unknown`', async () => {
    const ad = await contacted();
    assert.equal((await propose(ids.taker, ad, threads.taker)).outcome, 'unknown', 'the taker is not the owner');
    assert.equal((await propose(ids.stranger, ad, threads.stranger)).outcome, 'unknown');
    assert.equal((await propose(ids.owner, '01890a5d-ac96-774b-bcce-b30209a00396', threads.taker)).outcome, 'unknown');
    assert.equal((await propose(ids.owner, ad, '01890a5d-ac96-774b-bcce-b30209a00397')).outcome, 'unknown');
    assert.equal((await propose(ids.owner, ad, threads.foreign)).outcome, 'unknown', 'a thread the owner is not a party to names nobody');
    assert.deepEqual(await dealsOf(ad), []);
    assert.deepEqual(await notices(ids.taker), []);
  });
  test('THE OWNER GUARD STANDS ALONE: a stranger holding a thread with a person who DID contact the ad cannot name them — no deal, no notice, no take', async () => {
    // Every other "not the owner" case makes the owner the person to be named, who has no contact row, so the contact check answers
    // first and masks the owner check. This is the case that isolates it: the taker contacted THIS ad, and the stranger (not its owner)
    // holds a thread with the taker. Both guards must refuse it on their own (the contact check binds the caller's id too).
    const ad = await contacted();
    const before = await meterRows();
    const r = await propose(ids.stranger, ad, threads.foreign);
    assert.equal(r.outcome, 'unknown');
    assert.deepEqual(await dealsOf(ad), []);
    assert.deepEqual(await notices(ids.taker), []);
    assert.equal(await meterRows(), before, 'a refusal spent a take');
    assert.equal((await advertRow(ad)).deal, 'available');
  });
  test('a signed-out caller is refused outright', async () => {
    const ad = await contacted();
    const r = await refusalOf(() => asApp(null, 'SELECT * FROM property_deal_propose($1, $2)', [ad, threads.taker]));
    assert.equal(r.code, '42501'); assert.equal(r.constraint, 'signed_in');
  });
  // 0570 (wanted properties): a wanted ad is proposed too, its customer asking the person who met it (0570's test holds its words).
  test('a wanted ad is proposed (0570); an ad that is not live (paused, pending, closed, deleted, lapsed by time) cannot be; reserved can', async () => {
    const wanted = await advert({ group: 'wanted' });
    await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('property', $1, $2, $3)", [wanted, ids.owner, ids.taker]);
    assert.equal((await propose(ids.owner, wanted, threads.taker)).outcome, 'proposed');
    for (const [label, sql] of [['paused', 'is_active = false'], ['rejected', "status = 'rejected'"], ['closed', "deal_status = 'closed'"],
      ['deleted', 'deleted_at = now()'], ['hidden owner', 'owner_visible = false'], ['lapsed by time', "expires_at = now() - interval '1 hour'"]]) {
      const ad = await contacted();
      await inEtl(`UPDATE properties SET ${sql} WHERE id = $1`, [ad]);
      assert.equal((await propose(ids.owner, ad, threads.taker)).outcome, 'not_live', label);
      assert.deepEqual(await dealsOf(ad), [], label);
    }
    const reserved = await contacted({ deal: 'reserved' });
    assert.equal((await propose(ids.owner, reserved, threads.taker)).outcome, 'proposed', 'reserved stays in the live set (0207)');
  });
  test('a person who left the platform cannot be named; a blocked pair (either direction) is refused openly and writes nothing', async () => {
    const ad = await advert(); await contact(ids.gone, ad);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.gone]);
    assert.equal((await propose(ids.owner, ad, threads.gone)).outcome, 'taker_gone');
    await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.gone]);
    const contactedAd = await contacted();
    for (const [blocker, blocked] of [[ids.owner, ids.taker], [ids.taker, ids.owner]]) {
      // The block is the setting, not the subject: loaded, so it writes no «تم حظرك» (0467) into the inbox this reads.
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [blocker, blocked]);
      const before = await meterRows();
      assert.equal((await propose(ids.owner, contactedAd, threads.taker)).outcome, 'blocked');
      assert.deepEqual(await dealsOf(contactedAd), []);
      assert.deepEqual(await notices(ids.taker), []);
      assert.equal(await meterRows(), before, 'a blocked proposal spends no take');
      await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [blocker, blocked]);
    }
  });
  test('one proposal is open per ad: a second is refused, a withdrawn one frees the ad', async () => {
    const { ad, id } = await proposed();
    assert.equal((await propose(ids.owner, ad, threads.taker)).outcome, 'already_proposed');
    await contact(ids.other, ad);
    assert.equal((await propose(ids.owner, ad, threads.other)).outcome, 'already_proposed', 'not even to somebody else');
    assert.deepEqual(await dealsOf(ad), ['proposed']);
    assert.equal((await withdraw(ids.owner, id)).outcome, 'withdrawn');
    assert.equal((await propose(ids.owner, ad, threads.other)).outcome, 'proposed');
  });
  // 0445 (owner, 13 Nov 2026, first-hand: «if they refused allow the first one to send another request the rejection maybe a
  // mistake»). Until 0445 a «لا» barred the same owner from asking the same person about the same ad for 24 hours (declined_recently).
  test('0445: after a «لا» the owner asks the same person about the same ad again AT ONCE, the person is told again, and their «نعم» closes the ad', async () => {
    const { ad, id } = await proposed();
    assert.equal((await answer(ids.taker, id, false)).outcome, 'declined');
    await inEtl('DELETE FROM notifications WHERE account_id = $1', [ids.taker]);
    const again = await propose(ids.owner, ad, threads.taker);
    assert.equal(again.outcome, 'proposed', 'a «لا» still bars asking the same person again');
    assert.deepEqual((await notices(ids.taker)).map((x) => [x.type, x.title, x.actor_id]), [['dealProposed', 'هل أخذت هذا العقار؟', ids.owner]],
      'the person was not asked again');
    assert.deepEqual(await dealsOf(ad), ['declined', 'proposed']);
    assert.deepEqual(await answer(ids.taker, again.deal_id, true), { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.deepEqual(await advertRow(ad), { deal: 'closed', status: 'approved' });
  });
  test('0445: asking again after a «لا» is bounded by the pair\'s meter: the fourth question about one ad to one person in a day is rate_limited, writes nothing and tells nobody', async () => {
    const ad = await contacted();
    for (let i = 1; i <= 3; i++) {
      const r = await propose(ids.owner, ad, threads.taker);
      assert.equal(r.outcome, 'proposed', `question ${i}`);
      assert.equal((await answer(ids.taker, r.deal_id, false)).outcome, 'declined');
    }
    const asked = (await notices(ids.taker)).filter((x) => x.type === 'dealProposed').length;
    assert.equal(asked, 3, 'CONTROL: each of the three was told');
    assert.equal((await propose(ids.owner, ad, threads.taker)).outcome, 'rate_limited');
    assert.deepEqual(await dealsOf(ad), ['declined', 'declined', 'declined']);
    assert.equal((await notices(ids.taker)).filter((x) => x.type === 'dealProposed').length, asked, 'the fourth told the person');
    await contact(ids.other, ad);
    assert.equal((await propose(ids.owner, ad, threads.other)).outcome, 'proposed', 'CONTROL: the meter is the pair\'s, not the ad\'s');
  });
  test('the meters: three proposals a day to one person however they end; ten an hour and thirty a day for one owner; a refusal spends nothing', async () => {
    for (let i = 0; i < 3; i++) {
      const ad = await contacted();
      const r = await propose(ids.owner, ad, threads.taker);
      assert.equal(r.outcome, 'proposed');
      assert.equal((await withdraw(ids.owner, r.deal_id)).outcome, 'withdrawn');
    }
    const fourth = await contacted();
    assert.equal((await propose(ids.owner, fourth, threads.taker)).outcome, 'rate_limited');
    assert.deepEqual(await dealsOf(fourth), []);
    assert.equal((await notices(ids.taker)).filter((x) => x.type === 'dealProposed').length >= 3, true);
    // another person, same owner: the pair meter is the pair's
    await contact(ids.other, fourth);
    assert.equal((await propose(ids.owner, fourth, threads.other)).outcome, 'proposed');
    // the owner's own meter
    await inEtl(`DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')`);
    await inEtl("INSERT INTO rate_limits (scope, key, window_start, window_count, day_count) VALUES ('deal_propose', $1, now(), 10, 10)", [ids.owner]);
    const fifth = await contacted();
    assert.equal((await propose(ids.owner, fifth, threads.taker)).outcome, 'rate_limited', 'ten an hour');
    await inEtl(`DELETE FROM rate_limits WHERE scope = 'deal_propose'`);
    await inEtl("INSERT INTO rate_limits (scope, key, window_start, window_count, day_count) VALUES ('deal_propose', $1, now() - interval '2 hours', 1, 30)", [ids.owner]);
    assert.equal((await propose(ids.owner, fifth, threads.taker)).outcome, 'rate_limited', 'thirty a day');
    assert.deepEqual(await dealsOf(fifth), []);
  });
});

describe('0396 the person named answers', () => {
  test('yes closes the ad, confirms the deal and tells the owner, by value', async () => {
    const { ad, id } = await proposed({ title: 'شقة للبيع في حي الملقا' });
    const r = await answer(ids.taker, id, true);
    assert.deepEqual(r, { outcome: 'confirmed', deal_state: 'confirmed' });
    assert.deepEqual(await deal(id), { state: 'confirmed', answered: true, property_title: 'شقة للبيع في حي الملقا' });
    assert.deepEqual(await advertRow(ad), { deal: 'closed', status: 'approved' }, 'the ad is closed and not sent back for review');
    assert.deepEqual(await notices(ids.owner), [{
      type: 'dealConfirmed', title: 'تأكيد أخذ عقارك',
      body: 'أُغلق إعلان «شقة للبيع في حي الملقا» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
      target_type: 'chat', target_id: threads.taker, opens: null, actor_id: ids.taker, by_system: false }]);
    // a second answer finds it answered, and the state says how
    assert.deepEqual(await answer(ids.taker, id, true), { outcome: 'not_open', deal_state: 'confirmed' });
    assert.deepEqual(await answer(ids.taker, id, false), { outcome: 'not_open', deal_state: 'confirmed' });
    assert.equal((await notices(ids.owner)).length, 1, 'one notice per answer');
  });
  test('no leaves the ad standing and tells the owner, by value', async () => {
    const { ad, id } = await proposed({ title: 'شقة للبيع في حي الملقا' });
    assert.deepEqual(await answer(ids.taker, id, false), { outcome: 'declined', deal_state: 'declined' });
    assert.deepEqual(await advertRow(ad), { deal: 'available', status: 'approved' });
    assert.deepEqual(await notices(ids.owner), [{
      type: 'dealDeclined', title: 'لم يتم تأكيد أخذ العقار',
      body: 'رفض الطرف الآخر تأكيد أخذ «شقة للبيع في حي الملقا». لم يُغلق الإعلان.',
      target_type: 'chat', target_id: threads.taker, opens: null, actor_id: ids.taker, by_system: false }]);
  });
  test('only the person named answers: the owner, a stranger and an unknown deal all get `unknown`, and nothing moves', async () => {
    const { ad, id } = await proposed();
    for (const who of [ids.owner, ids.stranger, ids.other]) {
      assert.equal((await answer(who, id, true)).outcome, 'unknown');
    }
    assert.equal((await answer(ids.taker, '01890a5d-ac96-774b-bcce-b30209a00398', true)).outcome, 'unknown');
    assert.deepEqual(await dealsOf(ad), ['proposed']);
    assert.deepEqual(await advertRow(ad), { deal: 'available', status: 'approved' });
    assert.deepEqual(await notices(ids.owner), []);
    const nul = await refusalOf(() => asApp(ids.taker, 'SELECT * FROM property_deal_answer($1, NULL)', [id]));
    assert.equal(nul.constraint, 'answer_required');
    const out = await refusalOf(() => asApp(null, 'SELECT * FROM property_deal_answer($1, true)', [id]));
    assert.equal(out.constraint, 'signed_in');
  });
  test('a block between the two refuses the answer openly and moves nothing', async () => {
    const { ad, id } = await proposed();
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.taker, ids.owner]); // the setting (0467)
    try {
      assert.deepEqual(await answer(ids.taker, id, true), { outcome: 'blocked', deal_state: 'proposed' });
      assert.deepEqual(await dealsOf(ad), ['proposed']);
      assert.deepEqual(await advertRow(ad), { deal: 'available', status: 'approved' });
    } finally { await inEtl('DELETE FROM blocks WHERE blocker_id = $1', [ids.taker]); }
  });
  test('an ad that left the live set BY TIME (no row changed, no trigger fired) is found voided at the answer, which closes nothing', async () => {
    const { ad, id } = await proposed();
    await inEtl("UPDATE properties SET expires_at = now() - interval '1 hour' WHERE id = $1", [ad]);
    assert.deepEqual(await dealsOf(ad), ['proposed'], 'no trigger saw it');
    assert.deepEqual(await answer(ids.taker, id, true), { outcome: 'voided', deal_state: 'voided' });
    assert.deepEqual(await dealsOf(ad), ['voided'], 'and the finding is written');
    assert.deepEqual(await advertRow(ad), { deal: 'available', status: 'approved' }, 'a dead ad is not closed by an answer');
    assert.deepEqual(await notices(ids.owner), []);
    assert.deepEqual(await answer(ids.taker, id, true), { outcome: 'not_open', deal_state: 'voided' });
  });
  test('a lapsed advertising licence is the same: found voided at the answer', async () => {
    const { ad, id } = await proposed();
    await inEtl("UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date - 1 WHERE id = $1", [ad]);
    assert.equal((await answer(ids.taker, id, true)).outcome, 'voided');
  });
  test('reserved keeps the proposal open and answerable', async () => {
    const { ad, id } = await proposed();
    await inEtl("UPDATE properties SET deal_status = 'reserved' WHERE id = $1", [ad]);
    assert.deepEqual(await dealsOf(ad), ['proposed']);
    assert.equal((await answer(ids.taker, id, true)).outcome, 'confirmed');
    assert.deepEqual(await advertRow(ad), { deal: 'closed', status: 'approved' });
  });
});

describe('0396 the owner withdraws', () => {
  test('withdrawing an open proposal tells the person named with the existing system type, by value', async () => {
    const { id } = await proposed({ title: 'شقة للبيع في حي الملقا' });
    assert.deepEqual(await withdraw(ids.owner, id), { outcome: 'withdrawn', deal_state: 'withdrawn' });
    assert.deepEqual(await deal(id), { state: 'withdrawn', answered: true, property_title: 'شقة للبيع في حي الملقا' });
    const told = (await notices(ids.taker)).filter((x) => x.type === 'system');
    assert.deepEqual(told, [{ type: 'system', title: 'سحب صاحب الإعلان طلب التأكيد',
      body: 'لم يعد مطلوبًا منك تأكيد أخذ «شقة للبيع في حي الملقا».', target_type: 'chat', target_id: threads.taker, opens: null, actor_id: ids.owner, by_system: false }]);
    assert.deepEqual(await answer(ids.taker, id, true), { outcome: 'not_open', deal_state: 'withdrawn' });
  });
  test('only the owner, only while open: the person named, a stranger and a settled deal all refuse and tell nobody', async () => {
    const { id } = await proposed();
    assert.equal((await withdraw(ids.taker, id)).outcome, 'unknown');
    assert.equal((await withdraw(ids.stranger, id)).outcome, 'unknown');
    assert.equal((await withdraw(ids.owner, '01890a5d-ac96-774b-bcce-b30209a00399')).outcome, 'unknown');
    assert.equal((await answer(ids.taker, id, true)).outcome, 'confirmed');
    const told = (await notices(ids.taker)).length;
    assert.deepEqual(await withdraw(ids.owner, id), { outcome: 'not_open', deal_state: 'confirmed' });
    assert.equal((await notices(ids.taker)).length, told);
    const out = await refusalOf(() => asApp(null, 'SELECT * FROM property_deal_withdraw($1)', [id]));
    assert.equal(out.constraint, 'signed_in');
  });
});

describe('0396 the lock order: the ad\'s row first, and a door waiting for it holds nothing of the deal', () => {
  // The void trigger runs inside the UPDATE of an ad, which holds the ad's row, and then takes the DEAL's. A door that took the
  // deal's row first and then waited for the ad's would deadlock with it one race away. Sequential tests cannot see that, so
  // this holds the ad's row from another session, starts the door, waits until it is blocked on a lock, and then asks — with
  // NOWAIT, from a third session — whether the deal's row is free. It must be: the door has taken nothing of it yet.
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function probe(who, sql, params, adOf, dealOf, hold = 'SELECT id FROM properties WHERE id = $1 FOR UPDATE') {
    const holder = new pg.Client({ connectionString: OWNER_URL }); const waiter = new pg.Client({ connectionString: APP_URL });
    await holder.connect(); await waiter.connect();
    let pending;
    try {
      await holder.query('BEGIN');
      await holder.query(hold, [adOf]);
      await waiter.query('BEGIN');
      await waiter.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
      pending = waiter.query(sql, params); pending.catch(() => {});
      let blocked = false;
      for (let i = 0; i < 100 && !blocked; i++) {
        blocked = (await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [waiter.processID])).rowCount > 0;
        if (!blocked) await sleep(50);
      }
      assert.ok(blocked, 'the door did not wait for the ad\'s row: it does not take it');
      if (dealOf) {
        await db.query('BEGIN');
        try { await db.query('SELECT id FROM property_deals WHERE id = $1 FOR UPDATE NOWAIT', [dealOf]); }
        catch (e) { assert.fail(`the door holds the deal's row while it waits for the ad's (${e.code})`); }
        finally { await db.query('ROLLBACK'); }
      }
      await holder.query('COMMIT');
      const out = await pending; await waiter.query('COMMIT');
      return out.rows[0];
    } finally {
      await holder.query('ROLLBACK').catch(() => {}); await waiter.query('ROLLBACK').catch(() => {});
      await holder.end(); await waiter.end();
    }
  }
  test('answer: waits for the ad\'s row, with the deal\'s row free', async () => {
    const { ad, id } = await proposed();
    const r = await probe(ids.taker, 'SELECT outcome FROM property_deal_answer($1, true)', [id], ad, id);
    assert.equal(r.outcome, 'confirmed');
  });
  test('withdraw: waits for the ad\'s row, with the deal\'s row free', async () => {
    const { ad, id } = await proposed();
    const r = await probe(ids.owner, 'SELECT outcome FROM property_deal_withdraw($1)', [id], ad, id);
    assert.equal(r.outcome, 'withdrawn');
  });
  test('propose: waits for the ad\'s row and decides on what the other session committed — an owner pausing the ad at the same moment', async () => {
    // The holder UPDATEs the ad (not a FOR UPDATE select): that holds the row without blocking the deal insert's foreign-key
    // share lock, so a door that did NOT lock the ad first would not wait at all, read the ad as live, and make a proposal on a
    // paused ad. Locked first, it waits, then reads the committed pause and refuses.
    const ad = await contacted();
    const r = await probe(ids.owner, 'SELECT outcome FROM property_deal_propose($1, $2)', [ad, threads.taker], ad, null,
      'UPDATE properties SET is_active = false WHERE id = $1');
    assert.equal(r.outcome, 'not_live');
    assert.deepEqual(await dealsOf(ad), []);
  });
  test('propose: with nothing in its way it waits for nothing and proposes (the control of the probe above)', async () => {
    const ad = await contacted();
    const r = await probe(ids.owner, 'SELECT outcome FROM property_deal_propose($1, $2)', [ad, threads.taker], ad, null);
    assert.equal(r.outcome, 'proposed');
  });
  test('the control: the ad\'s owner, changing the ad while a taker answers, voids or confirms — never both, and never a deadlock', async () => {
    const { ad, id } = await proposed();
    const owner = new pg.Client({ connectionString: OWNER_URL }); await owner.connect();
    try {
      const settle = await Promise.allSettled([
        asApp(ids.taker, 'SELECT outcome FROM property_deal_answer($1, true)', [id]),
        (async () => { await owner.query('BEGIN'); await owner.query("SELECT set_config('app.role','etl',true)"); await owner.query('UPDATE properties SET is_active = false WHERE id = $1', [ad]); await owner.query('COMMIT'); })(),
      ]);
      assert.deepEqual(settle.map((x) => x.status), ['fulfilled', 'fulfilled'], JSON.stringify(settle.map((x) => x.reason?.message)));
      const state = (await deal(id)).state;
      assert.ok(['confirmed', 'voided'].includes(state), state);
    } finally { await owner.end(); }
  });
});

describe('0396 a party who leaves or is suspended (the account marks, not a hand-set column)', () => {
  // `accounts.deleted_at` and `suspended_at` fire trg_owner_visibility, which switches the owner's adverts off the boards by
  // `owner_visible` — a row change, so the void trigger sees it. These go through the real marks, so a restatement of
  // account_delete / account_suspend that stopped hiding the ads would turn them red.
  const LEAVES = [['deleted', 'deleted_at = now()', 'deleted_at = NULL'], ['suspended', 'suspended_at = now(), suspended_until = NULL', 'suspended_at = NULL, suspended_until = NULL']];
  for (const [label, set, undo] of LEAVES) {
    // The mark is written in ETL mode (the account guards stand aside), and in ETL mode a void tells nobody (0434: `NOT
    // app_is_etl()`). The same void outside ETL mode tells the person named: 0434's test, through account_delete itself.
    test(`the OWNER ${label} after the proposal: it is voided at once; written in ETL mode, nobody is told; the person named's answer finds it not open`, async () => {
      const { id } = await proposed();
      const told = [(await notices(ids.owner)).length, (await notices(ids.taker)).length];
      await inEtl(`UPDATE accounts SET ${set} WHERE id = $1`, [ids.owner]);
      try {
        assert.equal((await deal(id)).state, 'voided');
        assert.deepEqual([(await notices(ids.owner)).length, (await notices(ids.taker)).length], told, 'a void in ETL mode wrote a notice');
        assert.deepEqual(await answer(ids.taker, id, true), { outcome: 'not_open', deal_state: 'voided' });
      } finally { await inEtl(`UPDATE accounts SET ${undo} WHERE id = $1`, [ids.owner]); }
    });
    // A MARK of the person named, in ETL mode: it voids nothing, because nothing on the ad changed. A deletion through account_delete
    // (the app's door) does void it, and tells the owner: 0435's test. A suspension voids nothing on either path: it ends.
    test(`the PERSON NAMED ${label} by a mark after the proposal: nothing voids it, and the owner can still withdraw it, so the ad is never stuck with an open proposal`, async () => {
      const { ad, id } = await proposed();
      await inEtl(`UPDATE accounts SET ${set} WHERE id = $1`, [ids.taker]);
      try {
        assert.equal((await deal(id)).state, 'proposed', 'a mark of the person named voided the proposal: the ad is still live');
        assert.deepEqual(await withdraw(ids.owner, id), { outcome: 'withdrawn', deal_state: 'withdrawn' });
        assert.deepEqual(await dealsOf(ad), ['withdrawn']);
      } finally { await inEtl(`UPDATE accounts SET ${undo} WHERE id = $1`, [ids.taker]); }
    });
  }
});

// 0434 changed what a void tells: 0396 told nobody; now the person named is told, once, by the system (that file's own test reads
// every arm of it). Here each cause is read for both inboxes: the owner hears nothing, the person named exactly one notice.
describe('0396 the void: an ad that leaves the live set by a row change voids its open proposal, and tells the person named (0434)', () => {
  const CAUSES = [
    ['closed by the owner (G9)', "deal_status = 'closed'"],
    ['paused', 'is_active = false'],
    ['rejected', "status = 'rejected'"],
    ['sent back for review', "status = 'pending'"],
    ['deleted', 'deleted_at = now()'],
    ['its owner suspended or deleted (owner_visible)', 'owner_visible = false'],
  ];
  for (const [label, set] of CAUSES) {
    test(label, async () => {
      const { ad, id } = await proposed();
      const told = [(await notices(ids.owner)).length, (await notices(ids.taker)).length];
      await db.query(`UPDATE properties SET ${set} WHERE id = $1`, [ad]);
      assert.deepEqual(await deal(id), { state: 'voided', answered: true, property_title: (await deal(id)).property_title });
      assert.deepEqual([(await notices(ids.owner)).length, (await notices(ids.taker)).length], [told[0], told[1] + 1],
        'a void tells the person named once and the owner nothing (0434)');
      assert.deepEqual((await notices(ids.taker)).at(-1), {
        type: 'system', title: 'أُلغي طلب التأكيد',
        body: 'لم يعد مطلوبًا منك تأكيد أخذ «شقة للبيع في حي الملقا»، لأن الإعلان لم يعد معروضًا.',
        target_type: 'chat', target_id: threads.taker, opens: null, actor_id: null, by_system: true,
      });
      assert.equal((await answer(ids.taker, id, true)).deal_state, 'voided');
    });
  }
  test('the trigger fires on the TRANSITION out and not on an update of an ad already out: its WHEN reads OLD and NEW, and a proposal planted on a paused ad is left alone by an update', async () => {
    const def = (await db.query("SELECT pg_get_triggerdef(oid) AS d FROM pg_trigger WHERE tgname = 'properties_void_deals'")).rows[0].d;
    assert.match(def, /AFTER UPDATE ON/i);
    for (const col of ['status', 'is_active', 'owner_visible', 'deleted_at', 'deal_status']) {
      assert.match(def, new RegExp(`old\\.${col}\\b`, 'i'), `the WHEN does not read OLD.${col}`);
      assert.match(def, new RegExp(`new\\.${col}\\b`, 'i'), `the WHEN does not read NEW.${col}`);
    }
    // Behaviour: no door can leave a proposal on an ad that is out by its columns, so the case is planted.
    const ad = await advert();
    await inEtl('UPDATE properties SET is_active = false WHERE id = $1', [ad]);
    const id = (await inEtl("INSERT INTO property_deals (property_id, owner_id, taker_id, property_title) VALUES ($1, $2, $3, 'مزروعة') RETURNING id", [ad, ids.owner, ids.taker])).rows[0].id;
    await inEtl('UPDATE properties SET price = price + 1 WHERE id = $1', [ad]);
    assert.equal((await deal(id)).state, 'proposed', 'the trigger ran on an update of an ad that was already out');
  });
  test('an edit of the ad\'s content sends it back to review (the publish guard) and so voids the proposal', async () => {
    const { ad, id } = await proposed();
    await db.query("UPDATE properties SET title = 'عنوان جديد للشقة' WHERE id = $1", [ad]);
    assert.equal((await advertRow(ad)).status, 'pending');
    assert.equal((await deal(id)).state, 'voided');
  });
  test('an update that keeps the ad live (reserved) voids nothing; an update to an ad already out leaves a settled deal as it was', async () => {
    const { ad, id } = await proposed();
    await db.query("UPDATE properties SET deal_status = 'reserved' WHERE id = $1", [ad]);
    assert.equal((await deal(id)).state, 'proposed');
    await withdraw(ids.owner, id);
    await db.query("UPDATE properties SET is_active = false WHERE id = $1", [ad]);
    assert.equal((await deal(id)).state, 'withdrawn');
    const { ad: ad2, id: id2 } = await proposed();
    await answer(ids.taker, id2, true);
    await db.query("UPDATE properties SET deleted_at = now() WHERE id = $1", [ad2]);
    assert.equal((await deal(id2)).state, 'confirmed', 'a confirmed deal is final');
  });
});

describe('0396 the table says what the doors say', () => {
  test('one OPEN deal per ad (0401 dropped the one-confirmed index: a reopened ad is confirmed again), and answered_at is null exactly while proposed', async () => {
    const { ad, id } = await proposed();
    const dup = await refusalOf(() => db.query("INSERT INTO property_deals (property_id, owner_id, taker_id, property_title) VALUES ($1,$2,$3,'x')", [ad, ids.owner, ids.other]));
    assert.equal(dup.constraint, 'property_deals_one_open');
    await answer(ids.taker, id, true);
    // 0401: a second CONFIRMED row for the ad is storable (the ad was reopened and sold again); 0396 had refused it by an index.
    const two = await refusalOf(() => db.query("INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, answered_at) VALUES ($1,$2,$3,'x','confirmed',now())", [ad, ids.owner, ids.other]));
    assert.equal(two.code, null, 'the confirmed deals of one ad accumulate');
    const open = await refusalOf(() => db.query("INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state) VALUES ($1,$2,$3,'x','declined')", [ad, ids.owner, ids.other]));
    assert.equal(open.constraint, 'property_deals_check1');
    const self = await refusalOf(() => db.query("INSERT INTO property_deals (property_id, owner_id, taker_id, property_title) VALUES ($1,$2,$2,'x')", [ad, ids.owner]));
    assert.equal(self.code, '23514');
  });
  test('the app writes a deal only through the doors; the parties read theirs and nobody else reads any; the reporting role reads none', async () => {
    const { ad, id } = await proposed();
    for (const sql of ["INSERT INTO property_deals (property_id, owner_id, taker_id, property_title) VALUES ($1, $2, $3, 'x')",
      "UPDATE property_deals SET state = 'confirmed', answered_at = now() WHERE property_id = $1 AND owner_id = $2 AND taker_id = $3",
      'DELETE FROM property_deals WHERE property_id = $1 AND owner_id = $2 AND taker_id = $3']) {
      const r = await refusalOf(() => asApp(ids.owner, sql, [ad, ids.owner, ids.taker]));
      assert.equal(r.code, '42501', sql);
    }
    assert.equal((await asApp(ids.owner, 'SELECT count(*)::int AS n FROM property_deals WHERE id = $1', [id])).rows[0].n, 1);
    assert.equal((await asApp(ids.taker, 'SELECT count(*)::int AS n FROM property_deals WHERE id = $1', [id])).rows[0].n, 1);
    assert.equal((await asApp(ids.stranger, 'SELECT count(*)::int AS n FROM property_deals WHERE id = $1', [id])).rows[0].n, 0);
    assert.equal((await asApp(null, 'SELECT count(*)::int AS n FROM property_deals WHERE id = $1', [id])).rows[0].n, 0);
    const roRead = await refusalOf(() => ro.query('SELECT count(*) FROM property_deals'));
    assert.equal(roRead.code, '42501');
    const trigger = await refusalOf(() => asApp(ids.owner, 'SELECT trg_properties_void_deals()'));
    assert.equal(trigger.code, '42501', 'the trigger function is nobody\'s to call');
  });
});
