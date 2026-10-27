// منصة مقاولون — 0344: a contact tells the contractor, once per caller and contractor a day, metered per caller.
//
// C9's half (the route, 204 whatever happened, K1 and K2 as the contractor sees them) is held over HTTP in
// backend/api/test/contractor-contacted.db.test.ts. This file holds the door's: the copy and the row; whom it tells
// (a contractor the public can see, and nobody else); the day's window; the meter; nothing for nobody, oneself or the
// ETL; a blocked caller's row written and kept out of the contractor's badge; and the definer granted to the app role.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: two callers, a contractor, a second
// contractor, and a customer.
const C = '+966552160375', D = '+966552160376', K = '+966552160377', L = '+966552160378', U = '+966552160379';
const PHONES = [C, D, K, L, U];
let db;
const id = {};
const asEtl = async (sql, params) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    const r = await db.query(sql, params);
    await db.query('COMMIT');
    return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const forget = async () => {
  await db.query("DELETE FROM rate_limits WHERE scope = 'contact_notice' AND key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
};
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await forget();
  // Not test accounts: contractor_directory leaves those out, and the door tells only a contractor it shows.
  const acc = async (phone, name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, false) RETURNING id', [phone, name])).rows[0].id;
  id.c = await acc(C, 'أحمد'); id.d = await acc(D, ' '); id.k = await acc(K, 'مؤسسة البناء'); id.l = await acc(L, 'مؤسسة أخرى');
  id.u = await acc(U, 'عميل');
  for (const k of [id.k, id.l]) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [k]);
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

/** The door, as [who] asks it (nobody when null), for [contractor]. */
const contacted = async (who, contractor, role = 'user') => {
  await db.query('BEGIN');
  try {
    if (who) await db.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', $2, true)", [who, role]);
    return (await db.query('SELECT contractor_contacted($1) AS n', [contractor])).rows[0].n;
  } finally { await db.query('COMMIT'); }
};
const rows = async (to) => (await db.query(
  "SELECT type::text, title, body, target_type::text, target_id, actor_id, by_system FROM notifications WHERE account_id = $1 AND type = 'contactRequest' ORDER BY created_at",
  [to])).rows;
const clear = () => asEtl("DELETE FROM notifications WHERE type = 'contactRequest' AND account_id = ANY($1)", [[id.k, id.l]]);

describe('0344 a contact tells the contractor', () => {
  test('the row: «تواصل جديد», the caller\'s name, the contractor\'s own profile, the caller the actor — once a day', async () => {
    assert.equal(await contacted(id.c, id.k), 1);
    assert.deepEqual(await rows(id.k), [{ type: 'contactRequest', title: 'تواصل جديد',
      body: 'أحمد فتح تواصلًا معك من خلال ملفك في مقاولون', target_type: 'worker', target_id: id.k, actor_id: id.c, by_system: false }]);
    assert.equal(await contacted(id.c, id.k), 0, 'told twice in a day');
    // The day's window: a row older than twenty-four hours does not hold the next one back.
    await asEtl("UPDATE notifications SET created_at = now() - interval '25 hours' WHERE account_id = $1 AND actor_id = $2", [id.k, id.c]);
    assert.equal(await contacted(id.c, id.k), 1, 'a day later is a new approach');
    assert.equal((await rows(id.k)).length, 2);
    // Another caller is another pair.
    assert.equal(await contacted(id.u, id.k), 1);
    await clear();
  });

  test('a blank name is «أحد المستخدمين», blank as either client trims it', async () => {
    assert.equal(await contacted(id.d, id.l), 1);
    assert.equal((await rows(id.l))[0].body, 'أحد المستخدمين فتح تواصلًا معك من خلال ملفك في مقاولون');
    await clear();
  });

  test('ONLY A CONTRACTOR THE PUBLIC CAN SEE: not a customer, nobody\'s id, a hidden, suspended or test contractor', async () => {
    assert.equal(await contacted(id.c, id.u), 0, 'a customer');
    assert.equal(await contacted(id.c, '01890a5d-ac96-774b-bcce-b30209a00999'), 0, 'nobody');
    await asEtl('UPDATE contractor_profiles SET owner_visible = false WHERE account_id = $1', [id.l]);
    try { assert.equal(await contacted(id.c, id.l), 0, 'a hidden contractor'); }
    finally { await asEtl('UPDATE contractor_profiles SET owner_visible = true WHERE account_id = $1', [id.l]); }
    await asEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = $1", [id.l]);
    try { assert.equal(await contacted(id.c, id.l), 0, 'a suspended contractor'); }
    finally {
      await asEtl('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [id.l]);
      await asEtl('UPDATE contractor_profiles SET owner_visible = true WHERE account_id = $1', [id.l]);
    }
    await asEtl('UPDATE accounts SET is_canary = true WHERE id = $1', [id.l]);
    try { assert.equal(await contacted(id.c, id.l), 0, 'a test contractor'); }
    finally { await asEtl('UPDATE accounts SET is_canary = false WHERE id = $1', [id.l]); }
    assert.deepEqual(await rows(id.l), []);
    assert.equal(await contacted(id.c, id.l), 1, 'CONTROL: shown again, told');
    await clear();
  });

  test('nothing for nobody, for oneself, or from the ETL', async () => {
    assert.equal(await contacted(null, id.k), 0);
    assert.equal(await contacted(id.k, id.k), 0);
    assert.equal(await contacted(id.c, id.k, 'etl'), 0);
    assert.deepEqual(await rows(id.k), []);
  });

  test('METERED PER CALLER: past the hour\'s share nothing is written, and another caller is not held back', async () => {
    for (let i = 0; i < 10; i++) await db.query("SELECT rate_limit_take('contact_notice', $1, 10, interval '1 hour', 30)", [id.c]);
    assert.equal(await contacted(id.c, id.k), 0, 'the meter let a notice through past its share');
    assert.equal(await contacted(id.u, id.k), 1, 'CONTROL: another caller\'s share');
    await db.query("DELETE FROM rate_limits WHERE scope = 'contact_notice' AND key = $1", [id.c]);
    // The pair's check comes first: a second tap the same day spends no share.
    await clear();
    assert.equal(await contacted(id.c, id.k), 1);
    for (let i = 0; i < 5; i++) assert.equal(await contacted(id.c, id.k), 0);
    const { rows: [m] } = await db.query("SELECT window_count FROM rate_limits WHERE scope = 'contact_notice' AND key = $1", [id.c]);
    assert.equal(m.window_count, 1, 'a tap already told spent the caller\'s share');
    await db.query("DELETE FROM rate_limits WHERE scope = 'contact_notice' AND key = ANY($1)", [[id.c, id.u]]);
    await clear();
  });

  test('ONE AT A TIME PER PAIR: two taps of one caller arriving together tell the contractor once (F2)', async () => {
    // rev11's F2: each passed the told-today check before either wrote, and the second, seen waiting on the meter's
    // row, then answered 1 too. Two real transactions: the first holds its notice open, the second is SEEN waiting on
    // the pair's lock — the proof this test is inside the window — and answers 0 once the first commits.
    const t1 = new pg.Client({ connectionString: databaseUrl() }), t2 = new pg.Client({ connectionString: databaseUrl() });
    await t1.connect(); await t2.connect();
    try {
      for (const t of [t1, t2]) {
        await t.query('BEGIN');
        await t.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', 'user', true)", [id.c]);
      }
      assert.equal((await t1.query('SELECT contractor_contacted($1) AS n', [id.k])).rows[0].n, 1);
      const pid = (await t2.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const second = t2.query('SELECT contractor_contacted($1) AS n', [id.k]);
      let waiting = null;
      for (let i = 0; i < 200 && waiting === null; i++) {
        const [r] = (await db.query('SELECT wait_event_type, wait_event FROM pg_stat_activity WHERE pid = $1', [pid])).rows;
        if (r?.wait_event_type === 'Lock') waiting = r.wait_event; else await new Promise((ok) => setTimeout(ok, 10));
      }
      assert.ok(waiting !== null, 'the second tap was never seen waiting, so this test was not inside the window');
      await t1.query('COMMIT');
      const told = (await second).rows[0].n;
      await t2.query('COMMIT');
      assert.deepEqual([told, (await rows(id.k)).length], [0, 1], 'the second tap told the contractor again');
      assert.equal(waiting, 'advisory', 'the second tap waited on something other than the pair\'s lock');
    } finally {
      for (const t of [t1, t2]) { await t.query('ROLLBACK').catch(() => {}); await t.end(); }
      await db.query("DELETE FROM rate_limits WHERE scope = 'contact_notice' AND key = $1", [id.c]);
      await clear();
    }
  });

  test('a contractor who blocked the caller: the row is written, and their badge leaves it out (0337)', async () => {
    await asEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [id.k, id.c]);
    try {
      assert.equal(await contacted(id.c, id.k), 1);
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.account_id', $1, true)", [id.k]);
        assert.deepEqual((await db.query('SELECT count, capped FROM notifications_unread_count()')).rows[0], { count: 0, capped: false });
      } finally { await db.query('COMMIT'); }
    } finally { await asEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [id.k, id.c]); }
    await clear();
  });

  test('the definer granted to the app role alone, volatile, with its search_path; one argument, the contractor', async () => {
    const { rows: r } = await db.query(
      `SELECT prosecdef, provolatile, proconfig, proacl::text[] AS acl, proargtypes::regtype[]::text[] AS args
         FROM pg_proc WHERE proname = 'contractor_contacted'`);
    assert.deepEqual(r, [{ prosecdef: true, provolatile: 'v', proconfig: ['search_path=public'],
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner'], args: ['uuid'] }]);
  });
});
