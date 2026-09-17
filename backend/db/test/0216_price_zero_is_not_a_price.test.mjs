// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0216_price_zero_is_not_a_price.sql`: a zero price is refused on
// both boards' tables; the smallest positive price, the ceiling and NULL are not.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { databaseUrl } from './database-url.mjs';

const PHONE = '+966552170001';
let db, owner;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts CASCADE');
  owner = (await db.query(`INSERT INTO accounts (phone, name, slug) VALUES ($1, 'بائع', 'own-0216') RETURNING id`,
    [PHONE])).rows[0].id;
});
after(async () => {
  await db.query('TRUNCATE accounts CASCADE');
  await db.end();
});

/** One insert in its own rolled-back transaction; answers the SQLSTATE and constraint, or 'ok'. */
async function tryInsert(sql, params) {
  await db.query('BEGIN');
  try {
    await db.query(sql, params);
    return 'ok';
  } catch (err) {
    return `${err.code} ${err.constraint}`;
  } finally {
    await db.query('ROLLBACK');
  }
}

// `wanted` needs no licence fields; the price column is what is under test.
const property = (price) => tryInsert(
  `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, price)
   VALUES ($1, 'p-0216', 'مطلوب شقة للشراء', 'apartment', 'wantedBuy', 'wanted', $2)`, [owner, price]);
const listing = (price) => tryInsert(
  `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
   VALUES ($1, 'l-0216', 'أسمنت للبيع', 'cement', 'sale', 'sale', $2)`, [owner, price]);

for (const [table, insert] of [['properties', property], ['listings', listing]]) {
  test(`${table}: a zero price is refused by ${table}_price_check`, async () => {
    assert.equal(await insert(0), `23514 ${table}_price_check`);
    assert.equal(await insert('0.00'), `23514 ${table}_price_check`);
    assert.equal(await insert(-1), `23514 ${table}_price_check`);
    assert.equal(await insert('100000000000.01'), `23514 ${table}_price_check`);
  });

  test(`${table}: NULL, the smallest positive price and the ceiling are admitted — the control`, async () => {
    assert.equal(await insert(null), 'ok');
    assert.equal(await insert('0.01'), 'ok');
    assert.equal(await insert(100000000000), 'ok');
  });
}

// ON A DATABASE THAT ALREADY HOLDS ZEROS. From empty the migration's UPDATEs have nothing
// to touch, so the tests above cannot see what they do to a row; this replays the
// migration's own body on a seeded pre-0216 state (`mokawlon-47`, 6a verification).
const BODY = readFileSync(new URL('../migrations/0216_price_zero_is_not_a_price.sql', import.meta.url), 'utf8')
  .split('-- Up Migration')[1];

/** A pre-0216 database: the old CHECKs, and one APPROVED, LIVE property and listing priced 0. */
async function seededPre0216() {
  for (const t of ['properties', 'listings']) {
    await db.query(`ALTER TABLE ${t} DROP CONSTRAINT ${t}_price_check`);
    await db.query(`ALTER TABLE ${t} ADD CONSTRAINT ${t}_price_check CHECK (price IS NULL OR price BETWEEN 0 AND 100000000000)`);
  }
  const p = (await db.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, price)
     VALUES ($1, 'p-0216-up', 'مطلوب شقة للشراء', 'apartment', 'wantedBuy', 'wanted', 0) RETURNING id`, [owner])).rows[0].id;
  await db.query(`UPDATE properties SET status='approved', reviewed_at=now(), review_note='مقبول',
                    expires_at = now() + interval '60 days' WHERE id=$1`, [p]);
  const l = (await db.query(
    `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
     VALUES ($1, 'l-0216-up', 'أسمنت للبيع', 'cement', 'sale', 'sale', 0) RETURNING id`, [owner])).rows[0].id;
  await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')`, [l]);
  await db.query(`UPDATE listings SET status='approved', reviewed_at=now(), review_note='مقبول',
                    expires_at = now() + interval '60 days' WHERE id=$1`, [l]);
  // The seed's own inserts queue the deferred photo-floor checks, and ALTER TABLE refuses a
  // table with pending trigger events; fire them here, so the replayed body starts from a
  // committed-looking state. (The body's own UPDATEs queue none: measured, a migration
  // without a SET CONSTRAINTS line passes both tests below.)
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  return { p, l };
}

const state = async ({ p, l }) => ({
  property: (await db.query(
    `SELECT status::text, price, review_note, reviewed_at IS NOT NULL AS reviewed,
            EXISTS (SELECT 1 FROM properties_live v WHERE v.id = p.id) AS live
       FROM properties p WHERE id = $1`, [p])).rows[0],
  listing: (await db.query(
    `SELECT status::text, price, review_note, reviewed_at IS NOT NULL AS reviewed,
            EXISTS (SELECT 1 FROM listings_live v WHERE v.id = l.id) AS live
       FROM listings l WHERE id = $1`, [l])).rows[0],
});

test('upgrade: an approved advert priced 0 keeps its approval and stays live; only the price changes', async () => {
  await db.query('BEGIN');
  try {
    const ids = await seededPre0216();
    const before = await state(ids);
    // POSITIVE CONTROL: the state this is about was really built.
    for (const row of Object.values(before)) {
      assert.deepEqual(row, { status: 'approved', price: '0.00', review_note: 'مقبول', reviewed: true, live: true });
    }
    await db.query(BODY);
    // The bypass ends inside the body: node-pg-migrate runs pending migrations in one
    // transaction, and the next file must not inherit app.role = 'etl'.
    assert.equal((await db.query('SELECT app_is_etl() AS v')).rows[0].v, false, 'the ETL bypass outlived the migration body');
    const after = await state(ids);
    for (const row of Object.values(after)) {
      assert.deepEqual(row, { status: 'approved', price: null, review_note: 'مقبول', reviewed: true, live: true });
    }
  } finally {
    await db.query('ROLLBACK');
  }
});

test('and without the bypass the same UPDATEs un-approve both — the arm that shows the one above can fail', async () => {
  await db.query('BEGIN');
  try {
    const ids = await seededPre0216();
    const withoutBypass = BODY.replace("SELECT set_config('app.role', 'etl', true);", '');
    assert.notEqual(withoutBypass, BODY, 'CONTROL: the bypass line was found in the migration');
    await db.query(withoutBypass);
    const after = await state(ids);
    assert.equal(after.property.status, 'pending');
    assert.equal(after.listing.status, 'pending');
    assert.equal(after.property.live || after.listing.live, false);
  } finally {
    await db.query('ROLLBACK');
  }
});
