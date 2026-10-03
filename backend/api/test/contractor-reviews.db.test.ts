// منصة مقاولون — C3 and C4 against the schema, and against rows that exist.
//
// THE UNIT SUITE CANNOT SEE AN ORDER. Its `spy()` fake returns its fixed rows
// whatever the SQL says, so `ORDER BY` is never executed by Postgres and
// "newest first" — the headline of both endpoints — is unasserted. `mokawlon-2f`
// measured three mutants against that suite: the sort key dropped from both
// ORDER BYs, and C3 paged OLDEST first, were both fully green; only the cursor
// mutant was caught, and only by a SQL-TEXT assertion, which is why it survived
// a fake at all.
//
// That is C1's shape one level out. There the fixture had the power and no
// assertion spent it; here no fixture reaches the database, so there is nothing
// to spend. What closed it for G1, H1 and C1 is what closes it here: a walk over
// an ANTI-CORRELATED fixture, `written_at` counting DOWN as the uuidv7 ids count
// up, so newest-first is the exact reverse of id DESC and an implementation that
// ignores the column produces the opposite list rather than the same one.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { contractorReviews, contractorPhotos, CRITERIA } from '../../core/src/contractor-reviews.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null; why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(`these tests certify the app role's access, connected as '${who}'`);
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — C3/C4 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}
const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe('the API s hand-copied enum lists match the database', () => {
  test('CRITERIA IS EXACTLY review_criterion, which nothing pinned before', async (t) => {
    if (needDb(t)) return;
    // `contractor-reviews.ts` claimed this pin existed and it did not
    // (`mokawlon-2f`). The chain that DOES exist is `pg_enum` <-> the Dart enum,
    // in `0015_enums.test.mjs`; the API's copy was a third list attached to
    // nothing, and the unit test that reads like an enum test compares the
    // response schema to `CRITERIA` — both hand-written in one module.
    //
    // WHY A HAND-COPY IS UNAVOIDABLE, so nobody deletes the constant instead:
    // `backend/db/schema.ts` cannot be imported from `backend/api` in either
    // direction — TS1294 under `erasableSyntaxOnly` because it carries runtime
    // enums, and TS2307 independently because it imports kysely and
    // postgres-interval. `contractors.ts` documents both. So the API MUST copy
    // every enum-derived list, and a catalogue assertion is the only guard.
    //
    // The failure it prevents is silent in both halves: a fifth label would be
    // dropped by the filter AND absent from the response schema, so a score that
    // exists in the database shows as four of five on a public page with nothing
    // red — add the label to Postgres and Dart together and every other suite
    // stays green.
    const { rows } = await pool!.query(
      `SELECT enumlabel FROM pg_enum WHERE enumtypid = 'review_criterion'::regtype
        ORDER BY enumsortorder`);
    assert.deepEqual(rows.map((r) => String(r.enumlabel)).sort(), [...CRITERIA].sort(),
      'review_criterion and the API CRITERIA list have diverged — a score would be '
      + 'silently dropped from every review');
    // The control: the query found an enum at all. An empty result would satisfy
    // nothing above only because CRITERIA is non-empty, but a renamed TYPE would
    // return zero rows and this says so in its own words.
    assert.ok(rows.length >= 4, `review_criterion has ${rows.length} labels`);
  });

  test('and the listing_condition list the route validates against', async (t) => {
    if (needDb(t)) return;
    // Found by the same sweep and it fails the OTHER way: a seventh condition
    // label would be REFUSED at the door with a 400 rather than dropped from a
    // body. Louder for the caller, equally silent for the suite.
    const { rows } = await pool!.query(
      `SELECT enumlabel FROM pg_enum WHERE enumtypid = 'listing_condition'::regtype
        ORDER BY enumsortorder`);
    const declared = rows.map((r) => String(r.enumlabel)).sort();
    const inRoute = (await import('../src/server.ts')).LISTING_CONDITIONS;
    assert.deepEqual([...inRoute].sort(), declared,
      'listing_condition and the route enum have diverged — a valid condition '
      + 'would be refused with a 400');
  });
});

describe('C3 and C4 page over real rows, newest first', () => {
  let client: pg.Client | null = null;
  let subject = '';
  const raters: string[] = [];
  const reviewIds: string[] = [];
  const photoIds: string[] = [];

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    // THE ETL ROLE, because the review gate refuses everything else. It insists
    // `rater_id = app_account_id()` — a review is filed by the person who wrote
    // it — and separately that only the migration may write a `legacy` one. Both
    // lift under `app_is_etl()`, which is `session_user = 'mokawlon_owner' AND
    // app_role() = 'etl'`. This connection is the owner's for exactly that
    // reason, and the READS below still go through `via(client)` so the SQL under
    // test is unchanged; what the role buys is the ability to CREATE the rows.
    //
    // BUT IT ALSO BUYS A BYPASS, AND THIS BLOCK THEREFORE CERTIFIES ORDER AND NOT
    // VISIBILITY. `relforcerowsecurity` is FALSE on `reviews`,
    // `contractor_portfolio` and `accounts`, so the owner is exempt and every
    // read below sees rows regardless of what the policies say. An earlier
    // version of this comment claimed "the app role's access is what the other
    // suites certify" — false for these two tables, because nothing anywhere
    // read either of them as `mokawlon_app` (`mokawlon-2f`). The two index names
    // in that commit's message are indexes, not views, so no grant test stood in
    // either. The block below this one is that arm.
    await client.query("SET LOCAL app.role = 'etl'");

    const { rows: [s] } = await client.query(
      `INSERT INTO accounts (phone, name, slug)
       VALUES ('+966590007001','مقاول الاختبار','c3-subject') RETURNING id`);
    subject = s.id;
    await client.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [subject]);

    // ANTI-CORRELATED, deliberately: `k` counts UP with insertion order and is
    // SUBTRACTED, so the first row written is the NEWEST and newest-first is the
    // exact reverse of id DESC. A fixture whose timestamps ascend with insertion
    // order lets an implementation that ignores the column produce the same list.
    // WRITTEN OUT IN FULL, NOT ASSEMBLED IN THE LOOP. `+96659000800${k}` builds
    // the same five numbers and no complete one appears in the source, so the
    // pushed-range scanner cannot see them — a guard whose entire job is to
    // notice a Saudi mobile arriving in a tracked file. The interpolation was
    // not an evasion and the effect is the same as one, which is the point:
    // these are declared in `known-numbers.txt` and therefore have to be
    // legible to the thing that reads it.
    const RATERS = ['+966590008000', '+966590008001', '+966590008002',
                    '+966590008003', '+966590008004'];
    for (let k = 0; k < 5; k += 1) {
      const { rows: [r] } = await client.query(
        `INSERT INTO accounts (phone, name, slug)
         VALUES ($1, $2, $3) RETURNING id`,
        [RATERS[k], `عميل ${k}`, `c3-rater-${k}`]);
      raters.push(r.id);
      // `legacy` reviews: the CHECK is `legacy OR engagement_id IS NOT NULL`, and
      // a non-legacy review needs a real engagement behind it — which is the
      // review gate this fixture has no reason to reproduce.
      const { rows: [rev] } = await client.query(
        `INSERT INTO reviews (subject_id, rater_id, legacy, rate, body, written_at)
         VALUES ($1, $2, true, 4, $3, now() - ($4::int * interval '1 day'))
         RETURNING id`,
        [subject, r.id, `مراجعة ${k}`, k]);
      reviewIds.push(rev.id);
    }

    for (let k = 0; k < 5; k += 1) {
      const { rows: [p] } = await client.query(
        `INSERT INTO contractor_portfolio
           (account_id, ordinal, title, image_url, trade_ids, city_id, created_at)
         VALUES ($1, $2, $3, $4, ARRAY[7::smallint], 3,
                 now() - ($5::int * interval '1 day')) RETURNING id`,
        [subject, k + 1, `مشروع ${k}`, `https://x/${k}.webp`, k]);
      photoIds.push(p.id);
    }
  });
  after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

  const walk = async (run: (q: unknown, id: string, o: unknown) => Promise<{
    items: { id: string }[]; nextCursor: string | null }>) => {
    const q = via(client!);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 10; guard += 1) {
      const page = await run(q, subject, { limit: 2, cursor });
      seen.push(...page.items.map((i) => i.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    return seen;
  };

  test('C3 SERVES NEWEST FIRST, and paging reproduces it exactly', async (t) => {
    if (needDb(t)) return;
    const seen = await walk(contractorReviews as never);
    // Written from the fixture's construction: row 0 is `now()`, row 4 is four
    // days old, ids ascend. Newest-first is 0 1 2 3 4 — the REVERSE of id DESC.
    assert.deepEqual(seen, reviewIds,
      `C3 served the reviews in the wrong order.\n  got      `
      + `${seen.map((id) => reviewIds.indexOf(id)).join(' ')}\n  expected 0 1 2 3 4`);
    assert.equal(new Set(seen).size, seen.length, 'a review was served twice');
  });

  test('C4 SERVES NEWEST FIRST, and paging reproduces it exactly', async (t) => {
    if (needDb(t)) return;
    const seen = await walk(contractorPhotos as never);
    assert.deepEqual(seen, photoIds,
      `C4 served the photos in the wrong order.\n  got      `
      + `${seen.map((id) => photoIds.indexOf(id)).join(' ')}\n  expected 0 1 2 3 4`);
    assert.equal(new Set(seen).size, seen.length, 'a photo was served twice');
  });

  test('the reviewer is named from a row the policy admits', async (t) => {
    if (needDb(t)) return;
    // `accounts_read`'s third arm exists for exactly this: an account becomes
    // visible by having WRITTEN a review. These raters are customers with no
    // contractor profile, so no other arm would admit them and the LEFT join
    // would return null for every one.
    const page = await contractorReviews(via(client!), subject, { limit: 5 });
    const named = page.items.filter((r) => r.raterName !== '');
    assert.equal(named.length, 5,
      `${5 - named.length} of 5 reviewers came back unnamed — the policy arm that `
      + 'admits a reviewer may have changed');
    assert.equal(page.items[0].raterName, 'عميل 0');
  });

  test('a deleted reviewer keeps the review, unnamed, and the account keeps the name', async (t) => {
    if (needDb(t)) return;
    // 0210: deletion marks the account and blanks nothing, so the list must read
    // the mark where it used to read a blanked name. In a savepoint, so the mark
    // does not outlive this test.
    await client!.query('SAVEPOINT deleted_rater');
    try {
      await client!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [raters[0]]);
      const page = await contractorReviews(via(client!), subject, { limit: 5 });
      const mine = page.items.find((r) => r.id === reviewIds[0]);
      assert.ok(mine, "the deleted reviewer's review was dropped from the list");
      assert.equal(mine.raterName, '', "a deleted reviewer's name is published");
      // CONTROL: the others are still named, and the name is still stored.
      assert.equal(page.items.filter((r) => r.raterName !== '').length, 4);
      const { rows: [a] } = await client!.query('SELECT name FROM accounts WHERE id = $1', [raters[0]]);
      assert.equal(a.name, 'عميل 0');
    } finally {
      await client!.query('ROLLBACK TO SAVEPOINT deleted_rater');
    }
  });

  test('a hidden portfolio item is not served', async (t) => {
    if (needDb(t)) return;
    await client!.query('UPDATE contractor_portfolio SET is_hidden = true WHERE id = $1',
      [photoIds[0]]);
    const page = await contractorPhotos(via(client!), subject, { limit: 10 });
    const ids = page.items.map((p) => p.id);
    assert.ok(!ids.includes(photoIds[0]), 'a hidden item was published');
    assert.equal(ids.length, 4, `expected the other four, got ${ids.length}`);
    await client!.query('UPDATE contractor_portfolio SET is_hidden = false WHERE id = $1',
      [photoIds[0]]);
  });
});

describe('and the app role can actually SEE what C3 and C4 serve', () => {
  // THE BLOCK ABOVE CANNOT ANSWER THIS. It connects as the owner, because the
  // review gate refuses anyone else, and `relforcerowsecurity` is false on all
  // three tables — so the owner is RLS-exempt and its greens are about ORDER
  // only. Nothing else in the repository reads `reviews` or
  // `contractor_portfolio` as `mokawlon_app`, so without this arm a change to
  // `reviews_read` that excluded the public reader would empty C3 in production
  // with every db test green.
  //
  // It needs COMMITTED rows, because a second connection cannot see another
  // session's open transaction — which is the whole reason the arm did not exist.
  // The cleanup is in a `finally` and keyed on the fixture's own slug prefix, so
  // a failure mid-test cannot leave rows behind for the next suite to trip over.
  //
  // ## COMMITTING COSTS THE ISOLATION EVERY OTHER TEST HERE GETS FREE
  //
  // Every other db test isolates itself by rolling back, and a rollback also
  // isolates it FROM everyone else. This arm cannot roll back, so it is visible
  // to concurrently running files — and `node --test` runs files in parallel
  // (measured: 6.7 s of suite time in 1.3 s of wall clock).
  //
  // The contact `mokawlon-2f` measured: a contractor account plus a profile
  // ENTERS `contractor_directory` (count 1 -> 2 on this exact insert shape), and
  // `contractors.db.test.ts` reads `total = count(*) FROM contractor_directory`
  // inside its transaction, walks, then asserts `seen.length === total`. Under
  // READ COMMITTED a concurrent COMMIT is visible mid-transaction — they proved
  // it with two timed sessions — so a commit landing between that read and the
  // end of the walk makes it serve total+1. The red would say "paging served 8
  // of 7 rows", in a file nobody had touched.
  //
  // NOT OBSERVED. Six consecutive full runs were 89/89, and the window is perhaps
  // ten milliseconds in a one-second run, so those greens are not evidence of
  // absence. The mechanism was measured; the flake was not seen.
  //
  // `is_canary` is the fix because `contractor_directory` filters it and nothing
  // else here does — `reviews_read` and `contractor_portfolio_read` do not
  // consult it, so the arm still proves everything it exists to prove.
  //
  // THAT PREDICATE IS PINNED IN `backend/db/test/0030_contractors.test.mjs`, and
  // this is where to look before editing the view. `mokawlon-2f` dropped
  // `NOT is_canary` from `contractor_directory` in their own container and ran
  // everything: the whole api db suite was GREEN, including this arm, and only
  // `0030_contractors` went red — 2 of its assertions. So the api suite is not
  // what holds the predicate, and losing it here would not produce a red at all;
  // it would produce the rare parallel flake described below. The view's WHERE is
  // now load-bearing in four places — C1's listing, C2's detail, C6's two GROUP
  // BYs, and this arm's isolation — and the database test is the only one of them
  // that fails when it goes.
  //
  // THAT HALF WAS MEASURED AFTERWARDS, and it is the half that matters. A fix
  // that changes the fixture's SHAPE can quietly change which policy arm admits
  // the row, leaving the arm green while it proves something weaker. `mokawlon-2f`
  // checked: `account_is_live` returns true for a canary account and for a normal
  // one, and its source does not mention canary at all — same arm for both, so
  // this test certifies exactly what it certified before the fix. They also ran
  // the control this file could not: polling `count(*) FROM contractor_directory`
  // every 10 ms for the length of the suite gave max 2 against the pre-fix file
  // and max 1 at `a8766ad1`, with 89/89 green BOTH times. Watching the condition
  // beats watching the assertions here. Dropping
  // the `contractor_profiles` insert would also work and does not: measured
  // 23503, because `contractor_portfolio.account_id` references the PROFILE, not
  // the account. `--test-concurrency=1` would work too and costs every file's
  // parallelism to fix one row, and un-fixes itself the day the flag is dropped.
  // (14 adopted it anyway, for the rows a canary cannot cover — contractors made
  // through A3 — and pinned it in db-gate.test.ts so dropping it goes red. The
  // canary here stays: it holds without the flag.)
  //
  // ANY FUTURE ARM THAT NEEDS A SECOND CONNECTION INHERITS BOTH HALVES: it must
  // commit, and committing puts its rows in front of every other file.
  let owner: pg.Client | null = null;
  let subject = '';
  const RATER = '+966590008005';
  const SUBJECT_PHONE = '+966590007002';

  before(async () => {
    if (!CONN) return;
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    await owner.query("SET app.role = 'etl'");
    // `is_canary`, AND IT IS NOT COSMETIC — see the note below. It keeps this
    // subject out of `contractor_directory`, which another suite counts.
    const { rows: [s] } = await owner.query(
      `INSERT INTO accounts (phone, name, slug, is_canary)
       VALUES ($1,'مقاول الرؤية','c3-vis-subject', true) RETURNING id`, [SUBJECT_PHONE]);
    subject = s.id;
    await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [subject]);
    const { rows: [r] } = await owner.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'عميل الرؤية','c3-vis-rater')
       RETURNING id`, [RATER]);
    await owner.query(
      `INSERT INTO reviews (subject_id, rater_id, legacy, rate, body)
       VALUES ($1, $2, true, 5, 'مراجعة الرؤية')`, [subject, r.id]);
    await owner.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url)
       VALUES ($1, 1, 'عمل الرؤية', 'https://x/vis.webp')`, [subject]);
  });

  after(async () => {
    if (!owner) return;
    try {
      await owner.query("DELETE FROM accounts WHERE slug LIKE 'c3-vis-%'");
    } finally { await owner.end(); }
  });

  test('a stranger on the app role sees the review, its author s name, and the work',
    async (t) => {
      if (needDb(t)) return;
      // `pool` is the app role and a different connection, so it sees only what
      // is committed and only what the policies admit.
      const who = (await pool!.query('SELECT current_user')).rows[0].current_user;
      assert.equal(who, 'mokawlon_app', 'this arm is not connected as the app role');

      const reviews = await contractorReviews(via(pool!), subject, { limit: 10 });
      assert.equal(reviews.items.length, 1,
        'the app role cannot see a committed review — `reviews_read` may no longer '
        + 'admit the public reader, which would empty C3 in production');
      // THE NAME IS THE SHARPER HALF. The rater is a customer with no contractor
      // profile, so only `accounts_read`'s third arm — visible by having WRITTEN a
      // review — admits their row. This is that arm, built rather than argued.
      assert.equal(reviews.items[0].raterName, 'عميل الرؤية',
        'the reviewer came back unnamed: accounts_read no longer admits an author');

      const photos = await contractorPhotos(via(pool!), subject, { limit: 10 });
      assert.equal(photos.items.length, 1,
        'the app role cannot see a committed portfolio item');
      assert.equal(photos.items[0].title, 'عمل الرؤية');
    });
});
