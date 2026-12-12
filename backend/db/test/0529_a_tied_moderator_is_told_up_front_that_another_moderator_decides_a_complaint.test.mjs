// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for the migration that ends `_a_tied_moderator_is_told_up_front_that_another_moderator_decides_a_complaint.sql`
// (found by that ending, so a renumber is one `git mv` and nothing in this file).
//
// `complaint_routed_away(uuid)` is `complaint_decide`'s refusal (`complaint_routed`, 0352) asked as a read, per row, for the
// moderator who is looking at the queue. So the questions are two. Does it say what the door says, for every case, BY RUNNING THE
// DOOR beside it rather than by restating its rule; and does it hand anyone anything the door would not: a stranger, a moderator
// who has not stepped up, a revoked one, the conflict graph. The door is `complaint_conflict(me, case) AND NOT complaint_undecidable(case)`,
// so the cases come in the door's own two halves: the tie, and the deadlock that lifts it.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIGRATIONS = join(REPO, 'backend/db/migrations');
const SUFFIX = '_a_tied_moderator_is_told_up_front_that_another_moderator_decides_a_complaint.sql';
const FN = 'complaint_routed_away(uuid)';
const migration = () => {
  const found = readdirSync(MIGRATIONS).filter((f) => f.endsWith(SUFFIX));
  assert.equal(found.length, 1, `exactly one migration ends ${SUFFIX}`);
  return readFileSync(join(MIGRATIONS, found[0]), 'utf8');
};

let db, app, worker, ro;
const as = (role) => new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', role) });
before(async () => {
  db = as('mokawlon_owner'); app = as('mokawlon_app'); worker = as('mokawlon_worker'); ro = as('mokawlon_ro');
  for (const c of [db, app, worker, ro]) await c.connect();
  // Every client has a leash: a probe that waits on a lock is a red test, never a file that will not end.
  for (const c of [db, app, worker, ro]) {
    await c.query("SET lock_timeout = '5s'");
    await c.query("SET statement_timeout = '30s'");
    await c.query("SET idle_in_transaction_session_timeout = '60s'");
  }
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.role','etl',true)");
  await db.query('DELETE FROM complaint_timeline');
  await db.query('DELETE FROM complaint_evidence');
  await db.query('DELETE FROM complaints');
  await db.query('DELETE FROM complaint_counters');
  await db.query('COMMIT');
});
after(async () => {
  // The queue is global and the API suite that follows pages it ten pages deep: this file's complaints (all filed under its own
  // phone prefix) leave with it, as the loader would remove them.
  try {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    const mine = `(SELECT id FROM complaints WHERE complainant_phone LIKE '+9665574%')`;
    await db.query(`DELETE FROM outbox WHERE aggregate = 'complaint' AND aggregate_id IN (SELECT id::text FROM complaints WHERE complainant_phone LIKE '+9665574%')`);
    await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${mine}`);
    await db.query(`DELETE FROM complaint_evidence WHERE complaint_id IN ${mine}`);
    await db.query(`DELETE FROM complaints WHERE complainant_phone LIKE '+9665574%'`);
    await db.query('COMMIT');
  } catch (e) { await db?.query('ROLLBACK').catch(() => {}); throw e; }
  finally { for (const c of [ro, worker, app, db]) await c?.end(); }
});

let seq = 0;
const phone = () => `+9665574${String(++seq).padStart(5, '0')}`;
const account = async (p = phone()) => ({
  id: (await db.query(`INSERT INTO accounts (phone, name) VALUES ($1,'خالد') RETURNING id`, [p])).rows[0].id, phone: p });

// The sign-in each caller acts on: the database is told which, as the API tells it.
const sessionOf = new Map();
async function signIn(acct) {
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [acct])).rows[0].id;
  sessionOf.set(acct, s);
  return s;
}
/** A listed moderator on a live sign-in who has stepped up for an hour: the only caller the function answers. */
async function elevated() {
  const a = await account();
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [a.id]);
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                  VALUES ($1,$2, now() + interval '1 hour')`, [a.id, await signIn(a.id)]);
  return a;
}

/** A complaint, filed the way the public door files it. Returns its case number and its id. */
async function file(complainantPhone, againstPhone = '') {
  const { case_number } = (await db.query(
    `SELECT * FROM complaint_register($1,$2,'ad'::complaint_category,$3,$4,'',NULL::bytea,$5)`,
    ['مقدم الشكوى', complainantPhone, 'موضوع الشكوى', 'تفاصيل كافية لوصف الشكوى المقدمة ضد الطرف الآخر.', againstPhone])).rows[0];
  const id = (await db.query('SELECT id FROM complaints WHERE case_number = $1', [case_number])).rows[0].id;
  return { case_number, id };
}
/** The moderator's OWN act: a complaint he files naming that number (one-directional, so a swapped argument order cannot hide). */
const tie = (m, target) => file(m.phone, target);

/** Runs `body` as `acct` on `client`, inside a transaction that is ALWAYS rolled back: a probe leaves nothing behind, so running
 *  the door on a case (which would move it) does not change the next question. */
async function asCaller(client, acct, body, role = 'moderator') {
  await client.query('BEGIN');
  try {
    await client.query(
      `SELECT set_config('app.account_id',$1,true), set_config('app.role',$2,true), set_config('app.session_id',$3,true)`,
      [acct?.id ?? '', role, (acct && sessionOf.get(acct.id)) ?? '']);
    return await body();
  } finally { await client.query('ROLLBACK'); }
}
/** What `complaint_routed_away` says to `acct` about `id`. */
const routed = (client, acct, id, role) => asCaller(client, acct, async () =>
  (await client.query('SELECT complaint_routed_away($1::uuid) AS v', [id])).rows[0].v, role);
/** Whether THE DOOR refuses `acct` on the case: `complaint_routed` (42501). Any other failure is a failure of the probe. */
const doorRefuses = (client, acct, caseNumber) => asCaller(client, acct, async () => {
  try { await client.query(`SELECT complaint_decide($1,'inReview'::complaint_status,'underStudy'::complaint_action)`, [caseNumber]); return false; }
  catch (e) { if (e.code === '42501' && e.constraint === 'complaint_routed') return true; throw e; }
});
/** One decision that STAYS (the closing of a case, for the control that needs one closed). */
async function decideForReal(m, caseNumber, status, action, note) {
  await db.query('BEGIN');
  try {
    await db.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)`,
      [m.id, sessionOf.get(m.id)]);
    await db.query('SELECT complaint_decide($1,$2::complaint_status,$3::complaint_action,$4)', [caseNumber, status, action, note]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** The live moderator set is global, so a test that asserts anything about ALL of it owns it, and puts it back. */
async function ownLiveSet(keep, body) {
  const before = (await db.query('SELECT account_id FROM moderators WHERE revoked_at IS NULL')).rows.map((r) => r.account_id);
  await db.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL AND account_id <> ALL($1::uuid[])', [keep.map((k) => k.id)]);
  try { return await body(); }
  finally { await db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [before]); }
}

// ---------------------------------------------------------------------------

describe('the card learns what the door would say, without pressing the door', () => {
  // `accounts_related` is one-directional on purpose (0165): its arms are what the MODERATOR did. The ties below are one-directional
  // too, so a mutual fixture cannot make a swapped argument order pass.
  let free, mod, cases;
  before(async () => {
    // One live moderator who is tied to nobody is made FIRST and stands for the whole file (the moderators are global): with him there
    // is always a free moderator, no case below is a deadlock, and the refusal is what the card is asked about. The deadlock has its own describe.
    free = await elevated();
    mod = await elevated();
    // EVERY case below gets accounts of its own: a complaint the moderator files in one case ties its target for all of them.
    const P = await account(), Q = await account(), T = await account(), U = phone();   // U has no account at all
    await tie(mod, P.phone); await tie(mod, Q.phone); await tie(mod, U);
    await file(T.phone, mod.phone);                       // T filed against the MODERATOR: the party's act, not his
    const c = async (complainant, against) => file(complainant, against);
    cases = {
      'the COMPLAINED-OF party is one the moderator filed against':        { ...await c(phone(), P.phone), routed: true },
      'the COMPLAINANT is one the moderator filed against':                { ...await c(Q.phone, phone()), routed: true },
      'the moderator IS the complained-of party':                          { ...await c(phone(), mod.phone), routed: true },
      'the moderator IS the complainant':                                  { ...await c(mod.phone, phone()), routed: true },
      'an UNREGISTERED complained-of party the moderator filed against':   { ...await c(phone(), U), routed: true },
      'an UNREGISTERED complainant the moderator filed against':           { ...await c(U, phone()), routed: true },
      'two strangers':                                                     { ...await c(phone(), phone()), routed: false },
      'a complaint that names nobody':                                     { ...await c(phone(), ''), routed: false },
      'the PARTY who filed against the moderator is complained of':        { ...await c(phone(), T.phone), routed: false },
      'the PARTY who filed against the moderator is the complainant':      { ...await c(T.phone, phone()), routed: false },
    };
  });

  test('it says «routed» for exactly the open cases the moderator is tied to, and for no other', async () => {
    const said = {};
    for (const [what, k] of Object.entries(cases)) said[what] = await routed(db, mod, k.id);
    assert.deepEqual(said, Object.fromEntries(Object.entries(cases).map(([what, k]) => [what, k.routed])));
    const expected = Object.values(cases).filter((k) => k.routed).length;
    assert.ok(expected >= 6 && expected < Object.keys(cases).length, 'the fixture has to hold both answers or the test passes vacuously');
  });

  test('and it agrees with the door on EVERY case: the door refuses with complaint_routed exactly where the function says so', async () => {
    const disagree = [];
    for (const [what, k] of Object.entries(cases)) {
      const refused = await doorRefuses(app, mod, k.case_number);
      const said = await routed(app, mod, k.id);
      if (refused !== said || refused !== k.routed) disagree.push(`${what}: door ${refused}, function ${said}, expected ${k.routed}`);
    }
    assert.deepEqual(disagree, [], 'the card and the button disagree');
  });

  test('a moderator who is tied to nobody on the same cases is told none: the answer is about the CALLER', async () => {
    for (const [what, k] of Object.entries(cases)) assert.equal(await routed(app, free, k.id), false, what);
    // Control: the same ids, asked by the tied moderator, are not all false.
    assert.equal(await routed(app, mod, cases['the moderator IS the complained-of party'].id), true);
  });

  test('the same answers through the login the API uses (mokawlon_app), where accounts_related and complaint_conflict are not granted', async () => {
    for (const [what, k] of Object.entries(cases)) assert.equal(await routed(app, mod, k.id), k.routed, what);
    // The premise: the app cannot ask the graph itself. This function is the only way it learns a bit of it.
    await app.query('BEGIN');
    try {
      await assert.rejects(() => app.query('SELECT complaint_conflict($1, $2)', [mod.id, cases['two strangers'].id]), (e) => e.code === '42501');
    } finally { await app.query('ROLLBACK'); }
  });
});

describe('a deadlock lifts the tie, as it does at the door: the card says «routed» only while a free moderator exists', () => {
  test('tied alone, he may decide and is not told «routed»; the moment a free moderator is live again he is, and the door agrees both times', async () => {
    const mod = await elevated(), free = await elevated();
    const P = await account();
    await tie(mod, P.phone);
    const k = await file(phone(), P.phone);
    await ownLiveSet([mod], async () => {
      assert.equal(await routed(app, mod, k.id), false, 'no other moderator is live: the deadlock permit');
      assert.equal(await doorRefuses(app, mod, k.case_number), false, 'the door lets him decide at deadlock');
      // The control that makes the line above mean something: the door really would refuse him if a free moderator were live.
      await db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = $1', [free.id]);
      assert.equal(await routed(app, mod, k.id), true);
      assert.equal(await doorRefuses(app, mod, k.case_number), true, 'the door refuses once a free moderator is live');
      // ... and revoked again, the permit is back.
      await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [free.id]);
      assert.equal(await routed(app, mod, k.id), false);
      assert.equal(await doorRefuses(app, mod, k.case_number), false);
    });
  });

  test('every live moderator tied: nobody is told «routed», and each is let through; one of them freed: the other is told, the freed one is not', async () => {
    const m1 = await elevated(), m2 = await elevated();
    const P = await account();
    await tie(m1, P.phone); await tie(m2, P.phone);
    const k = await file(phone(), P.phone);
    await ownLiveSet([m1, m2], async () => {
      for (const m of [m1, m2]) {
        assert.equal(await routed(app, m, k.id), false, 'both are tied and nobody else is free');
        assert.equal(await doorRefuses(app, m, k.case_number), false);
      }
    });
    // m2 is tied to somebody else's case only: on THIS case he is free, so m1 (tied) is routed away from it.
    const k2 = await file(phone(), P.phone);
    const m3 = await elevated();                          // tied to nobody
    await ownLiveSet([m1, m3], async () => {
      assert.equal(await routed(app, m1, k2.id), true);
      assert.equal(await doorRefuses(app, m1, k2.case_number), true);
      assert.equal(await routed(app, m3, k2.id), false, 'the free moderator is never told «routed»');
      assert.equal(await doorRefuses(app, m3, k2.case_number), false);
    });
  });

  // Review NIT-1 (pwR5-B4b). The permit counts the PLATFORM account (`complaint_has_decider(case, false)`, 0165: «unmarked platform account is a
  // reason to refuse»), so a platform account that is a live moderator and tied to nobody is a free moderator: the door refuses the tied one.
  // A function that asked `complaint_has_decider(case, true)` (the platform left out) would answer «not routed» here and the card would
  // offer moves the door refuses. Nothing else in this file holds a platform account, so this row is the only behavioural pin of that
  // argument; the source pin below holds the text only.
  test('the PLATFORM account as the only free moderator is a free moderator: the door refuses the tied one, the card says «routed» and not «stuck»; tied too, the deadlock is back', async () => {
    const mod = await elevated();
    const plat = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [plat.id]);
    await db.query('UPDATE accounts SET is_platform = true WHERE id = $1', [plat.id]);
    try {
      const P = await account();
      await tie(mod, P.phone);
      const k = await file(phone(), P.phone);
      const stuck = (m) => asCaller(app, m, async () => (await app.query('SELECT complaint_stuck($1::uuid) AS v', [k.id])).rows[0].v);
      await ownLiveSet([mod, plat], async () => {
        assert.equal((await db.query('SELECT is_platform FROM accounts WHERE id = $1', [plat.id])).rows[0].is_platform, true, 'the fixture: the free one IS the platform');
        assert.equal(await doorRefuses(app, mod, k.case_number), true, 'the door counts the platform account as a moderator who can decide');
        assert.equal(await routed(app, mod, k.id), true, 'the card agrees with the door: another (the platform account) decides');
        assert.equal(await stuck(mod), false, 'and the deadlock warning is not beside it');
        assert.equal((await db.query('SELECT complaint_undecidable($1) AS v', [k.id])).rows[0].v, false, 'the permit counts him: that is why the door refuses');
        // The control that makes the rows above mean the platform account and nothing else: tie HIM to the same party, and nobody is free.
        await tie(plat, P.phone);
        assert.equal(await doorRefuses(app, mod, k.case_number), false, 'every live moderator is tied: the door lets him through');
        assert.equal(await routed(app, mod, k.id), false);
        assert.equal(await stuck(mod), true, 'and the deadlock is the warning he is told');
      });
    } finally {
      await db.query('UPDATE accounts SET is_platform = false WHERE id = $1', [plat.id]);
    }
  });

  test('with no live moderator at all nobody is asked and nothing breaks: a moderator revoked meanwhile is told false, never an error', async () => {
    const mod = await elevated();
    const P = await account();
    await tie(mod, P.phone);
    const k = await file(phone(), P.phone);
    await ownLiveSet([], async () => {
      assert.equal(await routed(app, mod, k.id), false);
      // The existence clause of the permit is what the door stands on in this state: no live moderator is no permit, and no card either.
      assert.equal((await db.query('SELECT complaint_undecidable($1) AS v', [k.id])).rows[0].v, false);
    });
  });
});

describe('and it is about an OPEN case', () => {
  test('a closed case is never «routed»: the card offers no move on it, and the answer is false for the tied and the free alike', async () => {
    const free = await elevated(), mod = await elevated();
    const P = await account();
    await tie(mod, P.phone);
    const open = await file(phone(), P.phone);
    const closed = await file(phone(), P.phone);
    // The control, so the false below is the closing and not an untied fixture.
    assert.equal(await routed(app, mod, open.id), true);
    // Closed «دون إجراء»: «لم يثبت وجود مخالفة» is why nothing was done, the one closure it fits (0581).
    await decideForReal(free, closed.case_number, 'rejected', 'noViolationFound', 'لم يثبت وجود مخالفة بعد الدراسة.');
    assert.equal((await db.query('SELECT status FROM complaints WHERE id = $1', [closed.id])).rows[0].status, 'rejected');
    assert.equal(await routed(app, mod, closed.id), false, 'a closed case said «routed»');
    assert.equal(await routed(app, free, closed.id), false);
    // The ONE place the function and the door differ, written down: the door asks the tie before it asks whether the case is open, so
    // a tied moderator pressing a move on a closed case is still told `complaint_routed`. The card draws no move on a closed case, so
    // nothing is offered to be refused. If the door ever asks the closing first, this line is the one to change, deliberately.
    assert.equal(await doorRefuses(app, mod, closed.case_number), true);
  });

  test('a case the complainant withdrew is closed too', async () => {
    const mod = await elevated();
    const P = await account();
    await tie(mod, P.phone);
    const own = phone();
    const k = await file(own, P.phone);
    assert.equal(await routed(app, mod, k.id), true);
    await db.query('SELECT complaint_withdraw($1,$2)', [k.case_number, own]);
    assert.equal(await routed(app, mod, k.id), false);
  });
});

describe('and it answers nobody but an elevated, listed moderator', () => {
  let tied, k, P;
  before(async () => {
    await elevated();                                     // a free moderator is live, so the tie below is never a deadlock
    P = await account();
    tied = await elevated();
    await tie(tied, P.phone);
    k = await file(phone(), P.phone);
    // The control, so every false below is the gate and not an untied fixture.
    assert.equal(await routed(app, tied, k.id), true);
  });

  test('an ordinary signed-in account, however it is tied to the parties', async () => {
    const user = await account();
    await signIn(user.id);
    await tie(user, P.phone);                             // the same tie a moderator would have
    assert.equal(await routed(app, user, k.id, 'user'), false);
    assert.equal(await routed(app, user, k.id, 'moderator'), false, 'claiming the role changed the answer');
  });

  test('a LISTED moderator who has not stepped up (no elevation), even claiming the role', async () => {
    const m = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [m.id]);
    await signIn(m.id);
    await tie(m, P.phone);
    assert.equal(await routed(app, m, k.id, 'moderator'), false);
    assert.equal(await routed(app, m, k.id, 'user'), false);
  });

  test('a moderator whose elevation belongs to ANOTHER sign-in', async () => {
    const m = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [m.id]);
    const stepped = await signIn(m.id);
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [m.id, stepped]);
    await tie(m, P.phone);
    assert.equal(await routed(app, m, k.id), true, 'control: the sign-in that stepped up is answered');
    sessionOf.set(m.id, await signIn(m.id));              // a fresh sign-in, own family, no elevation
    assert.equal(await routed(app, m, k.id), false);
  });

  test('a moderator whose elevation has lapsed', async () => {
    const m = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [m.id]);
    const s = await signIn(m.id);
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [m.id, s]);
    await tie(m, P.phone);
    assert.equal(await routed(app, m, k.id), true, 'control');
    await db.query(`UPDATE moderator_elevations SET elevated_at = now() - interval '2 hours', expires_at = now() - interval '1 minute' WHERE account_id = $1`, [m.id]);
    assert.equal(await routed(app, m, k.id), false);
  });

  test('a moderator who was revoked: still tied, still on his elevated sign-in, and told nothing', async () => {
    const m = await elevated();
    await tie(m, P.phone);
    assert.equal(await routed(app, m, k.id), true, 'control');
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [m.id]);
    assert.equal(await routed(app, m, k.id), false);
  });

  test('a caller with no sign-in at all, and one with no account', async () => {
    assert.equal(await routed(app, null, k.id, 'guest'), false);
    assert.equal(await routed(db, null, k.id, 'guest'), false);
  });
});

describe('what it takes, and what it gives back', () => {
  let mod, tied;
  before(async () => {
    await elevated();
    mod = await elevated();
    const P = await account();
    await tie(mod, P.phone);
    tied = await file(phone(), P.phone);
  });

  test('NULL, and an id that is no case: false, never NULL and never an error', async () => {
    for (const probe of [null, randomUUID()]) {
      const v = await asCaller(app, mod, async () => (await app.query('SELECT complaint_routed_away($1::uuid) AS v', [probe])).rows[0].v);
      assert.equal(v, false, `${probe} answered`);
    }
    assert.equal(await routed(app, mod, tied.id), true, 'control');
  });

  test('it gives back one boolean, definer, STABLE, with a pinned search_path', async () => {
    const { rows: [f] } = await db.query(
      `SELECT prorettype::regtype::text AS ret, proretset, prosecdef, provolatile, proconfig::text AS conf, pronargs
         FROM pg_proc WHERE oid = $1::regprocedure`, [FN]);
    assert.deepEqual({ ret: f.ret, set: f.proretset, definer: f.prosecdef, volatility: f.provolatile, args: f.pronargs },
      { ret: 'boolean', set: false, definer: true, volatility: 's', args: 1 });
    assert.match(f.conf, /search_path=public/);
  });

  test('the migration says what it is: the door\'s own two questions, in the door\'s own words, and nothing else of the door\'s', () => {
    const sql = migration().replace(/--[^\n]*/g, '');
    for (const part of ['app_is_moderator()', 'complaint_conflict(app_account_id(), p_case)', 'NOT complaint_undecidable(p_case)', 'is_open'])
      assert.ok(sql.includes(part), `the function lost ${part}`);
    assert.doesNotMatch(sql, /\bUPDATE\b|\bINSERT\b|\bDELETE\b/i, 'a read that writes');
  });

  test('the door still asks exactly these two questions, so the two cannot drift unseen', async () => {
    const { rows: [d] } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'complaint_decide'`);
    const code = d.prosrc.replace(/--[^\n]*/g, '');
    assert.ok(/conflicted\s*:=\s*complaint_conflict\(app_account_id\(\),\s*c\.id\)/.test(code), 'the door no longer asks complaint_conflict(me, case)');
    assert.ok(/IF\s+conflicted\s+AND\s+NOT\s+complaint_undecidable\(c\.id\)\s+THEN/.test(code), 'the door no longer permits through complaint_undecidable');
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
        await assert.rejects(() => client.query('SELECT complaint_routed_away($1::uuid)', [randomUUID()]),
          (e) => e.code === '42501', `${name} could ask`);
      } finally { await client.query('ROLLBACK'); }
    }
  });
});
