// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0215_property_page_extras.sql`: both functions answer for a
// live property, and NULL — indistinguishable from nobody — for one that is not.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const PHONES = ['+966552150001', '+966552150002'];
let db, app, ro, owner, live, pending, closed, expired, lapsed, paused, removed;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  ro = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_ro') });
  await app.connect(); await ro.connect();
  owner = (await db.query(`INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مؤسسة العقار', 'own-0215') RETURNING id`,
    [PHONES[0]])).rows[0].id;
  const advert = async (slug, key, expiry = '2999-01-01') => {
    // 0247 refuses an INSERT on a licence that has already lapsed, so a lapsed advert is
    // created on a live licence and AGED inside the same transaction — which is what time
    // does to one. The ageing UPDATE is a content edit and resets `status` to pending; that
    // is harmless here BECAUSE every caller approves afterwards, and it is the reason the
    // ageing happens here rather than after `approve`.
    const lapsed = (await db.query(
      `SELECT $1::date <= (now() AT TIME ZONE 'Asia/Riyadh')::date AS v`, [expiry])).rows[0].v;
    await db.query('BEGIN');
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, legacy_key, title, property_type, offer_type, offer_group,
                               ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200077',
               CASE WHEN $5 THEN (now() AT TIME ZONE 'Asia/Riyadh')::date + 365
                    ELSE $4::date END) RETURNING id`,
      [owner, slug, key, expiry, lapsed])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    if (lapsed) {
      await db.query('UPDATE properties SET ad_license_expiry = $2::date WHERE id = $1', [id, expiry]);
      // One thing changed and one only: the ageing UPDATE resets `status` to pending, which is
      // where the insert left it, so an aged fixture differs from a fresh one in the licence
      // date alone. Asserted, because every caller then approves and would not notice.
      const after = (await db.query(
        'SELECT status::text AS s, is_active FROM properties WHERE id = $1', [id])).rows[0];
      assert.equal(after.s, 'pending', 'ageing the licence left a status the caller did not choose');
      assert.equal(after.is_active, true, 'ageing the licence switched the advertisement off');
    }
    await db.query('COMMIT');
    return id;
  };
  live = await advert('p-0215-live', 'Fs1LiveAutoId0000001');
  pending = await advert('p-0215-pending', 'Fs2PendingAutoId0002');
  const approve = (id) => db.query(`UPDATE properties SET status='approved', reviewed_at=now(),
                                      expires_at=now() + interval '60 days' WHERE id = $1`, [id]);
  await approve(live);
  // THE CONDITIONS A HAND-WRITTEN PREDICATE FORGETS (`mokawlon-47`: a definer testing
  // approved, active, not deleted, owner visible and unexpired — no deal status, no
  // licence — passed every test and published closed and licence-lapsed adverts).
  closed = await advert('p-0215-closed', 'Fs3ClosedAutoId00003');
  await approve(closed);
  await db.query(`UPDATE properties SET deal_status = 'closed' WHERE id = $1`, [closed]);
  expired = await advert('p-0215-expired', 'Fs4ExpiredAutoId0004');
  await approve(expired);
  await db.query(`UPDATE properties SET expires_at = now() - interval '1 minute' WHERE id = $1`, [expired]);
  // The licence lapses TODAY in Riyadh. The advert is created on a live licence and aged
  // inside `advert` (0247), then approved here — so what this row tests is still a lapsed
  // licence and nothing else, rather than an advert that is pending for another reason.
  lapsed = await advert('p-0215-lapsed', 'Fs5LapsedAutoId00005',
    (await db.query(`SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date)::text AS d`)).rows[0].d);
  await approve(lapsed);
  // One case per condition the view carries (`mokawlon-47`: dropping `is_active` or
  // `deleted_at IS NULL` from a hand-written predicate survived every test before).
  paused = await advert('p-0215-paused', 'Fs6PausedAutoId00006');
  await approve(paused);
  await db.query(`UPDATE properties SET is_active = false WHERE id = $1`, [paused]);
  removed = await advert('p-0215-removed', 'Fs7RemovedAutoId0007');
  await approve(removed);
  await db.query(`UPDATE properties SET deleted_at = now() WHERE id = $1`, [removed]);
});
after(async () => { await db?.end(); await app?.end(); await ro?.end(); });

const asApp = async (sql, params) => {
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  return (await app.query(sql, params)).rows[0];
};

test('a live property: its advertiser name and its Firestore id, as the app role', async () => {
  const r = await asApp('SELECT property_advertiser_name($1) AS n, property_firestore_id($1) AS f', [live]);
  assert.deepEqual(r, { n: 'مؤسسة العقار', f: 'Fs1LiveAutoId0000001' });
});

test('CONTROL: each "not live" advert is approved, and off the board for its own reason', async () => {
  const { rows } = await db.query(
    `SELECT slug, status::text, deal_status::text, expires_at < now() AS expired,
            ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date AS lapsed,
            is_active, deleted_at IS NOT NULL AS deleted,
            EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p.id) AS live
       FROM properties p WHERE id = ANY($1) ORDER BY slug`, [[closed, expired, lapsed, paused, removed, live]]);
  assert.deepEqual(rows.map((r) => [r.slug, r.status, r.deal_status, r.expired, r.lapsed, r.is_active, r.deleted, r.live]), [
    ['p-0215-closed', 'approved', 'closed', false, false, true, false, false],
    ['p-0215-expired', 'approved', 'available', true, false, true, false, false],
    ['p-0215-lapsed', 'approved', 'available', false, true, true, false, false],
    ['p-0215-live', 'approved', 'available', false, false, true, false, true],
    ['p-0215-paused', 'approved', 'available', false, false, false, false, false],
    ['p-0215-removed', 'approved', 'available', false, false, true, true, false],
  ]);
});

test('a closed deal, an expired advert, a lapsed licence, a paused and a deleted advert answer NULL', async () => {
  for (const id of [closed, expired, lapsed, paused, removed]) {
    assert.deepEqual(await asApp('SELECT property_advertiser_name($1) AS n, property_firestore_id($1) AS f', [id]),
      { n: null, f: null });
  }
});

test('a property not live, and an id that is nobody, answer the same NULL', async () => {
  const hidden = await asApp('SELECT property_advertiser_name($1) AS n, property_firestore_id($1) AS f', [pending]);
  const nobody = await asApp('SELECT property_advertiser_name($1) AS n, property_firestore_id($1) AS f',
    ['01890a5d-ac96-774b-bcce-b302099a9999']);
  assert.deepEqual(hidden, { n: null, f: null });
  assert.deepEqual(nobody, hidden);
});

test('an owner suspended takes the answer away with the advert', async () => {
  await db.query("UPDATE accounts SET suspended_at = now(), suspension_reason = 'تجربة' WHERE id = $1", [owner]);
  try {
    assert.deepEqual(await asApp('SELECT property_advertiser_name($1) AS n, property_firestore_id($1) AS f', [live]),
      { n: null, f: null });
  } finally {
    await db.query('UPDATE accounts SET suspended_at = NULL, suspension_reason = NULL WHERE id = $1', [owner]);
  }
});

test('the app may call them; analytics and the worker may not; the column stays ungranted', async () => {
  const { rows: [r] } = await db.query(
    `SELECT has_function_privilege('mokawlon_app', 'property_firestore_id(uuid)', 'EXECUTE') AS app_f,
            has_function_privilege('mokawlon_app', 'property_advertiser_name(uuid)', 'EXECUTE') AS app_n,
            has_function_privilege('mokawlon_ro', 'property_firestore_id(uuid)', 'EXECUTE') AS ro_f,
            has_function_privilege('mokawlon_worker', 'property_advertiser_name(uuid)', 'EXECUTE') AS worker_n,
            has_column_privilege('mokawlon_app', 'properties', 'legacy_key', 'SELECT') AS app_col`);
  assert.deepEqual(r, { app_f: true, app_n: true, ro_f: false, worker_n: false, app_col: false });
  await assert.rejects(() => ro.query('SELECT property_firestore_id($1)', [live]), (e) => e.code === '42501');
});
