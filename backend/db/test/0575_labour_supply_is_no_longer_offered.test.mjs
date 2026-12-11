// منصة مقاولون — 0575 (legal issue 19): a project type or a trade the app no longer offers cannot be asked for again, so «توفير عمالة» and «عامل» leave.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   T  requests_type_offered: a person's project created of a retired type, or a project's type changed to one, is refused 23514 by
//      name; an offered type passes; the owner's own write and the loader's pass; an UPDATE that leaves the type as it was is not asked.
//   R  <table>_offered on the three trade tables: a person's retired trade is refused, by the table's name; an offered one passes; the
//      owner's and the loader's pass; an UPDATE that leaves the trade as it was is not asked.
//   G  nobody but the owner executes the two trigger functions, and the migration writes no flag (the seed's: 0010_reference.test.mjs
//      names what is retired).
// Every write is in a transaction that is ROLLED BACK, so nothing stays and no other file's rows move.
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
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_labour_supply_is_no_longer_offered\.sql$/.test(f));
const TAG = `m575-${process.pid}-`;
const ids = {};
let db, app, riyadh, retiredTrade, offeredTrade;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One write, ALWAYS rolled back: 'ok', or the refusal as code:constraint:detail. Who writes: 'app' (the app role with a person set:
 *  what the API runs), 'person' (the owner connection with a person set: what a definer door runs), 'owner' (nobody set: a migration,
 *  an operator), 'etl' (the loader), 'etl+person' (the loader with a person still set, as the demo seed writes). */
async function attempt(as, sql, params = [], who = ids.customer) {
  const c = as === 'app' ? app : db;
  await c.query('BEGIN');
  try {
    if (as === 'app' || as === 'person') {
      await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    }
    if (as === 'etl' || as === 'etl+person') await c.query("SELECT set_config('app.role','etl',true)");
    if (as === 'etl+person') await c.query("SELECT set_config('app.account_id',$1,true)", [who]);
    await c.query(sql, params);
    return 'ok';
  } catch (e) {
    return `${e.code}:${e.constraint ?? ''}:${e.detail ?? ''}`;
  } finally {
    await c.query('ROLLBACK');
  }
}
const cleanup = () => inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`);
let n = 0;
const slug = () => `${TAG}${++n}`;

/** A project of the customer's, written as the loader writes it (no rule of 0575 asks the loader), of [type]. */
const plantRequest = async (type) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, project_type_key, city_id, region_id)
   VALUES ($1, $2, 'مشروع للاختبار', $3, $4, $5) RETURNING id`, [ids.customer, slug(), type, riyadh.id, riyadh.region_id])).rows[0].id;
const newRequest = (type) => [
  `INSERT INTO requests (customer_id, slug, details, project_type_key, city_id, region_id) VALUES ($1, $2, 'مشروع جديد', $3, $4, $5)`,
  [ids.customer, slug(), type, riyadh.id, riyadh.region_id]];

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  riyadh = (await db.query("SELECT id, region_id FROM cities WHERE name_ar = 'الرياض'")).rows[0];
  // The witnesses, by label: «عامل» retired, «سباك» offered (the seed's flags, named in 0010_reference.test.mjs).
  retiredTrade = (await db.query("SELECT id FROM trades WHERE label = 'عامل' AND retired")).rows[0]?.id;
  offeredTrade = (await db.query("SELECT id FROM trades WHERE label = 'سباك' AND NOT retired")).rows[0]?.id;
  assert.ok(retiredTrade && offeredTrade, 'the seed has not retired «عامل», or «سباك» is gone: run the reference seed');
  for (const k of ['customer', 'contractor']) {
    ids[k] = (await inEtl('INSERT INTO accounts (legacy_phone, name) VALUES ($1, $2) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id;
  }
  // Both verified with Nafath, so the Nafath gate (0498), which fires first on the same writes, lets them through to this one.
  await db.query('UPDATE accounts SET nafath_verified_at = now() WHERE id = ANY($1::uuid[])', [[ids.customer, ids.contractor]]);
  await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.contractor]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const TYPE_REFUSED = '23514:requests_type_offered:project_type_retired';

// =====================================================================================================================================
describe('0575 T a project of a type the app no longer offers is not asked for again', () => {
  test('a person creates one of «توفير عمالة» or of the old «نظافة ومكافحة حشرات»: refused, by name; an offered type and no type pass', async () => {
    const got = {};
    for (const type of ['labourHire', 'cleaningPest', 'structure', null]) {
      for (const as of ['app', 'person']) got[`${as} ${type}`] = await attempt(as, ...newRequest(type));
    }
    assert.deepEqual(got, {
      'app labourHire': TYPE_REFUSED, 'person labourHire': TYPE_REFUSED,
      'app cleaningPest': TYPE_REFUSED, 'person cleaningPest': TYPE_REFUSED,
      'app structure': 'ok', 'person structure': 'ok',
      'app null': 'ok', 'person null': 'ok',
    });
  });

  test('the owner\'s own write and the loader\'s are not asked: they write what was held', async () => {
    const got = {};
    for (const as of ['owner', 'etl', 'etl+person']) got[as] = await attempt(as, ...newRequest('labourHire'));
    assert.deepEqual(got, { owner: 'ok', etl: 'ok', 'etl+person': 'ok' });
  });

  test('a project\'s type changed TO a retired one is refused; one already of it changes anything else, and its type to an offered one', async () => {
    const offered = await plantRequest('structure');
    const held = await plantRequest('labourHire');
    const got = {
      'to retired': await attempt('person', 'UPDATE requests SET project_type_key = $2 WHERE id = $1', [offered, 'labourHire']),
      'held, its words': await attempt('person', "UPDATE requests SET details = 'كلمات أخرى' WHERE id = $1", [held]),
      'held, the same type': await attempt('person', 'UPDATE requests SET project_type_key = project_type_key WHERE id = $1', [held]),
      'held, to offered': await attempt('person', 'UPDATE requests SET project_type_key = $2 WHERE id = $1', [held, 'extension']),
      'owner, to retired': await attempt('owner', 'UPDATE requests SET project_type_key = $2 WHERE id = $1', [offered, 'labourHire']),
    };
    assert.deepEqual(got, {
      'to retired': TYPE_REFUSED, 'held, its words': 'ok', 'held, the same type': 'ok', 'held, to offered': 'ok', 'owner, to retired': 'ok',
    });
  });
});

describe('0575 R a trade the app no longer offers is not written again, to a profile, a project or an ad', () => {
  test('each of the three tables refuses «عامل» from a person, by its own name, and takes «سباك»', async () => {
    const request = await plantRequest('structure');
    const ad = (await inEtl(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id) VALUES ($1, $2, 'إعلان للاختبار', $3, $4) RETURNING id`,
      [ids.contractor, slug(), riyadh.id, riyadh.region_id])).rows[0].id;
    const writes = {
      contractor_trades: ['INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, $2, 1, true)', ids.contractor, ids.contractor],
      request_trades: ['INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1)', request, ids.customer],
      sponsored_ad_trades: ['INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1, $2, 1)', ad, ids.contractor],
    };
    const got = {}, want = {};
    for (const [table, [sql, row, who]] of Object.entries(writes)) {
      got[`${table} retired`] = await attempt('person', sql, [row, retiredTrade], who);
      got[`${table} offered`] = await attempt('person', sql, [row, offeredTrade], who);
      for (const as of ['owner', 'etl', 'etl+person']) got[`${table} retired, ${as}`] = await attempt(as, sql, [row, retiredTrade], who);
      want[`${table} retired`] = `23514:${table}_offered:trade_retired`;
      want[`${table} offered`] = 'ok';
      want[`${table} retired, owner`] = 'ok';
      want[`${table} retired, etl`] = 'ok';
      want[`${table} retired, etl+person`] = 'ok';
    }
    assert.deepEqual(got, want);
  });

  test('the API\'s own role is refused too (what a door that forgot the rule would run)', async () => {
    assert.equal(await attempt('app',
      'INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1, $2, 1, true)',
      [ids.contractor, retiredTrade], ids.contractor), '23514:contractor_trades_offered:trade_retired');
  });

  test('a held «عامل» moves without being asked; a trade changed TO it is refused', async () => {
    const request = await plantRequest('structure');
    await inEtl('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1), ($1, $3, 2)', [request, retiredTrade, offeredTrade]);
    const got = {
      // `trade_id` named in the SET, as a rewrite of the whole row would: the trigger fires, and the trade is the one held.
      'held, its ordinal': await attempt('person',
        'UPDATE request_trades SET trade_id = trade_id, ordinal = 3 WHERE request_id = $1 AND trade_id = $2', [request, retiredTrade]),
      'to retired': await attempt('person',
        'UPDATE request_trades SET trade_id = $2 WHERE request_id = $1 AND trade_id = $3', [request, retiredTrade, offeredTrade]),
    };
    // «to retired» would also collide with the held row's key: the trigger is asked first (BEFORE), so its name is what is said.
    assert.deepEqual(got, { 'held, its ordinal': 'ok', 'to retired': '23514:request_trades_offered:trade_retired' });
  });
});

describe('0575 G who runs the triggers, and who writes the flags', () => {
  test('nobody but the owner executes the two trigger functions', async () => {
    const { rows } = await db.query(
      `SELECT f, r, has_function_privilege(r, f, 'EXECUTE') AS can
         FROM unnest(ARRAY['trg_requests_type_offered()', 'trg_trade_offered()']) f,
              unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) r
        ORDER BY f, r`);
    assert.deepEqual(rows.filter((x) => x.can).map((x) => `${x.r} ${x.f}`), []);
  });

  test('the migration writes no flag: what is retired is the seed\'s, from the app\'s own lists', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n');
    assert.doesNotMatch(sql, /UPDATE\s+(project_types|trades)\b/i);
    assert.doesNotMatch(sql, /INSERT\s+INTO\s+(project_types|trades)\b/i);
  });
});
