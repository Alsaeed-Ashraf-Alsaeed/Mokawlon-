// منصة مقاولون — 0488 (the owner, 18 Nov 2026, first-hand: «yes»): «مرخّص من فال» on a person's public profile and chat card.
//
//   F  public_profile's fal_verified is account_fal_current's answer for the person, to a stranger through a thing they publish:
//      true while their FAL is verified, not lapsed and ending after Riyadh's today; false for one never verified, one lapsed,
//      one ending today, and a customer with none. The badge only: no column carries the number.
//   K  the columns: the 0427 fourteen in their order, then fal_verified, last, so every reader naming its columns reads as before.
//   G  the grants: the app may call it; the worker, the read-only role and PUBLIC may not; still SECURITY DEFINER and STABLE.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const FAL_NUMBER = '1100012345';

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q488-${process.pid}-`;
let db, app, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One statement of `who` as the app role, the way withActor runs one (`who` null: a guest). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params);
    await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}

before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const mk = async (name) =>
  (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
/** An approved, live property of `owner` (0396's way: three photos, licence current): the thing a stranger opens the profile by. */
async function property(owner) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'شقة للبيع في شمال الرياض', 'apartment', 'sale', 'sale', $3, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q488-${process.pid}-${++n}`, await city()])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
/** The account's FAL as the doors leave it: `ends` days after Riyadh's today, lapsed or not; null days: never verified. */
const fal = (id, ends, { lapsed = false } = {}) => inEtl(ends === null
  ? 'UPDATE accounts SET fal_lapsed_at = NULL, fal_verified_at = NULL, fal_expires_on = NULL, fal_number = NULL WHERE id = $1'
  : `UPDATE accounts SET fal_number = '${FAL_NUMBER}', fal_verified_at = now(),
            fal_expires_on = (now() AT TIME ZONE 'Asia/Riyadh')::date + $2::int, fal_lapsed_at = ${lapsed ? 'now()' : 'NULL'} WHERE id = $1`,
  ends === null ? [id] : [id, ends]);

describe('F: «مرخّص من فال» follows the account\'s FAL, to a stranger through what the person publishes', () => {
  test('current: true; never verified, lapsed, ending today: false; the number is in no column', async () => {
    const broker = await mk('وسيط');
    const viewer = await mk('زائر');
    const ad = await property(broker);
    const badge = async () => {
      const { rows } = await asApp(viewer, "SELECT * FROM public_profile('property', $1)", [ad]);
      assert.equal(rows.length, 1, 'CONTROL: the stranger opens the profile through the advert');
      assert.ok(!JSON.stringify(rows[0]).includes(FAL_NUMBER), 'the FAL number reached the profile');
      return rows[0].fal_verified;
    };
    assert.equal(await badge(), false, 'never verified');
    await fal(broker, 365);
    assert.equal(await badge(), true, 'verified and current');
    await fal(broker, 365, { lapsed: true });
    assert.equal(await badge(), false, 'the sweep said it lapsed');
    await fal(broker, 0);
    assert.equal(await badge(), false, 'it ends today, Riyadh time');
    await fal(broker, 1);
    assert.equal(await badge(), true, 'CONTROL: it ends tomorrow');
    // A guest reads the same profile the same way.
    assert.equal((await asApp(null, "SELECT fal_verified FROM public_profile('property', $1)", [ad])).rows[0].fal_verified, true);
  });

  test('a customer with no FAL: false, and their own profile (the me door) agrees with account_fal_current', async () => {
    const customer = await mk('عميل');
    const own = (await asApp(customer, "SELECT fal_verified, account_fal_current(app_account_id()) AS cur FROM public_profile('me', 'me')")).rows[0];
    assert.deepEqual([own.fal_verified, own.cur], [false, false]);
    await fal(customer, 30);
    const now = (await asApp(customer, "SELECT fal_verified, account_fal_current(app_account_id()) AS cur FROM public_profile('me', 'me')")).rows[0];
    assert.deepEqual([now.fal_verified, now.cur], [true, true]);
  });
});

describe('K and G: the shape and the privileges', () => {
  test('the 0427 columns in their order, then fal_verified, last', async () => {
    const { rows } = await db.query(
      `SELECT unnest(p.proargnames) AS name, unnest(p.proargmodes) AS mode FROM pg_proc p WHERE p.oid = 'public_profile(text,text)'::regprocedure`);
    assert.deepEqual(rows.filter((r) => r.mode === 't').map((r) => r.name), [
      'name', 'image_url', 'kind', 'city', 'joined_on', 'verified', 'nafath_verified', 'contractor_slug', 'project_count',
      'project_sum', 'property_count', 'property_sum', 'good_count', 'good_sum', 'fal_verified']);
  });

  test('the app may call it; the worker, the read-only role and PUBLIC may not; a STABLE definer', async () => {
    const { rows: [f] } = await db.query(
      `SELECT p.prosecdef, p.provolatile,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              EXISTS (SELECT 1 FROM aclexplode(p.proacl) x WHERE x.grantee = 0) AS public
         FROM pg_proc p WHERE p.oid = 'public_profile(text,text)'::regprocedure`);
    assert.deepEqual(f, { prosecdef: true, provolatile: 's', app: true, worker: false, ro: false, public: false });
  });
});
