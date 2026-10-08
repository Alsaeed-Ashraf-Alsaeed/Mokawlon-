// منصة مقاولون — 0322: an advertisement whose licence is incomplete moves over switched off, for its owner to complete.
//
// The owner's decision (8 October 2026): a Firebase advert with no licence number, no licence expiry,
// or a broker with no FAL number loads SWITCHED OFF, on no board, and its owner completes the licence
// to switch it back on. So `properties_check1` holds for a shown advertisement only, and switching one
// on is where the licence is asked for — under the name G9 already maps to a 422, not as a bare CHECK
// that would reach the owner as a 500. Both arms of the check, then the owner's own path through core.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { setPropertyFlags } from '../../core/src/property-write.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { owner: '+966552160315' };
let db, app, owner;

async function asLoader(work, keep = false) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work();
    await db.query(keep ? 'COMMIT' : 'ROLLBACK');
    return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await asLoader(() => db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]), true); }

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  owner = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'معلن الاختبار', true) RETURNING id",
    [PH.owner])).rows[0].id;
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** An approved sale advert as the loader writes one, with three photos (the floor is deferred to COMMIT). */
async function advert(slug, { active, number = '7200000002', expiryDays = 365, role = 'owner', fal = '' }) {
  const { rows: [r] } = await db.query(
    `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active,
                             reviewed_at, ad_license_number, ad_license_expiry, advertiser_role, fal_license_number)
     VALUES ($1, $2, 'شقة للبيع للاختبار', 'apartment', 'sale', 'sale', 'approved', $3, now(), $4,
             CASE WHEN $5::int IS NULL THEN NULL ELSE (now() AT TIME ZONE 'Asia/Riyadh')::date + $5::int END,
             $6::advertiser_role, $7)
     RETURNING id`, [owner, slug, active, number, expiryDays, role, fal]);
  for (const n of [1, 2, 3]) {
    await db.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
      [r.id, n, `https://files.mokawlon.test/public/images/0322-${slug}-${n}.webp`]);
  }
  return r.id;
}
const refusal = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

const SHAPES = [
  ['no licence number', { number: '' }],
  ['no licence expiry', { expiryDays: null }],
  ['a broker with no FAL number', { role: 'broker', fal: '' }],
];

describe('0322 an incomplete licence moves over switched off', () => {
  test('THE CATALOGUE: the check holds a shown advert to the one definition of a complete licence', async () => {
    const { rows: [c] } = await db.query(
      "SELECT pg_get_constraintdef(oid) AS def, convalidated FROM pg_constraint WHERE conname = 'properties_check1'");
    assert.equal(c.def, "CHECK (((offer_group = 'wanted'::text) OR (NOT is_active) OR "
      + 'property_licence_complete(ad_license_number, ad_license_expiry, advertiser_role, fal_license_number)))');
    assert.equal(c.convalidated, true);
    const { rows: [f] } = await db.query(
      `SELECT provolatile, l.lanname, prosrc FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
        WHERE proname = 'property_licence_complete'`);
    assert.deepEqual([f.provolatile, f.lanname], ['i', 'sql']);
    assert.equal(f.prosrc.trim(), "SELECT p_number <> '' AND p_expiry IS NOT NULL AND (p_role = 'owner' OR p_fal <> '')");
  });

  for (const [i, [name, shape]] of SHAPES.entries()) {
    test(`THE CHECK, both arms: an advert with ${name} loads switched off, and switched on it is refused`, async () => {
      // As the loader, so the publish trigger steps aside and the CHECK alone answers.
      assert.equal(await refusal(() => asLoader(() => advert(`off-${i}`, { active: false, ...shape }))), null,
        `switched off, an advert with ${name} was refused: the owner's decision cannot load it`);
      assert.deepEqual(await refusal(() => asLoader(() => advert(`on-${i}`, { active: true, ...shape }))),
        { code: '23514', constraint: 'properties_check1' }, `switched ON, an advert with ${name} was accepted`);
    });
  }

  test('THE CONTROL: a complete licence loads switched on', async () => {
    assert.equal(await refusal(() => asLoader(() => advert('complete', { active: true }))), null);
  });

  test('THE OWNER\'S PATH: switching on an advert moved over without its number is refused BY NAME through core, and once the licence is complete it switches on', async () => {
    const id = await asLoader(() => advert('moved-over', { active: false, number: '' }), true);
    const flags = async () => {
      await app.query('BEGIN');
      try {
        await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [owner]);
        const out = await setPropertyFlags(app, id, { isActive: true });
        await app.query('COMMIT');
        return out;
      } catch (e) { await app.query('ROLLBACK'); throw e; }
    };
    // G9 answers 422 for this outcome. A bare `properties_check1` would have been rethrown — a 500.
    assert.deepEqual(await flags(), { outcome: 'licence_expired' });
    assert.equal((await db.query('SELECT is_active FROM properties WHERE id = $1', [id])).rows[0].is_active, false);
    // The owner completes the licence (G8's work; written here as the loader would), and switches it on.
    await asLoader(() => db.query("UPDATE properties SET ad_license_number = '7200000003' WHERE id = $1", [id]), true);
    assert.deepEqual(await flags(), { outcome: 'saved', isActive: true, dealStatus: 'available' });
  });
});
