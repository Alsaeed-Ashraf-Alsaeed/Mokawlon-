// منصة مقاولون — 0378 (NOTIFY-ALL E): an advert saved to someone's favourites tells its owner, once per saver per
// advert, ever — through the write the clients make (core's save: a direct insert under saved_*_own).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { owner: '+966552183693', saver: '+966552183694', other: '+966552183695' };
let db, app, ids = {};
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
  }
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
let n = 0;
const inTx = async (fn) => { await db.query('BEGIN'); try { const r = await fn(); await db.query('COMMIT'); return r; } catch (e) { await db.query('ROLLBACK'); throw e; } };
const listing = (title = 'شيول للبيع') => inTx(async () => {
  const id = (await db.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group)
    VALUES ($1, $2, $3, 'excavator', 'sale', 'sale') RETURNING id`, [ids.owner, `e-l-${process.pid}-${++n}`, title])).rows[0].id;
  await db.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://x/1.webp')", [id]);
  return id;
});
const property = () => inTx(async () => {
  const id = (await db.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, ad_license_number, ad_license_expiry, location)
    VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', '7200077', '2030-12-31', point(46.7, 24.7)) RETURNING id`, [ids.owner, `e-p-${process.pid}-${++n}`])).rows[0].id;
  await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
  return id;
});
// core's L2 and L3, as written there.
const save = (who, table, col, id) => asApp(who, `INSERT INTO ${table} (account_id, ${col}) VALUES (app_account_id(), $1) ON CONFLICT DO NOTHING`, [id]);
const unsave = (who, table, col, id) => asApp(who, `DELETE FROM ${table} WHERE account_id = app_account_id() AND ${col} = $1`, [id]);
const told = async (target) => (await db.query(
  `SELECT type::text, title, body, target_type::text, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND target_id = $2 AND title = 'أُضيف عرضك إلى المفضلة' ORDER BY id`, [ids.owner, target])).rows;

describe('0378 a saved advert tells its owner once', () => {
  test('a listing: the first save tells the owner, as the saver\'s doing; saving again, unsaving and saving, and the notice deleted, tell nothing more', async () => {
    const l = await listing();
    await save(ids.saver, 'saved_listings', 'listing_id', l);
    assert.deepEqual(await told(l), [{ type: 'goodInterest', title: 'أُضيف عرضك إلى المفضلة', body: 'حفظ أحد المستخدمين "شيول للبيع" في المفضلة.',
      target_type: 'listing', actor_id: ids.saver, by_system: false }]);
    await save(ids.saver, 'saved_listings', 'listing_id', l);
    await unsave(ids.saver, 'saved_listings', 'listing_id', l);
    await save(ids.saver, 'saved_listings', 'listing_id', l);
    await db.query("DELETE FROM notifications WHERE account_id = $1 AND target_id = $2", [ids.owner, l]);
    await unsave(ids.saver, 'saved_listings', 'listing_id', l);
    await save(ids.saver, 'saved_listings', 'listing_id', l);
    assert.deepEqual(await told(l), [], 'the same saver told the owner twice');
    await save(ids.other, 'saved_listings', 'listing_id', l);
    assert.equal((await told(l)).length, 1, 'a second saver\'s first save told nobody');
  });

  test('a property is its own type and target; a long title is cut at forty', async () => {
    const p = await property();
    await save(ids.saver, 'saved_properties', 'property_id', p);
    assert.deepEqual((await told(p)).map((r) => [r.type, r.target_type, r.body]), [['propertyUpdate', 'property', 'حفظ أحد المستخدمين "فيلا للبيع" في المفضلة.']]);
    const long = await listing('م'.repeat(45));
    await save(ids.saver, 'saved_listings', 'listing_id', long);
    // One long word: forty, then «…» (0454's notice_cut; «...» until then).
    assert.equal((await told(long))[0].body, `حفظ أحد المستخدمين "${'م'.repeat(40)}…" في المفضلة.`);
  });

  test('one\'s own advert, a deleted owner, and the ETL\'s load tell nobody; the ETL records nothing either', async () => {
    const l = await listing();
    await save(ids.owner, 'saved_listings', 'listing_id', l);
    assert.deepEqual(await told(l), [], 'the owner was told of their own save');
    await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('INSERT INTO saved_listings (account_id, listing_id) VALUES ($1, $2)', [ids.other, l]); await db.query('COMMIT');
    assert.deepEqual(await told(l), [], 'the ETL\'s load told the owner');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM save_notices WHERE account_id = $1 AND target_id = $2', [ids.other, l])).rows[0].n, 0);
    const d = await listing();
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [ids.owner]);
    try { await save(ids.saver, 'saved_listings', 'listing_id', d); assert.deepEqual(await told(d), []); }
    finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [ids.owner]); }
  });

  test('the record is nobody\'s to read or write, and the trigger nobody\'s to call', async () => {
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      const { rows: [g] } = await db.query(`SELECT has_table_privilege($1, 'save_notices', 'SELECT') AS r, has_table_privilege($1, 'save_notices', 'INSERT') AS w,
        has_function_privilege($1, 'trg_saved_advert_tells_owner()', 'EXECUTE') AS x`, [role]);
      assert.deepEqual(g, { r: false, w: false, x: false }, role);
    }
    await assert.rejects(() => asApp(ids.saver, 'SELECT 1 FROM save_notices'), (e) => e.code === '42501');
  });
});
