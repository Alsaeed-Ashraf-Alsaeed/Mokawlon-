// منصة مقاولون — 0546 (pathwalk, IDEAS-REGION): a photograph's gallery region is kept for its index, as its city is.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// `contractor_portfolio.effective_region_id` is the region of `effective_city_id`: stored by the same trigger,
// carried when the contractor moves (through the city), derived again whatever is written into it, held to its city
// by a foreign key and a CHECK, never writable by the app, and indexed in the gallery's order for C7's `region=`.
// The accounts are tagged by `legacy_phone`, so no phone-shaped fixture is needed.
import { test, before, after, describe } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p546-${process.pid}-`;
const FILE = '../migrations/0546_a_photos_gallery_region_is_kept_for_its_index.sql';
let db, app;
/** Two regions, each with a city that is not its own entry; R1's own entry too. */
const at = {};
const id = {};
const photo = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  const two = (await db.query(
    `SELECT DISTINCT ON (region_id) id, region_id FROM cities WHERE NOT is_region ORDER BY region_id, id LIMIT 2`)).rows;
  assert.equal(two.length, 2, 'the reference seed has fewer than two regions with a city');
  [at.c1, at.r1, at.c2, at.r2] = [two[0].id, two[0].region_id, two[1].id, two[1].region_id];
  at.entry1 = (await db.query('SELECT id FROM cities WHERE is_region AND region_id = $1', [at.r1])).rows[0].id;
  assert.equal(at.entry1, at.r1, 'a region\'s own entry carries the region\'s id (0334)');
  for (const who of ['mover', 'stayer', 'nowhere']) {
    id[who] = (await etl(() => db.query('INSERT INTO accounts (legacy_phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id',
      [`${TAG}${who}`, `مقاول ${who}`, who === 'nowhere' ? null : at.c1]))).rows[0].id;
    await etl(() => db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]));
  }
  photo.says = await make(id.mover, null);       // names no city: its contractor's, region R1
  photo.own = await make(id.mover, at.c2);       // names a city in R2
  photo.entry = await make(id.stayer, at.entry1); // names R1's own entry
  photo.none = await make(id.nowhere, null);     // no city anywhere
});

async function make(account, cityId) {
  return (await etl(() => db.query(
    `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, city_id)
     VALUES ($1, $2, 'عمل', $3, $4) RETURNING id`,
    [account, ++seq, `https://files.example.invalid/0546/${process.pid}/${seq}.jpg`, cityId]))).rows[0].id;
}
async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await etl(() => db.query(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`)); }
after(async () => {
  try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); }
});

/** Each photograph's [city, region], by the name it was made under. */
const places = async () => Object.fromEntries((await db.query(
  'SELECT id, effective_city_id AS c, effective_region_id AS r FROM contractor_portfolio WHERE id = ANY($1::uuid[])',
  [Object.values(photo)])).rows.map((r) => [Object.keys(photo).find((k) => photo[k] === r.id), [r.c, r.r]]));

describe('0546 a photograph\'s gallery region is kept for its index', () => {
  test('ON INSERT: the region of the city it is filed under — its own, else its contractor\'s; a region\'s own entry is in its region; no city, no region', async () => {
    assert.notEqual(at.r1, at.r2, 'CONTROL: the two cities are in two regions');
    assert.deepEqual(await places(), {
      says: [at.c1, at.r1], own: [at.c2, at.r2], entry: [at.entry1, at.r1], none: [null, null],
    });
  });

  test('A CONTRACTOR WHO MOVES to another region takes the photographs that name no city with them, region and all; not the one that names its own', async () => {
    // To R2's own entry: a city the photograph that names its own (c2, in R2) does not name, so «not moved» shows.
    await db.query('UPDATE accounts SET city_id = $1 WHERE id = $2', [at.r2, id.mover]);
    try {
      const now = await places();
      assert.deepEqual([now.says, now.own, now.entry], [[at.r2, at.r2], [at.c2, at.r2], [at.entry1, at.r1]]);
    } finally { await db.query('UPDATE accounts SET city_id = $1 WHERE id = $2', [at.c1, id.mover]); }
    assert.deepEqual((await places()).says, [at.c1, at.r1], 'moving back did not bring the region back');
  });

  test('A PHOTOGRAPH that names a city in another region later, or stops naming one, follows', async () => {
    await etl(() => db.query('UPDATE contractor_portfolio SET city_id = $1 WHERE id = $2', [at.c2, photo.says]));
    assert.deepEqual((await places()).says, [at.c2, at.r2]);
    await etl(() => db.query('UPDATE contractor_portfolio SET city_id = NULL WHERE id = $1', [photo.says]));
    assert.deepEqual((await places()).says, [at.c1, at.r1]);
  });

  test('WRITTEN DIRECTLY, it is derived again — as the owner and in a load alike: nobody can store another region in it', async () => {
    await db.query('UPDATE contractor_portfolio SET effective_region_id = $1 WHERE id = $2', [at.r2, photo.says]);
    assert.deepEqual((await places()).says, [at.c1, at.r1]);
    await etl(() => db.query('UPDATE contractor_portfolio SET effective_region_id = $1 WHERE id = $2', [at.r2, photo.says]));
    assert.deepEqual((await places()).says, [at.c1, at.r1]);
    // And a region on a photograph with no city at all.
    await db.query('UPDATE contractor_portfolio SET effective_region_id = $1 WHERE id = $2', [at.r1, photo.none]);
    assert.deepEqual((await places()).none, [null, null]);
  });

  test('THE PAIR IS HELD BY THE DATABASE, not only by the trigger: a city in another region, or a city with no region, is refused', async () => {
    await db.query('BEGIN');
    try {
      await db.query('ALTER TABLE contractor_portfolio DISABLE TRIGGER contractor_portfolio_effective_city');
      await db.query('SAVEPOINT s');
      await assert.rejects(db.query('UPDATE contractor_portfolio SET effective_region_id = $1 WHERE id = $2', [at.r2, photo.says]),
        (e) => e.code === '23503' && e.constraint === 'contractor_portfolio_effective_city_in_region');
      await db.query('ROLLBACK TO SAVEPOINT s');
      await assert.rejects(db.query('UPDATE contractor_portfolio SET effective_region_id = NULL WHERE id = $1', [photo.says]),
        (e) => e.code === '23514' && e.constraint === 'contractor_portfolio_effective_region_with_city');
      await db.query('ROLLBACK TO SAVEPOINT s');
      await assert.rejects(db.query('UPDATE contractor_portfolio SET effective_region_id = $1 WHERE id = $2', [at.r1, photo.none]),
        (e) => e.code === '23514' && e.constraint === 'contractor_portfolio_effective_region_with_city');
      await db.query('ROLLBACK TO SAVEPOINT s');
      // CONTROL: with the trigger off, a pair that is a city in its region is written.
      await db.query('UPDATE contractor_portfolio SET effective_city_id = $1, effective_region_id = $2 WHERE id = $3', [at.c2, at.r2, photo.says]);
      assert.deepEqual((await places()).says, [at.c2, at.r2]);
    } finally { await db.query('ROLLBACK'); }
    assert.deepEqual((await places()).says, [at.c1, at.r1]);
  });

  test('THE BACKFILL stores each photograph\'s region over stale rows: the statement is read from 0546 itself', async () => {
    const file = readFileSync(new URL(FILE, import.meta.url), 'utf8');
    const backfill = file.match(/^UPDATE contractor_portfolio p\b[\s\S]*?;$/gm);
    assert.equal(backfill?.length, 1, 'the migration\'s backfill was not found, so this would run nothing');
    await db.query('BEGIN');
    try {
      // Stale, as a database upgraded to 0546 holds them before its backfill: NULL where the ADD COLUMN met a row,
      // and one wrong outright. The constraints come after the backfill in the migration, and the trigger would derive
      // the rows again, so both are off while they are written, inside this transaction, which the ROLLBACK undoes.
      await db.query(`ALTER TABLE contractor_portfolio DROP CONSTRAINT contractor_portfolio_effective_city_in_region,
                                                       DROP CONSTRAINT contractor_portfolio_effective_region_with_city`);
      await db.query('ALTER TABLE contractor_portfolio DISABLE TRIGGER contractor_portfolio_effective_city');
      await db.query('UPDATE contractor_portfolio SET effective_region_id = NULL WHERE id = ANY($1::uuid[])', [[photo.says, photo.entry]]);
      await db.query('UPDATE contractor_portfolio SET effective_region_id = $1 WHERE id = $2', [at.r1, photo.own]);
      await db.query('ALTER TABLE contractor_portfolio ENABLE TRIGGER contractor_portfolio_effective_city');
      // CONTROL: the rows are stale, so the statement has something to do.
      assert.deepEqual(await places(), { says: [at.c1, null], own: [at.c2, at.r1], entry: [at.entry1, null], none: [null, null] });
      await db.query(backfill[0]);
      assert.deepEqual(await places(), {
        says: [at.c1, at.r1], own: [at.c2, at.r2], entry: [at.entry1, at.r1], none: [null, null],
      });
    } finally { await db.query('ROLLBACK'); }
  });

  test('THE APP cannot write it — not even on its own photograph — and reads it, as C7 does', async () => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id.mover]);
      await assert.rejects(app.query('UPDATE contractor_portfolio SET effective_region_id = $1 WHERE id = $2', [at.r2, photo.says]),
        /permission denied/);
    } finally { await app.query('ROLLBACK'); }
    await app.query('BEGIN');
    try {
      const rows = (await app.query(
        'SELECT p.id FROM contractor_portfolio p WHERE p.effective_region_id = $1 AND p.id = ANY($2::uuid[]) ORDER BY p.id',
        [at.r1, Object.values(photo)])).rows.map((r) => r.id);
      assert.deepEqual(rows, [photo.says, photo.entry].sort());
    } finally { await app.query('ROLLBACK'); }
  });

  test('THE INDEX serves C7\'s region page: the region, then the gallery\'s order, partial as the gallery\'s own indexes are', async () => {
    const { rows } = await db.query(
      "SELECT indexdef FROM pg_indexes WHERE tablename = 'contractor_portfolio' AND indexname = 'contractor_portfolio_effective_region'");
    assert.deepEqual(rows.map((r) => r.indexdef), [
      'CREATE INDEX contractor_portfolio_effective_region ON public.contractor_portfolio USING btree '
        + '(effective_region_id, created_at DESC, id DESC) WHERE (NOT is_hidden)',
    ]);
  });

  test('THE TRIGGER fires on the new column, and its function stays the owner\'s alone', async () => {
    const def = (await db.query(
      "SELECT pg_get_triggerdef(oid) AS d FROM pg_trigger WHERE tgname = 'contractor_portfolio_effective_city'")).rows.map((r) => r.d);
    assert.deepEqual(def, ['CREATE TRIGGER contractor_portfolio_effective_city BEFORE INSERT OR UPDATE OF city_id, account_id, '
      + 'effective_city_id, effective_region_id ON public.contractor_portfolio FOR EACH ROW EXECUTE FUNCTION trg_portfolio_effective_city()']);
    const fn = (await db.query(
      `SELECT prosecdef, proconfig, (SELECT array_agg(a.grantee::regrole::text ORDER BY 1) FROM aclexplode(proacl) a) AS who
         FROM pg_proc WHERE proname = 'trg_portfolio_effective_city'`)).rows;
    assert.deepEqual(fn, [{ prosecdef: true, proconfig: ['search_path=public'], who: ['mokawlon_owner'] }]);
  });
});
