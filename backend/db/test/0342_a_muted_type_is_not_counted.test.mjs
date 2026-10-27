// منصة مقاولون — 0342: a type the reader muted is not counted on the badge.
//
// The routes' half (K2 and K3 take `?muted=`, and refuse a name outside the enum) is held over HTTP in
// backend/api/test/notifications-muted.db.test.ts and streams.db.test.ts. This file holds the database's: the
// badge leaves out the muted types and only those, counts every type with none (or NULL) given, still caps at
// twenty-one past muted rows, still leaves out a blocked actor's row, and is still the definer granted to the app
// role alone, taking a set of types and no account.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt; 0160's and 0337's tests use them too, earlier in this suite,
// which runs one file at a time.
const A = '+966551100001', B = '+966551100002';

let db, a, b;
const asEtl = async (sql, params) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query(sql, params);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const forget = () => asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [[A, B]]);
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await forget();
  const acc = async (p, n) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [p, n])).rows[0].id;
  a = await acc(A, 'أحمد');
  b = await acc(B, 'بدر');
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

const notify = (to, type, actor = null) => db.query(
  'INSERT INTO notifications (account_id, type, title, body, actor_id) VALUES ($1, $2, \'عنوان\', \'نص\', $3)', [to, type, actor]);
/** The badge, as the account asks it, with [muted] given as the routes give it — or not at all. */
const badge = async (who, ...muted) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const sql = muted.length === 0 ? 'SELECT count, capped FROM notifications_unread_count()'
      : 'SELECT count, capped FROM notifications_unread_count($1::notification_type[])';
    return (await db.query(sql, muted.length === 0 ? [] : [muted[0]])).rows[0];
  } finally { await db.query('COMMIT'); }
};

describe('0342 the badge leaves out the types its reader muted', () => {
  test('the muted types and only those; none, an empty set or NULL counts every type', async () => {
    await notify(a, 'system'); await notify(a, 'system'); await notify(a, 'newRating'); await notify(a, 'contactRequest');
    assert.deepEqual(await badge(a), { count: 4, capped: false }, 'no argument');
    assert.deepEqual(await badge(a, []), { count: 4, capped: false }, 'an empty set');
    assert.deepEqual(await badge(a, null), { count: 4, capped: false }, 'NULL');
    assert.deepEqual(await badge(a, ['system']), { count: 2, capped: false });
    assert.deepEqual(await badge(a, ['system', 'newRating']), { count: 1, capped: false });
    assert.deepEqual(await badge(a, ['newMessage']), { count: 4, capped: false }, 'a type the inbox holds none of');
    const all = (await db.query("SELECT enum_range(NULL::notification_type)::text[] AS t")).rows[0].t;
    assert.deepEqual(await badge(a, all), { count: 0, capped: false }, 'every type muted');
    // Somebody else's badge is untouched by what a muted.
    assert.deepEqual(await badge(b, ['system']), { count: 0, capped: false });
  });

  test('still caps at twenty-one past muted rows, and still leaves out a blocked actor\'s row', async () => {
    for (let i = 0; i < 25; i++) await notify(a, 'matchingProject');
    assert.deepEqual(await badge(a, ['matchingProject']), { count: 4, capped: false }, 'the muted rows were counted');
    assert.deepEqual(await badge(a), { count: 21, capped: true });
    await notify(a, 'newComment', b);
    await asEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [a, b]);
    try {
      assert.deepEqual(await badge(a, ['matchingProject']), { count: 4, capped: false }, 'the blocked actor\'s row was counted');
    } finally { await asEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [a, b]); }
    assert.deepEqual(await badge(a, ['matchingProject']), { count: 5, capped: false }, 'CONTROL: unblocked, it counts');
  });

  test('a NULL among the muted names is left out, not a badge of nothing', async () => {
    assert.deepEqual(await badge(a, ['matchingProject', null]), await badge(a, ['matchingProject']));
    assert.notDeepEqual(await badge(a, ['matchingProject', null]), { count: 0, capped: false }, 'CONTROL: the rows are there');
  });

  test('THE CAP BOUNDS WHAT IS READ: the unread index is keyed by type, so the count asks for the types not muted (F1)', async () => {
    // rev11's F1: on (account_id, id DESC) the muted types were a FILTER, and every unread muted row was read past
    // the LIMIT. The plan, measured at 310,000 rows, is in wire/w8i/badge-cost-59w.out; this holds the two things the
    // bounded plan stands on — the key, and the body asking `type = ANY`, which the key can serve, never `<> ALL`.
    const { rows: [ix] } = await db.query("SELECT pg_get_indexdef('notifications_unread'::regclass) AS d");
    assert.equal(ix.d, 'CREATE INDEX notifications_unread ON public.notifications USING btree (account_id, type, id) WHERE (NOT read)');
    const { rows: [fn] } = await db.query(
      "SELECT prosrc FROM pg_proc WHERE oid = 'notifications_unread_count(notification_type[])'::regprocedure");
    assert.match(fn.prosrc, /x\.type = ANY\(/);
    assert.doesNotMatch(fn.prosrc, /x\.type <> ALL/);
  });

  test('a name outside the enum is the cast\'s refusal, before the count — which is why the routes refuse it first', async () => {
    await assert.rejects(badge(a, ['notAType']), (e) => e.code === '22P02');
  });

  test('still the definer granted to the app role alone, stable, with its search_path; one argument, the types', async () => {
    const { rows } = await db.query(
      `SELECT prosecdef, provolatile, proconfig, proacl::text[] AS acl, proargtypes::regtype[]::text[] AS args, pronargdefaults
         FROM pg_proc WHERE proname = 'notifications_unread_count'`);
    assert.deepEqual(rows, [{
      prosecdef: true, provolatile: 's', proconfig: ['search_path=public'],
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner'],
      args: ['notification_type[]'], pronargdefaults: 1,
    }]);
  });
});
