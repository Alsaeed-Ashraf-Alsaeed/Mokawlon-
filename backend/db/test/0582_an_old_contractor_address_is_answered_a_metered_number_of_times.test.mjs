// منصة مقاولون — 0582 (legal issue 31e): a contractor's old address is answered a metered number of times per caller.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   * only the app may ask, and only through slug_resolve_worker: slug_resolve refuses the `worker` entity and answers
//     every other entity as before;
//   * one caller is answered 30 times an hour and 100 a day; the next is refused by the constraint `rate_limited`,
//     BEFORE the lookup, and a refusal is not counted; another caller is not touched;
//   * a caller who names nobody shares one meter ('unnamed'), and a key is cut to what the meter keeps.
import { test, before, beforeEach, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const role = (r) => OWNER_URL.replace('mokawlon_owner', r);
const SCOPE = 'legacy_worker_address';
// Addresses of this file only (no phone shape: the function reads the address as text, and a phone-shaped fixture would
// need declaring in known-numbers.txt for nothing).
const ADDR = 'mk31e-old-contractor-address', OTHER = 'mk31e-old-listing-address';
const WORKER_ID = randomUUID(), LISTING_ID = randomUUID();
const KEYS = ['mk31e-a', 'mk31e-b', 'mk31e-day', 'unnamed', 'x'.repeat(80)];

let db, app;

const cleanup = async () => {
  await db.query('DELETE FROM rate_limits WHERE scope = $1 AND key = ANY($2)', [SCOPE, KEYS]);
  await db.query("DELETE FROM legacy_slugs WHERE old_slug LIKE 'mk31e-%'");
};
/** One question as the app, its error as { code, constraint } or its answer as { id }. */
async function ask(sql, params) {
  try {
    const { rows: [r] } = await app.query(sql, params);
    return { id: r.id };
  } catch (e) {
    return { code: e.code, constraint: e.constraint ?? null };
  }
}
const worker = (address, caller) => ask('SELECT slug_resolve_worker($1, $2) AS id', [address, caller]);
const meter = async (key) => (await db.query(
  'SELECT window_count, day_count FROM rate_limits WHERE scope = $1 AND key = $2', [SCOPE, key])).rows[0] ?? null;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: role('mokawlon_app') });
  await db.connect(); await app.connect();
});
beforeEach(async () => {
  await cleanup();
  await db.query(`INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('worker', $1, $2), ('listing', $3, $4)`,
    [ADDR, WORKER_ID, OTHER, LISTING_ID]);
});
after(async () => {
  await cleanup();
  await db.end(); await app.end();
});

describe('0582 who may ask', () => {
  test('only the app runs slug_resolve_worker; slug_resolve keeps its one grant', async () => {
    const { rows } = await db.query(
      `SELECT r AS role, has_function_privilege(r, 'slug_resolve_worker(text,text)', 'EXECUTE') AS metered,
              has_function_privilege(r, 'slug_resolve(notification_target,text)', 'EXECUTE') AS plain
         FROM unnest(ARRAY['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker']) r ORDER BY r`);
    assert.deepEqual(rows, [
      { role: 'mokawlon_app', metered: true, plain: true },
      { role: 'mokawlon_ro', metered: false, plain: false },
      { role: 'mokawlon_worker', metered: false, plain: false },
    ]);
    const { rows: [p] } = await db.query(
      "SELECT has_function_privilege('public', 'slug_resolve_worker(text,text)', 'EXECUTE') AS anyone");
    assert.equal(p.anyone, false);
  });

  test('slug_resolve refuses a contractor address and nothing else; slug_resolve_worker answers it', async () => {
    assert.deepEqual(await ask("SELECT slug_resolve('worker'::notification_target, $1) AS id", [ADDR]), { code: '42501', constraint: null });
    assert.deepEqual(await ask("SELECT slug_resolve('listing'::notification_target, $1) AS id", [OTHER]), { id: LISTING_ID });
    assert.deepEqual(await ask("SELECT slug_resolve('listing'::notification_target, $1) AS id", [ADDR]), { id: null },
      'a worker address is not a listing address');
    assert.deepEqual(await worker(ADDR, 'mk31e-a'), { id: WORKER_ID });
    assert.deepEqual(await worker(OTHER, 'mk31e-a'), { id: null }, 'only worker addresses: a listing address answers nothing');
    assert.deepEqual(await worker('mk31e-no-such-address', 'mk31e-a'), { id: null });
  });
});

describe('0582 the meter', () => {
  test('30 an hour for one caller, then refused before the lookup; a refusal is not counted; another caller is untouched', async () => {
    for (let i = 1; i <= 30; i++) {
      const r = await worker(i % 2 ? ADDR : 'mk31e-miss', 'mk31e-a');
      assert.ok(!('code' in r), `ask ${i} of 30 is answered (hits and misses alike are charged)`);
    }
    assert.deepEqual(await meter('mk31e-a'), { window_count: 30, day_count: 30 });
    for (let i = 0; i < 3; i++) {
      assert.deepEqual(await worker(ADDR, 'mk31e-a'), { code: 'P0001', constraint: 'rate_limited' },
        'the 31st is refused, and refused without the id');
    }
    assert.deepEqual(await meter('mk31e-a'), { window_count: 30, day_count: 30 }, 'a refused ask is not counted');
    assert.deepEqual(await worker(ADDR, 'mk31e-b'), { id: WORKER_ID }, 'another caller has its own meter');
    assert.deepEqual(await meter('mk31e-b'), { window_count: 1, day_count: 1 });
  });

  test('100 a day for one caller, whatever the hour', async () => {
    assert.deepEqual(await worker(ADDR, 'mk31e-day'), { id: WORKER_ID });
    // A new hour (the window moved on), with 99 already asked today.
    await db.query(
      "UPDATE rate_limits SET window_count = 0, window_start = now() - interval '2 hours', day_count = 99 WHERE scope = $1 AND key = $2",
      [SCOPE, 'mk31e-day']);
    assert.deepEqual(await worker(ADDR, 'mk31e-day'), { id: WORKER_ID }, 'the 100th of the day');
    assert.deepEqual(await worker(ADDR, 'mk31e-day'), { code: 'P0001', constraint: 'rate_limited' }, 'the 101st');
  });

  test('a caller who names nobody shares one meter, and a long key is cut to 80', async () => {
    assert.deepEqual(await worker(ADDR, null), { id: WORKER_ID });
    assert.deepEqual(await worker(ADDR, ''), { id: WORKER_ID });
    assert.deepEqual(await worker(ADDR, '   '), { id: WORKER_ID });
    // A blank is what either client trims (0339's app_trim): a tab and a no-break space are blank too.
    assert.deepEqual(await worker(ADDR, '\t\u00a0 '), { id: WORKER_ID });
    assert.deepEqual(await meter('unnamed'), { window_count: 4, day_count: 4 }, 'null, empty and blank are one caller');
    assert.deepEqual(await worker(ADDR, 'x'.repeat(300)), { id: WORKER_ID }, 'a key longer than the meter keeps is not an error');
    assert.deepEqual(await meter('x'.repeat(80)), { window_count: 1, day_count: 1 });
  });

  test('no address is no question: answered NULL and charged to nobody; slug_resolve answers NULL to NULL as 0170 did', async () => {
    assert.deepEqual(await worker(null, 'mk31e-a'), { id: null });
    assert.deepEqual(await worker(null, null), { id: null });
    assert.equal(await meter('mk31e-a'), null, 'a question with no address was charged');
    assert.equal(await meter('unnamed'), null, 'a question with no address was charged');
    assert.deepEqual(await ask('SELECT slug_resolve(NULL, $1) AS id', [ADDR]), { id: null });
    assert.deepEqual(await ask("SELECT slug_resolve('listing'::notification_target, NULL) AS id", []), { id: null });
  });
});
