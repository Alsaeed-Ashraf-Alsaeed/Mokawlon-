// منصة مقاولون — core/src/me.ts called directly, as the website's server code will call it (14).
//
// The routes roll a refusal back; a caller that does not must still find nothing written.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { withActor } from '../../core/src/actor.ts';
import { readMe, setServices, updateMe } from '../../core/src/me.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const PHONE = '+966552170040';
let id = '', sid = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await owner.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
    // A canary contractor: out of the directory other test files are paging at the same time.
    id = (await owner.query(`INSERT INTO accounts (phone, name, slug, signed_up_as, is_canary)
      VALUES ($1, 'الأصل', 'core-me-x7k2m9', 'contractor', true) RETURNING id`, [PHONE])).rows[0].id;
    await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    sid = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '1 day') RETURNING id`, [id])).rows[0].id;
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { if (owner && pool) await owner.query('DELETE FROM accounts WHERE phone = $1', [PHONE]); await pool?.end(); await owner?.end(); });

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}
const as = <T>(work: Parameters<typeof withActor<T>>[2]) => withActor(pool!, { role: 'user', accountId: id, sessionId: sid }, work);
const nameNow = async () => (await owner!.query('SELECT name FROM accounts WHERE id = $1', [id])).rows[0].name;

describe('me.ts without a route to roll it back', () => {
  test('a refused patch writes NOTHING, though its transaction commits', async (t) => {
    if (needDb(t)) return;
    for (const [patch, field] of [
      [{ name: 'لا', contractor: { website: 'ftp://example.com' } }, 'website'],
      [{ name: 'لا', aboutMe: 'لا', contractor: { contactPhone: 'x' } }, 'contactPhone'],
      [{ name: 'لا', cityId: 1 }, 'cityId'],
    ] as const) {
      assert.deepEqual(await as((tx) => updateMe(tx, patch)), { outcome: 'invalid', field }, JSON.stringify(patch));
      assert.equal(await nameNow(), 'الأصل', `${field}: the valid half was written`);
    }
    assert.deepEqual(await as((tx) => updateMe(tx, { name: 'الجديد', contractor: { teamSize: 3 } })), { outcome: 'updated' });
    assert.equal(await nameNow(), 'الجديد');
  });

  test('trades replace whole, the first leads, and an unknown one leaves the list as it was', async (t) => {
    if (needDb(t)) return;
    const ids = (await owner!.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows.map((r) => Number(r.id));
    assert.deepEqual(await as((tx) => setServices(tx, ids)), { outcome: 'updated' });
    assert.deepEqual(await as((tx) => setServices(tx, [ids[0], 9999])), { outcome: 'unknown_trade' });
    const me = await as((tx) => readMe(tx));
    assert.deepEqual(me?.contractor?.trades.map((x) => [x.id, x.primary]), [[ids[0], true], [ids[1], false]]);
    assert.equal(me?.contractor?.teamSize, 3);
  });
});
