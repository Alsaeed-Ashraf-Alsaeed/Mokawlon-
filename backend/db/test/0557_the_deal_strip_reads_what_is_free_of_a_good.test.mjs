// منصة مقاولون — 0557 (goods PT1c-c): the deal strip reads what is free of a good. The app may ask listing_free, and only the good's own seller is answered.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   T  the file is the one GRANT and nothing else; the app may execute listing_free, the worker and the read-only role may not.
//   A  asked AS THE APP, the way core's deal strip asks it: the seller is told what no open proposal holds; a buyer of that good, a
//      stranger, a signed-in caller with no account and a guest are told nothing (NULL), with the same good and the same proposal.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_the_deal_strip_reads_what_is_free_of_a_good\.sql$/.test(f));
const TAG = `q557-${process.pid}-`;
const ids = {};
let db, app;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** `sql` as the app: `role` 'user' with `who` as the account ('' for none), or 'guest'. */
const asApp = async (who, sql, params = [], role = 'user') => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role',$2,true), set_config('app.account_id',$1,true)", [who, role]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const METERS = `scope IN ('deal_propose', 'deal_propose_pair')`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM rate_limits WHERE ${METERS}`,
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const free = async (g, who, role) => (await asApp(who, 'SELECT trim_scale(listing_free($1))::text AS v', [g], role)).rows[0].v;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const k of ['seller', 'buyer', 'stranger']) {
    ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
  }
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

describe('T: the file and the grant', () => {
  test('the one GRANT, and nothing else', () => {
    const statements = readFileSync(join(MIGRATIONS, FILE), 'utf8').split('\n')
      .filter((l) => l.trim() !== '' && !l.startsWith('--'));
    assert.deepEqual(statements, ['GRANT EXECUTE ON FUNCTION listing_free(uuid) TO mokawlon_app;']);
  });

  test('the app may execute it; the worker and the read-only role may not', async () => {
    const { rows } = await db.query(
      `SELECT r AS role, has_function_privilege(r, 'listing_free(uuid)', 'EXECUTE') AS may
         FROM unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) r ORDER BY 1`);
    assert.deepEqual(rows, [
      { role: 'mokawlon_app', may: true },
      { role: 'mokawlon_ro', may: false },
      { role: 'mokawlon_worker', may: false },
    ]);
  });
});

describe('A: asked as the app', () => {
  test('the seller is told what is free; a buyer, a stranger, no account and a guest are told nothing', async () => {
    // 500 sacks for sale, contacted by the buyer, who is then named for 300 of them through the door, as production does it.
    await db.query('BEGIN');
    let g;
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      g = (await db.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, reviewed_at, is_active, expires_at,
                               quantity, unit_key, min_order, price, price_unit)
         VALUES ($1, $2, 'أسمنت', 'cement', 'sale', 'sale', 'approved', now(), true, now() + interval '30 days', 500, 'كيس', 0, 22,
                 'perUnit') RETURNING id`, [ids.seller, `${TAG}g`])).rows[0].id;
      await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q557.webp')`, [g]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal((await asApp(ids.buyer, 'SELECT advert_contact_note($1, $2) AS v', ['listing', g])).rows[0].v, true);
    const [lo, hi] = [ids.seller, ids.buyer].sort();
    const th = (await inEtl('INSERT INTO conversations (party_low, party_high) VALUES ($1, $2) RETURNING id', [lo, hi])).rows[0].id;

    assert.equal(await free(g, ids.seller), '500', 'nothing asked yet');
    const { rows: [p] } = await asApp(ids.seller, 'SELECT * FROM listing_deal_propose($1, $2, $3)', [g, th, '300']);
    assert.equal(p.outcome, 'proposed');
    assert.equal(await free(g, ids.seller), '200', 'the seller: what the open proposal does not hold');
    assert.equal(await free(g, ids.buyer), null, 'the buyer named is told nothing');
    assert.equal(await free(g, ids.stranger), null, 'nor is a stranger');
    assert.equal(await free(g, ''), null, 'nor a signed-in caller with no account');
    assert.equal(await free(g, '', 'guest'), null, 'nor a guest (the API sets no account for one)');
  });
});
