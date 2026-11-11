// منصة مقاولون — 0403 (A5): a moderator needs no authenticator code, when the owner has said so.
//
// THE OWNER'S DECISION (11 Nov 2026, first-hand: «no password even when the app ships») is accepted; this file holds the
// IMPLEMENTATION to what it says and to nothing more.
//   A1  app_is_moderator() is 0020's body with ONE block appended (0301's method), and keeps its catalogue facts and its grants.
//   A2  the whole question — session x moderator x elevation x switch — asked as the app role, against an oracle written down here.
//   A3  whose sign-in the open branch answers about: the caller's own, and nobody else's.
//   A4  the switch FAILS CLOSED: only an explicit JSON false opens it; with the constraint that stores nothing but booleans taken
//       down for the length of one transaction, every malformed value still reads «the code is required».
//   A5  the two constraints, by name; who may write the row; that a guest cannot read it.
//   A6  the two statements a deploy of the shared test server runs after its migrations, VERBATIM: S1 the switch, S2 the owner's moderators.
//   A7  real doors — a policy and a function — open and close with the switch, and the LIST itself does not move.
//   A8  the sentences docs/SECURITY.md prints for the maintainer are the ones that were run.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(HERE, '..', 'migrations', name), 'utf8');
const SECURITY_MD = join(HERE, '..', '..', '..', 'docs', 'SECURITY.md');

// Built at run time: no number is written down here, and none needs declaring in known-numbers.txt. Each prefix belongs to this file
// alone, so its cleanup cannot reach another file's accounts. The two foreign ones have the SHAPE of a non-Saudi mobile (the owner's
// moderators are not all Saudi) and are nobody's number.
const PREFIXES = { sa: '+9665592', it: '+39300059', eg: '+201000059' };
let seq = 0;
const phone = (kind = 'sa') => `${PREFIXES[kind]}${String(++seq).padStart(5, '0')}`;

const KEY = 'moderator_second_factor';
const SHAPE = 'app_config_moderator_second_factor_shape';
const PRIVATE = 'app_config_moderator_second_factor_private';

let db, app, worker, ro, saved;
const ids = [];

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await worker.connect(); await ro.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  assert.equal((await ro.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_ro');
  // The row as this database had it (a developer may have set it by hand): this file owns the row while it runs and gives it back.
  saved = (await db.query('SELECT value, note, is_public FROM app_config WHERE key = $1', [KEY])).rows[0] ?? null;
  await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
  await cleanup();
});
after(async () => {
  try {
    if (db) {
      await cleanup();
      await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
      if (saved) await db.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, $4)', [KEY, JSON.stringify(saved.value), saved.note, saved.is_public]);
    }
  } finally { await db?.end(); await app?.end(); await worker?.end(); await ro?.end(); }
});

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await inEtl('DELETE FROM accounts WHERE phone LIKE ANY ($1::text[])', [Object.values(PREFIXES).map((p) => `${p}%`)]);
}
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

const mk = async (name, kind = 'sa') => {
  const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(kind), name])).rows[0].id;
  ids.push(id);
  return id;
};
/** One sign-in, in the state asked for. A revoked one is BORN revoked: the trigger that ends elevations fires on UPDATE only. */
const sessionOf = async (account, state) => (await db.query(
  state === 'live'
    ? `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`
    : state === 'revoked'
      ? `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at, revoked_at, revoked_reason)
         VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day', now(), 'logout') RETURNING id, family_id`
      : `INSERT INTO sessions (account_id, family_id, refresh_hash, created_at, expires_at)
         VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() - interval '2 days', now() - interval '1 day') RETURNING id, family_id`,
  [account])).rows[0];
const ELEVATION = {
  live: ["now() - interval '5 minutes'", "now() + interval '1 hour'", 'NULL'],
  revoked: ["now() - interval '5 minutes'", "now() + interval '1 hour'", 'now()'],
  expired: ["now() - interval '3 hours'", "now() - interval '1 hour'", 'NULL'],
};
const elevationOf = (account, session, state) => {
  const [from, to, revoked] = ELEVATION[state];
  return db.query(`INSERT INTO moderator_elevations (account_id, session_id, family_id, elevated_at, expires_at, revoked_at)
                   VALUES ($1, $2, $3, ${from}, ${to}, ${revoked})`, [account, session.id, session.family_id]);
};
/** The switch in the state asked for: no row, or the row with required false / true. */
const setSwitch = async (state) => {
  await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
  if (state === 'absent') return;
  await db.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, false)', [KEY, JSON.stringify({ required: state === 'true' }), 'test']);
};

/** SQL on the app role, signed in as [account] on [session] (either may be left out): the way the API reaches the database. */
const signedIn = async (account, session, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [account ?? '', session ?? '']);
    return await app.query(sql, params);
  } finally { await app.query('ROLLBACK'); }
};
/** The predicate, asked as the app role. The raw value: a NULL is not a false, and a test that coerces it would pass for the wrong reason. */
const asks = async (account, session) => (await signedIn(account, session, 'SELECT app_is_moderator() AS yes')).rows[0].yes;

// ======================================================================================================================
describe('A1 the predicate is its previous body plus one block, and keeps its facts and its grants', () => {
  const installed = async () => (await db.query("SELECT prosrc FROM pg_proc WHERE oid = 'app_is_moderator()'::regprocedure")).rows[0].prosrc;
  const bodyOf = (sql, re, what) => { const m = sql.match(re); assert.ok(m, `${what} was not found in its migration`); return m[1]; };
  /** The text from `from` to the end of `to` (inclusive), which must be there exactly once. */
  const piece = (src, from, to) => {
    assert.equal(src.split(from).length, 2, `the start of the piece is not there exactly once: ${from}`);
    const start = src.indexOf(from), end = src.indexOf(to, start) + to.length;
    assert.ok(end > start + to.length - 1, 'the end of the piece was not found');
    return src.slice(start, end);
  };

  test('the installed text is 0020\'s body followed by the block that names 0403 — nothing else moved', async () => {
    const original = bodyOf(read('0020_identity.sql'),
      /CREATE FUNCTION app_is_moderator\(\) RETURNS boolean\nLANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/, 'app_is_moderator');
    const now = await installed();
    const block = piece(now, '  -- 0403 (A5', '  -- 0403 end\n');
    assert.ok(block.length < 900, 'the appended block was not isolated');
    assert.equal(now.replace(block, ''), original, 'removing the 0403 block does not give back 0020 — the restatement changed something else');
    assert.equal(now, original + block, 'the block is appended at the END: the first question is asked exactly as before');
    assert.ok(block.includes("c.key = 'moderator_second_factor'") && block.includes("'false'::jsonb"), 'the block reads the switch by its key, and only an explicit false');
  });

  test('a STABLE definer with its search_path pinned, no argument, a boolean', async () => {
    const { rows: [p] } = await db.query(`SELECT p.prosecdef, p.provolatile::text AS vol, p.proconfig, p.pronargs, p.proretset, p.prorettype::regtype::text AS ret,
        l.lanname AS lang, pg_get_userbyid(p.proowner) AS owner
      FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = 'app_is_moderator()'::regprocedure`);
    assert.deepEqual(p, { prosecdef: true, vol: 's', proconfig: ['search_path=public'], pronargs: 0, proretset: false, ret: 'boolean', lang: 'sql', owner: 'mokawlon_owner' });
  });

  test('EXECUTE: the owner, the app role and the read-only role — the worker and everyone else not', async () => {
    const grantees = (await db.query(`SELECT coalesce(r.rolname, 'PUBLIC') AS g
        FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a LEFT JOIN pg_roles r ON r.oid = a.grantee
       WHERE p.oid = 'app_is_moderator()'::regprocedure AND a.privilege_type = 'EXECUTE' ORDER BY 1`)).rows.map((r) => r.g);
    assert.deepEqual(grantees, ['mokawlon_app', 'mokawlon_owner', 'mokawlon_ro'], 'a replaced definer loses its grants: they were restated, and PUBLIC is not among them');
    assert.equal((await db.query("SELECT has_function_privilege('mokawlon_worker', 'app_is_moderator()', 'EXECUTE') AS ok")).rows[0].ok, false);
  });
});

// ======================================================================================================================
describe('A2 the whole question, asked as the app role', () => {
  const SESSIONS = ['live', 'revoked', 'expired'], MODS = ['listed', 'revoked', 'absent'], ELEVS = ['live', 'revoked', 'expired', 'absent'], SWITCHES = ['absent', 'false', 'true'];
  const grid = [];
  before(async () => {
    // An elevation belongs to a listed moderator (its foreign key), so «no moderator row» has no elevation to vary.
    for (const session of SESSIONS) for (const mod of MODS) for (const elev of mod === 'absent' ? ['absent'] : ELEVS) {
      const account = await mk(`${session}-${mod}-${elev}`);
      const s = await sessionOf(account, session);
      if (mod !== 'absent') await db.query('INSERT INTO moderators (account_id, revoked_at) VALUES ($1, CASE WHEN $2::boolean THEN now() END)', [account, mod === 'revoked']);
      if (elev !== 'absent') await elevationOf(account, s, elev);
      grid.push({ session, mod, elev, account, sid: s.id });
    }
  });
  /** Written from the OWNER'S sentence, not from the SQL: a live sign-in of a listed moderator who has stepped up, or — when and only when
   *  the switch says false — who has not. Nothing else is a moderator. */
  const expected = ({ session, mod, elev }, sw) => session === 'live' && mod === 'listed' && (elev === 'live' || sw === 'false');

  test('27 sign-ins in every state x 3 states of the switch = 81 answers, each the oracle\'s, each a real boolean', async () => {
    assert.equal(grid.length, 3 * (1 + 2 * 4) , 'the fixture grid is complete');
    const wrong = []; let asked = 0, trues = 0;
    for (const sw of SWITCHES) {
      await setSwitch(sw);
      for (const g of grid) {
        const got = await asks(g.account, g.sid);
        asked++; if (got === true) trues++;
        // typeof first: a NULL reads as false in a policy and as «not a moderator» NOWHERE in `IF NOT app_is_moderator()` — the guard would not fire.
        if (typeof got !== 'boolean' || got !== expected(g, sw)) wrong.push(`switch ${sw}: session ${g.session}, moderator ${g.mod}, elevation ${g.elev} -> ${got} (expected ${expected(g, sw)})`);
      }
    }
    assert.deepEqual(wrong, []);
    assert.equal(asked, 81);
    // The set is not degenerate: 6 yes among 81 — an elevated moderator on a live sign-in under each of the 3 switches, and the 3 listed
    // moderators with no live elevation under switch=false. A table of nothing but «no» would pass a predicate that always says no.
    assert.equal(trues, 6);
  });

  test('with no row, the code is required: exactly what 0020 answered (the default of every database built from the migrations)', async () => {
    await setSwitch('absent');
    const open = grid.find((g) => g.session === 'live' && g.mod === 'listed' && g.elev === 'absent');
    const stepped = grid.find((g) => g.session === 'live' && g.mod === 'listed' && g.elev === 'live');
    assert.equal(await asks(open.account, open.sid), false);
    assert.equal(await asks(stepped.account, stepped.sid), true);
  });
});

// ======================================================================================================================
describe('A3 the open branch answers about the caller\'s own sign-in, and nobody else\'s', () => {
  let a, b, outsider, sa, sb, so;
  before(async () => {
    a = await mk('A'); b = await mk('B'); outsider = await mk('outsider');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [a, b]);
    sa = (await sessionOf(a, 'live')).id; sb = (await sessionOf(b, 'live')).id; so = (await sessionOf(outsider, 'live')).id;
  });

  test('switch open: a listed moderator\'s own live sign-in is a moderator (the control); every other pairing is not', async () => {
    await setSwitch('false');
    assert.equal(await asks(a, sa), true, 'control: the open branch opens at all');
    assert.equal(await asks(b, sb), true);
    assert.equal(await asks(a, sb), false, 'A\'s account on B\'s sign-in');
    assert.equal(await asks(b, sa), false, 'B\'s account on A\'s sign-in');
    assert.equal(await asks(a, so), false, 'a moderator\'s account on an outsider\'s sign-in');
    assert.equal(await asks(outsider, sa), false, 'an outsider\'s account on a moderator\'s sign-in');
    assert.equal(await asks(outsider, so), false, 'an outsider on their own live sign-in: the switch gives nothing to someone who is not listed');
  });

  test('switch open: no account, no sign-in, or ones that do not exist, is not a moderator', async () => {
    await setSwitch('false');
    assert.equal(await asks(a, sa), true, 'control');
    assert.equal(await asks(a, null), false, 'no sign-in');
    assert.equal(await asks(null, sa), false, 'no account');
    assert.equal(await asks(null, null), false, 'nobody');
    assert.equal(await asks(a, randomUUID()), false, 'a sign-in that does not exist');
    assert.equal(await asks(randomUUID(), sa), false, 'an account that does not exist');
  });

  test('switch closed: the same pairings, with the control reversed — the answers above came from the switch', async () => {
    await setSwitch('absent');
    assert.equal(await asks(a, sa), false);
    assert.equal(await asks(b, sb), false);
  });

  test('a moderator taken off the list is not one, with the switch open, on the very sign-in that was (the revocation is read live)', async () => {
    await setSwitch('false');
    assert.equal(await asks(b, sb), true, 'control');
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [b]);
    assert.equal(await asks(b, sb), false);
    await db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = $1', [b]);
    assert.equal(await asks(b, sb), true, 'put back, the same sign-in answers again');
  });

  test('a sign-in that ends ends it: revoked through the door that revokes (an UPDATE), the next question is no', async () => {
    await setSwitch('false');
    const own = await sessionOf(a, 'live');
    assert.equal(await asks(a, own.id), true, 'control');
    await db.query("UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1", [own.id]);
    assert.equal(await asks(a, own.id), false);
  });
});

// ======================================================================================================================
describe('A4 the switch fails closed', () => {
  let g;
  before(async () => {
    const account = await mk('fail-closed'); const s = await sessionOf(account, 'live');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [account]);
    g = { account, sid: s.id };
  });
  const MALFORMED = [
    ['no required key', '{}'], ['the key in another case', '{"Required": false}'], ['false one level down', '{"nested": {"required": false}}'],
    ['the string "false"', '{"required": "false"}'], ['the string "no"', '{"required": "no"}'], ['a null', '{"required": null}'], ['a zero', '{"required": 0}'],
    ['an array holding false', '{"required": [false]}'], ['an empty object', '{"required": {}}'], ['true', '{"required": true}'],
  ];
  const OPEN = [['false', '{"required": false}'], ['false beside other keys', '{"required": false, "note": "x"}']];

  test('every malformed value reads «the code is required» even with the constraint that refuses to store it taken down for one transaction', async () => {
    const read = {};
    await db.query('BEGIN');
    try {
      await db.query(`ALTER TABLE app_config DROP CONSTRAINT ${SHAPE}`);
      for (const [label, json] of [...MALFORMED, ...OPEN]) {
        await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
        await db.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, false)', [KEY, json, 'test']);
        // On the owner connection, which the predicate believes about the GUCs as it believes the app role: the definer reads the table as
        // its owner whoever asks, and a second connection would wait on the lock this transaction holds.
        await db.query("SELECT set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)", [g.account, g.sid]);
        read[label] = (await db.query('SELECT app_is_moderator() AS yes')).rows[0].yes;
      }
    } finally { await db.query('ROLLBACK'); }
    assert.deepEqual(Object.fromEntries(MALFORMED.map(([label]) => [label, read[label]])), Object.fromEntries(MALFORMED.map(([label]) => [label, false])),
      'a value that is not an explicit JSON false must not open the gate');
    assert.deepEqual(Object.fromEntries(OPEN.map(([label]) => [label, read[label]])), Object.fromEntries(OPEN.map(([label]) => [label, true])),
      'control: the explicit false opens it, so the falses above are the reading and not a dead predicate');
    const back = (await db.query('SELECT conname FROM pg_constraint WHERE conrelid = \'app_config\'::regclass AND conname = ANY ($1) ORDER BY 1', [[SHAPE, PRIVATE]])).rows.map((r) => r.conname);
    assert.deepEqual(back, [PRIVATE, SHAPE], 'the rollback put the constraint back');
  });

  test('no row at all is «required», and so is a row that says true', async () => {
    await setSwitch('absent');
    assert.equal(await asks(g.account, g.sid), false);
    await setSwitch('true');
    assert.equal(await asks(g.account, g.sid), false);
    await setSwitch('false');
    assert.equal(await asks(g.account, g.sid), true, 'control');
  });
});

// ======================================================================================================================
describe('A5 the constraints, the writers and the readers of the row', () => {
  const put = (value, isPublic = false, key = KEY) => db.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, $4)', [key, value, 'test', isPublic]);
  before(async () => { await setSwitch('absent'); });

  test('a value that is not a boolean under «required» is refused, by the shape constraint', async () => {
    for (const value of ['{}', '{"Required": false}', '{"required": "false"}', '{"required": "true"}', '{"required": null}', '{"required": 0}', '{"required": [true]}', '{"required": {}}']) {
      const refused = await refusalOf(() => put(value));
      assert.deepEqual(refused, { code: '23514', constraint: SHAPE }, `stored: ${value}`);
    }
    assert.equal((await db.query('SELECT count(*)::int AS n FROM app_config WHERE key = $1', [KEY])).rows[0].n, 0, 'nothing was stored');
  });

  test('a boolean is stored, either way (the control for the refusals above)', async () => {
    for (const value of ['{"required": true}', '{"required": false}', '{"required": false, "note": "x"}']) {
      await put(value); await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
    }
  });

  test('a PUBLIC row is refused, by the private constraint — and so is the column\'s own default, which is public', async () => {
    assert.deepEqual(await refusalOf(() => put('{"required": false}', true)), { code: '23514', constraint: PRIVATE });
    assert.deepEqual(await refusalOf(() => db.query('INSERT INTO app_config (key, value) VALUES ($1, $2::jsonb)', [KEY, '{"required": false}'])), { code: '23514', constraint: PRIVATE },
      'an INSERT that leaves is_public out is public: the statement the deploy runs names it');
  });

  test('the same two refusals on an UPDATE of a row that is there', async () => {
    await put('{"required": false}');
    assert.deepEqual(await refusalOf(() => db.query("UPDATE app_config SET value = '{\"required\": \"false\"}' WHERE key = $1", [KEY])), { code: '23514', constraint: SHAPE });
    assert.deepEqual(await refusalOf(() => db.query('UPDATE app_config SET is_public = true WHERE key = $1', [KEY])), { code: '23514', constraint: PRIVATE });
    await db.query("UPDATE app_config SET value = '{\"required\": true}' WHERE key = $1", [KEY]);   // control: a boolean still goes in
    await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
  });

  test('every other key is left alone: the constraints name one key', async () => {
    await put('{"required": "false"}', true, 'mk0403probe');
    await db.query("DELETE FROM app_config WHERE key = 'mk0403probe'");
  });

  test('the app role, the worker and the read-only role cannot write the row; the app role and the read-only role can read it', async () => {
    const { rows } = await db.query(`SELECT r.rolname,
        has_table_privilege(r.rolname, 'app_config', 'SELECT') AS s, has_table_privilege(r.rolname, 'app_config', 'INSERT') AS i,
        has_table_privilege(r.rolname, 'app_config', 'UPDATE') AS u, has_table_privilege(r.rolname, 'app_config', 'DELETE') AS d
      FROM pg_roles r WHERE r.rolname IN ('mokawlon_app', 'mokawlon_worker', 'mokawlon_ro') ORDER BY 1`);
    assert.deepEqual(rows, [
      { rolname: 'mokawlon_app', s: true, i: false, u: false, d: false },
      { rolname: 'mokawlon_ro', s: true, i: false, u: false, d: false },
      { rolname: 'mokawlon_worker', s: false, i: false, u: false, d: false },
    ]);
    await put('{"required": false}');
    assert.equal((await refusalOf(() => app.query("UPDATE app_config SET value = '{\"required\": true}' WHERE key = $1", [KEY]))).code, '42501', 'the API cannot turn the code back on, or off');
    assert.equal((await refusalOf(() => app.query('DELETE FROM app_config WHERE key = $1', [KEY]))).code, '42501');
    assert.equal((await refusalOf(() => worker.query('SELECT 1 FROM app_config'))).code, '42501');
    // the API's boot line reads it as the app role, with no grant of its own
    assert.deepEqual((await app.query('SELECT value FROM app_config WHERE key = $1', [KEY])).rows, [{ value: { required: false } }]);
    await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
  });

  test('a guest cannot read it: app_config_public lists public rows only, and this one is never public', async () => {
    // The control is a public row of this test's own: earlier files in the full suite may have emptied app_config of the rows a fresh database has.
    await db.query("DELETE FROM app_config WHERE key = 'mk0403public'");
    await put('{"required": false}');
    await put('{}', true, 'mk0403public');
    try {
      const keys = (await app.query('SELECT key FROM app_config_public ORDER BY key')).rows.map((r) => r.key);
      assert.ok(keys.includes('mk0403public'), 'control: the view lists a public row');
      assert.ok(!keys.includes(KEY));
      assert.deepEqual((await ro.query('SELECT key FROM app_config_public WHERE key = $1', [KEY])).rows, []);
    } finally { await db.query("DELETE FROM app_config WHERE key = ANY ($1)", [[KEY, 'mk0403public']]); }
  });
});

// ======================================================================================================================
// What a deploy of the shared test server runs after its migrations (backend/staging/after-migrate.sql, through `box hook`: psql -1, as the
// owner role, on every deploy). The PUSH START of this migration carries these two statements to release word for word; they are run
// here word for word. No number is in either: S2 reads a list the BOX supplies as a startup option from its own .env.
const S1 = `INSERT INTO app_config (key, value, note, is_public)
VALUES ('moderator_second_factor', '{"required": false}'::jsonb,
        'Owner decision, 11 Nov 2026: moderators open the admin pages with no code, test server and shipped app. Delete this row to require the code again.', false)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, note = EXCLUDED.note, is_public = false;
SELECT key, value, is_public FROM app_config WHERE key = 'moderator_second_factor';`;

const S2 = `INSERT INTO moderators (account_id, note)
SELECT a.id, 'named by the owner, 11 Nov 2026, for the shared test server'
  FROM accounts a
 WHERE a.phone IN (SELECT btrim(p) FROM unnest(string_to_array(coalesce(current_setting('mokawlon.moderator_phones', true), ''), ',')) AS p)
ON CONFLICT (account_id) DO NOTHING;
SELECT count(*)::int AS listed FROM moderators WHERE revoked_at IS NULL;`;

describe('A6 the statements the shared server runs after its migrations, verbatim', () => {
  /** One run the way `box hook` makes one: its own session, the list handed in as a STARTUP OPTION (PGOPTIONS), one transaction. */
  const hook = async (sql, list) => {
    const c = new pg.Client({ connectionString: OWNER_URL, ...(list === undefined ? {} : { options: `-c mokawlon.moderator_phones=${list}` }) });
    await c.connect();
    try { await c.query('BEGIN'); const r = await c.query(sql); await c.query('COMMIT'); return r; }
    catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
    finally { await c.end(); }
  };
  const row = async () => (await db.query('SELECT value, note, is_public FROM app_config WHERE key = $1', [KEY])).rows;

  test('S1 sets the switch: required false, private, the note a person can read; the SELECT shows it in the deploy log', async () => {
    await setSwitch('absent');
    const [, shown] = await hook(S1);
    assert.deepEqual(shown.rows, [{ key: KEY, value: { required: false }, is_public: false }]);
    const [r] = await row();
    assert.equal(r.is_public, false);
    assert.ok(r.note.length <= 300 && r.note.includes('Delete this row to require the code again'));
  });

  test('S1 is idempotent, and it overwrites a row an operator got wrong', async () => {
    await hook(S1); await hook(S1);
    assert.equal((await row()).length, 1);
    await db.query("UPDATE app_config SET value = '{\"required\": true}', note = 'by hand' WHERE key = $1", [KEY]);
    await hook(S1);
    assert.deepEqual((await row())[0].value, { required: false });
    assert.notEqual((await row())[0].note, 'by hand');
  });

  test('S1 opens the gate for a listed moderator and not for a stranger; DELETE (the remedy printed for the maintainer) closes it', async () => {
    const m = await mk('listed by hand'); const stranger = await mk('stranger');
    const [sm, ss] = [(await sessionOf(m, 'live')).id, (await sessionOf(stranger, 'live')).id];
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [m]);
    await setSwitch('absent');
    assert.equal(await asks(m, sm), false, 'before S1');
    await hook(S1);
    assert.equal(await asks(m, sm), true, 'after S1');
    assert.equal(await asks(stranger, ss), false, 'S1 opens nothing for someone who is not listed');
    await db.query("DELETE FROM app_config WHERE key = 'moderator_second_factor'");
    assert.equal(await asks(m, sm), false, 'after the remedy');
  });

  test('S2 with no list handed in (the setting does not exist) lists nobody and is not an error — on a session where it was never set', async () => {
    const before = (await db.query('SELECT count(*)::int AS n FROM moderators')).rows[0].n;
    const [, shown] = await hook(S2);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM moderators')).rows[0].n, before);
    assert.equal(typeof shown.rows[0].listed, 'number');
    await hook(S2, '');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM moderators')).rows[0].n, before, 'an empty list lists nobody either');
  });

  test('S2 lists the accounts that exist and names nobody else, Saudi or not; a second run changes nothing', async () => {
    const sa = await mk('S2 saudi'), it = await mk('S2 italian', 'it'), eg = await mk('S2 egyptian', 'eg'), other = await mk('S2 not named');
    const phones = Object.fromEntries((await db.query('SELECT id, phone FROM accounts WHERE id = ANY ($1)', [[sa, it, eg, other]])).rows.map((r) => [r.id, r.phone]));
    const nobody = `${PREFIXES.sa}99999`;   // a number no account has: named, and not an account — it lists nothing and breaks nothing
    const list = [phones[sa], phones[it], phones[eg], nobody].join(',');
    const count = async (live) => (await db.query(`SELECT count(*)::int AS n FROM moderators ${live ? 'WHERE revoked_at IS NULL' : ''}`)).rows[0].n;
    const [before, liveBefore] = [await count(false), await count(true)];
    const [, shown] = await hook(S2, list);
    const listed = (await db.query('SELECT account_id, note, added_by, revoked_at, totp_secret_enc FROM moderators WHERE account_id = ANY ($1) ORDER BY account_id', [[sa, it, eg, other]])).rows;
    assert.deepEqual(listed.map((r) => r.account_id).sort(), [sa, it, eg].sort(), 'the three named accounts, and not the fourth');
    assert.ok(listed.every((r) => r.revoked_at === null && r.totp_secret_enc === null && r.note.includes('11 Nov 2026')), 'listed live, no secret: the code is not asked for while the switch is open');
    assert.equal(await count(false), before + 3);
    assert.equal(shown.rows[0].listed, liveBefore + 3, 'the deploy log shows how many are listed (live ones: a revoked moderator is not counted)');
    const stamp = (await db.query('SELECT account_id, added_at FROM moderators WHERE account_id = ANY ($1) ORDER BY account_id', [[sa, it, eg]])).rows;
    await hook(S2, list);
    assert.deepEqual((await db.query('SELECT account_id, added_at FROM moderators WHERE account_id = ANY ($1) ORDER BY account_id', [[sa, it, eg]])).rows, stamp, 'a second run touches nothing');
  });

  test('S2 never puts a revoked moderator back, and matches the stored number exactly (spaces around a number are trimmed, nothing else)', async () => {
    const x = await mk('S2 revoked'), y = await mk('S2 spaced'), z = await mk('S2 no plus');
    const ph = Object.fromEntries((await db.query('SELECT id, phone FROM accounts WHERE id = ANY ($1)', [[x, y, z]])).rows.map((r) => [r.id, r.phone]));
    await hook(S2, ph[x]);
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [x]);
    await hook(S2, ph[x]);
    assert.notEqual((await db.query('SELECT revoked_at FROM moderators WHERE account_id = $1', [x])).rows[0].revoked_at, null, 'the owner\'s revocation outlives the next deploy');
    // a list with spaces cannot reach the server as a startup option (it fails loudly at connect), so this one is set on the session
    const c = new pg.Client({ connectionString: OWNER_URL }); await c.connect();
    try { await c.query("SELECT set_config('mokawlon.moderator_phones', $1, false)", [` ${ph[y]} , ${ph[z].slice(1)}, ,`]); await c.query(S2); } finally { await c.end(); }
    assert.equal((await db.query('SELECT count(*)::int AS n FROM moderators WHERE account_id = $1', [y])).rows[0].n, 1, 'padded by spaces: listed');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM moderators WHERE account_id = $1', [z])).rows[0].n, 0, 'without its plus: not the stored number, not listed');
  });

  test('S1 and S2 together: a named account that has signed in is a moderator with no code, and the one not named is not', async () => {
    const named = await mk('together named', 'it'), notNamed = await mk('together not named');
    const [sn, sx] = [(await sessionOf(named, 'live')).id, (await sessionOf(notNamed, 'live')).id];
    const named_phone = (await db.query('SELECT phone FROM accounts WHERE id = $1', [named])).rows[0].phone;
    await setSwitch('absent');
    await hook(S2, named_phone);
    assert.equal(await asks(named, sn), false, 'listed, the switch not set: the code is still required');
    await hook(S1);
    assert.equal(await asks(named, sn), true);
    assert.equal(await asks(notNamed, sx), false);
  });
});

// ======================================================================================================================
describe('A7 real doors open and close with the switch, and the list does not move', () => {
  let mod, outsider, sm, so, reporter, reported, report;
  before(async () => {
    mod = await mk('door moderator'); outsider = await mk('door outsider'); reporter = await mk('reporter'); reported = await mk('reported');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    sm = (await sessionOf(mod, 'live')).id; so = (await sessionOf(outsider, 'live')).id;
    report = (await inEtl(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'مشي') RETURNING id`, [reporter, reported])).rows[0].id;
  });
  const seesReport = async (who, session) => (await signedIn(who, session, 'SELECT count(*)::int AS n FROM reports WHERE id = $1', [report])).rows[0].n;
  const opensPapers = async (who, session) => refusalOf(() => signedIn(who, session, 'SELECT verification_document_open($1, 1) AS k', [randomUUID()]));

  test('the report queue (a policy: reports_triage) is empty to a listed moderator who has not stepped up, and full once the switch is open', async () => {
    await setSwitch('absent');
    assert.equal(await seesReport(mod, sm), 0, 'closed');
    await setSwitch('true');
    assert.equal(await seesReport(mod, sm), 0, 'a row that says true is closed too');
    await setSwitch('false');
    assert.equal(await seesReport(mod, sm), 1, 'open');
    assert.equal(await seesReport(outsider, so), 0, 'open, and still nothing for someone who is not listed');
  });

  test('a contractor\'s papers (a function: verification_document_open) are refused to the same moderator while closed, and asked about once open', async () => {
    await setSwitch('absent');
    assert.deepEqual(await opensPapers(mod, sm), { code: '42501', constraint: 'moderator_elevated' }, 'closed');
    await setSwitch('false');
    assert.deepEqual(await opensPapers(mod, sm), { code: null, constraint: null }, 'open: the question is answered (there is no such paper: NULL)');
    assert.deepEqual(await opensPapers(outsider, so), { code: '42501', constraint: 'moderator_elevated' }, 'open, and still refused to someone who is not listed');
  });

  test('the LIST is not the switch: app_is_listed_moderator() answers the same with the switch absent and open', async () => {
    const listed = async (who, session) => (await signedIn(who, session, 'SELECT app_is_listed_moderator() AS yes')).rows[0].yes;
    for (const sw of ['absent', 'false']) {
      await setSwitch(sw);
      assert.equal(await listed(mod, sm), true, `moderator, switch ${sw}`);
      assert.equal(await listed(outsider, so), false, `outsider, switch ${sw}`);
    }
  });
});

// ======================================================================================================================
describe('A8 the sentences the maintainer is shown are the ones that were run', () => {
  const REMEDY_OFF = "DELETE FROM app_config WHERE key = 'moderator_second_factor';";
  const REMEDY_LIST = "INSERT INTO moderators (account_id) SELECT id FROM accounts WHERE phone = '<number>';";
  const doc = readFileSync(SECURITY_MD, 'utf8');

  test('docs/SECURITY.md prints the remedy that turns the code back on, and the line that lists a moderator', () => {
    assert.equal(doc.split(REMEDY_OFF).length, 2, 'the remedy is printed exactly once');
    assert.equal(doc.split(REMEDY_LIST).length, 2, 'the listing line is printed exactly once');
    assert.ok(doc.includes('holds the whole moderation panel'), 'the consequence the owner was told is written where the decision is');
    assert.ok(doc.includes('MODERATOR_PHONES'), 'the box\'s own way of listing the named moderators is written down');
  });

  test('both, run as printed (the number filled in): the listing lists, the remedy closes', async () => {
    const m = await mk('printed remedy'); const s = (await sessionOf(m, 'live')).id;
    const number = (await db.query('SELECT phone FROM accounts WHERE id = $1', [m])).rows[0].phone;
    await setSwitch('false');
    assert.equal(await asks(m, s), false, 'not listed yet');
    await db.query(REMEDY_LIST.replace('<number>', number));
    assert.equal(await asks(m, s), true, 'listed, switch open');
    await db.query(REMEDY_OFF);
    assert.equal(await asks(m, s), false, 'the code is required again');
  });
});
