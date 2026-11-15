// منصة مقاولون — 0459 + 0460 (the owner, 15 Nov 2026, first-hand: «when a user get a rating show them a notifcation and a banner with
// reply to this notifcation and when reply push a notifcation to the one who got replied»): the reply to a rating tells the person who
// wrote it, and the tap opens THAT rating, its reply under it, on the rated person's ratings page.
//
//   V  the place: `ratingGiven` is appended after `ratings`, once, and core's NOTIFICATION_PLACES names it in the same place; 0459's
//      file is that one statement (a value added to an enum cannot be used in the transaction that added it).
//   C  the constraint: `ratingGiven` needs its rating's id, and never sits beside a content target or a legacy one.
//   W  in the inbox: each reply door, reached the way production reaches it (the app role with a signed-in caller, never in ETL mode,
//      where every notice is skipped), tells the rater once, by value, with `opens = 'ratingGiven'` and the rating's id: a project's
//      rating both ways (a customer who replies has no contractor page, the old target), a property's and a good's (whose deal chat
//      was the old target). The replier is told nothing.
//   D  the door `rated`: the SUBJECT of a live rating, through its id, to the person who wrote it alone; the subject, a stranger and
//      a guest get nothing, nor does anyone for a rating taken down or a subject deleted or suspended. Through it, the subject's
//      ratings list holds the rating with its reply. profile_subject is still nobody's to call.
//   J  the push job hands the worker the place and the id, and the rater's inbox row (core's K1) carries both.
//   M  the file: each function is its last migration's statement with counted changes (0454's method, file against file), written
//      here apart from the migration; the installed texts are the last migration's; grants and settings as before; the file replaces
//      the one constraint, profile_subject with its comment, and the three doors with their grants, and writes nothing else.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myNotifications } from '../../core/src/notifications.ts';
import { publicRatings } from '../../core/src/profiles.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const CORE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'core', 'src', 'notifications.ts'), 'utf8');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by their names, not their numbers: a migration renumbered to make room keeps its test.
const PLACE = FILES.find((f) => f.endsWith('_a_rating_given_place.sql'));
const FILE = FILES.find((f) => f.endsWith('_a_reply_to_a_rating_opens_that_rating.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q460-${process.pid}-`;
let db, app, worker, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one (`who` null: a guest); `work` gets a Queryer (core's shape). */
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
  assert.ok(PLACE, 'the place\'s migration is not in the migrations directory under its name');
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
       RETURNING id`, [owner, `q460-${process.pid}-${++n}`, title, await city()])).rows[0].id;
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
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `q460-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q460-' || $2 || '.webp')`, [id, tag]);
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
/** A deal on `board` the owner proposed and `taker` confirmed, through their doors; its chat too. */
async function confirmedDeal(board, owner, taker, title) {
  const ad = board === 'property' ? await property(owner, title) : await listing(owner, title);
  const thread = await chat(board, ad, owner, taker);
  await unmeter();
  const p = (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
  assert.equal(p.outcome, 'proposed', JSON.stringify(p));
  assert.equal((await asApp(taker, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [p.deal_id, true])).rows[0].outcome, 'confirmed');
  return { deal: p.deal_id, thread };
}
/** A project of `customer` hired to `contractor` through the customer's door (0376's way), then ended (0453's way: in ETL mode,
 *  the one way a test moves a hire's clock). */
async function endedHire(customer, contractor) {
  const req = (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [customer, `q460-${process.pid}-${++n}`])).rows[0].id;
  const q = (await inEtl(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1 AND contractor_id = $2', [req, contractor]);
  return req;
}
/** A good rated by its taker: the owner, the taker, the rating's id, and the deal's chat. */
async function ratedGood(ownerName = 'صاحب', takerName = 'آخذ') {
  const O = await mk(ownerName), T = await mk(takerName);
  const { deal, thread } = await confirmedDeal('listing', O, T, 'رمل أحمر مغسول');
  const r = (await asApp(T, "SELECT outcome, review_id FROM listing_review_write($1, 4, 'تعامل جيد')", [deal])).rows[0];
  assert.equal(r.outcome, 'written');
  return { O, T, id: r.review_id, thread };
}
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
/** Every notice in `who`'s inbox, oldest first, with what a tap reads. */
const inbox = async (who) => (await db.query(
  `SELECT id, type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, legacy_target, actor_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
/** The one notice of `who`, with no id of its own (the rest compared by value). */
const theOne = async (who) => {
  const rows = await inbox(who);
  assert.equal(rows.length, 1, `${rows.length} notices: ${JSON.stringify(rows.map((r) => r.title))}`);
  const { id, ...rest } = rows[0];
  return { notice: id, ...rest };
};
/** The notice of a reply, as the rater reads it: the rating it is about, by its id. */
const replied = (notice, body, rating, replier) => ({ notice, type: 'newComment', title: 'رد على تقييمك', body, opens: 'ratingGiven',
  target_type: null, target_id: rating, legacy_target: null, actor_id: replier, by_system: false });
/** Whom the door `rated` names to `who` (null: a guest), by the profile's name; null when nobody. */
const ratedAs = async (who, key) => {
  const rows = (await asApp(who, 'SELECT name FROM public_profile($1, $2)', ['rated', key])).rows;
  assert.ok(rows.length <= 1);
  return rows.length ? rows[0].name : null;
};

// =====================================================================================================================================
describe('V the place: `ratingGiven`, appended once; core names it in the same place; 0459 is that one statement', () => {
  test('it is the last place, right after `ratings`, once; core\'s NOTIFICATION_PLACES is the enum, in order', async () => {
    const places = (await db.query('SELECT unnest(enum_range(NULL::notification_place))::text AS p')).rows.map((r) => r.p);
    assert.deepEqual(places.slice(-2), ['ratings', 'ratingGiven']);
    assert.equal(places.filter((p) => p === 'ratingGiven').length, 1);
    const core = /NOTIFICATION_PLACES = \[([\s\S]*?)\] as const/.exec(CORE)[1].match(/'([a-zA-Z]+)'/g).map((s) => s.slice(1, -1));
    assert.deepEqual(core, places, 'core\'s NOTIFICATION_PLACES is not the enum, in order');
  });
  test('the place\'s file is that one statement and its comments, and it lands before the file that uses it', () => {
    const code = readFileSync(join(MIGRATIONS, PLACE), 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n').trim();
    assert.equal(code, "ALTER TYPE notification_place ADD VALUE 'ratingGiven' AFTER 'ratings';");
    assert.ok(PLACE < FILE, `${PLACE} does not sort before ${FILE}`);
  });
});

// =====================================================================================================================================
describe('C the constraint: `ratingGiven` needs its rating\'s id, and never sits beside a content target or a legacy one', () => {
  let reader;
  before(async () => { reader = await mk('قارئ'); });
  const NOW = "'01890a5d-ac96-774b-bcce-b30209a00460'";
  const ins = (cols, vals) => db.query(`INSERT INTO notifications (account_id, type, title, by_system, ${cols}) VALUES ($1, 'system', 'فحص', true, ${vals})`, [reader]);
  const refused = (p, what) => assert.rejects(p, (e) => e.constraint === 'notifications_check1', what);
  beforeEach(() => clear([reader]));

  test('with its rating\'s id it is written; without, refused', async () => {
    await ins('opens, target_id', `'ratingGiven', ${NOW}`);
    await refused(ins('opens', "'ratingGiven'"), 'a rating given with no rating');
    assert.deepEqual((await inbox(reader)).map((r) => [r.opens, r.target_id, r.target_type]), [['ratingGiven', '01890a5d-ac96-774b-bcce-b30209a00460', null]]);
  });
  test('never beside a content target, nor a legacy one', async () => {
    await refused(ins('opens, target_type, target_id', `'ratingGiven', 'worker', ${NOW}`), 'beside a content target');
    await refused(ins('opens, target_id, legacy_target', `'ratingGiven', ${NOW}, 'worker'`), 'beside a legacy target');
    assert.deepEqual(await inbox(reader), []);
  });
});

// =====================================================================================================================================
describe('W the reply tells the rater once, and its notice names THAT rating: `ratingGiven` with its id', () => {
  test('a project, both ways: the contractor\'s reply, and the customer\'s, each tell the other, naming the rating; the replier is told nothing', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    const toK = (await asApp(C, "SELECT review_write($1, $2, 4.5, 'عمل ممتاز', NULL) AS id", [K, req])).rows[0].id;
    const toC = (await asApp(K, "SELECT review_write($1, $2, 4, 'تعامل راقٍ', NULL) AS id", [C, req])).rows[0].id;
    await clear([C, K]);
    await asApp(K, 'SELECT review_reply($1, $2)', [toK, 'شكرًا لك']);
    assert.deepEqual(await theOne(C), replied((await inbox(C))[0].id, 'مقاول: شكرًا لك', toK, K));
    assert.deepEqual(await inbox(K), [], 'the replier is told nothing');
    // The customer's reply to the contractor's rating of them: the old target was the replier's contractor page, which a customer
    // does not have; the notice names the rating instead.
    await clear([C, K]);
    await asApp(C, 'SELECT review_reply($1, $2)', [toC, 'تشرفت بالعمل معك']);
    assert.deepEqual(await theOne(K), replied((await inbox(K))[0].id, 'عميل: تشرفت بالعمل معك', toC, C));
    assert.deepEqual(await inbox(C), [], 'the replier is told nothing');
  });

  for (const board of ['property', 'listing']) {
    const kind = board === 'property' ? 'property' : 'good';
    test(`a ${kind}: ${board}_review_reply names the rating, not the deal's chat, which the pair has`, async () => {
      const O = await mk('صاحب'), T = await mk('آخذ');
      const { deal, thread } = await confirmedDeal(board, O, T, board === 'property' ? 'شقة للبيع في حي الملقا' : 'رمل أحمر مغسول');
      const r = (await asApp(T, `SELECT outcome, review_id FROM ${board}_review_write($1, 4, 'تعامل جيد')`, [deal])).rows[0];
      assert.equal(r.outcome, 'written');
      // CONTROL: the pair has the deal's chat, the old target, so the notice below names the rating by choice, not for want of it.
      assert.equal((await db.query('SELECT deal_conversation($1, $2, $3, (SELECT ' + board + `_id FROM ${board}_reviews WHERE id = $4)) AS id`,
        [O, T, board, r.review_id])).rows[0].id, thread);
      await clear([O, T]);
      assert.equal((await asApp(O, `SELECT outcome FROM ${board}_review_reply($1, $2)`, [r.review_id, 'شكرًا لك'])).rows[0].outcome, 'replied');
      assert.deepEqual(await theOne(T), replied((await inbox(T))[0].id, 'صاحب: شكرًا لك', r.review_id, O));
      assert.deepEqual(await inbox(O), [], 'the replier is told nothing');
      // A second reply is refused and tells nobody: the one notice stays the one.
      assert.equal((await asApp(O, `SELECT outcome FROM ${board}_review_reply($1, $2)`, [r.review_id, 'مرة أخرى'])).rows[0].outcome, 'already_replied');
      assert.equal((await inbox(T)).length, 1);
    });
  }

  test('CONTROL: in ETL mode a reply tells nobody, so the arms above read notices written as production writes them', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    const toK = (await asApp(C, "SELECT review_write($1, $2, 3, 'تاريخ', NULL) AS id", [K, req])).rows[0].id;
    await clear([C, K]);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [K]);
      await db.query('SELECT review_reply($1, $2)', [toK, 'رد قديم']);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal((await db.query('SELECT reply FROM reviews WHERE id = $1', [toK])).rows[0].reply, 'رد قديم');
    assert.deepEqual(await inbox(C), []);
  });
});

// =====================================================================================================================================
describe('D the door `rated`: the subject of a rating, through its id, to the person who wrote it alone', () => {
  test('each kind: the rater is shown the person they rated; the subject, a stranger and a guest nobody', async () => {
    const C = await mk('عميل'), K = await mk('مقاول الدار', { contractor: true }), S = await mk('غريب');
    const req = await endedHire(C, K);
    const project = (await asApp(C, "SELECT review_write($1, $2, 5, 'ممتاز', NULL) AS id", [K, req])).rows[0].id;
    const PO = await mk('صاحب العقار'), PT = await mk('مستأجر');
    const { deal } = await confirmedDeal('property', PO, PT, 'شقة في العليا');
    const prop = (await asApp(PT, "SELECT review_id FROM property_review_write($1, 4, '')", [deal])).rows[0].review_id;
    const good = await ratedGood('صاحب السلعة', 'مشتري');
    for (const [label, rater, subject, name, key] of [
      ['project', C, K, 'مقاول الدار', project], ['property', PT, PO, 'صاحب العقار', prop], ['good', good.T, good.O, 'صاحب السلعة', good.id]]) {
      assert.equal(await ratedAs(rater, key), name, `${label}: the rater is not shown whom they rated`);
      assert.equal(await ratedAs(subject, key), null, `${label}: the subject reads their own rating's door`);
      assert.equal(await ratedAs(S, key), null, `${label}: a stranger reads the door`);
      assert.equal(await ratedAs(null, key), null, `${label}: a guest reads the door`);
      // CONTROL: the rating is live and public: the door `review` names its rater to anyone, so the misses above are the door's own.
      assert.notEqual((await asApp(S, 'SELECT name FROM public_profile($1, $2)', ['review', key])).rows.length, 0, `${label}: not live`);
    }
  });

  test('through it, the subject\'s ratings list holds the rating, its reply under it, as their profile shows it', async () => {
    const g = await ratedGood();
    assert.equal((await asApp(g.O, 'SELECT outcome FROM listing_review_reply($1, $2)', [g.id, 'سعدت بتعاملك'])).rows[0].outcome, 'replied');
    const page = await inApp(g.T, (c) => publicRatings(c, 'rated', g.id));
    assert.ok(page, 'no page through the door');
    assert.deepEqual(page.items.filter((i) => i.id === g.id).map((i) => [i.kind, i.rate, i.body, i.reply, i.raterName]),
      [['good', 4, 'تعامل جيد', 'سعدت بتعاملك', 'آخذ']]);
    assert.equal(await inApp(g.O, (c) => publicRatings(c, 'rated', g.id)), null, 'the subject reads the list through their rating\'s door');
    assert.equal(await inApp(null, (c) => publicRatings(c, 'rated', g.id)), null, 'a guest reads the list through the door');
  });

  test('every miss names nobody: a rating taken down, a subject deleted or suspended, a key of the wrong shape, none at all', async () => {
    const down = await ratedGood();
    await inEtl('UPDATE listing_reviews SET deleted_at = now() WHERE id = $1', [down.id]);
    assert.equal(await ratedAs(down.T, down.id), null, 'a taken-down rating');
    const gone = await ratedGood();
    assert.equal(await ratedAs(gone.T, gone.id), 'صاحب', 'CONTROL: named before the deletion');
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone.O]);
    assert.equal(await ratedAs(gone.T, gone.id), null, 'a deleted subject');
    const away = await ratedGood();
    await inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [away.O]);
    try { assert.equal(await ratedAs(away.T, away.id), null, 'a suspended subject'); }
    finally { await inEtl('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [away.O]); }
    assert.equal(await ratedAs(away.T, away.id), 'صاحب', 'CONTROL: named again once the suspension is lifted');
    assert.equal(await ratedAs(away.T, 'not-a-rating'), null, 'a key of the wrong shape');
    assert.equal(await ratedAs(away.T, null), null, 'no key');
  });

  test('profile_subject is still nobody\'s to call, and the readers over it still the app\'s', async () => {
    const g = async (sig, who) => (await db.query("SELECT has_function_privilege($1, $2::regprocedure, 'EXECUTE') AS v", [who, sig])).rows[0].v;
    for (const who of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'public']) assert.equal(await g('profile_subject(text,text)', who), false, who);
    assert.equal(await g('public_profile(text,text)', 'mokawlon_app'), true);
  });
});

// =====================================================================================================================================
describe('J the push job and the inbox carry `ratingGiven` and the rating\'s id', () => {
  test('push_job hands the worker the place and the id; K1 gives the rater targetType `ratingGiven` and that targetId', async () => {
    const g = await ratedGood();
    // A device filed through a live sign-in (0294): the job answers only where a sign-in lives.
    const family = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING family_id`, [g.T])).rows[0].family_id;
    await db.query("INSERT INTO push_tokens (token, account_id, platform, legacy, family_id) VALUES ($1, $2, 'ios', false, $3)",
      [`${TAG}token-for-the-push-job-of-a-reply`, g.T, family]);
    await clear([g.O, g.T]);
    assert.equal((await asApp(g.O, 'SELECT outcome FROM listing_review_reply($1, $2)', [g.id, 'شكرًا لك'])).rows[0].outcome, 'replied');
    const { notice } = await theOne(g.T);
    await worker.query('BEGIN');
    let job;
    try {
      await worker.query("SELECT set_config('app.role','system',true)");
      job = (await worker.query('SELECT opens::text AS opens, target_type::text AS target_type, target_id, type::text AS type FROM push_job($1)', [notice])).rows;
      await worker.query('COMMIT');
    } catch (e) { await worker.query('ROLLBACK'); throw e; }
    assert.deepEqual(job, [{ opens: 'ratingGiven', target_type: null, target_id: g.id, type: 'newComment' }]);
    const k1 = await inApp(g.T, (c) => myNotifications(c));
    assert.deepEqual(k1.items.map((i) => [i.id, i.type, i.title, i.targetType, i.targetId]), [[notice, 'newComment', 'رد على تقييمك', 'ratingGiven', g.id]]);
  });
});

// =====================================================================================================================================
describe('M the file: each function is its last migration\'s statement with counted changes, and the file says nothing else', () => {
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
  const RATED = [
    '    -- 0460: the person a rating THE CALLER wrote is about, by that rating\'s id: the rater\'s way back from «رد على تقييمك» to the',
    '    -- rating and its reply. Nobody for anyone else, a guest included: a rating\'s id names its subject to its rater alone.',
    "    ELSIF p_door = 'rated' THEN",
    '      SELECT x.subject_id INTO v_id FROM (',
    '        SELECT r.subject_id FROM reviews r',
    '         WHERE r.id = v_key AND r.rater_id = app_account_id() AND r.deleted_at IS NULL',
    '        UNION ALL',
    '        SELECT r.subject_id FROM property_reviews r',
    '         WHERE r.id = v_key AND r.rater_id = app_account_id() AND r.deleted_at IS NULL',
    '        UNION ALL',
    '        SELECT r.subject_id FROM listing_reviews r',
    '         WHERE r.id = v_key AND r.rater_id = app_account_id() AND r.deleted_at IS NULL',
    '      ) x LIMIT 1;',
  ].join('\n');
  const COLS_NEW = 'INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)';
  const ROW_NEW = "          'ratingGiven', r.id, me, false);";
  const dealDoor = (board, col, declare) => ({
    name: `${board}_review_reply`, sig: `${board}_review_reply(uuid,text)`, swaps: [
      [declare, declare.replace(' v_chat uuid;', ''), 1],
      ["  -- 0450: the tap opens the chat the deal rated is shown in (deal_conversation, core's dealThreadSql); a pair with no chat keeps the old target.\n" +
        `  v_chat := deal_conversation(r.subject_id, r.rater_id, '${board}', r.${col});\n`,
      "  -- 0460: the tap opens THIS rating, its reply under it, on the rated person's ratings page (0450 opened the deal's chat,\n" +
        "  -- whose strip draws the rating and not its reply).\n", 1],
      ['INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, actor_id, by_system)', COLS_NEW, 1],
      ["          CASE WHEN v_chat IS NOT NULL THEN 'chat'::notification_target END, v_chat,\n" +
        "          CASE WHEN v_chat IS NULL THEN 'myChats'::notification_place END, me, false);", ROW_NEW, 1],
    ] });
  const FUNCTIONS = [
    { name: 'profile_subject', sig: 'profile_subject(text,text)', swaps: [
      ['      ) x LIMIT 1;\n    ELSE\n', `      ) x LIMIT 1;\n${RATED}\n    ELSE\n`, 1]] },
    { name: 'review_reply', sig: 'review_reply(uuid,text)', swaps: [
      ["  -- `NotificationEvents.reviewReplied`, to the rater; `newComment` is the wire type on purpose.\n",
        "  -- `NotificationEvents.reviewReplied`, to the rater; `newComment` is the wire type on purpose.\n" +
        "  -- 0460: the tap opens THIS rating, its reply under it, on the rated person's ratings page (it opened the replier's\n" +
        "  -- contractor page, which a customer who replies to a contractor's rating of them does not have: 0410 rates both ways).\n", 1],
      ['INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)', COLS_NEW, 1],
      ["          'worker', r.subject_id, me, false);", ROW_NEW, 1]] },
    dealDoor('property', 'property_id', 'DECLARE me uuid := app_account_id(); r property_reviews%ROWTYPE; v_text text; v_name text; v_chat uuid;'),
    dealDoor('listing', 'listing_id', 'DECLARE me uuid := app_account_id(); r listing_reviews%ROWTYPE; v_text text; v_name text; v_rater uuid; v_chat uuid;'),
  ];

  test('CONTROL: four functions, twelve counted changes', () => {
    assert.equal(FUNCTIONS.length, 4);
    assert.equal(FUNCTIONS.reduce((sum, w) => sum + w.swaps.reduce((s, [, , k]) => s + k, 0), 0), 12);
  });
  for (const w of FUNCTIONS) {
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

  test('the file replaces notifications_check1, then profile_subject with its comment, then the three doors with their grants, and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), FUNCTIONS.map((w) => w.name));
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    const want = ['ALTER', 'ALTER', 'CREATE OR REPLACE FUNCTION', 'COMMENT', 'REVOKE'];
    for (const _ of FUNCTIONS.slice(1)) want.push('CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]), want);
    assert.deepEqual([...top.matchAll(/^ALTER TABLE (\w+) (DROP|ADD) CONSTRAINT (\w+)/gm)].map((m) => m.slice(1).join(' ')),
      ['notifications DROP notifications_check1', 'notifications ADD notifications_check1']);
    // The constraint compares the place by its NAME: the enum's new literal would be refused in the deploy's one transaction.
    assert.match(sql, /CASE opens::text WHEN 'complaint' THEN target_id IS NOT NULL\s+WHEN 'ratingGiven' THEN target_id IS NOT NULL/);
    assert.doesNotMatch(sql, /'ratingGiven'::notification_place/);
  });

  test('grants and settings as installed: the three doors the app\'s alone; profile_subject nobody\'s, stable; each a definer of the owner on search_path = public', async () => {
    const row = async (sig) => (await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig])).rows[0];
    for (const w of FUNCTIONS.slice(1)) {
      assert.deepEqual(await row(w.sig), { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', app: true, worker: false, ro: false, public: false }, w.name);
    }
    assert.deepEqual(await row('profile_subject(text,text)'),
      { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 's', app: false, worker: false, ro: false, public: false });
    const said = (await db.query("SELECT obj_description('profile_subject(text,text)'::regprocedure, 'pg_proc') AS d")).rows[0].d;
    assert.match(said, /\(0460\) the door rated: the SUBJECT of a live rating of any kind that the caller wrote, by its id, for that rater alone/);
  });
});
