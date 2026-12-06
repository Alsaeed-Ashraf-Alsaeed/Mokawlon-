// منصة مقاولون — 0451 + 0452 (the owner, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of
// the notfcation , fo example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat»;
// «every notifcation should redirect to the exact location»): a notice about a quote, an account or a chat opens it.
//
//   V  the place: notification_place holds `myOffers` once, right after `myClosedChats` (the last of the reader's own lists), and
//      `ratings` stays the last; core's list says the same; 0451 is that one statement.
//   Q  a contractor's quote whose project went out of their reach, read in the inbox after each door the way production reaches it:
//      the customer's deletion (account_delete_confirm), suspension (account_suspend as an elevated moderator), withdrawal (core's
//      withdrawRequest) and a moderator's takedown (report_resolve): one project and several, each opening «عروضي» with no target; the
//      takedown undone still opens the project. K1 reports the place as the app reads it.
//   B  the customer back, by a lift and by the sweep: ONE project opens that project, two open «عروضي».
//   H  the other side of a live hire, at a suspension, a deletion and the return: a customer's opens «طلباتي», a contractor's «عروضي».
//   D  the deletion's voided proposal, both boards: the publisher's notice opens the deal's chat (the one about THIS advert, though the
//      pair has an older general chat), its receiver a party of it; a pair with no chat keeps the advert.
//   A  the account's own page: «تم توثيق هويتك عبر نفاذ» and both «تعذّر توثيق الهوية» through the API's doors and the worker's bind;
//      «انتهى إيقاف حسابك» by a lift and by the sweep; the moderators' «هوية نفاذ مكررة» unchanged, opening nothing. And the binding
//      refuses a call with no sealed identity by name, writing nothing (the null probe's finding on its first run over nafath_bind).
//   C  a chat's report: filed as both apps file it (the thread's id) and closed, the reporter's notice opens the chat; filed naming a
//      message, taken down and put back, the owner's two and the reporter's two open its chat; a chat the receiver is not one of the two
//      people of, a made-up id and none open the chats page, as before; the reporter's dedupe holds per chat.
//   M  the file: each writer is its last migration's statement with counted changes (0301's method, file against file), written here
//      apart from the migration; the installed texts are this file's; grants, settings and comments as installed.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myNotifications } from '../../core/src/notifications.ts';
import { withdrawRequest } from '../../core/src/request-write.ts';
import { fileReport } from '../../core/src/reports.ts';
import { sendMessage } from '../../core/src/chat.ts';
import { startNafath, claimNafath, settleNafath } from '../../core/src/nafath.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(HERE, '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by their names, not their numbers: a migration renumbered to make room keeps its test.
const PLACE = FILES.find((f) => f.endsWith('_a_contractors_offers_place.sql'));
const FILE = FILES.find((f) => f.endsWith('_a_notice_about_a_quote_an_account_or_a_chat_opens_its_place.sql'));
const CORE = readFileSync(join(HERE, '..', '..', 'core', 'src', 'notifications.ts'), 'utf8');

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q452-${process.pid}-`;
let db, app, worker, city, n = 0;
const modSession = new Map();

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role, the way withActor runs one; `work` gets a Queryer (core's shape). */
const inApp = async (who, work, role = 'user') => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role',$2,true), set_config('app.account_id',$1,true), set_config('app.session_id',$3,true)",
      [who ?? '', role, (role === 'moderator' && modSession.get(who)) || '']);
    const out = await work({ query: async (sql, params = []) => ({ rows: (await app.query(sql, [...params])).rows }) });
    await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asApp = (who, sql, params = []) => inApp(who, (c) => c.query(sql, params));
/** As an elevated moderator, on the app role: the way the API reaches a moderator's door (0437's). */
const asMod = (who, sql, params = []) => inApp(who, (c) => c.query(sql, params), 'moderator');

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM reports WHERE reporter_id IN (${mine}) OR reported_id IN (${mine})`,
      `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM engagements WHERE customer_id IN (${mine}) OR contractor_id IN (${mine})`,
      `DELETE FROM applications WHERE contractor_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM account_moderation WHERE account_id IN (${mine}) OR by_id IN (${mine})`,
      `DELETE FROM account_delete_codes WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(PLACE, 'the place\'s migration is not in the migrations directory under its name');
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL); worker = await connect(WORKER_URL);
  assert.deepEqual([(await app.query('SELECT current_user AS u')).rows[0].u, (await worker.query('SELECT current_user AS u')).rows[0].u],
    ['mokawlon_app', 'mokawlon_worker']);
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });
// The pair's meter (three proposals a day) is not what any test here is about.
beforeEach(async () => { await inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')"); });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour (0437's way). */
const moderator = async (name) => {
  const id = await mk(name);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};
/** An open, shown project of `customer` (0437's way). */
const project = async (customer, status = 'open') => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at)
   VALUES ($1, $2, 'ترميم واجهة مبنى', $3::request_status, now(), now(), CASE WHEN $3 = 'completed' THEN now() END) RETURNING id`, [customer, `q452-${process.pid}-${++n}`, status])).rows[0].id;
const quote = async (req, contractor) => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status) VALUES ($1, $2, 'عرض', 250000, 'pending') RETURNING id`,
  [req, contractor])).rows[0].id;
/** A LIVE hire through the customer's own door (0414's way). Returns the project. */
const hire = async (customer, contractor) => {
  const req = await project(customer);
  const q = await quote(req, contractor);
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  return req;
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
       RETURNING id`, [owner, `q452-${process.pid}-${++n}`, title, city])).rows[0].id;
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
      [owner, `q452-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q452-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const MAKE = { property, listing };
/** The pair's general chat, opened by `a` (J2 by account). */
const general = async (a, b) => (await asApp(a, 'SELECT conversation_open($1, $2, NULL) AS id', [b, ''])).rows[0].id;
/** `who` contacts the advert as J2 by advert does: the advert's own chat, then the contact. */
const chat = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
const propose = async (board, owner, ad, thread) => (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
const CODE = "sha256('452'::bytea)";
/** The app's own door to a deletion: a code in hand, the confirm (0435's way). */
const leave = async (id) => {
  await db.query('DELETE FROM account_delete_codes WHERE account_id = $1', [id]);
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [id]);
  assert.equal((await asApp(id, `SELECT outcome FROM account_delete_confirm(${CODE})`)).rows[0].outcome, 'deleted');
};
const suspend = (mod, who) => asMod(mod, 'SELECT account_suspend($1, $2, NULL)', [who, 'سلوك مخالف للشروط']);
const unsuspend = (mod, who) => asMod(mod, 'SELECT account_unsuspend($1, $2)', [who, 'انتهى السبب']);
/** The suspension's term has run out, and the sweep has not yet written it down; then the worker's sweep. */
const sweep = async (who) => {
  await db.query(`UPDATE accounts SET suspended_at = now() - interval '2 hours', suspended_until = now() - interval '1 hour' WHERE id = $1`, [who]);
  return (await worker.query('SELECT suspension_end_sweep(200) AS v')).rows[0].v;
};
/** A report as O1 files it (core's fileReport, as the app role), its id returned. */
const report = async (reporter, reported, kind, contentId) => {
  const out = await inApp(reporter, (c) => fileReport(c, { reportedUserId: reported, kind, reason: 'offensive', contentId, contentSummary: 'محتوى مسيء' }, null));
  assert.equal(out.outcome, 'filed');
  return out.id;
};
const close = (mod, rep, takedown) => asMod(mod, "SELECT report_resolve($1, 'resolved'::report_status, NULL, $2)", [rep, takedown]);
const putBack = (mod, rep) => asMod(mod, 'SELECT report_restore($1)', [rep]);

const COLS = 'type::text AS type, title, target_type::text AS target_type, target_id, opens::text AS opens, actor_id, by_system';
/** `who`'s notices with these titles, oldest first. */
const told = async (who, titles) => (await db.query(
  `SELECT ${COLS} FROM notifications WHERE account_id = $1 AND title = ANY($2) ORDER BY id`, [who, titles])).rows;
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
/** A notice that opens a place, by the system. */
const at = (type, title, place) => ({ type, title, target_type: null, target_id: null, opens: place, actor_id: null, by_system: true });
/** A notice that opens a row, by the system. */
const on = (type, title, kind, id) => ({ type, title, target_type: kind, target_id: id, opens: null, actor_id: null, by_system: true });
/** K1, as the app reads it: [title, targetType, targetId]. */
const k1 = async (who) => (await inApp(who, (c) => myNotifications(c, {}))).items.map((x) => [x.title, x.targetType, x.targetId]);

// =====================================================================================================================================
describe('V the place', () => {
  test('myOffers is right after myClosedChats, the last of the reader\'s own lists, once, and ratings follows them (0459 appended ratingGiven after it); core names it in the same place', async () => {
    const places = (await db.query('SELECT unnest(enum_range(NULL::notification_place))::text AS p')).rows.map((r) => r.p);
    assert.deepEqual(places.slice(-4), ['myClosedChats', 'myOffers', 'ratings', 'ratingGiven']);
    assert.equal(places.filter((p) => p === 'myOffers').length, 1);
    const core = /NOTIFICATION_PLACES = \[([\s\S]*?)\] as const/.exec(CORE)[1].match(/'([a-zA-Z]+)'/g).map((s) => s.slice(1, -1));
    assert.deepEqual(core, places, 'core\'s NOTIFICATION_PLACES is not the enum, in order');
  });
  test('the place\'s file is that one statement and its comments', () => {
    const code = readFileSync(join(MIGRATIONS, PLACE), 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n').trim();
    assert.equal(code, "ALTER TYPE notification_place ADD VALUE 'myOffers' AFTER 'myClosedChats';");
  });
});

// =====================================================================================================================================
describe('Q a quote whose project went out of the contractor\'s reach opens «عروضي»', () => {
  test('the customer leaves: one project, «تم إغلاق الطلب»; two, «تم إغلاق الطلبات»; each opens «عروضي», and K1 says so', async () => {
    const C = await mk('عميل يغادر'), K1 = await mk('مقاول على واحد', { contractor: true }), K2 = await mk('مقاول على اثنين', { contractor: true });
    const p1 = await project(C), p2 = await project(C);
    await quote(p1, K1); await quote(p1, K2); await quote(p2, K2);
    await clear([K1, K2]);
    await leave(C);
    const T = ['تم إغلاق الطلب', 'تم إغلاق الطلبات'];
    assert.deepEqual(await told(K1, T), [at('requestUpdate', 'تم إغلاق الطلب', 'myOffers')]);
    assert.deepEqual(await told(K2, T), [at('requestUpdate', 'تم إغلاق الطلبات', 'myOffers')]);
    assert.deepEqual(await k1(K1), [['تم إغلاق الطلب', 'myOffers', null]]);
  });

  test('the customer is suspended: one project, «الطلب غير متاح حاليًا»; two, «الطلبات غير متاحة حاليًا»; each opens «عروضي»', async () => {
    const mod = await moderator('مشرف'), C = await mk('عميل يوقف');
    const K1 = await mk('مقاول على واحد', { contractor: true }), K2 = await mk('مقاول على اثنين', { contractor: true });
    const p1 = await project(C), p2 = await project(C);
    await quote(p1, K1); await quote(p1, K2); await quote(p2, K2);
    await clear([K1, K2]);
    await suspend(mod, C);
    const T = ['الطلب غير متاح حاليًا', 'الطلبات غير متاحة حاليًا'];
    assert.deepEqual(await told(K1, T), [at('requestUpdate', 'الطلب غير متاح حاليًا', 'myOffers')]);
    assert.deepEqual(await told(K2, T), [at('requestUpdate', 'الطلبات غير متاحة حاليًا', 'myOffers')]);
  });

  test('the customer withdraws the project through core\'s door: «تم حذف الطلب» opens «عروضي», by the customer', async () => {
    const C = await mk('عميل يحذف'), K = await mk('مقاول', { contractor: true });
    const p = await project(C);
    await quote(p, K);
    await clear([K]);
    assert.equal(await inApp(C, (c) => withdrawRequest(c, p)), 'withdrawn');
    assert.deepEqual(await told(K, ['تم حذف الطلب']), [{ ...at('requestUpdate', 'تم حذف الطلب', 'myOffers'), actor_id: C, by_system: false }]);
    assert.deepEqual(await k1(K), [['تم حذف الطلب', 'myOffers', null]]);
  });

  // 0533 (MOD-CANCEL): a takedown of an OPEN project cancels it (its contractors are told by the cancel's W2, opening «عروضي» too; 0533's test holds the words) and is never put back;
  // the words below are what a takedown that only HIDES a project says, a completed one's.
  test('a moderator takes the project down (a completed one, only hidden): «لم يعد الطلب متاحًا» opens «عروضي»; put back, «عاد الطلب متاحًا» opens the project', async () => {
    const mod = await moderator('مشرف البلاغات'), C = await mk('عميل'), R = await mk('مُبلِّغ'), K = await mk('مقاول', { contractor: true });
    const p = await project(C, 'completed');
    await quote(p, K);
    const rep = await report(R, C, 'askedService', p);
    await clear([K]);
    await close(mod, rep, true);
    await putBack(mod, rep);
    assert.deepEqual(await told(K, ['لم يعد الطلب متاحًا', 'عاد الطلب متاحًا']),
      [at('moderation', 'لم يعد الطلب متاحًا', 'myOffers'), on('moderation', 'عاد الطلب متاحًا', 'request', p)]);
  });
});

// =====================================================================================================================================
describe('B the customer back: one project opens it, several open «عروضي»', () => {
  for (const how of ['lift', 'sweep']) {
    test(`by the ${how}: «عاد الطلب» opens THAT project, «عادت الطلبات» opens «عروضي»; K1 says so`, async () => {
      const mod = await moderator('مشرف'), C = await mk('عميل يعود');
      const K1 = await mk('مقاول على واحد', { contractor: true }), K2 = await mk('مقاول على اثنين', { contractor: true });
      const p1 = await project(C), p2 = await project(C);
      await quote(p1, K1); await quote(p2, K2); await quote(p1, K2);
      await suspend(mod, C);
      await clear([K1, K2, C]);
      if (how === 'lift') await unsuspend(mod, C); else assert.ok(await sweep(C) >= 1);
      const T = ['عاد الطلب', 'عادت الطلبات'];
      assert.deepEqual(await told(K1, T), [on('requestUpdate', 'عاد الطلب', 'request', p1)], 'one project: that project, not the other');
      assert.deepEqual(await told(K2, T), [at('requestUpdate', 'عادت الطلبات', 'myOffers')]);
      assert.deepEqual((await k1(K1)).filter(([t]) => T.includes(t)), [['عاد الطلب', 'request', p1]]);
    });
  }
});

// =====================================================================================================================================
describe('H the other side of a live hire: a customer\'s opens «طلباتي», a contractor\'s «عروضي»', () => {
  test('a suspended contractor\'s customer, and a suspended customer\'s contractor; both told of the return the same way', async () => {
    const mod = await moderator('مشرف'), K = await mk('مقاول يوقف', { contractor: true }), CA = await mk('عميله');
    const C = await mk('عميل يوقف'), KB = await mk('مقاوله', { contractor: true });
    await hire(CA, K); await hire(C, KB);
    await clear([CA, KB]);
    await suspend(mod, K); await suspend(mod, C);
    const AWAY = ['تعذّرت متابعة المشروع'], BACK = ['عاد الطرف الآخر'];
    assert.deepEqual(await told(CA, AWAY), [at('requestUpdate', 'تعذّرت متابعة المشروع', 'myRequests')]);
    assert.deepEqual(await told(KB, AWAY), [at('requestUpdate', 'تعذّرت متابعة المشروع', 'myOffers')]);
    await unsuspend(mod, K); await unsuspend(mod, C);
    assert.deepEqual(await told(CA, BACK), [at('requestUpdate', 'عاد الطرف الآخر', 'myRequests')]);
    assert.deepEqual(await told(KB, BACK), [at('requestUpdate', 'عاد الطرف الآخر', 'myOffers')]);
  });

  test('a customer who leaves: the hired contractor\'s «تعذّرت متابعة المشروع» opens «عروضي»; a contractor who leaves, the customer\'s «طلباتي»', async () => {
    const C = await mk('عميل يغادر'), KB = await mk('مقاوله', { contractor: true });
    const K = await mk('مقاول يغادر', { contractor: true }), CA = await mk('عميله');
    await hire(C, KB); await hire(CA, K);
    await clear([KB, CA]);
    await leave(C); await leave(K);
    assert.deepEqual(await told(KB, ['تعذّرت متابعة المشروع']), [at('requestUpdate', 'تعذّرت متابعة المشروع', 'myOffers')]);
    assert.deepEqual(await told(CA, ['تعذّرت متابعة المشروع']), [at('requestUpdate', 'تعذّرت متابعة المشروع', 'myRequests')]);
  });
});

// =====================================================================================================================================
for (const board of ['property', 'listing']) {
  describe(`D a ${board} proposal voided because the person named left opens the deal's chat`, () => {
    test('the publisher\'s «أُلغي طلب التأكيد» opens the chat about THIS advert, though the pair\'s general chat is older; its receiver is a party', async () => {
      const X = await mk('ناشر'), L = await mk('يغادر');
      const ad = await MAKE[board](X, 'إعلان للتجربة');
      const g = await general(L, X);
      const t = await chat(board, ad, X, L);
      assert.notEqual(g, t, 'CONTROL: the pair has two chats');
      assert.equal((await propose(board, X, ad, g)).outcome, 'proposed');
      await clear([X, L]);
      await leave(L);
      assert.deepEqual(await told(X, ['أُلغي طلب التأكيد']), [on('system', 'أُلغي طلب التأكيد', 'chat', t)]);
      const { rows: [c] } = await db.query('SELECT party_low, party_high FROM conversations WHERE id = $1', [t]);
      assert.ok([c.party_low, c.party_high].includes(X), 'the publisher is not a party of the chat named');
      assert.deepEqual((await k1(X)).filter(([title]) => title === 'أُلغي طلب التأكيد'), [['أُلغي طلب التأكيد', 'chat', t]]);
    });

    test('a pair with no chat at all (a planted deal) keeps the advert, as before', async () => {
      const X = await mk('ناشر'), L = await mk('يغادر بلا محادثة');
      const ad = await MAKE[board](X, 'بلا محادثة');
      await inEtl(`INSERT INTO ${board}_deals (${board}_id, owner_id, taker_id, ${board}_title) VALUES ($1, $2, $3, 'مزروعة')`, [ad, X, L]);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM conversations WHERE party_low = LEAST($1::uuid, $2::uuid) AND party_high = GREATEST($1::uuid, $2::uuid)', [X, L])).rows[0].n, 0,
        'CONTROL: the pair has no chat');
      await clear([X, L]);
      await leave(L);
      assert.deepEqual(await told(X, ['أُلغي طلب التأكيد']), [on('system', 'أُلغي طلب التأكيد', board, ad)]);
    });
  });
}

// =====================================================================================================================================
describe('A the account\'s own page', () => {
  const OK = 'تم توثيق هويتك عبر نفاذ', NO = 'تعذّر توثيق الهوية', DUP = 'هوية نفاذ مكررة';
  /** T1 and T2 through core's doors, as the API runs them: the transaction the worker is handed to bind. */
  const settled = async (who, hmac) => {
    const started = await inApp(who, (c) => startNafath(c, 'mock', null));
    assert.notEqual(started, 'rate_limited');
    const claimed = await inApp(null, (c) => claimNafath(c, started.state), 'anon');
    assert.equal(claimed.problem, null);
    await inApp(null, (c) => settleNafath(c, started.state, 'ok', { hmac, enc: randomBytes(24), name: 'اسم من نفاذ' }), 'anon');
    return claimed.id;
  };
  /** And the worker's bind, as bindIdentities issues it: the verdict. */
  const verify = async (who, hmac) =>
    (await worker.query('SELECT nafath_bind($1, $2, $3, $4) AS v', [await settled(who, hmac), hmac, randomBytes(24), 'اسم من نفاذ'])).rows[0].v;
  test('verified, an identity taken and an identity mismatched: the account\'s notices open its page; the moderators\' opens nothing', async () => {
    const mod = await moderator('مشرف نفاذ'), A = await mk('صاحب الهوية'), B = await mk('حساب آخر');
    const H1 = randomBytes(32), H2 = randomBytes(32);
    await clear([A, B, mod]);
    assert.equal(await verify(A, H1), 'verified');
    assert.equal(await verify(B, H1), 'identity_taken');
    assert.equal(await verify(A, H2), 'identity_mismatch');
    assert.deepEqual(await told(A, [OK, NO]), [at('system', OK, 'account'), at('system', NO, 'account')]);
    assert.deepEqual(await told(B, [OK, NO]), [at('system', NO, 'account')]);
    assert.deepEqual(await told(mod, [DUP]), [at('system', DUP, null), at('system', DUP, null)], 'the moderators\' notice moved');
    assert.deepEqual((await k1(A)).filter(([t]) => t === OK), [[OK, 'account', null]]);
  });

  test('a binding with no sealed identity is refused by name and writes nothing: no identity, no notice, the transaction still to bind', async () => {
    const A = await mk('بلا نسخة مختومة');
    const txn = await settled(A, randomBytes(32));
    await clear([A]);
    const e = await worker.query('SELECT nafath_bind($1, $2, NULL, $3) AS v', [txn, randomBytes(32), 'اسم'])
      .then(() => ({ code: null, constraint: null }), (err) => ({ code: err.code, constraint: err.constraint ?? null }));
    assert.deepEqual(e, { code: '22023', constraint: 'nafath_identity_required' });
    assert.equal((await db.query('SELECT count(*)::int AS n FROM account_identity WHERE account_id = $1', [A])).rows[0].n, 0, 'an identity was bound');
    assert.deepEqual(await told(A, [OK, NO]), [], 'the account was told');
    assert.equal((await db.query('SELECT outcome FROM nafath_transactions WHERE id = $1', [txn])).rows[0].outcome, 'ok', 'the transaction moved');
    // CONTROL: the same transaction, with the sealed identity, binds.
    assert.equal((await worker.query('SELECT nafath_bind($1, $2, $3, $4) AS v', [txn, randomBytes(32), randomBytes(24), 'اسم'])).rows[0].v, 'verified');
  });

  test('«انتهى إيقاف حسابك» by a lift and by the sweep opens the account\'s page', async () => {
    const mod = await moderator('مشرف'), A = await mk('يرفع إيقافه'), B = await mk('ينتهي إيقافه');
    await suspend(mod, A); await suspend(mod, B);
    await clear([A, B]);
    await unsuspend(mod, A);
    assert.ok(await sweep(B) >= 1);
    for (const who of [A, B]) assert.deepEqual(await told(who, ['انتهى إيقاف حسابك']), [at('moderation', 'انتهى إيقاف حسابك', 'account')]);
  });
});

// =====================================================================================================================================
describe('C a chat\'s report opens the chat', () => {
  const SEEN = 'راجعنا بلاغك', AGAIN = 'أُعيد النظر في بلاغك', DOWN = 'تم إخفاء محتوى لك بعد مراجعة بلاغ', BACK = 'أُعيد محتواك بعد المراجعة';
  let mod, X, Y, Z, thread, other, msg;
  before(async () => {
    mod = await moderator('مشرف البلاغات'); X = await mk('مُبلِّغ'); Y = await mk('مرسل'); Z = await mk('غريب');
    thread = await general(Y, X);
    other = await general(Z, Y);
    const sent = await inApp(Y, (c) => sendMessage(c, thread, 'رسالة سيُبلَّغ عنها'));
    assert.equal(sent.outcome, 'sent');
    msg = sent.id;
  });

  test('filed as both apps file it, the thread\'s id: closed, the reporter\'s notice opens the chat; K1 says so', async () => {
    const rep = await report(X, Y, 'chatMessage', thread);
    await clear([X, Y]);
    await close(mod, rep, false);
    assert.deepEqual(await told(X, [SEEN]), [{ ...on('moderation', SEEN, 'chat', thread) }]);
    assert.deepEqual(await k1(X), [[SEEN, 'chat', thread]]);
    assert.deepEqual(await told(Y, [DOWN, BACK]), [], 'CONTROL: nothing was taken down, so the owner is not told');
  });

  test('filed naming a message, taken down and put back: the owner\'s two and the reporter\'s two open its chat', async () => {
    const rep = await report(X, Y, 'chatMessage', msg);
    await clear([X, Y]);
    await close(mod, rep, true);
    assert.ok((await db.query('SELECT deleted_at FROM messages WHERE id = $1', [msg])).rows[0].deleted_at, 'CONTROL: the message was taken down');
    await putBack(mod, rep);
    assert.deepEqual(await told(Y, [DOWN, BACK]), [on('moderation', DOWN, 'chat', thread), on('moderation', BACK, 'chat', thread)]);
    assert.deepEqual(await told(X, [SEEN, AGAIN]), [on('moderation', SEEN, 'chat', thread), on('moderation', AGAIN, 'chat', thread)]);
  });

  test('a receiver who is not one of the chat\'s two people, a made-up id and no id: the chats page, as before', async () => {
    // Z names the X-Y chat, and a message in it: Z is in neither.
    const byThread = await report(Z, Y, 'chatMessage', thread), byMessage = await report(Z, Y, 'chatMessage', msg);
    await clear([Z, Y]);
    await close(mod, byThread, false);
    assert.deepEqual(await told(Z, [SEEN]), [at('moderation', SEEN, 'myChats')]);
    await clear([Z, Y]);
    await close(mod, byMessage, true);
    await putBack(mod, byMessage);
    assert.deepEqual(await told(Z, [SEEN, AGAIN]), [at('moderation', SEEN, 'myChats'), at('moderation', AGAIN, 'myChats')]);
    assert.deepEqual(await told(Y, [DOWN, BACK]), [on('moderation', DOWN, 'chat', thread), on('moderation', BACK, 'chat', thread)],
      'the owner is a party, whoever reported it');
    for (const content of [randomUUID(), null]) {
      const rep = await report(X, Y, 'chatMessage', content);
      await clear([X]);
      await close(mod, rep, false);
      assert.deepEqual(await told(X, [SEEN]), [at('moderation', SEEN, 'myChats')], `content ${content}`);
    }
  });

  test('a loaded message whose sender is not one of its chat\'s two people: the owner\'s notices open the chats page', async () => {
    // The loader writes history as it was (trg_messages_insert lets ETL mode through), so such a row can exist: Z's message in X-Y.
    const stray = (await inEtl("INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1, $2, 'رسالة محمّلة') RETURNING id", [thread, Z])).rows[0].id;
    const rep = await report(X, Z, 'chatMessage', stray);
    await clear([X, Z]);
    await close(mod, rep, true);
    await putBack(mod, rep);
    assert.deepEqual(await told(Z, [DOWN, BACK]), [at('moderation', DOWN, 'myChats'), at('moderation', BACK, 'myChats')]);
    assert.deepEqual(await told(X, [SEEN, AGAIN]), [on('moderation', SEEN, 'chat', thread), on('moderation', AGAIN, 'chat', thread)]);
  });

  test('the reporter\'s dedupe holds per chat: two reports of one chat, closed, tell once; a report of another chat tells again', async () => {
    const XZ = await general(Z, X);
    const r1 = await report(X, Y, 'chatMessage', thread), r2 = await report(X, Y, 'chatMessage', thread), r3 = await report(X, Z, 'chatMessage', XZ);
    await clear([X]);
    for (const r of [r1, r2, r3]) await close(mod, r, false);
    assert.deepEqual(await told(X, [SEEN]), [on('moderation', SEEN, 'chat', thread), on('moderation', SEEN, 'chat', XZ)]);
    assert.ok(other, 'CONTROL: the stranger has a chat of their own');
  });
});

// =====================================================================================================================================
describe('M the file: each writer is its last migration\'s statement with counted changes, and the file says nothing else', () => {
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
  const PLACE_COLS = '  INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n';
  const HIRE = [
    [`BEGIN\n${PLACE_COLS}`, "BEGIN\n  -- 0452: a customer's side opens «طلباتي», a contractor's «عروضي» (myOffers, 0451); until 0452 a contractor's opened nothing.\n" + PLACE_COLS, 1],
    ["         CASE WHEN bool_or(h.is_customer) THEN 'myRequests'::notification_place END, true\n",
      "         CASE WHEN bool_or(h.is_customer) THEN 'myRequests' ELSE 'myOffers' END::notification_place, true\n", 1],
  ];
  const CHAT_OF_MESSAGE = (who) => '      SELECT c.id INTO v_target_id FROM messages m JOIN conversations c ON c.id = m.conversation_id\n'
    + `       WHERE m.id = r.content_id AND r.${who} IN (c.party_low, c.party_high);\n`
    + "      IF v_target_id IS NULL THEN v_place := 'myChats'; ELSE v_target := 'chat'; END IF;\n";
  const WRITERS = [
    { name: 'account_delete', sig: 'account_delete(uuid)', app: false, worker: false, swaps: [
      ["and a tap opens the ad: 0398's words for the other\n", "and a tap opens the chat: 0398's words for the other\n", 1],
      ['  -- `accounts` takes their ads off the boards, and the void triggers tell each person named.\n',
        '  -- `accounts` takes their ads off the boards, and the void triggers tell each person named.\n'
        + "  -- 0452: the chat is the one the deal is shown in (deal_conversation, as 0450's void triggers read it), whose room says the\n"
        + '  -- leaver is gone (0442); a pair with no chat keeps the ad, the target until 0452.\n', 1],
      ...['property', 'listing'].map((k) => [`    RETURNING owner_id, ${k}_id, ${k}_title),\n`,
        `    RETURNING owner_id, ${k}_id, ${k}_title, deal_conversation(owner_id, taker_id, '${k}', ${k}_id) AS chat),\n`, 1]),
      ['  voided (owner_id, target_type, target_id, title) AS (\n', '  voided (owner_id, target_type, target_id, title, chat) AS (\n', 1],
      ['property_id, property_title FROM voided_properties\n', 'property_id, property_title, chat FROM voided_properties\n', 1],
      ['listing_id, listing_title FROM voided_listings)\n', 'listing_id, listing_title, chat FROM voided_listings)\n', 1],
      ['         v.target_type, v.target_id, true\n',
        "         CASE WHEN v.chat IS NULL THEN v.target_type ELSE 'chat'::notification_target END, coalesce(v.chat, v.target_id), true\n", 1],
      ["    -- nothing: the places have no list of a contractor's own quotes, and the project is hidden from them now.\n"
        + '    INSERT INTO notifications (account_id, type, title, body, by_system)\n',
        "    -- «عروضي» (0452: `myOffers`, 0451), the contractor's own quotes, where each stays listed: the project is hidden from them now.\n"
        + '    INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n', 1],
      ["ELSE 'أُغلقت الطلبات التي قدّمت عليها' END,\n           true\n", "ELSE 'أُغلقت الطلبات التي قدّمت عليها' END,\n           'myOffers'::notification_place, true\n", 1],
    ] },
    { name: 'account_suspended_tells_applicants', sig: 'account_suspended_tells_applicants(uuid)', app: false, worker: false, swaps: [
      ['BEGIN\n  INSERT INTO notifications (account_id, type, title, body, by_system)\n',
        "BEGIN\n  -- 0452: a tap opens «عروضي» (myOffers, 0451), the contractor's own quotes, where each stays listed while its project is hidden.\n" + PLACE_COLS, 1],
      ["وقد تعود لاحقًا' END,\n         true\n", "وقد تعود لاحقًا' END,\n         'myOffers'::notification_place, true\n", 1],
    ] },
    { name: 'request_withdraw_tells_applicants', sig: 'request_withdraw_tells_applicants(uuid)', app: true, worker: false, swaps: [
      ["  -- No target, as the phone's notice had none: there is no project left to open.\n"
        + '  INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)\n',
        "  -- No project is left to open (the phone's notice had no target), but the quote is still in «عروضي»: a tap opens that (0452).\n"
        + '  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)\n', 1],
      ["' الطلب الذي قدّمت عليه', me, false\n", "' الطلب الذي قدّمت عليه', 'myOffers'::notification_place, me, false\n", 1],
    ] },
    { name: 'account_back_tells_counterparties', sig: 'account_back_tells_counterparties(uuid[])', app: false, worker: false, swaps: [
      ...HIRE,
      ['  INSERT INTO notifications (account_id, type, title, body, by_system)\n',
        '  -- 0452: one project opens that project, on the board again; several open «عروضي» (myOffers, 0451), where each is listed.\n'
        + '  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)\n', 1],
      ["ELSE 'الطلبات التي قدّمت عليها متاحة من جديد' END,\n         true\n",
        "ELSE 'الطلبات التي قدّمت عليها متاحة من جديد' END,\n         CASE WHEN q.projects = 1 THEN 'request'::notification_target END,\n"
        + "         CASE WHEN q.projects = 1 THEN q.project END,\n         CASE WHEN q.projects > 1 THEN 'myOffers'::notification_place END,\n         true\n", 1],
      ['count(DISTINCT o.request_id) AS projects\n', 'count(DISTINCT o.request_id) AS projects, (array_agg(o.request_id))[1] AS project\n', 1],
    ] },
    { name: 'account_away_tells_hires', sig: 'account_away_tells_hires(uuid)', app: false, worker: false, swaps: HIRE },
    { name: 'report_tells_owner', sig: 'report_tells_owner(uuid,boolean)', app: false, worker: false, swaps: [
      ["    WHEN 'chatMessage' THEN v_what := 'رسالتك'; v_place := 'myChats';\n",
        "    -- 0452: the chat the message is in (a takedown names a message, which report_resolve holds to be the owner's), when the owner\n"
        + '    -- is one of its two people; else the chats page, as before.\n'
        + `    WHEN 'chatMessage' THEN v_what := 'رسالتك';\n${CHAT_OF_MESSAGE('reported_id')}`, 1],
      ['taken down, the tap opens nothing, as the page is not there\n', 'taken down, the tap opens «عروضي», as the page is not there\n', 1],
      ['    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)\n',
        '    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)\n', 1],
      ['           CASE WHEN p_restored THEN q.id END,\n           true\n',
        "           CASE WHEN p_restored THEN q.id END,\n           -- 0452: «عروضي» (myOffers, 0451), the contractor's own quotes, where this one is still listed; until 0452, nothing.\n"
        + "           CASE WHEN NOT p_restored THEN 'myOffers'::notification_place END,\n           true\n", 1],
    ] },
    { name: 'nafath_bind', sig: 'nafath_bind(uuid,bytea,bytea,text)', app: false, worker: true, swaps: [
      ["  END IF;\n  SELECT * INTO t FROM nafath_transactions WHERE id = p_transaction AND outcome = 'ok' FOR UPDATE;\n",
        "  END IF;\n  -- 0452: the sealed identity is the binding's, as the settlement requires it (nafath_identity_required). Without it a call bound\n"
        + "  -- an identity with no sealed copy (the suite's null probe, its first run over this door); the worker never sends one.\n"
        + "  IF p_enc IS NULL THEN\n    RAISE EXCEPTION 'a binding carries the sealed identity' USING ERRCODE = '22023', CONSTRAINT = 'nafath_identity_required';\n"
        + "  END IF;\n  SELECT * INTO t FROM nafath_transactions WHERE id = p_transaction AND outcome = 'ok' FOR UPDATE;\n", 1],
      ["  IF verdict = 'verified' THEN\n    INSERT INTO notifications (account_id, type, title, body, by_system)\n",
        "  IF verdict = 'verified' THEN\n    -- 0452: a tap opens the account's own page (`account`), where its verification shows; the refusal below opens it too.\n"
        + '    INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n', 1],
      ["ويمكنك الآن نشر الإعلانات العقارية.', true);\n", "ويمكنك الآن نشر الإعلانات العقارية.', 'account', true);\n", 1],
      ["  ELSE\n    INSERT INTO notifications (account_id, type, title, body, by_system)\n    VALUES (t.account_id, 'system', 'تعذّر توثيق الهوية',\n",
        "  ELSE\n    INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n    VALUES (t.account_id, 'system', 'تعذّر توثيق الهوية',\n", 1],
      ["لا تطابق الهوية المسجلة لهذا الحساب.' END, true);\n", "لا تطابق الهوية المسجلة لهذا الحساب.' END, 'account', true);\n", 1],
      ["    -- another account's, or an account asserting an identity other than the one it holds.\n",
        "    -- another account's, or an account asserting an identity other than the one it holds.\n"
        + '    -- 0452: it still opens nothing: no screen of the app shows a moderator an account, and the notice names none.\n', 1],
    ] },
    { name: 'account_unsuspend', sig: 'account_unsuspend(uuid,text)', app: true, worker: false, swaps: [
      ["  IF subject.deleted_at IS NULL THEN\n    INSERT INTO notifications (account_id, type, title, body, by_system)\n"
        + "    VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true);\n",
        "  IF subject.deleted_at IS NULL THEN\n    -- 0452: a tap opens the account's own page (`account`), as the end by time does.\n"
        + '    INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n'
        + "    VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', 'account', true);\n", 1],
    ] },
    { name: 'suspension_end_sweep', sig: 'suspension_end_sweep(integer)', app: false, worker: true, swaps: [
      ['  ), told AS (\n    INSERT INTO notifications (account_id, type, title, body, by_system)\n'
        + "    SELECT id, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true\n",
        "  ), told AS (\n    -- 0452: a tap opens the account's own page (`account`), as a lift's does.\n"
        + '    INSERT INTO notifications (account_id, type, title, body, opens, by_system)\n'
        + "    SELECT id, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', 'account', true\n", 1],
    ] },
    { name: 'report_tells_reporter', sig: 'report_tells_reporter(uuid)', app: false, worker: false, swaps: [
      ["    WHEN 'chatMessage' THEN v_what := 'رسالة'; v_place := 'myChats';\n",
        '    -- 0452: the chat reported, when the reporter is one of its two people: the chat itself, as both apps report one (content_id\n'
        + "    -- is the thread's id), or the chat the message named is in; else the chats page, as before.\n"
        + "    WHEN 'chatMessage' THEN v_what := 'رسالة';\n"
        + '      SELECT c.id INTO v_target_id FROM conversations c\n'
        + '       WHERE c.id = coalesce((SELECT m.conversation_id FROM messages m WHERE m.id = r.content_id), r.content_id)\n'
        + '         AND r.reporter_id IN (c.party_low, c.party_high);\n'
        + "      IF v_target_id IS NULL THEN v_place := 'myChats'; ELSE v_target := 'chat'; END IF;\n", 1],
    ] },
    { name: 'report_restore_tells_reporter', sig: 'report_restore_tells_reporter(uuid)', app: false, worker: false, swaps: [
      ["    WHEN 'chatMessage' THEN v_what := 'رسالة'; v_place := 'myChats';\n",
        '    -- 0452: the chat the message is in (a restore undoes a takedown, which names a message), when the reporter is one of its two\n'
        + '    -- people; else the chats page, as before.\n'
        + `    WHEN 'chatMessage' THEN v_what := 'رسالة';\n${CHAT_OF_MESSAGE('reporter_id')}`, 1],
    ] },
  ];

  test('CONTROL: eleven writers, thirty-five counted changes', () => {
    assert.equal(WRITERS.length, 11);
    assert.equal(WRITERS.reduce((sum, w) => sum + w.swaps.reduce((s, [, , k]) => s + k, 0), 0), 35);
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
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [w.name]);
      assert.equal(rows.length, 1, `exactly one ${w.name} is installed`);
      assert.equal(rows[0].prosrc, lastDefinition(w.name, FILES).body, 'the installed text is not the last migration\'s');
    });
  }

  test('the file defines the eleven, in that order, each with its grant, and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), WRITERS.map((w) => w.name));
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;/g, 'AS <body>;');
    const want = [];
    for (const w of WRITERS) want.push('CREATE OR REPLACE FUNCTION', 'REVOKE', ...(w.app || w.worker ? ['GRANT'] : []));
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]), want);
  });

  test('grants and settings as installed: definers of the owner, search_path = public, volatile; who may execute each, as before', async () => {
    for (const w of WRITERS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [w.sig]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', app: w.app, worker: w.worker, ro: false, public: false }, w.name);
    }
  });

  test('the comments: as the last migration left them (none named a target; a later file may rewrite one, 0538), and this file writes none', async () => {
    /** The literal of the last `COMMENT ON FUNCTION <name>(…) IS '…';` in any migration, its quotes undone and its adjacent literals joined (0450's). It read only the files BEFORE this one until 0538 rewrote `report_tells_owner`'s comment (the database holds the last comment written, so a pin on an earlier file's reading is red the day a later file writes one); that this file writes none is the next test's (`the file defines the eleven … and writes nothing else`). */
    const lastComment = (sig) => {
      let found = null;
      const name = sig.slice(0, sig.indexOf('('));
      for (const f of FILES) {
        const sql = readFileSync(join(MIGRATIONS, f), 'utf8');
        for (const m of sql.matchAll(new RegExp(`^COMMENT ON FUNCTION (?:public\\.)?${name}\\([^)]*\\) IS`, 'gm'))) {
          let i = sql.indexOf("'", m.index), text = '';
          for (;;) {
            let j = i + 1;
            for (;;) { const q = sql.indexOf("'", j); if (sql[q + 1] === "'") { j = q + 2; } else { text += sql.slice(i + 1, q).replaceAll("''", "'"); i = q; break; } }
            const rest = /^\s*/.exec(sql.slice(i + 1))[0];
            if (sql[i + 1 + rest.length] === "'" && rest.includes('\n')) { i = i + 1 + rest.length; continue; }
            break;
          }
          found = text;
        }
      }
      return found;
    };
    for (const w of WRITERS) {
      const { rows: [r] } = await db.query("SELECT obj_description($1::regprocedure, 'pg_proc') AS c", [w.sig]);
      assert.equal(r.c, lastComment(w.sig), `${w.sig}: the comment is not as its last migration left it`);
      if (r.c !== null) assert.doesNotMatch(r.c, /opens|myChats|myOffers|myRequests|«عروضي»/, `${w.sig}: its comment names a target`);
    }
  });
});
