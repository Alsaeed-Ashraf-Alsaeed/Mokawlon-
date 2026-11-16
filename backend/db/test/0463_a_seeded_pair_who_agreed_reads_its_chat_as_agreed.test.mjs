// منصة مقاولون — 0463, the rating walk's chat finding (the owner, 16 Nov 2026, first-hand: «do a full rating logic sensrio and
// everything the ui to check the the whole rating system end to end is perfect»). A pair who agreed on an ad, written the way the demo
// seed wrote them (the chat first, the ad closed, the deal after), read their chat `readOnly`; 0463 re-runs 0447's backfill once.
//
//   R  the seed's order reproduced: the pair's chat is `readOnly` (CONTROL: the bug), the file marks it `agreed`, a stranger's chat
//      about the same ad stays `readOnly`, nobody is told, and a second run changes nothing.
//   F  the file: one statement, the backfill's, through advert_chats_sync with p_tell false.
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
const FILE = FILES.find((f) => f.endsWith('_a_seeded_pair_who_agreed_reads_its_chat_as_agreed.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q463-${process.pid}-`;
let db, app, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role (`session` for a moderator's elevated session). */
const asApp = async (who, sql, params = [], session = '') => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who ?? '', session]);
    const r = await app.query(sql, params);
    await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** The account leaves through its own door (0210: it marks the account, and ends its live rows). */
const leave = async (who) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await db.query('SELECT account_delete($1)', [who]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  assert.equal((await db.query('SELECT deleted_at IS NOT NULL AS gone FROM accounts WHERE id = $1', [who])).rows[0].gone, true, 'CONTROL: it left');
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE aggregate_id LIKE '${TAG}%'`,
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM reports WHERE reporter_id IN (${mine}) OR reported_id IN (${mine})`,
      `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
      `DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM listing_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM review_criteria_scores WHERE review_id IN (SELECT id FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine}))`,
      `DELETE FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM project_plans WHERE request_id IN (SELECT id FROM requests WHERE customer_id IN (${mine}))`,
      `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
      `DELETE FROM engagements WHERE customer_id IN (${mine}) OR contractor_id IN (${mine})`,
      `DELETE FROM applications WHERE contractor_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM account_ratings WHERE account_id IN (${mine})`,
      `DELETE FROM moderator_elevations WHERE account_id IN (${mine})`,
      `DELETE FROM moderators WHERE account_id IN (${mine})`,
      `DELETE FROM sessions WHERE account_id IN (${mine})`,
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
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
const unmeter = () => inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
beforeEach(unmeter);

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
async function property(owner, title) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q463-${process.pid}-${++n}`, title, await city()])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `q463-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q463-' || $2 || '.webp')`, [id, tag]);
    await db.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** A deal on `board` the owner proposed and `taker` confirmed, through their doors (0460's way). */
async function confirmedDeal(board, owner, taker, title) {
  const ad = board === 'property' ? await property(owner, title) : await listing(owner, title);
  const thread = (await asApp(taker, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', board, ad])).rows[0].id;
  assert.equal((await asApp(taker, 'SELECT advert_contact_note($1, $2) AS v', [board, ad])).rows[0].v, true);
  await unmeter();
  const p = (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
  assert.equal(p.outcome, 'proposed', JSON.stringify(p));
  assert.equal((await asApp(taker, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [p.deal_id, true])).rows[0].outcome, 'confirmed');
  return p.deal_id;
}
/** A project of `customer` hired to `contractor`, then ended (0453's way). */
async function endedHire(customer, contractor) {
  const req = (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [customer, `q463-${process.pid}-${++n}`])).rows[0].id;
  const q = (await inEtl(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1 AND contractor_id = $2', [req, contractor]);
  return req;
}
/** A moderator with an elevated session (0403's way): their id and the session to act in. */
async function moderator() {
  const M = await mk('مشرف');
  await inEtl('INSERT INTO moderators (account_id) VALUES ($1)', [M]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day')
     RETURNING id, family_id`, [M])).rows[0];
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')`, [M, s.id, s.family_id]);
  assert.equal((await asApp(M, 'SELECT app_is_moderator() AS m', [], s.id)).rows[0].m, true, 'CONTROL: a moderator');
  return { M, session: s.id };
}
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
const inbox = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id
     FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;

describe('R a pair the seed wrote in the wrong order reads its chat as agreed', () => {
  test('readOnly before (CONTROL), agreed after; a stranger stays readOnly; nobody told; a second run changes nothing', async () => {
    const O = await mk('ناشر'), T = await mk('مشتري'), S = await mk('سائل');
    const ad = await property(O, 'شقة للبيع');
    const chatOf = async (who) => (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [O, '', 'property', ad])).rows[0].id;
    const tChat = await chatOf(T), sChat = await chatOf(S);
    // The seed's order: the ad is closed with no deal (its chats follow it, at COMMIT), and only then is the deal written.
    await inEtl("UPDATE properties SET deal_status = 'closed' WHERE id = $1", [ad]);
    await inEtl(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, proposed_at, answered_at)
                 VALUES ($1, $2, $3, 'شقة للبيع', 'confirmed', now() - interval '2 days', now() - interval '1 day')`, [ad, O, T]);
    const as = async (id) => (await db.query('SELECT closed_as FROM conversations WHERE id = $1', [id])).rows[0].closed_as;
    assert.equal(await as(tChat), 'readOnly', 'CONTROL: the seed\'s order leaves the pair who agreed read-only');
    assert.equal(await as(sChat), 'readOnly');
    const told = async () => Number((await db.query('SELECT count(*) AS n FROM notifications WHERE account_id = ANY($1)', [[O, T, S]])).rows[0].n);
    const before = await told();
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    await db.query(sql);
    assert.equal(await as(tChat), 'agreed', 'the pair who agreed reads its chat as agreed');
    assert.equal(await as(sChat), 'readOnly', 'a stranger who only asked stays read-only');
    assert.equal(await told(), before, 'nobody is told');
    const row = async () => (await db.query('SELECT closed_as, closed_at FROM conversations WHERE id = ANY($1) ORDER BY id', [[tChat, sChat]])).rows;
    const once = await row();
    await db.query(sql);
    assert.deepEqual(await row(), once, 'a second run changes nothing');
  });
});

describe('F the file is the backfill, telling nobody', () => {
  test('one SELECT of advert_chats_sync over every advert chat, with p_tell false, and nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '').trim();
    assert.match(sql, /^SELECT advert_chats_sync\(a\.advert_kind, a\.advert_id, false\)\s+FROM \(SELECT DISTINCT advert_kind, advert_id FROM conversations\s+WHERE advert_kind IN \('property', 'listing', 'request'\)\) a;$/);
  });
});
