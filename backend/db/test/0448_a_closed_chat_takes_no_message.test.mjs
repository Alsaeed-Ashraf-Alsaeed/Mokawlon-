// منصة مقاولون — 0448 (the owner, 13 Nov 2026; m2m3/chats-plan/PLAN.md §4.3, §4.5, B2): a read-only chat takes no message.
// «1-no more messgaes when a lsiting is closed» (~17:35); «the two people whoe agreed can still contonue the chat even when closed»
// (~17:38). 0447 marks the chats of a closed advert ('agreed' for the pair who agreed, 'readOnly' for everyone else); this refuses
// a message in a read-only one, at the insert trigger (the enforcing layer, 0273) and at the photo door before the picture.
//
// Every send is written the way production writes it: as mokawlon_app with the actor set, through message_send and
// message_send_photo. Every close goes through its own door (a deal answered, core's setPropertyFlags, completeRequest,
// setRequestOpen), so the marks land at COMMIT the way 0447 lands them.
//
//   S1  by value: the pair who agreed still send after the close, in words and pictures, both ways. Every other contact, and
//       the advert's owner in their chats, is `advert_closed` for words, a picture, a picture with words, and a bad picture
//       (unfinished, or another person's), never `unknown_photo`; nothing is written. The control: before the close they land.
//   S2  the order: not a party is `conversation_party`; a blocked pair is `blocked` (both directions, a bad picture too); the
//       other party gone is `other_gone` (a bad picture too). Each in a chat that IS read-only, so the order is what answers.
//   S3  a reopen lets everyone send again; closed again by hand, the old taker is no pair and is refused like the rest.
//   S4  the other kinds: a good sold through a deal, a project completed with its hire, a project closed and reopened by hand.
//   S5  reading a closed chat is untouched: J3, J6 (mark-read), J4, J7, the photo GET and J1, through core, for both parties.
//   S6  a people chat between the same two (their general chat, a sponsored ad's) is never refused, while their chat about the
//       closed advert is.
//   S7  the trigger is the enforcing layer: a row inserted past both doors into a read-only chat is refused the same, one in the
//       agreed chat lands, and the loader's history still loads.
//   Q   the question answers true to both parties of a read-only chat, and false to the pair who agreed, an open chat, a people
//       chat, a stranger and no id. It takes the row FOR UPDATE (a third session's KEY SHARE is refused NOWAIT), and a
//       stranger's ask locks nothing.
//   R   race R-1, both orders, three runs each, the close being the taker's «نعم»: (a) the senders hold their chats first, and the
//       close waits queued on `conversations`, then marks the chats after the messages; (b) the close holds them first (SET
//       CONSTRAINTS … IMMEDIATE), and each sender waits queued on `conversations`; then the read-only chats refuse words, a
//       picture and a bad picture (`advert_closed`), and the agreed pair's message lands. No 40P01.
//   G   the grants: the question is the owner's alone; the photo door is the app's; `advert_closed` is no real constraint.
//   M   the file: the question, then the trigger and the photo door as 0443's statements with ONE counted insertion each, the
//       door's grants restated, nothing else; the installed texts are the last migration's; nothing later restates them.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { setPropertyFlags } from '../../core/src/property-write.ts';
import { completeRequest, setRequestOpen } from '../../core/src/request-write.ts';
import { chatPhoto, markRead, messageById, messagesAfter, myThreads, olderMessages, threadWithMessages } from '../../core/src/chat.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_closed_chat_takes_no_message.sql'));
const EARLIER = '0443_a_message_to_a_person_who_has_left_is_refused.sql';

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q448-${process.pid}-`;
let db, app, city, n = 0;

// ---- connections and identities ---------------------------------------------------------------------------------------------------
const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one (the marks land at its COMMIT). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** Core's own door, in one transaction of `who` as the app role. */
const viaCore = async (who, work) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const out = await work({ query: async (sql, params = []) => ({ rows: (await app.query(sql, [...params])).rows }) });
    await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** The account's own deletion: the owner login with the person's settings, as 0447's test calls it. */
const leave = async (who) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await db.query('SELECT account_delete($1)', [who]); await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM outbox WHERE aggregate = 'message' AND payload->>'sender' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
      `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM uploads WHERE account_id IN (${mine})`,
      `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`,
      `DELETE FROM account_moderation WHERE account_id IN (${mine}) OR by_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
beforeEach(async () => { await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair', 'request_flip')"); });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, contractor = false) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** A live property of `owner` (0396's way: three photos, approved, licence current). */
async function property(owner, title) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q448-${process.pid}-${++n}`, title, city])).rows[0].id;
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
      [owner, `q448-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q448-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** A sponsored ad of `publisher`'s, as the strip shows one (the API's chat-by-sponsored-ad fixture). */
const sponsoredAd = async (publisher, title) => (await inEtl(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority, status, reviewed_at, is_active, owner_visible, expires_at)
   VALUES ($1, $2, $3, 'تفاصيل', 'offering', $4, '1000 ريال', 100, 'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
  [publisher, `q448-${process.pid}-${++n}`, title, city])).rows[0].id;
/** An open project of `customer`'s (0437's way), and a contractor's quote on it. */
const request = async (customer, details) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [customer, `q448-${process.pid}-${++n}`, details])).rows[0].id;
const quote = async (req, contractor) => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 250000) RETURNING id`, [req, contractor])).rows[0].id;
/** `who` contacts the advert: the chat about it and (a property or a good) the contact, J2 by advert's two writes. */
const chat = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  if (kind === 'property' || kind === 'listing') assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
const general = async (a, b) => (await asApp(a, 'SELECT conversation_open($1, $2, NULL) AS id', [b, ''])).rows[0].id;
const mark = async (id) => (await db.query('SELECT closed_as FROM conversations WHERE id = $1', [id])).rows[0].closed_as;
const marks = async (threads) => { const out = {}; for (const [k, id] of Object.entries(threads)) out[k] = await mark(id); return out; };
const propose = async (board, owner, ad, thread) => (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
const answer = async (board, who, deal, yes) => (await asApp(who, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [deal, yes])).rows[0].outcome;
/** A confirmed deal between `owner` and `who` on `ad`, proposed through `thread`. */
const dealt = async (board, owner, ad, thread, who) => {
  const p = await propose(board, owner, ad, thread);
  assert.equal(p.outcome, 'proposed');
  assert.equal(await answer(board, who, p.deal_id, true), 'confirmed');
  return p.deal_id;
};
/** X publishes a property; Y, Z and H contact it; Z's «نعم» to X's question closes it (0447: Z the pair, Y and H read only). */
const closedProperty = async (title) => {
  const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد'), H = await mk('هالة');
  const ad = await property(X, title);
  const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z), H: await chat('property', ad, X, H) };
  await dealt('property', X, ad, t.Z, Z);
  assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'agreed', H: 'readOnly' }, 'CONTROL: the deal closed it (0447)');
  return { X, Y, Z, H, ad, t };
};
/** A `chat_image` upload of `who`'s, finished unless `done` is false (0364's fixture). */
const upload = async (who, done = true) => (await db.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
   VALUES ($1::uuid, 'chat_image', 'chat/' || $1::text || '/' || gen_random_uuid() || '.webp', 'image/webp', 64, CASE WHEN $2::boolean THEN now() END) RETURNING id`,
  [who, done])).rows[0].id;
const words = async (who, conv, text) => (await asApp(who, 'SELECT id FROM message_send($1, $2, NULL)', [conv, text])).rows[0].id;
const photo = async (who, conv, text, up) => (await asApp(who, 'SELECT id FROM message_send_photo($1, $2, $3)', [conv, text, up])).rows[0].id;
/** The name a refusal carries, or null when the call landed. */
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return e.constraint ?? `${e.code}: ${e.message}`; } };
/** Everything a send writes, about one thread: its rows, the pushes queued for them, both counters, the last message. */
const state = async (conv) => (await db.query(
  `SELECT (SELECT count(*)::int FROM messages WHERE conversation_id = $1) AS messages,
          (SELECT count(*)::int FROM outbox WHERE aggregate = 'message' AND payload->>'conversation' = $1::text) AS pushes,
          c.unread_low, c.unread_high, c.last_message_text, c.last_message_at, c.last_message_sender
     FROM conversations c WHERE c.id = $1`, [conv])).rows[0];
const heldBy = async (up) => Number((await db.query('SELECT held_by FROM uploads WHERE id = $1', [up])).rows[0].held_by);
const stored = async (conv) => (await db.query('SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1', [conv])).rows[0].n;

// =====================================================================================================================================
describe('S the doors', () => {
  test('S1 by value: the pair who agreed still send, both ways, words and pictures; every other contact, and the owner in their chats, is advert_closed for words, a picture and a bad picture; nothing is written', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد'), H = await mk('هالة');
    const ad = await property(X, 'شقة الإغلاق');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z), H: await chat('property', ad, X, H) };
    // The control: while it is open, every contact and the owner send, in words and a picture.
    for (const [who, conv] of [[Y, t.Y], [Z, t.Z], [H, t.H], [X, t.Y], [X, t.H]]) {
      assert.ok(await words(who, conv, 'قبل الإغلاق'), 'words land while it is open');
      assert.ok(await photo(who, conv, null, await upload(who)), 'a picture lands while it is open');
    }
    await dealt('property', X, ad, t.Z, Z);
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'agreed', H: 'readOnly' }, 'CONTROL: the deal closed it (0447)');

    // The pair who agreed keep writing, both ways (owner, ~17:38).
    for (const who of [Z, X]) {
      assert.ok(await words(who, t.Z, 'بعد الإغلاق'), 'the pair who agreed: words');
      assert.ok(await photo(who, t.Z, null, await upload(who)), 'the pair who agreed: a picture');
      assert.ok(await photo(who, t.Z, 'وهذه', await upload(who)), 'the pair who agreed: a picture with words');
    }

    // Everyone else, and the owner in their chats (the chat is read-only, not one side of it).
    const zs = await upload(Z);    // a finished picture of somebody else's
    for (const [who, conv, name] of [[Y, t.Y, 'Y'], [H, t.H, 'H'], [X, t.Y, 'the owner to Y'], [X, t.H, 'the owner to H']]) {
      const was = await state(conv);
      const up = await upload(who), unfinished = await upload(who, false);
      assert.equal(await refusalOf(() => words(who, conv, 'هل ما زال متاحاً؟')), 'advert_closed', `words, ${name}`);
      assert.equal(await refusalOf(() => photo(who, conv, null, up)), 'advert_closed', `a picture, ${name}`);
      assert.equal(await refusalOf(() => photo(who, conv, 'وهذه', up)), 'advert_closed', `a picture with words, ${name}`);
      assert.equal(await refusalOf(() => photo(who, conv, null, unfinished)), 'advert_closed', `an unfinished picture is the chat's refusal, ${name}`);
      assert.equal(await refusalOf(() => photo(who, conv, null, zs)), 'advert_closed', `another person's picture is the chat's refusal, ${name}`);
      assert.deepEqual(await state(conv), was, `nothing written, ${name}: no row, no push, no counter, the same last message`);
      assert.equal(await heldBy(up), 0, `the refused picture is held by nothing, ${name}: it can still be sent elsewhere`);
    }
  });

  test('S2 the order: not a party, then blocked (both directions), then other_gone, each in a chat that is read-only; a bad picture is answered by the chat', async () => {
    // Not a party: one answer whatever the thread is (a thread id cannot be walked).
    const a = await closedProperty('شقة الغريب');
    const stranger = await mk('غريب'), theirs = await upload(stranger);
    assert.equal(await refusalOf(() => words(stranger, a.t.Y, 'مرحبا')), 'conversation_party');
    assert.equal(await refusalOf(() => photo(stranger, a.t.Y, null, theirs)), 'conversation_party');

    // A blocked pair, in a read-only chat: `blocked`, as before, whoever sends and whichever way the block runs.
    for (const direction of ['the owner blocked them', 'they blocked the owner']) {
      const b = await closedProperty(`شقة الحظر ${direction}`);
      if (direction === 'the owner blocked them') await asApp(b.X, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [b.X, b.Y]);
      else await asApp(b.Y, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [b.Y, b.X]);
      assert.equal(await mark(b.t.Y), 'readOnly', `CONTROL (${direction}): the chat IS read-only, so it is the order that answers blocked`);
      const was = await state(b.t.Y);
      for (const who of [b.Y, b.X]) {
        const good = await upload(who), bad = await upload(who, false);
        assert.equal(await refusalOf(() => words(who, b.t.Y, 'مرحبا')), 'blocked', `words, ${direction}`);
        assert.equal(await refusalOf(() => photo(who, b.t.Y, null, good)), 'blocked', `a picture, ${direction}`);
        assert.equal(await refusalOf(() => photo(who, b.t.Y, null, bad)), 'blocked', `a bad picture, ${direction}`);
      }
      assert.deepEqual(await state(b.t.Y), was, `nothing written, ${direction}`);
    }

    // The other party gone, in a read-only chat: `other_gone` first, which is what J3 draws («حساب غير موجود»).
    const g = await closedProperty('شقة المغادر');
    await leave(g.H);
    assert.equal(await mark(g.t.H), 'readOnly', 'CONTROL: the chat IS read-only (a leaving moves no mark), so it is the order that answers other_gone');
    assert.equal((await db.query('SELECT deleted_at IS NOT NULL AS d FROM accounts WHERE id = $1', [g.H])).rows[0].d, true, 'CONTROL: H has left');
    const was = await state(g.t.H);
    const good = await upload(g.X), bad = await upload(g.X, false);
    assert.equal(await refusalOf(() => words(g.X, g.t.H, 'هل أنت هنا؟')), 'other_gone', 'words');
    assert.equal(await refusalOf(() => photo(g.X, g.t.H, null, good)), 'other_gone', 'a picture');
    assert.equal(await refusalOf(() => photo(g.X, g.t.H, null, bad)), 'other_gone', 'a bad picture');
    assert.deepEqual(await state(g.t.H), was, 'nothing written');
    // And past every earlier answer, the read-only chat answers itself, before the picture.
    const own = await upload(g.Y, false);
    assert.equal(await refusalOf(() => photo(g.Y, g.t.Y, null, own)), 'advert_closed', 'CONTROL: the same advert\'s other read-only chat');
  });

  test('S3 a reopen lets everyone send again; closed again by hand, the old taker is no pair and is refused like the rest', async () => {
    const c = await closedProperty('فيلا العودة');
    assert.equal((await viaCore(c.X, (tx) => setPropertyFlags(tx, c.ad, { dealStatus: 'available' }))).outcome, 'saved');
    assert.deepEqual(await marks(c.t), { Y: null, Z: null, H: null }, 'CONTROL: reopened (0447)');
    for (const [who, conv] of [[c.Y, c.t.Y], [c.H, c.t.H], [c.Z, c.t.Z], [c.X, c.t.Y]]) {
      assert.ok(await words(who, conv, 'عاد متاحاً'), 'words land again');
      assert.ok(await photo(who, conv, null, await upload(who)), 'a picture lands again');
    }
    assert.equal((await viaCore(c.X, (tx) => setPropertyFlags(tx, c.ad, { dealStatus: 'closed' }))).outcome, 'saved');
    assert.deepEqual(await marks(c.t), { Y: 'readOnly', Z: 'readOnly', H: 'readOnly' }, 'CONTROL: closed by hand, the reopened deal names nobody (0424)');
    for (const [who, conv, name] of [[c.Z, c.t.Z, 'the old taker'], [c.X, c.t.Z, 'the owner to the old taker'], [c.Y, c.t.Y, 'Y']]) {
      const up = await upload(who);
      assert.equal(await refusalOf(() => words(who, conv, 'ما زلت هنا')), 'advert_closed', `words, ${name}`);
      assert.equal(await refusalOf(() => photo(who, conv, null, up)), 'advert_closed', `a picture, ${name}`);
    }
  });

  test('S4 the other kinds: a good sold through a deal, a project completed with its hire, a project closed and reopened by hand', async () => {
    // A good: the pair who agreed write, the other contact and the owner to them do not.
    const X = await mk('بائع'), Y = await mk('يوسف'), Z = await mk('زياد');
    const ad = await listing(X, 'أسمنت الإغلاق');
    const t = { Y: await chat('listing', ad, X, Y), Z: await chat('listing', ad, X, Z) };
    await dealt('listing', X, ad, t.Z, Z);
    assert.deepEqual(await marks(t), { Y: 'readOnly', Z: 'agreed' }, 'CONTROL: sold (0447)');
    assert.ok(await words(Z, t.Z, 'متى الاستلام؟')); assert.ok(await words(X, t.Z, 'غداً'));
    assert.equal(await refusalOf(() => words(Y, t.Y, 'هل بيع؟')), 'advert_closed', 'a good: the other contact');
    assert.equal(await refusalOf(() => words(X, t.Y, 'نعم')), 'advert_closed', 'a good: the owner to the other contact');

    // A project done and closed (owner, ~17:38): the customer and the contractor who did the work keep writing.
    const C = await mk('عميل'), K1 = await mk('مقاول أول', true), K2 = await mk('مقاول ثان', true);
    const req = await request(C, 'ترميم واجهة');
    const q1 = await quote(req, K1);
    const tk2 = await chat('request', req, C, K2);
    await asApp(C, "SELECT application_decide($1, 'approved')", [q1]);
    const tk1 = (await db.query(`SELECT id FROM conversations WHERE advert_kind = 'request' AND advert_id = $1 AND $2 IN (party_low, party_high)`, [req, K1])).rows[0].id;
    assert.ok(await words(K2, tk2, 'هل ما زال مفتوحاً؟'), 'CONTROL: the hire closes nothing (owner, ~17:35)');
    // 0491: while the hired contractor can answer, the customer's door finishes nothing; the project closes when both agree, as
    // the app closes it now: the customer asks for the close in the pair's chat (0481) and the contractor accepts.
    assert.deepEqual(await viaCore(C, (tx) => completeRequest(tx, req)), { outcome: 'close_by_both' });
    const ask = (await asApp(C, 'SELECT outcome, ask::text AS ask FROM project_close_ask($1)', [tk1])).rows[0];
    assert.equal(ask.outcome, 'asked');
    assert.equal((await asApp(K1, 'SELECT outcome FROM project_ask_answer($1, true, NULL, NULL)', [ask.ask])).rows[0].outcome, 'accepted');
    assert.deepEqual(await marks({ K1: tk1, K2: tk2 }), { K1: 'agreed', K2: 'readOnly' }, 'CONTROL: done and closed (0447)');
    assert.ok(await words(K1, tk1, 'شكراً')); assert.ok(await words(C, tk1, 'شكراً لك'));
    assert.equal(await refusalOf(() => words(K2, tk2, 'هل انتهى؟')), 'advert_closed', 'a project: another contractor');
    assert.equal(await refusalOf(() => words(C, tk2, 'نعم')), 'advert_closed', 'a project: the customer to another contractor');

    // A project closed by hand, then opened again.
    const req2 = await request(C, 'صيانة مسبح');
    const tk = await chat('request', req2, C, K2);
    assert.deepEqual(await viaCore(C, (tx) => setRequestOpen(tx, req2, false)), { outcome: 'set', status: 'closed' });
    assert.equal(await mark(tk), 'readOnly');
    assert.equal(await refusalOf(() => words(K2, tk, 'هل أُغلق؟')), 'advert_closed', 'closed by hand');
    assert.deepEqual(await viaCore(C, (tx) => setRequestOpen(tx, req2, true)), { outcome: 'set', status: 'open' });
    assert.equal(await mark(tk), null);
    assert.ok(await words(K2, tk, 'عاد مفتوحاً'), 'opened again');
  });

  test('S5 reading a closed chat is untouched: J3, J6 (mark-read), J4, J7, the photo GET and J1 answer both parties, through core', async () => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), Z = await mk('زياد');
    const ad = await property(X, 'شقة القراءة');
    const t = { Y: await chat('property', ad, X, Y), Z: await chat('property', ad, X, Z) };
    const first = await words(Y, t.Y, 'السلام عليكم');
    const pic = await photo(Y, t.Y, 'صورة المدخل', await upload(Y));
    const last = await words(Y, t.Y, 'متى المعاينة؟');
    await dealt('property', X, ad, t.Z, Z);
    assert.equal(await refusalOf(() => words(Y, t.Y, 'هل ما زال؟')), 'advert_closed', 'CONTROL: it is read-only now');

    const j3 = await viaCore(X, (tx) => threadWithMessages(tx, t.Y));
    assert.ok(j3, 'J3 answers the owner');
    assert.deepEqual([j3.messages.map((m) => m.id), j3.thread.unread], [[first, pic, last], 3]);
    assert.equal(await viaCore(X, (tx) => markRead(tx, t.Y)), 'read', 'J6 marks it read');
    assert.equal((await viaCore(X, (tx) => threadWithMessages(tx, t.Y))).thread.unread, 0, 'and the counter is zero');
    assert.equal(await viaCore(Y, (tx) => markRead(tx, t.Y)), 'read', 'J6 for the other party');
    assert.deepEqual((await viaCore(X, (tx) => olderMessages(tx, t.Y, { before: last, limit: 10 }))).items.map((m) => m.id), [first, pic], 'J4');
    assert.equal((await viaCore(X, (tx) => messageById(tx, t.Y, pic)))?.id, pic, 'J7 by id');
    assert.deepEqual((await viaCore(Y, (tx) => messagesAfter(tx, t.Y, first, 10))).map((m) => m.id), [pic, last], 'J7 after an id');
    for (const who of [X, Y]) assert.match((await viaCore(who, (tx) => chatPhoto(tx, t.Y, pic)))?.key ?? '', new RegExp(`^chat/${Y}/`), 'the photo GET finds its key');
    for (const who of [X, Y]) {
      assert.ok((await viaCore(who, (tx) => myThreads(tx, { limit: 50 }))).items.some((x) => x.id === t.Y), 'J1 lists it');
    }
  });

  test('S6 a people chat between the same two, their general chat and a sponsored ad\'s, is never refused, while their chat about the closed advert is', async () => {
    const c = await closedProperty('شقة الناس');
    const g = await general(c.Y, c.X);
    const ad = await sponsoredAd(c.X, 'مؤسسة الناشر');
    const sp = (await asApp(c.Y, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [c.X, '', 'sponsoredAd', ad])).rows[0].id;
    assert.deepEqual(await marks({ g, sp }), { g: null, sp: null }, 'CONTROL: people chats carry no mark (0447)');
    assert.equal(await refusalOf(() => words(c.Y, c.t.Y, 'هنا؟')), 'advert_closed', 'CONTROL: the same two, about the closed advert');
    for (const [name, conv] of [['general', g], ['sponsoredAd', sp]]) {
      for (const who of [c.Y, c.X]) {
        assert.ok(await words(who, conv, 'مرحبا'), `${name}: words`);
        assert.ok(await photo(who, conv, null, await upload(who)), `${name}: a picture`);
      }
    }
  });

  test('S7 the trigger is the enforcing layer: a row inserted past both doors into a read-only chat is advert_closed, one in the agreed chat lands, and the loader\'s history still loads', async () => {
    const c = await closedProperty('شقة الطبقة');
    // As the doors' owner, under the sender's name, straight into the table: only the trigger stands there.
    const direct = async (role, who, conv, text) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true)", [role, who]);
        await db.query('INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, $3)', [conv, who, text]);
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    assert.equal(await refusalOf(() => direct('user', c.Y, c.t.Y, 'مباشرة')), 'advert_closed', 'the trigger refuses a row no door checked');
    assert.equal(await refusalOf(() => direct('user', c.Z, c.t.Z, 'مباشرة')), null, 'CONTROL: the agreed chat takes it');
    assert.equal(await refusalOf(() => direct('etl', c.Y, c.t.Y, 'من السجل')), null, 'the loader writes history, not a send');
    assert.deepEqual((await db.query('SELECT text FROM messages WHERE conversation_id = $1 ORDER BY id', [c.t.Y])).rows.map((r) => r.text), ['من السجل']);
  });
});

// =====================================================================================================================================
describe('Q the question', () => {
  test('Q true to both parties of a read-only chat; false to the pair who agreed, an open chat, a people chat, a stranger and no id; it takes the row FOR UPDATE, and a stranger\'s ask locks nothing', async () => {
    const c = await closedProperty('شقة السؤال');
    const stranger = await mk('غريب');
    const open = await chat('property', await property(c.X, 'شقة مفتوحة'), c.X, c.Y);
    const g = await general(c.Y, c.X);
    /** conversation_read_only, asked as its owner under `who`'s name, the transaction left open while `then` runs. */
    const asks = async (who, conv, then = async () => null) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
        const v = (await db.query('SELECT conversation_read_only($1) AS v', [conv])).rows[0].v;
        return [v, await then()];
      } finally { await db.query('ROLLBACK'); }
    };
    const said = async (who, conv) => (await asks(who, conv))[0];
    assert.deepEqual([await said(c.Y, c.t.Y), await said(c.X, c.t.Y), await said(c.H, c.t.H), await said(c.X, c.t.H)], [true, true, true, true],
      'both parties of a read-only chat, the owner too');
    assert.deepEqual([await said(c.Z, c.t.Z), await said(c.X, c.t.Z)], [false, false], 'the pair who agreed');
    assert.deepEqual([await said(c.Y, open), await said(c.Y, g)], [false, false], 'an open chat, a people chat');
    assert.deepEqual([await said(stranger, c.t.Y), await said(c.Y, null), await said(null, c.t.Y)], [false, false, false], 'a stranger, no id, nobody');

    // The lock: while a party's ask is open, a third session's KEY SHARE on the row is refused. FOR UPDATE conflicts with it;
    // FOR NO KEY UPDATE would let it through, and the photo door's later FOR UPDATE (message_post) would then be an upgrade.
    const third = await connect();
    try {
      const keyShare = (conv) => async () => {
        await third.query('BEGIN');
        try { await third.query('SELECT 1 FROM conversations WHERE id = $1 FOR KEY SHARE NOWAIT', [conv]); return 'free'; }
        catch (e) { return e.code; }
        finally { await third.query('ROLLBACK'); }
      };
      assert.deepEqual(await asks(c.Y, c.t.Y, keyShare(c.t.Y)), [true, '55P03'], 'a party\'s ask of a read-only chat holds its row FOR UPDATE');
      assert.deepEqual(await asks(c.Z, c.t.Z, keyShare(c.t.Z)), [false, '55P03'], 'and of the agreed chat: the lock does not depend on the answer');
      assert.deepEqual(await asks(stranger, c.t.Y, keyShare(c.t.Y)), [false, 'free'], 'a stranger\'s ask locks nothing');
    } finally { await third.end(); }
  });
});

// =====================================================================================================================================
// Each overlap is MADE and PROVEN: the waiter is seen queued on a row lock (pg_locks, not granted) before the other side finishes.
const settle = (promise, ms = 10000) => Promise.race([promise.then((r) => ({ ok: true, row: r.rows?.[0] ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
  sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
/** Which table's row `pid` is queued for: a waiter takes the row's tuple lock, then waits on the holder's transaction. */
const queuedOn = async (pid) => (await db.query(
  `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
const asPerson = async (client, who) => {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};
const closeAll = async (...clients) => { for (const c of clients) { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}); } };
const ANSWER = 'SELECT outcome FROM property_deal_answer($1, true)';
const SEND = 'SELECT id FROM message_send($1, $2, NULL)';
const SEND_PHOTO = 'SELECT id FROM message_send_photo($1, $2, $3)';

describe('R race R-1: a send at the moment its chat closes', () => {
  /** X's property with chats from Y, H, K and Z, and X's question to Z, not yet answered: Z's «نعم» is the close. */
  const scene = async (title) => {
    const X = await mk('ناشر'), Y = await mk('يوسف'), H = await mk('هالة'), K = await mk('كمال'), Z = await mk('زياد');
    const ad = await property(X, title);
    const t = {};
    for (const [k, who] of Object.entries({ Y, H, K, Z })) t[k] = await chat('property', ad, X, who);
    const p = await propose('property', X, ad, t.Z);
    assert.equal(p.outcome, 'proposed');
    return { X, Y, H, K, Z, ad, t, deal: p.deal_id };
  };

  for (const run of [1, 2, 3]) {
    test(`R-1(a) run ${run}: the senders hold their chats first; the close waits queued on conversations, then marks them after the messages`, async () => {
      const s = await scene(`شقة السباق أ ${run}`);
      const up = await upload(s.H);
      const had = { Y: await stored(s.t.Y), H: await stored(s.t.H), Z: await stored(s.t.Z) };
      const senders = { Y: await connect(APP_URL), H: await connect(APP_URL), X: await connect(APP_URL) };
      const closer = await connect(APP_URL);
      let closed;
      try {
        await asPerson(senders.Y, s.Y); await senders.Y.query(SEND, [s.t.Y, 'قبل الإغلاق بلحظة']);
        await asPerson(senders.H, s.H); await senders.H.query(SEND_PHOTO, [s.t.H, null, up]);
        await asPerson(senders.X, s.X); await senders.X.query(SEND, [s.t.Z, 'تم؟']);
        // Each send is done, not committed: each holds its chat's row.
        const pid = await asPerson(closer, s.Z);
        assert.equal((await closer.query(ANSWER, [s.deal])).rows[0].outcome, 'confirmed');
        const closing = settle(closer.query('COMMIT'));          // the sync runs here, at COMMIT, and meets the held rows
        assert.equal(await waitBlocked(pid), true, 'the close did not wait for the senders');
        assert.deepEqual(await queuedOn(pid), ['conversations'], 'the close is queued on a chat\'s row');
        for (const k of ['Y', 'H', 'X']) await senders[k].query('COMMIT');
        closed = await closing;
      } finally { await closeAll(...Object.values(senders), closer); }
      assert.deepEqual(closed, { ok: true, row: null }, `the close committed (no 40P01): ${JSON.stringify(closed)}`);
      assert.deepEqual({ Y: await stored(s.t.Y), H: await stored(s.t.H), Z: await stored(s.t.Z) }, { Y: had.Y + 1, H: had.H + 1, Z: had.Z + 1 },
        'each message sent before the close landed');
      assert.deepEqual(await marks(s.t), { Y: 'readOnly', H: 'readOnly', K: 'readOnly', Z: 'agreed' }, 'and the chats closed after them');
    });
  }

  for (const run of [1, 2, 3]) {
    test(`R-1(b) run ${run}: the close holds the chats first (SET CONSTRAINTS … IMMEDIATE); each sender waits queued on conversations, then the read-only chats refuse words, a picture and a bad picture, and the agreed pair's message lands`, async () => {
      const s = await scene(`شقة السباق ب ${run}`);
      const good = await upload(s.H), bad = await upload(s.K, false);
      const had = { Y: await stored(s.t.Y), H: await stored(s.t.H), K: await stored(s.t.K), Z: await stored(s.t.Z) };
      const closer = await connect(APP_URL);
      const senders = { Y: await connect(APP_URL), H: await connect(APP_URL), K: await connect(APP_URL), X: await connect(APP_URL) };
      const sends = {
        Y: [s.Y, SEND, [s.t.Y, 'هل ما زال متاحاً؟']],
        H: [s.H, SEND_PHOTO, [s.t.H, null, good]],
        K: [s.K, SEND_PHOTO, [s.t.K, null, bad]],
        X: [s.X, SEND, [s.t.Z, 'مبروك']],
      };
      const out = {};
      try {
        await asPerson(closer, s.Z);
        await closer.query('SET CONSTRAINTS properties_chats_follow IMMEDIATE');
        assert.equal((await closer.query(ANSWER, [s.deal])).rows[0].outcome, 'confirmed');
        // The sync ran with the statement: the chats' rows are marked and held, not committed.
        const pending = {};
        for (const [k, [who, sql, params]] of Object.entries(sends)) {
          const pid = await asPerson(senders[k], who);
          pending[k] = settle(senders[k].query(sql, params));
          assert.equal(await waitBlocked(pid), true, `${k} did not wait for the close`);
          assert.deepEqual(await queuedOn(pid), ['conversations'], `${k} is queued on its chat's row`);
        }
        await closer.query('COMMIT');
        for (const k of Object.keys(sends)) {
          out[k] = await pending[k];
          await senders[k].query(out[k].ok ? 'COMMIT' : 'ROLLBACK');
        }
      } finally { await closeAll(closer, ...Object.values(senders)); }
      assert.deepEqual(Object.fromEntries(Object.entries(out).map(([k, r]) => [k, r.ok ? 'sent' : r.constraint ?? r.code ?? 'pending'])),
        { Y: 'advert_closed', H: 'advert_closed', K: 'advert_closed', X: 'sent' },
        'what waited for the close: the read-only chats refuse it (a bad picture too, before the picture), the pair who agreed keep writing');
      assert.deepEqual({ Y: await stored(s.t.Y), H: await stored(s.t.H), K: await stored(s.t.K), Z: await stored(s.t.Z) },
        { Y: had.Y, H: had.H, K: had.K, Z: had.Z + 1 }, 'only the agreed pair\'s message is stored');
      assert.equal(await heldBy(good), 0, 'the refused picture is held by nothing');
      assert.deepEqual(await marks(s.t), { Y: 'readOnly', H: 'readOnly', K: 'readOnly', Z: 'agreed' });
    });
  }
});

// =====================================================================================================================================
describe('G the grants', () => {
  test('the question is the owner\'s alone (a definer, VOLATILE, search_path public, commented); the photo door is the app\'s; the words door is unchanged; advert_closed is no real constraint', async () => {
    const can = async (role, fn) => (await db.query("SELECT has_function_privilege($1, $2, 'EXECUTE') AS ok", [role, fn])).rows[0].ok;
    const every = async (fn) => { const out = []; for (const r of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'public']) out.push(await can(r, fn)); return out; };
    assert.deepEqual(await every('conversation_read_only(uuid)'), [false, false, false, false], 'the question: nobody but the owner');
    assert.deepEqual(await every('message_send_photo(uuid,text,uuid)'), [true, false, false, false], 'the photo door: the app');
    assert.deepEqual(await every('message_send(uuid,text,text)'), [true, false, false, false], 'the words door: the app');
    const { rows: [f] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
              obj_description(p.oid, 'pg_proc') LIKE '0448: %' AS commented
         FROM pg_proc p WHERE p.oid = 'conversation_read_only(uuid)'::regprocedure`);
    assert.deepEqual(f, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', commented: true });
    const { rows: [p] } = await db.query(`SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config
      FROM pg_proc p WHERE p.oid = 'message_send_photo(uuid,text,uuid)'::regprocedure`);
    assert.deepEqual(p, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'] }, 'the photo door is still the owner\'s definer');
    await assert.rejects(asApp(await mk('سائل'), 'SELECT conversation_read_only($1)', [randomUUID()]), { code: '42501' }, 'the app cannot ask it');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_constraint WHERE conname = 'advert_closed'")).rows[0].n, 0, 'the name collides with a real constraint');
  });
});

// =====================================================================================================================================
describe('M the file: 0443\'s doors with one counted change each, and nothing else', () => {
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
  const installed = async (name) => (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name])).rows;

  // ---- the change, written here apart from the migration ----------------------------------------------------------------------------
  const CHECK = (arg) => `  IF conversation_read_only(${arg}) THEN\n    RAISE EXCEPTION 'advert_closed' USING ERRCODE = '42501', CONSTRAINT = 'advert_closed';\n  END IF;\n`;
  const GONE = (arg) => `  IF conversation_other_gone(${arg}) THEN\n    RAISE EXCEPTION 'other_gone' USING ERRCODE = '42501', CONSTRAINT = 'other_gone';\n  END IF;\n`;
  const DOORS = [
    ['trg_messages_insert', GONE('NEW.conversation_id'),
      "  -- 0448: the chat closed with its advert and is read-only for this pair (0447's closed_as 'readOnly'; the pair who\n"
      + "  -- agreed, and a people chat, are never refused). Asked after other_gone: a chat both gone and closed says gone first.\n"
      + CHECK('NEW.conversation_id')],
    ['message_send_photo', GONE('p_conversation'),
      '  -- 0448: a read-only chat (its advert closed, and this is not the pair who agreed) is refused before the picture is\n'
      + "  -- looked at, as a gone one is, so a bad picture there is `advert_closed`, not `unknown_photo` (the trigger's check\n"
      + "  -- enforces it). The question takes the conversation's row FOR UPDATE, message_post's own lock, before the picture's.\n"
      + CHECK('p_conversation')],
  ];
  for (const [name, at, insertion] of DOORS) {
    test(`${name}: the migration's body is 0443's with ONE insertion after its other_gone check; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.equal(earlier?.file, EARLIER);
      assert.equal(occurrences(earlier.body, at), 1, 'the other_gone check is in 0443\'s body exactly once');
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], earlier.body.replace(at, at + insertion), `${FILE} is not 0443's body with the one insertion — the restatement changed something else`);
      // The order a sender meets, read off the text: blocked, other_gone, advert_closed, then (the photo door) the picture.
      const pos = (s) => mine[0].indexOf(s);
      assert.ok(pos("CONSTRAINT = 'blocked'") < pos("CONSTRAINT = 'other_gone'") && pos("CONSTRAINT = 'other_gone'") < pos("CONSTRAINT = 'advert_closed'"), 'the order');
      if (name === 'message_send_photo') assert.ok(pos("CONSTRAINT = 'advert_closed'") < pos('FROM uploads u'), 'asked before the picture is looked at');
      const last = lastDefinition(name, FILES);
      const rows = await installed(name);
      assert.equal(rows.length, 1, `exactly one ${name} is installed`);
      assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
    });
  }

  test('the question as installed is the file\'s; the file is the question, the two doors and the door\'s grants, nothing else; nothing later restates them', async () => {
    const q = lastDefinition('conversation_read_only', FILES);
    assert.equal(q?.file, FILE);
    assert.equal((await installed('conversation_read_only'))[0]?.prosrc, q.body, 'the installed question is the file\'s');
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]),
      ['conversation_read_only', 'trg_messages_insert', 'message_send_photo']);
    const top = sql.replace(/AS \$\$[\s\S]*?\$\$;/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|CREATE|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|SELECT)\b/gm)].map((m) => m[1]),
      ['CREATE FUNCTION', 'COMMENT', 'REVOKE', 'CREATE OR REPLACE FUNCTION', 'CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT']);
    const GRANTS = 'REVOKE ALL ON FUNCTION message_send_photo(uuid, text, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;\n'
      + 'GRANT EXECUTE ON FUNCTION message_send_photo(uuid, text, uuid) TO mokawlon_app;';
    assert.ok(readFileSync(join(MIGRATIONS, EARLIER), 'utf8').includes(GRANTS) && readFileSync(join(MIGRATIONS, FILE), 'utf8').includes(GRANTS),
      'the door\'s grants are 0443\'s, restated');
    assert.ok(readFileSync(join(MIGRATIONS, FILE), 'utf8').includes(
      'REVOKE ALL ON FUNCTION conversation_read_only(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;'), 'the question is revoked from every role');
    const later = FILES.filter((f) => f > FILE)
      .filter((f) => /FUNCTION\s+(conversation_read_only|trg_messages_insert|message_send_photo)\s*\(/.test(readFileSync(join(MIGRATIONS, f), 'utf8')));
    assert.deepEqual(later, [], 'a later migration restates a function of this file: this test pins the wrong text');
  });
});
