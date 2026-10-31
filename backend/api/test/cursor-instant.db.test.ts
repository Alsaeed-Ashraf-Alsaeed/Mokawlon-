// منصة مقاولون — cursor-instant.test.ts's sets, held to Postgres's own cast, so the expectations are the database's
// and not the check's (F1; W14-2). Every key the check takes, `::timestamptz` takes; every key in NOT_INSTANTS,
// Postgres refuses with class 22 — the 500 the check now stops; LENIENT, Postgres takes and the check refuses.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { isInstantKey } from '../../core/src/cursor.ts';
import { INSTANTS, NOT_INSTANTS, LENIENT } from './cursor-instant-sets.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let db: pg.Client | null = null, why = '';
before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  db = new pg.Client({ connectionString: CONN }); await db.connect();
});
after(async () => { await db?.end(); });

async function cast(k: string): Promise<string> {
  try { await db!.query('SELECT $1::timestamptz', [k]); return 'ok'; }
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
