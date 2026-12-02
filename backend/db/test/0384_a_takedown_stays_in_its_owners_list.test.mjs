// منصة مقاولون — 0384 (TAKEDOWN-RO): what a report's takedown hid is still its owner's to see. my_content_taken_down
// answers, for the caller's own row only, whether a takedown that still stands hid it: not for a row the owner withdrew,
// not after a restore, not for anybody else's row, and never by the report itself. Takedowns and restores go through
// the moderators' doors, withdrawals through the owner's, as the app makes them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { owner: '+966552183720', reporter: '+966552183721', moderator: '+966552183722', other: '+966552183723' };
let db, app, ids = {}, modSession;
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [ids.moderator])).rows[0];
  modSession = s.id;
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [ids.moderator, s.id, s.family_id]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asModerator = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [ids.moderator, modSession]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const file = async (kind, content, reported = ids.owner) => {
  const id = randomUUID();
  await asApp(ids.reporter, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
    VALUES ($1, app_account_id(), $2, $3::report_kind, 'offensive', $4, 'مشي')`, [id, reported, kind, content]);
  return id;
};
const takeDown = (rep) => asModerator("SELECT report_resolve($1, 'resolved', NULL, true)", [rep]);
let n = 0;
const request = async (who = ids.owner, status = 'open') => (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at)
  VALUES ($1, $2, 'ترميم واجهة المنزل', $3::request_status, now(), now(), CASE WHEN $3 = 'completed' THEN now() END) RETURNING id`, [who, `td-${process.pid}-${++n}`, status])).rows[0].id;
/** The question as the owner's list asks it: the row's own kind, id and `deleted_at`, read by the owner. */
const asked = async (who, kind, table, id) => (await asApp(who,
  `SELECT t.deleted_at IS NOT NULL AS gone, my_content_taken_down($1::report_kind, t.id, t.deleted_at) AS taken
     FROM ${table} t WHERE t.id = $2`, [kind, id])).rows[0] ?? null;

describe('0384 a takedown stays in its owner\'s list', () => {
  test('a project a report took down: hidden, and the owner is told it was a takedown', async () => {
    const r = await request();
    assert.deepEqual(await asked(ids.owner, 'askedService', 'requests', r), { gone: false, taken: false });
    await takeDown(await file('askedService', r));
    assert.deepEqual(await asked(ids.owner, 'askedService', 'requests', r), { gone: true, taken: true });
  });

  test('a project its owner withdrew is not a takedown, though it is just as gone', async () => {
    const r = await request();
    assert.equal((await asApp(ids.owner, 'SELECT request_withdraw($1) AS o', [r])).rows[0].o, 'withdrawn');
    assert.deepEqual(await asked(ids.owner, 'askedService', 'requests', r), { gone: true, taken: false });
  });

  test('a report closed without a takedown, and one about another kind of content, say nothing', async () => {
    const r = await request();
    await asModerator("SELECT report_resolve($1, 'dismissed', NULL, false)", [await file('askedService', r)]);
    assert.equal((await asApp(ids.owner, 'SELECT request_withdraw($1) AS o', [r])).rows[0].o, 'withdrawn');
    assert.deepEqual(await asked(ids.owner, 'askedService', 'requests', r), { gone: true, taken: false });
    // The right report against the right row, but under another kind: the kind is part of the question.
    const t = await request();
    await takeDown(await file('askedService', t));
    assert.equal((await asApp(ids.owner, "SELECT my_content_taken_down('property', $1, (SELECT deleted_at FROM requests WHERE id = $1)) AS b", [t])).rows[0].b, false);
  });

  test('the time is part of the question: the takedown\'s own, not any time the row was gone', async () => {
    const r = await request();
    await takeDown(await file('askedService', r));
    assert.equal((await asApp(ids.owner, "SELECT my_content_taken_down('askedService', $1, now() - interval '1 day') AS b", [r])).rows[0].b, false);
    assert.equal((await asApp(ids.owner, "SELECT my_content_taken_down('askedService', $1, NULL) AS b", [r])).rows[0].b, false);
  });

  test('put back, it is the owner\'s ordinary row again; hidden by a second report, a takedown again (a project a takedown only HID: a completed one; 0534)', async () => {
    const r = await request(ids.owner, 'completed');
    const first = await file('askedService', r);
    await takeDown(first);
    await asModerator('SELECT report_restore($1)', [first]);
    assert.deepEqual(await asked(ids.owner, 'askedService', 'requests', r), { gone: false, taken: false });
    await takeDown(await file('askedService', r));
    assert.deepEqual(await asked(ids.owner, 'askedService', 'requests', r), { gone: true, taken: true });
  });

  test('0534: a project the takedown CANCELLED is not put back: the restore is refused, and the owner\'s row stays the takedown it was', async () => {
    const r = await request();
    const first = await file('askedService', r);
    await takeDown(first);
    await assert.rejects(() => asModerator('SELECT report_restore($1)', [first]), (e) => e.code === '23514' && e.constraint === 'restore_cancelled');
    assert.deepEqual(await asked(ids.owner, 'askedService', 'requests', r), { gone: true, taken: true });
  });

  test('asked by anybody else about the owner\'s takedown, it says false', async () => {
    const r = await request();
    await takeDown(await file('askedService', r));
    // As text: a JS Date keeps milliseconds, and the takedown's time is to the microsecond.
    const hiddenAt = (await db.query('SELECT deleted_at::text AS t FROM requests WHERE id = $1', [r])).rows[0].t;
    for (const who of [ids.reporter, ids.other, ids.moderator]) {
      assert.equal((await asApp(who, "SELECT my_content_taken_down('askedService', $1, $2) AS b", [r, hiddenAt])).rows[0].b, false, who);
    }
    assert.equal((await asApp(ids.owner, "SELECT my_content_taken_down('askedService', $1, $2) AS b", [r, hiddenAt])).rows[0].b, true);
  });

  test('the door is a stable definer with a fixed path, the app\'s alone', async () => {
    const f = (await db.query(`SELECT p.prosecdef, p.provolatile, p.proconfig,
        has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
        has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
        has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
        has_function_privilege('public', p.oid, 'EXECUTE') AS everyone
      FROM pg_proc p WHERE p.proname = 'my_content_taken_down'`)).rows;
    assert.equal(f.length, 1);
    assert.deepEqual({ ...f[0] }, { prosecdef: true, provolatile: 's', proconfig: ['search_path=public'], app: true, worker: false, ro: false, everyone: false });
  });
});
