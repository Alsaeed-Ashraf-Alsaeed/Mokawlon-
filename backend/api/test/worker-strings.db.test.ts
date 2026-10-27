// منصة مقاولون — the worker's statements against a real database, with standard_conforming_strings on and off (the review
// of W-7c, N1). Each session's setting is turned by its connection string, not on the role: `ALTER ROLE` is
// cluster-wide, and the role is left alone.
//
// literal()'s constant read back as one value, exactly the value, under both settings; the quote doubling the worker
// used before read back the same way, as the CONTROL that this instrument sees a second statement when there is one;
// and the boot refusing the worker's own login with the setting off.
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { assertWorkerConnection, literal } from '../src/worker.ts';
import { StartupRefused } from '../../core/src/connection.ts';
import { HOSTILE } from './worker-strings-values.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const workerUrl = CONN.replace('mokawlon_owner', 'mokawlon_worker');
const withSetting = (url: string, v: 'on' | 'off') =>
  `${url}${url.includes('?') ? '&' : '?'}options=${encodeURIComponent(`-c standard_conforming_strings=${v}`)}`;
let why = '';

before(() => {
  if (CONN) return;
  why = 'DATABASE_URL is not set';
  if (REQUIRED) throw new Error(`no database was reached (${why})`);
});
function needDb(t: { skip(reason: string): void }): boolean {
  if (CONN) return false;
  t.skip(`no database: ${why}`); return true;
}

/** One session as the worker with the setting given, and a control that it is that login with that setting. */
async function session<T>(v: 'on' | 'off', work: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: withSetting(workerUrl, v) });
  await c.connect();
  try {
    const r = (await c.query("SELECT current_user AS who, current_setting('standard_conforming_strings') AS v")).rows[0];
    assert.deepEqual([r?.who, r?.v], ['mokawlon_worker', v], 'control: not the worker with that setting, so this proves nothing');
    return await work(c);
  } finally { await c.end(); }
}

/** What one simple-protocol statement reads back: the value, or how many statements ran. */
async function readBack(c: pg.Client, constant: string): Promise<{ statements: number; value: unknown }> {
  const res = (await c.query(`SELECT ${constant} AS v`)) as unknown as pg.QueryResult | pg.QueryResult[];
  return Array.isArray(res) ? { statements: res.length, value: res[0]?.rows[0]?.v } : { statements: 1, value: res.rows[0]?.v };
}

describe('the worker\'s constants mean their value, whatever standard_conforming_strings is', () => {
  for (const v of ['on', 'off'] as const) {
    test(`with it ${v}, every literal() reads back as one statement and exactly its value`, async (t) => {
      if (needDb(t)) return;
      await session(v, async (c) => {
        for (const value of HOSTILE) {
          assert.deepEqual(await readBack(c, literal(value)), { statements: 1, value }, JSON.stringify(value));
        }
      });
    });
  }

  test('CONTROL — the quote doubling it replaced runs the reviewer\'s second statement with the setting off, and not on', async (t) => {
    if (needDb(t)) return;
    const doubled = (s: string) => `'${s.replace(/'/g, "''")}'`;
    const value = HOSTILE[HOSTILE.length - 1];
    assert.match(value, /a second statement ran/);
    await session('on', async (c) => assert.deepEqual(await readBack(c, doubled(value)), { statements: 1, value }));
    await session('off', async (c) => {
      const back = await readBack(c, doubled(value));
      assert.equal(back.statements, 2, 'the instrument did not see the second statement it was built to see');
      assert.notEqual(back.value, value);
    });
  });
});

describe('the worker refuses to start with standard strings off', () => {
  test('its own login, with the setting off by the connection: refused by name, its remedy the connection\'s own', async (t) => {
    if (needDb(t)) return;
    const pool = new pg.Pool({ connectionString: withSetting(workerUrl, 'off') });
    try {
      const r = (await pool.query(`SELECT current_user AS who, current_setting('standard_conforming_strings') AS v,
                                          (SELECT source FROM pg_settings WHERE name = 'standard_conforming_strings') AS source`)).rows[0];
      assert.deepEqual([r?.who, r?.v, r?.source], ['mokawlon_worker', 'off', 'client'], 'control: not the worker with the setting off by the connection');
      await assert.rejects(assertWorkerConnection(pool), (err: unknown) =>
        err instanceof StartupRefused && err.message.startsWith("standard_conforming_strings is 'off'")
        && err.message.includes("remove standard_conforming_strings from DATABASE_URL's options and from PGOPTIONS")
        && !err.message.includes('ALTER ROLE'));
    } finally { await pool.end(); }
  });

  test('CONTROL, and the remedy run as printed — the same login without the option starts', async (t) => {
    if (needDb(t)) return;
    const pool = new pg.Pool({ connectionString: workerUrl });
    try { await assertWorkerConnection(pool); } finally { await pool.end(); }
  });
});
