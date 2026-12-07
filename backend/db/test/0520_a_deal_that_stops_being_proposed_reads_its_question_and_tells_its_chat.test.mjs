// منصة مقاولون — 0520 (the owner's walk, 22 Nov 2026, answered 25 Nov: «4-ffix it» F45, «6-fix it» F59): a deal that stops being
// proposed reads the question it asked, and tells the chat it is shown in. For both families, a property ad's deal and a goods listing's.
//
//   L  the link: the proposal's own notice is the one the deal holds (`proposal_notice_id`), named before either row is written.
//   R  every way a deal stops being proposed reads THAT notice, in the same transaction, as the receiver reads it (K1's `read`, K2's
//      count): a «نعم», a «لا», a withdrawal, a void by a row change of the ad, a void the answer door finds for an ad gone by time, the
//      publisher's account leaving, and a void in ETL mode (a state, not news). The people the proposal did not ask, the notices of
//      the other kinds, the publisher's own notices and every other proposal's notice stay as they were.
//   N  the narrow one: two proposals open at once to one person, answered one at a time; another person's proposal; a deal that holds
//      no notice (one from before 0520); a deal that names another person's notice; a notice already read.
//   D  no deadlock: the mark takes the notice's row SKIP LOCKED, so a transaction that ends two proposals to one person never waits for a
//      notice another transaction holds (a person marking their inbox read holds the second while the first transaction holds the first).
//   W  the wake: the chat a deal is shown in (the chat about THIS advert, not the pair's general one) is told {"t":"deal","conv"} at
//      COMMIT, never before and never for a rolled-back transaction, for each way a deal and its rating move (a rating's stars and words, its reply, its takedown, its deleted row), and for nothing else:
//      not for a column that is not its state, not in ETL mode, not for a pair with no chat.
//   B  the backfill: its statements, run over deals of the shape the doors made before 0520, link each to its one notice and read the
//      notice of each deal that is no longer proposed; a deal with two candidate notices, or a notice from another person, is left.
//   M  the file: each propose door is 0454's statement with counted changes (0301's method), written here apart from the migration; the
//      installed texts are the file's; the file replaces and creates exactly the functions named here; the triggers are exactly the four
//      named, on their events; nobody but the app may execute a door, and nobody at all a trigger's function or the wake.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myNotifications, unreadBadge } from '../../core/src/notifications.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_deal_that_stops_being_proposed_reads_its_question_and_tells_its_chat.sql'));
const LAST_BEFORE = FILES.find((f) => f.endsWith('_a_notice_quotes_a_title_cut_at_a_word.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q520-${process.pid}-`;
let db, app, listener, city, n = 0;
const heard = [];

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
const asQueryer = (c) => ({ query: async (sql, params = []) => ({ rows: (await c.query(sql, [...params])).rows }) });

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
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM account_ratings WHERE account_id IN (${mine})`,
      `DELETE FROM account_delete_codes WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  // The hub's own channel, as the API's listener hears it: every payload is kept, and each test reads the ones it caused.
  listener = await connect(OWNER_URL);
  listener.on('notification', (m) => { if (m.channel === 'realtime') heard.push(m.payload); });
  await listener.query('LISTEN realtime');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await listener?.end(); } });
// The pair's meter (three proposals a day) is not what any test here is about.
beforeEach(async () => { await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')"); });

// ---- fixtures (0450's way) ---------------------------------------------------------------------------------------------------------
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
       RETURNING id`, [owner, `q520-${process.pid}-${++n}`, title, city])).rows[0].id;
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
      [owner, `q520-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q520-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const MAKE = { property, listing };
const TABLE = { property: 'properties', listing: 'listings' };
/** `who` contacts the advert as J2 by advert does: the advert's own chat, then the contact. */
const chat = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
/** The pair's general chat, opened by `a` (J2 by account). */
const general = async (a, b) => (await asApp(a, 'SELECT conversation_open($1, $2, NULL) AS id', [b, ''])).rows[0].id;
const propose = async (board, owner, ad, thread) => (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
const answer = async (board, who, deal, yes) => (await asApp(who, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [deal, yes])).rows[0].outcome;
const withdraw = async (board, who, deal) => (await asApp(who, `SELECT outcome FROM ${board}_deal_withdraw($1)`, [deal])).rows[0].outcome;
const rate = async (board, who, deal) => (await asApp(who, `SELECT outcome, review_id FROM ${board}_review_write($1, 4, 'تعامل جيد')`, [deal])).rows[0];
const reply = async (board, who, review) => (await asApp(who, `SELECT outcome FROM ${board}_review_reply($1, 'شكرًا لك')`, [review])).rows[0].outcome;
const dealRow = async (board, id) => (await db.query(`SELECT state::text AS state, proposal_notice_id FROM ${board}_deals WHERE id = $1`, [id])).rows[0];
/** The receiver's own notices of one type, as the table holds them. */
const noticesOf = async (who, type) => (await db.query(
  'SELECT id, read FROM notifications WHERE account_id = $1 AND type = $2::notification_type ORDER BY id', [who, type])).rows;
/** K1, as the app reads the inbox, then each row's `read` by id. */
const k1 = (who) => inApp(who, (c) => myNotifications(asQueryer(c), {}));
const badge = (who) => inApp(who, (c) => unreadBadge(asQueryer(c)));
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
/** The deal wakes heard since `heard` was last emptied, as the hub reads them (`t` and `conv`), after the notification has had its moment. */
const wakes = async () => { await sleep(150); return heard.filter((p) => JSON.parse(p).t === 'deal').map((p) => JSON.parse(p)); };
/** Empties what was heard, once the wakes already on their way have been heard too: a notification reaches this client after the query that sent it returned. */
const quiet = async () => { await sleep(150); heard.length = 0; };

// =====================================================================================================================================
for (const board of ['property', 'listing']) {
  const AD = board === 'property' ? 'عقار' : 'سلعة';
  const ADVERT = board === 'property' ? 'property' : 'listing';
  describe(`a ${board} deal`, () => {
    let X, Y, Z, V, ad, g, tY, tZ;
    before(async () => {
      X = await mk('ناشر'); Y = await mk('يوسف'); Z = await mk('زياد'); V = await mk('وليد');
      ad = await MAKE[board](X, `${AD} في الملقا`);
      // The pair's general chat FIRST, then each contact's chat about the advert: a wake names the chat the deal is shown in.
      g = await general(Y, X);
      tY = await chat(board, ad, X, Y);
      tZ = await chat(board, ad, X, Z);
    });
    // Each test starts from the same ground, so a test that failed half way leaves nothing to the next (a mutant must be killed by
    // the test that aims at it, not by the wreck it leaves): no deals of the publisher's, every ad of theirs on sale and live again.
    beforeEach(async () => {
      await inEtl(`DELETE FROM ${board}_deals WHERE owner_id = $1`, [X]);
      await inEtl(`UPDATE ${TABLE[board]} SET is_active = true, deal_status = 'available', expires_at = now() + interval '30 days' WHERE owner_id = $1`, [X]);
      await inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [[X, Y, Z]]);
    });

    // ----------------------------------------------------------------------------------------------------------------------------
    describe('L the link', () => {
      test('the notice the proposal wrote is the notice the deal holds, unread, the person named\'s', async () => {
        await clear([X, Y, Z]);
        const p = await propose(board, X, ad, g);
        assert.equal(p.outcome, 'proposed');
        const notice = await noticesOf(Y, 'dealProposed');
        assert.equal(notice.length, 1);
        assert.equal(notice[0].read, false);
        assert.equal((await dealRow(board, p.deal_id)).proposal_notice_id, notice[0].id, 'the deal does not hold that notice');
        assert.equal(await withdraw(board, X, p.deal_id), 'withdrawn');
      });
    });

    // ----------------------------------------------------------------------------------------------------------------------------
    describe('R each way a deal stops being proposed reads its question', () => {
      /** A fresh proposal to Y: the deal and its notice. */
      const open = async (theAd = ad, thread = tY) => {
        const p = await propose(board, X, theAd, thread);
        assert.equal(p.outcome, 'proposed');
        const row = await dealRow(board, p.deal_id);
        const notice = (await db.query('SELECT read, account_id FROM notifications WHERE id = $1', [row.proposal_notice_id])).rows[0];
        assert.deepEqual(notice, { read: false, account_id: Y }, 'CONTROL: the question is unread, in Y\'s inbox, before the deal moves');
        return { deal: p.deal_id, notice: row.proposal_notice_id };
      };
      const isRead = async (id) => (await db.query('SELECT read FROM notifications WHERE id = $1', [id])).rows[0].read;

      test('«نعم»: the question is read, and the publisher\'s own notice of it is still unread', async () => {
        await clear([X, Y, Z]);
        const o = await open();
        assert.equal(await answer(board, Y, o.deal, true), 'confirmed');
        assert.equal(await isRead(o.notice), true, 'the question is still asking after «نعم»');
        assert.deepEqual((await noticesOf(X, 'dealConfirmed')).map((r) => r.read), [false], 'the publisher\'s notice must stay unread: they have not seen it');
        // Back on sale through the owner's door for the next tests (the ad was closed by the answer).
        await inEtl(`UPDATE ${TABLE[board]} SET deal_status = 'available' WHERE id = $1`, [ad]);
        await inEtl(`DELETE FROM ${board}_deals WHERE id = $1`, [o.deal]);
      });

      test('«لا»: the question is read, the publisher\'s notice of the refusal is not', async () => {
        await clear([X, Y, Z]);
        const o = await open();
        assert.equal(await answer(board, Y, o.deal, false), 'declined');
        assert.equal(await isRead(o.notice), true);
        assert.deepEqual((await noticesOf(X, 'dealDeclined')).map((r) => r.read), [false]);
      });

      test('a withdrawal reads it too; the person named\'s notice of the withdrawal is the one that is new, so unread', async () => {
        await clear([X, Y, Z]);
        const o = await open();
        assert.equal(await withdraw(board, X, o.deal), 'withdrawn');
        assert.equal(await isRead(o.notice), true);
        assert.deepEqual((await noticesOf(Y, 'system')).map((r) => r.read), [false], 'the withdrawal\'s own notice reads as new');
      });

      test('a void by a row change of the ad (it leaves the board) reads it', async () => {
        await clear([X, Y, Z]);
        const o = await open();
        await db.query(`UPDATE ${TABLE[board]} SET is_active = false WHERE id = $1`, [ad]);
        assert.equal((await dealRow(board, o.deal)).state, 'voided');
        assert.equal(await isRead(o.notice), true);
        await inEtl(`UPDATE ${TABLE[board]} SET is_active = true WHERE id = $1`, [ad]);
      });

      test('a void the answer door finds for an ad gone BY TIME (no row changed, no trigger saw it) reads it', async () => {
        await clear([X, Y, Z]);
        const ad2 = await MAKE[board](X, `${AD} ينتهي بالوقت`), t2 = await chat(board, ad2, X, Y);
        const o = await open(ad2, t2);
        await inEtl(`UPDATE ${TABLE[board]} SET expires_at = now() - interval '1 hour' WHERE id = $1`, [ad2]);
        assert.equal((await dealRow(board, o.deal)).state, 'proposed', 'CONTROL: nothing voided it yet');
        assert.equal(await isRead(o.notice), false, 'CONTROL: so the question still asks');
        assert.equal(await answer(board, Y, o.deal, true), 'voided');
        assert.equal(await isRead(o.notice), true);
      });

      test('the publisher\'s account leaving voids the proposal and reads its question', async () => {
        const P = await mk('ناشر يغادر'), Q = await mk('قارئ');
        const ad3 = await MAKE[board](P, `${AD} لمن يغادر`), t3 = await chat(board, ad3, P, Q);
        const p = await propose(board, P, ad3, t3);
        assert.equal(p.outcome, 'proposed');
        const held = (await dealRow(board, p.deal_id)).proposal_notice_id;
        assert.equal(await isRead(held), false, 'CONTROL');
        await db.query('BEGIN');
        try {
          await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [P]);
          await db.query('SELECT account_delete($1)', [P]);
          await db.query('COMMIT');
        } catch (e) { await db.query('ROLLBACK'); throw e; }
        assert.equal((await dealRow(board, p.deal_id)).state, 'voided');
        assert.equal(await isRead(held), true);
      });

      test('in ETL mode a void still reads the question (a state, not news), and wakes nobody', async () => {
        await clear([X, Y, Z]);
        const o = await open();
        await quiet();
        await inEtl(`UPDATE ${TABLE[board]} SET is_active = false WHERE id = $1`, [ad]);
        assert.equal((await dealRow(board, o.deal)).state, 'voided');
        assert.equal(await isRead(o.notice), true);
        assert.deepEqual(await wakes(), [], 'a loader\'s change is history: the chat is not told');
        await inEtl(`UPDATE ${TABLE[board]} SET is_active = true WHERE id = $1`, [ad]);
      });

      test('the receiver\'s own reads: K1 draws it read, and the badge counts one less', async () => {
        await clear([X, Y, Z]);
        const o = await open();
        const before = await badge(Y);
        assert.equal(before.count, 1);
        assert.deepEqual((await k1(Y)).items.filter((i) => i.id === o.notice).map((i) => i.read), [false]);
        assert.equal(await answer(board, Y, o.deal, false), 'declined');
        assert.deepEqual((await k1(Y)).items.filter((i) => i.id === o.notice).map((i) => i.read), [true], 'K1 still draws it unread');
        assert.equal((await badge(Y)).count, 0, 'the bell still counts it');
      });
    });

    // ----------------------------------------------------------------------------------------------------------------------------
    describe('N the narrow one: only the notice of THIS deal is read', () => {
      const isRead = async (id) => (await db.query('SELECT read FROM notifications WHERE id = $1', [id])).rows[0].read;
      test('two proposals open to one person, on two ads: answering one reads one', async () => {
        await clear([X, Y, Z]);
        const ad2 = await MAKE[board](X, `${AD} آخر`), t2 = await chat(board, ad2, X, Y);
        const p1 = await propose(board, X, ad, tY), p2 = await propose(board, X, ad2, t2);
        assert.deepEqual([p1.outcome, p2.outcome], ['proposed', 'proposed']);
        const n1 = (await dealRow(board, p1.deal_id)).proposal_notice_id, n2 = (await dealRow(board, p2.deal_id)).proposal_notice_id;
        assert.notEqual(n1, n2, 'CONTROL: two proposals, two notices');
        assert.equal(await answer(board, Y, p1.deal_id, false), 'declined');
        assert.deepEqual([await isRead(n1), await isRead(n2)], [true, false], 'the other proposal\'s question was read too, or this one was not');
        assert.equal((await badge(Y)).count, 1);
        assert.equal(await withdraw(board, X, p2.deal_id), 'withdrawn');
        assert.deepEqual([await isRead(n1), await isRead(n2)], [true, true]);
      });

      test('another person\'s proposal for the same ad\'s publisher stays unread when this one is answered', async () => {
        await clear([X, Y, Z]);
        const ad2 = await MAKE[board](X, `${AD} لزياد`), t2 = await chat(board, ad2, X, Z);
        const py = await propose(board, X, ad, tY), pz = await propose(board, X, ad2, t2);
        assert.deepEqual([py.outcome, pz.outcome], ['proposed', 'proposed']);
        const ny = (await dealRow(board, py.deal_id)).proposal_notice_id, nz = (await dealRow(board, pz.deal_id)).proposal_notice_id;
        assert.equal(await answer(board, Y, py.deal_id, false), 'declined');
        assert.deepEqual([await isRead(ny), await isRead(nz)], [true, false]);
        assert.equal(await withdraw(board, X, pz.deal_id), 'withdrawn');
      });

      test('«لا», then a second «تم الاتفاق» to the same person: the second question is unread, the first stays read', async () => {
        await clear([X, Y, Z]);
        const first = await propose(board, X, ad, tY);
        const n1 = (await dealRow(board, first.deal_id)).proposal_notice_id;
        assert.equal(await answer(board, Y, first.deal_id, false), 'declined');
        const second = await propose(board, X, ad, tY);
        assert.equal(second.outcome, 'proposed');
        const n2 = (await dealRow(board, second.deal_id)).proposal_notice_id;
        assert.notEqual(n1, n2);
        assert.deepEqual([await isRead(n1), await isRead(n2)], [true, false], 'the new question must ask');
        assert.equal(await withdraw(board, X, second.deal_id), 'withdrawn');
      });

      test('a deal that holds no notice (from before 0520) reads nothing when it ends: no notice of its person\'s is guessed', async () => {
        await clear([X, Y, Z]);
        const ad2 = await MAKE[board](X, `${AD} قديم`), t2 = await chat(board, ad2, X, Y);
        const p1 = await propose(board, X, ad, tY), old = await propose(board, X, ad2, t2);
        const n1 = (await dealRow(board, p1.deal_id)).proposal_notice_id, nOld = (await dealRow(board, old.deal_id)).proposal_notice_id;
        await inEtl(`UPDATE ${board}_deals SET proposal_notice_id = NULL WHERE id = $1`, [old.deal_id]);
        assert.equal(await answer(board, Y, old.deal_id, false), 'declined');
        assert.deepEqual([await isRead(n1), await isRead(nOld)], [false, false], 'a notice was read that no deal held');
        assert.equal(await withdraw(board, X, p1.deal_id), 'withdrawn');
      });

      test('a deal that names ANOTHER person\'s notice reads none of theirs: the mark is bound to the person named', async () => {
        await clear([X, Y, Z]);
        const pz = await propose(board, X, ad, tZ);
        const nz = (await dealRow(board, pz.deal_id)).proposal_notice_id;
        assert.equal(await withdraw(board, X, pz.deal_id), 'withdrawn');
        await inEtl('UPDATE notifications SET read = false WHERE id = $1', [nz]);
        // A deal to Y whose notice id is Z's (a hand's mistake, a bad backfill): it must not reach into Z's inbox.
        const py = await propose(board, X, ad, tY);
        await inEtl(`UPDATE ${board}_deals SET proposal_notice_id = $2 WHERE id = $1`, [py.deal_id, nz]);
        assert.equal(await answer(board, Y, py.deal_id, false), 'declined');
        assert.equal(await isRead(nz), false, 'a notice of another person was read');
      });

      test('a deal that is already over reads nothing when its state is written again: the mark is the moment it LEAVES proposed', async () => {
        await clear([X, Y, Z]);
        const p = await propose(board, X, ad, tY);
        const nn = (await dealRow(board, p.deal_id)).proposal_notice_id;
        assert.equal(await answer(board, Y, p.deal_id, false), 'declined');
        assert.equal(await isRead(nn), true, 'CONTROL: read when it left proposed');
        // Planted, as no door would: the question asks again, then the finished deal's state is written once more.
        await inEtl('UPDATE notifications SET read = false WHERE id = $1', [nn]);
        await inEtl(`UPDATE ${board}_deals SET state = 'voided' WHERE id = $1`, [p.deal_id]);
        assert.equal((await dealRow(board, p.deal_id)).state, 'voided', 'CONTROL: the write happened');
        assert.equal(await isRead(nn), false, 'a deal that had already left proposed read a notice again');
      });

      test('a question already read stays read, the move is not an error, and its row is not written again (no lock, no new version)', async () => {
        await clear([X, Y, Z]);
        const p = await propose(board, X, ad, tY);
        const nn = (await dealRow(board, p.deal_id)).proposal_notice_id;
        await asApp(Y, 'SELECT notification_mark_read($1)', [nn]);
        assert.equal(await isRead(nn), true);
        const version = async () => (await db.query('SELECT xmin::text AS v FROM notifications WHERE id = $1', [nn])).rows[0].v;
        const before = await version();
        assert.equal(await answer(board, Y, p.deal_id, false), 'declined');
        assert.equal(await isRead(nn), true);
        assert.equal(await version(), before, 'a notice already read was written again by the deal moving');
      });
    });

    // ----------------------------------------------------------------------------------------------------------------------------
    describe('D no deadlock: the mark never waits for a notice another transaction holds', () => {
      const isRead = async (id) => (await db.query('SELECT read FROM notifications WHERE id = $1', [id])).rows[0].read;
      /** Two proposals open to Y, on two ads of X: their deals and their notices (ordered as the ids are, which is the order they were written). */
      const twoOpen = async () => {
        await clear([X, Y, Z]);
        const ad2 = await MAKE[board](X, `${AD} ثان`), t2 = await chat(board, ad2, X, Y);
        const p1 = await propose(board, X, ad, tY), p2 = await propose(board, X, ad2, t2);
        assert.deepEqual([p1.outcome, p2.outcome], ['proposed', 'proposed']);
        return { d1: p1.deal_id, d2: p2.deal_id, n1: (await dealRow(board, p1.deal_id)).proposal_notice_id, n2: (await dealRow(board, p2.deal_id)).proposal_notice_id };
      };
      /** Y's own transaction, open, holding one notice's row: a mark of that notice, not yet committed (what notification_mark_read does first). */
      const holding = async (notice) => {
        const t = await connect(APP_URL);
        await t.query('BEGIN');
        await t.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [Y]);
        await t.query('SELECT notification_mark_read($1)', [notice]);
        return t;
      };
      /** X's transaction: ends the first proposal (which marks its notice and holds it), then the second, while Y holds the second's notice. */
      const endsBoth = async (o, second) => {
        await app.query('BEGIN');
        await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [X]);
        assert.equal((await app.query(`SELECT outcome FROM ${board}_deal_withdraw($1)`, [o.d1])).rows[0].outcome, 'withdrawn');
        return Promise.race([
          app.query(`SELECT outcome FROM ${board}_deal_withdraw($1)`, [second]).then((r) => r.rows[0].outcome),
          sleep(2500).then(() => 'WAITING'),
        ]);
      };

      /** However the test ended: Y lets go of its row (so a statement of X's that was waiting for it can finish), and X's transaction is
       *  never left open: the app role's idle-in-transaction timeout (30 s) would end the shared connection, and the tests after this one with it. */
      const letGo = async (y) => {
        await y.query('ROLLBACK').catch(() => {});
        await app.query('ROLLBACK').catch(() => {});
        await y.end();
      };

      test('the second ending does not wait for the notice Y holds, and the notice is read when Y commits', async () => {
        const o = await twoOpen();
        const y = await holding(o.n2);
        try {
          const outcome = await endsBoth(o, o.d2);
          assert.equal(outcome, 'withdrawn', 'the deal\'s ending waited for a notice another transaction held: a deadlock waits to happen');
          assert.equal(await isRead(o.n1), false, 'CONTROL: nothing is visible before X commits (X\'s mark of the first notice is its own, uncommitted)');
          // Y now marks everything read, which needs the first notice X holds: it waits for X, and X no longer waits for Y.
          const all = y.query('SELECT notifications_mark_all_read() AS n');
          await app.query('COMMIT');
          await all; await y.query('COMMIT');
          assert.deepEqual([await isRead(o.n1), await isRead(o.n2)], [true, true], 'a notice was left unread');
        } finally { await letGo(y); }
      });

      test('a notice skipped because its holder rolls back stays unread, as one never told would: the holder is the only one who could mark it', async () => {
        const o = await twoOpen();
        const y = await holding(o.n2);
        try {
          assert.equal(await endsBoth(o, o.d2), 'withdrawn', 'the deal\'s ending waited for a notice another transaction held');
          await app.query('COMMIT');
          await y.query('ROLLBACK');
          assert.deepEqual([await isRead(o.n1), await isRead(o.n2)], [true, false]);
        } finally { await letGo(y); }
      });
    });

    // ----------------------------------------------------------------------------------------------------------------------------
    describe('W the wake: the chat the deal is shown in hears that it moved, at COMMIT', () => {
      const conv = (id) => ({ t: 'deal', conv: id });

      test('a proposal, an answer, a withdrawal and a void each tell the chat ABOUT THIS ADVERT, once, and not the pair\'s general chat', async () => {
        await clear([X, Y, Z]);
        await quiet();
        const p = await propose(board, X, ad, g);
        assert.deepEqual(await wakes(), [conv(tY)], 'the proposal (sent from the general chat) told another chat than the deal\'s');
        await quiet();
        assert.equal(await answer(board, Y, p.deal_id, false), 'declined');
        assert.deepEqual(await wakes(), [conv(tY)], 'the answer');
        await quiet();
        const p2 = await propose(board, X, ad, g);
        await quiet();
        assert.equal(await withdraw(board, X, p2.deal_id), 'withdrawn');
        assert.deepEqual(await wakes(), [conv(tY)], 'the withdrawal');
        const p3 = await propose(board, X, ad, g);
        await quiet();
        try {
          await db.query(`UPDATE ${TABLE[board]} SET is_active = false WHERE id = $1`, [ad]);
          assert.deepEqual(await wakes(), [conv(tY)], 'the void');
        } finally { await inEtl(`UPDATE ${TABLE[board]} SET is_active = true WHERE id = $1`, [ad]); }
        assert.equal((await dealRow(board, p3.deal_id)).state, 'voided');
      });

      test('a «نعم», then the rating, its reply: each tells the chat', async () => {
        await clear([X, Y, Z]);
        const ad2 = await MAKE[board](X, `${AD} يُقيَّم`), t2 = await chat(board, ad2, X, Y);
        const p = await propose(board, X, ad2, t2);
        await quiet();
        assert.equal(await answer(board, Y, p.deal_id, true), 'confirmed');
        assert.deepEqual(await wakes(), [conv(t2)], 'the «نعم»');
        await quiet();
        const r = await rate(board, Y, p.deal_id);
        assert.equal(r.outcome, 'written');
        assert.deepEqual(await wakes(), [conv(t2)], 'the rating');
        await quiet();
        assert.equal(await reply(board, X, r.review_id), 'replied');
        assert.deepEqual(await wakes(), [conv(t2)], 'the reply');
      });

      test('a rating whose stars or words change, and a rating row deleted, each tell the chat; a column that is none of them does not', async () => {
        await clear([X, Y, Z]);
        const ad2 = await MAKE[board](X, `${AD} يتغير تقييمه`), t2 = await chat(board, ad2, X, Y);
        const p = await propose(board, X, ad2, t2);
        assert.equal(await answer(board, Y, p.deal_id, true), 'confirmed');
        const r = await rate(board, Y, p.deal_id);
        assert.equal(r.outcome, 'written');
        await quiet();
        await db.query(`UPDATE ${board}_reviews SET rate = 5 WHERE id = $1`, [r.review_id]);
        assert.deepEqual(await wakes(), [conv(t2)], 'the stars changed and the chat was not told');
        await quiet();
        await db.query(`UPDATE ${board}_reviews SET body = 'تعامل ممتاز' WHERE id = $1`, [r.review_id]);
        assert.deepEqual(await wakes(), [conv(t2)], 'the words changed and the chat was not told');
        await quiet();
        await db.query(`UPDATE ${board}_reviews SET written_at = written_at WHERE id = $1`, [r.review_id]);
        assert.deepEqual(await wakes(), [], 'a column the strip does not draw woke the chat');
        await quiet();
        await db.query(`DELETE FROM ${board}_reviews WHERE id = $1`, [r.review_id]);
        assert.deepEqual(await wakes(), [conv(t2)], 'the rating row was deleted and the chat was not told');
      });

      test('nothing is heard before COMMIT, and nothing for a transaction rolled back', async () => {
        await clear([X, Y, Z]);
        await quiet();
        await app.query('BEGIN');
        await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [X]);
        const p = (await app.query(`SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, g])).rows[0];
        assert.equal(p.outcome, 'proposed');
        assert.deepEqual(await wakes(), [], 'told before the deal was committed');
        await app.query('ROLLBACK');
        assert.deepEqual(await wakes(), [], 'told of a deal that never was');
        assert.equal((await db.query(`SELECT count(*)::int AS c FROM ${board}_deals WHERE id = $1`, [p.deal_id])).rows[0].c, 0, 'CONTROL: it never was');
        // And the same transaction committed tells once.
        await app.query('BEGIN');
        await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [X]);
        const q = (await app.query(`SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, g])).rows[0];
        await app.query('COMMIT');
        assert.deepEqual(await wakes(), [conv(tY)]);
        assert.equal(await withdraw(board, X, q.deal_id), 'withdrawn');
      });

      test('a change of a column that is not the state tells nobody; neither does a pair with no chat; neither does ETL mode', async () => {
        await clear([X, Y, Z]);
        const p = await propose(board, X, ad, g);
        await quiet();
        await inEtl(`UPDATE ${board}_deals SET proposal_notice_id = proposal_notice_id, ${board}_title = ${board}_title WHERE id = $1`, [p.deal_id]);
        assert.deepEqual(await wakes(), [], 'a column that is not the state woke the chat');
        assert.equal(await withdraw(board, X, p.deal_id), 'withdrawn');
        // A pair with no chat at all: a deal planted, as 0450's F arm does.
        await quiet();
        await inEtl(`INSERT INTO ${board}_deals (${board}_id, owner_id, taker_id, ${board}_title, state, answered_at)
                     VALUES ($1, $2, $3, 'مزروعة', 'withdrawn', now())`, [ad, X, V]);
        assert.deepEqual(await wakes(), [], 'a pair with no chat was told');
        // ETL mode: a deal row written by the loader.
        await quiet();
        await inEtl(`INSERT INTO ${board}_deals (${board}_id, owner_id, taker_id, ${board}_title, state, answered_at)
                     VALUES ($1, $2, $3, 'محمّلة', 'withdrawn', now())`, [ad, X, Y]);
        assert.deepEqual(await wakes(), [], 'a loaded deal woke a chat');
      });
    });
  });
}

// =====================================================================================================================================
describe('B the backfill: the deals the doors made before 0520', () => {
  const SQL = readFileSync(join(MIGRATIONS, FILE), 'utf8');
  /** The statement after `-- marker: <name>`, up to the next marker or the end. */
  const statement = (name) => {
    const at = SQL.indexOf(`-- marker: ${name}\n`);
    assert.ok(at >= 0, `the migration has no marker ${name}`);
    const from = at + `-- marker: ${name}\n`.length;
    const next = SQL.indexOf('-- marker:', from);
    return SQL.slice(from, next < 0 ? undefined : next).trim();
  };
  const runBackfill = async (board) => {
    await db.query(statement(`backfill ${board}`));
    await db.query(statement(`read ${board}`));
  };
  const isRead = async (id) => (await db.query('SELECT read FROM notifications WHERE id = $1', [id])).rows[0].read;

  for (const board of ['property', 'listing']) {
    test(`${board}: a deal is linked to its one notice and, no longer proposed, reads it; an open deal is linked and still asks`, async () => {
      const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد');
      const a1 = await MAKE[board](X, 'قديم أول'), a2 = await MAKE[board](X, 'قديم ثان'), a3 = await MAKE[board](X, 'قديم ثالث');
      const t1 = await chat(board, a1, X, Y), t2 = await chat(board, a2, X, Y), t3 = await chat(board, a3, X, Z);
      const answered = await propose(board, X, a1, t1), open = await propose(board, X, a2, t2), other = await propose(board, X, a3, t3);
      assert.equal(await answer(board, Y, answered.deal_id, false), 'declined');
      const held = {};
      for (const [k, d] of Object.entries({ answered, open, other })) held[k] = (await dealRow(board, d.deal_id)).proposal_notice_id;
      // The shape before 0520: no link, and every question unread.
      await inEtl(`UPDATE ${board}_deals SET proposal_notice_id = NULL WHERE id = ANY($1)`, [[answered.deal_id, open.deal_id, other.deal_id]]);
      await inEtl('UPDATE notifications SET read = false WHERE id = ANY($1)', [Object.values(held)]);
      await runBackfill(board);
      for (const [k, d] of Object.entries({ answered, open, other })) {
        assert.equal((await dealRow(board, d.deal_id)).proposal_notice_id, held[k], `${k}: not linked to the notice its proposal wrote`);
      }
      assert.deepEqual([await isRead(held.answered), await isRead(held.open), await isRead(held.other)], [true, false, false]);
      // A second run changes nothing.
      await runBackfill(board);
      assert.deepEqual([await isRead(held.answered), await isRead(held.open), await isRead(held.other)], [true, false, false]);
      assert.equal(await withdraw(board, X, open.deal_id), 'withdrawn');
      assert.equal(await withdraw(board, X, other.deal_id), 'withdrawn');
    });

    test(`${board}: a deal that names ANOTHER person's notice does not read it, even when it is no longer proposed`, async () => {
      const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد');
      const a1 = await MAKE[board](X, 'مربوط بغيره'), a2 = await MAKE[board](X, 'لزياد');
      const t1 = await chat(board, a1, X, Y), t2 = await chat(board, a2, X, Z);
      const p1 = await propose(board, X, a1, t1), p2 = await propose(board, X, a2, t2);
      const nz = (await dealRow(board, p2.deal_id)).proposal_notice_id;
      assert.equal(await answer(board, Y, p1.deal_id, false), 'declined');
      // Y's deal, ended, is pointed at Z's notice (a hand's mistake). Z's own deal is still open, so nothing of Z's is due to be read.
      await inEtl(`UPDATE ${board}_deals SET proposal_notice_id = $2 WHERE id = $1`, [p1.deal_id, nz]);
      assert.equal(await isRead(nz), false, 'CONTROL: Z\'s question still asks');
      await runBackfill(board);
      assert.equal(await isRead(nz), false, 'the backfill read a notice that is not the deal\'s person\'s');
      assert.equal(await withdraw(board, X, p2.deal_id), 'withdrawn');
    });

    test(`${board}: two candidate notices for one deal, or a notice from somebody else, leave it unlinked and its notice as it was`, async () => {
      const X = await mk('ناشر'), Y = await mk('يوسف'), W = await mk('وائل');
      const a1 = await MAKE[board](X, 'ملتبس'), a2 = await MAKE[board](X, 'لغير الناشر');
      const t1 = await chat(board, a1, X, Y), t2 = await chat(board, a2, X, Y);
      const twice = await propose(board, X, a1, t1), strange = await propose(board, X, a2, t2);
      const n1 = (await dealRow(board, twice.deal_id)).proposal_notice_id, n2 = (await dealRow(board, strange.deal_id)).proposal_notice_id;
      assert.equal(await answer(board, Y, twice.deal_id, false), 'declined');
      assert.equal(await answer(board, Y, strange.deal_id, false), 'declined');
      await inEtl(`UPDATE ${board}_deals SET proposal_notice_id = NULL WHERE id = ANY($1)`, [[twice.deal_id, strange.deal_id]]);
      await inEtl('UPDATE notifications SET read = false WHERE id = ANY($1)', [[n1, n2]]);
      // A second notice of the same moment, person, publisher and words: the link would be a guess.
      await inEtl(`INSERT INTO notifications (account_id, type, title, body, actor_id, created_at)
                   SELECT account_id, type, title, body, actor_id, created_at FROM notifications WHERE id = $1`, [n1]);
      // The other deal's notice was by somebody else: it matches no deal.
      await inEtl('UPDATE notifications SET actor_id = $2 WHERE id = $1', [n2, W]);
      await runBackfill(board);
      assert.equal((await dealRow(board, twice.deal_id)).proposal_notice_id, null, 'linked on a guess between two notices');
      assert.equal((await dealRow(board, strange.deal_id)).proposal_notice_id, null, 'linked to a notice by another publisher');
      assert.deepEqual([await isRead(n1), await isRead(n2)], [false, false], 'a notice was read that no deal was linked to');
    });
  }
});

// =====================================================================================================================================
describe('M the file', () => {
  const read = (f) => readFileSync(join(MIGRATIONS, f), 'utf8');
  /** A function's body (the text between `$function$` marks) as a migration file's last statement of it gives it. */
  const bodyIn = (file, name) => {
    // `CREATE FUNCTION` too: 0556 (goods PT1c-b) dropped the two-argument listing_deal_propose and created the three-argument one.
    const all = [...read(file).matchAll(new RegExp(`CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(([^$]*?)\\$function\\$([\\s\\S]*?)\\$function\\$;`, 'g'))];
    assert.equal(all.length, 1, `${file} states ${name} ${all.length} times`);
    return all[0][2];
  };
  /** `text` with `old` replaced by `next`, which must occur once: a counted change (0301's method). */
  const once = (text, old, next) => {
    assert.equal(text.split(old).length - 1, 1, `${JSON.stringify(old)} occurs ${text.split(old).length - 1} times`);
    return text.replace(old, next);
  };
  const NOTE = '  -- 0520: the proposal\'s own notice is NAMED before either row is written, and the deal holds it: when the deal stops being\n'
    + '  -- proposed, however it stops, the trigger on the deal reads that one notice (and no other) as read.\n';
  /** What each door was, per 0454, written here apart from the migration: with the four counted changes. */
  const expected = (board) => {
    const t = board === 'property' ? { adv: 'p_property', col: 'property', title: 'property_title' } : { adv: 'p_listing', col: 'listing', title: 'listing_title' };
    let b = bodyIn(LAST_BEFORE, `${board}_deal_propose`);
    b = once(b, 'v_title text; v_chat uuid;\n', 'v_title text; v_chat uuid; v_notice uuid;\n');
    b = once(b, `  INSERT INTO ${board}_deals (${t.col}_id, owner_id, taker_id, ${t.title})\n  VALUES (${t.adv}, me, taker, v_title) RETURNING id INTO deal_id;\n`,
      `${NOTE}  v_notice := uuidv7();\n  INSERT INTO ${board}_deals (${t.col}_id, owner_id, taker_id, ${t.title}, proposal_notice_id)\n  VALUES (${t.adv}, me, taker, v_title, v_notice) RETURNING id INTO deal_id;\n`);
    return once(b, "  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)\n  VALUES (taker, 'dealProposed',",
      "  INSERT INTO notifications (id, account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)\n  VALUES (v_notice, taker, 'dealProposed',");
  };

  for (const board of ['property', 'listing']) {
    test(`${board}_deal_propose is 0454's statement with four counted changes, in the file and as installed`, async () => {
      assert.equal(bodyIn(FILE, `${board}_deal_propose`), expected(board), 'the file differs from the last statement by more than the counted changes');
      const { rows } = await db.query('SELECT prosrc, prosecdef, proconfig FROM pg_proc WHERE proname = $1', [`${board}_deal_propose`]);
      assert.equal(rows.length, 1);
      // The LAST migration that states the door is the installed one: this file's until a later migration restates it (as the partial
      // take will), and then that one's, whose own test holds it.
      const last = [...FILES].reverse().find((f) => new RegExp(`CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${board}_deal_propose\\(`).test(read(f)));
      assert.ok(last, 'no migration states the door');
      assert.equal(rows[0].prosrc, last === FILE ? expected(board) : bodyIn(last, `${board}_deal_propose`), 'the installed text is not the last migration\'s');
      assert.equal(rows[0].prosecdef, true);
      assert.deepEqual(rows[0].proconfig, ['search_path=public']);
    });
  }

  test('the file creates and replaces exactly these functions', () => {
    const names = [...read(FILE).matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_]+)\(/gm)].map((m) => m[1]).sort();
    assert.deepEqual(names, ['deal_chat_wake', 'listing_deal_propose', 'property_deal_propose',
      'trg_listing_deals_move', 'trg_listing_reviews_wake', 'trg_property_deals_move', 'trg_property_reviews_wake']);
  });

  test('the four triggers: after each row, on the events named, nothing more', async () => {
    const { rows } = await db.query(
      `SELECT c.relname AS tbl, t.tgname, p.proname AS fn, pg_get_triggerdef(t.oid) AS def
         FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE NOT t.tgisinternal AND p.proname IN ('trg_property_deals_move', 'trg_listing_deals_move', 'trg_property_reviews_wake', 'trg_listing_reviews_wake')
        ORDER BY t.tgname`);
    assert.deepEqual(rows.map((r) => [r.tbl, r.tgname, r.fn]), [
      ['listing_deals', 'listing_deals_move', 'trg_listing_deals_move'],
      ['listing_reviews', 'listing_reviews_wake', 'trg_listing_reviews_wake'],
      ['property_deals', 'property_deals_move', 'trg_property_deals_move'],
      ['property_reviews', 'property_reviews_wake', 'trg_property_reviews_wake']]);
    for (const r of rows) {
      assert.match(r.def, /^CREATE TRIGGER \w+ AFTER INSERT OR /, r.tgname);
      assert.match(r.def, /FOR EACH ROW/, r.tgname);
      assert.doesNotMatch(r.def, /\bTRUNCATE\b|\bBEFORE\b|INSTEAD/, r.tgname);
      // A rating row's deletion tells its chat too (the strip draws it); a deal row's deletion tells nobody (no door deletes one).
      if (/_deals_move$/.test(r.tgname)) assert.doesNotMatch(r.def, /\bDELETE\b/, r.tgname);
      else assert.match(r.def, / OR DELETE OR UPDATE OF /, r.tgname);
    }
    assert.match(rows.find((r) => r.tgname === 'property_deals_move').def, /UPDATE OF state ON/);
    for (const t of ['property_reviews_wake', 'listing_reviews_wake']) {
      // pg_get_triggerdef lists the events in its own order: INSERT, DELETE, then UPDATE with its columns.
      assert.match(rows.find((r) => r.tgname === t).def, /AFTER INSERT OR DELETE OR UPDATE OF reply, replied_at, deleted_at, rate, body ON/, t);
    }
  });

  test('who may execute: the app the two doors; nobody the triggers\' functions and the wake; the doors stay the app\'s alone', async () => {
    const may = async (role, fn) => (await db.query(`SELECT has_function_privilege($1, to_regprocedure($2), 'EXECUTE') AS ok`, [role, fn])).rows[0].ok;
    // 0556 (goods PT1c-b): the goods door has a third argument since, the amount.
    for (const fn of ['property_deal_propose(uuid, uuid)', 'listing_deal_propose(uuid, uuid, numeric)']) {
      assert.equal(await may('mokawlon_app', fn), true, fn);
      for (const role of ['mokawlon_worker', 'mokawlon_ro']) assert.equal(await may(role, fn), false, `${role} may run ${fn}`);
    }
    for (const fn of ['trg_property_deals_move()', 'trg_listing_deals_move()', 'trg_property_reviews_wake()', 'trg_listing_reviews_wake()',
      'deal_chat_wake(uuid, uuid, text, uuid)']) {
      for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) assert.equal(await may(role, fn), false, `${role} may run ${fn}`);
      assert.equal((await db.query('SELECT has_function_privilege(0, to_regprocedure($1), \'EXECUTE\') AS ok', [fn])).rows[0].ok, false, `PUBLIC may run ${fn}`);
    }
    const defs = (await db.query(`SELECT proname, prosecdef FROM pg_proc WHERE proname IN ('trg_property_deals_move', 'trg_listing_deals_move',
      'trg_property_reviews_wake', 'trg_listing_reviews_wake', 'deal_chat_wake') ORDER BY proname`)).rows;
    assert.deepEqual(defs.map((r) => [r.proname, r.prosecdef]), [['deal_chat_wake', false], ['trg_listing_deals_move', true],
      ['trg_listing_reviews_wake', true], ['trg_property_deals_move', true], ['trg_property_reviews_wake', true]]);
  });

  test('the column is where the two doors and the triggers say, and nothing else was added to the tables', async () => {
    for (const board of ['property', 'listing']) {
      const { rows } = await db.query(
        `SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name = $1 AND column_name = 'proposal_notice_id'`, [`${board}_deals`]);
      assert.deepEqual(rows, [{ data_type: 'uuid', is_nullable: 'YES' }]);
      assert.equal((await db.query(
        `SELECT count(*)::int AS c FROM pg_constraint WHERE conrelid = $1::regclass AND contype = 'f' AND conkey @> ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = $1::regclass AND attname = 'proposal_notice_id')]`,
        [`${board}_deals`])).rows[0].c, 0, 'the column has no foreign key (the comment says so)');
    }
  });
});
