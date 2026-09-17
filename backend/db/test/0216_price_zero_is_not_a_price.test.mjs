// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0216_price_zero_is_not_a_price.sql`: a zero price is refused on
// both boards' tables; the smallest positive price, the ceiling and NULL are not.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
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
