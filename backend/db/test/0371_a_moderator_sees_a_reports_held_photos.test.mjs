// منصة مقاولون — 0371 (REPORT-HOLD, batch 2): the pictures 0370 keeps for an open report are the moderator's to read —
// the address and when it was held, never the upload key — and nobody else's: not the user who is not a moderator, not
// the worker, not the read-only role; and no role writes them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { me: '+966552183660', reporter: '+966552183661', mod: '+966552183662' };
let db, app, ids = {}, session;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH))
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.me]);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.mod]);
  session = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [ids.mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
    [ids.mod, session]);
});
async function cleanup() {
  await db.query('DELETE FROM reports WHERE reporter_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await db.query('DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** One statement in the app role's transaction, as `who` in `role`; a moderator through the session elevated on. */
const as = async (role, who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true), set_config('app.session_id',$3,true)",
      [role, who, role === 'moderator' ? session : '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asUser = (who, sql, params) => as('user', who, sql, params);
const picture = async (who) => {
  const s = (await asUser(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asUser(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done');
  return { id: s.id, url: done.url };
};

describe('0371 a report\'s held pictures are the moderator\'s to read', () => {
  let report, dropped;
  before(async () => {
    const [a, b] = [await picture(ids.me), await picture(ids.me)];
    const title = 'مشروع مبلغ عنه 0371';
    assert.equal((await asUser(ids.me, "SELECT * FROM portfolio_add($1::uuid[], $2, 'تفاصيل')", [[a.id, b.id], title])).rows[0].outcome, 'added');
    const project = (await db.query('SELECT id FROM contractor_portfolio WHERE account_id = $1 AND title = $2', [ids.me, title])).rows[0].id;
    report = (await db.query(
      `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id) VALUES ($1, $2, 'ideaPhoto', 'spam', $3) RETURNING id`,
      [ids.reporter, ids.me, project])).rows[0].id;
    assert.equal((await asUser(ids.me, 'SELECT * FROM portfolio_photos_put($1, $2::jsonb)', [project, JSON.stringify([{ upload: a.id }])])).rows[0].outcome, 'set');
    dropped = b;
    // CONTROL: 0370 held it (the owner sees the row), so an empty read below is a refusal, not an absence.
    assert.equal((await db.query('SELECT count(*)::int AS n FROM report_held_photos WHERE report_id = $1', [report])).rows[0].n, 1);
  });

  test('the moderator reads the address and when it was held', async () => {
    const { rows } = await as('moderator', ids.mod, 'SELECT report_id, image_url, held_at FROM report_held_photos WHERE report_id = $1', [report]);
    assert.deepEqual(rows.map((r) => [r.report_id, r.image_url, r.held_at instanceof Date]), [[report, dropped.url, true]]);
  });

  test('a user who is not a moderator reads nothing — the contractor who dropped it included', async () => {
    for (const who of [ids.me, ids.reporter]) {
      const { rows } = await asUser(who, 'SELECT report_id, image_url FROM report_held_photos WHERE report_id = $1', [report]);
      assert.deepEqual(rows, [], 'a non-moderator read a held picture');
    }
  });

  test('never the upload key, not even the moderator', async () => {
    await assert.rejects(as('moderator', ids.mod, 'SELECT upload_id FROM report_held_photos WHERE report_id = $1', [report]),
      (e) => e.code === '42501');
  });

  test('the grant graph: the app selects three columns and writes none; the worker and the read-only role nothing', async () => {
    const cols = (await db.query(`SELECT attname FROM pg_attribute WHERE attrelid = 'report_held_photos'::regclass AND attnum > 0
                                   AND NOT attisdropped ORDER BY attname`)).rows.map((r) => r.attname);
    assert.deepEqual(cols, ['held_at', 'image_url', 'report_id', 'upload_id']);
    const got = {};
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro'])
      for (const col of cols)
        for (const priv of ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'])
          if ((await db.query('SELECT has_column_privilege($1, \'report_held_photos\', $2, $3) AS p', [role, col, priv])).rows[0].p)
            (got[role] ??= []).push(`${priv} ${col}`);
    assert.deepEqual(got, { mokawlon_app: ['SELECT held_at', 'SELECT image_url', 'SELECT report_id'] });
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro'])
      assert.equal((await db.query("SELECT has_table_privilege($1, 'report_held_photos', 'DELETE,TRUNCATE') AS p", [role])).rows[0].p, false, role);
    // The read is one policy, the app's, behind app_is_moderator().
    const pol = (await db.query(`SELECT polname, polcmd, pg_get_expr(polqual, polrelid) AS q, polroles::regrole[]::text[] AS roles
                                   FROM pg_policy WHERE polrelid = 'report_held_photos'::regclass`)).rows;
    assert.deepEqual(pol, [{ polname: 'report_held_photos_triage', polcmd: 'r', q: 'app_is_moderator()', roles: ['mokawlon_app'] }]);
  });
});
