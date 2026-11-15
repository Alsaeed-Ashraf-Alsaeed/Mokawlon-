// منصة مقاولون — 0369: a contractor's account posts no project request (NOT-A-CUSTOMER). The floor under D3's own
// question: refused for a signed-in caller holding a contractor profile; an owner's fixture is not asked. Since 0457 the loader
// passes only with the request's own Firebase id (0457's test holds the rest).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { contractor: '+966552183655', customer: '+966552183656' };
let db, app, ids = {}, city;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH))
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.contractor]);
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
async function cleanup() {
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

// The Firebase id only when the loader writes one: the app role may not name `legacy_key` at all (0040).
const insert = (c, who, key = null) => key === null
  ? c.query(`INSERT INTO requests (customer_id, slug, details, city_id) VALUES ($1, 'nac-' || gen_random_uuid(), 'طلب تجربة', $2) RETURNING id`,
    [who, city])
  : c.query(`INSERT INTO requests (customer_id, slug, details, city_id, legacy_key) VALUES ($1, 'nac-' || gen_random_uuid(), 'طلب تجربة', $2, $3) RETURNING id`,
    [who, city, key]);
const as = async (c, settings, run) => {
  await c.query('BEGIN');
  try {
    for (const [k, v] of Object.entries(settings)) await c.query('SELECT set_config($1, $2, true)', [k, v]);
    const r = await run(); await c.query('COMMIT'); return r;
  } catch (e) { await c.query('ROLLBACK'); throw e; }
};
const refusalOf = (run) => run().then(() => null, (e) => [e.code, e.constraint]);
const count = async (who) => Number((await db.query('SELECT count(*) FROM requests WHERE customer_id = $1', [who])).rows[0].count);

describe('0369 a contractor posts no project request', () => {
  test('a signed-in contractor is refused by name, nothing written; a customer posts', async () => {
    assert.deepEqual(await refusalOf(() => as(app, { 'app.role': 'user', 'app.account_id': ids.contractor }, () => insert(app, ids.contractor))),
      ['42501', 'not_a_customer']);
    assert.equal(await count(ids.contractor), 0);
    await as(app, { 'app.role': 'user', 'app.account_id': ids.customer }, () => insert(app, ids.customer));
    assert.equal(await count(ids.customer), 1, 'CONTROL: a customer\'s request did not land');
  });

  test('the loader brings a contractor\'s Firebase request over (its Firebase id, since 0457), and an owner\'s fixture with no caller is not refused', async () => {
    await as(db, { 'app.role': 'etl' }, () => insert(db, ids.contractor, 'nac-firebase-doc'));
    await insert(db, ids.contractor);
    assert.equal(await count(ids.contractor), 2);
  });

  test('an existing request stays its poster\'s to edit: since 0457 the trigger reads only an insert, customer_id and deleted_at', async () => {
    const { rows: [t] } = await db.query(
      `SELECT pg_get_triggerdef(oid) ~ 'BEFORE INSERT OR UPDATE OF customer_id, deleted_at ON public.requests ' AS shape
         FROM pg_trigger WHERE tgname = 'requests_customer_only'`);
    assert.deepEqual(t, { shape: true });
  });
});
