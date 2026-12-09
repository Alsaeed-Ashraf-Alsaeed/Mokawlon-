// منصة مقاولون — 0507: an item sent back to the moderators' queue after a decision tells each of them with a notice of its own,
// never ridden on the quarter-hour digest (the owner, 22 Nov 2026, pathwalk item 5: «5-fix it»).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE WALK'S FAILURE, REPLAYED FOR EACH KIND: an item is born pending (the digest rings), every moderator READS the digest, a
// moderator refuses the item through its review door, and its owner edits it the way core does — all inside one quarter hour.
// Before 0507 nobody was told of the return, because the digest read a moment ago stood for the whole quarter hour. Every write
// here is made as the app role with a session, through the doors production calls (AGENTS.md: a notice is proven in the inbox
// after a non-ETL write); the setup alone (accounts, a row born pending, an upload) is the owner's.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { seller: '+966552190504', modA: '+966552190505', modB: '+966552190506', revoked: '+966552190507', contractor: '+966552190508' };
// The words are written here, never read from the function under test.
const BACK = {
  listings: 'عرض أُعيد إرساله للمراجعة', properties: 'عقار أُعيد إرساله للمراجعة', sponsored_ads: 'إعلان أُعيد إرساله للمراجعة',
  requests: 'مشروع أُعيد إرساله للمراجعة', verification_requests: 'طلب توثيق أُعيد إرساله للمراجعة',
};
const DIGEST = {
  listings: 'عروض جديدة بانتظار المراجعة', properties: 'عقارات جديدة بانتظار المراجعة', sponsored_ads: 'إعلانات جديدة بانتظار المراجعة',
  requests: 'مشاريع جديدة بانتظار المراجعة', verification_requests: 'طلبات توثيق جديدة بانتظار المراجعة',
};
const OPENS = { listings: 'listingQueue', properties: 'propertyQueue', sponsored_ads: 'adQueue', requests: 'projectQueue', verification_requests: 'verificationQueue' };
const QUEUE = { listings: 'قائمة العروض', properties: 'قائمة العقارات', sponsored_ads: 'قائمة الإعلانات', requests: 'قائمة المشاريع', verification_requests: 'قائمة التوثيق' };
const NAMED = { listings: 'العرض', properties: 'العقار', sponsored_ads: 'الإعلان', requests: 'المشروع', verification_requests: 'طلب التوثيق' };

let db, app, id, session = {}, cityId, regionId;
let seq = 0;

async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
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
  await db.query('INSERT INTO moderators (account_id, revoked_at) VALUES ($1, now())', [id.revoked]);
  for (const m of ['modA', 'modB']) {
    await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id[m], session[m]]);
  }
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** `sql` on the app role as `who`, with their session: the connection and the settings the API's withActor gives a request. */
async function asApp(who, sql, params = []) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [id[who], session[who]]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
/** The setup's own writes, as the seller on the owner connection (a row born pending is what every create door leaves). */
async function asOwner(who, fn, etl = false) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [id[who]]);
    if (etl) await db.query("SELECT set_config('app.role', 'etl', true)");
    const out = await fn();
    await db.query('COMMIT');
    return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const born = {
  listings: (who = 'seller', title = 'أسمنت مقاوم للرطوبة للبيع بالجملة') => asOwner(who, async () => {
    const l = (await db.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, unit_key, quantity)
      VALUES (app_account_id(), $1, $2, 'cement', 'sale', 'sale', 'كيس', 10) RETURNING id`, [`r504-l-${process.pid}-${++seq}`, title])).rows[0].id;
    await db.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')", [l]);
    return l;
  }),
  properties: (who = 'seller', title = 'فيلا دورين مع ملحق في حي الملقا') => asOwner(who, async () => {
    const p = (await db.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry)
      VALUES (app_account_id(), $1, $2, 'villa', 'sale', 'sale', '7200123', (now() + interval '1 year')::date) RETURNING id`,
      [`r504-p-${process.pid}-${++seq}`, title])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [p]);
    return p;
  }),
  sponsored_ads: (who = 'seller', title = 'تشطيبات داخلية بالرياض خلال أسبوع') => asOwner(who, async () => (await db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, city_id, region_id)
     VALUES (app_account_id(), $1, $2, 'فريق كامل جاهز للتنفيذ خلال أسبوع.', $3, $4) RETURNING id`,
    [`r504-a-${process.pid}-${++seq}`, title, cityId, regionId])).rows[0].id),
  requests: (who = 'seller', details = 'ترميم واجهة فيلا مع دهان خارجي للأسوار في حي النرجس') => asOwner(who, async () => (await db.query(
    'INSERT INTO requests (customer_id, slug, details) VALUES (app_account_id(), $1, $2) RETURNING id',
    [`r504-r-${process.pid}-${++seq}`, details])).rows[0].id),
};
/** A moderator's decision through the kind's review door, as core's admin routes call it. */
const decide = {
  listings: (row, status, who = 'modA') => asApp(who, "SELECT listing_review($1, $2::moderation_status, $3)", [row, status, status === 'rejected' ? 'الصور غير واضحة' : null]),
  properties: (row, status, who = 'modA') => asApp(who, "SELECT property_review($1, $2::moderation_status, $3)", [row, status, status === 'rejected' ? 'الصور غير واضحة' : null]),
  sponsored_ads: (row, status, who = 'modA') => asApp(who, "SELECT ad_review($1, $2::moderation_status, $3)", [row, status, status === 'rejected' ? 'الصور غير واضحة' : null]),
  requests: (row, status, who = 'modA') => asApp(who, "SELECT request_review($1, $2::request_status, $3)", [row, status === 'approved' ? 'open' : status, status === 'rejected' ? 'اذكر المدينة' : null]),
};
/** The owner's edit as core writes it: the boards' UPDATE (their publish trigger sends it back), a project's D4 then its door. */
const edit = {
  listings: (row, title, who = 'seller') => asApp(who, 'UPDATE listings SET title = $2 WHERE id = $1', [row, title]),
  properties: (row, title, who = 'seller') => asApp(who, 'UPDATE properties SET title = $2 WHERE id = $1', [row, title]),
  sponsored_ads: (row, title, who = 'seller') => asApp(who, 'UPDATE sponsored_ads SET title = $2 WHERE id = $1', [row, title]),
  requests: async (row, details, who = 'seller') => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
        [id[who], session[who]]);
      await app.query('UPDATE requests SET details = $2 WHERE id = $1', [row, details]);
      await app.query('COMMIT');
      // 0511 (L4): no app-facing role may call request_resubmit any more; its body is called as the owner role, in the same session settings.
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [id[who], session[who]]);
        const back = (await db.query('SELECT request_resubmit($1) AS s', [row])).rows[0].s;
        await db.query('COMMIT');
        return back;
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    } catch (e) { await app.query('ROLLBACK'); throw e; }
  },
};
const statusOf = async (table, row) => (await db.query(`SELECT status::text AS s FROM ${table} WHERE id = $1`, [row])).rows[0].s;
/** Each moderator reads their inbox the way the bell does: every notice marked read through K3's door. */
const readAll = async () => { for (const m of ['modA', 'modB']) await asApp(m, 'SELECT notifications_mark_all_read()'); };
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
const quarterHourAgo = () => db.query(
  "UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = ANY($1)", [Object.values(id)]);
/** Every notice each fixture account holds, oldest first. */
async function inbox() {
  const { rows } = await db.query(
    `SELECT n.account_id, n.id, n.title, n.body, n.type::text AS type, n.by_system, n.actor_id, n.target_type, n.target_id,
            n.opens::text AS opens, n.read
       FROM notifications n WHERE n.account_id = ANY($1) ORDER BY n.created_at, n.id`, [Object.values(id)]);
  return Object.fromEntries(Object.entries(id).map(([k, v]) => [k, rows.filter((r) => r.account_id === v)]));
}
const titles = async () => Object.fromEntries(Object.entries(await inbox()).map(([k, v]) => [k, v.map((r) => r.title)]));

for (const kind of ['listings', 'properties', 'sponsored_ads', 'requests']) {
  describe(`0507 ${kind}: a return to the queue tells each moderator on its own`, () => {
    test('THE WALK: born pending, the digest READ, refused through the door, edited by its owner, all in one quarter hour — each live '
      + 'moderator gets a new UNREAD notice naming it and opening the queue; the owner and the revoked moderator nothing', async () => {
      await fresh();
      const row = await born[kind]();
      assert.deepEqual((await titles()).modA, [DIGEST[kind]], 'CONTROL: the digest rang for the item born pending');
      await readAll();
      await decide[kind](row, 'rejected');
      assert.equal(await statusOf(kind, row), 'rejected', 'CONTROL: the door refused it');
      const name = kind === 'requests' ? 'ترميم واجهة فيلا مع دهان خارجي للأسوار بالكامل' : 'فيلا معدلة للبيع في حي الملقا شمال الرياض';
      await edit[kind](row, name);
      assert.equal(await statusOf(kind, row), 'pending', 'the edit did not send it back to the queue');
      const box = await inbox();
      for (const m of ['modA', 'modB']) {
        assert.deepEqual(box[m].map((r) => r.title), [DIGEST[kind], BACK[kind]], `${m} was not told of the return`);
        const n = box[m][1];
        assert.deepEqual([n.type, n.by_system, n.actor_id, n.target_type, n.target_id, n.opens, n.read],
          ['system', true, null, null, null, OPENS[kind], false], 'the notice is not the system\'s, unread, opening the queue');
        // notice_cut at forty code points, cut at a word, then an ellipsis: worked out here by hand.
        const cut = kind === 'requests' ? 'ترميم واجهة فيلا مع دهان خارجي للأسوار…' : 'فيلا معدلة للبيع في حي الملقا شمال…';
        assert.equal(n.body, `أُعيد إرسال ${NAMED[kind]} "${cut}" وهو بانتظار المراجعة في ${QUEUE[kind]}.`);
        // Its push is queued with it (0160's emit): the inbox row and its push are one thing.
        assert.equal(Number((await db.query('SELECT count(*) FROM outbox WHERE dedupe_key = $1', [`push:${n.id}`])).rows[0].count), 1,
          'no push was queued for the notice');
      }
      assert.deepEqual([box.seller.filter((r) => r.type === 'system').length, box.revoked.length], [0, 0],
        'the owner who sent it back, or a revoked moderator, was told');
    });

    test('a published item edited goes back and is told too; edited again while it waits, nobody is told twice; refused again and '
      + 'sent back again, told again — once per decision', async () => {
      await fresh();
      const row = await born[kind]();
      await decide[kind](row, 'approved');
      await fresh();
      await edit[kind](row, 'عنوان معدل بعد النشر للمراجعة');
      assert.equal(await statusOf(kind === 'requests' ? 'requests' : kind, row), kind === 'requests' ? 'open' : 'pending');
      // A project's edit keeps it on the board (D4): nothing returns, nobody is told. The three boards go back.
      assert.deepEqual((await titles()).modB, kind === 'requests' ? [] : [BACK[kind]]);
      if (kind === 'requests') return;
      await edit[kind](row, 'عنوان معدل مرة ثانية وهو ينتظر');
      assert.deepEqual((await titles()).modB, [BACK[kind]], 'an edit of a waiting item told the moderators again');
      await decide[kind](row, 'rejected');
      await edit[kind](row, 'عنوان معدل بعد الرفض الثاني');
      assert.deepEqual((await titles()).modB, [BACK[kind], BACK[kind]], 'the second return was not told');
    });

    test('a new submission still rides the digest of its quarter hour, and a return\'s notice is not that digest', async () => {
      await fresh();
      const row = await born[kind]();
      await decide[kind](row, 'rejected');
      await fresh();
      await edit[kind](row, 'عنوان معدل يعود إلى المراجعة');
      // No digest in the quarter hour, only the return's notice: a new item born now still rings the digest.
      await born[kind]();
      assert.deepEqual((await titles()).modA, [BACK[kind], DIGEST[kind]], 'the return\'s notice stood for the digest');
      await born[kind]();
      assert.deepEqual((await titles()).modA, [BACK[kind], DIGEST[kind]], 'a second new item inside the quarter hour was told again');
      await quarterHourAgo();
      await born[kind]();
      assert.deepEqual((await titles()).modA, [BACK[kind], DIGEST[kind], DIGEST[kind]], 'past the quarter hour the digest did not ring');
    });
  });
}

describe('0507 who is told of a return', () => {
  test('a moderator who sends back their own item is not told of it, the other is; the ETL tells nobody', async () => {
    await fresh();
    const mine = await born.listings('modA');
    await decide.listings(mine, 'rejected', 'modB');
    await fresh();
    await edit.listings(mine, 'عرض المشرف بعد التعديل', 'modA');
    assert.deepEqual([(await titles()).modA, (await titles()).modB], [[], [BACK.listings]]);
    await fresh();
    const loaded = await born.listings();
    await decide.listings(loaded, 'rejected');
    await fresh();
    await asOwner('seller', () => db.query("UPDATE listings SET status = 'pending' WHERE id = $1", [loaded]), true);
    assert.equal(await statusOf('listings', loaded), 'pending', 'CONTROL: the ETL\'s write moved it');
    assert.deepEqual(Object.values(await titles()).flat(), [], 'a load in ETL mode told somebody');
  });
});

describe('0507 a verification request', () => {
  const upload = async () => (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
     VALUES ($1, 'verification_doc', $2, 'application/pdf', 2048, now()) RETURNING id`,
    [id.contractor, `verification/${id.contractor}/${crypto.randomUUID()}.pdf`])).rows[0].id;
  const submit = async (number) => (await asApp('contractor',
    "SELECT * FROM verification_submit('commercialRegistration', $1, $2)", [number, await upload()]))[0];
  const verdict = async (status) => {
    const { submissions } = (await db.query('SELECT submissions FROM verification_requests WHERE account_id = $1', [id.contractor])).rows[0];
    return asApp('modA', 'SELECT verification_decide($1, $2, $3::verification_status, $4)',
      [id.contractor, submissions, status, status === 'rejected' ? 'الوثيقة غير واضحة' : null]);
  };

  test('refused by a MODERATOR, then sent again inside the quarter hour of a digest they read: told on its own, naming the '
    + 'contractor; refused by the format check, or sent again while it waits, it rides the digest as before', async () => {
    await fresh();
    await db.query("UPDATE accounts SET name = 'طرف' WHERE id = $1", [id.contractor]);
    assert.equal((await submit('1010101010')).status, 'pending');
    assert.deepEqual((await titles()).modB, [DIGEST.verification_requests], 'CONTROL: the first submission rang the digest');
    await readAll();
    await verdict('rejected');
    assert.equal((await submit('2020202020')).status, 'pending');
    let box = await inbox();
    assert.deepEqual(box.modB.map((r) => r.title), [DIGEST.verification_requests, BACK.verification_requests],
      'a resubmission after a moderator\'s refusal was not told');
    const n = box.modB[1];
    const { contractor_name: who } = (await db.query('SELECT contractor_name FROM verification_requests WHERE account_id = $1', [id.contractor])).rows[0];
    assert.equal(n.body, `أُعيد إرسال طلب التوثيق "${who}" وهو بانتظار المراجعة في قائمة التوثيق.`);
    assert.deepEqual([n.opens, n.read, n.actor_id], ['verificationQueue', false, null]);
    assert.deepEqual(box.contractor.filter((r) => r.type === 'system' && r.title === BACK.verification_requests), []);
    // Sent again while it still waits: no decision since, so no return — it goes the digest's way. The digest of this quarter
    // hour was READ above, so since 0509 it stands for nothing new and the digest is written again, under the digest's title.
    await submit('3030303030');
    assert.deepEqual((await titles()).modB, [DIGEST.verification_requests, BACK.verification_requests, DIGEST.verification_requests],
      'a resubmission while waiting was told on its own, or not the digest\'s way');
    // Refused by the format check (no moderator's decision), then sent again: the digest's way, and that digest is unread now,
    // so it rides it.
    assert.equal((await submit('123')).status, 'rejected');
    assert.equal((await submit('4040404040')).status, 'pending');
    box = await inbox();
    assert.deepEqual(box.modB.map((r) => r.title), [DIGEST.verification_requests, BACK.verification_requests, DIGEST.verification_requests],
      'a return after the format check\'s own refusal was told as a moderator\'s');
  });
});
