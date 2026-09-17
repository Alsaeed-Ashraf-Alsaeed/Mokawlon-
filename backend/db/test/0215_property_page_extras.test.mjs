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
let db, app, ro, owner, live, pending;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  ro = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_ro') });
  await app.connect(); await ro.connect();
  owner = (await db.query(`INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مؤسسة العقار', 'own-0215') RETURNING id`,
    [PHONES[0]])).rows[0].id;
  const advert = async (slug, key) => {
    await db.query('BEGIN');
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, legacy_key, title, property_type, offer_type, offer_group,
                               ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200077', '2999-01-01') RETURNING id`,
      [owner, slug, key])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
    return id;
  };
  live = await advert('p-0215-live', 'Fs1LiveAutoId0000001');
  pending = await advert('p-0215-pending', 'Fs2PendingAutoId0002');
  await db.query(`UPDATE properties SET status='approved', reviewed_at=now(), expires_at=now() + interval '60 days'
                   WHERE id = $1`, [live]);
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
