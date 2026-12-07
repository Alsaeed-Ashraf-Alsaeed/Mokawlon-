// منصة مقاولون — 0550 (goods B11): a good's notices name what it is and the state it is in, per mode (goods plan §4.3, §7.7).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every case writes the way production writes (the owner's plain UPDATE on the app role, G9; a moderator's listing_review on an
// elevated session; a saver's INSERT; conversation_open, then the worker's sweep) and reads the receiver's inbox.
//
//   R  reserved on and off, per mode: sale, rent, rent by an old key (dailyRent), wanted (wantedBuy, wantedRent). CONTROL: a property
//      keeps «العقار "X" محجوز الآن.» / «… متاح من جديد.».
//   D  a moderator's decision on a wanted post says «طلبك»; on a sale and a rent «عرضك», as before.
//   S  a saved post gone and back: a wanted post is «الطلب "X" الذي حفظته …», a sale «السلعة "X" التي حفظتها …».
//   O  saved by someone: «أُضيف طلبك إلى المفضلة» to the person who asked, «أُضيف عرضك إلى المفضلة» to a seller.
//   C  a chat opened and not written in: «… بخصوص الطلب "X"» about a wanted post, «… بخصوص السلعة "X"» about a sale.
//   G  the two callable functions keep their callers.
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
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_goods_notice_names_its_mode.sql'));
const TAG = `q550-${process.pid}-`;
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
const asApp = async (who, sql, params = [], session = null) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    if (session) await app.query("SELECT set_config('app.session_id',$1,true)", [session]);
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
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine}))`,
    `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM save_notices WHERE account_id IN (${mine})`,
    `DELETE FROM saved_properties WHERE account_id IN (${mine})`,
    `DELETE FROM saved_listings WHERE account_id IN (${mine})`,
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM moderator_elevations WHERE account_id IN (${mine})`,
    `DELETE FROM sessions WHERE account_id IN (${mine})`,
    `DELETE FROM moderators WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;

/** A live good of `owner`, offered as `offer` (its group read from the catalogue, as the foreign key holds it), approved. */
async function listing(owner, title, type, offer) {
  const tag = `${process.pid}-${++n}`;
  const group = (await db.query('SELECT group_key FROM listing_offer_types WHERE key = $1', [offer])).rows[0].group_key;
  return inEtlAll([
    [`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
      VALUES ($1, $2, $3, $4, $5, $6, 22, true) RETURNING id`, [owner, `${TAG}${tag}`, title, type, offer, group]],
    [`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q550-' || $2 || '.webp')`, (id) => [id, tag]],
    [`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, (id) => [id]],
  ]);
}
async function property(owner, title) {
  const c = await city();
  return inEtlAll([
    [`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
      VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
      RETURNING id`, [owner, `${TAG}${++n}`, title, c]],
    [`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, (id) => [id]],
    [`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, (id) => [id]],
  ]);
}
/** G9: the owner's plain UPDATE on the app role. */
const flag = (owner, table, id, deal) => asApp(owner,
  `UPDATE ${table} SET deal_status = $2::${table === 'properties' ? 'property' : 'listing'}_deal_status WHERE id = $1 AND owner_id = app_account_id()`, [id, deal]);
/** H6: pause or switch back on, the owner's UPDATE on the app role. */
const active = (owner, id, on) => asApp(owner, 'UPDATE listings SET is_active = $2 WHERE id = $1 AND owner_id = app_account_id()', [id, on]);
/** What `who` was told about `target`, oldest first: [title, body]. */
const told = async (who, target) => (await db.query(
  'SELECT title, body FROM notifications WHERE account_id = $1 AND target_id = $2 ORDER BY created_at, id', [who, target])).rows.map((r) => [r.title, r.body]);
const toldAll = async (who) => (await db.query(
  'SELECT title, body FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows.map((r) => [r.title, r.body]);

let O, K, S, M, modSession;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  await cleanup();
  O = await mk('المعلن'); K = await mk('تواصل معه'); S = await mk('حفظه'); M = await mk('مشرف');
  // 0243's moderator: a moderators row, a live session, and an elevation on that session (its family derived by the trigger).
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [M]);
  modSession = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days') RETURNING id`, [M])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')`, [M, modSession]);
  assert.equal((await asApp(M, 'SELECT app_is_moderator() AS v', [], modSession)).rows[0].v, true,
    'the moderator fixture is not elevated, so every decision below would be refused for the wrong reason');
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

describe('R: «محجوز» on and off, in the words of what is offered', () => {
  const cases = [
    ['a sale', 'أسمنت مقاوم للرطوبة', 'cement', 'sale',
      ['أصبح الإعلان محجوزًا', 'السلعة "أسمنت مقاوم للرطوبة" محجوزة الآن.'],
      ['لم يعد الإعلان محجوزًا', 'السلعة "أسمنت مقاوم للرطوبة" متاحة من جديد.']],
    ['a rent', 'حفار للإيجار', 'excavator', 'rent',
      ['أصبح الإعلان محجوزًا', 'السلعة "حفار للإيجار" محجوزة الآن.'],
      ['لم يعد الإعلان محجوزًا', 'السلعة "حفار للإيجار" متاحة للتأجير من جديد.']],
    ['a rent by an old key (dailyRent)', 'حفار باليوم', 'excavator', 'dailyRent',
      ['أصبح الإعلان محجوزًا', 'السلعة "حفار باليوم" محجوزة الآن.'],
      ['لم يعد الإعلان محجوزًا', 'السلعة "حفار باليوم" متاحة للتأجير من جديد.']],
    ['a wanted purchase', 'مطلوب أسمنت', 'cement', 'wantedBuy',
      ['أصبح الطلب قيد الاتفاق', 'الطلب "مطلوب أسمنت" قيد الاتفاق الآن.'],
      ['لم يعد الطلب قيد الاتفاق', 'الطلب "مطلوب أسمنت" مفتوح من جديد.']],
    ['a wanted hire', 'مطلوب حفار للإيجار', 'excavator', 'wantedRent',
      ['أصبح الطلب قيد الاتفاق', 'الطلب "مطلوب حفار للإيجار" قيد الاتفاق الآن.'],
      ['لم يعد الطلب قيد الاتفاق', 'الطلب "مطلوب حفار للإيجار" مفتوح من جديد.']],
  ];
  for (const [what, title, type, offer, on, off] of cases) {
    test(`${what}: its contact and its saver read the mode's words`, async () => {
      const l = await listing(O, title, type, offer);
      await inEtl("INSERT INTO advert_contacts (kind, advert_id, owner_id, other_id) VALUES ('listing', $1, $2, $3)", [l, O, K]);
      await inEtl('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1, $2)', [S, l]);
      await flag(O, 'listings', l, 'reserved');
      await flag(O, 'listings', l, 'available');
      for (const who of [K, S]) assert.deepEqual(await told(who, l), [on, off], `${what}, told to ${who === K ? 'the contact' : 'the saver'}`);
      assert.deepEqual(await told(O, l), [], 'the owner is told nothing');
    });
  }
  test('CONTROL: a property keeps «العقار "X" محجوز الآن.» and «… متاح من جديد.»', async () => {
    const p = await property(O, 'شقة للبيع في النرجس');
    await inEtl('INSERT INTO saved_properties (account_id, property_id) VALUES ($1, $2)', [S, p]);
    await flag(O, 'properties', p, 'reserved');
    await flag(O, 'properties', p, 'available');
    assert.deepEqual(await told(S, p), [
      ['أصبح الإعلان محجوزًا', 'العقار "شقة للبيع في النرجس" محجوز الآن.'],
      ['لم يعد الإعلان محجوزًا', 'العقار "شقة للبيع في النرجس" متاح من جديد.'],
    ]);
  });
});

describe('D: a moderator\'s decision', () => {
  /** A good waiting for review, as an edit leaves it (pending), then the moderator's decision on an elevated session. */
  async function decide(title, type, offer, status, note, paused = false) {
    const l = await listing(O, title, type, offer);
    await inEtl(`UPDATE listings SET status = 'pending', is_active = $2 WHERE id = $1`, [l, !paused]);
    const r = await asApp(M, 'SELECT listing_review($1, $2::moderation_status, $3, 90) AS out', [l, status, note], modSession);
    assert.equal(r.rows[0].out, 'decided');
    return told(O, l);
  }
  test('a wanted post: «طلبك» in every decision', async () => {
    assert.deepEqual(await decide('مطلوب حديد', 'rebar', 'wantedBuy', 'approved', null),
      [['تم نشر طلبك في السوق', 'طلبك "مطلوب حديد" ظاهر الآن في سوق المواد والمعدات']]);
    assert.deepEqual(await decide('مطلوب حديد متوقف', 'rebar', 'wantedBuy', 'approved', null, true),
      [['تم اعتماد طلبك', 'طلبك "مطلوب حديد متوقف" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في سوق المواد والمعدات']]);
    assert.deepEqual(await decide('مطلوب حفار', 'excavator', 'wantedRent', 'rejected', 'الصور غير واضحة'),
      [['لم يتم نشر طلبك', 'طلبك "مطلوب حفار": الصور غير واضحة']]);
    assert.deepEqual(await decide('مطلوب حفار ثان', 'excavator', 'wantedRent', 'rejected', null),
      [['لم يتم نشر طلبك', 'طلبك "مطلوب حفار ثان" لم يُقبل. يمكنك تعديله وإعادة إرساله']]);
  });
  test('a sale and a rent: «عرضك», as before', async () => {
    assert.deepEqual(await decide('حديد تسليح', 'rebar', 'sale', 'approved', null),
      [['تم نشر عرضك في السوق', 'عرضك "حديد تسليح" ظاهر الآن في سوق المواد والمعدات']]);
    assert.deepEqual(await decide('حفار للإيجار الشهري', 'excavator', 'rent', 'rejected', null),
      [['لم يتم نشر عرضك', 'عرضك "حفار للإيجار الشهري" لم يُقبل. يمكنك تعديله وإعادة إرساله']]);
  });
});

describe('S: a saved post gone and back', () => {
  test('a wanted post is «الطلب … الذي حفظته»; a sale «السلعة … التي حفظتها»', async () => {
    const w = await listing(O, 'مطلوب بلوك', 'cement', 'wantedBuy');
    const s = await listing(O, 'بلوك أسمنتي', 'cement', 'sale');
    const saver = await mk('حافظ');
    await inEtl('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1, $2), ($1, $3)', [saver, w, s]);
    for (const l of [w, s]) { await active(O, l, false); await active(O, l, true); }
    assert.deepEqual(await told(saver, w), [
      ['إعلان محفوظ لم يعد متاحًا', 'الطلب "مطلوب بلوك" الذي حفظته لم يعد معروضًا.'],
      ['عاد إعلان محفوظ متاحًا', 'الطلب "مطلوب بلوك" الذي حفظته معروض من جديد.'],
    ]);
    assert.deepEqual(await told(saver, s), [
      ['إعلان محفوظ لم يعد متاحًا', 'السلعة "بلوك أسمنتي" التي حفظتها لم تعد معروضة.'],
      ['عاد إعلان محفوظ متاحًا', 'السلعة "بلوك أسمنتي" التي حفظتها معروضة من جديد.'],
    ]);
  });
});

describe('O: saved by someone', () => {
  test('the person who asked reads «أُضيف طلبك إلى المفضلة»; a seller «أُضيف عرضك إلى المفضلة»', async () => {
    const asker = await mk('صاحب الطلب'); const seller = await mk('بائع');
    const w = await listing(asker, 'مطلوب رمل', 'cement', 'wantedBuy');
    const s = await listing(seller, 'رمل مغسول', 'cement', 'sale');
    for (const l of [w, s]) await asApp(S, 'INSERT INTO saved_listings (account_id, listing_id) VALUES (app_account_id(), $1) ON CONFLICT DO NOTHING', [l]);
    assert.deepEqual(await told(asker, w), [['أُضيف طلبك إلى المفضلة', 'حفظ أحد المستخدمين "مطلوب رمل" في المفضلة.']]);
    assert.deepEqual(await told(seller, s), [['أُضيف عرضك إلى المفضلة', 'حفظ أحد المستخدمين "رمل مغسول" في المفضلة.']]);
  });
});

describe('C: a chat opened and not written in', () => {
  test('about a wanted post «بخصوص الطلب "X"»; about a sale «بخصوص السلعة "X"»', async () => {
    const asker = await mk('صاحب طلب الحديد'); const seller = await mk('بائع الحديد'); const caller = await mk('سعد');
    const w = await listing(asker, 'مطلوب حديد 16 مم', 'rebar', 'wantedBuy');
    const s = await listing(seller, 'حديد 16 مم', 'rebar', 'sale');
    for (const [other, l] of [[asker, w], [seller, s]]) {
      await asApp(caller, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [other, '', 'listing', l]);
    }
    // The worker's sweep, run as the worker runs it, eleven minutes on (other suites' threads may come first).
    for (let i = 0; i < 1000; i++) {
      const k = Number((await asWorker('SELECT conversation_opened_sweep(200, now() + interval \'11 minutes\') AS n')).rows[0].n);
      if (k === 0) break;
    }
    assert.deepEqual((await toldAll(asker)).filter(([t]) => t === 'تواصل جديد'), [['تواصل جديد', 'سعد فتح محادثة معك بخصوص الطلب "مطلوب حديد 16 مم"']]);
    assert.deepEqual((await toldAll(seller)).filter(([t]) => t === 'تواصل جديد'), [['تواصل جديد', 'سعد فتح محادثة معك بخصوص السلعة "حديد 16 مم"']]);
  });
});

describe('G: the callers are the ones 0454 and 0477 left', () => {
  test('listing_review: the app only; conversation_opened_sweep: the worker only; the three triggers: nobody', async () => {
    const acl = async (sig) => (await db.query(`SELECT coalesce(array_to_string(proacl, ','), '') AS a FROM pg_proc WHERE oid = $1::regprocedure`, [sig])).rows[0].a;
    assert.equal(await acl('listing_review(uuid, moderation_status, text, integer)'), 'mokawlon_owner=X/mokawlon_owner,mokawlon_app=X/mokawlon_owner');
    assert.equal(await acl('conversation_opened_sweep(integer, timestamptz)'), 'mokawlon_owner=X/mokawlon_owner,mokawlon_worker=X/mokawlon_owner');
    for (const t of ['trg_advert_reserved_tells()', 'trg_saved_advert_tells_savers()', 'trg_saved_advert_tells_owner()']) {
      assert.equal(await acl(t), 'mokawlon_owner=X/mokawlon_owner', t);
    }
  });
});
