// منصة مقاولون — 0374 (TAP GAP part 1): a notice about no one row names the page it opens. The place set is core's,
// the constraint keeps a row to a content target or a place, every writer of such a notice names its place, the
// rows already written are given theirs by the migration's own statements, the push job carries it, and the app
// reads it as the caller.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { mod: '+966552183672', seller: '+966552183673', reporter: '+966552183674', fresh: '+966552183675', reader: '+966552183676' };
const MIGRATION = readFileSync(new URL('../migrations/0374_a_notice_about_no_one_row_still_opens_a_page.sql', import.meta.url), 'utf8');
const CORE = readFileSync(new URL('../../core/src/notifications.ts', import.meta.url), 'utf8');
let db, app, worker, id = {};
let seq = 0;

async function asEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query(sql, params); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
const forget = async () => {
  await asEtl('DELETE FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await asEtl('DELETE FROM listings WHERE owner_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await asEtl('DELETE FROM sponsored_ads WHERE publisher_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await asEtl('DELETE FROM requests WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await asEtl('DELETE FROM reports WHERE reporter_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await asEtl('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); await db.connect();
  app = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_app') }); await app.connect();
  worker = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker') }); await worker.connect();
  await forget();
  for (const k of ['mod', 'seller', 'reporter', 'reader']) {
    id[k] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [PH[k]])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id.mod]);
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

const placesOf = async (who) => (await db.query(
  'SELECT title, opens::text AS opens, target_type, target_id FROM notifications WHERE account_id = $1 ORDER BY id', [who])).rows;
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
async function as(who, sql, params = []) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r.rows;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

describe('0374 a notice about no one row still opens a page', () => {
  test('the places are core\'s NOTIFICATION_PLACES, in order, and not notification_target labels', async () => {
    const pgPlaces = (await db.query('SELECT unnest(enum_range(NULL::notification_place))::text AS v')).rows.map((r) => r.v);
    const core = /NOTIFICATION_PLACES = \[([\s\S]*?)\] as const/.exec(CORE)[1].match(/'([a-zA-Z]+)'/g).map((s) => s.slice(1, -1));
    assert.deepEqual(pgPlaces, core);
    const targets = (await db.query('SELECT unnest(enum_range(NULL::notification_target))::text AS v')).rows.map((r) => r.v);
    // 0449 appended `chat`: one conversation, by its id (a deal's notice opens it, 0450), so a row target like the six, not a place.
    assert.deepEqual(targets, ['worker', 'good', 'request', 'sponsoredAd', 'property', 'listing', 'chat'], 'the content kinds grew');
  });

  test('a row has a content target or a place: a queue or the profile with no id, a case with its id, never both', async () => {
    const ins = (cols, vals) => db.query(`INSERT INTO notifications (account_id, type, title, by_system, ${cols}) VALUES ($1, 'system', 'فحص', true, ${vals})`, [id.reader]);
    const NOW = "'01890a5d-ac96-774b-bcce-b30209a00999'";
    await ins('opens', "'propertyQueue'");
    await ins('opens', "'account'");
    await ins('opens, target_id', `'complaint', ${NOW}`);
    const refused = (p) => assert.rejects(p, (e) => e.constraint === 'notifications_check1');
    await refused(ins('opens, target_id', `'propertyQueue', ${NOW}`));
    await refused(ins('opens', "'complaint'"));
    await refused(ins('opens, target_type, target_id', `'account', 'worker', ${NOW}`));
    await refused(ins('opens, legacy_target', "'reportQueue', 'x'"));
    await refused(ins('target_type', "'worker'"));
    await ins('target_type, target_id', `'worker', ${NOW}`);
    await fresh();
  });

  test('each writer names its place: the five submission digests, the report digest, the register digest, the welcome', async () => {
    await fresh();
    const [{ id: cityId, region_id: regionId }] = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows;
    await as(id.seller, `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
      VALUES ($1, $2, 'أسمنت مطلوب للشراء', 'cement', 'wantedBuy', 'wanted', 'كيس', 10)`, [id.seller, `place-l-${process.pid}-${++seq}`]);
    await as(id.seller, `INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
      VALUES ($1, $2, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4)`, [id.seller, `place-a-${process.pid}-${++seq}`, cityId, regionId]);
    await as(id.seller, `INSERT INTO requests (customer_id, slug, details) VALUES ($1, $2, 'مشروع تشطيب شقة كاملة في الرياض بمساحة مئة وعشرين مترًا')`,
      [id.seller, `place-r-${process.pid}-${++seq}`]);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id', $1, true)", [id.seller]);
    const p = (await db.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry)
      VALUES ($1, $2, 'فيلا للبيع في الحي', 'villa', 'sale', 'sale', '7200123', (now() + interval '1 year')::date) RETURNING id`,
      [id.seller, `place-p-${process.pid}-${++seq}`])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [p]);
    await db.query("INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)", [id.seller, `verification/${id.seller}/cr.jpg`]);
    await db.query(`INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
      VALUES ($1, 'مؤسسة البناء الحديث', 'commercialRegistration', '1010101010', 1)`, [id.seller]);
    await db.query('COMMIT');
    await db.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'بلاغ')", [id.reporter, id.seller]);
    await as(null, `SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => '0552183674', p_category => 'ad',
      p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.')`);
    const got = Object.fromEntries((await placesOf(id.mod)).map((r) => [r.title, [r.opens, r.target_type, r.target_id]]));
    assert.deepEqual(got, {
      'عروض جديدة بانتظار المراجعة': ['listingQueue', null, null],
      'إعلانات جديدة بانتظار المراجعة': ['adQueue', null, null],
      'مشاريع جديدة بانتظار المراجعة': ['projectQueue', null, null],
      'عقارات جديدة بانتظار المراجعة': ['propertyQueue', null, null],
      'طلبات توثيق جديدة بانتظار المراجعة': ['verificationQueue', null, null],
      'بلاغ جديد': ['reportQueue', null, null],
      'شكاوى جديدة بانتظار المراجعة': ['complaintQueue', null, null],
    });
    // Welcome: one transaction that makes the account and welcomes it, as sign-up does.
    await db.query('BEGIN');
    const f = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'جديد', true) RETURNING id", [PH.fresh])).rows[0].id;
    await db.query("SELECT set_config('app.account_id', $1, true)", [f]);
    await db.query('SELECT account_welcome()');
    await db.query('COMMIT');
    assert.deepEqual((await placesOf(f)).map((r) => [r.title, r.opens, r.target_type, r.target_id]), [['أهلًا بك في مقاولون، جديد', 'account', null, null]]);
    // The complaint's parties are told with their case (0375, TAP GAP part 2).
    await as(null, `SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => '0552183674', p_category => 'ad',
      p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
      p_against_phone => '0552183676')`);
    assert.deepEqual((await placesOf(id.reader)).map((r) => [r.title, r.opens]), [['قُدّمت شكوى بحقك', 'complaint']]);
    await asEtl("DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone = '+966552183674')");
    await asEtl("DELETE FROM complaints WHERE complainant_phone = '+966552183674'");
  });

  test('the rows already written are given their place by the migration\'s own statements; others are left alone', async () => {
    await fresh();
    const put = (title, extra = '') => db.query(`INSERT INTO notifications (account_id, type, title, by_system${extra ? ', target_type, target_id' : ''})
      VALUES ($1, 'system', $2, true${extra}) RETURNING id`, [id.reader, title]);
    await put('بلاغ جديد'); await put('عقارات جديدة بانتظار المراجعة'); await put('طلبات توثيق جديدة بانتظار المراجعة');
    await put('أهلًا بك في مقاولون، طرف');
    await put('بلاغ جديد', ", 'worker', '01890a5d-ac96-774b-bcce-b30209a00999'");
    await db.query("INSERT INTO notifications (account_id, type, title, by_system) VALUES ($1, 'system', 'بلاغ جديد', false)", [id.reader]);
    await db.query("INSERT INTO notifications (account_id, type, title, by_system) VALUES ($1, 'newMessage', 'بلاغ جديد', true)", [id.reader]);
    await db.query("INSERT INTO notifications (account_id, type, title, by_system) VALUES ($1, 'system', 'تنبيه آخر', true)", [id.reader]);
    const backfill = MIGRATION.slice(MIGRATION.indexOf('-- The rows already written.'));
    assert.match(backfill, /^-- The rows already written\.[\s\S]*UPDATE notifications n SET opens = 'account'/);
    await db.query(backfill);
    assert.deepEqual((await placesOf(id.reader)).map((r) => r.opens),
      ['reportQueue', 'propertyQueue', 'verificationQueue', 'account', null, null, null, null]);
    await fresh();
  });

  test('the push job carries the place, to the worker only; the app reads it as the caller, and only its own', async () => {
    await fresh();
    // A device filed through a live sign-in (0294): the job answers only where a sign-in lives.
    const family = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING family_id`, [id.mod])).rows[0].family_id;
    await db.query("INSERT INTO push_tokens (token, account_id, platform, legacy, family_id) VALUES ($1, $2, 'android', false, $3)",
      [`place-token-for-the-push-job-${process.pid}`, id.mod, family]);
    const n = (await db.query("INSERT INTO notifications (account_id, type, title, by_system, opens) VALUES ($1, 'system', 'بلاغ جديد', true, 'reportQueue') RETURNING id", [id.mod])).rows[0].id;
    await worker.query('BEGIN'); await worker.query("SELECT set_config('app.role','system',true)");
    const job = (await worker.query('SELECT opens::text AS opens, target_type, target_id FROM push_job($1)', [n])).rows;
    await worker.query('COMMIT');
    assert.deepEqual(job, [{ opens: 'reportQueue', target_type: null, target_id: null }]);
    const grants = (await db.query(`SELECT has_function_privilege('mokawlon_worker', 'push_job(uuid)', 'EXECUTE') AS w,
      has_function_privilege('mokawlon_app', 'push_job(uuid)', 'EXECUTE') AS a, has_function_privilege('mokawlon_ro', 'push_job(uuid)', 'EXECUTE') AS r`)).rows[0];
    assert.deepEqual(grants, { w: true, a: false, r: false });
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id.mod]);
    const mine = (await app.query('SELECT opens::text AS opens FROM notifications')).rows;
    await app.query("SELECT set_config('app.account_id',$1,true)", [id.reader]);
    const theirs = (await app.query('SELECT opens::text AS opens FROM notifications')).rows;
    await app.query('COMMIT');
    assert.deepEqual([mine, theirs], [[{ opens: 'reportQueue' }], []]);
    await db.query('DELETE FROM push_tokens WHERE token = $1', [`place-token-for-the-push-job-${process.pid}`]);
  });
});
