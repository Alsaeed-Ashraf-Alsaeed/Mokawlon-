// منصة مقاولون — 0411 (H1): a session of the application, the worker or analytics cannot create a temporary table.
//
// THE FINDING (the S-B audit's N5, which general RAN on 12 Nov 2026): Postgres looks in a session's temporary schema FIRST for a relation name,
// unless `pg_temp` is named last in the search_path, and every SECURITY DEFINER function here pins `SET search_path = public`. TEMPORARY on the
// database was PUBLIC's by default, so an application session could create `sessions`, `moderator_elevations` and `moderators` of its own and
// app_is_moderator() read THOSE. This file holds the fix to that and to nothing more.
//   H1  the catalogue: TEMPORARY is held by the owner alone (and by a superuser, who cannot be refused anything); CONNECT is untouched.
//   H2  built: each login role is refused a temporary table, view, sequence, SELECT INTO TEMP and a function in pg_temp (42501); the owner is not.
//   H3  the exploit, with its control. The CONTROL is what a session that HOLDS the privilege can do (the owner, who must keep it): forge the three
//       tables and be a moderator. The ARM is the application role, refused at the first CREATE, and not a moderator.
//   H4  who builds one: every function whose body creates a temporary table is a SECURITY DEFINER owned by the owner, because that is the only
//       caller that can still do it. A later SECURITY INVOKER function that wants a temporary table is found here, not in production.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const urlOf = (role) => OWNER_URL.replace('mokawlon_owner', role);
const LOGINS = ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro'];

let db; const clients = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); await db.connect();
  for (const role of LOGINS) {
    clients[role] = new pg.Client({ connectionString: urlOf(role) }); await clients[role].connect();
    assert.equal((await clients[role].query('SELECT session_user AS u')).rows[0].u, role, 'CONTROL: the connection is the role it says');
  }
});
after(async () => { for (const c of Object.values(clients)) await c?.end(); await db?.end(); });

/** Runs `sql` in a transaction that is rolled back; the error code, or null when it ran. */
const attempt = async (client, sql) => {
  await client.query('BEGIN');
  try { await client.query(sql); return null; } catch (e) { return e.code; } finally { await client.query('ROLLBACK'); }
};

// ======================================================================================================================================
describe('H1 TEMPORARY is the owner\'s alone, by the catalogue', () => {
  test('PUBLIC and the three logins cannot, the owner can; CONNECT is as it was', async () => {
    const { rows } = await db.query(
      `SELECT r AS who, has_database_privilege(r, current_database(), 'TEMPORARY') AS temp, has_database_privilege(r, current_database(), 'CONNECT') AS connect
         FROM unnest(ARRAY['public', 'mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'mokawlon_owner']) r ORDER BY 1`);
    assert.deepEqual(rows, [
      { who: 'mokawlon_app', temp: false, connect: true }, { who: 'mokawlon_owner', temp: true, connect: true },
      { who: 'mokawlon_ro', temp: false, connect: true }, { who: 'mokawlon_worker', temp: false, connect: true },
      { who: 'public', temp: false, connect: true }]);
  });

  test('no other role can: every role that is not a superuser and is not the owner is without it', async () => {
    const { rows } = await db.query(
      `SELECT rolname FROM pg_roles WHERE NOT rolsuper AND has_database_privilege(oid, current_database(), 'TEMPORARY') ORDER BY 1`);
    assert.deepEqual(rows.map((r) => r.rolname), ['mokawlon_owner'],
      'a role can create temporary tables again — `REVOKE TEMPORARY ON DATABASE <db> FROM <role>` (see 0411 for why the application roles must not)');
  });
});

// ======================================================================================================================================
describe('H2 built: Postgres refuses each login, and not the owner', () => {
  const FORMS = [
    'CREATE TEMP TABLE h1_t (a int)', 'CREATE TEMPORARY TABLE h1_t2 (a int) ON COMMIT DROP', 'CREATE TEMP VIEW h1_v AS SELECT 1 AS a', 'CREATE TEMP SEQUENCE h1_s',
    'SELECT 1 AS a INTO TEMP h1_into', 'CREATE FUNCTION pg_temp.h1_f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$',
  ];
  for (const role of LOGINS) {
    test(`${role}: every form of a temporary object is 42501`, async () => {
      for (const sql of FORMS) assert.equal(await attempt(clients[role], sql), '42501', `${role}: ${sql}`);
    });
  }
  test('CONTROL: the owner is not refused, so the refusal above is the privilege and not the statement', async () => {
    for (const sql of FORMS) assert.equal(await attempt(db, sql), null, `owner: ${sql}`);
  });
});

// ======================================================================================================================================
describe('H3 the exploit: forged temporary tables make app_is_moderator() true for whoever can create them', () => {
  const FORGE = [
    'CREATE TEMP TABLE sessions (id uuid, account_id uuid, family_id uuid, revoked_at timestamptz, expires_at timestamptz) ON COMMIT DROP',
    'CREATE TEMP TABLE moderator_elevations (family_id uuid, account_id uuid, revoked_at timestamptz, expires_at timestamptz) ON COMMIT DROP',
    'CREATE TEMP TABLE moderators (account_id uuid, revoked_at timestamptz) ON COMMIT DROP',
  ];
  /** Claims an account and a session that exist nowhere, tries the forgery, and says what app_is_moderator() answered. Always rolled back. */
  async function forge(client) {
    const account = randomUUID(), session = randomUUID(), family = randomUUID();
    await client.query('BEGIN');
    try {
      await client.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)", [account, session]);
      const before = (await client.query('SELECT app_is_moderator() AS v')).rows[0].v;
      let refused = null;
      try {
        for (const sql of FORGE) await client.query(sql);
        await client.query("INSERT INTO pg_temp.sessions VALUES ($1, $2, $3, NULL, now() + interval '1 hour')", [session, account, family]);
        await client.query("INSERT INTO pg_temp.moderator_elevations VALUES ($1, $2, NULL, now() + interval '1 hour')", [family, account]);
        await client.query('INSERT INTO pg_temp.moderators VALUES ($1, NULL)', [account]);
      } catch (e) { refused = e.code; await client.query('ROLLBACK'); await client.query('BEGIN'); }
      let after = null;
      if (refused === null) after = (await client.query('SELECT app_is_moderator() AS v')).rows[0].v;
      return { before, after, refused };
    } finally { await client.query('ROLLBACK'); }
  }

  test('CONTROL, the mechanism: a session that may create the tables IS a moderator while they exist (the owner, who must keep the privilege)', async () => {
    const r = await forge(db);
    assert.deepEqual(r, { before: false, after: true, refused: null },
      'the forged tables no longer work for a session that holds TEMPORARY. If the definers now pin pg_temp LAST (the second layer, see 0411), '
      + 'this is the line to move: TEMPORARY may then be returned to the application roles, and this control should expect `after: false`');
  });

  test('THE ARM: the application role is refused at the first CREATE, and is not a moderator for it', async () => {
    const r = await forge(clients.mokawlon_app);
    assert.deepEqual(r, { before: false, after: null, refused: '42501' });
    // And nothing is left behind: its own session still sees no temporary schema objects of those names.
    await clients.mokawlon_app.query('BEGIN');
    try {
      await clients.mokawlon_app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)", [randomUUID(), randomUUID()]);
      assert.equal((await clients.mokawlon_app.query('SELECT app_is_moderator() AS v')).rows[0].v, false);
    } finally { await clients.mokawlon_app.query('ROLLBACK'); }
  });

  test('the worker and analytics are refused the same way', async () => {
    for (const role of ['mokawlon_worker', 'mokawlon_ro']) {
      const c = clients[role];
      assert.equal(await attempt(c, FORGE[0]), '42501', role);
    }
  });
});

// ======================================================================================================================================
describe('H4 the functions that build a temporary table are definers owned by the owner', () => {
  // `plan_save_structure` was the one such function, and this test's control found it. 0544 dropped it with the payment plan
  // (pathwalk D5b; the owner, 27 Nov 2026: «the payemnt plan remove it»), so none is left, and the rule stands for the next one:
  // a function that builds a temporary table runs as the owner, or the application role cannot run it at all.
  test('by the catalogue: every such body is SECURITY DEFINER and owned by mokawlon_owner (none since 0544)', async () => {
    const PATTERN = 'create\\s+(global\\s+|local\\s+)?temp(orary)?\\s+(table|view|sequence)';
    const { rows } = await db.query(
      `SELECT proname, prosecdef AS definer, pg_get_userbyid(proowner) AS owner FROM pg_proc
        WHERE pronamespace = 'public'::regnamespace AND prosrc ~* $1 ORDER BY 1`, [PATTERN]);
    // CONTROL: the pattern, read by the same operator, finds the body the dropped door had, and passes one that only names a
    // temporary value.
    const { rows: [c] } = await db.query(
      `SELECT $2 ~* $1 AS built, $3 ~* $1 AS named`,
      [PATTERN, 'BEGIN CREATE TEMP TABLE _draft ON COMMIT DROP AS SELECT 1; END', 'BEGIN tmp := temp_value; END']);
    assert.deepEqual(c, { built: true, named: false }, 'CONTROL: the pattern reads a body that builds a temporary table');
    assert.deepEqual(rows.map((r) => r.proname), [], 'a function builds a temporary table again: it must be a definer owned by the owner');
    assert.deepEqual(rows.filter((r) => !r.definer || r.owner !== 'mokawlon_owner'), [],
      'a function that creates a temporary table is not a definer owned by the owner: the application role cannot run it any more');
  });
});
