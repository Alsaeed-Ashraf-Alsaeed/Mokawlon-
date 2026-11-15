// منصة مقاولون — 0338: the directory carries the profile's `owner_visible`, so C1 and C7, read as the caller, can ask
// for the public set rather than inherit it from row security (the W-8b/W-8c review's F1).
//
// The readers' half (C1 and C7 leaving out a profile that is not owner_visible, asked by its own contractor and by an
// elevated moderator) is held over HTTP in backend/api/test/contractor-directory-blocks.db.test.ts and
// gallery-blocks.db.test.ts. This file holds the view's: still `security_invoker`, the same nineteen columns in the
// same order with the flag appended, and the flag read from the profile.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

let db;
before(async () => { db = new pg.Client({ connectionString: databaseUrl() }); await db.connect(); });
after(async () => { await db?.end(); });

describe('0338 the directory says which profiles are public', () => {
  test('still security_invoker: CREATE OR REPLACE VIEW does not keep a view\'s options, so the migration states it', async () => {
    const { rows: [r] } = await db.query("SELECT reloptions FROM pg_class WHERE oid = 'contractor_directory'::regclass");
    assert.deepEqual(r.reloptions, ['security_invoker=true']);
  });

  test('0202\'s nineteen columns, in order, owner_visible appended, and 0456\'s three after it', async () => {
    const { rows } = await db.query(
      "SELECT attname FROM pg_attribute WHERE attrelid = 'contractor_directory'::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum");
    assert.deepEqual(rows.map((r) => r.attname), [
      'id', 'slug', 'name', 'name_folded', 'image_url', 'about_me', 'city_id', 'region_id', 'verification_status',
      'nafath_verified_at', 'created_at', 'search', 'is_available', 'rating_count', 'rating_avg', 'rating_score',
      'avg_response_minutes', 'hourly_rate_minor', 'hourly_rate_text', 'owner_visible',
      // 0456: the card's stars (the overall and every rating it is made of) and the board's order, appended the same way.
      'rating_overall', 'rating_overall_count', 'rating_fair']);
  });

  test('the column is the profile\'s own flag: one contractor of each, read as the owner (no row security)', async () => {
    // As the loader, which alone may write an account by a legacy number (no phone to prove).
    const asEtl = async (work) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role', 'etl', true)");
        const out = await work();
        await db.query('COMMIT');
        return out;
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    const tag = '0338-test-';
    const forget = () => asEtl(() => db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${tag}%`]));
    await forget();
    try {
      const ids = await asEtl(async () => {
        const made = [];
        for (const [k, visible] of [['shown', true], ['hidden', false]]) {
          const id = (await db.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'مقاول', false) RETURNING id",
            [tag + k])).rows[0].id;
          await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
          await db.query('UPDATE contractor_profiles SET owner_visible = $2 WHERE account_id = $1', [id, visible]);
          made.push(id);
        }
        return made;
      });
      const { rows } = await db.query('SELECT id, owner_visible FROM contractor_directory WHERE id = ANY($1)', [ids]);
      assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.owner_visible])), { [ids[0]]: true, [ids[1]]: false });
    } finally { await forget(); }
  });
});
