// منصة مقاولون — 0449 + 0450 (the owner, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of
// the notfcation , fo example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat»;
// «every notifcation should redirect to the exact location»): every notice about a deal names the chat the deal is in.
//
//   V  the word: notification_target ends in 'chat' (0449), which is that one statement and its comments.
//   R  the rule: deal_conversation answers what core's dealThreadSql answers, and both what the fixture says, on pairs where each
//      rank's wrong pick exists: a chat about THIS advert over an OLDER general one; another advert's chat (or the same id of another
//      kind) is not this one's; a project chat counts as general over an OLDER advert chat; with neither, the OLDEST of any kind; a
//      tie on the moment, the lower id; no chat at all, NULL; the pair in either order.
//   I  in the inbox, every write made the way production makes it (the doors as the app role with a session; a void by a plain row
//      change of the ad, not in ETL mode; the sync at COMMIT through core's door): each notice names the deal's chat — the chat about
//      THIS advert though the proposal was sent from the pair's general chat — and its receiver is a party of it; K1 reads it so.
//   F  the fallback: a deal planted with no chat of the pair (no door makes one; a seed or a hand can) keeps EXACTLY the old target
//      at each door that can meet it: an answer the advert, a withdrawal, a void and a reply the chats page.
//   W  and the proposal's, which no planted deal reaches: the pair's only chat deleted while the door waits at the person named's
//      row (0440's lock), the overlap seen in pg_locks; the question then opens the chats page, as before.
//   M  the file: each writer is its last migration's statement with counted changes (0301's method, file against file), written
//      here apart from the migration; the installed texts are the last migration's; the file holds these statements and nothing
//      else; grants and settings as installed; the comments as installed but for the three that named the old target, whose clause
//      alone changed; deal_conversation an invoker of the owner's that nobody else may execute.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { dealThreadSql } from '../../core/src/chat.ts';
import { myNotifications } from '../../core/src/notifications.ts';
import { setPropertyFlags } from '../../core/src/property-write.ts';
import { setAvailability } from '../../core/src/listing-write.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by their names, not their numbers: a migration renumbered to make room keeps its test.
const WORD = FILES.find((f) => f.endsWith('_a_notice_can_name_a_chat.sql'));
const FILE = FILES.find((f) => f.endsWith('_a_deal_notice_opens_the_chat_of_its_deal.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q450-${process.pid}-`;
let db, app, city, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one; `work` gets the client (the marks land at its COMMIT). */
const inApp = async (who, work) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const out = await work(app); await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asApp = (who, sql, params = []) => inApp(who, (c) => c.query(sql, params));

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM listing_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM account_ratings WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(WORD, 'the word\'s migration is not in the migrations directory under its name');
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
// The pair's meter (three proposals a day) is not what any test here is about.
beforeEach(async () => { await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')"); });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
  [`${TAG}${++n}`, name])).rows[0].id;
/** A live property of `owner` (0396's way: three photos, approved, licence current). */
async function property(owner, title) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q450-${process.pid}-${++n}`, title, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
/** A live goods listing of `owner` (0413's way: one photo, approved). */
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, `q450-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q450-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** An open project of `customer` (0437's way). */
const request = async (customer, details) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [customer, `q450-${process.pid}-${++n}`, details])).rows[0].id;
const MAKE = { property, listing };
/** `who` contacts the advert as J2 by advert does: the advert's own chat, then the contact. */
const chat = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  if (kind === 'property' || kind === 'listing') assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
/** The pair's general chat, opened by `a` (J2 by account). */
const general = async (a, b) => (await asApp(a, 'SELECT conversation_open($1, $2, NULL) AS id', [b, ''])).rows[0].id;
/** A project's chat, opened by `a` with the project's customer `b` (J2 with a requestId). */
const project = async (a, b, req) => (await asApp(a, 'SELECT conversation_open($1, $2, $3) AS id', [b, '', req])).rows[0].id;
const propose = async (board, owner, ad, thread) => (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
const answer = async (board, who, deal, yes) => (await asApp(who, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [deal, yes])).rows[0].outcome;
const withdraw = async (board, who, deal) => (await asApp(who, `SELECT outcome FROM ${board}_deal_withdraw($1)`, [deal])).rows[0].outcome;
const rate = async (board, who, deal) => (await asApp(who, `SELECT outcome, review_id FROM ${board}_review_write($1, 4, 'تعامل جيد')`, [deal])).rows[0];
const reply = async (board, who, review) => (await asApp(who, `SELECT outcome FROM ${board}_review_reply($1, 'شكرًا لك')`, [review])).rows[0].outcome;
const NOTICE = 'type::text AS type, title, target_type::text AS target_type, target_id, opens::text AS opens, actor_id, by_system';
const inbox = async (who) => (await db.query(`SELECT ${NOTICE} FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
/** The notice a tap on which opens `chat`. */
const opensChat = (type, title, chat, actor) => ({ type, title, target_type: 'chat', target_id: chat, opens: null, actor_id: actor, by_system: actor === null });
const conversation = async (kind, a, b, ad) => (await db.query('SELECT deal_conversation($1, $2, $3, $4) AS id', [a, b, kind, ad])).rows[0].id;
/** Core's rule, as the chat strip, the deal banner and «عقاراتي» run it, over the same rows. */
const coreConversation = async (kind, a, b, ad) => (await db.query(
  `SELECT ${dealThreadSql('LEAST($1::uuid, $2::uuid)', 'GREATEST($1::uuid, $2::uuid)', kind, '$3::uuid')} AS id`, [a, b, ad])).rows[0].id;

// =====================================================================================================================================
describe('V the word', () => {
  test('notification_target ends in chat, once, after the six content kinds', async () => {
    const targets = (await db.query('SELECT unnest(enum_range(NULL::notification_target))::text AS v')).rows.map((r) => r.v);
    assert.deepEqual(targets, ['worker', 'good', 'request', 'sponsoredAd', 'property', 'listing', 'chat']);
  });
  test('the word\'s file is that one statement and its comments', () => {
    const code = readFileSync(join(MIGRATIONS, WORD), 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n').trim();
    assert.equal(code, "ALTER TYPE notification_target ADD VALUE 'chat';");
  });
});

// =====================================================================================================================================
describe('R the rule: deal_conversation is core\'s dealThreadSql, and both are the fixture\'s answer', () => {
  let A, B, C, D, E, F, P1, P2, L1, R1, w = {};
  before(async () => {
    A = await mk('ناشر'); B = await mk('باسم'); C = await mk('جميل'); D = await mk('داود'); E = await mk('عماد'); F = await mk('فهد');
    P1 = await property(A, 'شقة القاعدة'); P2 = await property(A, 'شقة أخرى'); L1 = await listing(A, 'أسمنت القاعدة');
    R1 = await request(A, 'ترميم واجهة مبنى');
    // A-B: the general chat FIRST (the older), then the chat about P1.
    w.bGeneral = await general(B, A);
    w.bP1 = await chat('property', P1, A, B);
    // A-C: a chat about L1 FIRST (the older, not general), then the project's chat.
    w.cL1 = await chat('listing', L1, A, C);
    w.cProject = await project(C, A, R1);
    // A-D: two advert chats about other adverts, L1's FIRST.
    w.dL1 = await chat('listing', L1, A, D);
    w.dP2 = await chat('property', P2, A, D);
    // A-E: a general and a project chat in ONE transaction, so one moment: the general first, so the lower id.
    [w.eGeneral, w.eProject] = await inApp(E, async (c) => [
      (await c.query('SELECT conversation_open($1, $2, NULL) AS id', [A, ''])).rows[0].id,
      (await c.query('SELECT conversation_open($1, $2, $3) AS id', [A, '', R1])).rows[0].id]);
  });

  test('the fixture is what it says: the older chat is older, the tie is one moment, the lower id is the first opened', async () => {
    const at = async (id) => (await db.query('SELECT created_at FROM conversations WHERE id = $1', [id])).rows[0].created_at.getTime();
    assert.ok(await at(w.bGeneral) < await at(w.bP1), 'A-B: the general chat is not the older');
    assert.ok(await at(w.cL1) < await at(w.cProject), 'A-C: the advert chat is not the older');
    assert.ok(await at(w.dL1) < await at(w.dP2), 'A-D: L1\'s chat is not the older');
    assert.equal(await at(w.eGeneral), await at(w.eProject), 'A-E: not one moment');
    assert.ok(w.eGeneral < w.eProject, 'A-E: the general chat does not have the lower id');
  });
  for (const [label, kind, otherKey, adKey, wrongKey, rightKey] of [
    ['a chat about THIS advert beats an older general chat', 'property', 'B', 'P1', 'bGeneral', 'bP1'],
    ['another advert\'s chat is not this one\'s: the general chat', 'property', 'B', 'P2', 'bP1', 'bGeneral'],
    ['the same id under another kind is not this advert: the general chat', 'listing', 'B', 'P1', 'bP1', 'bGeneral'],
    ['a project chat counts as general, over an older chat about another advert', 'property', 'C', 'P1', 'cL1', 'cProject'],
    ['with no chat about it and none general, the oldest chat of any kind', 'property', 'D', 'P1', 'dP2', 'dL1'],
    ['one moment: the lower id', 'property', 'E', 'P1', 'eProject', 'eGeneral'],
  ]) {
    test(label, async () => {
      const other = { B, C, D, E }[otherKey], ad = { P1, P2 }[adKey];
      assert.notEqual(w[wrongKey], w[rightKey], 'CONTROL: the wrong pick exists and is another chat');
      assert.equal(await conversation(kind, A, other, ad), w[rightKey]);
      assert.equal(await coreConversation(kind, A, other, ad), w[rightKey], 'core\'s dealThreadSql says otherwise');
      assert.equal(await conversation(kind, other, A, ad), w[rightKey], 'the pair in the other order');
    });
  }
  test('a pair with no chat at all: NULL, from both', async () => {
    assert.equal(await conversation('property', A, F, P1), null);
    assert.equal(await coreConversation('property', A, F, P1), null);
  });
});

// =====================================================================================================================================
for (const board of ['property', 'listing']) {
  const AD = board === 'property' ? 'عقار' : 'سلعة';
  const TITLES = board === 'property'
    ? { proposed: 'هل أخذت هذا العقار؟', confirmed: 'تأكيد أخذ عقارك', declined: 'لم يتم تأكيد أخذ العقار' }
    : { proposed: 'هل أخذت هذه السلعة؟', confirmed: 'تأكيد أخذ سلعتك', declined: 'لم يتم تأكيد أخذ السلعة' };
  describe(`I in the inbox: a ${board}'s every deal notice names the deal's chat, and its receiver is a party of it`, () => {
    let X, Y, Z, ad, g, tY, tZ, parties = 0;
    before(async () => {
      X = await mk('ناشر'); Y = await mk('يوسف'); Z = await mk('زياد');
      ad = await MAKE[board](X, `${AD} في الملقا`);
      // The pair's general chat FIRST, then each contact's chat about the advert.
      g = await general(Y, X);
      tY = await chat(board, ad, X, Y);
      tZ = await chat(board, ad, X, Z);
    });
    /** `who`'s inbox, after holding each chat it names to exist and to have `who` as one of its two people. */
    const told = async (who) => {
      const { rows } = await db.query(
        `SELECT n.id, c.id IS NOT NULL AS found, n.account_id IN (c.party_low, c.party_high) AS party
           FROM notifications n LEFT JOIN conversations c ON c.id = n.target_id
          WHERE n.account_id = $1 AND n.target_type = 'chat'`, [who]);
      assert.deepEqual(rows.filter((r) => !r.found || !r.party), [], 'a notice names a chat its receiver is not in, or none');
      parties += rows.length;
      return inbox(who);
    };
    const flags = (ad_, patch) => inApp(X, (c) => (board === 'property' ? setPropertyFlags : setAvailability)(
      { query: async (sql, params = []) => ({ rows: (await c.query(sql, [...params])).rows }) }, ad_, patch));

    test('proposed from the pair\'s GENERAL chat, the question opens the chat about THIS advert, where the strip is', async () => {
      await clear([X, Y, Z]);
      const p = await propose(board, X, ad, g);
      assert.equal(p.outcome, 'proposed');
      assert.deepEqual(await told(Y), [opensChat('dealProposed', TITLES.proposed, tY, X)]);
      assert.deepEqual(await told(X), [], 'the publisher is not told of their own proposal');
      // K1, as the app reads it: the chat and its id, untouched.
      const k1 = await inApp(Y, (c) => myNotifications({ query: async (sql, params = []) => ({ rows: (await c.query(sql, [...params])).rows }) }, {}));
      assert.deepEqual(k1.items.map((x) => [x.type, x.targetType, x.targetId]), [['dealProposed', 'chat', tY]]);
      assert.equal(await withdraw(board, X, p.deal_id), 'withdrawn');
    });

    test('a «لا», then a «نعم»: the publisher\'s two notices open the deal\'s chat; the close and the reopen tell each contact in ITS chat', async () => {
      await clear([X, Y, Z]);
      const first = await propose(board, X, ad, tY);
      assert.equal(await answer(board, Y, first.deal_id, false), 'declined');
      assert.deepEqual(await told(X), [opensChat('dealDeclined', TITLES.declined, tY, Y)]);
      await clear([X, Y, Z]);
      await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
      const second = await propose(board, X, ad, tY);
      assert.equal(await answer(board, Y, second.deal_id, true), 'confirmed');
      assert.deepEqual(await told(X), [opensChat('dealConfirmed', TITLES.confirmed, tY, Y)]);
      assert.deepEqual(await told(Z), [opensChat('system', 'تم إغلاق الإعلان', tZ, null)], 'the close: the chat it closed');
      // The rating and its reply: the rater's notice opened the chat of the deal rated, whose strip draws no reply; since 0460 it
      // opens the rating itself, the reply under it, on the publisher's ratings page (`ratingGiven` with the rating's id).
      const r = await rate(board, Y, second.deal_id);
      assert.equal(r.outcome, 'written');
      await clear([X, Y, Z]);
      assert.equal(await reply(board, X, r.review_id), 'replied');
      assert.deepEqual(await told(Y), [{ type: 'newComment', title: 'رد على تقييمك', target_type: null, target_id: r.review_id,
        opens: 'ratingGiven', actor_id: X, by_system: false }]);
      // Back on sale through the owner's door: both contacts are told, each in their own chat.
      await clear([X, Y, Z]);
      assert.equal((await flags(ad, { dealStatus: 'available' })).outcome, 'saved');
      assert.deepEqual(await told(Y), [opensChat('system', 'أُعيد فتح الإعلان', tY, null)]);
      assert.deepEqual(await told(Z), [opensChat('system', 'أُعيد فتح الإعلان', tZ, null)]);
    });

    test('a withdrawal, and a void when the advert leaves the board, each open that advert\'s chat', async () => {
      const ad2 = await MAKE[board](X, `${AD} ثان`), t2 = await chat(board, ad2, X, Y);
      const ad3 = await MAKE[board](X, `${AD} ثالث`), t3 = await chat(board, ad3, X, Y);
      await clear([X, Y, Z]);
      const p2 = await propose(board, X, ad2, t2);
      await clear([Y]);
      assert.equal(await withdraw(board, X, p2.deal_id), 'withdrawn');
      assert.deepEqual(await told(Y), [opensChat('system', 'سحب صاحب الإعلان طلب التأكيد', t2, X)]);
      const p3 = await propose(board, X, ad3, t3);
      assert.equal(p3.outcome, 'proposed');
      await clear([Y]);
      // A plain row change as the owner role, NOT in ETL mode (in ETL mode a void tells nobody: 0434's own arm).
      await db.query(`UPDATE ${board === 'property' ? 'properties' : 'listings'} SET is_active = false WHERE id = $1`, [ad3]);
      assert.deepEqual(await told(Y), [opensChat('system', 'أُلغي طلب التأكيد', t3, null)]);
    });

    test('CONTROL: the party check above read every chat notice of this section', () => {
      // Eight: the reply's notice was the ninth until 0460 sent it to the rating.
      assert.ok(parties >= 8, `only ${parties} chat notices were held to their chat`);
    });
  });
}

// =====================================================================================================================================
for (const board of ['property', 'listing']) {
  const table = board === 'property' ? 'properties' : 'listings';
  describe(`F the fallback: a ${board} deal whose pair has no chat keeps exactly the old target`, () => {
    let X, W;
    before(async () => { X = await mk('ناشر'); W = await mk('وليد'); });
    /** A deal no door would make: planted, its pair with no chat (a seed's or a hand's). */
    const planted = async (ad, state = 'proposed') => (await inEtl(
      `INSERT INTO ${board}_deals (${board}_id, owner_id, taker_id, ${board}_title, state, answered_at)
       VALUES ($1, $2, $3, 'مزروعة', $4::property_deal_state, CASE WHEN $5::boolean THEN now() END) RETURNING id`,
      [ad, X, W, state, state !== 'proposed'])).rows[0].id;
    const advertOf = { property: 'property', listing: 'listing' }[board];

    test('CONTROL: the pair has no chat, so the rule answers NULL', async () => {
      const ad = await MAKE[board](X, 'بلا محادثة');
      assert.equal((await db.query('SELECT count(*)::int AS n FROM conversations WHERE party_low = LEAST($1::uuid, $2::uuid) AND party_high = GREATEST($1::uuid, $2::uuid)', [X, W])).rows[0].n, 0);
      assert.equal(await conversation(board, X, W, ad), null);
    });
    test('the answers: the advert, as before', async () => {
      const yes = await MAKE[board](X, 'نعم بلا محادثة'), no = await MAKE[board](X, 'لا بلا محادثة');
      const dYes = await planted(yes), dNo = await planted(no);
      await clear([X, W]);
      assert.equal(await answer(board, W, dNo, false), 'declined');
      assert.equal(await answer(board, W, dYes, true), 'confirmed');
      const told = (await inbox(X)).map((x) => [x.type, x.target_type, x.target_id, x.opens]);
      assert.deepEqual(told, [['dealDeclined', advertOf, no, null], ['dealConfirmed', advertOf, yes, null]]);
    });
    test('the withdrawal and the void: the chats page, as before', async () => {
      const a1 = await MAKE[board](X, 'سحب بلا محادثة'), a2 = await MAKE[board](X, 'إلغاء بلا محادثة');
      const d1 = await planted(a1); await planted(a2);
      await clear([X, W]);
      assert.equal(await withdraw(board, X, d1), 'withdrawn');
      await db.query(`UPDATE ${table} SET is_active = false WHERE id = $1`, [a2]);
      assert.deepEqual((await inbox(W)).map((x) => [x.title, x.target_type, x.target_id, x.opens]),
        [['سحب صاحب الإعلان طلب التأكيد', null, null, 'myChats'], ['أُلغي طلب التأكيد', null, null, 'myChats']]);
    });
    test('the reply to a rating: the rating itself, chat or none (0460; it was the chats page here)', async () => {
      const ad = await MAKE[board](X, 'تقييم بلا محادثة');
      const d = await planted(ad, 'confirmed');
      const r = await rate(board, W, d);
      assert.equal(r.outcome, 'written');
      await clear([X, W]);
      assert.equal(await reply(board, X, r.review_id), 'replied');
      assert.deepEqual((await inbox(W)).map((x) => [x.type, x.target_type, x.target_id, x.opens]), [['newComment', null, r.review_id, 'ratingGiven']]);
    });
  });
}

// =====================================================================================================================================
// THE PROPOSAL'S FALLBACK, reached the one way it can be. A proposal is made from a chat of the pair, so its own read always finds
// one, unless that chat is gone between the door's read of it and the notice: here a repair (ETL mode) deletes the pair's only chat
// while the door waits at the person named's account row (0440's lock, held FOR NO KEY UPDATE as a deletion holds it). The overlap
// is MADE and PROVEN (0440's method): the door is seen queued on `accounts` before the chat goes.
const settle = (promise, ms = 10000) => Promise.race([promise.then((r) => ({ ok: true, row: r.rows?.[0] ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
  sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
const queuedOn = async (pid) => (await db.query(
  `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
for (const board of ['property', 'listing']) {
  describe(`W a ${board} proposal whose pair's only chat goes while it waits keeps the chats page`, () => {
    test('the door waits at the person named\'s row, the chat is deleted, and the question opens the chats page, as before', async () => {
      const X = await mk('ناشر'), W = await mk('وائل');
      const ad = await MAKE[board](X, 'المحادثة تختفي');
      const g = await general(W, X);
      assert.equal((await asApp(W, 'SELECT advert_contact_note($1, $2) AS v', [board, ad])).rows[0].v, true);
      const holder = await connect(OWNER_URL), publisher = await connect(APP_URL);
      let end;
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [W]);
        await publisher.query('BEGIN');
        await publisher.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [X]);
        const pid = (await publisher.query('SELECT pg_backend_pid() AS p')).rows[0].p;
        // AS A QUERY OBJECT, so the suite's null probe (test/null-probe-hook.mjs) passes it through. The probe runs the door with
        // one argument NULL before the real call, on this connection: `listing_deal_propose(NULL, g)` reads the chat and then
        // waits at the same row, so the waiter seen below was the PROBE, and the real call read the chat only after it was gone.
        const proposing = settle(publisher.query({ text: `SELECT outcome FROM ${board}_deal_propose($1, $2)`, values: [ad, g] }));
        assert.equal(await waitBlocked(pid), true, 'the proposal did not wait: the window is not open');
        assert.deepEqual(await queuedOn(pid), ['accounts'], 'the proposal waited somewhere other than at the person named\'s row');
        await holder.query("SELECT set_config('app.role','etl',true)");
        await holder.query('DELETE FROM conversations WHERE id = $1', [g]);
        await holder.query('COMMIT');
        end = await proposing;
        await publisher.query('COMMIT');
      } finally {
        for (const c of [holder, publisher]) { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}); }
      }
      assert.deepEqual(end, { ok: true, row: { outcome: 'proposed' } });
      assert.equal(await conversation(board, X, W, ad), null, 'CONTROL: the pair has no chat left');
      assert.deepEqual((await inbox(W)).map((x) => [x.type, x.target_type, x.target_id, x.opens]), [['dealProposed', null, null, 'myChats']]);
    });
  });
}

// =====================================================================================================================================
describe('M the file: each writer is its last migration\'s statement with counted changes, and the file says nothing else', () => {
  // ---- the extraction (0445's) ------------------------------------------------------------------------------------------------------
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
  /** The literal of the last `COMMENT ON FUNCTION <sig> IS '…';` in `files`, its quotes undone. */
  const lastComment = (sig, files) => {
    let found = null;
    for (const f of files) {
      const sql = readFileSync(join(MIGRATIONS, f), 'utf8');
      for (let at = sql.indexOf(`COMMENT ON FUNCTION ${sig} IS`); at >= 0; at = sql.indexOf(`COMMENT ON FUNCTION ${sig} IS`, at + 1)) {
        let i = sql.indexOf("'", at), text = '';
        for (;;) {
          let j = i + 1;
          for (;;) { const q = sql.indexOf("'", j); if (sql[q + 1] === "'") { j = q + 2; } else { text += sql.slice(i + 1, q).replaceAll("''", "'"); i = q; break; } }
          const rest = /^\s*/.exec(sql.slice(i + 1))[0];
          if (sql[i + 1 + rest.length] === "'" && rest.includes('\n')) { i = i + 1 + rest.length; continue; }
          break;
        }
        found = { file: f, text };
      }
    }
    return found;
  };

  // ---- the changes, written here apart from the migration -----------------------------------------------------------------------
  const NOTE = (whose) => `-- 0450: the tap opens the chat ${whose} (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.`;
  const READ = (whose, args) => `  ${NOTE(whose)}\n  v_chat := deal_conversation(${args});\n`;
  const OLD_COLS = 'INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)';
  const NEW_COLS = 'INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)';
  const PLACE_OR_CHAT = (indent, place) => `${indent}CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,\n`
    + `${indent}CASE WHEN v_chat IS NULL THEN '${place}'::notification_place END, `;
  const DEAL = 'this deal is shown in';
  const WRITERS = [
    ...['property', 'listing'].map((k) => ({
      // `installed`: 0556 (goods PT1c-b) gave the goods door a third argument; `sig` stays the spelling this file's COMMENTs found.
      name: `${k}_deal_propose`, sig: `${k}_deal_propose(uuid, uuid)`, installed: k === 'listing' ? 'listing_deal_propose(uuid, uuid, numeric)' : undefined, door: true,
      swaps: [['taker uuid; v_title text;', 'taker uuid; v_title text; v_chat uuid;', 1],
        [`  ${OLD_COLS}\n  VALUES (taker, 'dealProposed',`, `${READ(DEAL, `me, taker, '${k}', p_${k}`)}  ${NEW_COLS}\n  VALUES (taker, 'dealProposed',`, 1],
        ["          'myChats', me, false);", `${PLACE_OR_CHAT('          ', 'myChats')}me, false);`, 1]],
    })),
    ...[['property', 'd property_deals%ROWTYPE; v_property uuid;'], ['listing', 'v_listing uuid; v_taker uuid;']].map(([k, decl]) => ({
      name: `${k}_deal_withdraw`, sig: `${k}_deal_withdraw(uuid)`, door: true,
      swaps: [[decl, `${decl} v_chat uuid;`, 1],
        [`  ${OLD_COLS}\n  VALUES (d.taker_id, 'system',`, `${READ(DEAL, `d.owner_id, d.taker_id, '${k}', d.${k}_id`)}  ${NEW_COLS}\n  VALUES (d.taker_id, 'system',`, 1],
        ["          'myChats', me, false);", `${PLACE_OR_CHAT('          ', 'myChats')}me, false);`, 1]],
    })),
    ...[['property', 'v_property uuid; v_owner uuid;'], ['listing', 'v_listing uuid; v_owner uuid;']].map(([k, decl]) => ({
      name: `${k}_deal_answer`, sig: `${k}_deal_answer(uuid, boolean)`, door: true,
      swaps: [[decl, `${decl} v_chat uuid;`, 1],
        ['  IF p_accept THEN\n', `${READ(DEAL, `d.owner_id, d.taker_id, '${k}', d.${k}_id`)}  IF p_accept THEN\n`, 1],
        [`            '${k}', d.${k}_id, me, false);`,
          `            CASE WHEN v_chat IS NULL THEN '${k}' ELSE 'chat' END::notification_target, coalesce(v_chat, d.${k}_id), me, false);`, 2]],
    })),
    ...[['property', 'properties'], ['listing', 'listings']].map(([k, plural]) => ({
      name: `trg_${plural}_void_deals`, sig: `trg_${plural}_void_deals()`, door: false,
      swaps: [['BEGIN\n  WITH voided AS (', `BEGIN\n  ${NOTE('each deal is shown in')}\n  WITH voided AS (`, 1],
        [`    RETURNING taker_id, ${k}_title\n`, `    RETURNING taker_id, ${k}_title, deal_conversation(owner_id, taker_id, '${k}', ${k}_id) AS chat\n`, 1],
        ['  INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n',
          '  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)\n', 1],
        ["         'myChats', true\n", "         CASE WHEN v.chat IS NOT NULL THEN 'chat'::notification_target END, v.chat,\n"
          + "         CASE WHEN v.chat IS NULL THEN 'myChats'::notification_place END, true\n", 1]],
    })),
    ...[['property', 'v_text text; v_name text;'], ['listing', 'v_name text; v_rater uuid;']].map(([k, decl]) => ({
      name: `${k}_review_reply`, sig: `${k}_review_reply(uuid, text)`, door: true,
      swaps: [[decl, `${decl} v_chat uuid;`, 1],
        [`  ${OLD_COLS}\n  VALUES (r.rater_id, 'newComment',`,
          `${READ('the deal rated is shown in', `r.subject_id, r.rater_id, '${k}', r.${k}_id`)}  ${NEW_COLS}\n  VALUES (r.rater_id, 'newComment',`, 1],
        ["          'myChats', me, false);", `${PLACE_OR_CHAT('          ', 'myChats')}me, false);`, 1]],
    })),
    { name: 'advert_chats_sync', sig: 'advert_chats_sync(text, uuid, boolean)', door: false,
      swaps: [['    RETURNING x.party_low, x.party_high, x.project_summary, w.now_as\n', '    RETURNING x.id, x.party_low, x.party_high, x.project_summary, w.now_as\n', 1],
        ['    INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n',
          '    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)\n', 1],
        ["           CASE WHEN t.now_as IS NULL THEN 'myChats' ELSE 'myClosedChats' END::notification_place,\n",
          '           -- 0450: the chat it changed, closed or open again (until 0450 the chats page, on «مغلقة» for a close).\n'
          + "           'chat'::notification_target, t.id,\n", 1],
        ['                   ch.party_low, ch.party_high, ch.now_as,\n', '                   ch.id, ch.party_low, ch.party_high, ch.now_as,\n', 1]] },
  ];
  // The three function comments that named the old target, and the clause each changes.
  const COMMENTS = {
    'trg_properties_void_deals()': ['one system notice by the system that opens myChats;', "one system notice by the system that opens the deal's chat (0450; myChats when the pair has none);"],
    'trg_listings_void_deals()': ['one system notice by the system that opens myChats;', "one system notice by the system that opens the deal's chat (0450; myChats when the pair has none);"],
    'advert_chats_sync(text, uuid, boolean)': ['«تم إغلاق …» opening myClosedChats, «أُعيد فتح …» opening myChats.', '«تم إغلاق …» and «أُعيد فتح …», each opening the chat it changed (0450).'],
  };

  test('CONTROL: eleven writers, thirty-eight counted changes', () => {
    assert.equal(WRITERS.length, 11);
    assert.equal(WRITERS.reduce((sum, w) => sum + w.swaps.reduce((s, [, , k]) => s + k, 0), 0), 38);
  });
  for (const w of WRITERS) {
    test(`${w.name}: the migration's body is the last one's with its counted changes; the database holds this file's`, async () => {
      const earlier = lastDefinition(w.name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `no earlier definition of ${w.name}`);
      let want = earlier.body;
      for (const [from, to, count] of w.swaps) {
        assert.equal(occurrences(want, from), count, `${w.name}: ${JSON.stringify(from.slice(0, 70))} is not in ${earlier.file}'s body ${count} time(s)`);
        want = want.split(from).join(to);
      }
      const mine = bodies(FILE, w.name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], want, `${FILE} is not ${earlier.file}'s body with the counted changes: the restatement changed something else`);
      assert.equal(occurrences(mine[0], "'chat'::notification_target"), w.name === 'advert_chats_sync' ? 1 : w.name.endsWith('_answer') ? 0 : 1);
      const last = lastDefinition(w.name, FILES);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [w.name]);
      assert.equal(rows.length, 1, `exactly one ${w.name} is installed`);
      assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
    });
  }

  test('the file defines deal_conversation and the eleven, in that order, each with its grant, then the three comments', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]),
      ['deal_conversation', ...WRITERS.map((w) => w.name)]);
    const top = sql.replace(/AS \$\$[\s\S]*?\$\$;/g, 'AS <body>;');
    const want = ['CREATE FUNCTION', 'COMMENT', 'REVOKE'];
    for (const w of WRITERS) want.push('CREATE OR REPLACE FUNCTION', 'REVOKE', ...(w.door ? ['GRANT'] : []));
    want.push('COMMENT', 'COMMENT', 'COMMENT');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]), want);
  });

  test('grants and settings as installed: definers of the owner, search_path = public; the eight doors the app\'s alone, the three nobody\'s', async () => {
    for (const w of WRITERS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [w.installed ?? w.sig]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', app: w.door, worker: false, ro: false, public: false }, w.name);
    }
  });

  test('the comments: as the last migration before this left them, but for the three that named the old target, whose clause alone changed', async () => {
    const earlierFiles = FILES.filter((f) => f < FILE);
    for (const w of WRITERS) {
      const was = lastComment(w.sig, earlierFiles);
      assert.ok(was, `${w.sig}: no comment before ${FILE}`);
      const { rows: [r] } = await db.query("SELECT obj_description($1::regprocedure, 'pg_proc') AS c", [w.installed ?? w.sig]);
      // A later migration that restates a comment owns it from then, and its own test holds it (0568, goods B10 the wanted half:
      // the propose, answer and reply doors say what they do for a wanted post). The installed one is then that migration's.
      const later = [w.sig, w.installed].filter(Boolean).map((sig) => lastComment(sig, FILES)).filter((c) => c && c.file > FILE)
        .sort((x, y) => (x.file < y.file ? -1 : 1)).at(-1);
      if (later) { assert.equal(r.c, later.text, `${w.sig}: the comment is not as ${later.file} left it`); continue; }
      const swap = COMMENTS[w.sig];
      if (!swap) { assert.equal(r.c, was.text, `${w.sig}: the comment is not as ${was.file} left it`); continue; }
      assert.equal(occurrences(was.text, swap[0]), 1, `${w.sig}: the clause is not in ${was.file}'s comment once`);
      assert.equal(r.c, was.text.replace(swap[0], swap[1]), `${w.sig}: the comment changed more than its clause`);
      assert.equal(lastComment(w.sig, FILES)?.file, FILE, `${w.sig}: this file does not restate it`);
    }
    assert.equal(Object.keys(COMMENTS).filter((s) => WRITERS.some((w) => w.sig === s)).length, 3);
  });

  test('deal_conversation: an invoker of the owner\'s, STABLE, search_path = public, commented, and nobody else may execute it', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol, l.lanname AS lang,
              p.prorettype::regtype::text AS returns, has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              has_function_privilege('public', p.oid, 'EXECUTE') AS public, obj_description(p.oid, 'pg_proc') LIKE '0450: %' AS commented
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = 'deal_conversation(uuid,uuid,text,uuid)'::regprocedure`);
    assert.deepEqual(r, { definer: false, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 's', lang: 'sql', returns: 'uuid',
      app: false, worker: false, ro: false, public: false, commented: true });
    await assert.rejects(asApp(await mk('غريب'), "SELECT deal_conversation(gen_random_uuid(), gen_random_uuid(), 'property', gen_random_uuid())"), { code: '42501' });
  });
});
