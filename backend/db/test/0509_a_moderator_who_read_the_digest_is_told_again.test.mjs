// منصة مقاولون — 0509: a moderator who has READ the quarter hour's digest is told again of the next new submission; while it is
// unread, the next one rides it (the owner, 23 Nov 2026, first-hand: «alert again»).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// For each of the seven digests (five kinds of submission, a report, a complaint), with two moderators: an item arrives and both
// are told; A reads the inbox through K3's own door, B does not; the next item gives A a new unread notice, with its push queued,
// and B nothing (his digest is still unread); the one after rides A's new notice; A reads that one alone, by its row (K4), and the
// next is told to A again. Items are made the way the clients make them: as the submitter, through the doors where a door exists
// (verification_submit, complaint_register); the boards' rows, born pending, are the owner connection's with the submitter set,
// as 0298's suite makes them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { seller: '+966552190520', modA: '+966552190521', modB: '+966552190522', filer: '+966552190523', customer: '+966552190524' };
// The words, written here and never read from the functions under test.
const DIGEST = {
  listings: 'عروض جديدة بانتظار المراجعة', properties: 'عقارات جديدة بانتظار المراجعة', sponsored_ads: 'إعلانات جديدة بانتظار المراجعة',
  requests: 'مشاريع جديدة بانتظار المراجعة', verification_requests: 'طلبات توثيق جديدة بانتظار المراجعة',
  reports: 'بلاغ جديد', complaints: 'شكاوى جديدة بانتظار المراجعة',
};
const LOCAL = (p) => `0${p.slice(4)}`;

let db, app, id, session = {}, cityId, regionId;
let seq = 0;

async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const mine = '(SELECT id FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1))';
    await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${mine}`, [Object.values(PH)]);
    await db.query(`DELETE FROM complaint_evidence WHERE complaint_id IN ${mine}`, [Object.values(PH)]);
    await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [Object.values(PH)]);
    await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  id = {};
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [phone])).rows[0].id;
    session[who] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id[who]])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [id.modA, id.modB]);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.seller]);
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** `sql` on the app role as `who` (null: no session, as the public complaint form files), with their session. */
async function asApp(who, sql, params = []) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [who ? id[who] : '', who ? session[who] : '']);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
/** A row born pending, on the owner connection with the submitter set (every create door leaves this). The seller is a
 *  contractor (a verification is theirs); a project is a customer's (0369 refuses a contractor's). */
async function asSeller(fn, who = 'seller') {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [id[who]]);
    const out = await fn();
    await db.query('COMMIT');
    return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const upload = async () => (await db.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
   VALUES ($1, 'verification_doc', $2, 'application/pdf', 2048, now()) RETURNING id`,
  [id.seller, `verification/${id.seller}/${crypto.randomUUID()}.pdf`])).rows[0].id;
/** One new arrival of each kind. Each call is a new item (a verification: the first, then a resubmission while it waits). */
const arrive = {
  listings: () => asSeller(async () => {
    const l = (await db.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
      VALUES (app_account_id(), $1, 'أسمنت للبيع بالجملة', 'cement', 'sale', 'sale', 'كيس', 10) RETURNING id`, [`r509-l-${process.pid}-${++seq}`])).rows[0].id;
    await db.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')", [l]);
  }),
  properties: () => asSeller(async () => {
    const p = (await db.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry)
      VALUES (app_account_id(), $1, 'فيلا للبيع في الحي', 'villa', 'sale', 'sale', '7200123', (now() + interval '1 year')::date) RETURNING id`,
      [`r509-p-${process.pid}-${++seq}`])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [p]);
  }),
  sponsored_ads: () => asSeller(() => db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
     VALUES (app_account_id(), $1, 'تشطيبات داخلية بالرياض', 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $2, $3)`,
    [`r509-a-${process.pid}-${++seq}`, cityId, regionId])),
  requests: () => asSeller(() => db.query(
    'INSERT INTO requests (customer_id, slug, details) VALUES (app_account_id(), $1, $2)',
    [`r509-r-${process.pid}-${++seq}`, `مشروع تشطيب شقة كاملة في الرياض رقم ${seq}`]), 'customer'),
  verification_requests: async () => asApp('seller', "SELECT * FROM verification_submit('commercialRegistration', $1, $2)",
    [`${1010101010 + ++seq}`, await upload()]),
  reports: () => db.query("INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'بلاغ')",
    [id.filer, id.seller]),
  complaints: () => asApp(null, `SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
      p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => $2)`,
    [LOCAL(PH.filer), `الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال، المرة ${++seq}.`]),
};
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
/** A moderator's notices of one digest, oldest first. */
const digests = async (who, title) => (await db.query(
  `SELECT id, read, opens::text AS opens FROM notifications
    WHERE account_id = $1 AND type = 'system' AND by_system AND title = $2 ORDER BY created_at, id`, [id[who], title])).rows;
const pushed = async (notice) => Number((await db.query('SELECT count(*) FROM outbox WHERE dedupe_key = $1', [`push:${notice}`])).rows[0].count);

for (const kind of Object.keys(DIGEST)) {
  describe(`0509 ${kind}: a moderator who read the digest is told again`, () => {
    test('READ by A, unread by B: the next arrival tells A again (unread, its push queued) and not B; the one after rides A\'s '
      + 'new notice; read by its row, A is told again', async () => {
      await fresh();
      await arrive[kind]();
      assert.deepEqual([(await digests('modA', DIGEST[kind])).length, (await digests('modB', DIGEST[kind])).length], [1, 1],
        'CONTROL: the first arrival told both');
      // A reads the inbox through the bell's «read all» (K3); B leaves his unread.
      await asApp('modA', 'SELECT notifications_mark_all_read()');
      await arrive[kind]();
      let a = await digests('modA', DIGEST[kind]);
      assert.deepEqual(a.map((n) => n.read), [true, false], 'A, who had read the digest, was not told of the next arrival');
      assert.equal(await pushed(a[1].id), 1, 'the new notice was not queued for its push');
      assert.equal(a[1].opens, a[0].opens, 'the new notice opens another page than the digest');
      assert.deepEqual((await digests('modB', DIGEST[kind])).map((n) => n.read), [false],
        'B, whose digest was still unread, was told a second time');
      // A's new notice is unread: the next arrival rides it.
      await arrive[kind]();
      assert.equal((await digests('modA', DIGEST[kind])).length, 2, 'A was flooded: an arrival under an unread digest told A again');
      // Read by its row (K4, as a tap on it or on its push does): told again.
      a = await digests('modA', DIGEST[kind]);
      await asApp('modA', 'SELECT notification_mark_read($1)', [a[1].id]);
      await arrive[kind]();
      assert.deepEqual((await digests('modA', DIGEST[kind])).map((n) => n.read), [true, true, false]);
      assert.equal((await digests('modB', DIGEST[kind])).length, 1, 'B was told again while his digest stayed unread');
    });
  });
}

describe('0509 the read that counts is the one in the quarter hour', () => {
  test('a read digest from before the quarter hour, and a deleted one, stand for nothing: told as before', async () => {
    await fresh();
    await arrive.listings();
    await db.query(`UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = ANY($1)`, [[id.modA, id.modB]]);
    await arrive.listings();
    assert.equal((await digests('modB', DIGEST.listings)).length, 2, 'past the quarter hour an unread digest still stood');
    await fresh();
    await arrive.listings();
    const [n] = await digests('modA', DIGEST.listings);
    await asApp('modA', 'SELECT notification_delete($1)', [n.id]);
    await arrive.listings();
    assert.deepEqual([(await digests('modA', DIGEST.listings)).length, (await digests('modB', DIGEST.listings)).length], [1, 1],
      'a deleted digest stood for the next arrival');
  });
});
