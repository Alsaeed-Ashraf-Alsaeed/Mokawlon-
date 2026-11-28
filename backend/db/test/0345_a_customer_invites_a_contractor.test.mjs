// منصة مقاولون — 0345: a customer invites a named contractor to quote on their open project, once per pair for ever.
//
// The route's half (POST /requests/:id/invitations, its answers and the contractor's inbox over HTTP) is held in
// backend/api/test/request-invitations.db.test.ts. This file holds the door's: the copy and the row; which project (the
// caller's own, open, shown) and which contractor (one the public can see, not oneself), each refusal by its name and
// nothing written; once for ever, kept in request_invitations and not in anybody's inbox; the caller's meter, and a
// pair invited already spending none of it; nothing from the ETL; a contractor who blocked the customer; and the
// table and the definer in the catalogue.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: two customers, a stranger, two
// contractors.
const C = '+966552160383', D = '+966552160384', U = '+966552160385', K = '+966552160386', L = '+966552160387';
const PHONES = [C, D, U, K, L];
const DETAILS = '  بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس مع مطبخ صغير وغرفة غسيل  ';
let db, cityName;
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
  await db.query("DELETE FROM rate_limits WHERE scope = 'invitation' AND key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))", [PHONES]);
  await asEtl('DELETE FROM requests WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
  await asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
};
let seq = 0;
const project = async (customer, { status = 'open', city = null, details = DETAILS } = {}) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, completed_at, reviewed_at)
   VALUES ($1, $2, $3, $4::request_status, $5, now(), CASE WHEN $4 = 'completed' THEN now() END, now()) RETURNING id`,
  [customer, `invite-${process.pid}-${++seq}`, details, status, city])).rows[0].id;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await forget();
  // Not test accounts: contractor_directory leaves those out, and the door invites only a contractor it shows.
  const acc = async (phone, name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, false) RETURNING id', [phone, name])).rows[0].id;
  id.c = await acc(C, 'سارة'); id.d = await acc(D, ' '); id.u = await acc(U, 'متطفل');
  id.k = await acc(K, 'مؤسسة البناء'); id.l = await acc(L, 'مؤسسة أخرى');
  for (const k of [id.k, id.l]) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [k]);
  const city = (await db.query('SELECT id, name_ar FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0];
  cityName = city.name_ar;
  id.p = await project(id.c, { city: city.id });
  id.q = await project(id.d, { details: 'ترميم واجهة' });
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); } });

/** The door, as [who] asks it (nobody when null): `{ v }`, or `{ refused }` with the refusal's name. */
const invite = async (who, request, contractor, role = 'user') => {
  await db.query('BEGIN');
  try {
    if (who) await db.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', $2, true)", [who, role]);
    const v = (await db.query('SELECT request_invite($1, $2) AS v', [request, contractor])).rows[0].v;
    await db.query('COMMIT');
    return { v };
  } catch (e) {
    await db.query('ROLLBACK');
    if (!e.constraint) throw e;
    return { refused: e.constraint };
  }
};
const rows = async (to) => (await db.query(
  `SELECT type::text, title, body, target_type::text, target_id, actor_id, by_system FROM notifications
    WHERE account_id = $1 AND title = 'دعوة لتقديم عرض' ORDER BY created_at`, [to])).rows;
const pairs = async () => (await db.query(
  'SELECT request_id, contractor_id FROM request_invitations WHERE request_id = ANY($1) ORDER BY invited_at', [[id.p, id.q]])).rows;
const clear = async () => {
  await asEtl("DELETE FROM notifications WHERE title = 'دعوة لتقديم عرض' AND account_id = ANY($1)", [[id.k, id.l]]);
  await db.query('DELETE FROM request_invitations WHERE request_id = ANY($1)', [[id.p, id.q]]);
  await db.query("DELETE FROM rate_limits WHERE scope = 'invitation' AND key = ANY($1)", [[id.c, id.d, id.u]]);
};

describe('0345 a customer invites a contractor', () => {
  test('the row: «دعوة لتقديم عرض», the customer\'s name, the city, fifty characters of the details, the project the target', async () => {
    assert.deepEqual(await invite(id.c, id.p, id.k), { v: true });
    const summary = DETAILS.trim();
    assert.ok(summary.length > 50, 'the fixture must be long enough to be cut');
    // Fifty code points cut back to the last whole word, with «…» (0454's notice_cut): the 50th is the space after «النرجس».
    const cut = 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس…';
    assert.ok(summary.startsWith(`${cut.slice(0, -1)} `) && [...cut].length === 50, 'the fixture is not cut where this says');
    assert.deepEqual(await rows(id.k), [{ type: 'serviceRequested', title: 'دعوة لتقديم عرض',
      body: `دعوة من سارة لتقديم عرض على مشروع في ${cityName}: ${cut}`,   // 0521: no verb for a name
      target_type: 'request', target_id: id.p, actor_id: id.c, by_system: false }]);
    assert.deepEqual(await pairs(), [{ request_id: id.p, contractor_id: id.k }]);
    // Another contractor is another pair.
    assert.deepEqual(await invite(id.c, id.p, id.l), { v: true });
    assert.equal((await rows(id.l)).length, 1);
    await clear();
  });

  test('a blank name is «العميل» (0521: the first name, notice_first_name); no city, no «في»; short details whole', async () => {
    assert.deepEqual(await invite(id.d, id.q, id.k), { v: true });
    assert.equal((await rows(id.k))[0].body, 'دعوة من العميل لتقديم عرض على مشروع: ترميم واجهة');
    await clear();
  });

  test('ONCE FOR EVER, kept by the pair: a second ask is false, and so is one after the contractor deleted the notice', async () => {
    assert.deepEqual(await invite(id.c, id.p, id.k), { v: true });
    assert.deepEqual(await invite(id.c, id.p, id.k), { v: false });
    await asEtl("DELETE FROM notifications WHERE account_id = $1 AND title = 'دعوة لتقديم عرض'", [id.k]);
    await db.query("UPDATE request_invitations SET invited_at = now() - interval '400 days' WHERE request_id = $1", [id.p]);
    assert.deepEqual(await invite(id.c, id.p, id.k), { v: false }, 'the inbox, or a window, decided it');
    assert.deepEqual(await rows(id.k), []);
    assert.equal((await pairs()).length, 1);
    await clear();
  });

  test('THE PROJECT IS THE CALLER\'S AND OPEN: one answer for not yours, not there, withdrawn and no session', async () => {
    const nobody = '01890a5d-ac96-774b-bcce-b30209a00999';
    assert.deepEqual(await invite(id.u, id.p, id.k), { refused: 'invitation_request_yours' }, 'another customer\'s');
    assert.deepEqual(await invite(id.c, nobody, id.k), { refused: 'invitation_request_yours' }, 'nobody\'s id');
    assert.deepEqual(await invite(null, id.p, id.k), { refused: 'invitation_request_yours' }, 'no session');
    const gone = await project(id.c);
    await asEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
    assert.deepEqual(await invite(id.c, gone, id.k), { refused: 'invitation_request_yours' }, 'withdrawn');
    for (const status of ['pending', 'closed', 'inProgress', 'completed', 'rejected']) {
      const p = await project(id.c, { status });
      assert.deepEqual(await invite(id.c, p, id.k), { refused: 'invitation_request_open' }, status);
    }
    await asEtl('UPDATE requests SET owner_visible = false WHERE id = $1', [id.p]);
    try { assert.deepEqual(await invite(id.c, id.p, id.k), { refused: 'invitation_request_open' }, 'its customer hidden'); }
    finally { await asEtl('UPDATE requests SET owner_visible = true WHERE id = $1', [id.p]); }
    assert.deepEqual(await rows(id.k), []);
    assert.deepEqual(await pairs(), []);
    await clear();
  });

  test('THE CONTRACTOR IS ONE THE PUBLIC CAN SEE, and not oneself', async () => {
    assert.deepEqual(await invite(id.c, id.p, id.c), { refused: 'invitation_not_self' });
    assert.deepEqual(await invite(id.c, id.p, id.u), { refused: 'invitation_contractor_shown' }, 'a customer');
    assert.deepEqual(await invite(id.c, id.p, '01890a5d-ac96-774b-bcce-b30209a00999'), { refused: 'invitation_contractor_shown' }, 'nobody');
    await asEtl('UPDATE contractor_profiles SET owner_visible = false WHERE account_id = $1', [id.l]);
    try { assert.deepEqual(await invite(id.c, id.p, id.l), { refused: 'invitation_contractor_shown' }, 'a hidden page'); }
    finally { await asEtl('UPDATE contractor_profiles SET owner_visible = true WHERE account_id = $1', [id.l]); }
    await asEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = $1", [id.l]);
    try { assert.deepEqual(await invite(id.c, id.p, id.l), { refused: 'invitation_contractor_shown' }, 'suspended'); }
    finally {
      await asEtl('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [id.l]);
      await asEtl('UPDATE contractor_profiles SET owner_visible = true WHERE account_id = $1', [id.l]);
    }
    assert.deepEqual(await rows(id.l), []);
    assert.deepEqual(await invite(id.c, id.p, id.l), { v: true }, 'CONTROL: shown again, invited');
    await clear();
  });

  test('METERED PER CALLER: past the hour\'s share a refusal by name and nothing written; a pair invited already spends nothing', async () => {
    for (let i = 0; i < 10; i++) await db.query("SELECT rate_limit_take('invitation', $1, 10, interval '1 hour', 30)", [id.c]);
    assert.deepEqual(await invite(id.c, id.p, id.k), { refused: 'invitation_metered' });
    assert.deepEqual(await rows(id.k), []);
    assert.deepEqual(await pairs(), []);
    assert.deepEqual(await invite(id.d, id.q, id.k), { v: true }, 'CONTROL: another caller\'s share');
    await clear();
    assert.deepEqual(await invite(id.c, id.p, id.k), { v: true });
    for (let i = 0; i < 5; i++) assert.deepEqual(await invite(id.c, id.p, id.k), { v: false });
    const { rows: [m] } = await db.query("SELECT window_count FROM rate_limits WHERE scope = 'invitation' AND key = $1", [id.c]);
    assert.equal(m.window_count, 1, 'an ask already answered spent the caller\'s share');
    await clear();
  });

  test('ONE AT A TIME PER PAIR: two asks arriving together invite once, and the second spends no share', async () => {
    const t1 = new pg.Client({ connectionString: databaseUrl() }), t2 = new pg.Client({ connectionString: databaseUrl() });
    await t1.connect(); await t2.connect();
    try {
      for (const t of [t1, t2]) {
        await t.query('BEGIN');
        await t.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', 'user', true)", [id.c]);
      }
      assert.equal((await t1.query('SELECT request_invite($1, $2) AS v', [id.p, id.k])).rows[0].v, true);
      const pid = (await t2.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const second = t2.query('SELECT request_invite($1, $2) AS v', [id.p, id.k]);
      let waiting = null;
      for (let i = 0; i < 200 && waiting === null; i++) {
        const [r] = (await db.query('SELECT wait_event_type, wait_event FROM pg_stat_activity WHERE pid = $1', [pid])).rows;
        if (r?.wait_event_type === 'Lock') waiting = r.wait_event; else await new Promise((ok) => setTimeout(ok, 10));
      }
      assert.ok(waiting !== null, 'the second ask was never seen waiting, so this test was not inside the window');
      await t1.query('COMMIT');
      const v = (await second).rows[0].v;
      await t2.query('COMMIT');
      const { rows: [m] } = await db.query("SELECT window_count FROM rate_limits WHERE scope = 'invitation' AND key = $1", [id.c]);
      assert.deepEqual([v, (await rows(id.k)).length, m.window_count], [false, 1, 1], 'invited twice, or a share spent twice');
      assert.equal(waiting, 'advisory', 'the second ask waited on something other than the pair\'s lock');
    } finally {
      for (const t of [t1, t2]) { await t.query('ROLLBACK').catch(() => {}); await t.end(); }
      await clear();
    }
  });

  test('nothing from the ETL', async () => {
    assert.deepEqual(await invite(id.c, id.p, id.k, 'etl'), { v: false });
    assert.deepEqual(await rows(id.k), []);
    assert.deepEqual(await pairs(), []);
  });

  test('a contractor who blocked the customer: refused `invitation_blocked_them` (0526: a block between the two takes no invitation; before, he was invited as anybody is and his badge left it out, 0337), and nothing is written, metered or told', async () => {
    await asEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [id.k, id.c]);
    try {
      const meter = async () => Number((await db.query("SELECT coalesce(max(day_count), 0) AS c FROM rate_limits WHERE scope = 'invitation' AND key = $1", [id.c])).rows[0].c);
      const had = await meter();
      assert.deepEqual(await invite(id.c, id.p, id.k), { refused: 'invitation_blocked_them' });
      assert.deepEqual(await rows(id.k), [], 'no notice');
      assert.deepEqual(await pairs(), [], 'no row');
      assert.equal(await meter(), had, 'no meter spent');
      // The badge and inbox checks this test used to hold (a notice whose actor the reader blocked is left out, 0337) are GONE from here, on purpose: with no invitation notice ever written they pass whatever the badge's filter does, so
      // they pinned nothing. That behaviour is pinned on its own by backend/db/test/0337_a_blocked_persons_notifications_are_not_shown.test.mjs.
    } finally { await asEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [id.k, id.c]); }
    await clear();
  });

  test('the table is the door\'s alone, and the definer is granted to the app role alone', async () => {
    const { rows: t } = await db.query(
      `SELECT relrowsecurity, relforcerowsecurity, coalesce(relacl::text[], '{}') AS acl,
              (SELECT count(*)::int FROM pg_policy WHERE polrelid = c.oid) AS policies
         FROM pg_class c WHERE oid = 'request_invitations'::regclass`);
    assert.deepEqual(t, [{ relrowsecurity: true, relforcerowsecurity: false, acl: ['mokawlon_owner=arwdDxtm/mokawlon_owner'], policies: 0 }]);
    const { rows: f } = await db.query(
      `SELECT prosecdef, provolatile, proconfig, proacl::text[] AS acl, proargtypes::regtype[]::text[] AS args
         FROM pg_proc WHERE proname = 'request_invite'`);
    assert.deepEqual(f, [{ prosecdef: true, provolatile: 'v', proconfig: ['search_path=public'],
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner'], args: ['uuid', 'uuid'] }]);
    // As the app role: the table is out of reach, the door is not.
    const app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
    await app.connect();
    try {
      await assert.rejects(app.query('SELECT 1 FROM request_invitations LIMIT 1'), (e) => e.code === '42501');
      await assert.rejects(app.query('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [id.p, id.k]), (e) => e.code === '42501');
    } finally { await app.end(); }
  });
});
