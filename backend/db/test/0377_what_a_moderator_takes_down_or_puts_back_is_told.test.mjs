// منصة مقاولون — 0377 (NOTIFY-ALL C): the owner of what a moderator takes down, puts back or deletes is told, by the
// platform, in words that carry no moderator's note, never to the reporter; a takedown's tap opens the owner's own list
// for the kind (the hidden row's page is gone), a restore's opens the content itself.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183688', contractor: '+966552183689', reporter: '+966552183690', moderator: '+966552183691', gone: '+966552183692' };
let db, app, ids = {}, modSession;
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
    if (k === 'contractor') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [ids.moderator])).rows[0];
  modSession = s.id;
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [ids.moderator, s.id, s.family_id]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asModerator = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [ids.moderator, modSession]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const file = async (who, reported, kind, content) => {
  const id = randomUUID();
  await asApp(who, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
    VALUES ($1, app_account_id(), $2, $3::report_kind, 'offensive', $4, 'مشي')`, [id, reported, kind, content]);
  return id;
};
const TITLES = ['تم إخفاء محتوى لك بعد مراجعة بلاغ', 'أُعيد محتواك بعد المراجعة', 'تم حذف تقييمك بعد المراجعة'];
const told = async (who) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, opens::text, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND title = ANY($2) ORDER BY id`, [who, TITLES])).rows;
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
let n = 0;
// 0533 (MOD-CANCEL): a takedown of a project that was PUBLISHED and is open now CANCELS it (its own words, 0533's test holds them), and a cancelled project is
// never put back. What 0377 holds is the takedown that only HIDES a project, and its restore: a COMPLETED one, which a cancel does not take.
const request = async (who = ids.customer, status = 'completed') => (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at)
  VALUES ($1, $2, 'ترميم واجهة المنزل', $3::request_status, now(), now(), CASE WHEN $3 = 'completed' THEN now() END) RETURNING id`, [who, `c-${process.pid}-${++n}`, status])).rows[0].id;
/** A property with its three photographs, in one transaction (0080's deferred rule, as 0080's tests build one). */
const property = async () => {
  await db.query('BEGIN');
  try {
    const { rows: [r] } = await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry, location)
       VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200077', '2027-01-01', point(46.7, 24.7)) RETURNING id`,
      [ids.customer, `c-p-${process.pid}-${++n}`]);
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [r.id]);
    await db.query('COMMIT'); return r.id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const review = async () => {
  const req = await request(ids.customer, 'open');                                     // a hire needs a project open for quotes (0533: the default fixture is now a hide-only completed one)
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await finishAsHistory(db, req);   // a hire is rated once it has ended (0389); ended as history (0491)
  return (await asApp(ids.customer, 'SELECT review_write($1, $2, 4, $3, NULL::jsonb) AS id', [ids.contractor, req, 'عمل جيد'])).rows[0].id;
};

describe('0377 a takedown and its undoing tell the owner', () => {
  test('C2 then C3 on a request: hidden opens the owner\'s requests, back opens the request; the platform\'s, no note, not the reporter', async () => {
    await forget();
    const req = await request();
    const rep = await file(ids.reporter, ids.customer, 'askedService', req);
    await asModerator("SELECT report_resolve($1, 'resolved', 'ملاحظة المشرف الخاصة', true)", [rep]);
    assert.deepEqual(await told(ids.customer), [{ type: 'moderation', title: 'تم إخفاء محتوى لك بعد مراجعة بلاغ', body: 'أُخفي طلبك بعد مراجعة بلاغ عليه.',
      target_type: null, target_id: null, opens: 'myRequests', actor_id: null, by_system: true }]);
    await asModerator("SELECT report_restore($1, 'ملاحظة المشرف الخاصة')", [rep]);
    const [, back] = await told(ids.customer);
    assert.deepEqual(back, { type: 'moderation', title: 'أُعيد محتواك بعد المراجعة', body: 'أُعيد طلبك بعد المراجعة.',
      target_type: 'request', target_id: req, opens: null, actor_id: null, by_system: true });
    assert.deepEqual([await told(ids.reporter), await told(ids.moderator)], [[], []], 'the reporter or the moderator was told');
    const { rows } = await db.query("SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND body LIKE '%ملاحظة المشرف%'", [ids.customer]);
    assert.equal(rows[0].n, 0, 'the moderator\'s note travelled');
  });

  test('a property\'s takedown is its own type and list; a second report on content already hidden, or a report closed without one, tells nobody', async () => {
    await forget();
    const p = await property();
    const first = await file(ids.reporter, ids.customer, 'property', p);
    const second = await file(ids.contractor, ids.customer, 'property', p);
    const none = await file(ids.reporter, ids.customer, 'property', p);
    await asModerator("SELECT report_resolve($1, 'dismissed', NULL, false)", [none]);
    assert.deepEqual(await told(ids.customer), [], 'a report closed without a takedown told the owner');
    await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [first]);
    await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [second]);
    assert.deepEqual((await told(ids.customer)).map((r) => [r.type, r.body, r.opens]),
      [['moderation', 'أُخفي إعلانك العقاري بعد مراجعة بلاغ عليه.', 'myProperties']]);
    // The second report took nothing down, so its restore has nothing to put back — refused, and told nobody.
    await assert.rejects(() => asModerator('SELECT report_restore($1)', [second]), (e) => e.constraint === 'restore_nothing');
    await asModerator('SELECT report_restore($1)', [first]);
    assert.deepEqual((await told(ids.customer)).map((r) => [r.target_type, r.target_id]), [[null, null], ['property', p]]);
  });

  test('a restore that puts nothing back (the content shown again some other way) tells nobody', async () => {
    await forget();
    const req = await request();
    const rep = await file(ids.reporter, ids.customer, 'askedService', req);
    await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('UPDATE requests SET deleted_at = NULL WHERE id = $1', [req]); await db.query('COMMIT');
    await asModerator('SELECT report_restore($1)', [rep]);
    assert.deepEqual((await told(ids.customer)).map((r) => r.title), ['تم إخفاء محتوى لك بعد مراجعة بلاغ']);
  });

  test('a review: taken down and back both open the reviewed contractor; C4 review_delete tells its writer once, the same page, no reason', async () => {
    await forget();
    const rid = await review();
    const rep = await file(ids.contractor, ids.customer, 'review', rid);
    await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
    await asModerator('SELECT report_restore($1)', [rep]);
    assert.deepEqual((await told(ids.customer)).map((r) => [r.type, r.body, r.target_type, r.target_id, r.opens]), [
      ['moderation', 'أُخفي تقييمك بعد مراجعة بلاغ عليه.', 'worker', ids.contractor, null],
      ['moderation', 'أُعيد تقييمك بعد المراجعة.', 'worker', ids.contractor, null]]);
    await forget();
    await asModerator("SELECT review_delete($1, 'سبب المشرف الخاص')", [rid]);
    await asModerator("SELECT review_delete($1, 'سبب المشرف الخاص')", [rid]);
    assert.deepEqual(await told(ids.customer), [{ type: 'moderation', title: 'تم حذف تقييمك بعد المراجعة', body: 'حذفت الإدارة تقييمك بعد مراجعته.',
      target_type: 'worker', target_id: ids.contractor, opens: null, actor_id: null, by_system: true }]);
    // `told` reads the WRITER's three titles only. Since 0400 the reviewed contractor has a notice of their own, under another
    // title (0400's test holds its words); what this holds is that they were not sent the writer's.
    assert.deepEqual(await told(ids.contractor), [], 'the reviewed contractor was sent the writer\'s notice');
  });

  test('an owner whose account is deleted is told nothing', async () => {
    await forget();
    for (const status of ['completed', 'open']) {                                      // hidden only, and (0533) cancelled
      await forget();
      const req = await request(ids.gone, status);
      const rep = await file(ids.reporter, ids.gone, 'askedService', req);
      await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.gone]);
      await asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
      assert.deepEqual(await told(ids.gone), [], status);
      assert.equal(Number((await db.query('SELECT count(*) AS c FROM notifications WHERE account_id = $1', [ids.gone])).rows[0].c), 0, `${status}: a notice of any kind was written to a deleted account`);
      await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.gone]);
    }
  });

  test('the places are added, and who may call what: the doors are the app\'s, the helper nobody\'s', async () => {
    const places = (await db.query('SELECT unnest(enum_range(NULL::notification_place))::text AS p')).rows.map((r) => r.p);
    for (const p of ['myProperties', 'myListings', 'myAds', 'myRequests', 'myPortfolio', 'myChats']) assert.ok(places.includes(p), p);
    const g = async (f, who) => (await db.query(`SELECT has_function_privilege($1, $2, 'EXECUTE') AS v`, [who, f])).rows[0].v;
    for (const f of ['report_resolve(uuid,report_status,text,boolean)', 'report_restore(uuid,text)', 'review_delete(uuid,text)']) {
      assert.deepEqual([await g(f, 'mokawlon_app'), await g(f, 'mokawlon_worker'), await g(f, 'mokawlon_ro')], [true, false, false], f);
    }
    assert.deepEqual(await Promise.all(['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro'].map((r) => g('report_tells_owner(uuid,boolean)', r))), [false, false, false]);
    assert.equal((await db.query("SELECT has_function_privilege('public', 'report_tells_owner(uuid,boolean)', 'EXECUTE') AS v")).rows[0].v, false);
  });
});
