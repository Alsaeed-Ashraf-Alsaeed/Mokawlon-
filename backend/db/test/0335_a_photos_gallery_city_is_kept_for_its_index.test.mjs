// منصة مقاولون — 0335: the gallery's city filter is served by an index (the owner, 25 October 2026).
//
// `contractor_portfolio.effective_city_id` is the photograph's own city, else its contractor's: stored
// by trigger on the photograph, carried when the contractor moves, derived again whatever is written
// into it, and never writable by the app. `city_id` keeps its meaning (0203): the photograph's own.
// A photograph `portfolio_add` stores names a city (a copy of the account's when the caller names
// none), so a move reaches only the ones that name none: loaded rows, seeded here by a direct INSERT.
import { test, before, after, describe } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { mover: '+966552160320', stayer: '+966552160321' };
let db, app, riyadh, jeddah, dammam;
const id = {};
const photo = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  [riyadh, jeddah, dammam] = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 3')).rows.map((r) => r.id);
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id',
      [phone, `مقاول ${who}`, riyadh])).rows[0].id;
    await etl(() => db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]));
  }
  photo.says = await make(id.mover, null);
  photo.own = await make(id.mover, jeddah);
  photo.other = await make(id.stayer, null);
});

async function make(account, cityId) {
  return etl(async () => (await db.query(
    `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, city_id)
     VALUES ($1, $2, 'عمل', $3, $4) RETURNING id`,
    [account, ++seq, `https://files.example.invalid/0335/${process.pid}/${seq}.jpg`, cityId])).rows[0].id);
}
async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await etl(() => db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)])); }
after(async () => {
  if (db) { await db.query('DELETE FROM rate_limits WHERE key = ANY($1)', [Object.values(id)]); await cleanup(); }
  await db?.end(); await app?.end();
});

async function asApp(who, sql, params = []) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
/** A picture all the way through U1 and U2 (0233), made as 0237's test makes one. */
async function picture(who) {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', `https://files.example.invalid/0335/${process.pid}/door-${s.id}.webp`])).rows[0];
  assert.equal(done.outcome, 'done', 'the fixture never finished, so this would measure nothing');
  return s.id;
}

const cities = async () => Object.fromEntries((await db.query(
  'SELECT id, effective_city_id AS e FROM contractor_portfolio WHERE id = ANY($1::uuid[])', [Object.values(photo)])).rows
  .map((r) => [Object.keys(photo).find((k) => photo[k] === r.id), r.e]));

describe('0335 a photograph\'s gallery city is kept for its index', () => {
  test('ON INSERT: the photograph\'s own city, else its contractor\'s', async () => {
    assert.deepEqual(await cities(), { says: riyadh, own: jeddah, other: riyadh });
  });

  test('A CONTRACTOR WHO MOVES takes the photographs that name no city with them — not one that names its own, not another contractor\'s', async () => {
    // The row versions, so "not" means NOT WRITTEN rather than written back to the same value: the
    // derive trigger would put a wrongly written row right, and only its version shows the write.
    const version = async () => Object.fromEntries((await db.query(
      'SELECT id, xmin::text AS v FROM contractor_portfolio WHERE id = ANY($1::uuid[])', [Object.values(photo)])).rows
      .map((r) => [Object.keys(photo).find((k) => photo[k] === r.id), r.v]));
    const was = await version();
    await db.query('UPDATE accounts SET city_id = $1 WHERE id = $2', [dammam, id.mover]);
    assert.deepEqual(await cities(), { says: dammam, own: jeddah, other: riyadh });
    const now = await version();
    assert.deepEqual([now.own === was.own, now.other === was.other], [true, true], 'a move wrote a photograph it does not reach');
    // CONTROL: a row the move does reach shows its write.
    assert.notEqual(now.says, was.says);
    await db.query('UPDATE accounts SET city_id = $1 WHERE id = $2', [riyadh, id.mover]);
    assert.deepEqual(await cities(), { says: riyadh, own: jeddah, other: riyadh });
  });

  test('A PHOTOGRAPH ADDED THROUGH portfolio_add stays where it was added: the door stores a copy of the account\'s city, so a move does not reach it', async () => {
    const upload = await picture(id.mover);
    const out = (await asApp(id.mover, 'SELECT * FROM portfolio_add($1::uuid[], $2)', [[upload], 'عمل'])).rows[0];
    assert.deepEqual([out.outcome, out.added], ['added', 1]);
    const read = async () => (await db.query(
      'SELECT city_id, effective_city_id AS e FROM contractor_portfolio WHERE upload_id = $1', [upload])).rows[0];
    // The caller named no city, so the door stored the account's: the photograph SAYS Riyadh.
    assert.deepEqual(await read(), { city_id: riyadh, e: riyadh });
    await db.query('UPDATE accounts SET city_id = $1 WHERE id = $2', [dammam, id.mover]);
    try {
      assert.deepEqual(await read(), { city_id: riyadh, e: riyadh }, 'a photograph the door added followed its contractor');
      // CONTROL: the move happened, and it reached the photograph that names no city.
      assert.equal((await cities()).says, dammam);
    } finally { await db.query('UPDATE accounts SET city_id = $1 WHERE id = $2', [riyadh, id.mover]); }
  });

  test('A PHOTOGRAPH that names a city later, or stops naming one, follows', async () => {
    await etl(() => db.query('UPDATE contractor_portfolio SET city_id = $1 WHERE id = $2', [dammam, photo.says]));
    assert.equal((await cities()).says, dammam);
    await etl(() => db.query('UPDATE contractor_portfolio SET city_id = NULL WHERE id = $1', [photo.says]));
    assert.equal((await cities()).says, riyadh);
  });

  test('WRITTEN DIRECTLY, it is derived again: a script cannot store another city in it', async () => {
    await etl(() => db.query('UPDATE contractor_portfolio SET effective_city_id = $1 WHERE id = $2', [dammam, photo.other]));
    assert.equal((await cities()).other, riyadh);
  });

  test('THE BACKFILL stores each photograph\'s city over stale rows: the statement is read from 0335 itself', async () => {
    const file = readFileSync(new URL('../migrations/0335_a_photos_gallery_city_is_kept_for_its_index.sql', import.meta.url), 'utf8');
    const backfill = file.match(/^UPDATE contractor_portfolio p\b[\s\S]*?;$/gm);
    assert.equal(backfill?.length, 1, 'the migration\'s backfill was not found, so this would run nothing');
    await db.query('BEGIN');
    try {
      // Stale, as a database upgraded to 0335 holds them: NULL where the ADD COLUMN met a row, and one
      // wrong outright. The trigger would derive them again, so it is off while they are written — as
      // the table's owner, inside this transaction, which the ROLLBACK undoes with everything else.
      // 0546's pair (the city and its region, held together) did not exist when 0335 ran: it is off too.
      await db.query(`ALTER TABLE contractor_portfolio DROP CONSTRAINT contractor_portfolio_effective_city_in_region,
                                                       DROP CONSTRAINT contractor_portfolio_effective_region_with_city`);
      await db.query('ALTER TABLE contractor_portfolio DISABLE TRIGGER contractor_portfolio_effective_city');
      await db.query('UPDATE contractor_portfolio SET effective_city_id = NULL WHERE id = ANY($1::uuid[])', [[photo.says, photo.own]]);
      await db.query('UPDATE contractor_portfolio SET effective_city_id = $1 WHERE id = $2', [dammam, photo.other]);
      await db.query('ALTER TABLE contractor_portfolio ENABLE TRIGGER contractor_portfolio_effective_city');
      // CONTROL: the rows are stale, so the statement has something to do.
      assert.deepEqual(await cities(), { says: null, own: null, other: dammam });
      await db.query(backfill[0]);
      assert.deepEqual(await cities(), { says: riyadh, own: jeddah, other: riyadh });
    } finally { await db.query('ROLLBACK'); }
  });

  test('THE APP cannot write it — not even on its own photograph', async () => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id.mover]);
      await assert.rejects(app.query('UPDATE contractor_portfolio SET effective_city_id = $1 WHERE id = $2', [dammam, photo.says]),
        /permission denied/);
    } finally { await app.query('ROLLBACK'); }
  });

  test('THE INDEX serves C7\'s city page: the city, then the gallery\'s order, partial as the gallery\'s own index is (0218)', async () => {
    const { rows } = await db.query(
      "SELECT indexdef FROM pg_indexes WHERE tablename = 'contractor_portfolio' AND indexname = 'contractor_portfolio_effective_city'");
    assert.deepEqual(rows.map((r) => r.indexdef), [
      'CREATE INDEX contractor_portfolio_effective_city ON public.contractor_portfolio USING btree '
        + '(effective_city_id, created_at DESC, id DESC) WHERE (NOT is_hidden)',
    ]);
  });

  test('THE GALLERY\'S CITY reads it: the app login filters by it, as C7 does', async () => {
    await app.query('BEGIN');
    try {
      const rows = (await app.query(
        `SELECT p.id FROM contractor_portfolio p WHERE p.effective_city_id = $1 AND p.id = ANY($2::uuid[]) ORDER BY p.id`,
        [jeddah, Object.values(photo)])).rows.map((r) => r.id);
      assert.deepEqual(rows, [photo.own]);
    } finally { await app.query('ROLLBACK'); }
  });
});
