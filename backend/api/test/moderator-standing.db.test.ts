// منصة مقاولون — core's moderatorStanding, the website's /admin gate's one read on the new backend, on real rows and
// as the site asks it: the app login, `withActor` as a signed-in user on a live session (W-12 F0).
//
// The gate drew «هذه الصفحة للمشرفين» to a listed moderator who had not stepped up, because both of its questions were
// app_is_moderator(). This file holds the core read's three answers against the rows that make each — a stranger, a
// moderator listed and not stepped up, the same moderator stepped up on another sign-in, a moderator revoked with a live
// elevation — and that a moderator's own step-down, on the sign-in it was made on, turns `elevated` back to `listed`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { moderatorStanding } from '../../core/src/me.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Accounts by a tag on `legacy_phone`, no number: nothing here is phone-shaped.
const TAG = 'mk-standing-';
const who: Record<string, { id: string; session: string }> = {};

async function etl(work: () => Promise<unknown>): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await work(); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const cleanup = () => etl(() => owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]));
before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await cleanup();
    const account = async (tag: string) => (await owner!.query(
      "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'حساب الاختبار', true) RETURNING id", [TAG + tag])).rows[0].id as string;
    const session = async (id: string) => (await owner!.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(`${TAG}${Math.random()}`)])).rows[0].id as string;
    const elevate = (id: string, s: string) => owner!.query(
      "INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id, s]);
    // Written as the data load writes accounts with no number to prove.
    let m = '', r = '', s = '';
    await etl(async () => { m = await account('m'); r = await account('r'); s = await account('s'); });
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [m, r]);
    who.listed = { id: m, session: await session(m) };
    who.elevated = { id: m, session: await session(m) };
    await elevate(m, who.elevated.session);
    who.revoked = { id: r, session: await session(r) };
    await elevate(r, who.revoked.session);
    await owner!.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [r]);
    who.stranger = { id: s, session: await session(s) };
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await cleanup(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
/** As the site's asVisitor asks: a signed-in user on the app login, on [k]'s live session. */
const standing = (k: string) => withActor(pool!, { role: 'user', accountId: who[k].id, sessionId: who[k].session }, (tx) => moderatorStanding(tx));

describe('where the caller stands as a moderator (moderatorStanding, 0346)', () => {
  test('listed and not stepped up is `listed` — the step-up form\'s state, which the gate could never reach', async (t) => {
    if (needDb(t)) return;
    assert.equal(await standing('listed'), 'listed');
  });

  test('the same moderator stepped up on another sign-in is `elevated` there, and a step-down there makes it `listed`', async (t) => {
    if (needDb(t)) return;
    assert.equal(await standing('elevated'), 'elevated');
    await etl(() => owner!.query('UPDATE moderator_elevations SET revoked_at = now() WHERE session_id = $1', [who.elevated.session]));
    try { assert.equal(await standing('elevated'), 'listed'); }
    finally { await etl(() => owner!.query('UPDATE moderator_elevations SET revoked_at = NULL WHERE session_id = $1', [who.elevated.session])); }
    assert.equal(await standing('elevated'), 'elevated', 'CONTROL: the elevation restored, stepped up again');
  });

  test('a moderator taken off the list, with a live elevation, and a stranger are `none`', async (t) => {
    if (needDb(t)) return;
    assert.equal(await standing('revoked'), 'none');
    assert.equal(await standing('stranger'), 'none');
  });
});
