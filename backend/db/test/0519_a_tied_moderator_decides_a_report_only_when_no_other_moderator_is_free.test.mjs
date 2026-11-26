// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0519_a_tied_moderator_decides_a_report_only_when_no_other_moderator_is_free.sql`.
//
// Decision W (a moderator does not decide a case they are part of) gets, on the reports door, the exception the complaints door has had since 0165: a TIED
// moderator may decide a report ONLY at deadlock (some live moderator exists AND none is free), and the decision is flagged and told to the owner.
// The cases, each asked of THE DOOR (`report_resolve`), never of a restatement of its rule:
//   D   deadlock permits, and the decision is recorded (the column), told (the outbox event) and reaches the owner's inbox
//   F   a free moderator exists: the tied one is refused `report_routed`, and nothing at all is written (W is unchanged away from deadlock)
//   Z   zero live moderators does NOT permit: the universal over the empty set, asked of the predicate itself AND of the door, where the state is reached
//       across its own statements (a press that waits on the report row while its moderator is taken off the list)
//   P   each tie arm, alone and beside a free moderator: the reported party, the reporter, a guest reporter, a party who has gone; and a PARTY (the
//       moderator IS the reported party or the reporter), who is refused `report_party` whatever the bench
//   X   a party never decides: refused alone and beside others, at deadlock the OTHER tied moderator decides, and every composition of a bench
//       (party, tied, free) is asked of the door, of the three predicates and of the card's three reads
//   Y   the net: every live moderator is a party, so nobody may decide; the worker raises it once a day and the owner's inbox reads it
//   S   the swap: ONE-DIRECTIONAL fixtures (a party who reported the moderator is no tie), at every call site of the argument order
//   R   the card reads what the door does: `reports_routed_away` and `reports_decidable_despite_tie` are disjoint and agree with the door on every case
//   N   the owner's notice, read in the owner's inbox after a write made the way production makes it (a moderator on a live elevation), not an event row
//   G   grants, volatility, bounds, the insert guard, the index

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');

// The words, written down independently of the migration: they are the contract the owner reads.
const NOTICE = {
  title: 'قرار في بلاغ للمراجعة',
  body: 'بُتّ في بلاغ مع وجود صلة بين المشرف وأحد طرفيه، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.',
};

let db, app, worker, ro;
const sessionOf = new Map();
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); ro = new pg.Client({ connectionString: RO_URL });
  for (const c of [db, app, worker, ro]) await c.connect();
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
});
after(async () => { for (const c of [ro, worker, app, db]) await c?.end(); });

/** Every case starts from nothing: the moderators are global, and a deadlock is a fact about ALL of them. */
async function world() {
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  sessionOf.clear();
}
const account = async (name = 'خالد', over = {}) => {
  const k = ['phone', 'name', ...Object.keys(over)];
  return (await db.query(`INSERT INTO accounts (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    [`+9665194${String(++seq).padStart(4, '0')}`, name, ...Object.values(over)])).rows[0].id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour: the only caller the door answers. */
async function moderator(over = {}) {
  const mod = await account('مشرف', over);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
}
/** A report, in the owner's name (not the loader's: the insert guard is asked). `reporter_id: null` is a guest's. */
async function report(over = {}) {
  const base = { reporter_id: 'reporter_id' in over ? over.reporter_id : await account(),
                 reported_id: 'reported_id' in over ? over.reported_id : await account(),
                 kind: 'profile', reason: 'spam', content_summary: 'نص البلاغ', ...over };
  const k = Object.keys(base);
  return (await db.query(`INSERT INTO reports (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`, Object.values(base))).rows[0].id;
}
/** An account gone for good (the loader's DELETE): every report that named it now names nobody there (ON DELETE SET NULL). */
async function remove(acct) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE id = $1', [acct]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** `body` as the moderator, on their elevated sign-in, through the app's own login; committed or (probe) rolled back. */
async function asMod(mod, body, { commit = true, client = app } = {}) {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)`,
      [mod ?? '', (mod && sessionOf.get(mod)) ?? '']);
    const out = await body(client);
    await client.query(commit ? 'COMMIT' : 'ROLLBACK');
    return out;
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
}
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const ROUTED = { code: '42501', constraint: 'report_routed' };
const PARTY = { code: '42501', constraint: 'report_party' };
/** The door, pressed for real (committed). */
const decide = (mod, id, status = 'resolved', note = 'تمت المعالجة') =>
  asMod(mod, (c) => c.query('SELECT report_resolve($1, $2::report_status, $3)', [id, status, note]));
/** The door, probed: its answer as a refusal or null, and nothing kept. */
const doorSays = (mod, id, status = 'dismissed') =>
  refusalOf(() => asMod(mod, (c) => c.query('SELECT report_resolve($1, $2::report_status)', [id, status]), { commit: false }));
const listed = (fn, mod, ids) => asMod(mod, async (c) => (await c.query(`SELECT ${fn}($1::uuid[]) AS id`, [ids])).rows.map((r) => r.id).sort(), { commit: false });
const routedFor = (mod, ids) => listed('reports_routed_away', mod, ids);
const partyFor = (mod, ids) => listed('reports_party_to', mod, ids);
const despiteFor = (mod, ids) => listed('reports_decidable_despite_tie', mod, ids);
/** [despite-the-tie, routed-away] for one moderator, asked one after the other (the two share a connection). */
const lists = async (mod, ids) => { const d = await despiteFor(mod, ids); const r = await routedFor(mod, ids); return [d, r]; };
const row = async (id) => (await db.query(
  `SELECT status::text AS status, resolved_by, resolution_note, decided_in_conflict_at IS NOT NULL AS flagged FROM reports WHERE id = $1`, [id])).rows[0];
const events = async (id) => (await db.query(
  `SELECT status::text, payload FROM outbox WHERE event_type = 'report.decided_in_conflict' AND aggregate_id = $1 ORDER BY created_at, id`, [String(id)])).rows;
const predicate = async (fn, ...args) => (await db.query(`SELECT ${fn}(${args.map((_, i) => `$${i + 1}`)}) AS v`, args)).rows[0].v;
/** M reported X: a tie the MODERATOR made, in the one direction accounts_related counts. */
const tie = (mod, x) => report({ reporter_id: mod, reported_id: x });

// ---------------------------------------------------------------------------

describe('D  deadlock permits, and the decision is recorded and told', () => {
  test('the only moderator is tied to the reported party: the card says so, the door decides, the record and the event are written', async () => {
    await world();
    const M = await moderator(), P = await account(), A = await account();
    await tie(M, P);
    const R = await report({ reporter_id: A, reported_id: P });
    assert.deepEqual(await despiteFor(M, [R]), [R], 'the card is told the report is decidable despite the tie');
    assert.deepEqual(await routedFor(M, [R]), [], 'and not that it is routed away');
    assert.equal(await doorSays(M, R), null, 'the door does not refuse');

    await decide(M, R, 'resolved', 'تم الحجب');
    assert.deepEqual(await row(R), { status: 'resolved', resolved_by: M, resolution_note: 'تم الحجب', flagged: true });
    const ev = await events(R);
    assert.deepEqual(ev.map((e) => e.status), ['pending']);
    assert.deepEqual(ev[0].payload, { report: R, by: M, status: 'resolved' }, 'the event names the report, who decided and how, and nobody else');
    // The rest of the door still runs: the reporter is told the report was looked at (0387), the one who is tied or not.
    assert.equal((await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = $1', [A])).rows[0].n, 1, 'the reporter was not told');
  });

  test('every status the door takes is permitted and flagged at deadlock: a dismissal, a closing, and a reopen', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    for (const status of ['dismissed', 'resolved', 'pending']) {
      const R = await report({ reporter_id: await account(), reported_id: P });
      await decide(M, R, status);
      assert.equal((await row(R)).flagged, true, status);
      assert.equal((await events(R)).length, 1, status);
    }
  });

  test('the flag is a fact about the moment: a reopen keeps it, and a free moderator\'s later decision does not wipe it', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    await decide(M, R, 'resolved');
    await decide(M, R, 'pending');
    assert.deepEqual(await row(R), { status: 'pending', resolved_by: null, resolution_note: 'تمت المعالجة', flagged: true });
    const F = await moderator();                                // a moderator tied to nobody appears: the next decision is not a deadlock one
    await decide(F, R, 'dismissed');
    assert.deepEqual(await row(R), { status: 'dismissed', resolved_by: F, resolution_note: 'تمت المعالجة', flagged: true }, 'the record that one decision was made while tied is kept');
    assert.equal((await events(R)).length, 2, 'one event for each decision made while tied, and none for the free one');
  });

  test('a decision with a takedown at deadlock takes the content down as it does for anybody (the door is the same door)', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P, kind: 'good' });
    // `good` has an automatic takedown but this report names no row: the refusal that comes AFTER the permit proves the permit let the call in.
    assert.deepEqual(await refusalOf(() => asMod(M, (c) => c.query(`SELECT report_resolve($1, 'resolved', NULL, true)`, [R]), { commit: false })),
      { code: '23514', constraint: 'takedown_target_required' });
    assert.equal((await row(R)).flagged, false, 'a refused call writes nothing');
  });
});

describe('F  a free moderator exists: the tied one is refused, and nothing is written', () => {
  test('the tied moderator is refused report_routed; the free one decides; no flag and no event for either', async () => {
    await world();
    const M = await moderator(), F = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    assert.deepEqual(await routedFor(M, [R]), [R], 'the card says routed');
    assert.deepEqual(await despiteFor(M, [R]), [], 'and not decidable despite the tie');
    assert.deepEqual(await refusalOf(() => decide(M, R)), ROUTED);
    assert.deepEqual(await row(R), { status: 'pending', resolved_by: null, resolution_note: '', flagged: false }, 'a refused press changed the report');
    assert.deepEqual(await events(R), [], 'a refused press told the owner');
    assert.deepEqual(await routedFor(F, [R]), [], 'the free moderator is routed nowhere');
    assert.deepEqual(await despiteFor(F, [R]), []);
    await decide(F, R, 'resolved');
    assert.deepEqual(await row(R), { status: 'resolved', resolved_by: F, resolution_note: 'تمت المعالجة', flagged: false });
    assert.deepEqual(await events(R), [], 'a free moderator\'s decision is not a deadlock decision');
  });

  test('a free moderator who has been REVOKED is not free: only a live one is (the permit counts the live)', async () => {
    await world();
    const M = await moderator(), F = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    assert.deepEqual(await refusalOf(() => decide(M, R)), ROUTED, 'control: with F live the tied one is refused');
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [F]);
    assert.equal(await doorSays(M, R), null, 'with F revoked nobody else is free, so the tied one decides');
    assert.deepEqual(await despiteFor(M, [R]), [R]);
  });

  test('a free moderator who is tied to a DIFFERENT report is free here: the tie is per report', async () => {
    await world();
    const M = await moderator(), F = await moderator(), P = await account(), Q = await account();
    await tie(M, P);
    await tie(F, Q);
    const mine = await report({ reporter_id: await account(), reported_id: P });
    const theirs = await report({ reporter_id: await account(), reported_id: Q });
    assert.deepEqual(await refusalOf(() => decide(M, mine)), ROUTED, 'F is tied to Q only, so F is free on this report');
    assert.deepEqual(await refusalOf(() => decide(F, theirs)), ROUTED, 'and M is free on that one');
    await decide(F, mine);
    await decide(M, theirs);
  });

  test('two moderators tied to the two parties, no third: each decides (deadlock); a free third and neither does', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator(), P = await account(), A = await account();
    await tie(M1, P);                                          // M1 is tied to the reported
    await tie(M2, A);                                          // M2 is tied to the reporter
    const R = await report({ reporter_id: A, reported_id: P });
    assert.equal(await doorSays(M1, R), null);
    assert.equal(await doorSays(M2, R), null);
    assert.deepEqual([await despiteFor(M1, [R]), await despiteFor(M2, [R])], [[R], [R]]);
    await moderator();
    assert.deepEqual(await doorSays(M1, R), ROUTED);
    assert.deepEqual(await doorSays(M2, R), ROUTED);
  });
});

describe('Z  zero live moderators does not permit', () => {
  test('the predicate says no, and `has a decider` says no, with nobody listed, and with everybody revoked', async () => {
    await world();
    const P = await account(), A = await account();
    const R = await report({ reporter_id: A, reported_id: P });
    assert.equal(await predicate('report_undecidable', R), false, 'a universal over no moderators is vacuously true; the existence clause is what refuses it');
    assert.equal(await predicate('report_has_decider', R), false, 'nobody is free either');
    const M = await moderator();
    await tie(M, P);
    assert.equal(await predicate('report_undecidable', R), true, 'CONTROL: with a live moderator who is tied, it is a deadlock');
    await db.query('UPDATE moderators SET revoked_at = now()');
    assert.equal(await predicate('report_undecidable', R), false, 'everybody revoked is zero live moderators again');
    assert.equal(await predicate('report_has_decider', R), false);
  });

  test('a report that is not there is nobody\'s deadlock, with and without moderators', async () => {
    await world();
    assert.equal(await predicate('report_undecidable', randomUUID()), false);
    await moderator();
    assert.equal(await predicate('report_undecidable', randomUUID()), false, 'a free moderator exists for a report that does not exist');
    assert.equal(await predicate('report_undecidable', null), false);
    assert.equal(await predicate('report_conflict', randomUUID(), randomUUID()), false);
  });

  // THE SEAM, THROUGH THE DOOR (the review of this batch, P-1). Zero live moderators IS reachable across `report_resolve`'s own statements: the
  // door asks `app_is_moderator()` in its first, then WAITS on the report row (`FOR UPDATE`) in its second, and asks the permit in a third, each
  // on its own snapshot. A moderator who is taken off the list while he waits finds an empty bench at the permit; the existence clause is what
  // refuses him, and a door that asked `report_has_decider` directly (a universal over nobody: true) would let a revoked moderator decide.
  // The press is held on the report row by an owner connection; the test sees it WAIT (`pg_locks`, which every role reads whole) before it
  // acts. The press goes in as a query OBJECT so the null probe does not wrap it (the waiter must be the door's own call).
  describe('the door itself: a lone tied moderator who is taken off the list while his press waits', () => {
    const pressWhileHeld = async (revokeWhileWaiting) => {
      await world();
      const A = await moderator(), U = await account(), X = await account();
      await tie(A, X);
      const R = await report({ reporter_id: U, reported_id: X });
      assert.equal(await predicate('report_undecidable', R), true, 'CONTROL: before the press he is the deadlock decider');
      const holder = new pg.Client({ connectionString: OWNER_URL }), press = new pg.Client({ connectionString: APP_URL });
      await holder.connect(); await press.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM reports WHERE id = $1 FOR UPDATE', [R]);
        await press.query('BEGIN');
        await press.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)`,
          [A, sessionOf.get(A)]);
        const pid = Number((await press.query('SELECT pg_backend_pid() AS p')).rows[0].p);
        const answer = press.query({ text: 'SELECT report_resolve($1, $2::report_status)', values: [R, 'resolved'] })
          .then(() => null, (e) => ({ code: e.code, constraint: e.constraint ?? null }));
        let waiting = 0;
        for (let i = 0; i < 150 && waiting === 0; i++) {
          waiting = Number((await db.query('SELECT count(*) FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rows[0].count);
          if (waiting === 0) await new Promise((r) => setTimeout(r, 20));
        }
        assert.equal(waiting, 1, 'the press never waited on the report row: the seam was not run');
        if (revokeWhileWaiting) await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [A]);
        await holder.query('COMMIT');
        const out = await answer;
        await press.query(out === null ? 'COMMIT' : 'ROLLBACK');
        return { out, row: await row(R), events: (await events(R)).length };
      } finally {
        await holder.query('ROLLBACK').catch(() => {}); await press.query('ROLLBACK').catch(() => {});
        await holder.end(); await press.end();
      }
    };

    test('CONTROL: held on the report row and still listed, he decides it at deadlock, flagged and told', async () => {
      const r = await pressWhileHeld(false);
      assert.equal(r.out, null, 'the wait alone changed the answer');
      assert.deepEqual([r.row.status, r.row.flagged, r.events], ['resolved', true, 1]);
    });

    test('held on the report row and taken off the list meanwhile, he is refused report_routed: the bench is empty and the existence clause does not permit it; nothing is written', async () => {
      const r = await pressWhileHeld(true);
      assert.deepEqual(r.out, ROUTED, 'a revoked moderator decided a report as a «deadlock»');
      assert.deepEqual([r.row.status, r.row.resolved_by, r.row.flagged, r.events], ['pending', null, false, 0]);
    });
  });
});

describe('P  each arm decides alone, at deadlock, and is refused beside a free moderator; a party is refused whatever the bench', () => {
  // EVERY case gets accounts of its own: a report the moderator files in one case ties its target for the others, and a fixture that shares a
  // stranger across cases quietly stops having strangers in it. `ghost` is a party who has gone (reported_id / reporter_id is NULL).
  const CASES = [
    ['the REPORTED party is one the moderator reported', true, async (M) => { const P = await account(); await tie(M, P); return report({ reporter_id: await account(), reported_id: P }); }],
    ['the REPORTER is one the moderator reported', true, async (M) => { const Q = await account(); await tie(M, Q); return report({ reporter_id: Q, reported_id: await account() }); }],
    ['the moderator IS the reported party', 'party', async (M) => report({ reporter_id: await account(), reported_id: M })],
    ['the moderator IS the reporter', 'party', async (M) => report({ reporter_id: M, reported_id: await account() })],
    ['the moderator IS the reporter and has also reported the reported party before (a party AND tied: the party refusal comes first)', 'party', async (M) => {
      const P = await account(); await tie(M, P); return report({ reporter_id: M, reported_id: P }); }],
    ['a guest reported someone the moderator reported', true, async (M) => { const P = await account(); await tie(M, P); return report({ reporter_id: null, reported_id: P }); }],
    ['the reported account is gone, and the reporter is one the moderator reported', true, async (M) => {
      const Q = await account(), ghost = await account(); await tie(M, Q);
      const id = await report({ reporter_id: Q, reported_id: ghost }); await remove(ghost); return id; }],
    ['the reporter account is gone, and the reported party is one the moderator reported', true, async (M) => {
      const P = await account(), ghost = await account(); await tie(M, P);
      const id = await report({ reporter_id: ghost, reported_id: P }); await remove(ghost); return id; }],
    ['two strangers', false, async () => report({ reporter_id: await account(), reported_id: await account() })],
    ['a guest reported a stranger', false, async () => report({ reporter_id: null, reported_id: await account() })],
    ['a stranger reported an account that is gone', false, async () => {
      const ghost = await account(); const id = await report({ reporter_id: await account(), reported_id: ghost }); await remove(ghost); return id; }],
  ];
  // `kind`: 'tied' (decides at deadlock, flagged; refused `routed` beside a free moderator), 'party' (refused `party` alone and beside one), or
  // 'free' (decides, unflagged, whatever the bench).
  for (const [name, kind0, make] of CASES) {
    const kind = kind0 === true ? 'tied' : kind0 === false ? 'free' : kind0;
    test(`${name}: ${kind}`, async () => {
      // Alone.
      await world();
      const M = await moderator();
      const R = await make(M);
      assert.deepEqual(await doorSays(M, R), kind === 'party' ? PARTY : null, 'alone');
      assert.deepEqual(await lists(M, [R]), { tied: [[R], []], party: [[], [R]], free: [[], []] }[kind]);
      assert.deepEqual(await partyFor(M, [R]), kind === 'party' ? [R] : []);
      await refusalOf(() => decide(M, R));
      assert.deepEqual([(await row(R)).flagged, (await events(R)).length, (await row(R)).status],
        { tied: [true, 1, 'resolved'], party: [false, 0, 'pending'], free: [false, 0, 'resolved'] }[kind], 'what the press wrote');
      // Beside a free moderator.
      await world();
      const M2 = await moderator();
      const R2 = await make(M2);
      await moderator();
      assert.deepEqual(await doorSays(M2, R2), { tied: ROUTED, party: PARTY, free: null }[kind], 'beside a free moderator');
      assert.deepEqual(await lists(M2, [R2]), { tied: [[], [R2]], party: [[], [R2]], free: [[], []] }[kind]);
      assert.deepEqual(await partyFor(M2, [R2]), kind === 'party' ? [R2] : []);
    });
  }
});

describe('S  the swap: a party who reported the moderator is NOT a tie, at every place the argument order is written', () => {
  // `accounts_related` is one-directional on purpose (0165): its arms are what the MODERATOR did, so a party can never make a moderator tied to
  // them by acting on the moderator. A fixture where the moderator and the party reported EACH OTHER is symmetric, and passes with the arguments
  // in either order: these are one-directional (mokawlon-3a), so a swapped argument changes the answer.
  test('the door: the party reported the moderator, the moderator reported nobody; beside a free moderator the moderator is NOT refused', async () => {
    await world();
    const M = await moderator(), X = await account();
    await moderator();                                              // a free moderator beside M: a tied M would be refused
    await report({ reporter_id: X, reported_id: M });              // X reported M: X's act, not M's
    const R = await report({ reporter_id: await account(), reported_id: X });
    assert.equal(await doorSays(M, R), null, 'M is not tied to X by anything M did');
    await decide(M, R);
    assert.deepEqual([(await row(R)).flagged, (await events(R)).length], [false, 0], 'and the decision is an ordinary one');
  });

  test('the door, alone: the same fixture, the only moderator: decided, and NOT flagged (a swapped order would flag it)', async () => {
    await world();
    const M = await moderator(), X = await account();
    await report({ reporter_id: X, reported_id: M });
    const R = await report({ reporter_id: await account(), reported_id: X });
    await decide(M, R);
    assert.deepEqual([(await row(R)).flagged, (await events(R)).length], [false, 0]);
    // And the reporter side, the same way round: the party who is the REPORTER reported the moderator.
    const R2 = await report({ reporter_id: X, reported_id: await account() });
    await decide(M, R2);
    assert.deepEqual([(await row(R2)).flagged, (await events(R2)).length], [false, 0]);
  });

  test('the card: a party who reported the moderator is in neither list', async () => {
    await world();
    const M = await moderator(), X = await account();
    await report({ reporter_id: X, reported_id: M });
    const R = await report({ reporter_id: await account(), reported_id: X });
    const R2 = await report({ reporter_id: X, reported_id: await account() });
    assert.deepEqual([await routedFor(M, [R, R2]), await despiteFor(M, [R, R2])], [[], []]);
    // CONTROL: the other direction, the moderator reported them, is named by the list that fits the state (alone: despite the tie).
    const Y = await account();
    await report({ reporter_id: M, reported_id: Y });
    const R3 = await report({ reporter_id: await account(), reported_id: Y });
    assert.deepEqual([await routedFor(M, [R, R2, R3]), await despiteFor(M, [R, R2, R3])], [[], [R3]]);
  });

  test('`has a decider`: a moderator whom a party reported is FREE, so a tied moderator is refused beside them', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator(), X = await account();
    await report({ reporter_id: X, reported_id: M2 });             // X reported M2: M2 is free on a report about X
    await tie(M1, X);                                               // M1 reported X: M1 is tied
    const R = await report({ reporter_id: await account(), reported_id: X });
    assert.equal(await predicate('report_has_decider', R), true, 'M2 is free');
    assert.equal(await predicate('report_undecidable', R), false);
    assert.deepEqual(await doorSays(M1, R), ROUTED);
  });

  test('the predicate itself: the moderator\'s id is the FIRST argument, so only what the moderator did counts', async () => {
    await world();
    const M = await moderator(), X = await account(), Y = await account();
    await tie(M, Y);                                                // M reported Y
    await report({ reporter_id: X, reported_id: M });              // X reported M
    const onY = await report({ reporter_id: await account(), reported_id: Y });
    const onX = await report({ reporter_id: await account(), reported_id: X });
    assert.equal(await predicate('report_conflict', M, onY), true);
    assert.equal(await predicate('report_conflict', M, onX), false);
    assert.equal(await predicate('report_conflict', X, onY), false, 'asked the other way round, with X in the moderator\'s place, M\'s own tie is nobody\'s');
  });
});

/** A bench of live moderators, each by ROLE on ONE report: 'party-reported' (the moderator IS the reported party), 'party-reporter' (IS the reporter),
 *  'tied' (reported the reported party: tied by their own act, not a party), 'free' (tied to nothing). Answers the moderators and the report. */
async function bench(roles) {
  await world();
  const mods = [];
  for (const role of roles) mods.push({ role, id: await moderator() });
  const reporter = mods.find((m) => m.role === 'party-reporter')?.id ?? await account();
  const reported = mods.find((m) => m.role === 'party-reported')?.id ?? await account();
  for (const m of mods) if (m.role === 'tied') await tie(m.id, reported);
  return { mods, R: await report({ reporter_id: reporter, reported_id: reported }) };
}

describe('X  a party never decides, whatever the bench; at deadlock the OTHER tied moderator does', () => {
  test('a lone moderator who is the reported party: refused report_party for every status and with a takedown, nothing written, the card says party', async () => {
    const { mods: [{ id: M }], R } = await bench(['party-reported']);
    for (const status of ['resolved', 'dismissed', 'pending']) {
      assert.deepEqual(await refusalOf(() => decide(M, R, status)), PARTY, status);
    }
    assert.deepEqual(await refusalOf(() => asMod(M, (c) => c.query(`SELECT report_resolve($1, 'resolved', NULL, true)`, [R]), { commit: false })), PARTY,
      'the party refusal comes before the takedown is looked at');
    assert.deepEqual(await row(R), { status: 'pending', resolved_by: null, resolution_note: '', flagged: false });
    assert.deepEqual(await events(R), []);
    assert.deepEqual([await routedFor(M, [R]), await partyFor(M, [R]), await despiteFor(M, [R])], [[R], [R], []]);
  });

  test('a moderator who is a party AND a moderator who is tied, nobody free: the tied one decides (flagged), the party is refused; `has a decider` does not count the party', async () => {
    const { mods: [P, T], R } = await bench(['party-reporter', 'tied']);
    assert.equal(await predicate('report_has_decider', R), false, 'a party is not a decider, and a tied moderator is not free');
    assert.equal(await predicate('report_undecidable', R), true, 'so it is a deadlock');
    assert.equal(await predicate('report_nobody_may_decide', R), false, 'and somebody may decide: the tied one');
    assert.deepEqual(await refusalOf(() => decide(P.id, R)), PARTY);
    assert.deepEqual(await row(R), { status: 'pending', resolved_by: null, resolution_note: '', flagged: false });
    assert.deepEqual([await lists(T.id, [R]), await partyFor(T.id, [R])], [[[R], []], []]);
    assert.deepEqual([await lists(P.id, [R]), await partyFor(P.id, [R])], [[[], [R]], [R]]);
    await decide(T.id, R, 'resolved');
    assert.deepEqual(await row(R), { status: 'resolved', resolved_by: T.id, resolution_note: 'تمت المعالجة', flagged: true });
    assert.deepEqual((await events(R)).map((e) => e.payload.by), [T.id], 'the event names the tied moderator who decided, never the party');
  });

  test('a moderator who is a party AND a free moderator: the free one decides unflagged; the party is refused; it is no deadlock', async () => {
    const { mods: [P, F], R } = await bench(['party-reported', 'free']);
    assert.deepEqual([await predicate('report_has_decider', R), await predicate('report_undecidable', R)], [true, false]);
    assert.deepEqual(await refusalOf(() => decide(P.id, R)), PARTY);
    await decide(F.id, R);
    assert.deepEqual(await row(R), { status: 'resolved', resolved_by: F.id, resolution_note: 'تمت المعالجة', flagged: false });
    assert.deepEqual(await events(R), []);
  });

  test('the party is a party on EITHER side, and a NULL moderator is nobody\'s', async () => {
    await world();
    const M = await moderator(), X = await account();
    const asReported = await report({ reporter_id: X, reported_id: M });
    const asReporter = await report({ reporter_id: M, reported_id: X });
    const neither = await report({ reporter_id: X, reported_id: await account() });
    assert.deepEqual([await predicate('report_is_party', M, asReported), await predicate('report_is_party', M, asReporter), await predicate('report_is_party', M, neither)], [true, true, false]);
    assert.deepEqual([await predicate('report_is_party', X, asReported), await predicate('report_is_party', X, neither)], [true, true], 'the identity is symmetric: it is one person');
    assert.equal(await predicate('report_is_party', null, asReported), false);
    const guest = await report({ reporter_id: null, reported_id: M });
    assert.equal(await predicate('report_is_party', null, guest), false, 'a guest reporter (NULL) is nobody\'s party');
    assert.equal(await predicate('report_is_party', M, randomUUID()), false);
  });

  // The whole matrix, each cell asked of the door, the predicates and the card's reads, against an answer written here from the rules and not from the SQL:
  //   a PARTY is refused report_party; a TIED moderator decides iff nobody is free; a FREE one decides.
  //   has a decider = somebody is free; undecidable = a live moderator and nobody free; nobody may decide = a live moderator and every one a party.
  const BENCHES = [
    ['party-reported'], ['party-reporter'], ['party-reported', 'party-reporter'], ['party-reported', 'tied'], ['party-reporter', 'tied'],
    ['party-reported', 'free'], ['party-reporter', 'free'], ['party-reported', 'tied', 'free'], ['tied'], ['tied', 'tied'], ['tied', 'free'], ['free'],
    ['party-reported', 'party-reporter', 'free'], ['party-reported', 'party-reporter', 'tied'],
  ];
  for (const roles of BENCHES) {
    test(`the bench [${roles.join(', ')}], asked of every moderator and every predicate`, async () => {
      const { mods, R } = await bench(roles);
      const free = roles.includes('free');
      const allParties = roles.every((r) => r.startsWith('party'));
      assert.deepEqual([await predicate('report_has_decider', R), await predicate('report_undecidable', R), await predicate('report_nobody_may_decide', R)],
        [free, !free, allParties]);
      for (const m of mods) {
        const party = m.role.startsWith('party');
        assert.deepEqual(await doorSays(m.id, R), party ? PARTY : m.role === 'tied' && free ? ROUTED : null, `the door, ${m.role}`);
        const [despite, routed] = await lists(m.id, [R]);
        assert.deepEqual([despite, routed, await partyFor(m.id, [R])],
          [m.role === 'tied' && !free ? [R] : [], party || (m.role === 'tied' && free) ? [R] : [], party ? [R] : []], `the card, ${m.role}`);
      }
    });
  }
});

describe('Y  the net: every live moderator is a party, so nobody may decide it; the worker raises it once a day and the owner\'s inbox reads it', () => {
  const raise = async () => Number((await worker.query('SELECT reports_undecided_alert() AS n')).rows[0].n);
  const sweep = async (limit = 200) => Number((await worker.query('SELECT owner_alerts_sweep($1) AS n', [limit])).rows[0].n);
  const noDecider = async (id) => (await db.query(
    `SELECT status::text, payload FROM outbox WHERE event_type = 'report.no_decider' AND aggregate_id = $1 ORDER BY created_at, id`, [String(id)])).rows;
  const drain = async () => { for (let i = 0; i < 100 && (await sweep()) > 0; i++) { /* what other files left waiting, while nobody is marked */ } };
  const NET = { title: 'بلاغ لا يبتّ فيه أحد', body: 'لا يوجد مشرف ليس طرفًا في بلاغ بانتظار القرار ليبتّ فيه. يُرجى متابعته.' };
  const inbox = async (acct) => (await db.query(
    `SELECT type::text, title, body, opens::text, target_type::text, target_id, actor_id, by_system FROM notifications WHERE account_id = $1 AND title = $2`, [acct, NET.title])).rows;

  test('the predicate: a live moderator and every one of them a party; not with a non-party among them, not with nobody, and a revoked one does not count either way', async () => {
    let b = await bench(['party-reported', 'party-reporter']);
    assert.equal(await predicate('report_nobody_may_decide', b.R), true);
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [b.mods[1].id]);
    assert.equal(await predicate('report_nobody_may_decide', b.R), true, 'one live moderator, a party: nobody may decide');
    b = await bench(['party-reported']);
    const stranger = await moderator();
    assert.equal(await predicate('report_nobody_may_decide', b.R), false, 'a live moderator who is not a party may');
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [stranger]);
    assert.equal(await predicate('report_nobody_may_decide', b.R), true, 'REVOKED, the stranger does not count: it is the party alone again');
    await db.query('UPDATE moderators SET revoked_at = now()');
    assert.equal(await predicate('report_nobody_may_decide', b.R), false, 'nobody live at all: the net does not speak of an empty bench');
  });

  test('the worker raises a pending report whose every live moderator is a party, once; the owner reads ONE notice, naming nobody, opening the reports queue; the event is done', async () => {
    await world(); await drain();
    const owner = await account('المالك', { is_platform: true });
    const M1 = await moderator(), M2 = await moderator();
    const R = await report({ reporter_id: M2, reported_id: M1 });
    assert.equal(await raise(), 1);
    assert.deepEqual((await noDecider(R)).map((e) => [e.status, e.payload]), [['pending', { report: R }]], 'the event names the report and nobody else');
    assert.equal(await raise(), 0, 'a rolling 24 hours: not again');
    assert.equal(await sweep(), 1);
    assert.deepEqual(await inbox(owner), [{ type: 'moderation', title: NET.title, body: NET.body, opens: 'reportQueue', target_type: null, target_id: null, actor_id: null, by_system: true }]);
    for (const m of [M1, M2]) assert.deepEqual(await inbox(m), [], 'a moderator who is not marked was told');
    assert.ok(![R, M1, M2].some((x) => (NET.body).includes(x)));
    assert.deepEqual((await noDecider(R)).map((e) => e.status), ['done']);
    assert.equal(await raise(), 0, 'done, the rolling day still holds (it reads the outbox by when it was written, whatever its status)');
    assert.equal(await sweep(), 0);
    // A day later it is raised again, and told again.
    await db.query(`UPDATE outbox SET created_at = now() - interval '25 hours' WHERE event_type = 'report.no_decider' AND aggregate_id = $1`, [String(R)]);
    assert.equal(await raise(), 1, 'past the rolling day it is raised again');
    assert.equal(await sweep(), 1);
    assert.equal((await inbox(owner)).length, 2);
  });

  // THE ONCE-A-DAY RULE HAS THE GRAIN OF ITS KEY (the review's P-4): once per REPORT, not once for the sweep. This test holds it by itself: two stuck
  // reports of ONE bench go out in one sweep, as two events and two notices, and the next sweep raises neither. The rule that forgets WHICH report
  // (one no_decider row in 24 hours silences every report) raises one of the two here, whatever other tests left in the outbox: the ids are new.
  test('two stuck reports, one sweep: two events and two notices in the owner\'s inbox, one each; the next sweep raises and tells nothing', async () => {
    await world(); await drain();
    const owner = await account('المالك', { is_platform: true });
    const M1 = await moderator(), M2 = await moderator();
    const R1 = await report({ reporter_id: M2, reported_id: M1 });
    const R2 = await report({ reporter_id: M1, reported_id: M2 });
    assert.equal(await raise(), 2, 'a rule that forgets WHICH report it raised raises one of the two');
    assert.deepEqual([(await noDecider(R1)).length, (await noDecider(R2)).length], [1, 1], 'one event for each report');
    assert.equal(await sweep(), 2, 'both events are taken');
    const notices = await inbox(owner);
    assert.equal(notices.length, 2, 'one notice for each stuck report');
    assert.deepEqual(notices.map((n) => [n.title, n.body, n.opens]), [[NET.title, NET.body, 'reportQueue'], [NET.title, NET.body, 'reportQueue']]);
    assert.equal(await raise(), 0, 'the next sweep, inside the rolling day: neither report is raised again');
    assert.equal(await sweep(), 0, 'and nothing is told again');
    assert.equal((await inbox(owner)).length, 2);
    assert.deepEqual([(await noDecider(R1)).length, (await noDecider(R2)).length], [1, 1], 'no third event');
  });

  test('a report that someone may decide is never raised: a non-party moderator, free or tied, a closed report, a bench of more than two, nobody live', async () => {
    await world(); await drain();
    // one live moderator, a party of ANOTHER report only: this one has a non-party decider in him
    const M = await moderator();
    await report({ reporter_id: await account(), reported_id: await account() });
    assert.equal(await raise(), 0, 'a report that names no live moderator');
    const own = await report({ reporter_id: M, reported_id: await account() });
    assert.equal(await raise(), 1, 'CONTROL: the lone moderator is a party of this one');
    await db.query(`UPDATE reports SET status = 'resolved', resolved_at = now() WHERE id = $1`, [own]);
    await db.query(`DELETE FROM outbox WHERE event_type = 'report.no_decider'`);
    assert.equal(await raise(), 0, 'a closed report is not waiting for anyone');
    // two live moderators, one a party and one not
    const F = await moderator();
    await report({ reporter_id: M, reported_id: await account() });
    assert.equal(await raise(), 0, 'beside a non-party moderator the party is not alone');
    await moderator();
    assert.equal(await raise(), 0, 'three live moderators cannot all be parties');
    await db.query('UPDATE moderators SET revoked_at = now()');
    assert.equal(await raise(), 0, 'nobody live: not the net\'s to speak of');
    void F;
  });

  test('a guest reporter and a lone moderator who is the reported party is the net too; and a revoked moderator is not a bench', async () => {
    await world(); await drain();
    const M = await moderator(), gone = await moderator();
    await db.query('UPDATE moderators SET revoked_at = now() WHERE account_id = $1', [gone]);
    const R = await report({ reporter_id: null, reported_id: M });
    assert.equal(await raise(), 1);
    assert.equal((await noDecider(R)).length, 1);
  });

  test('the worker\'s alone: the app and the analytics login are refused by name, and the worker may run it', async () => {
    for (const [name, client] of [['mokawlon_app', app], ['mokawlon_ro', ro]]) {
      await client.query('BEGIN');
      try { await assert.rejects(() => client.query('SELECT reports_undecided_alert()'), (e) => e.code === '42501', name); } finally { await client.query('ROLLBACK'); }
    }
    await world();
    assert.equal(Number((await worker.query('SELECT reports_undecided_alert() AS n')).rows[0].n), 0);
  });
});

describe('R  the card reads what the door does, case by case', () => {
  test('on every case and both states, the door refuses exactly where the card says routed, and permits-and-flags exactly where it says despite-the-tie', async () => {
    const disagree = [];
    for (const state of ['alone', 'with a free moderator']) {
      await world();
      const M = await moderator();
      if (state !== 'alone') await moderator();
      const P = await account(), Q = await account(), T = await account();
      await tie(M, P); await tie(M, Q);
      await report({ reporter_id: T, reported_id: M });
      const cases = {
        'reported is tied': await report({ reporter_id: await account(), reported_id: P }),
        'reporter is tied': await report({ reporter_id: Q, reported_id: await account() }),
        'moderator is the reported': await report({ reporter_id: await account(), reported_id: M }),
        'moderator is the reporter': await report({ reporter_id: M, reported_id: await account() }),
        'strangers': await report({ reporter_id: await account(), reported_id: await account() }),
        'a party who reported the moderator': await report({ reporter_id: await account(), reported_id: T }),
      };
      const ids = Object.values(cases);
      const [routed, despite] = [new Set(await routedFor(M, ids)), new Set(await despiteFor(M, ids))];
      const party = new Set(await partyFor(M, ids));
      assert.ok([...routed].every((i) => !despite.has(i)), 'a report is in both lists');
      assert.ok([...party].every((i) => routed.has(i)), 'a party is always routed away: the door refuses them');
      for (const [what, id] of Object.entries(cases)) {
        const said = await doorSays(M, id);
        const refused = said !== null;
        if (refused !== routed.has(id)) disagree.push(`${state}, ${what}: door refuses ${refused}, card routed ${routed.has(id)}`);
        if ((said?.constraint === 'report_party') !== party.has(id)) disagree.push(`${state}, ${what}: door says ${said?.constraint}, card party ${party.has(id)}`);
        const had = (await events(id)).length;
        await decide(M, id).catch(() => {});
        const permittedAndFlagged = (await row(id)).flagged;
        if (permittedAndFlagged !== despite.has(id)) disagree.push(`${state}, ${what}: door flags ${permittedAndFlagged}, card despite ${despite.has(id)}`);
        if ((await events(id)).length - had !== (despite.has(id) ? 1 : 0)) disagree.push(`${state}, ${what}: event count`);
      }
      assert.ok(routed.size + despite.size >= 4 && party.size === 2, 'the fixture has to hold tied cases and both party cases or the test passes vacuously');
    }
    assert.deepEqual(disagree, [], 'the card and the button disagree');
  });

  test('only an elevated moderator is answered, by either list', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    assert.deepEqual(await despiteFor(M, [R]), [R], 'control');
    const user = await account();
    sessionOf.set(user, (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [user])).rows[0].id);
    const listedOnly = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [listedOnly]);      // listed, never stepped up
    sessionOf.set(listedOnly, (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [listedOnly])).rows[0].id);
    // The callers below are TIED, by their own act (they reported the reported party), so that an un-gated list would name the report for
    // them; an untied stranger is answered nothing whatever the gate says, and a test on strangers only would leave the gate untested.
    await report({ reporter_id: user, reported_id: P });
    await report({ reporter_id: listedOnly, reported_id: P });
    // And parties of a report of their own (the user reported the listed moderator), for the party list's gate.
    const theirs = await report({ reporter_id: user, reported_id: listedOnly });
    for (const who of [user, listedOnly, null]) {
      assert.deepEqual([await despiteFor(who, [R]), await routedFor(who, [R]), await partyFor(who, [theirs])], [[], [], []], `deadlocked, ${who}`);
    }
    assert.deepEqual(await routedFor(user, [theirs]), [], 'the user is a party of it and is no moderator');
    // And beside a free moderator, where the other list is the one that would name it.
    await moderator();
    assert.deepEqual(await routedFor(M, [R]), [R], 'control: the tied moderator is routed away now');
    for (const who of [user, listedOnly, null]) {
      assert.deepEqual([await despiteFor(who, [R]), await routedFor(who, [R]), await partyFor(who, [theirs])], [[], [], []], `with a free moderator, ${who}`);
    }
  });

  test('at most 100 ids are answered: the 100th is, the 101st is not', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    const strangers = (n) => Array.from({ length: n }, () => randomUUID());
    assert.deepEqual(await despiteFor(M, [...strangers(99), R]), [R]);
    assert.deepEqual(await despiteFor(M, [...strangers(100), R]), []);
    await moderator();                                               // a free moderator now: the same ids are routed, and the bound is the same
    assert.deepEqual(await routedFor(M, [...strangers(99), R]), [R]);
    assert.deepEqual(await routedFor(M, [...strangers(100), R]), []);
    const own = await report({ reporter_id: M, reported_id: await account() });
    assert.deepEqual(await partyFor(M, [...strangers(99), own]), [own]);
    assert.deepEqual(await partyFor(M, [...strangers(100), own]), [], 'the party list is bounded the same');
  });

  test('they give back report ids and nothing else; no ids, a NULL among them and ids that are no report are nothing wrong', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    for (const fn of ['reports_routed_away(uuid[])', 'reports_decidable_despite_tie(uuid[])', 'reports_party_to(uuid[])']) {
      const { rows: [f] } = await db.query(
        `SELECT prorettype::regtype::text AS ret, proretset, prosecdef, provolatile, proconfig::text AS conf, pronargs FROM pg_proc WHERE oid = $1::regprocedure`, [fn]);
      assert.deepEqual({ ret: f.ret, set: f.proretset, definer: f.prosecdef, volatility: f.provolatile, args: f.pronargs }, { ret: 'uuid', set: true, definer: true, volatility: 's', args: 1 }, fn);
      assert.match(f.conf, /search_path=public/);
    }
    assert.deepEqual(await despiteFor(M, []), []);
    assert.deepEqual(await asMod(M, async (c) => (await c.query('SELECT reports_decidable_despite_tie(NULL::uuid[]) AS id')).rows, { commit: false }), []);
    assert.deepEqual(await asMod(M, async (c) => (await c.query('SELECT reports_decidable_despite_tie(ARRAY[NULL, $1]::uuid[]) AS id', [R])).rows.map((r) => r.id), { commit: false }), [R]);
    assert.deepEqual(await despiteFor(M, [randomUUID()]), []);
    const rows = await asMod(M, async (c) => (await c.query('SELECT * FROM reports_decidable_despite_tie($1::uuid[])', [[R]])).rows, { commit: false });
    assert.deepEqual(rows.map((r) => Object.keys(r)), [['reports_decidable_despite_tie']], 'one column, the id');
  });
});

describe('what stays as it was', () => {
  test('report_restore keeps W unchanged: a tied moderator is refused it at deadlock too (the owner asked for the DECISION)', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    assert.equal(await doorSays(M, R), null, 'control: at this very deadlock the tied moderator MAY decide');
    assert.deepEqual(await refusalOf(() => asMod(M, (c) => c.query('SELECT report_restore($1)', [R]), { commit: false })), ROUTED);
  });

  test('report_restore still says report_routed to a PARTY too (its tie arm covers the identity), and the party refusal is report_resolve\'s own', async () => {
    await world();
    const M = await moderator();
    const R = await report({ reporter_id: await account(), reported_id: M });
    assert.deepEqual(await refusalOf(() => asMod(M, (c) => c.query('SELECT report_restore($1)', [R]), { commit: false })), ROUTED);
    assert.deepEqual(await doorSays(M, R), PARTY);
  });

  test('a moderator who has not stepped up is still refused first, by name, tied or not', async () => {
    await world();
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    sessionOf.delete(M);
    assert.deepEqual(await doorSays(M, R), { code: '42501', constraint: 'moderator_elevated' });
  });

  test('a report that is not there is the same answer as before', async () => {
    await world();
    const M = await moderator();
    assert.deepEqual(await refusalOf(() => decide(M, randomUUID())), { code: '23503', constraint: 'report_missing' });
  });
});

describe('N  the owner is told, in the owner\'s inbox, after a write made as production makes it', () => {
  const sweep = async (limit = 200) => Number((await worker.query('SELECT owner_alerts_sweep($1) AS n', [limit])).rows[0].n);
  const inbox = async (acct) => (await db.query(
    `SELECT type::text, title, body, opens::text, target_type::text, target_id, actor_id, by_system
       FROM notifications WHERE account_id = $1 AND title = $2 ORDER BY created_at, id`, [acct, NOTICE.title])).rows;
  const told = { type: 'moderation', title: NOTICE.title, body: NOTICE.body, opens: 'reportQueue', target_type: null, target_id: null, actor_id: null, by_system: true };

  test('one moderation notice to each marked, living account except the moderator who decided; it opens the reports queue; it names nobody; its push is queued', async () => {
    await world();
    for (let i = 0; i < 100 && (await sweep()) > 0; i++) { /* drain what other files left waiting, while nobody is marked */ }
    const owner = await account('المالك', { is_platform: true });
    const gone = await account('مالك محذوف', { is_platform: true });
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    const plain = await account('مستخدم');
    const M = await moderator({ is_platform: true });             // marked too: they are not told what they did themselves
    const P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    await decide(M, R);                                            // the app's login, a moderator on a live elevation: not the loader
    assert.deepEqual((await events(R)).map((e) => e.status), ['pending'], 'the decision did not write its event, so the sweep below would prove nothing');

    assert.equal(await sweep(), 1, 'the sweep took the event and nothing else');
    assert.deepEqual(await inbox(owner), [told]);
    assert.deepEqual(await inbox(M), [], 'the moderator who decided was told of their own decision');
    assert.deepEqual(await inbox(gone), [], 'a deleted account was told');
    assert.deepEqual(await inbox(plain), [], 'an unmarked account was told');
    assert.deepEqual((await events(R)).map((e) => e.status), ['done']);
    const [n] = (await db.query('SELECT id, body FROM notifications WHERE account_id = $1 AND title = $2', [owner, NOTICE.title])).rows;
    assert.ok(!n.body.includes(R) && !n.body.includes(P) && !n.body.includes(M) && !/\d{6,}/.test(n.body), 'the notice names a report, a party or a moderator');
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM outbox WHERE event_type = 'notification.created' AND aggregate_id = $1`, [String(n.id)])).rows[0].n, 1, 'the notice\'s push was not queued');
    assert.equal(await sweep(), 0, 'a second sweep found something to take');
    assert.equal((await inbox(owner)).length, 1, 'the owner was told twice');
  });

  test('a decision that is NOT a deadlock one tells nobody: a refused press and a free moderator\'s decision leave the owner\'s inbox empty', async () => {
    await world();
    for (let i = 0; i < 100 && (await sweep()) > 0; i++) { /* drain */ }
    const owner = await account('المالك', { is_platform: true });
    const M = await moderator(), F = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    assert.deepEqual(await refusalOf(() => decide(M, R)), ROUTED);
    await decide(F, R);
    assert.equal(await sweep(), 0);
    assert.deepEqual(await inbox(owner), []);
  });

  test('nobody marked: the event is done and nobody is told (an alert is news; nothing waits for a marker to appear)', async () => {
    await world();
    for (let i = 0; i < 100 && (await sweep()) > 0; i++) { /* drain */ }
    const M = await moderator(), P = await account();
    await tie(M, P);
    const R = await report({ reporter_id: await account(), reported_id: P });
    await decide(M, R);
    assert.equal(await sweep(), 1);
    assert.deepEqual((await events(R)).map((e) => e.status), ['done']);
  });

  test('the sweep is the worker\'s alone, and the index it reads holds the fourth and fifth kinds while they wait', async () => {
    await assert.rejects(() => app.query('SELECT owner_alerts_sweep(1)'), (e) => e.code === '42501');
    await assert.rejects(() => ro.query('SELECT owner_alerts_sweep(1)'), (e) => e.code === '42501');
    const def = (await db.query(`SELECT pg_get_indexdef('outbox_owner_alerts'::regclass) AS v`)).rows[0].v;
    for (const k of ['account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider', 'report.decided_in_conflict', 'report.no_decider']) {
      assert.ok(def.includes(`'${k}'::text`), `the index leaves out ${k}`);
    }
  });
});

describe('G  who may call what, the volatility the argument rests on, and the insert guard', () => {
  const holders = async (sig) => (await db.query(
    `SELECT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE a.grantee::regrole::text END AS who
       FROM pg_proc p, aclexplode(p.proacl) a
      WHERE p.oid = $1::regprocedure AND a.grantee <> p.proowner AND a.privilege_type = 'EXECUTE' ORDER BY 1`, [sig])).rows.map((r) => r.who);

  test('the predicate is nobody\'s but the owner\'s (it would hand any caller the conflict graph); the two reads and the door are the app\'s', async () => {
    for (const sig of ['report_conflict(uuid,uuid)', 'report_is_party(uuid,uuid)', 'report_has_decider(uuid)', 'report_undecidable(uuid)', 'report_nobody_may_decide(uuid)']) {
      assert.deepEqual(await holders(sig), [], sig);
    }
    for (const sig of ['reports_routed_away(uuid[])', 'reports_decidable_despite_tie(uuid[])', 'reports_party_to(uuid[])', 'report_resolve(uuid,report_status,text,boolean)']) {
      assert.deepEqual(await holders(sig), ['mokawlon_app'], sig);
    }
    assert.deepEqual(await holders('owner_alerts_sweep(integer)'), ['mokawlon_worker']);
    assert.deepEqual(await holders('reports_undecided_alert()'), ['mokawlon_worker']);
    for (const [name, client] of [['mokawlon_app', app], ['mokawlon_worker', worker], ['mokawlon_ro', ro]]) {
      for (const call of ['SELECT report_conflict($1, $1)', 'SELECT report_is_party($1, $1)', 'SELECT report_has_decider($1)', 'SELECT report_undecidable($1)', 'SELECT report_nobody_may_decide($1)']) {
        await client.query('BEGIN');
        try { await assert.rejects(() => client.query(call, [randomUUID()]), (e) => e.code === '42501', `${name}: ${call}`); } finally { await client.query('ROLLBACK'); }
      }
    }
    for (const [name, client] of [['mokawlon_worker', worker], ['mokawlon_ro', ro]]) {
      for (const fn of ['reports_decidable_despite_tie', 'reports_party_to']) {
        await client.query('BEGIN');
        try { await assert.rejects(() => client.query(`SELECT ${fn}(ARRAY[$1]::uuid[])`, [randomUUID()]), (e) => e.code === '42501', `${name}: ${fn}`); } finally { await client.query('ROLLBACK'); }
      }
    }
  });

  test('the five predicates are STABLE definers with a pinned search path: the equivalence of the zero-moderator state rests on it', async () => {
    const rows = (await db.query(
      `SELECT proname, prosecdef, provolatile, proconfig::text AS conf, pronargs, pronargdefaults FROM pg_proc
        WHERE proname IN ('report_conflict', 'report_is_party', 'report_has_decider', 'report_undecidable', 'report_nobody_may_decide') ORDER BY proname`)).rows;
    assert.deepEqual(rows.map((r) => [r.proname, r.prosecdef, r.provolatile, r.pronargs, r.pronargdefaults]),
      [['report_conflict', true, 's', 2, 0], ['report_has_decider', true, 's', 1, 0], ['report_is_party', true, 's', 2, 0],
        ['report_nobody_may_decide', true, 's', 1, 0], ['report_undecidable', true, 's', 1, 0]],
      'one overload each, no defaults (a default would drop an argument out of the null probe), STABLE (plpgsql defaults to VOLATILE)');
    for (const r of rows) assert.match(r.conf, /search_path=public/);
  });

  test('a report cannot be filed already flagged: the audit mark is the moderators\', through the door and nothing else', async () => {
    await world();
    const user = await account(), reported = await account();
    sessionOf.set(user, (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [user])).rows[0].id);
    const file = (extra) => refusalOf(async () => {
      await app.query('BEGIN');
      try {
        await app.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`, [user, sessionOf.get(user)]);
        await app.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason ${extra ? ', decided_in_conflict_at' : ''}) VALUES ($1, $2, 'profile', 'spam' ${extra ? ', now()' : ''})`, [user, reported]);
      } finally { await app.query('ROLLBACK'); }
    });
    assert.equal(await file(false), null, 'control: an ordinary filing goes through');
    assert.deepEqual(await file(true), { code: '23514', constraint: null });
  });

  test('and the loader is exempt, as it always was (a history row may carry the mark)', async () => {
    await world();
    const a = await account(), b = await account();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, decided_in_conflict_at) VALUES ($1, $2, 'profile', 'spam', now())`, [a, b]);
    } finally { await db.query('ROLLBACK'); }
  });
});
