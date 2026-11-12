// منصة مقاولون — 0405 (A5b): a listed moderator's replayed refresh token is reuse, while the owner's switch is open.
//
// THE FINDING (gen4's review of A5, F1, which they RAN): session_rotate forgives a refresh token that has just been replaced, inside
// thirty seconds, by minting a SIBLING — except where the sibling would be a moderator, and it asked that only of a live ELEVATION.
// With the switch open (0403) a listed moderator is a moderator with none, so the replay of a moderator's token was forgiven and the
// alarm a thief's replay sets off was gone for the very accounts it was built for. This file holds the fix to what that sentence says
// and to nothing more.
//   A1  the installed text is 0020's body with ONE block (0301's method); the catalogue facts and the grants are as 0020 left them.
//   A2  the replay in every state — account x elevation x switch — against an oracle written from the sentence, and the property
//       asked of the REAL predicate: a family whose head is a moderator is never forgiven, and a forgiven sibling is never one.
//   A3  fail-closed: every malformed value of the switch leaves the grace as it was, with the constraint that refuses to store it taken
//       down for one transaction; only an explicit false takes it away.
//   A4  what stays: the CURRENT token rotates, again and again, for a listed moderator on an open switch; an ended or lapsed sign-in
//       answers as before; a replay of a person who is not listed is still forgiven.
//   A5  the sentences the maintainer is shown (docs/SECURITY.md, backend/db/README.md) say it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const HERE = dirname(fileURLToPath(import.meta.url));
const read = (name) => readFileSync(join(HERE, '..', 'migrations', name), 'utf8');
const SECURITY_MD = join(HERE, '..', '..', '..', 'docs', 'SECURITY.md');
const DB_README = join(HERE, '..', 'README.md');

// Built at run time, so no number is written down here. The prefix belongs to this file alone, so its cleanup reaches nobody else's accounts.
const PREFIX = '+9665584';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

const KEY = 'moderator_second_factor';
const SHAPE = 'app_config_moderator_second_factor_shape';
const ROTATE = "session_rotate(bytea, bytea, integer, text, inet)";

let db, app, saved, decoy;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  // The row as this database had it (a developer may have set it by hand): this file owns the row while it runs and gives it back.
  saved = (await db.query('SELECT value, note, is_public FROM app_config WHERE key = $1', [KEY])).rows[0] ?? null;
  await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
  await cleanup();
  // A listed moderator who is in NO cell below: whoever the oracle calls «not listed» is judged while a listed moderator exists, so a
  // question that forgets WHOSE token it is asking about (any live row in `moderators`) cannot pass.
  decoy = await mk('the listed bystander');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [decoy]);
});
after(async () => {
  try {
    if (db) {
      await cleanup();
      await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
      if (saved) await db.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, $4)', [KEY, JSON.stringify(saved.value), saved.note, saved.is_public]);
    }
  } finally { await db?.end(); await app?.end(); }
});

async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone LIKE $1', [`${PREFIX}%`]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

const mk = async (name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
const token = () => randomBytes(32);   // the API hashes a refresh token before SQL ever sees it: what the database holds, and is asked about, is the hash.
/** A family's first row, with a refresh hash this test knows. A lapsed one is BORN lapsed: the table refuses an expiry before the creation. */
const startFamily = async (account, lapsed = false) => {
  const t0 = token();
  const s = (await db.query(lapsed
    ? `INSERT INTO sessions (account_id, family_id, refresh_hash, created_at, expires_at)
       VALUES ($1, gen_random_uuid(), $2, now() - interval '2 days', now() - interval '1 day') RETURNING id, family_id`
    : `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), $2, now() + interval '30 days') RETURNING id, family_id`, [account, t0])).rows[0];
  return { t0, ...s };
};
/** session_rotate as the API calls it (core/src/auth.ts): the app role, five arguments, no sign-in, committed. */
const rotate = async (presented, next) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','anon',true)");
    const r = (await app.query('SELECT * FROM session_rotate($1, $2, $3, $4, $5::inet)', [presented, next, null, null, null])).rows[0];
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const ELEVATION = {
  live: ["now() - interval '5 minutes'", "now() + interval '1 hour'", 'NULL'],
  revoked: ["now() - interval '5 minutes'", "now() + interval '1 hour'", 'now()'],
  expired: ["now() - interval '3 hours'", "now() - interval '1 hour'", 'NULL'],
};
const elevate = (account, family, state) => {
  const [from, to, revoked] = ELEVATION[state];
  return db.query(`INSERT INTO moderator_elevations (account_id, session_id, family_id, elevated_at, expires_at, revoked_at)
                   VALUES ($1, $2, $3, ${from}, ${to}, ${revoked})`, [account, family.id, family.family_id]);
};
/** The switch in the state asked for: no row, or the row with required false / true. */
const setSwitch = async (state) => {
  await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
  if (state === 'absent') return;
  await db.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, false)', [KEY, JSON.stringify({ required: state === 'true' }), 'test']);
};
/** The REAL predicate, asked as the app role on a given sign-in — the raw value, so a NULL is not mistaken for a false. */
const asks = async (account, session) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [account, session]);
    return (await app.query('SELECT app_is_moderator() AS yes')).rows[0].yes;
  } finally { await app.query('ROLLBACK'); }
};
const familyRows = async (family) => (await db.query('SELECT id, revoked_at, revoked_reason, replaced_by, rotated_from FROM sessions WHERE family_id = $1', [family])).rows;

// ======================================================================================================================
describe('A1 the function is its previous text plus one block, and keeps its facts and its grants', () => {
  const installed = async () => (await db.query(`SELECT prosrc FROM pg_proc WHERE oid = '${ROTATE}'::regprocedure`)).rows[0].prosrc;
  const piece = (src, from, to) => {
    assert.equal(src.split(from).length, 2, `the start of the piece is not there exactly once: ${from}`);
    const start = src.indexOf(from), end = src.indexOf(to, start) + to.length;
    assert.ok(end > start + to.length - 1, 'the end of the piece was not found');
    return src.slice(start, end);
  };

  test('the installed text is 0020\'s body with the block that names 0405 inserted — nothing else moved', async () => {
    const m = read('0020_identity.sql').match(/CREATE FUNCTION session_rotate\(p_presented bytea, p_next bytea,\n\s+p_app_build int DEFAULT NULL,\n\s+p_user_agent text DEFAULT NULL,\n\s+p_ip inet DEFAULT NULL\)\nRETURNS TABLE \(outcome text, session_id uuid, account_id uuid, valid_until timestamptz\)\nLANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/);
    assert.ok(m, 'session_rotate was not found in 0020, as written');
    const original = m[1];
    const now = await installed();
    const block = piece(now, '\n       /* 0405 (A5b', '/* 0405 end */');
    assert.ok(block.length < 800, 'the inserted block was not isolated');
    assert.equal(now.replace(block, ''), original, 'removing the 0405 block does not give back 0020 — the restatement changed something else');
    // WHERE it sits matters as much as what it says: inside the one condition that decides «forgive or revoke», as one more OR.
    assert.ok(now.includes(`AND e.expires_at > now())${block} THEN`), 'the block is the last OR of the condition that turns a replay into reuse');
    assert.ok(block.includes("c.key = 'moderator_second_factor'") && block.includes("'false'::jsonb"), 'the block reads the switch by its key, and only an explicit false');
    assert.ok(block.includes('COALESCE((SELECT'), 'an absent row reads false by an explicit COALESCE — an IF happens to treat a NULL as false too, so no behaviour can tell the two apart; this is the pin');
    assert.ok(block.includes('public.app_config') && block.includes('public.moderators'), 'the names in the block are schema-qualified (the function pins search_path = public without pg_temp)');
    assert.ok(block.includes('m.account_id = parent.account_id') && block.includes('m.revoked_at IS NULL'), 'it asks about the presented token\'s OWN account, and a listed one that is not revoked');
  });

  test('a definer with its search_path pinned, five arguments, a table of four — as 0020 made it', async () => {
    const { rows: [p] } = await db.query(`SELECT p.prosecdef, p.provolatile::text AS vol, p.proconfig, p.pronargs, p.proretset, p.proleakproof,
        pg_get_function_result(p.oid) AS result, l.lanname AS lang, pg_get_userbyid(p.proowner) AS owner
      FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = '${ROTATE}'::regprocedure`);
    assert.deepEqual(p, {
      prosecdef: true, vol: 'v', proconfig: ['search_path=public'], pronargs: 5, proretset: true, proleakproof: false,
      result: 'TABLE(outcome text, session_id uuid, account_id uuid, valid_until timestamp with time zone)', lang: 'plpgsql', owner: 'mokawlon_owner',
    });
  });

  test('EXECUTE: the owner and the app role — the worker, the read-only role and everyone else not', async () => {
    const grantees = (await db.query(`SELECT coalesce(r.rolname, 'PUBLIC') AS g
        FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a LEFT JOIN pg_roles r ON r.oid = a.grantee
       WHERE p.oid = '${ROTATE}'::regprocedure AND a.privilege_type = 'EXECUTE' ORDER BY 1`)).rows.map((r) => r.g);
    assert.deepEqual(grantees, ['mokawlon_app', 'mokawlon_owner'], 'a replaced definer loses its grants: they were restated, and PUBLIC is not among them');
    for (const role of ['mokawlon_worker', 'mokawlon_ro']) {
      assert.equal((await db.query(`SELECT has_function_privilege('${role}', '${ROTATE}', 'EXECUTE') AS ok`)).rows[0].ok, false, role);
    }
  });
});

// ======================================================================================================================
describe('A2 the replay, in every state', () => {
  const ACCOUNTS = ['plain', 'listed', 'revoked'], ELEVATIONS = ['none', 'live', 'revoked', 'expired'], SWITCHES = ['absent', 'true', 'false'];
  /** Written from the SENTENCE, not from the SQL: a replay is forgiven (a sibling) unless the sibling would be a moderator — the family
   *  holds a live elevation (0020's rule, unchanged), or the code is off and this account is listed and not revoked (0405). */
  const forgiven = (account, elevation, sw) => !(elevation === 'live' || (sw === 'false' && account === 'listed'));
  const cells = [];
  for (const account of ACCOUNTS) for (const elevation of account === 'plain' ? ['none'] : ELEVATIONS) for (const sw of SWITCHES) cells.push({ account, elevation, sw });

  async function play({ account, elevation, sw }) {
    await setSwitch(sw);
    const who = await mk(`${account}-${elevation}-${sw}`);
    const f = await startFamily(who);
    if (account !== 'plain') await db.query('INSERT INTO moderators (account_id, revoked_at) VALUES ($1, CASE WHEN $2::boolean THEN now() END)', [who, account === 'revoked']);
    const t1 = token(), t2 = token();
    const first = await rotate(f.t0, t1);
    assert.equal(first.outcome, 'rotated', 'the first rotation of a token is not a replay');
    if (elevation !== 'none') await elevate(who, f, elevation);
    const head = first.session_id;
    const headIsModerator = await asks(who, head);
    const replay = await rotate(f.t0, t2);                 // the SAME token again, a moment later: a replay
    return { who, f, head, headIsModerator, replay, rows: await familyRows(f.family_id) };
  }

  test('27 states: the replay is forgiven or it is reuse, each as the sentence says, and the set is not degenerate', async () => {
    assert.equal(cells.length, 1 * 1 * 3 + 2 * 4 * 3, 'the grid is complete');
    const wrong = []; let reuse = 0, sibling = 0;
    for (const cell of cells) {
      const r = await play(cell);
      const want = forgiven(cell.account, cell.elevation, cell.sw) ? 'rotated' : 'reuse';
      if (r.replay.outcome === 'reuse') reuse++; else if (r.replay.outcome === 'rotated') sibling++;
      if (r.replay.outcome !== want) wrong.push(`${cell.account}, elevation ${cell.elevation}, switch ${cell.sw}: ${r.replay.outcome} (expected ${want})`);
    }
    assert.deepEqual(wrong, []);
    // Predicted by hand: reuse where the family holds a live elevation (2 accounts x 3 switches) and where the code is off for a listed
    // moderator with no live elevation (3 elevation states x 1 switch); everything else, 21, is a sibling. A table of nothing but «reuse» or of nothing
    // but «rotated» would pass a function that always refuses or always forgives.
    assert.equal(reuse, 2 * 3 + 3);
    assert.equal(sibling, cells.length - reuse);
  });

  test('reuse is the whole alarm: every live row of the family is revoked as «reuse», and the account comes back to be told', async () => {
    const r = await play({ account: 'listed', elevation: 'none', sw: 'false' });
    assert.equal(r.replay.outcome, 'reuse');
    assert.equal(r.replay.account_id, r.who, 'the API tells the account whose token was replayed');
    assert.equal(r.rows.filter((x) => x.revoked_at === null).length, 0, 'a live row of the family survived the alarm');
    assert.ok(r.rows.some((x) => x.id === r.head && x.revoked_reason === 'reuse'), 'the row the honest holder has is revoked, as «reuse»');
  });

  test('THE PROPERTY, asked of the real predicate: a family whose head is a moderator is never forgiven, and a forgiven sibling is never one', async () => {
    let moderators = 0, forgivenCells = 0;
    for (const cell of cells) {
      const r = await play(cell);
      if (r.headIsModerator === true) {
        moderators++;
        assert.equal(r.replay.outcome, 'reuse', `${JSON.stringify(cell)}: a moderator's replayed token was forgiven`);
      }
      if (r.replay.outcome === 'rotated') {
        forgivenCells++;
        // The sibling is the second successor of the token that was replayed (a replaced row is not revoked, so «live» would count it too).
        const siblings = r.rows.filter((x) => x.rotated_from === r.f.id && x.id !== r.head);
        assert.equal(siblings.length, 1, `${JSON.stringify(cell)}: a forgiven replay mints exactly one sibling`);
        assert.equal(siblings[0].revoked_at, null, `${JSON.stringify(cell)}: and it is live`);
        assert.equal(await asks(r.who, siblings[0].id), false, `${JSON.stringify(cell)}: the sibling a forgiven replay minted is a moderator`);
      }
    }
    // Not vacuous: the predicate said yes for the elevated and for the listed-on-an-open-switch (live elevation x 3 switches, plus the
    // 3 listed accounts with no live elevation under switch=false = 6), and the forgiven set is the other 18 of the 27.
    assert.equal(moderators, 6);
    assert.equal(forgivenCells, cells.length - 9);
  });
});

// ======================================================================================================================
describe('A3 the switch fails closed here as it does in the predicate', () => {
  const MALFORMED = [
    ['no required key', '{}'], ['the key in another case', '{"Required": false}'], ['false one level down', '{"nested": {"required": false}}'],
    ['the string "false"', '{"required": "false"}'], ['a null', '{"required": null}'], ['a zero', '{"required": 0}'],
    ['an array holding false', '{"required": [false]}'], ['an empty object', '{"required": {}}'], ['true', '{"required": true}'],
  ];
  const OPEN = [['false', '{"required": false}'], ['false beside other keys', '{"required": false, "note": "x"}']];

  test('only an explicit JSON false takes the grace away — every malformed value leaves it, with the shape constraint taken down for one transaction', async () => {
    const outcome = {};
    await db.query('BEGIN');
    try {
      await db.query(`ALTER TABLE app_config DROP CONSTRAINT ${SHAPE}`);
      for (const [label, json] of [...MALFORMED, ...OPEN]) {
        await db.query('DELETE FROM app_config WHERE key = $1', [KEY]);
        await db.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, false)', [KEY, json, 'test']);
        // On the owner connection, inside this transaction: the function is a definer and reads the table as its owner whoever calls it, and a
        // second connection would neither see these rows nor get past the lock the ALTER holds.
        const who = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), label])).rows[0].id;
        await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [who]);
        const t0 = token(), t1 = token(), t2 = token();
        await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), $2, now() + interval '30 days')`, [who, t0]);
        const first = (await db.query('SELECT * FROM session_rotate($1, $2, NULL, NULL, NULL)', [t0, t1])).rows[0].outcome;
        const replay = (await db.query('SELECT * FROM session_rotate($1, $2, NULL, NULL, NULL)', [t0, t2])).rows[0].outcome;
        outcome[label] = `${first}/${replay}`;
      }
    } finally { await db.query('ROLLBACK'); }
    assert.deepEqual(Object.fromEntries(MALFORMED.map(([label]) => [label, outcome[label]])), Object.fromEntries(MALFORMED.map(([label]) => [label, 'rotated/rotated'])),
      'a value that is not an explicit JSON false must leave the grace as it was');
    assert.deepEqual(Object.fromEntries(OPEN.map(([label]) => [label, outcome[label]])), Object.fromEntries(OPEN.map(([label]) => [label, 'rotated/reuse'])),
      'control: the explicit false takes it away, so the forgiven replays above are the reading and not a dead branch');
    const back = (await db.query('SELECT conname FROM pg_constraint WHERE conrelid = \'app_config\'::regclass AND conname = $1', [SHAPE])).rows.map((r) => r.conname);
    assert.deepEqual(back, [SHAPE], 'the rollback put the constraint back');
  });

  test('no row at all is the old grace, and so is a row that says true; the same account on false is the alarm (the control)', async () => {
    const outcomeFor = async (sw) => (await play(sw)).replay.outcome;
    async function play(sw) {
      await setSwitch(sw);
      const who = await mk(`closed-${sw}`);
      await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [who]);
      const f = await startFamily(who);
      await rotate(f.t0, token());
      return { replay: await rotate(f.t0, token()) };
    }
    assert.equal(await outcomeFor('absent'), 'rotated');
    assert.equal(await outcomeFor('true'), 'rotated');
    assert.equal(await outcomeFor('false'), 'reuse');
  });
});

// ======================================================================================================================
describe('A4 what stays as it was', () => {
  test('the CURRENT token rotates, again and again, for a listed moderator on an open switch — the alarm is for a replay, not for a refresh', async () => {
    await setSwitch('false');
    const who = await mk('refreshing moderator');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [who]);
    const f = await startFamily(who);
    let presented = f.t0;
    for (let i = 0; i < 4; i++) {
      const next = token();
      const r = await rotate(presented, next);
      assert.equal(r.outcome, 'rotated', `refresh ${i + 1} with the current token`);
      assert.equal(r.account_id, who);
      presented = next;
    }
    const rows = await familyRows(f.family_id);
    assert.equal(rows.length, 5, 'the first row and four successors: nothing was minted twice');
    assert.equal(rows.filter((x) => x.revoked_reason === 'reuse').length, 0, 'no alarm');
    assert.equal(rows.filter((x) => x.replaced_by === null && x.revoked_at === null).length, 1, 'one head, and it is live');
  });

  test('a sign-in that has ended or lapsed answers as before, switch open or not; an unknown token too', async () => {
    for (const sw of ['absent', 'false']) {
      await setSwitch(sw);
      const who = await mk(`ended-${sw}`);
      await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [who]);
      const revoked = await startFamily(who); await db.query(`UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1`, [revoked.id]);
      assert.equal((await rotate(revoked.t0, token())).outcome, 'revoked', sw);
      const lapsed = await startFamily(who, true);
      assert.equal((await rotate(lapsed.t0, token())).outcome, 'expired', sw);
      assert.equal((await rotate(token(), token())).outcome, 'unknown', sw);
    }
  });

  test('someone who is not listed keeps the grace on an open switch — even while another account IS listed (the bystander of the fixture)', async () => {
    await setSwitch('false');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM moderators WHERE account_id = $1 AND revoked_at IS NULL', [decoy])).rows[0].n, 1, 'the bystander is listed');
    const who = await mk('not listed');
    const f = await startFamily(who);
    assert.equal((await rotate(f.t0, token())).outcome, 'rotated');
    assert.equal((await rotate(f.t0, token())).outcome, 'rotated', 'the replay of a person who is not a moderator is still forgiven');
  });

  test('the grace is not stretched by the new rule: a listed moderator\'s replay AFTER the window is reuse on a closed switch too (0020\'s own rule)', async () => {
    await setSwitch('absent');
    const who = await mk('late replay');
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [who]);
    const f = await startFamily(who);
    const first = await rotate(f.t0, token());
    await db.query(`UPDATE sessions SET created_at = now() - interval '31 seconds' WHERE id = $1`, [first.session_id]);
    assert.equal((await rotate(f.t0, token())).outcome, 'reuse');
  });
});

// ======================================================================================================================
describe('A5 the sentences the maintainer is shown say it', () => {
  test('docs/SECURITY.md names the replayed refresh token, the migration, and the price', () => {
    const doc = readFileSync(SECURITY_MD, 'utf8');
    assert.ok(doc.includes('A replayed refresh token'), 'the paragraph is there');
    assert.ok(/A replayed refresh token[\s\S]{0,900}0405/.test(doc), 'it names the migration that does it');
    assert.ok(/A replayed refresh token[\s\S]{0,900}signs (them|that moderator) out/.test(doc), 'it states the price: the moderator\'s own retry signs them out');
  });

  test('backend/db/README.md no longer says only an elevation takes the grace away', () => {
    const readme = readFileSync(DB_README, 'utf8');
    assert.ok(readme.includes('gets no grace at all'), 'the sentence is still there');
    assert.ok(/gets no grace at all[\s\S]{0,260}0405/.test(readme), 'and it names the case 0405 added');
  });
});
