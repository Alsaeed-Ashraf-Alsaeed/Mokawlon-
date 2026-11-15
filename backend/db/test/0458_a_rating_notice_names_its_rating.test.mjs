// منصة مقاولون — 0458 (the owner, 15 Nov 2026, first-hand: «when a user get a rating show them a notifcation and a banner with reply
// to this notifcation and when reply push a notifcation to the one who got replied»): a notice of a rating names the rating, so a tap
// can open THAT rating, with its reply box.
//
//   C  the constraint: `ratings` with its rating's id, and with none (the rows already written); `complaint` still only with its case;
//      every other place, each by name, still never with an id; a place never beside a content target or a legacy one.
//   W  in the inbox: each of the three doors, reached the way production reaches it (the app role with a signed-in caller, never in
//      ETL mode, where every notice is skipped), tells the rated person once, and that notice's `target_id` is the id the door
//      returned: a rating of that kind about the reader, on the reader's own ratings page. A project is rated both ways (the
//      customer rates the contractor, the contractor the customer). The subject's reply then tells the rater, once (0454's words).
//   J  the push job hands the worker the place and the id, and the reader's inbox row (core's K1) carries both.
//   M  the file: each door is its last migration's statement with counted changes (0454's method, file against file), written here
//      apart from the migration; the installed texts are the last migration's; grants and settings as before; the file replaces the
//      one constraint and the three doors, each with its grant, and writes nothing else.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myNotifications } from '../../core/src/notifications.ts';
import { myRatings } from '../../core/src/ratings.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_rating_notice_names_its_rating.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q458-${process.pid}-`;
let db, app, worker, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one; `work` gets a Queryer (core's shape). */
const inApp = async (who, work) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const out = await work({ query: async (sql, params = []) => ({ rows: (await app.query(sql, [...params])).rows }) });
    await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asApp = (who, sql, params = []) => inApp(who, (c) => c.query(sql, params));

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE aggregate_id LIKE '${TAG}%'`,
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM push_tokens WHERE account_id IN (${mine})`,
      `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
      `DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM listing_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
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
      `DELETE FROM sessions WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL); worker = await connect(WORKER_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });
const unmeter = () => inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
beforeEach(unmeter);

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
/** An approved, live property of `owner` (0396's way: three photos, licence current). */
async function property(owner, title) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q458-${process.pid}-${++n}`, title, await city()])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
/** An approved, live goods listing of `owner` (0413's way: one photo). */
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `q458-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q458-' || $2 || '.webp')`, [id, tag]);
    await db.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** `who` contacts the advert the way the app does: the advert's own chat, then the contact. */
const chat = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
/** A deal on `board` the owner proposed and `taker` confirmed, through their doors. */
async function confirmedDeal(board, owner, taker, title) {
  const ad = board === 'property' ? await property(owner, title) : await listing(owner, title);
  const thread = await chat(board, ad, owner, taker);
  await unmeter();
  const p = (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
  assert.equal(p.outcome, 'proposed', JSON.stringify(p));
  assert.equal((await asApp(taker, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [p.deal_id, true])).rows[0].outcome, 'confirmed');
  return p.deal_id;
}
/** A project of `customer` hired to `contractor` through the customer's door (0376's way), then ended (0453's way: in ETL mode,
 *  the one way a test moves a hire's clock). */
async function endedHire(customer, contractor) {
  const req = (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [customer, `q458-${process.pid}-${++n}`])).rows[0].id;
  const q = (await inEtl(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1 AND contractor_id = $2', [req, contractor]);
  return req;
}
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
/** Every notice in `who`'s inbox, oldest first, with what a tap reads. */
const inbox = async (who) => (await db.query(
  `SELECT id, type::text AS type, title, opens::text AS opens, target_type::text AS target_type, target_id, legacy_target, actor_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
/** The one notice of `who`, with no id of its own (the rest compared by value). */
const theOne = async (who) => {
  const rows = await inbox(who);
  assert.equal(rows.length, 1, `${rows.length} notices: ${JSON.stringify(rows.map((r) => r.title))}`);
  const { id, ...rest } = rows[0];
  return { notice: id, ...rest };
};
const rating = (type, title, target_id, actor_id) =>
  ({ type, title, opens: 'ratings', target_type: null, target_id, legacy_target: null, actor_id, by_system: false });

// =====================================================================================================================================
describe('C the constraint: a place carries an id only for a case or a rating', () => {
  let reader;
  before(async () => { reader = await mk('قارئ'); });
  const NOW = "'01890a5d-ac96-774b-bcce-b30209a00999'";
  const ins = (cols, vals) => db.query(`INSERT INTO notifications (account_id, type, title, by_system, ${cols}) VALUES ($1, 'system', 'فحص', true, ${vals})`, [reader]);
  const refused = (p, what) => assert.rejects(p, (e) => e.constraint === 'notifications_check1', what);

  // Each starts from an empty inbox, so a red one leaves the next its own answer.
  beforeEach(() => clear([reader]));

  test('`ratings` with its rating\'s id, and with none; `complaint` with its case and never without', async () => {
    await ins('opens, target_id', `'ratings', ${NOW}`);
    await ins('opens', "'ratings'");
    await ins('opens, target_id', `'complaint', ${NOW}`);
    await refused(ins('opens', "'complaint'"), 'a complaint place with no case');
    assert.deepEqual((await inbox(reader)).map((r) => [r.opens, r.target_id]),
      [['ratings', '01890a5d-ac96-774b-bcce-b30209a00999'], ['ratings', null], ['complaint', '01890a5d-ac96-774b-bcce-b30209a00999']]);
    await clear([reader]);
  });

  test('every other place, each by name, still refuses an id, and still takes none', async () => {
    const places = (await db.query('SELECT unnest(enum_range(NULL::notification_place))::text AS p')).rows.map((r) => r.p);
    // CONTROL: the ones that may carry one are places, so the loop below is over the rest and not over everything. 0460 added a
    // third, `ratingGiven`, which needs its rating's id (held by 0460's own test).
    assert.ok(places.includes('ratings') && places.includes('complaint') && places.includes('ratingGiven'), JSON.stringify(places));
    const others = places.filter((p) => p !== 'ratings' && p !== 'complaint' && p !== 'ratingGiven');
    assert.ok(others.length >= 10, `only ${others.length} other places`);
    for (const p of others) {
      await refused(ins('opens, target_id', `'${p}', ${NOW}`), `${p} took an id`);
      await ins('opens', `'${p}'`);
    }
    assert.equal((await inbox(reader)).length, others.length);
    await clear([reader]);
  });

  test('a place never sits beside a content target or a legacy one, `ratings` included; a content target as before', async () => {
    for (const p of ['ratings', 'complaint', 'account']) {
      await refused(ins('opens, target_type, target_id', `'${p}', 'worker', ${NOW}`), `${p} beside a content target`);
      await refused(ins('opens, target_type', `'${p}', 'worker'`), `${p} beside a content kind`);
      await refused(ins('opens, legacy_target', `'${p}', 'x'`), `${p} beside a legacy target`);
      await refused(ins('opens, target_id, legacy_target', `'${p}', ${NOW}, 'x'`), `${p} with an id beside a legacy target`);
    }
    await ins('target_type, target_id', `'worker', ${NOW}`);
    await ins('target_type, legacy_target', "'worker', 'x'");
    await refused(ins('target_type', "'worker'"), 'a content kind with no row');
    await refused(ins('target_id', NOW), 'an id with no kind or place');
    await clear([reader]);
  });
});

// =====================================================================================================================================
describe('W each door tells the rated person once, with the id it returned; the reply tells the rater', () => {
  test('a project, both ways: review_write\'s notice names THIS review, about the reader; the subject\'s reply tells the rater', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    await clear([C, K]);
    const toK = (await asApp(C, "SELECT review_write($1, $2, 4.5, 'عمل ممتاز', NULL) AS id", [K, req])).rows[0].id;
    assert.deepEqual(await theOne(K), { notice: (await inbox(K))[0].id, ...rating('newRating', 'تقييم جديد', toK, C) });
    assert.deepEqual(await inbox(C), [], 'the rater is told nothing');
    assert.deepEqual((await db.query('SELECT subject_id, rater_id FROM reviews WHERE id = $1', [toK])).rows, [{ subject_id: K, rater_id: C }]);
    // The other way (0272: both sides rate): the customer's notice names the contractor's review of them.
    const toC = (await asApp(K, "SELECT review_write($1, $2, 4, 'تعامل راقٍ', NULL) AS id", [C, req])).rows[0].id;
    assert.notEqual(toC, toK);
    assert.deepEqual(await theOne(C), { notice: (await inbox(C))[0].id, ...rating('newRating', 'تقييم جديد', toC, K) });
    // The reader's own ratings page holds each, by that id, as a project rating.
    for (const [who, id] of [[K, toK], [C, toC]]) {
      const page = await inApp(who, (c) => myRatings(c));
      assert.deepEqual(page.items.filter((i) => i.id === id).map((i) => i.kind), ['project'], `${id} is not on its reader's page`);
    }
    // The reply from that rating tells the rater, once (0454's words).
    await clear([C, K]);
    await asApp(K, 'SELECT review_reply($1, $2)', [toK, 'شكرًا لك']);
    assert.deepEqual((await inbox(C)).map((r) => [r.title, r.actor_id]), [['رد على تقييمك', K]]);
  });

  for (const board of ['property', 'listing']) {
    const kind = board === 'property' ? 'property' : 'good';
    const type = board === 'property' ? 'propertyRated' : 'newRating';
    const table = board === 'property' ? 'property_reviews' : 'listing_reviews';
    test(`a ${kind}: ${board}_review_write's notice names THIS review, about the reader; ${board}_review_reply tells the rater`, async () => {
      const O = await mk('صاحب'), T = await mk('آخذ');
      const deal = await confirmedDeal(board, O, T, board === 'property' ? 'شقة للبيع في حي الملقا' : 'رمل أحمر مغسول');
      await clear([O, T]);
      const r = (await asApp(T, `SELECT outcome, review_id FROM ${board}_review_write($1, 4, 'تعامل جيد')`, [deal])).rows[0];
      assert.equal(r.outcome, 'written');
      assert.ok(r.review_id);
      assert.deepEqual(await theOne(O), { notice: (await inbox(O))[0].id, ...rating(type, 'وصلك تقييم جديد', r.review_id, T) });
      assert.deepEqual(await inbox(T), [], 'the rater is told nothing');
      assert.deepEqual((await db.query(`SELECT subject_id, rater_id FROM ${table} WHERE id = $1`, [r.review_id])).rows, [{ subject_id: O, rater_id: T }]);
      const page = await inApp(O, (c) => myRatings(c));
      assert.deepEqual(page.items.filter((i) => i.id === r.review_id).map((i) => i.kind), [kind], 'not on its reader\'s page');
      // A second rating is refused and tells nobody: the one notice stays the one.
      assert.equal((await asApp(T, `SELECT outcome FROM ${board}_review_write($1, 5, 'مرة ثانية')`, [deal])).rows[0].outcome, 'already_rated');
      assert.equal((await inbox(O)).length, 1);
      await clear([O, T]);
      assert.equal((await asApp(O, `SELECT outcome FROM ${board}_review_reply($1, $2)`, [r.review_id, 'شكرًا لك'])).rows[0].outcome, 'replied');
      assert.deepEqual((await inbox(T)).map((x) => [x.title, x.actor_id]), [['رد على تقييمك', O]]);
    });
  }

  test('CONTROL: in ETL mode a door tells nobody, so the arms above read notices written as production writes them', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    await clear([C, K]);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [C]);
      await db.query("SELECT review_write($1, $2, 3, 'تاريخ', NULL)", [K, req]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.deepEqual(await inbox(K), []);
  });
});

// =====================================================================================================================================
describe('J the push job and the inbox carry the place and the id', () => {
  test('push_job hands the worker `ratings` and the review\'s id; K1 gives the reader targetType `ratings` and that targetId', async () => {
    const O = await mk('صاحب'), T = await mk('آخذ');
    // A device filed through a live sign-in (0294): the job answers only where a sign-in lives.
    const family = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING family_id`, [O])).rows[0].family_id;
    await db.query("INSERT INTO push_tokens (token, account_id, platform, legacy, family_id) VALUES ($1, $2, 'android', false, $3)",
      [`${TAG}token-for-the-push-job-of-a-rating`, O, family]);
    const deal = await confirmedDeal('property', O, T, 'فيلا للبيع');
    await clear([O, T]);
    const r = (await asApp(T, "SELECT outcome, review_id FROM property_review_write($1, 5, '')", [deal])).rows[0];
    assert.equal(r.outcome, 'written');
    const { notice } = await theOne(O);
    await worker.query('BEGIN');
    let job;
    try {
      await worker.query("SELECT set_config('app.role','system',true)");
      job = (await worker.query('SELECT opens::text AS opens, target_type::text AS target_type, target_id, type::text AS type FROM push_job($1)', [notice])).rows;
      await worker.query('COMMIT');
    } catch (e) { await worker.query('ROLLBACK'); throw e; }
    assert.deepEqual(job, [{ opens: 'ratings', target_type: null, target_id: r.review_id, type: 'propertyRated' }]);
    const k1 = await inApp(O, (c) => myNotifications(c));
    assert.deepEqual(k1.items.map((i) => [i.id, i.type, i.targetType, i.targetId]), [[notice, 'propertyRated', 'ratings', r.review_id]]);
    // A row already written, with no id, still reads as the page alone.
    await db.query("INSERT INTO notifications (account_id, type, title, by_system, opens) VALUES ($1, 'newRating', 'تقييم جديد', false, 'ratings')", [O]);
    const k1b = await inApp(O, (c) => myNotifications(c));
    assert.deepEqual(k1b.items.map((i) => [i.targetType, i.targetId]), [['ratings', null], ['ratings', r.review_id]]);
  });
});

// =====================================================================================================================================
describe('M the file: each door is its last migration\'s statement with counted changes, and the file says nothing else', () => {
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

  // ---- the changes, written here apart from the migration -----------------------------------------------------------------------
  const COLUMNS = ['INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)',
    'INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)', 1];
  const value = (v) => ["'ratings', me, false);", `'ratings', ${v}, me, false);`, 1];
  const WRITERS = [
    { name: 'review_write', sig: 'review_write(uuid,uuid,numeric,text,jsonb)', swaps: [COLUMNS, value('rid'),
      ['ratings page (0409/0410; owner, 12 Nov 2026), no longer the project.\n',
        'ratings page (0409/0410; owner, 12 Nov 2026), no longer the project — on THIS review, whose id it carries (0458).\n', 1]] },
    { name: 'property_review_write', sig: 'property_review_write(uuid,numeric,text)', swaps: [COLUMNS, value('review_id'),
      ['the tap opens their ratings page (0409).\n', 'the tap opens their ratings page (0409) on THIS\n  -- review, whose id it carries (0458).\n', 1]] },
    { name: 'listing_review_write', sig: 'listing_review_write(uuid,numeric,text)', swaps: [COLUMNS, value('review_id'),
      ['the tap opens their ratings page (0409).\n', 'the tap opens their ratings page (0409) on THIS\n  -- review, whose id it carries (0458).\n', 1]] },
  ];

  test('CONTROL: three writers, nine counted changes', () => {
    assert.equal(WRITERS.length, 3);
    assert.equal(WRITERS.reduce((sum, w) => sum + w.swaps.reduce((s, [, , k]) => s + k, 0), 0), 9);
  });
  for (const w of WRITERS) {
    test(`${w.name}: the migration's body is the last one's with its counted changes; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(w.name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `no earlier definition of ${w.name}`);
      let want = earlier.body;
      for (const [from, to, count] of w.swaps) {
        assert.equal(occurrences(want, from), count, `${w.name}: ${JSON.stringify(from.slice(0, 70))} is not in ${earlier.file}'s body ${count} time(s)`);
        want = want.split(from).join(to);
      }
      const here = bodies(FILE, w.name);
      assert.equal(here.length, 1);
      assert.equal(here[0], want, `${FILE} is not ${earlier.file}'s body with the counted changes: the restatement changed something else`);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [w.name]);
      assert.equal(rows.length, 1, `exactly one ${w.name} is installed`);
      assert.equal(rows[0].prosrc, lastDefinition(w.name, FILES).body, 'the installed text is not the last migration\'s');
    });
  }

  test('the file replaces notifications_check1, then the three, each with its grant, and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), WRITERS.map((w) => w.name));
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    const want = ['ALTER', 'ALTER'];
    for (const _ of WRITERS) want.push('CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]), want);
    assert.deepEqual([...top.matchAll(/^ALTER TABLE (\w+) (DROP|ADD) CONSTRAINT (\w+)/gm)].map((m) => m.slice(1).join(' ')),
      ['notifications DROP notifications_check1', 'notifications ADD notifications_check1']);
  });

  test('grants and settings as installed: definers of the owner, search_path = public, volatile; the app alone may execute each', async () => {
    for (const w of WRITERS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [w.sig]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', app: true, worker: false, ro: false, public: false }, w.name);
    }
  });
});
