// منصة مقاولون — 0477: a chat opened and not written in tells the other person, once, ten minutes on: «تواصل جديد».
// Threads are opened through the door as the person opening them (the app role, signed in), messages sent through theirs, the
// sweep run as the worker runs it, and each receiver's inbox read by value.
//
//   T  ten minutes: at nine nothing; past ten the other person is told once, opening the chat, the opener its actor; never the
//      opener; and once per thread.
//   A  about an advert, the body says what in the app's words (العقار, السلعة, الإعلان, المشروع), the label cut at a word; a
//      blank name is «أحد المستخدمين».
//   W  a thread written in tells nobody, nor one whose only message was withdrawn (its message was its push).
//   P  once a day per pair: a second silent thread of the pair is reached and tells nothing; a day on, told again.
//   N  never: the loader's thread, a closed one, a blocked pair, an opener suspended or gone, a thread a day old, a thread past
//      the opener's meter; each is reached (marked) all the same, so the sweep's loop ends.
//   O  the opener is one of the two parties, or nobody.
//   R  the app may not run it; the worker may.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const TAG = `q477-${process.pid}-`;
const LEAD = 'تواصل جديد';
let db, app, worker, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const [sql, params] of [
    [`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`, []],
    [`DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (${mine})`, []],
    [`DELETE FROM notifications WHERE account_id IN (${mine})`, []],
    [`DELETE FROM rate_limits WHERE scope = 'contact_notice' AND key IN (SELECT id::text FROM (${mine}) m)`, []],
    [`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`, []],
    [`DELETE FROM properties WHERE owner_id IN (${mine})`, []],
    [`DELETE FROM listings WHERE owner_id IN (${mine})`, []],
    [`DELETE FROM sponsored_ads WHERE publisher_id IN (${mine})`, []],
    [`DELETE FROM requests WHERE customer_id IN (${mine})`, []],
    [`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`, []],
  ]) await inEtl(sql, params);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

/** Several statements in one ETL transaction (an advert and the photos its CHECK wants with it); answers the first row's id. */
const inEtlAll = async (steps) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    let first;
    for (const [sql, params] of steps) { const r = await db.query(sql, typeof params === 'function' ? params(first) : params); first ??= r.rows[0]?.id; }
    await db.query('COMMIT'); return first;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
  [`${TAG}${++n}`, name])).rows[0].id;
async function property(owner, title) {
  const c = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
  return inEtlAll([
    [`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
        ad_license_number, ad_license_expiry)
      VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
      RETURNING id`, [owner, `${TAG}${++n}`, title, c]],
    ["INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')", (id) => [id]],
  ]);
}
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  return inEtlAll([
    [`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
      VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `${TAG}${tag}`, title]],
    ["INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q477-' || $2 || '.webp')", (id) => [id, tag]],
  ]);
}
async function ad(owner, title) {
  const c = (await db.query('SELECT id, region_id FROM cities WHERE region_id IS NOT NULL ORDER BY id LIMIT 1')).rows[0];
  return (await inEtl(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
    VALUES ($1, $2, $3, 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $4, $5) RETURNING id`, [owner, `${TAG}${++n}`, title, c.id, c.region_id])).rows[0].id;
}
const project = async (customer, details) => (await inEtl(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at,
    project_type_key) VALUES ($1, $2, $3, 'open', now(), now(), 'structure') RETURNING id`, [customer, `${TAG}${++n}`, details])).rows[0].id;

/** `who` opens their thread with `other`, about an advert when one is named, through the door, as the app opens it. */
const open = async (who, other, kind = null, advert = null) =>
  String((await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [other, '', kind, advert])).rows[0].id);
const send = async (who, thread, text) => (await asApp(who, 'SELECT id FROM message_send($1, $2, NULL)', [thread, text])).rows[0].id;
/** The worker's sweep, `mins` minutes from now, run to exhaustion as the worker runs it (other suites' threads may come first). */
async function sweep(mins) {
  let total = 0;
  for (let i = 0; i < 1000; i++) {
    const k = Number((await asWorker('SELECT conversation_opened_sweep(200, now() + make_interval(mins => $1::int)) AS n', [mins])).rows[0].n);
    total += k; if (k === 0) break;
  }
  return total;
}
/** What `who` was told of approaches, oldest first: [title, body, target_type, target_id, actor_id, by_system, type]. */
const told = async (who) => (await db.query(
  `SELECT title, body, target_type::text AS tt, target_id::text AS tid, actor_id::text AS actor, by_system, type::text AS type
     FROM notifications WHERE account_id = $1 AND type = 'contactRequest' ORDER BY created_at, id`, [who])).rows
  .map((r) => [r.title, r.body, r.tt, r.tid, r.actor, r.by_system, r.type]);
const row = async (thread) => (await db.query(
  'SELECT opened_by::text AS opened_by, opened_told_at, last_message_at, closed_at FROM conversations WHERE id = $1', [thread])).rows[0];
/** Moves every approach `who` was told of back a day and an hour: the pair's day has passed. */
const aDayOn = (who) => db.query("UPDATE notifications SET created_at = created_at - interval '25 hours' WHERE account_id = $1 AND type = 'contactRequest'", [who]);

describe('0477 a chat opened and not written in tells the other person', () => {
  test('T: at nine minutes nothing; past ten the other person is told once, opening the chat; never the opener', async () => {
    const o = await mk('سالم العتيبي'), r = await mk('مؤسسة البناء الحديث');
    const t = await open(o, r);
    assert.equal((await row(t)).opened_by, o, 'CONTROL: the door named the opener');
    await sweep(9);
    assert.deepEqual(await told(r), [], 'told before ten minutes');
    assert.equal((await row(t)).opened_told_at, null, 'reached before ten minutes');
    await sweep(11);
    assert.deepEqual(await told(r), [[LEAD, 'سالم العتيبي فتح محادثة معك', 'chat', t, o, false, 'contactRequest']]);
    assert.deepEqual(await told(o), [], 'the opener was told of their own approach');
    assert.notEqual((await row(t)).opened_told_at, null, 'CONTROL: the thread is marked reached');
    await aDayOn(r);
    await sweep(30);
    assert.equal((await told(r)).length, 1, 'one thread told twice');
  });

  test('A: about an advert, in the app\'s words, the label cut at a word; a blank name is «أحد المستخدمين»', async () => {
    const r = await mk('مكتب الريادة العقاري');
    const [a1, a2, a3, a4] = [await mk('فهد القحطاني'), await mk('   '), await mk('نورة الشمري'), await mk('خالد الدوسري')];
    const p = await property(r, 'شقة للبيع في حي النرجس شمال الرياض بإطلالة على الحديقة');
    const l = await listing(r, 'حديد تسليح'), s = await ad(r, 'عرض خاص على الدهانات'), q = await project(r, 'ترميم واجهة منزل');
    const tp = await open(a1, r, 'property', p), tl = await open(a2, r, 'listing', l);
    const ts = await open(a3, r, 'sponsoredAd', s), tq = await open(a4, r, 'request', q);
    // A general chat opened with a label of its own: about no advert, so the body quotes none.
    const a5 = await mk('ريم العنزي');
    const tg = String((await asApp(a5, 'SELECT conversation_open($1, $2) AS id', [r, 'استفسار عن الأسعار'])).rows[0].id);
    assert.equal((await db.query('SELECT project_summary FROM conversations WHERE id = $1', [tg])).rows[0].project_summary, 'استفسار عن الأسعار',
      'CONTROL: the general chat kept its label');
    assert.equal((await row(tp)).closed_at, null, 'CONTROL: the property\'s chat was born open');
    await sweep(11);
    assert.deepEqual((await told(r)).map(([title, body, tt, tid]) => [title, body, tt, tid]).sort((x, y) => x[3].localeCompare(y[3])), [
      [LEAD, 'فهد القحطاني فتح محادثة معك بخصوص العقار "شقة للبيع في حي النرجس شمال الرياض…"', 'chat', tp],
      [LEAD, 'أحد المستخدمين فتح محادثة معك بخصوص السلعة "حديد تسليح"', 'chat', tl],
      [LEAD, 'نورة الشمري فتح محادثة معك بخصوص الإعلان "عرض خاص على الدهانات"', 'chat', ts],
      [LEAD, 'خالد الدوسري فتح محادثة معك بخصوص المشروع "ترميم واجهة منزل"', 'chat', tq],
      [LEAD, 'ريم العنزي فتح محادثة معك', 'chat', tg],
    ].sort((x, y) => x[3].localeCompare(y[3])));
  });

  test('W: a thread written in tells nobody, nor one whose only message was withdrawn', async () => {
    const o = await mk('ماجد الحربي'), r = await mk('محمد السبيعي'), o2 = await mk('سعد المطيري');
    const t = await open(o, r);
    await send(o, t, 'السلام عليكم، هل ما زال العرض قائمًا؟');
    const t2 = await open(o2, r);
    const m = await send(o2, t2, 'مرحبًا');
    await db.query('UPDATE messages SET deleted_at = now() WHERE id = $1', [m]);
    assert.equal((await row(t2)).last_message_at, null, 'CONTROL: the withdrawn message left the thread reading unwritten');
    await sweep(11);
    assert.deepEqual(await told(r), [], 'a thread written in was told as an approach');
  });

  test('P: once a day per pair; a second silent thread of the pair tells nothing; a day on, told again', async () => {
    const o = await mk('عبدالله الزهراني'), r = await mk('شركة المدار للمقاولات');
    const t1 = await open(o, r);
    await sweep(11);
    assert.equal((await told(r)).length, 1, 'CONTROL: the first approach was told');
    const t2 = await open(o, r, 'listing', await listing(r, 'بلوك أسمنتي'));
    await sweep(11);
    assert.equal((await told(r)).length, 1, 'a second approach of the pair in the day was told');
    assert.notEqual((await row(t2)).opened_told_at, null, 'the second thread was left in the sweep\'s set');
    await aDayOn(r);
    const t3 = await open(o, r, 'property', await property(r, 'أرض سكنية'));
    await sweep(11);
    assert.deepEqual((await told(r)).map(([, , , tid]) => tid), [t1, t3], 'a day on, the pair was not told again');
  });

  test('N: never the loader\'s thread, a closed one, a blocked pair, an opener suspended or gone, a day old, or past the meter', async () => {
    const r = await mk('مؤسسة الإتقان');
    const [e, c, b, su, gone, old, met] = [await mk('حساب أ'), await mk('حساب ب'), await mk('حساب ج'), await mk('حساب د'),
      await mk('حساب هـ'), await mk('حساب و'), await mk('حساب ز')];
    // The loader's: written in ETL mode, so it names no opener and is never reached, even with one of its parties' accounts set.
    await db.query('BEGIN');
    let te;
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [e]);
      te = String((await db.query('INSERT INTO conversations (party_low, party_high) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid)) RETURNING id',
        [e, r])).rows[0].id);
      await db.query('COMMIT');
    } catch (err) { await db.query('ROLLBACK'); throw err; }
    assert.equal((await row(te)).opened_by, null, 'a thread the loader wrote names an opener');
    const tc = await open(c, r, 'property', await property(r, 'فيلا دوبلكس'));
    await db.query("UPDATE conversations SET closed_at = now(), closed_as = 'readOnly' WHERE id = $1", [tc]);
    const tb = await open(b, r);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [r, b]);
    const ts = await open(su, r);
    await inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '3 days' WHERE id = $1", [su]);
    const tg = await open(gone, r);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    const to = await open(old, r);
    await db.query("UPDATE conversations SET created_at = created_at - interval '25 hours' WHERE id = $1", [to]);
    for (let i = 0; i < 10; i++) await db.query("SELECT rate_limit_take('contact_notice', $1, 10, interval '1 hour', 30)", [met]);
    assert.equal((await db.query("SELECT rate_limit_take('contact_notice', $1, 10, interval '1 hour', 30) AS ok", [met])).rows[0].ok, false,
      'CONTROL: the opener\'s meter is spent');
    const tm = await open(met, r);
    await sweep(11);
    assert.deepEqual(await told(r), [], 'one of the seven was told');
    for (const t of [tc, tb, ts, tg, to, tm]) assert.notEqual((await row(t)).opened_told_at, null, `thread ${t} was left in the sweep's set`);
    assert.equal((await row(te)).opened_told_at, null, 'the loader\'s thread was reached');
  });

  test('O: the opener is one of the two parties, or nobody', async () => {
    const o = await mk('حساب ح'), r = await mk('حساب ط'), x = await mk('حساب ي');
    const t = await open(o, r);
    await assert.rejects(db.query('UPDATE conversations SET opened_by = $1 WHERE id = $2', [x, t]),
      (err) => err.code === '23514' && err.constraint === 'conversations_opened_by_party');
    const tn = String((await db.query('INSERT INTO conversations (party_low, party_high) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid)) RETURNING id',
      [x, r])).rows[0].id);
    assert.equal((await row(tn)).opened_by, null, 'a thread inserted by nobody signed in names an opener');
    // Written for two others by somebody signed in who is neither: nobody, and the row is not refused for it. The advert is
    // written first: its helper is a transaction of its own on this connection, and inside this one it would end it.
    const adId = await ad(r, 'إعلان للتجربة');
    await db.query('BEGIN');
    let t3;
    try {
      await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [o]);
      assert.equal((await db.query('SELECT app_account_id()::text AS me')).rows[0].me, o, 'CONTROL: the writer is signed in as o');
      t3 = String((await db.query("INSERT INTO conversations (party_low, party_high, advert_kind, advert_id) VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'sponsoredAd', $3) RETURNING id",
        [x, r, adId])).rows[0].id);
      await db.query('COMMIT');
    } catch (err) { await db.query('ROLLBACK'); throw err; }
    assert.equal((await row(t3)).opened_by, null, 'a thread written for two others names its writer as the opener');
  });

  test('R: the app may not run it; the worker may', async () => {
    await assert.rejects(app.query('SELECT conversation_opened_sweep(1)'), (e) => e.code === '42501');
    assert.equal(Number((await asWorker('SELECT conversation_opened_sweep(1, now() - interval \'1 year\') AS n')).rows[0].n), 0,
      'the worker could not run it');
  });
});
