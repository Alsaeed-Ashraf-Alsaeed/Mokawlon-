// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0399_a_report_says_up_front_that_another_moderator_decides_it.sql`.
//
// `reports_routed_away(uuid[])` is `report_resolve`'s refusal (`report_routed`, 0387) asked as a read, so the questions
// are two. Does it say what the door says — for every case, BY RUNNING THE DOOR beside it rather than by restating its
// rule — and does it hand anyone anything the door would not: a stranger, a moderator who has not stepped up, the
// conflict graph, an unbounded list.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const SQL = 'backend/db/migrations/0399_a_report_says_up_front_that_another_moderator_decides_it.sql';
const FN = 'reports_routed_away(uuid[])';

let db, app, worker, ro;
const as = (role) => new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', role) });
before(async () => {
  db = as('mokawlon_owner'); app = as('mokawlon_app'); worker = as('mokawlon_worker'); ro = as('mokawlon_ro');
  for (const c of [db, app, worker, ro]) await c.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
});
after(async () => { for (const c of [ro, worker, app, db]) await c?.end(); });

let seq = 0;
const account = async () => (await db.query(
  `INSERT INTO accounts (phone, name) VALUES ($1,'خالد') RETURNING id`,
  [`+9665623${String(++seq).padStart(4, '0')}`])).rows[0].id;

// The sign-in each caller acts on: the database is told which, as the API tells it.
const sessionOf = new Map();
async function signIn(acct) {
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [acct])).rows[0].id;
  sessionOf.set(acct, s);
  return s;
}
/** A listed moderator on a live sign-in who has stepped up for an hour — the only caller the function answers. */
async function elevated() {
  const mod = await account();
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                  VALUES ($1,$2, now() + interval '1 hour')`, [mod, await signIn(mod)]);
  return mod;
}
/** A report. `reporter_id: null` is a guest's. */
async function report(over = {}) {
  const base = { reporter_id: 'reporter_id' in over ? over.reporter_id : await account(),
                 reported_id: 'reported_id' in over ? over.reported_id : await account(),
                 kind: 'profile', reason: 'spam', content_summary: 'نص البلاغ', ...over };
  const k = Object.keys(base);
  return (await db.query(
    `INSERT INTO reports (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    Object.values(base))).rows[0].id;
}

/** An account gone for good (the ETL's DELETE): every report that named it now names nobody there (ON DELETE SET NULL). */
async function remove(acct) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE id = $1', [acct]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

/** Runs `body` as `acct` on `client`, inside a transaction that is ALWAYS rolled back: a probe leaves nothing behind, so
 *  running the door on a report (which would close it) does not change the next question. */
async function asCaller(client, acct, body, role = 'moderator') {
  await client.query('BEGIN');
  try {
    await client.query(
      `SELECT set_config('app.account_id',$1,true), set_config('app.role',$2,true), set_config('app.session_id',$3,true)`,
      [acct ?? '', role, (acct && sessionOf.get(acct)) ?? '']);
    return await body();
  } finally { await client.query('ROLLBACK'); }
}
/** The ids `reports_routed_away` gives `acct` for `ids`, sorted. */
const routedFor = (client, acct, ids, role) => asCaller(client, acct, async () =>
  (await client.query('SELECT reports_routed_away($1::uuid[]) AS id', [ids])).rows.map((r) => r.id).sort(), role);
/** Whether THE DOOR refuses `acct` on `id`: `report_routed` (tied to a party while a free moderator exists) or, since 0519, `report_party` (the
 *  moderator IS a party: never decided, deadlock or not). Any other failure is a failure of the probe. */
const doorRefuses = (client, acct, id) => asCaller(client, acct, async () => {
  try { await client.query(`SELECT report_resolve($1,'dismissed'::report_status)`, [id]); return false; }
  catch (e) { if (e.code === '42501' && (e.constraint === 'report_routed' || e.constraint === 'report_party')) return true; throw e; }
});

// ---------------------------------------------------------------------------

describe('the card learns what the door would say, without pressing the door', () => {
  // `accounts_related` is one-directional on purpose (0165): its arms are what the MODERATOR did. The ties below are
  // one-directional too, so a mutual fixture cannot make a swapped argument order pass (`mokawlon-3a`).
  let mod, cases;
  before(async () => {
    // 0519: a moderator tied to a party decides a report ANYWAY when no other live moderator is free (the deadlock permit), and this file asks
    // the other question: the door's REFUSAL, read ahead. So one live moderator who is tied to nobody is made FIRST and stands for the whole
    // file (the moderators are global and the later suites run after this one): with him there is always a free moderator, no case below is a
    // deadlock, and the refusal is what the card is asked about. The deadlock is 0519's own test.
    await elevated();
    mod = await elevated();
    // EVERY case below gets accounts of its own: a report the moderator files in one case ties its target for all of
    // them, and a fixture that shares a stranger across cases quietly stops having strangers in it.
    const P = await account(), Q = await account(), T = await account();
    await report({ reporter_id: mod, reported_id: P });                 // the moderator reported P: their own act
    await report({ reporter_id: mod, reported_id: Q });                 // ... and Q
    await report({ reporter_id: T, reported_id: mod });                 // T reported the MODERATOR: the party's act, not theirs
    // A report names the party it is about when it is FILED (trg_reports_insert refuses none); it names nobody only once
    // that account is gone (reported_id is ON DELETE SET NULL). So these two come to exist the way they do in life.
    const [ghost1, ghost2] = [await account(), await account()];
    const gone1 = await report({ reporter_id: Q, reported_id: ghost1 });
    const gone2 = await report({ reporter_id: await account(), reported_id: ghost2 });
    await remove(ghost1); await remove(ghost2);
    cases = {
      'the REPORTED party is one the moderator reported':      { id: await report({ reporter_id: await account(), reported_id: P }), routed: true },
      'the REPORTER is one the moderator reported':            { id: await report({ reporter_id: Q, reported_id: await account() }), routed: true },
      'the moderator IS the reported party':                   { id: await report({ reporter_id: await account(), reported_id: mod }), routed: true },
      'the moderator IS the reporter':                         { id: await report({ reporter_id: mod, reported_id: await account() }), routed: true },
      'a guest reported someone the moderator reported':       { id: await report({ reporter_id: null, reported_id: P }), routed: true },
      'a report whose reported account is gone, by one the moderator reported': { id: gone1, routed: true },
      'two strangers':                                         { id: await report({ reporter_id: await account(), reported_id: await account() }), routed: false },
      'a guest reported a stranger':                           { id: await report({ reporter_id: null, reported_id: await account() }), routed: false },
      'a stranger reported an account that is gone':           { id: gone2, routed: false },
      'the PARTY who reported the moderator is reported (the other direction)': { id: await report({ reporter_id: await account(), reported_id: T }), routed: false },
      'the PARTY who reported the moderator reports a stranger': { id: await report({ reporter_id: T, reported_id: await account() }), routed: false },
    };
  });

  test('it names exactly the reports the moderator is tied to, and no other', async () => {
    const ids = Object.values(cases).map((c) => c.id);
    const expected = Object.values(cases).filter((c) => c.routed).map((c) => c.id).sort();
    assert.ok(expected.length >= 6 && expected.length < ids.length, 'the fixture has to hold both answers or the test passes vacuously');
    assert.deepEqual(await routedFor(db, mod, ids), expected);
  });

  test('and it agrees with the door on EVERY case: the door refuses with report_routed exactly where the function names the report', async () => {
    const named = new Set(await routedFor(db, mod, Object.values(cases).map((c) => c.id)));
    const disagree = [];
    for (const [what, c] of Object.entries(cases)) {
      const refused = await doorRefuses(db, mod, c.id);
      if (refused !== named.has(c.id) || refused !== c.routed) disagree.push(`${what}: door ${refused}, function ${named.has(c.id)}, expected ${c.routed}`);
    }
    assert.deepEqual(disagree, [], 'the card and the button disagree');
  });

  test('a moderator who is tied to nobody on the same reports is told none: the answer is about the CALLER', async () => {
    const other = await elevated();
    assert.deepEqual(await routedFor(db, other, Object.values(cases).map((c) => c.id)), []);
    // Control: the same ids, asked by the tied moderator, are not empty.
    assert.ok((await routedFor(db, mod, Object.values(cases).map((c) => c.id))).length > 0);
  });

  test('the same answers through the login the API uses (mokawlon_app), where accounts_related is not granted', async () => {
    const ids = Object.values(cases).map((c) => c.id);
    const expected = Object.values(cases).filter((c) => c.routed).map((c) => c.id).sort();
    assert.deepEqual(await routedFor(app, mod, ids), expected);
    // The premise: the app cannot ask the graph itself. This function is the only way it learns a bit of it.
    await app.query('BEGIN');
    try {
      await assert.rejects(() => app.query('SELECT accounts_related($1, $2)', [mod, mod]), (e) => e.code === '42501');
    } finally { await app.query('ROLLBACK'); }
  });
});

describe('and it answers nobody but an elevated moderator', () => {
  let tied, id;
  before(async () => {
    tied = await elevated();
    const P = await account();
    await report({ reporter_id: tied, reported_id: P });
    id = await report({ reporter_id: await account(), reported_id: P });
    // The control, so every empty answer below is the gate and not an empty fixture.
    assert.deepEqual(await routedFor(db, tied, [id]), [id]);
  });

  test('an ordinary signed-in account, however it is tied to the parties', async () => {
    const user = await account();
    await signIn(user);
    const P = await account();
    await report({ reporter_id: user, reported_id: P });     // the same tie a moderator would have
    const mine = await report({ reporter_id: await account(), reported_id: P });
    assert.deepEqual(await routedFor(db, user, [mine, id], 'user'), []);
  });

  test('a LISTED moderator who has not stepped up (no elevation), even claiming the role', async () => {
    const mod = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    await signIn(mod);
    const P = await account();
    await report({ reporter_id: mod, reported_id: P });
    const mine = await report({ reporter_id: await account(), reported_id: P });
    assert.deepEqual(await routedFor(db, mod, [mine], 'moderator'), []);
    assert.deepEqual(await routedFor(db, mod, [mine], 'user'), []);
  });

  test('a moderator whose elevation belongs to ANOTHER sign-in', async () => {
    const mod = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const stepped = await signIn(mod);
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [mod, stepped]);
    const P = await account();
    await report({ reporter_id: mod, reported_id: P });
    const mine = await report({ reporter_id: await account(), reported_id: P });
    assert.deepEqual(await routedFor(db, mod, [mine]), [mine], 'control: the sign-in that stepped up is answered');
    const second = await signIn(mod);                         // a fresh sign-in, own family, no elevation
    sessionOf.set(mod, second);
    assert.deepEqual(await routedFor(db, mod, [mine]), []);
  });

  test('a caller with no sign-in at all, and one with no account', async () => {
    assert.deepEqual(await routedFor(db, null, [id], 'guest'), []);
    assert.deepEqual(await routedFor(app, null, [id], 'guest'), []);
  });
});

describe('what it takes, and what it gives back', () => {
  let mod, tied;
  before(async () => {
    mod = await elevated();
    const P = await account();
    await report({ reporter_id: mod, reported_id: P });
    tied = await report({ reporter_id: await account(), reported_id: P });
  });
  const strangers = (n) => Array.from({ length: n }, () => randomUUID());

  test('at most 100 ids are answered: the 100th is, the 101st is not', async () => {
    assert.deepEqual(await routedFor(db, mod, [...strangers(99), tied]), [tied]);
    assert.deepEqual(await routedFor(db, mod, [...strangers(100), tied]), []);
  });

  test('and the bound covers the biggest page the queue serves', () => {
    const cap = Number(/p_ids\[1:(\d+)\]/.exec(read(SQL))?.[1]);
    const page = Number(/Math\.min\(Math\.max\(opts\.limit \?\? 20, 1\), (\d+)\)/.exec(read('backend/core/src/reports-admin.ts'))?.[1]);
    assert.ok(page > 0 && cap >= page, `the function answers ${cap} ids and the queue pages ${page}`);
  });

  test('no ids, no array, a NULL among them, and ids that are no report: nothing wrong, nothing extra', async () => {
    assert.deepEqual(await routedFor(db, mod, []), []);
    assert.deepEqual(await asCaller(db, mod, async () => (await db.query('SELECT reports_routed_away(NULL::uuid[]) AS id')).rows), []);
    assert.deepEqual(await asCaller(db, mod, async () => (await db.query('SELECT reports_routed_away(ARRAY[NULL, $1]::uuid[]) AS id', [tied])).rows.map((r) => r.id)), [tied]);
    assert.deepEqual(await routedFor(db, mod, strangers(3)), []);
  });

  test('it gives back report ids and nothing else: a set of uuid, whatever the party', async () => {
    const { rows: [f] } = await db.query(
      `SELECT prorettype::regtype::text AS ret, proretset, prosecdef, provolatile, proconfig::text AS conf, pronargs
         FROM pg_proc WHERE oid = $1::regprocedure`, [FN]);
    assert.deepEqual({ ret: f.ret, set: f.proretset, definer: f.prosecdef, volatility: f.provolatile, args: f.pronargs },
      { ret: 'uuid', set: true, definer: true, volatility: 's', args: 1 });
    assert.match(f.conf, /search_path=public/);
    const rows = await asCaller(db, mod, async () => (await db.query('SELECT * FROM reports_routed_away($1::uuid[])', [[tied]])).rows);
    assert.deepEqual(rows.map((r) => Object.keys(r)), [['reports_routed_away']], 'one column, the id');
  });
});

describe('who may ask', () => {
  test('the app, and only the app: nobody else holds EXECUTE, PUBLIC included', async () => {
    const { rows } = await db.query(
      `SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END AS who
         FROM pg_proc p, aclexplode(p.proacl) a
        WHERE p.oid = $1::regprocedure AND a.grantee <> p.proowner AND a.privilege_type = 'EXECUTE'`, [FN]);
    assert.deepEqual(rows.map((r) => r.who), ['mokawlon_app']);
  });

  test('and the logins agree: the worker and the analytics login are refused by name', async () => {
    for (const [name, client] of [['mokawlon_worker', worker], ['mokawlon_ro', ro]]) {
      await client.query('BEGIN');
      try {
        await assert.rejects(() => client.query('SELECT reports_routed_away(ARRAY[$1]::uuid[])', [randomUUID()]),
          (e) => e.code === '42501', `${name} could ask`);
      } finally { await client.query('ROLLBACK'); }
    }
  });
});
