// منصة مقاولون — 0461, the ratings audit's server half (the owner, 16 Nov 2026, first-hand: «check the ratings whole system end to end
// … tell me if all is perfect», then «1-a , fix them all the best way possivble»). Every arm reaches its door the way production does
// (the app role with a signed-in caller, never in ETL mode, where every notice is skipped) and reads the receiver's inbox.
//
//   L  a deleted account is told nothing: the three rating doors to a rated account that has left, the three reply doors to a rater
//      that has; the rating and the reply are still taken (the owner's «a»), and the live are still told (the CONTROL arms).
//   N  a nameless replier is «أحد المستخدمين», not «المقاول» (the customer replies to a contractor's rating of them), and a long
//      name is cut as the other replies cut theirs.
//   H  a detailed score is in halves, as the rate is: 3.14 refused, 3.5 taken, the door's own name for it.
//   T  a takedown opens a page that exists: the writer of a rating of a customer (no contractor page) opens their own account page,
//      through review_delete and through report_tells_owner; the writer of a rating of a contractor still opens that contractor.
//   M  the file: each function is its last migration's statement with counted changes, the database holds this file's, and the
//      grants and settings are as before.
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
const FILE = FILES.find((f) => f.endsWith('_a_rating_notice_reaches_the_living_and_opens_a_page_that_exists.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q461-${process.pid}-`;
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
       RETURNING id`, [owner, `q461-${process.pid}-${++n}`, title, await city()])).rows[0].id;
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
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `q461-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q461-' || $2 || '.webp')`, [id, tag]);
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
     VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [customer, `q461-${process.pid}-${++n}`])).rows[0].id;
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

// =====================================================================================================================================
describe('L a deleted account is told nothing; the rating and the reply are still taken, and the live are still told', () => {
  test('a project: rating an account that left writes the rating, its counters move, and it is told nothing; CONTROL: a live one is told', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true }), K2 = await mk('مقاول آخر', { contractor: true });
    const req = await endedHire(C, K), req2 = await endedHire(C, K2);
    await clear([C, K, K2]);
    // CONTROL: the live contractor is told, by value.
    const toK = (await asApp(C, "SELECT review_write($1, $2, 4.5, 'عمل ممتاز', NULL) AS id", [K, req])).rows[0].id;
    assert.deepEqual((await inbox(K)).map((r) => [r.type, r.title, r.opens, r.target_id]), [['newRating', 'تقييم جديد', 'ratings', toK]]);
    await leave(K2);
    await clear([K2]);
    const toK2 = (await asApp(C, "SELECT review_write($1, $2, 3, 'تأخر قليلًا', NULL) AS id", [K2, req2])).rows[0].id;
    assert.ok(toK2, 'the rating is taken (the owner\'s «a»)');
    assert.deepEqual(await inbox(K2), [], 'an account that left is told nothing');
    assert.deepEqual((await db.query('SELECT project_count, project_sum::text AS s FROM account_ratings WHERE account_id = $1', [K2])).rows,
      [{ project_count: 1, s: '3.0' }], 'its counters are kept, as everything of it is');
  });

  for (const board of ['property', 'listing']) {
    test(`a ${board}: rating a publisher that left writes the rating and tells them nothing; CONTROL: a live publisher is told`, async () => {
      const O = await mk('صاحب'), T = await mk('آخذ'), O2 = await mk('صاحب آخر');
      const live = await confirmedDeal(board, O, T, board === 'property' ? 'شقة في حي الملقا' : 'رمل أحمر مغسول');
      const gone = await confirmedDeal(board, O2, T, board === 'property' ? 'فيلا في حي النرجس' : 'إسمنت مقاوم');
      await clear([O, O2, T]);
      const r1 = (await asApp(T, `SELECT outcome, review_id FROM ${board}_review_write($1, 4, 'تعامل جيد')`, [live])).rows[0];
      assert.equal(r1.outcome, 'written');
      assert.deepEqual((await inbox(O)).map((r) => [r.title, r.opens, r.target_id]), [['وصلك تقييم جديد', 'ratings', r1.review_id]], 'CONTROL');
      await leave(O2);
      await clear([O2]);
      const r2 = (await asApp(T, `SELECT outcome, review_id FROM ${board}_review_write($1, 2, 'لم يرد')`, [gone])).rows[0];
      assert.equal(r2.outcome, 'written', 'the rating is taken (the owner\'s «a»)');
      assert.deepEqual(await inbox(O2), [], 'a publisher that left is told nothing');
    });
  }

  test('a project\'s reply to a rater that left: the reply is taken, the rater is told nothing; CONTROL: a live rater is told', async () => {
    const C = await mk('عميل'), C2 = await mk('عميل آخر'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K), req2 = await endedHire(C2, K);
    const fromC = (await asApp(C, "SELECT review_write($1, $2, 4, 'جيد', NULL) AS id", [K, req])).rows[0].id;
    const fromC2 = (await asApp(C2, "SELECT review_write($1, $2, 5, 'ممتاز', NULL) AS id", [K, req2])).rows[0].id;
    await clear([C, C2, K]);
    await asApp(K, 'SELECT review_reply($1, $2)', [fromC, 'شكرًا لك']);
    assert.deepEqual((await inbox(C)).map((r) => [r.body, r.opens, r.target_id]), [['مقاول: شكرًا لك', 'ratingGiven', fromC]], 'CONTROL');
    await leave(C2);
    await clear([C2]);
    await asApp(K, 'SELECT review_reply($1, $2)', [fromC2, 'سعدت بالعمل معك']);
    assert.equal((await db.query('SELECT reply FROM reviews WHERE id = $1', [fromC2])).rows[0].reply, 'سعدت بالعمل معك', 'the reply is taken');
    assert.deepEqual(await inbox(C2), [], 'a rater that left is told nothing');
  });

  for (const board of ['property', 'listing']) {
    test(`a ${board}'s reply to a rater that left: the reply is taken, the rater is told nothing; CONTROL: a live rater is told`, async () => {
      const O = await mk('صاحب'), T = await mk('آخذ'), T2 = await mk('آخذ آخر');
      const d1 = await confirmedDeal(board, O, T, board === 'property' ? 'شقة في حي الياسمين' : 'حديد تسليح');
      const d2 = await confirmedDeal(board, O, T2, board === 'property' ? 'أرض في حي العارض' : 'بلوك أسمنتي');
      const r1 = (await asApp(T, `SELECT review_id FROM ${board}_review_write($1, 4, 'جيد')`, [d1])).rows[0].review_id;
      const r2 = (await asApp(T2, `SELECT review_id FROM ${board}_review_write($1, 5, 'ممتاز')`, [d2])).rows[0].review_id;
      await clear([O, T, T2]);
      assert.equal((await asApp(O, `SELECT outcome FROM ${board}_review_reply($1, $2)`, [r1, 'شكرًا'])).rows[0].outcome, 'replied');
      assert.deepEqual((await inbox(T)).map((r) => [r.opens, r.target_id]), [['ratingGiven', r1]], 'CONTROL');
      await leave(T2);
      await clear([T2]);
      assert.equal((await asApp(O, `SELECT outcome FROM ${board}_review_reply($1, $2)`, [r2, 'شكرًا جزيلًا'])).rows[0].outcome, 'replied', 'the reply is taken');
      assert.deepEqual(await inbox(T2), [], 'a rater that left is told nothing');
    });
  }

  test('CONTROL: in ETL mode the rating doors tell nobody, so the arms above read notices written as production writes them', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    await clear([C, K]);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [C]);
      await db.query("SELECT review_write($1, $2, 4, 'جيد', NULL)", [K, req]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.deepEqual(await inbox(K), []);
  });
});

// =====================================================================================================================================
describe('N a nameless replier is «أحد المستخدمين», and a long name is cut as the other replies cut theirs', () => {
  test('a customer with no name replies to a contractor\'s rating of them: «أحد المستخدمين: …», never «المقاول»', async () => {
    const C = await mk(''), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    const toC = (await asApp(K, "SELECT review_write($1, $2, 4, 'عميل محترم', NULL) AS id", [C, req])).rows[0].id;
    await clear([C, K]);
    await asApp(C, 'SELECT review_reply($1, $2)', [toC, 'شكرًا']);
    assert.deepEqual((await inbox(K)).map((r) => r.body), ['أحد المستخدمين: شكرًا']);
  });
  test('a replier\'s long name is cut at 40, as the property\'s and the good\'s replies cut it', async () => {
    const long = 'مؤسسة ' + 'المقاولات العامة والصيانة '.repeat(4);
    const C = await mk('عميل'), K = await mk(long, { contractor: true });
    const req = await endedHire(C, K);
    const toK = (await asApp(C, "SELECT review_write($1, $2, 5, 'ممتاز', NULL) AS id", [K, req])).rows[0].id;
    await clear([C, K]);
    await asApp(K, 'SELECT review_reply($1, $2)', [toK, 'شكرًا']);
    const want = (await db.query('SELECT notice_cut($1, 40) AS v', [long])).rows[0].v;
    assert.ok(want.length < long.length, 'CONTROL: the name is longer than the cut');
    assert.deepEqual((await inbox(C)).map((r) => r.body), [`${want}: شكرًا`]);
  });
});

// =====================================================================================================================================
describe('H a detailed score is in halves, as the rate is', () => {
  test('3.14 is refused by the door\'s own name, nothing written; 3.5 and 4 are taken as given', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    await assert.rejects(asApp(C, `SELECT review_write($1, $2, 4.5, 'جيد', '{"workmanship": 3.14}'::jsonb)`, [K, req]),
      (e) => e.constraint === 'criteria_unknown');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM reviews WHERE subject_id = $1', [K])).rows[0].n, 0, 'nothing written');
    const id = (await asApp(C, `SELECT review_write($1, $2, 4.5, 'جيد', '{"workmanship": 3.5, "punctuality": 4}'::jsonb) AS id`, [K, req])).rows[0].id;
    assert.deepEqual((await db.query('SELECT criterion::text AS c, score::text AS s FROM review_criteria_scores WHERE review_id = $1 ORDER BY 1', [id])).rows,
      [{ c: 'punctuality', s: '4.0' }, { c: 'workmanship', s: '3.5' }]);
  });
});

// =====================================================================================================================================
describe('T a takedown opens a page that exists', () => {
  test('review_delete: the writer of a rating of a CUSTOMER opens their own account page; of a contractor, that contractor', async () => {
    const { M, session } = await moderator();
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    const ofC = (await asApp(K, "SELECT review_write($1, $2, 2, 'متعب', NULL) AS id", [C, req])).rows[0].id;
    const ofK = (await asApp(C, "SELECT review_write($1, $2, 2, 'سيئ', NULL) AS id", [K, req])).rows[0].id;
    assert.equal((await db.query('SELECT count(*)::int AS n FROM contractor_profiles WHERE account_id = $1', [C])).rows[0].n, 0, 'CONTROL: a customer has no contractor page');
    await clear([C, K]);
    await asApp(M, "SELECT review_delete($1, 'مخالف')", [ofC], session);
    assert.deepEqual((await inbox(K)).map((r) => [r.title, r.target_type, r.target_id, r.opens]),
      [['تم حذف تقييمك بعد المراجعة', null, null, 'account']], 'a rating of a customer: the writer\'s own account page');
    await clear([C, K]);
    await asApp(M, "SELECT review_delete($1, 'مخالف')", [ofK], session);
    assert.deepEqual((await inbox(C)).map((r) => [r.title, r.target_type, r.target_id, r.opens]),
      [['تم حذف تقييمك بعد المراجعة', 'worker', K, null]], 'a rating of a contractor: that contractor, as before');
  });

  test('report_tells_owner: the same choice for a rating taken down on a report', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true }), R = await mk('مبلّغ');
    const req = await endedHire(C, K);
    const ofC = (await asApp(K, "SELECT review_write($1, $2, 2, 'متعب', NULL) AS id", [C, req])).rows[0].id;
    const ofK = (await asApp(C, "SELECT review_write($1, $2, 2, 'سيئ', NULL) AS id", [K, req])).rows[0].id;
    const report = async (writer, review) => (await inEtl(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary, content_id) VALUES ($1, $2, 'review', 'spam', 'بلاغ', $3) RETURNING id`,
      [R, writer, review])).rows[0].id;
    const r1 = await report(K, ofC), r2 = await report(C, ofK);
    await clear([C, K]);
    await db.query('SELECT report_tells_owner($1, false)', [r1]);
    assert.deepEqual((await inbox(K)).map((r) => [r.target_type, r.target_id, r.opens]), [[null, null, 'account']]);
    await clear([C, K]);
    await db.query('SELECT report_tells_owner($1, false)', [r2]);
    assert.deepEqual((await inbox(C)).map((r) => [r.target_type, r.target_id, r.opens]), [['worker', K, null]]);
  });
});

// =====================================================================================================================================
describe('M the file: each function is its last migration\'s statement with counted changes, and the database holds this file\'s', () => {
  const bodies = (file, name) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const out = [];
    for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
      const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
      const start = m.index + open.index + open[0].length;
      out.push(sql.slice(start, sql.indexOf(open[1], start)));
    }
    return out;
  };
  const lastDefinition = (name, files) => {
    for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
    return null;
  };
  // What each function's statement gains, counted: the lines this file adds or replaces (its own words, written here apart).
  const CHANGED = {
    review_write: ['-- 0461: in halves, as the rate is.', 'not one to five in halves', '-- 0461: never to an account that has left.', 'FROM accounts a WHERE a.id = p_subject AND a.deleted_at IS NULL'],
    property_review_write: ['-- 0461: never to an account that has left.', 'FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL'],
    listing_review_write: ['-- 0461: never to an account that has left.', 'FROM accounts a WHERE a.id = d.owner_id AND a.deleted_at IS NULL'],
    review_reply: ["'أحد المستخدمين'", 'notice_cut(my_name, 40)', 'FROM accounts a WHERE a.id = r.rater_id AND a.deleted_at IS NULL'],
    property_review_reply: ['FROM accounts a WHERE a.id = r.rater_id AND a.deleted_at IS NULL'],
    listing_review_reply: ['FROM accounts a WHERE a.id = r.rater_id AND a.deleted_at IS NULL'],
    review_delete: ["CASE WHEN c.account_id IS NULL THEN 'account'::notification_place END", 'LEFT JOIN contractor_profiles c ON c.account_id = subj'],
    report_tells_owner: ['JOIN contractor_profiles c ON c.account_id = v.subject_id'],
  };
  for (const [name, adds] of Object.entries(CHANGED)) {
    test(`${name}: this file's body is new by exactly its changes, the earlier one had none of them, and the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      const here = bodies(FILE, name);
      assert.ok(earlier, `no earlier definition of ${name}`);
      assert.equal(here.length, 1);
      for (const a of adds) {
        assert.ok(here[0].includes(a), `${name}: ${a} is not in ${FILE}`);
        assert.ok(!earlier.body.includes(a), `${name}: ${a} was already in ${earlier.file}`);
      }
      // Everything else is the earlier statement: the lines the earlier body had and this one dropped are only the replaced ones.
      const dropped = earlier.body.split('\n').filter((l) => !here[0].split('\n').includes(l));
      assert.ok(dropped.length <= 6, `${name}: ${dropped.length} lines of ${earlier.file} are gone: ${JSON.stringify(dropped)}`);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
      assert.equal(rows.length, 1, `exactly one ${name} is installed`);
      assert.equal(rows[0].prosrc, lastDefinition(name, FILES).body, 'the installed text is not the last migration\'s');
    });
  }

  test('the file replaces the eight functions and restates their grants, and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), Object.keys(CHANGED));
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    const want = [];
    for (const name of Object.keys(CHANGED)) want.push('CREATE OR REPLACE FUNCTION', 'REVOKE', ...(name === 'report_tells_owner' ? [] : ['GRANT']));
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]), want);
  });

  test('grants and settings as installed: the seven doors the app\'s alone, report_tells_owner nobody\'s; each a definer of the owner on search_path = public', async () => {
    const row = async (sig) => (await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig])).rows[0];
    const door = { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false };
    for (const sig of ['review_write(uuid,uuid,numeric,text,jsonb)', 'property_review_write(uuid,numeric,text)', 'listing_review_write(uuid,numeric,text)',
      'review_reply(uuid,text)', 'property_review_reply(uuid,text)', 'listing_review_reply(uuid,text)', 'review_delete(uuid,text)']) {
      assert.deepEqual(await row(sig), door, sig);
    }
    assert.deepEqual(await row('report_tells_owner(uuid,boolean)'), { ...door, app: false });
  });
});
