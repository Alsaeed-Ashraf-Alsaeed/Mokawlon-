// منصة مقاولون — 0322: an advertisement whose licence is incomplete moves over switched off, for its owner to complete.
//
// The owner's decision (8 October 2026): a Firebase advert with no licence number, no licence expiry,
// or a broker with no FAL number loads SWITCHED OFF, on no board, and its owner completes the licence
// to switch it back on. So `properties_check1` holds for a shown advertisement only, and switching one
// on is where the licence is asked for — under the name G9 already maps to a 422, not as a bare CHECK
// that would reach the owner as a 500. Both arms of the check, then the owner's own path through core,
// each step through its own door: completing the licence is an edit, an edit goes back for review, and
// the advertisement returns to the board when a moderator approves it (PL3, rev).
//
// LEGAL ISSUE 6 (the owner, 7 Dec 2026: «the add can't be edited after publsihg», «but they can delete and make a new one»): a
// moved-over advertisement is published, so its owner's own edit is now refused (`property_published`), and its notices say to delete it
// and add a new one. The path below asserts that refusal first; the same advertisement then comes back only after a moderator takes it
// down (`rejected`), which is the one way an owner's edit of it is allowed, and the rest of the path is as it was.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { setPropertyFlags, editProperty, myProperty, decideProperty } from '../../core/src/property-write.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { owner: '+966552160315', moderator: '+966552160316' };
let db, app, owner, moderator;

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
  moderator = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف الاختبار', true) RETURNING id",
    [PH.moderator])).rows[0].id;
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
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

  test('THE COLUMNS SAY WHO WROTE THEM (0323): a retirement the loader recorded is not an expiry the sweep retired', async () => {
    const { rows } = await db.query(
      `SELECT attname, col_description('properties'::regclass, attnum) AS c FROM pg_attribute
        WHERE attrelid = 'properties'::regclass AND attname IN ('licence_retired_at', 'licence_retired_expiry')
        ORDER BY attname`);
    assert.deepEqual(rows.map((r) => r.attname), ['licence_retired_at', 'licence_retired_expiry']);
    for (const r of rows) assert.match(r.c ?? '', /\(0226\).*\(0322\)/s, `${r.attname} does not name both writers`);
    // A third since 0362, the approval of a property paused in an ended run (rev11's FEATURE REVIEW 26, F-1; 0363).
    for (const r of rows) assert.match(r.c ?? '', /\(0226\).*\(0322\).*\(0362\)/s, `${r.attname} does not name the approval's mark`);
    // And 0350's own sentences survive the restatement: the switch-on clears both, and the approval brings it back.
    for (const r of rows) assert.match(r.c ?? '', /switched on again/, `${r.attname} lost 0350's clearing`);
    assert.match(rows[0].c, /Cleared by trg_properties_publish at any switch-on \(0350\)/);
    assert.match(rows[0].c, /\(property_review, 0350\)/);
    assert.match(rows[1].c, /not why it is off: property_licence_complete\(\) is/);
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

  test('THE OWNER\'S PATH, each step through its own door and login: told which term is missing, the licence completed by the owner\'s own edit, switched on into review, and on the board once a moderator approves it', async () => {
    const id = await asLoader(() => advert('moved-over', { active: false, number: '' }), true);
    // As the app login, with the request's identity, the way withActor sets it for a route.
    const as = async (who, role, work, session = '') => {
      await app.query('BEGIN');
      try {
        await app.query(
          "SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true), set_config('app.session_id',$3,true)",
          [role, who, session]);
        const out = await work();
        await app.query('COMMIT');
        return out;
      } catch (e) { await app.query('ROLLBACK'); throw e; }
    };
    const shown = async () => Number((await db.query('SELECT count(*) FROM properties_live WHERE id = $1', [id])).rows[0].count);

    // 1. G9 names what is missing: the number, not an expiry the owner would go and renew (PL3).
    assert.deepEqual(await as(owner, 'user', () => setPropertyFlags(app, id, { isActive: true })),
      { outcome: 'licence_required' });
    assert.equal((await db.query('SELECT is_active FROM properties WHERE id = $1', [id])).rows[0].is_active, false);

    // A moderator with a live elevation, for the takedown (2) and the approval (4).
    const session = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`,
      [moderator])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1, $2, now() + interval '1 hour')`, [moderator, session]);

    // 2. The owner completes it through G8, as the edit form sends it: the advertisement as
    //    myProperty gives it, with the number filled in and the three photographs the migration
    //    carried over kept by address. NOT as the loader, which skips the publish trigger and so
    //    the return to review (rev, PL2).
    const mine = await as(owner, 'user', () => myProperty(app, id));
    assert.deepEqual(mine.photos.map((p) => p.uploadId), [null, null, null]);
    // 0484: the number is checked at REGA first («تحقق الآن»), and the edit names that check: a migrated advertisement
    // was never checked, so its edit needs one.
    const adLicenceCheckId = await as(owner, 'user', async () => (await app.query(
      `SELECT rega_check_record('ad', '7200000003', $1, NULL::smallint, 'valid',
                                (now() AT TIME ZONE 'Asia/Riyadh')::date + 365) AS id`, [mine.propertyType])).rows[0].id);
    const edit = {
      title: mine.title, description: mine.description, propertyType: mine.propertyType,
      offerType: mine.offerType, advertiserRole: mine.advertiserRole, adLicenseNumber: '7200000003',
      adLicenseExpiry: mine.adLicenseExpiry, falLicenseNumber: mine.falLicenseNumber, adLicenceCheckId,
      photos: mine.photos.map((p) => ({ keep: p.url })),
    };
    // Published (it moved over approved): the owner's own edit is refused, and the licence stays as it was (legal issue 6).
    assert.deepEqual(await as(owner, 'user', () => editProperty(app, id, edit)), { outcome: 'property_published' });
    assert.equal((await db.query('SELECT ad_license_number FROM properties WHERE id = $1', [id])).rows[0].ad_license_number, '',
      'a refused edit completed the licence of a published advertisement');
    // Taken down by a moderator, it is no longer published, and its owner's edit goes through.
    assert.equal(await as(moderator, 'moderator', () => decideProperty(app, id, 'rejected', 'أكمل بيانات الترخيص', 30), session), 'decided');
    assert.deepEqual(await as(owner, 'user', () => editProperty(app, id, edit)), { outcome: 'saved', status: 'pending' });

    // 3. Switched on, it is ON, and on no board: the edit sent it back for review.
    assert.deepEqual(await as(owner, 'user', () => setPropertyFlags(app, id, { isActive: true })),
      { outcome: 'saved', isActive: true, dealStatus: 'available' });
    assert.equal(await shown(), 0, 'a completed licence went on the board without a moderator seeing it');

    // 4. A moderator approves it through their own door, with a live elevation, and it returns.
    assert.equal(await as(moderator, 'moderator', () => decideProperty(app, id, 'approved', null, 30), session), 'decided');
    assert.equal(await shown(), 1, 'approved and switched on, the advertisement is still not on the board');
  });
});
