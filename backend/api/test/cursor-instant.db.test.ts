// منصة مقاولون — cursor-instant.test.ts's sets, held to Postgres's own cast, so the expectations are the database's
// and not the check's (F1; W14-2). Every key the check takes, `::timestamptz` takes; every key in NOT_INSTANTS,
// Postgres refuses with class 22 — the 500 the check now stops; LENIENT, Postgres takes and the check refuses. The
// same for a number and `::numeric` (F1's set, 1 Nov), and the extremes each number order's column can hold, minted
// from the column's own type as the catalogue states it, so a column widened later is measured, not remembered.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { isInstantKey, isNumberKey } from '../../core/src/cursor.ts';
import { INSTANTS, NOT_INSTANTS, LENIENT, NUMBERS, NOT_NUMBERS, LENIENT_NUMBERS } from './cursor-instant-sets.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let db: pg.Client | null = null, why = '';
before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  db = new pg.Client({ connectionString: CONN }); await db.connect();
});
after(async () => { await db?.end(); });

async function cast(k: string, type = 'timestamptz'): Promise<string> {
  try { await db!.query(`SELECT $1::${type}`, [k]); return 'ok'; }
  catch (e) { return (e as { code?: string }).code ?? 'error'; }
}

test('the check takes only what Postgres takes, and refuses what Postgres refuses', async (t) => {
  if (!db) { t.skip(`no database: ${why}`); return; }
  for (const k of INSTANTS) assert.deepEqual([k, await cast(k), isInstantKey(k)], [k, 'ok', true]);
  for (const k of NOT_INSTANTS) {
    const code = await cast(k);
    assert.match(code, /^22/, `${k}: Postgres took it (${code}), so it is no measure of the check`);
    assert.equal(isInstantKey(k), false, k);
  }
  for (const k of LENIENT) assert.deepEqual([k, await cast(k), isInstantKey(k)], [k, 'ok', false]);
});

test('the number check takes only what `::numeric` takes, and refuses what it refuses', async (t) => {
  if (!db) { t.skip(`no database: ${why}`); return; }
  for (const k of NUMBERS) assert.deepEqual([k, await cast(k, 'numeric'), isNumberKey(k)], [k, 'ok', true]);
  for (const k of NOT_NUMBERS) {
    const code = await cast(k, 'numeric');
    assert.match(code, /^22/, `${k.slice(0, 40)}: Postgres took it (${code}), so it is no measure of the check`);
    assert.equal(isNumberKey(k), false, k.slice(0, 40));
  }
  for (const k of LENIENT_NUMBERS) assert.deepEqual([k, await cast(k, 'numeric'), isNumberKey(k)], [k, 'ok', false]);
});

// The three columns the number orders mint their keys from (properties.ts and listings.ts: `price`; contractors.ts:
// `rating_score`), read as the views the boards page over. Each column's largest and smallest value, and zero, are
// minted through the column's own type, as `<col>::text` mints a cursor, and each must pass the check.
const NUMBER_COLUMNS = [['properties_live', 'price'], ['listings_live', 'price'], ['contractor_directory', 'rating_score']];
test('every key a number order can mint from its column passes the check', async (t) => {
  if (!db) { t.skip(`no database: ${why}`); return; }
  const client: pg.Client = db;
  for (const [rel, col] of NUMBER_COLUMNS) {
    const { rows: [c] } = await client.query<{ type: string; p: number; s: number }>(
      `SELECT format_type(a.atttypid, a.atttypmod) AS type,
              CASE WHEN a.atttypmod > 0 THEN ((a.atttypmod - 4) >> 16) & 65535 END AS p,
              CASE WHEN a.atttypmod > 0 THEN (a.atttypmod - 4) & 65535 END AS s
         FROM pg_attribute a WHERE a.attrelid = $1::regclass AND a.attname = $2`, [rel, col]);
    assert.ok(c, `${rel}.${col} is not there to measure`);
    assert.match(c.type, /^numeric\(\d+,\d+\)$/, `${rel}.${col} is ${c.type}: a type the check was not measured against`);
    const big = `${'9'.repeat(c.p - c.s)}${c.s > 0 ? `.${'9'.repeat(c.s)}` : ''}`;
    for (const v of [big, `-${big}`, '0']) {
      const { rows: [m] } = await client.query<{ k: string }>(`SELECT $1::${c.type}::text AS k`, [v]);
      assert.equal(isNumberKey(m.k), true, `${rel}.${col} (${c.type}) mints ${m.k}, which the check refuses`);
    }
  }
});

// rev11's F-a: a null key is refused unless the order has a NULLS LAST tail, and six orders that took one now refuse
// it. That loses no cursor a route minted only if none of their sort columns holds a NULL, which the catalogue says:
// each is NOT NULL on its table (verification's decided order also asks `decided_at IS NOT NULL` in its query).
test('the orders that refuse a null key sort on columns that hold none', async (t) => {
  if (!db) { t.skip(`no database: ${why}`); return; }
  const client: pg.Client = db;
  const cols = [['listings', 'posted_at'], ['properties', 'posted_at'], ['complaints', 'registered_at'],
                ['reports', 'filed_at'], ['verification_requests', 'submitted_at']];
  for (const [rel, col] of cols) {
    const { rows: [c] } = await client.query<{ notnull: boolean }>(
      `SELECT attnotnull AS notnull FROM pg_attribute WHERE attrelid = $1::regclass AND attname = $2 AND NOT attisdropped`, [rel, col]);
    assert.deepEqual([rel, col, c?.notnull], [rel, col, true], `${rel}.${col} can hold a NULL, so a route could mint a null key there`);
  }
});
