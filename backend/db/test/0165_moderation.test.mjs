// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0165_moderation.sql`.
//
// The suspension door, and the two questions it turns out to be about.
//
// WHO MAY BE SUSPENDED is decision AC, unanswered, built as "no moderator is",
// which also protects the owner because the owner is enrolled as one.
//
// WHO MAY DO THE SUSPENDING is decision W, and the interesting half. Every arm
// of `accounts_related` bars only the direction the MODERATOR acted, because an
// arm the target can create on their own is suspension immunity they can buy:
// complain about all three moderators and nobody below the owner can touch you.
// So the arms the target CAN manufacture are recorded on the row instead, and
// the test that matters is not that the bar refuses a real conflict — it is that
// MANUFACTURING one does not bar.
//
// Which is why the expectations below are written as literals. If a test read
// which arms are barred from the same list the function reads, then moving
// `report` from the bar into the array would move the test with it and stay
// green — and `report` is the arm that already went missing once.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

let db, app, KIND, WHY, CATEGORY;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await db.query('TRUNCATE accounts, legacy_slugs, complaints, complaint_counters CASCADE');
  // Reference values are looked up rather than written down: they are fixture
  // INPUT, not an expectation, and hard-coding one couples this file to a seed
  // it does not test.
  KIND = await one(`SELECT kind::text AS v FROM report_targets ORDER BY 1 LIMIT 1`);
  WHY = await one(`SELECT reason::text AS v FROM report_reasons ORDER BY 1 LIMIT 1`);
  CATEGORY = await one(`SELECT category::text AS v FROM complaint_categories ORDER BY 1 LIMIT 1`);
});
after(async () => { await db?.end(); await app?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const row = async (sql, p = []) => (await db.query(sql, p)).rows[0];

let seq = 0;
/** A number built at run time, so no real one is ever written down here. */
const nextPhone = () => `+9665599${String(++seq).padStart(5, '0')}`;
const acct = async (over = {}) => (await db.query(
  `INSERT INTO accounts (phone, name, slug) VALUES ($1, $2, $3) RETURNING id`,
  [over.phone ?? nextPhone(), over.name ?? 'مؤسسة البناء الحديث',
   `acc-${seq}-${Math.floor(seq * 7919) % 100000}`])).rows[0].id;
const phoneOf = (id) => one(`SELECT phone AS v FROM accounts WHERE id = $1`, [id]);

const sessionOf = new Map();
async function session(who) {
  const id = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day')
     RETURNING id`, [who])).rows[0].id;
  sessionOf.set(who, id);
  return id;
}
// PRODUCTION HAS THE OWNER ENROLLED AS A MODERATOR (decision E, "both are
// mine"), and these fixtures match that deliberately. If a test here ever goes
// red because an "owner" account built without a `moderators` row turned out to
// be suspendable, the fixture is lying and the predicate is right. Do not fix it
// by weakening the refusal. (`mokawlon-3a`.)
async function elevate() {
  const mod = await acct();
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = await session(mod);
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                  VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
  return mod;
}

/** Act as somebody, for one transaction, the way the API sets its context. */
async function actingAs(who, fn, role = 'moderator') {
  await db.query('BEGIN');
  try {
    await db.query(
      `SELECT set_config('app.account_id', $1, true),
              set_config('app.role', $2, true),
              set_config('app.session_id', $3, true)`,
      [who, role, sessionOf.get(who) ?? null]);
    const r = await fn();
    await db.query('COMMIT');
    return r;
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
}
const suspend = (mod, target, reason = 'سلوك مخالف للشروط', until = null) =>
  actingAs(mod, () => db.query('SELECT account_suspend($1, $2, $3)', [target, reason, until]));
const unsuspend = (mod, target, reason = 'انتهت المدة') =>
  actingAs(mod, () => db.query('SELECT account_unsuspend($1, $2)', [target, reason]));
const logOf = async (target) => (await db.query(
  `SELECT action, reason, until, by_id, conflicts FROM account_moderation
    WHERE account_id = $1 ORDER BY at, id`, [target])).rows;
const sqlstate = (code) => (e) => {
  assert.equal(e.code, code, `expected SQLSTATE ${code}, got ${e.code}: ${e.message}`);
  return true;
};

// The relationships, each built in ONE direction only. Which direction is the
// whole subject of this file, so no helper here is symmetric.
const requestOf = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, status, published_at)
   VALUES ($1, $2, 'open', now()) RETURNING id`,
  [customer, `req-${++seq}-${Math.floor(seq * 104729) % 100000}`])).rows[0].id;
// A bid is a contractor's (0306: `trg_applications_gate` refuses an account with no contractor
// profile), so the bidder is made one first — the moderator who bid on a job was a contractor.
const applies = async (contractor, customer) => {
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT (account_id) DO NOTHING', [contractor]);
  return db.query(`INSERT INTO applications (request_id, contractor_id) VALUES ($1, $2)`,
    [await requestOf(customer), contractor]);
};
const reports = (reporter, reported) => db.query(
  `INSERT INTO reports (reporter_id, reported_id, kind, reason) VALUES ($1, $2, $3, $4)`,
  [reporter, reported, KIND, WHY]);
const complains = async (complainant, about) => db.query(
  `SELECT complaint_register($1, $2, $3::complaint_category, $4, $5, '', NULL::bytea, $6)`,
  ['مقدم الشكوى', await phoneOf(complainant), CATEGORY,
   'شكوى على حساب', 'تفاصيل الشكوى المقدمة من المستخدم', await phoneOf(about)]);
const chats = (a, b) => db.query(
  `INSERT INTO conversations (party_low, party_high)
   VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid))`,
  [a, b]);
// The party rows are NOT written here. `engagement_parties` AFTER INSERT on
// `engagements` (0050:155) already makes both, and writing them again is a
// duplicate key — the trigger being the only thing that may make them is the
// whole point of it.
async function engage(customer, contractor) {
  const req = await requestOf(customer);
  return (await db.query(
    `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1,$2,$3)
     RETURNING id`, [req, customer, contractor])).rows[0].id;
}

// ---------------------------------------------------------------------------

describe('the database can say whether an account is suspended right now', () => {
  test('a suspension with an end date stops on its own, and nobody lifts it', async () => {
    const a = await acct();
    await db.query(
      `UPDATE accounts SET suspended_at = now() - interval '9 days',
                           suspended_until = now() - interval '2 days',
                           suspension_reason = 'انتهت' WHERE id = $1`, [a]);
    assert.equal(await one(
      `SELECT account_is_suspended(a) AS v FROM accounts a WHERE a.id = $1`, [a]), false,
      'a suspension whose end date has passed is over');
    // And the columns are still set, which is exactly why nothing may read them
    // directly — the bug this function exists to make unwritable.
    assert.notEqual(await one(
      `SELECT suspended_at AS v FROM accounts WHERE id = $1`, [a]), null);
  });

  test('one with no end date does not', async () => {
    const a = await acct();
    await db.query(`UPDATE accounts SET suspended_at = now(), suspension_reason = 'مفتوح'
                     WHERE id = $1`, [a]);
    assert.equal(await one(
      `SELECT account_is_suspended(a) AS v FROM accounts a WHERE a.id = $1`, [a]), true);
  });

  test('and a live account is live, where deleted, suspended and imaginary are not', async () => {
    const live = await acct(), gone = await acct(), stopped = await acct();
    await db.query(`UPDATE accounts SET deleted_at = now() WHERE id = $1`, [gone]);
    await db.query(`UPDATE accounts SET suspended_at = now(), suspension_reason = 'x'
                     WHERE id = $1`, [stopped]);
    assert.equal(await one(`SELECT account_is_live($1) AS v`, [live]), true);
    assert.equal(await one(`SELECT account_is_live($1) AS v`, [gone]), false);
    assert.equal(await one(`SELECT account_is_live($1) AS v`, [stopped]), false);
    assert.equal(await one(
      `SELECT account_is_live('00000000-0000-7000-8000-000000000000') AS v`), false,
      'an id that is nobody must answer the same as one that is gone, or this is an oracle');
  });
});

describe('who may be suspended', () => {
  test('nobody, without a live elevation on this sign-in', async () => {
    const plain = await acct(), target = await acct();
    await session(plain);
    await assert.rejects(() => suspend(plain, target), sqlstate('42501'));
  });

  test('not a moderator — which is also how the owner is protected', async () => {
    const a = await elevate(), b = await elevate();
    await assert.rejects(() => suspend(a, b), sqlstate('42501'));
  });

  test('decision AH: the platform is refused by the column, not by the list', async () => {
    // THE ARM THAT PROVES THE MARKER IS NOT A SECOND PROXY. Before AH the owner
    // was protected only as a side effect of being ON the moderator list, and
    // the entire point of the marker is that the fact and the membership come
    // apart. So this account carries `is_platform` and NO `moderators` row at
    // all: if it refuses only while a row exists, the arm is inert and the proxy
    // never left (`mokawlon-e6`).
    const mod = await elevate(), plat = await acct();
    // UNMARKED AT THE END, and the reason is not tidiness (`mokawlon-2f`). This
    // is the only fixture in the suite that marks an account and leaves it
    // marked, so in a container that survives across runs a later run starts
    // with a platform account already present.
    //
    // IT IS HARMLESS TODAY FOR A NARROWER REASON THAN THE OBVIOUS ONE, and the
    // obvious one is not enough (`mokawlon-3a`). This account deliberately has
    // no `moderators` row, so it can never enter `complaint_has_decider`'s
    // join — but that covers the PREDICATE only. The alert's addressee lookup
    // is a separate read with no bench filter at all: it takes every account
    // with `is_platform` and no `deleted_at`, moderator or not, so a leaked
    // mark WOULD join `payload->'to'` for any alert firing afterwards. What
    // actually protects that path today is file ordering — 0130 is the only
    // file that invokes the alert or reads the addressee, and it sorts before
    // this one — plus there being no later caller at all.
    //
    // AND THERE IS A THIRD READER, which the first version of this comment
    // missed (`mokawlon-2f`). `account_suspend` tests `is_platform` on an arm
    // sitting BEFORE its bench check and not gated on it, so a leaked mark also
    // makes that account permanently unsuspendable — refusing with a different
    // message than the moderator arm, which is the one thing that would make it
    // legible if it happened. Its protection is different again: the only other
    // caller of that door is schema-audit's definer sweep, which creates its own
    // accounts and binds ids it made, so it can never name a leaked one.
    //
    // Three reads of this column, three different relationships to the bench,
    // and three different accidents keeping each one quiet — none of them a
    // property of this fixture, and a new test could change any of them
    // silently. So: unmark, and do not let the next person to mark an account
    // conclude that the bench check is what protects them; on two of the three
    // paths it does nothing at all. 0130's control already toggles both ways.
    await db.query('UPDATE accounts SET is_platform = true WHERE id = $1', [plat]);
    try {
      assert.equal(await one(
        `SELECT count(*)::int AS v FROM moderators WHERE account_id = $1`, [plat]), 0,
        'the proof depends on there being no moderators row for the other arm to refuse on');
      // The MESSAGE and not only the code, for the reason 0070 spells out: two
      // arms of this door refuse with 42501, so the code alone would not say which.
      await assert.rejects(() => suspend(mod, plat),
        (e) => e.code === '42501' && /platform/.test(e.message));
    } finally {
      await db.query('UPDATE accounts SET is_platform = false WHERE id = $1', [plat]);
    }
  });

  test('but a moderator taken off the list is an ordinary account again', async () => {
    const mod = await elevate(), was = await acct();
    await db.query(
      `INSERT INTO moderators (account_id, revoked_at) VALUES ($1, now())`, [was]);
    await suspend(mod, was);
    assert.equal(await one(
      `SELECT account_is_suspended(a) AS v FROM accounts a WHERE a.id = $1`, [was]), true);
  });

  test('and the app cannot touch the moderator list at all, which is what holds that up',
    async () => {
      // The owner-protection clause rides on "is this account a live moderator".
      // That proxy breaks if anything can revoke the owner's row and then suspend
      // them — two steps, each allowed. Today nothing can, because the app role
      // has no privilege here. NO privilege, not "cannot revoke": a
      // moderator-management definer added later would route around a narrower
      // assertion while leaving it green. If this goes red, the owner needs a
      // durable marker of their own and this proxy has to go. (`mokawlon-3a`.)
      for (const verb of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        // Of any column where a column grant can carry the privilege; DELETE has no column form.
        const ask = verb === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
        assert.equal(await one(
          `SELECT ${ask}('mokawlon_app', 'moderators', $1) AS v`, [verb]), false,
          `the app can ${verb} the moderator list; re-read account_suspend's owner clause`);
      }
    });

  test('not without a reason, not into the past, not a stranger, not the deleted', async () => {
    const mod = await elevate(), target = await acct(), gone = await acct();
    await db.query(`UPDATE accounts SET deleted_at = now() WHERE id = $1`, [gone]);
    await assert.rejects(() => suspend(mod, target, '  '), sqlstate('22023'));
    await assert.rejects(() => suspend(mod, target, 'ab'), sqlstate('22023'));
    await assert.rejects(
      () => suspend(mod, target, 'سبب كاف', new Date(Date.now() - 60000).toISOString()),
      sqlstate('22023'));
    await assert.rejects(
      () => suspend(mod, '00000000-0000-7000-8000-000000000000'), sqlstate('23503'));
    await assert.rejects(() => suspend(mod, gone), sqlstate('23514'));
  });
});

describe('a moderator does not decide a case they are part of', () => {
  // Every expectation below is a literal. None is read from the arm list the
  // functions use, because a test that reads its expectation from the thing it
  // guards cannot catch that thing changing.

  test('a moderator who reported the person may not suspend them', async () => {
    const mod = await elevate(), target = await acct();
    await reports(mod, target);
    await assert.rejects(() => suspend(mod, target), sqlstate('42501'));
  });

  test('but being reported BY them buys nothing, and is recorded instead', async () => {
    const mod = await elevate(), target = await acct();
    await reports(target, mod);
    await suspend(mod, target);
    assert.deepEqual((await logOf(target))[0].conflicts, ['report']);
  });

  test('a moderator who complained about the person may not suspend them', async () => {
    const mod = await elevate(), target = await acct();
    await complains(mod, target);
    await assert.rejects(() => suspend(mod, target), sqlstate('42501'));
  });

  test('but complaining ABOUT a moderator buys nothing, and is recorded instead', async () => {
    const mod = await elevate(), target = await acct();
    await complains(target, mod);
    await suspend(mod, target);
    assert.deepEqual((await logOf(target))[0].conflicts, ['complaint']);
  });

  test('a moderator who bid on the person’s job may not suspend them', async () => {
    const mod = await elevate(), target = await acct();
    await applies(mod, target);
    await assert.rejects(() => suspend(mod, target), sqlstate('42501'));
  });

  test('but bidding on a moderator’s job buys nothing, and is recorded instead', async () => {
    const mod = await elevate(), target = await acct();
    await applies(target, mod);
    await suspend(mod, target);
    assert.deepEqual((await logOf(target))[0].conflicts, ['application']);
  });

  test('a job done together bars it in both directions', async () => {
    const modA = await elevate(), targetA = await acct();
    await engage(modA, targetA);
    await assert.rejects(() => suspend(modA, targetA), sqlstate('42501'));
    const modB = await elevate(), targetB = await acct();
    await engage(targetB, modB);
    await assert.rejects(() => suspend(modB, targetB), sqlstate('42501'));
  });

  test('a message bars nothing — anyone can send one', async () => {
    const mod = await elevate(), target = await acct();
    await chats(target, mod);
    await suspend(mod, target);
    assert.deepEqual((await logOf(target))[0].conflicts, ['conversation']);
  });

  test('so manufacturing every relationship at once still does not confer immunity',
    async () => {
      // The attack the whole split exists to refuse: do the disqualifying act
      // against every moderator and become untouchable. It has to fail, and the
      // record has to show all of it. (`mokawlon-e6`, `mokawlon-3a`.)
      const mods = [await elevate(), await elevate(), await elevate()];
      const bad = await acct();
      for (const m of mods) { await complains(bad, m); await reports(bad, m); await chats(bad, m); }
      await suspend(mods[0], bad);
      assert.deepEqual((await logOf(bad))[0].conflicts,
        ['complaint', 'conversation', 'report'],
        'a flood of manufactured relationships must record in full and bar nothing');
    });

  test('a complaint in BOTH directions still bars — the target’s does not cancel it',
    async () => {
      // The two predicates are not disjoint. A mutual complaint makes the bar
      // fire (the moderator filed one) AND the array fire (so did the target).
      // The moderator's own stake is not cancelled by being complained about,
      // or filing back would be a way out of the bar. (`mokawlon-3a`.)
      const mod = await elevate(), target = await acct();
      await complains(mod, target);
      await complains(target, mod);
      await assert.rejects(() => suspend(mod, target), sqlstate('42501'));
      assert.deepEqual(await logOf(target), [], 'a refused suspend writes nothing');
    });

  test('so nothing the bar would refuse can be sitting on a row that committed',
    async () => {
      // Which is why the invariant worth asserting is about ORDER, not about the
      // predicates: `accounts_related` raises before the INSERT, so the arms are
      // only ever computed for a pair the bar let through. Asserting the two
      // functions are disjoint on a pair would go red on a correct build — see
      // the mutual case above. This goes red if somebody moves the INSERT above
      // the check, which is the regression it exists for. (`mokawlon-3a`.)
      const mod = await elevate(), target = await acct();
      await complains(target, mod);
      await reports(target, mod);
      await suspend(mod, target);
      const log = await logOf(target);
      assert.equal(log.length, 1);
      assert.deepEqual(log[0].conflicts, ['complaint', 'report']);
      assert.equal(await one(`SELECT accounts_related($1, $2) AS v`, [mod, target]), false,
        'a suspension committed for a pair the bar refuses: the INSERT is above the check');
    });

  test('and where one moderator is barred, another is not — the refusal routes', async () => {
    const barred = await elevate(), free = await elevate(), target = await acct();
    await engage(barred, target);
    await assert.rejects(() => suspend(barred, target), sqlstate('42501'));
    await suspend(free, target);
    assert.equal((await logOf(target))[0].by_id, free);
  });
});

describe('the no-race argument is load-bearing, so it is pinned', () => {
  test('every function the snapshot argument rests on is STABLE', async () => {
    // The documented EQUIVALENCE of the net's predicate swap rests entirely on
    // these being STABLE, and nothing else asserts it (`mokawlon-e6`).
    //
    // Within one invocation a STABLE function resolves against the calling
    // statement's single snapshot, so the gate check and the query inside
    // `complaints_no_decider` cannot see different worlds. That is why a
    // revocation committing between them cannot be reached from inside one call
    // — the seam is REAL across top-level statements (measured by `mokawlon-3a`,
    // and again by `mokawlon-2f` over 15 interleaved calls with a live domain and
    // a positive control: gate-true-with-rows or gate-false-with-nothing, never
    // gate-false-with-rows) and unreachable within one.
    //
    // plpgsql's DEFAULT is VOLATILE. A future edit that merely drops the keyword
    // gets the race back for free: the documented equivalent mutant becomes
    // observable and not one other test reds. A comment carrying a semantic
    // dependency is documentation; this is the invariant, and it breaks silently
    // under a one-word edit.
    //
    // Literals, like every other expectation in this file. Reading the value out
    // of `pg_proc` for the same function would agree with whatever it happened
    // to be — the oracle would be the thing it guards.
    for (const fn of ['complaint_conflict', 'complaint_has_decider',
                      'complaint_undecidable', 'complaints_no_decider',
                      'app_is_moderator',            // 0020's, and the gate here
                      // AND THE TWO IT CALLS. `complaint_conflict`'s snapshot
                      // argument is only as strong as its callees, and the pin on
                      // the caller stays green while a callee rots (`mokawlon-2f`).
                      //
                      // Precisely, though, because the first version of this
                      // comment overstated it (`mokawlon-3a`): making these
                      // VOLATILE would NOT revive the gate-versus-query race
                      // above. That race is about moderator LIVENESS, and neither
                      // of these reads `moderators`. What it breaks is
                      // `complaint_conflict`'s own stability contract FROM
                      // UNDERNEATH — whether a moderator counts as a decider could
                      // then shift mid-statement — while the caller's own pin
                      // still passes green. Same closure, different failure, and
                      // worth stating as the one that can actually happen.
                      //
                      // `app_account_id` and `app_session_id` are STABLE too and
                      // are deliberately NOT in this list: they read GUCs rather
                      // than tables, so their volatility carries no snapshot
                      // question, and pinning them here would imply one
                      // (`mokawlon-3a`). Left out on purpose, said so on purpose.
                      'accounts_related', 'accounts_conflict_arms']) {
      assert.equal(
        await one('SELECT provolatile AS v FROM pg_proc WHERE proname = $1', [fn]), 's',
        `${fn} must be STABLE, or the gate and the query can disagree inside one call`);
    }
  });

  test('decision AH: which question is being asked is an argument, and it is pinned', async () => {
    // NAME IS NOT IDENTITY, and nothing else in this repository would notice.
    // Both volatility loops above key on `proname`, and schema-audit's census is
    // `SELECT DISTINCT p.proname` — so an OVERLOAD collapses to one row and is
    // invisible to every one of them. That is the substituted-signature hole
    // `blocked_between` fell into, one list over: the checks stay green while a
    // different function wearing the same name answers the question.
    //
    // So both halves. The identity arguments, which churn only on a signature
    // change and not on a rename; and the count, because the first is satisfied
    // by an overload existing ALONGSIDE the right one.
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM pg_proc WHERE proname = 'complaint_has_decider'`), 1,
      'an overload here is invisible to the census and to both volatility pins');
    // `regprocedure` AND NOT `pg_get_function_identity_arguments`, which was the
    // first spelling here and returned `p_case uuid, p_exclude_platform boolean`.
    // That form carries the parameter NAMES, so a rename churns the pin while
    // saying nothing about what may be called — the opposite of what is wanted.
    // schema-audit keys `APP_DEFINERS` by `regprocedure` for exactly this reason
    // and normalises the spaces out; same here, so the two agree by construction.
    assert.equal(await one(
      `SELECT replace(oid::regprocedure::text, ' ', '') AS v
         FROM pg_proc WHERE proname = 'complaint_has_decider'`),
      'complaint_has_decider(uuid,boolean)',
      'the exclusion must stay a REQUIRED argument');
    // AND NO DEFAULT, asserted as the fact it is rather than inferred from the
    // string above. A default would drop the argument out of the null probe's
    // population — the first `pronargs - pronargdefaults` positions — and the
    // NULL runs the wrong way: it makes the inner EXISTS empty, the predicate
    // returns FALSE, and `complaint_undecidable`'s `AND NOT` reads TRUE, which
    // LOOSENS the permit on a regulated artefact. It would also let the two call
    // sites in 0130 keep compiling while silently exercising one path only, in
    // the test whose whole subject is the empty-set edge (`mokawlon-2f`).
    assert.equal(await one(
      `SELECT pronargdefaults AS v FROM pg_proc WHERE proname = 'complaint_has_decider'`), 0,
      'a default would unprobe the argument and loosen the permit when it is NULL');
  });

  test('and the others that rest on the class, for their own reasons', async () => {
    // Same one-word edit, different reason, so they are asserted separately
    // rather than folded into the snapshot argument they are not part of.
    // `moderation_bars` has the same gate-then-query shape as
    // `complaints_no_decider`. `account_is_live` and `account_is_suspended` are
    // evaluated PER ROW inside the board policies, where VOLATILE would also
    // defeat the planner and cost real work on every row (`mokawlon-2f`).
    for (const fn of ['moderation_bars', 'account_is_live', 'account_is_suspended']) {
      assert.equal(
        await one('SELECT provolatile AS v FROM pg_proc WHERE proname = $1', [fn]), 's',
        `${fn} must be STABLE`);
    }
    // And the other direction, which matters as much: the sweep WRITES outbox
    // rows, so it must NOT be stable. Asserting only the 's' side would let a
    // well-meaning edit mark it STABLE and hand the planner licence to cache it.
    assert.equal(
      await one("SELECT provolatile AS v FROM pg_proc WHERE proname = 'complaints_undecided_alert'"),
      'v', 'the sweep writes, so it must stay VOLATILE');
  });
});

describe('what a suspension does', () => {
  test('it stamps the account, ends every sign-in, and writes itself down', async () => {
    const mod = await elevate(), target = await acct();
    const live = await session(target);
    await suspend(mod, target, 'إعلانات مضللة متكررة');
    const a = await row(
      `SELECT suspended_at, suspended_until, suspended_by, suspension_reason
         FROM accounts WHERE id = $1`, [target]);
    assert.ok(a.suspended_at);
    assert.equal(a.suspended_by, mod);
    assert.equal(a.suspension_reason, 'إعلانات مضللة متكررة');
    const s = await row(
      `SELECT revoked_at, revoked_reason FROM sessions WHERE id = $1`, [live]);
    assert.ok(s.revoked_at, 'a suspension that leaves the sessions alive is a notice');
    assert.equal(s.revoked_reason, 'suspended');
    const log = await logOf(target);
    assert.equal(log.length, 1);
    assert.equal(log[0].action, 'suspend');
    assert.equal(log[0].reason, 'إعلانات مضللة متكررة');
  });

  test('and the next sign-in is refused, which is the other half of it', async () => {
    const mod = await elevate(), target = await acct();
    await suspend(mod, target);
    await assert.rejects(() => actingAs(target, () => db.query(
      `SELECT session_start(sha256('a'::bytea), sha256('b'::bytea))`), 'user'),
      (e) => { assert.equal(e.code, '42501'); assert.match(e.message, /suspended/); return true; });
  });

  test('as is a deleted account’s, and it says something different', async () => {
    const gone = await acct();
    await db.query(`UPDATE accounts SET deleted_at = now() WHERE id = $1`, [gone]);
    await assert.rejects(() => actingAs(gone, () => db.query(
      `SELECT session_start(sha256('a'::bytea), sha256('b'::bytea))`), 'user'),
      (e) => { assert.equal(e.code, '42501'); assert.match(e.message, /deleted/); return true; });
  });

  test('the directory drops them, and takes them back when it is over', async () => {
    const mod = await elevate(), target = await acct();
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [target]);
    const listed = async () => one(
      `SELECT count(*)::int AS v FROM contractor_directory WHERE id = $1`, [target]);
    assert.equal(await listed(), 1);
    await suspend(mod, target);
    assert.equal(await listed(), 0);
    await unsuspend(mod, target);
    assert.equal(await listed(), 1);
    // AND A LAPSED ONE COMES BACK WITHOUT ANYBODY LIFTING IT. This is the case
    // the plain column read got wrong: `suspended_at` stays set for good, so the
    // directory hid a contractor permanently once their week was served.
    await db.query(
      `UPDATE accounts SET suspended_at = now() - interval '9 days',
                           suspended_until = now() - interval '2 days',
                           suspension_reason = 'انتهت' WHERE id = $1`, [target]);
    assert.equal(await listed(), 1, 'a served suspension must not be a life sentence');
  });

  test('and a review goes with the contractor it is about, not with its author', async () => {
    // `reviews_read` keys on the SUBJECT. The board test above uses requests and
    // never touches it, so removing the predicate from this policy killed no
    // test at all until this one existed.
    const mod = await elevate(), customer = await acct(), contractor = await acct(),
          stranger = await acct();
    const e = await engage(customer, contractor);
    // LOADED, NOT FILED, and the distinction matters here. Decision N opens a
    // review only once work is in progress, and this file's `engage()` makes a
    // request that stays `open` with the engagement written directly — so
    // `plan_open` cannot run without five setup steps that have nothing to do
    // with what this test measures, which is `reviews_read` keying on the
    // SUBJECT rather than the author.
    //
    // So the row goes in the way the importer puts one in, which
    // `trg_reviews_gate` exempts. That does bypass the author check the previous
    // version of this line exercised — deliberately: that property is 0070's,
    // tested there against a real hire, and duplicating it here bought nothing
    // while coupling an RLS test to the plan machinery.
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(
        `INSERT INTO reviews (subject_id, rater_id, engagement_id, rate, body)
         VALUES ($1,$2,$3,4.5,'عمل متقن')`, [contractor, customer, e]);
      await db.query('COMMIT');
    } catch (err) { await db.query('ROLLBACK'); throw err; }
    await session(stranger);
    const seen = async () => {
      await app.query('BEGIN');
      try {
        await app.query(
          `SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true),
                  set_config('app.session_id',$2,true)`, [stranger, sessionOf.get(stranger)]);
        return (await app.query(
          `SELECT count(*)::int AS v FROM reviews WHERE subject_id = $1`, [contractor])).rows[0].v;
      } finally { await app.query('COMMIT').catch(() => app.query('ROLLBACK')); }
    };
    assert.equal(await seen(), 1);
    await suspend(mod, contractor);
    assert.equal(await seen(), 0, 'a stopped contractor’s reviews are still being served');

    // BUT ITS AUTHOR STILL HAS IT. Every other board policy keeps a self arm, so
    // a person reads their own rows whatever the counterparty's standing; without
    // it a customer's "reviews I wrote" loses entries with no explanation
    // whenever somebody they reviewed is suspended. (`mokawlon-2f`.)
    await session(customer);
    const seenByAuthor = async () => {
      await app.query('BEGIN');
      try {
        await app.query(
          `SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true),
                  set_config('app.session_id',$2,true)`, [customer, sessionOf.get(customer)]);
        return (await app.query(
          `SELECT count(*)::int AS v FROM reviews WHERE subject_id = $1`, [contractor])).rows[0].v;
      } finally { await app.query('COMMIT').catch(() => app.query('ROLLBACK')); }
    };
    assert.equal(await seenByAuthor(), 1,
      'the author lost sight of what they wrote because somebody else was suspended');

    await unsuspend(mod, contractor);
    assert.equal(await seen(), 1, 'and they come back when the suspension is lifted');
  });

  test('a lapsed suspension leaves the stamp behind, and the stamp is not the answer',
    async () => {
      // After a fixed term runs out nothing clears `suspended_at`, so reading
      // that column as "is suspended" is wrong while the account is fully live —
      // the same mistake in a second costume as scanning for an 'unsuspend' row.
      // It is why `account_is_suspended()` exists and why the directory had to
      // stop reading the column. (`mokawlon-2f` measured the lapse itself.)
      const target = await acct();
      await db.query(
        `UPDATE accounts SET suspended_at = now() - interval '2 days',
                             suspended_until = now() - interval '1 day',
                             suspension_reason = 'انتهت' WHERE id = $1`, [target]);
      const a = await row(
        `SELECT suspended_at, suspended_until, account_is_suspended(accounts) AS susp,
                account_is_live(id) AS live FROM accounts WHERE id = $1`, [target]);
      assert.ok(a.suspended_at, 'the stamp stays behind — that is the trap');
      assert.ok(a.suspended_until);
      assert.equal(a.susp, false, 'and it must not be read as the answer');
      assert.equal(a.live, true, 'the account is fully live again, with nobody lifting anything');
    });

  test('and the boards stop serving what they posted', async () => {
    const mod = await elevate(), target = await acct(), stranger = await acct();
    const req = await requestOf(target);
    const seenBy = async (who) => {
      await app.query('BEGIN');
      try {
        await app.query(
          `SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true),
                  set_config('app.session_id',$2,true)`, [who, sessionOf.get(who) ?? null]);
        return (await app.query(
          `SELECT count(*)::int AS v FROM requests WHERE id = $1`, [req])).rows[0].v;
      } finally { await app.query('COMMIT').catch(() => app.query('ROLLBACK')); }
    };
    assert.equal(await seenBy(stranger), 1);
    await suspend(mod, target);
    assert.equal(await seenBy(stranger), 0, 'a view cannot hide this — no view joins accounts');
    assert.equal(await seenBy(target), 1, 'a suspended person still reads their own rows');
  });
});

describe('the record is a record', () => {
  test('the app may not write it, and even the owner may not change it', async () => {
    const mod = await elevate(), target = await acct();
    await suspend(mod, target);
    for (const verb of ['INSERT', 'UPDATE', 'DELETE']) {
      // Of any column where a column grant can carry the privilege; DELETE has no column form.
      const ask = verb === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
      assert.equal(await one(
        `SELECT ${ask}('mokawlon_app', 'account_moderation', $1) AS v`, [verb]),
        false, `the app can ${verb} the moderation record`);
    }
    await assert.rejects(
      () => db.query(`UPDATE account_moderation SET reason = 'rewritten' WHERE account_id = $1`,
                     [target]));
    await assert.rejects(
      () => db.query(`DELETE FROM account_moderation WHERE account_id = $1`, [target]));
  });

  test('a second suspension amends the first, and both stand in the record', async () => {
    const a = await elevate(), b = await elevate(), target = await acct();
    await suspend(a, target, 'إعلانات مضللة');
    const until = new Date(Date.now() + 30 * 86400000).toISOString();
    await suspend(b, target, 'تكرار بعد التنبيه', until);
    const now = await row(
      `SELECT suspended_by, suspension_reason, suspended_until FROM accounts WHERE id = $1`,
      [target]);
    assert.equal(now.suspended_by, b, 'the mirror carries the later decision');
    assert.equal(now.suspension_reason, 'تكرار بعد التنبيه');
    assert.ok(now.suspended_until, 'and the end date it set');
    const log = await logOf(target);
    assert.deepEqual(log.map((r) => r.action), ['suspend', 'suspend'],
      'an amendment appends; it does not overwrite the first moderator’s record');
    assert.equal(log[0].by_id, a);
    assert.equal(log[1].by_id, b);
    assert.equal(log[0].reason, 'إعلانات مضللة', 'the first reason survives the amendment');
  });

  test('lifting a suspension adds to it rather than erasing it', async () => {
    const mod = await elevate(), target = await acct();
    await suspend(mod, target, 'إعلانات مضللة');
    await unsuspend(mod, target, 'بعد المراجعة');
    const log = await logOf(target);
    assert.deepEqual(log.map((r) => r.action), ['suspend', 'unsuspend'],
      'both events, or lifting a suspension erases the evidence it happened');
    assert.equal(log[1].reason, 'بعد المراجعة');
    assert.equal(await one(
      `SELECT suspended_at AS v FROM accounts WHERE id = $1`, [target]), null,
      'the mirror clears on a lift, which is only safe because the record does not');
  });

  test('and shortening one writes no unsuspend, which is how the record must be read',
    async () => {
      // A second suspension with a shorter end date — or with none, making a
      // fixed term indefinite — changes the suspension without lifting it. So
      // "was this account ever let back in?" answered by scanning for
      // action = 'unsuspend' answers no when somebody shortened it to nothing.
      // The state is right; the reading is the hazard. (`mokawlon-2f`.)
      const a = await elevate(), b = await elevate(), target = await acct();
      await suspend(a, target, 'مخالفة', new Date(Date.now() + 3600_000).toISOString());
      await suspend(b, target, 'تخفيف بعد المراجعة', new Date(Date.now() + 60_000).toISOString());
      assert.deepEqual((await logOf(target)).map((r) => r.action), ['suspend', 'suspend'],
        'shortening a suspension is not an unsuspend, and the record must not read as one');
      const until = await one(`SELECT suspended_until AS v FROM accounts WHERE id = $1`, [target]);
      assert.ok(new Date(until).getTime() < Date.now() + 120_000,
        'the mirror carries the shortened end date, which is where the truth is');
    });

  test('it tidies a suspension that already ran out, and refuses one that never was',
    async () => {
      const mod = await elevate(), lapsed = await acct(), never = await acct();
      await db.query(
        `UPDATE accounts SET suspended_at = now() - interval '9 days',
                             suspended_until = now() - interval '2 days',
                             suspension_reason = 'انتهت' WHERE id = $1`, [lapsed]);
      await unsuspend(mod, lapsed);
      assert.equal(await one(
        `SELECT suspended_at AS v FROM accounts WHERE id = $1`, [lapsed]), null);
      await assert.rejects(() => unsuspend(mod, never), sqlstate('23514'));
    });

  test('and neither the person nor the moderator can be erased out from under it', async () => {
    // Both sides are ON DELETE RESTRICT. Nothing hard-deletes an account under
    // decision L, so this should never fire in anger — it is here so that when
    // AA's erase branch is built it meets the RESTRICT and takes the
    // scrub-in-place path, rather than discovering this at the wrong moment.
    // 23001 restrict_violation, not 23503 foreign_key_violation: RESTRICT
    // refuses in its own right, where NO ACTION defers to the constraint check.
    // The distinction is the point — RESTRICT is the deliberate refusal.
    const mod = await elevate(), target = await acct();
    await suspend(mod, target);
    await assert.rejects(
      () => db.query('DELETE FROM accounts WHERE id = $1', [target]), sqlstate('23001'));
    await assert.rejects(
      () => db.query('DELETE FROM accounts WHERE id = $1', [mod]), sqlstate('23001'));
  });
});

describe('the refusals nothing else can see', () => {
  // A barred attempt raises and rolls back, so the record cannot hold the one
  // pattern the narrow bar is most exposed to. This answers it live instead.
  // `bars_all_moderators` is a universal over every LIVE moderator, so a test
  // asserting it TRUE owns that set — and `node --test` runs files in PARALLEL
  // unless told otherwise, so another file's `elevate()` lands a moderator who
  // bars nothing and the boolean correctly goes false. That is a real property
  // of the column, not a flaw in it.
  //
  // AND IT IS NOT REACHABLE FROM `npm test`, which passes `--test-concurrency=1`
  // and serialises the files. Two reviewers ran the canonical script before and
  // after this guard existed and neither ever saw it; it surfaced from a
  // mutation harness invoking node directly. Said precisely because "a flaky
  // test" sends the next reader looking for timing in the code, and there is
  // none (`mokawlon-3a`, `mokawlon-2f`).
  //
  // So: retire anyone else immediately before the read, then assert the set IS
  // ours. If another file enrols one in the gap, this fails saying exactly that
  // rather than as a mystery about suspension. The FALSE assertions need none of
  // this — a stray moderator only makes them more false.
  const ownTheLiveSet = async (mine) => {
    await db.query(
      `UPDATE moderators SET revoked_at = now()
        WHERE revoked_at IS NULL AND account_id <> ALL($1::uuid[])`, [mine]);
    const live = await one(
      `SELECT count(*)::int AS v FROM moderators WHERE revoked_at IS NULL`);
    assert.equal(live, mine.length,
      'another test file enrolled a moderator inside this assertion; it owns the live set');
  };

  const barsFor = async (who, role) => {
    await app.query('BEGIN');
    try {
      await app.query(
        `SELECT set_config('app.account_id',$1,true), set_config('app.role',$2,true),
                set_config('app.session_id',$3,true)`, [who, role, sessionOf.get(who) ?? null]);
      return (await app.query(
        `SELECT account_id, moderator_id, bars_all_moderators FROM moderation_bars()
          ORDER BY account_id`)).rows;
    } finally { await app.query('COMMIT').catch(() => app.query('ROLLBACK')); }
  };

  test('each moderator sees exactly their own bars, and none of another’s', async () => {
    // Not "each sees some rows" — A must see X and NOT Y, by id. The mutation
    // this exists for is dropping `m.account_id = app_account_id()` while
    // leaving the gate in place: every positive test still passes, and the
    // conflict graph becomes readable by every moderator. A test that only
    // counted its own rows would stay green through that. (`mokawlon-e6`.)
    const a = await elevate(), b = await elevate();
    const x = await acct(), y = await acct(), nosy = await acct();
    await engage(a, x);       // A took a job with X
    await complains(b, y);    // B filed a complaint against Y
    await session(nosy);
    assert.deepEqual((await barsFor(a, 'moderator')).map((r) => r.account_id), [x]);
    assert.deepEqual((await barsFor(b, 'moderator')).map((r) => r.account_id), [y]);
    assert.deepEqual(await barsFor(nosy, 'user'), [],
      'the gate is a statement in the body: an unelevated caller gets nothing, not an error');
  });

  test('and it says when EVERY moderator is barred, which no one of them can see alone',
    async () => {
      // Self-scoped rows cannot show somebody barring every moderator — three
      // moderators would each see one unremarkable row — and that is the only
      // pattern worth an alarm, because it is the one where nobody below the
      // owner can act. (`mokawlon-2f`.)
      //
      // THE TEST HAS TO OWN THE LIVE MODERATOR SET, because the property is over
      // all of it. Every earlier test in this file enrolled its own moderator,
      // and any one of them left unbarred makes this false for a reason that says
      // nothing about the code. In production the set is three.
      await db.query(`UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL`);
      const mods = [await elevate(), await elevate(), await elevate()];
      const bad = await acct();
      for (const m of mods) await engage(m, bad);
      await ownTheLiveSet(mods);
      for (const m of mods) {
        const rows = await barsFor(m, 'moderator');
        assert.deepEqual(rows.map((r) => r.account_id), [bad]);
        assert.equal(rows[0].bars_all_moderators, true,
          'every moderator is barred, and each of them can see only their own row of why');
      }
    });

  test('and a single live moderator who bars them is still the alarm', async () => {
    // The boundary the existence clause must ADMIT: "all of them" is one when
    // there is one. A barred sole moderator means nobody below the owner can
    // act, which is exactly the condition — a guard written as "more than one"
    // would close the empty case and lose the real one. (`mokawlon-e6`.)
    await db.query(`UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL`);
    const only = await elevate(), target = await acct();
    await engage(only, target);
    await ownTheLiveSet([only]);
    const rows = await barsFor(only, 'moderator');
    assert.deepEqual(rows.map((r) => r.account_id), [target]);
    assert.equal(rows[0].bars_all_moderators, true,
      'one live moderator, barred, means only the owner can act — that is the alarm');
  });

  test('a moderator who has not elevated sees nothing, which the self-scope alone allows',
    async () => {
      // THE GATE, ISOLATED. "A non-moderator sees nothing" cannot test it: the
      // self-scope already returns zero rows for anyone with no `moderators`
      // row, so removing `IF NOT app_is_moderator()` leaves that case green.
      // Only a caller who IS a live moderator and holds NO elevation separates
      // them — the scope passes and the gate is the one thing left. A mutation
      // round found this; the test that looked like it covered the gate was
      // covering the scope. (`mokawlon-e6`'s shape, one level in.)
      const enrolled = await acct();
      await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [enrolled]);
      await session(enrolled);                       // a sign-in, but never elevated
      const target = await acct();
      await engage(enrolled, target);
      assert.deepEqual(await barsFor(enrolled, 'moderator'), [],
        'an unelevated moderator reached the rows: the gate is gone and the scope hid it');

      // AND THE POSITIVE CONTROL, on the SAME moderator and the SAME bar.
      // Without it the assertion above is "empty" over an empty domain and
      // passes whether or not the gate exists — green by absence of the data
      // rather than by the gate withholding it, which is the ∀-over-empty and
      // the NULL proacl in a third costume. Elevating is the only thing that
      // changes between the two reads, so the gate is the only variable
      // (`mokawlon-e6`).
      await db.query(
        `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
         VALUES ($1, $2, now() + interval '1 hour')`, [enrolled, sessionOf.get(enrolled)]);
      assert.deepEqual((await barsFor(enrolled, 'moderator')).map((r) => r.account_id), [target],
        'the bar was never visible to this moderator, so the empty above proved nothing');
    });

  test('and a manufactured conflict does not raise it', async () => {
    // It is computed from the BAR — the moderator-side arms — and never from the
    // conflict flags, which are the ones a target creates for themselves. Here
    // ONE moderator genuinely cannot act, and the other two have only what the
    // target manufactured against them, so the answer is false. Computed from the
    // flags it would be true, and the alarm for manufactured immunity would
    // itself be manufactured: the same inversion, one level up. (`mokawlon-e6`.)
    await db.query(`UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL`);
    const mods = [await elevate(), await elevate(), await elevate()];
    const sly = await acct();
    await engage(mods[0], sly);
    for (const m of mods.slice(1)) {
      await complains(sly, m); await reports(sly, m); await chats(sly, m);
    }
    const rows = await barsFor(mods[0], 'moderator');
    assert.deepEqual(rows.map((r) => r.account_id), [sly],
      'a relationship the target manufactured must not put them in anybody’s bars');
    assert.equal(rows[0].bars_all_moderators, false,
      'one moderator genuinely cannot act; a manufactured conflict must not complete the set');
    assert.deepEqual(await barsFor(mods[1], 'moderator'), [],
      'the moderator they complained about, reported and messaged is not barred at all');
  });

  test('and only the app may call it, which is the whole of its access boundary', async () => {
    // A definer runs as the owner with no RLS underneath, so the EXECUTE grant is
    // the boundary. Asserted as one pair rather than two tests: the app holds it
    // deliberately and by name, and everyone else is shown NOT holding it rather
    // than assumed not to. (`mokawlon-e6`.)
    assert.equal(await one(
      `SELECT has_function_privilege('mokawlon_app', 'moderation_bars()', 'EXECUTE') AS v`),
      true, 'a definer is not born reachable; this grant is the deliberate act');
    for (const role of ['mokawlon_worker', 'mokawlon_ro']) {
      assert.equal(await one(
        `SELECT has_function_privilege($1, 'moderation_bars()', 'EXECUTE') AS v`, [role]),
        false, `${role} can call moderation_bars`);
    }
    // NOT NULL AS WELL AS NO PUBLIC ENTRY, and the first half is the one that
    // matters. A NULL proacl means no explicit ACL, so the DEFAULT applies — and
    // a function's default is EXECUTE to PUBLIC. Checking only for an absent
    // PUBLIC entry passes vacuously on exactly the function that never had the
    // revoke applied. Non-NULL is the evidence the machinery ran; the absent
    // entry is the evidence nobody put PUBLIC back. (`mokawlon-e6`.)
    assert.equal(await one(
      `SELECT p.proacl IS NOT NULL
              AND array_to_string(p.proacl, ',') !~ '(^|,)=' AS v
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'moderation_bars'`), true,
      'either the REVOKE from PUBLIC never ran, or PUBLIC was granted back');
  });

  test('and it is a definer function, so there is no WHERE to get beneath', async () => {
    // As an owner-rights VIEW this would need `security_barrier`, an exception
    // in 0190's "every view is security_invoker" rule, and a matching list in
    // schema-audit. As a function the gate is a statement in the body and none
    // of that exists to get wrong. (`mokawlon-2f`.)
    assert.equal(await one(
      `SELECT p.prosecdef AS v FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'moderation_bars'`), true);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'v' AND c.relname = 'moderation_bars'`), 0,
      'a view of this name would need an exception in 0190 that a function does not');
  });
});
