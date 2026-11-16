// منصة مقاولون — 0473, what was viewed yesterday is told once in the morning (the owner, 16 Nov 2026: «tell everyone about
// evevrything», views too). The views are content_views rows on a day of this run's own (the door writes today's; the sweep reads
// the day before its clock), the sweep runs as the worker's sweeps do, and each person's inbox is read by value.
//
//   W  between 09:00 and 21:00 Riyadh only; at 08:59 and at 21:00 it tells nobody.
//   O  one notice per person: one thing names it and opens it; several of one kind give the total and the most viewed, and open
//      that kind's own list; several kinds open the most viewed thing. The owner's own looks are not counted; another day's are not.
//   N  a thing viewed only by its owner, a thing deleted, an owner who left: nobody told.
//   Q  once: the same morning again, and the evening, tell nothing more.
//   B  in batches of one, every person is still told exactly once (the cursors pass over what tells nobody).
//   R  the app may not run it; the worker may.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_what_was_viewed_yesterday_is_told_once_in_the_morning.sql'));
const TAG = `q473-${process.pid}-`;
// Days of this run's own, far from today, so no other suite's views fall on them: one for O/N/Q, one for B.
const dayOf = (k) => new Date(Date.UTC(2021, 0, 1) + ((process.pid % 1500) * 2 + k) * 86400000).toISOString().slice(0, 10);
const DAY = dayOf(0), DAY_B = dayOf(1), DAY_B2 = dayOf(2);
let db, app, worker, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const inEtlAll = async (steps) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    let first;
    for (const [sql, params] of steps) { const r = await db.query(sql, typeof params === 'function' ? params(first) : params); first ??= r.rows[0]?.id; }
    await db.query('COMMIT'); return first;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
const things = `SELECT id FROM properties WHERE owner_id IN (${mine}) UNION ALL SELECT id FROM listings WHERE owner_id IN (${mine})
  UNION ALL SELECT id FROM sponsored_ads WHERE publisher_id IN (${mine}) UNION ALL SELECT id FROM requests WHERE customer_id IN (${mine})`;
async function cleanup() {
  const days = [DAY, DAY_B, DAY_B2];
  for (const [sql, params] of [
    [`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`, []],
    [`DELETE FROM notifications WHERE account_id IN (${mine})`, []],
    ['DELETE FROM view_digests WHERE day = ANY($1::date[])', [days]],
    ['DELETE FROM view_digest_items WHERE day = ANY($1::date[])', [days]],
    [`DELETE FROM content_views WHERE content_id IN (${things})`, []],
    [`DELETE FROM content_view_counts WHERE content_id IN (${things})`, []],
    [`DELETE FROM properties WHERE owner_id IN (${mine})`, []],
    [`DELETE FROM listings WHERE owner_id IN (${mine})`, []],
    [`DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`, []],
    [`DELETE FROM requests WHERE customer_id IN (${mine})`, []],
    [`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`, []],
  ]) await inEtl(sql, params);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
async function property(owner, title) {
  const c = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  return inEtlAll([
    [`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
      VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
      RETURNING id`, [owner, `${TAG}${++n}`, title, c]],
    [`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, (id) => [id]],
  ]);
}
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  return inEtlAll([
    [`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
      VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `${TAG}${tag}`, title]],
    [`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q473-' || $2 || '.webp')`, (id) => [id, tag]],
  ]);
}
async function ad(owner, title) {
  const c = (await db.query('SELECT id, region_id FROM cities WHERE region_id IS NOT NULL ORDER BY id LIMIT 1')).rows[0];
  return (await inEtl(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
    VALUES ($1, $2, $3, 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $4, $5) RETURNING id`, [owner, `${TAG}${++n}`, title, c.id, c.region_id])).rows[0].id;
}
const project = async (customer, type) => (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, project_type_key)
  VALUES ($1, $2, 'ترميم واجهة منزل', 'open', now(), now(), $3) RETURNING id`, [customer, `${TAG}${++n}`, type])).rows[0].id;
/** `who` (an account id, or a guest's device key) looked at the thing on `day`. */
const viewed = (target, id, who, day) => inEtl('INSERT INTO content_views (target, content_id, viewer_key, day) VALUES ($1, $2, $3, $4)', [target, id, String(who), day]);
/** The sweep as the worker runs it, with its clock at `hhmm` Riyadh on the day after `day`. */
const sweep = async (day, hhmm, limit = 200) => Number((await db.query(
  `SELECT view_digest_sweep($1, ((($2::date + 1)::timestamp + $3::time) AT TIME ZONE 'Asia/Riyadh')) AS n`, [limit, day, hhmm])).rows[0].n);
const drain = async (day, hhmm, limit = 200) => {
  const answers = [];
  for (let i = 0; i < 60; i++) { const a = await sweep(day, hhmm, limit); answers.push(a); if (a === 0) return answers; }
  throw new Error(`the sweep never answered 0: ${answers.join(',')}`);
};
const inbox = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, target_type::text AS target_type, target_id::text AS target_id, opens::text AS opens,
          actor_id, by_system
     FROM notifications WHERE account_id = $1 AND title LIKE 'مشاهدات%' ORDER BY created_at, id`, [who])).rows;
const note = (type, title, body, target_type, target_id, opens = null) =>
  ({ type, title, body, target_type, target_id, opens, actor_id: null, by_system: true });

let S, O, M, C, C2, A, Z, Dd, Lf, V;
const ids = {};
let label;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  await cleanup();
  S = await mk('معلن بإعلان'); O = await mk('معلن بعقارين'); M = await mk('معلن ومشروع'); C = await mk('عميل بمشروع');
  C2 = await mk('عميل بلا نوع'); A = await mk('ناشر إعلان ممول'); Z = await mk('شاهد نفسه'); Dd = await mk('حذف إعلانه');
  Lf = await mk('غادر المنصة');
  V = [];
  for (let i = 0; i < 5; i++) V.push(await mk(`مشاهد ${i + 1}`));
  label = (await db.query("SELECT label FROM project_types WHERE key = 'structure'")).rows[0].label;
  ids.s = await property(S, 'شقة في الملقا');
  ids.o1 = await property(O, 'فيلا في حطين'); ids.o2 = await property(O, 'أرض في العارض');
  ids.ml = await listing(M, 'حديد تسليح'); ids.mr = await project(M, 'structure');
  ids.c = await project(C, 'structure'); ids.c2 = await project(C2, null);
  ids.a = await ad(A, 'تشطيبات داخلية');
  ids.z = await property(Z, 'مستودع في السلي');
  // A deleted thing of each kind (Dd's), and a thing of each kind of an owner who left (Lf's).
  ids.d = await property(Dd, 'محل في العليا'); ids.dl = await listing(Dd, 'بلوك أسمنتي'); ids.da = await ad(Dd, 'عزل أسطح');
  ids.dr = await project(Dd, 'structure');
  ids.l = await property(Lf, 'عمارة في النسيم'); ids.ll = await listing(Lf, 'رمل أحمر'); ids.la = await ad(Lf, 'صيانة مكيفات');
  ids.lr = await project(Lf, 'structure');
  await inEtl('UPDATE properties SET deleted_at = now() WHERE id = $1', [ids.d]);
  await inEtl('UPDATE listings SET deleted_at = now() WHERE id = $1', [ids.dl]);
  await inEtl('UPDATE sponsored_ads SET deleted_at = now() WHERE id = $1', [ids.da]);
  await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [ids.dr]);
  await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [Lf]);
  // The day told: S's by two accounts, a guest and S; O's two (5 and 2); M's listing 3 and project 1; C's 2; C2's 1; A's 1;
  // Z's by Z alone; each deleted thing and each of the leaver's by an account.
  for (const who of [V[0], V[1], 'guest-device-q473', S]) await viewed('property', ids.s, who, DAY);
  for (const [target, id] of [['property', ids.d], ['listing', ids.dl], ['sponsoredAd', ids.da], ['request', ids.dr],
    ['property', ids.l], ['listing', ids.ll], ['sponsoredAd', ids.la], ['request', ids.lr]]) await viewed(target, id, V[0], DAY);
  for (const who of V) await viewed('property', ids.o1, who, DAY);
  for (const who of [V[0], V[1]]) await viewed('property', ids.o2, who, DAY);
  for (const who of [V[0], V[1], V[2]]) await viewed('listing', ids.ml, who, DAY);
  await viewed('request', ids.mr, V[3], DAY);
  for (const who of [V[0], V[1]]) await viewed('request', ids.c, who, DAY);
  await viewed('request', ids.c2, V[4], DAY);
  await viewed('sponsoredAd', ids.a, V[2], DAY);
  await viewed('property', ids.z, Z, DAY);
  // Another day's looks are not this day's: the day before and the day after.
  const prev = new Date(Date.parse(DAY) - 86400000).toISOString().slice(0, 10);
  const next = new Date(Date.parse(DAY) + 86400000).toISOString().slice(0, 10);
  await viewed('property', ids.s, V[2], prev); await viewed('property', ids.s, V[3], next);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

describe('W, O, N and Q', () => {
  test('W: at 08:59 and at 21:00 Riyadh it tells nobody', async () => {
    assert.equal(await sweep(DAY, '08:59'), 0);
    assert.equal(await sweep(DAY, '21:00'), 0);
    for (const who of [S, O, M, C, C2, A]) assert.deepEqual(await inbox(who), []);
  });

  test('O and N: one notice per person, by value; nobody for a look of their own, a deleted thing, an owner who left', async () => {
    // Seventeen things tallied in one batch (the eight passed over too), then six people told, then nothing.
    assert.deepEqual(await drain(DAY, '10:00'), [17, 6, 0]);
    assert.deepEqual(await inbox(S), [note('propertyUpdate', 'مشاهدات إعلانك أمس', 'عدد من شاهد «شقة في الملقا» أمس: 3.', 'property', ids.s)]);
    assert.deepEqual(await inbox(O), [note('propertyUpdate', 'مشاهدات إعلاناتك أمس',
      'عدد من شاهدها أمس: 7. أكثرها مشاهدة «فيلا في حطين»: 5.', null, null, 'myProperties')]);
    assert.deepEqual(await inbox(M), [note('listingUpdate', 'مشاهدات إعلاناتك ومشاريعك أمس',
      'عدد من شاهدها أمس: 4. أكثرها مشاهدة «حديد تسليح»: 3.', 'listing', ids.ml)]);
    assert.deepEqual(await inbox(C), [note('requestUpdate', 'مشاهدات مشروعك أمس', `عدد من شاهد مشروعك «${label}» أمس: 2.`, 'request', ids.c)]);
    assert.deepEqual(await inbox(C2), [note('requestUpdate', 'مشاهدات مشروعك أمس', 'عدد من شاهد مشروعك أمس: 1.', 'request', ids.c2)]);
    assert.deepEqual(await inbox(A), [note('sponsoredAdUpdate', 'مشاهدات إعلانك أمس', 'عدد من شاهد «تشطيبات داخلية» أمس: 1.', 'sponsoredAd', ids.a)]);
    for (const who of [Z, Dd, Lf, ...V]) assert.deepEqual(await inbox(who), [], 'N: nobody else');
  });

  test('Q: the same morning again, and the evening, tell nothing more', async () => {
    assert.deepEqual(await drain(DAY, '11:30'), [0]);
    assert.deepEqual(await drain(DAY, '20:59'), [0]);
    for (const who of [S, O, M, C, C2, A]) assert.equal((await inbox(who)).length, 1, 'once');
  });
});

describe('B', () => {
  test('in batches of one, each person is told exactly once, past things that tell nobody', async () => {
    // A day of its own: S's, Z's (only Z's own look: tells nobody), O's two, A's.
    for (const [target, id, who] of [['property', ids.s, V[0]], ['property', ids.z, Z], ['property', ids.o1, V[1]],
      ['property', ids.o2, V[2]], ['sponsoredAd', ids.a, V[3]]]) await viewed(target, id, who, DAY_B);
    const before = {};
    for (const who of [S, O, A, Z]) before[who] = (await inbox(who)).length;
    const answers = await drain(DAY_B, '09:00', 1);
    assert.deepEqual(answers, [1, 1, 1, 1, 1, 1, 1, 1, 0], 'five things one by one, then three people one by one');
    for (const who of [S, O, A]) assert.equal((await inbox(who)).length, before[who] + 1, 'told once');
    assert.equal((await inbox(Z)).length, 0, 'a look of their own tells nobody');
  });
});

describe('R', () => {
  test('the app may not run it; the worker may', async () => {
    await assert.rejects(app.query('SELECT view_digest_sweep(1)'), (e) => e.code === '42501');
    const r = await worker.query(
      `SELECT view_digest_sweep(1, ((($1::date + 1)::timestamp + time '08:00') AT TIME ZONE 'Asia/Riyadh')) AS n`, [DAY_B2]);
    assert.equal(Number(r.rows[0].n), 0, 'before nine: nothing, as the worker');
  });
});
