// منصة مقاولون — the contractors query, against a real schema.
//
// THIS IS THE ONLY THING HOLDING THE ROUTE TO THE DATABASE. `backend/api` cannot
// import the generated types — two independent walls, see the README — so no
// compiler relates `contractors.ts`'s column names to the columns that exist.
// A migration renaming `about_me` would leave every other test in this package
// green, because they all hand the query a fabricated row.
//
// So this one runs the real SQL against the real view and lets Postgres be the
// judge. It is not a data test: it asserts almost nothing about the CONTENT,
// because a development database has whatever somebody last loaded into it. It
// asserts that the statement is valid, that the columns exist, that the app
// role may read them, and that the shape coming back is the shape the route
// promises.
//
// NO DEFAULT URL. Guessing 55432 reaches whichever container an agent happens
// to be running, which is a trap this repository has already removed once.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { listContractors, encodeCursor, decodeCursor, contractorSitemap, type Queryer } from '../../core/src/contractors.ts';
// ONE DEFINITION FOR BOTH SITES, which is the point of the import rather than
// a convenience. The banner below and `/health`'s failure reason had the same
// expression and the same defect, and were found separately — a second copy
// here would need the next shape found twice as well.
import { describeRejection } from '../../core/src/errors.ts';
import { BadCursorError } from '../../core/src/cursor.ts';

const CONN = process.env.DATABASE_URL ?? '';

// A DATABASE IS REQUIRED UNLESS SOMEBODY SAYS OTHERWISE, and the default is that
// way round on purpose. The first version had it inverted — `MK_DB_REQUIRED=1`
// on the `test:db` script — and `mokawlon-e6` measured what that left open:
//
//     node --test test/contractors.db.test.ts     ->  skipped 6, exit 0
//
// Running the file directly is the FIRST thing a new caller reaches for; it is
// how e6 measured the disarm. Bypassing the script bypassed the arming, and the
// disarmed state was skip-and-pass — exactly the condition an exit code cannot
// tell from having run. So the guard against "a green that checked nothing" was
// itself a green that checked nothing, by its own standard.
//
// Inverted, it fails closed: every caller gets the strict behaviour, and the one
// place that legitimately wants a skip — the broad `npm test`, which runs in
// environments with no database at all — opts out by name. A new caller cannot
// disarm it by not knowing about it, only by asking.
//
// The original reason for any of this stands: the opt-in gate could go green
// having checked NOTHING, because `run()` reads the exit code and nothing else.
// A banner is loud to a human reading the log and silent to CI, which is the
// only reader that blocks anything.
//
// Which means the opt-in gate could go green having checked NOTHING: an
// unreachable database printed six banners and exited 0, and an exit code is
// the whole verdict (`run()` in the gate reads nothing else). A banner is loud
// to a human reading the log and silent to CI, which is the only reader that
// blocks anything.
//
// This is not hypothetical and not new. `ci.yml` records the same failure one
// step along: the etl loader tests skipped in every environment for a commit,
// six tests written to kill a mutant running nowhere at all. Same class, same
// gate, found by `mokawlon-3a` both times.
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';

/** Turns "no database" from a skip into a failure, but only when asked for. */
function refuseIfRequired(): void {
  if (!REQUIRED) return;
  throw new Error(
    `no database was reached (${why}) — `
    + 'the six checks below would have skipped and the run would have exited 0');
}
let pool: pg.Pool | null = null, why = '';

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; refuseIfRequired(); return; }
  try {
    // As the APP role, never the owner: the owner bypasses row-level security,
    // so a query that works as the owner proves nothing about the one the
    // service will run.
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null;
    // NOT `(err as Error).message`, WHICH IS EMPTY IN THE CASE THAT MATTERS.
    // `pg` rejects a refused connection with an AggregateError carrying one
    // Error per address it tried, and its own `.message` is ''. So a database
    // that is simply not running printed
    //
    //     NO DATABASE — the contractors SQL is NOT checked ()
    //
    // and exited 0 with six skips. This banner is the ENTIRE mechanism by
    // which that skip is supposed to be loud, and it went quiet in the one
    // case a reader most needs the reason. (`mokawlon-3a`, who measured the
    // shape at a dead port rather than inferring it.)
    why = describeRejection(err);
    // AND THIS ONE REFUSES WHATEVER THE CALLER SAID. The opt-out excuses an
    // ABSENT database — "there is none here, skip and say so" — and has no
    // honest meaning for an unreachable one: naming a database and failing to
    // reach it is a failure whether or not skipping was acceptable, because the
    // caller did name it.
    //
    // `mokawlon-2f` measured the variant against the version that let the
    // opt-out cover both, and the row that decided it was not the one either of
    // us was looking at:
    //
    //     npm test, with a STALE exported DATABASE_URL
    //       covering both:   exit 0, 32 pass, 6 SKIPPED
    //       this version:    exit 1
    //
    // A developer pointing at a container they stopped last week ran the suite,
    // read 32 pass, and did not run the six checks that put the real query in
    // front of the real schema. That is this file's own failure mode turned on
    // the daily loop rather than on the gate, and it is the likelier of the two
    // to happen. What looked like the variant's cost — a red for someone with a
    // dead URL exported — is it saying something true that they do not
    // currently hear.
    //
    // It also makes the ambient-variable hole unreachable rather than merely
    // guarded: the gate always names a database, so it always takes this
    // branch, so an exported opt-out cannot excuse anything that matters.
    throw new Error(
      `DATABASE_URL names a database and it could not be reached (${why}) — `
      + 'the six checks below would have skipped and the run would have exited 0. '
      + 'Unset DATABASE_URL to skip them deliberately, or point it at a database '
      + 'that is running.');
  }

  // ASSERT THE ROLE, AND DO IT OUTSIDE THE CATCH ABOVE. That `replace` is the
  // only thing deciding which login these tests certify, and a URL naming any
  // other role no-ops it silently: measured by `mokawlon-2f`, a
  // `mokawlon_worker` URL made the test titled "the app role may read them"
  // pass green while connected as the worker.
  //
  // MY FIRST ATTEMPT AT THIS THREW INSIDE THE TRY, and the handler written for
  // "cannot connect" swallowed it — every test then took the skip path and the
  // run reported `pass 0, fail 0`, which is a PASSING run. Loud in the log and
  // green in the result, which is the failure this whole file is written
  // against, produced inside the fix for it.
  //
  // An absent DATABASE_URL is a legitimate "not checked here" and returns
  // above. A wrong one is a test lying about its subject, and must be a
  // failure.
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(
      `these tests certify the app role's access and are connected as '${who}' — `
      + 'DATABASE_URL must name mokawlon_owner, which is rewritten to mokawlon_app');
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — the contractors SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const db = (): Queryer => ({
  query: async (sql, params = []) => {
    const r = await pool!.query(sql, params as unknown[]);
    return { rows: r.rows as Record<string, unknown>[] };
  },
});

/**
 * FIXTURE NUMBERS, WRITTEN OUT AND DECLARED, not assembled at runtime.
 *
 * This file used to build them from a short base and a sum, and `mokawlon-2f`
 * measured what that achieves against the detector the push gate runs. Three
 * forms, described rather than quoted for the reason at the bottom of this
 * note:
 *
 *   a plain full literal                      SEEN by the detector
 *   a literal country code, then a nine-digit
 *     base summed at runtime                  SEEN — the runs join across the +
 *   a five-character prefix, then an
 *     eight-digit base summed at runtime      NOT SEEN
 *
 * So the assembled form this file used is not "not phone-shaped". It is
 * phone-shaped and INVISIBLE, which is worse than either alternative, because
 * it is an idiom the next person copies — and if they paste a real number into
 * that shape, from a bug report or an export, the gate that exists to catch
 * exactly that says nothing. The gate's own refusal message says where a
 * fixture belongs, and I worked around it instead of reading it.
 *
 * There is no escape shape here the way there was for a placeholder uuid: the
 * detector matches a 5 followed by eight digits, which is what a Saudi mobile
 * IS. A phone-shaped fixture can only be declared or concealed. Declaration is
 * visible, reviewable and diffable — somebody adding a real number to that list
 * makes an edit a reviewer sees — and concealment is none of those.
 *
 * These are synthetic and declared in `backend/etl/fixtures/known-numbers.txt`
 * beside the other 118.
 *
 * AND THE FIRST DRAFT OF THIS NOTE QUOTED THE THREE FORMS, so the paragraph
 * explaining the hazard contained six more occurrences of it and the gate
 * refused the commit. That is the third time tonight — the placeholder uuid,
 * the comment about the placeholder uuid, and now this — and it is the same
 * shape each time: describing a pattern in prose is one more place the pattern
 * occurs. Keep the description of a forbidden literal free of the literal.
 */
const FIXTURE_PHONES = [
  '+966590000000',
  '+966590000001',
  '+966590000002',
  '+966590000003',
  '+966590000004',
  '+966590000005',
  '+966590000006',
];

describe('the directory query is valid against the schema it describes', () => {
  test('every column it names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    // Postgres is the assertion. A renamed or removed column is `42703
    // column d.<x> does not exist`, and this is the only test in the package
    // that would see it.
    const page = await listContractors(db(), { limit: 3 });
    assert.ok(Array.isArray(page.items));
    for (const c of page.items) {
      assert.equal(typeof c.id, 'string');
      assert.equal(typeof c.verified, 'boolean');
      assert.equal(typeof c.name, 'string');
    }
  });

  test('both sorts run, and the rating one carries its NULLS LAST', async (t) => {
    if (needDb(t)) return;
    // The two orderings use different columns and different comparison types,
    // so a mistake in one is invisible in the other.
    for (const sort of ['newest', 'rating'] as const) {
      const page = await listContractors(db(), { sort, limit: 3 });
      assert.ok(Array.isArray(page.items), `${sort} did not return a page`);
    }
  });

  test('the cursor predicate is valid SQL for both sorts', async (t) => {
    if (needDb(t)) return;
    // The keyset comparison casts to `numeric` for rating and `timestamptz` for
    // newest. A wrong cast is a runtime error the fake database cannot produce,
    // and it only appears on the SECOND page, which is the page nobody tries.
    const { encodeCursor } = await import('../../core/src/contractors.ts');
    const id = '00000000-0000-7000-8000-000000000001';
    await listContractors(db(), { sort: 'rating', cursor: encodeCursor('rating', '4.5', id) });
    // NOT the newest predicate any more: its cursor carries only an id, and an id with no
    // directory row is refused (NIT-2b), so a made-up id reaches no keyset at all.
    // The partition test below follows real newest cursors through that predicate.
    await listContractors(db(), { sort: 'rating', cursor: encodeCursor('rating', null, id) });
  });

  test('every filter is valid SQL, including the trade subquery', async (t) => {
    if (needDb(t)) return;
    await listContractors(db(), { trade: 1, city: 3, verified: true, minRating: 4 });
  });

  test('PAGING IS A PARTITION: every row exactly once, following its own cursor',
    async (t) => {
      if (needDb(t)) return;
      // THE TEST THAT SHOULD HAVE EXISTED FIRST. The cursor tests above build
      // their own input — `encodeCursor('newest', '2026-01-01T…Z', id)` — which
      // is a shape the code never mints, so they exercise a cursor that cannot
      // occur. This one follows the cursor the CODE returns and asserts the
      // pages form a partition of the table: every row seen exactly once, and
      // as many rows as there are.
      //
      // One property, three failures. It reds if page two throws (a cursor
      // value the cast refuses), if a row repeats (a comparison pointing the
      // wrong way against the ORDER BY), and if a row is missing (a key
      // truncated to less precision than the column holds). (`mokawlon-2f`,
      // who found the first two and measured that the obvious fix for the
      // first causes the third.)
      //
      // Rows are inserted and rolled back, and the sort keys are deliberately
      // adversarial: several sharing one `created_at` — which is what the
      // importer produces, since it wraps every loader in ONE transaction so
      // `now()` is identical for every row it writes — and several with no
      // rating at all, which every contractor has until somebody reviews them.
      // One owner connection, in a transaction that is always rolled back. The
      // owner rather than the app role because the rows are uncommitted and no
      // other connection could see them — so this test is about the paging
      // ARITHMETIC, not about permissions, and the tests above are what cover
      // the app role's view. Said plainly so nobody reads a green here as
      // evidence about RLS.
      //
      // FOUR of those, not five: `the view itself exposes no contact column`
      // reads `information_schema` and needs no privilege on anything, so it
      // passes as every role including one that can read nothing else. Correct
      // for what it asserts — a schema claim, not an access claim — and not
      // evidence about any login. (`mokawlon-2f`.)
      const owner = new pg.Client({ connectionString: CONN });
      await owner.connect();
      try {
        // Same rule at the other end: this half needs the OWNER, and a URL that
        // does not name one would fail on the INSERT with a bare 42501 that
        // says nothing about why.
        const asWho = (await owner.query('SELECT current_user')).rows[0].current_user;
        assert.equal(asWho, 'mokawlon_owner',
          `the fixture inserts rows and is connected as '${asWho}'`);
        await owner.query('BEGIN');
        const inserted: string[] = [];
        // FOUR TIED AND THREE DISTINCT, which is the shape neither extreme has.
        //
        // The comment above is right that a shared `created_at` is what the
        // importer produces and right that it is adversarial — for the TIEBREAK.
        // `mokawlon-2f` measured the other half: making EVERY row tie is the
        // strongest possible test of tie-breaking and the weakest possible test
        // of ordering, because with one distinct value the id decides everything
        // and an implementation that ignores `created_at` sorts identically.
        // The two goals pull in opposite directions on one column.
        //
        // So rows 0–3 keep the shared timestamp the importer really produces,
        // and rows 4–6 are pushed back a day each — which is also what the
        // importer produces, since it wraps every LOADER in its own transaction
        // and rows from different loaders differ. Seven rows is enough for both
        // properties, and the `newest` ordering now distinguishes an
        // implementation that reads the column from one that does not.
        for (let i = 0; i < 7; i++) {
          const { rows } = await owner.query(
            `INSERT INTO accounts (phone, created_at)
             VALUES ($1, now() - ($2::int * interval '1 day')) RETURNING id`,
            [FIXTURE_PHONES[i], i < 4 ? 0 : i - 3]);
          inserted.push(rows[0].id as string);
          // `(rating_count = 0) = (rating_score IS NULL)` and the same for
          // `rating_avg`, so a rated row needs all three or none. My first
          // fixture set a score alone and the row was refused — the test failed
          // on its own SQL and had measured nothing about the defects.
          //
          // FOUR UNRATED AND THREE RATED, deliberately: the unrated ones are
          // the NULL tail, which is every contractor until somebody reviews
          // them, and the rated ones exercise the non-null branch that
          // `mokawlon-2f` disclosed they had not reached.
          // THE SCORE IS COMPUTED BY THE PRODUCT'S OWN FUNCTION, from a
          // (count, avg) pair the product could really produce.
          //
          // My first fix wrote 3, 2, 1 directly, which fixed the degeneracy and
          // invented a state the product cannot reach: `trg_reviews_aggregate`
          // sets `rating_score(n, avg)`, which is
          // `round((avg*n + 4.0*5)/(n+5), 4)`, and with `rating_avg = 4` on all
          // three rated rows the real value is 4.0000 for every one of them.
          // Nothing overwrites a direct profile insert, so the invented numbers
          // survived and the arithmetic worked — but a fixture standing in for a
          // state the system cannot produce is testing a board that cannot
          // exist. (`mokawlon-2f`, applying this file's own importer argument to
          // the column that argument did not cover.)
          //
          // Varying `rating_avg` gives the same descending order for free:
          //
          //     i=4  count 4, avg 5  ->  4.4444
          //     i=6  count 5, avg 4  ->  4.0000   <- the tie, deliberately
          //     i=5  count 5, avg 4  ->  4.0000   <-
          //     i=3  count 6, avg 3  ->  3.4545
          //
          // AND THE TIE HAS TO STRADDLE A PAGE BOUNDARY, which is a fact about
          // the WALK and not about the data. My first placement put the two tied
          // rows at positions 3 and 4; the walk pages in twos, so they arrived
          // together inside page 2 and the cursor never landed ON a tied row.
          // Measured: dropping the id from term 1 entirely — `score < key` — was
          // still green, because a tie the cursor does not stop inside is not a
          // tie the tuple comparison has to resolve. At positions 2 and 3 the
          // cursor is minted from the first tied row and the second can only be
          // reached by the id term.
          //
          // AND THE FOURTH RATED ROW IS THE POINT OF THE PAIR. Three distinct
          // scores left the rated region with NO tie, so term 1 of the cursor's
          // three-term predicate — the tuple comparison `(score, id) < (key, id)`
          // whose whole purpose is a tie in the key — was never exercised with
          // one. That is the imbalance this file fixed for `created_at` by making
          // it four-tied-and-three-distinct, reappearing in the other sort from
          // the other end. `i=3` repeats `i=6`'s pair, so the rated region now
          // has both a real tie and real distinctness.
          //
          // Calling `rating_score` rather than hardcoding its output is
          // deliberate: the value is producible BY CONSTRUCTION, and if the
          // formula ever changes so that this order flips, this test reds — which
          // is right, because the board's order would really have changed.
          const RATED: Record<number, [number, number]> = {
            3: [6, 3], 4: [4, 5], 5: [5, 4], 6: [5, 4],
          };
          const pair = RATED[i];
          // THE ORDER READS THE OVERALL'S FAIR SCORE NOW (0456), rating_score(every rating, the overall),
          // stored on the profile from the counters. So the counters are written as the rating triggers
          // leave them, BEFORE the profile, whose birth reads them (0456's trigger). A contractor rated on
          // projects alone has its project average as its overall, so each fair score is the score above
          // and the expected order below is unchanged.
          if (pair) {
            await owner.query(
              'INSERT INTO account_ratings (account_id, project_count, project_sum) VALUES ($1, $2, $3)',
              [rows[0].id, pair[0], pair[0] * pair[1]]);
          }
          await owner.query(
            `INSERT INTO contractor_profiles
               (account_id, rating_count, rating_avg, rating_score)
             VALUES ($1, $2, $3, CASE WHEN $2::int = 0 THEN NULL
                                      ELSE rating_score($2::int, $3::numeric) END)`,
            [rows[0].id, pair ? pair[0] : 0, pair ? pair[1] : null]);
        }
        const via = {
          query: async (sql: string, params: readonly unknown[] = []) =>
            ({ rows: (await owner.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
        };
        for (const sort of ['newest', 'rating'] as const) {
          const total = Number((await owner.query(
            'SELECT count(*)::int n FROM contractor_directory')).rows[0].n);
          // A FLOOR, because both assertions below compare against this same
          // number. If the seven fixture rows ever stopped reaching the view —
          // a filter added to it, a default flipped — `total` would collapse to
          // whatever the database already held, paging would trivially serve
          // that, and the test would pass having exercised no ties and no NULL
          // tail. The assertion would be satisfiable by a fixture that reaches
          // nothing. (`mokawlon-3a`, who found the structure before finding a
          // way to trigger it.)
          const seen: string[] = [];
          let cursor: string | undefined;
          let firstPage: string[] | null = null;
          for (let page = 0; page < 20; page++) {
            const r = await listContractors(via, { sort, limit: 2, cursor });
            seen.push(...r.items.map((c) => c.id));
            firstPage ??= r.items.map((c) => c.id);
            if (!r.nextCursor) break;
            // The newest cursor carries NO key: the account's creation instant stays
            // on the server (mokawlon-47, 8a verification).
            if (sort === 'newest') {
              assert.equal(decodeCursor(r.nextCursor, 'newest')?.key, null,
                'the newest cursor published the creation instant');
            }
            cursor = r.nextCursor;
          }
          if (sort === 'newest') {
            // A cursor whose contractor is not in the directory is refused (NIT-2b), where it started again at
            // page one; `firstPage` is the control that the walk itself began there.
            await assert.rejects(listContractors(via, { sort, limit: 2,
              cursor: encodeCursor('newest', null, '00000000-0000-7000-8000-00000000abcd') }), BadCursorError);
            assert.ok(firstPage && firstPage.length > 0, 'the walk read no first page');
          }
          const unique = new Set(seen);
          // THE FIXTURE MUST ACTUALLY REACH THE VIEW, and this says so by
          // NAMING the rows rather than counting them.
          //
          // My first attempt was `assert.ok(total >= 8)` and it was wrong twice.
          // A clean build has ZERO directory rows, so `total` is 7, not 8 — the
          // 8 came from one ambient row in my own container, and that assertion
          // would have failed in CI on the first run. And a count does not say
          // the rows are MINE: it is satisfied by any eight rows from anywhere.
          //
          // Without this the whole test is satisfiable by a fixture that
          // reaches nothing. `total` is read from the view inside this
          // transaction and both assertions below compare against it, so if
          // these rows stop arriving — a filter added to the view, a default
          // flipped, a trigger — `total` collapses, paging trivially serves it,
          // and 0 === 0 twice. Measured: with `is_canary` defaulting true the
          // case ticks green in 38ms having exercised no ties and no NULL tail.
          // (`mokawlon-3a`, who built the arm and its 7 -> 0 -> 7 control.)
          const missing = inserted.filter((id) => !unique.has(id));
          assert.deepEqual(missing, [],
            `${sort}: ${missing.length} of the 7 fixture rows never came back — `
            + 'the partition assertions below would pass without exercising anything');
          assert.equal(unique.size, seen.length,
            `${sort}: a row was served twice — ${seen.length} served, ${unique.size} distinct`);
          assert.equal(seen.length, total,
            `${sort}: paging served ${seen.length} of ${total} rows`);

          // TWO ASSERTION FAMILIES, TWO DISJOINT MUTANT CLASSES, and a reader
          // checking this later will otherwise assume the newer one does all the
          // work. It does not (`mokawlon-2f`):
          //
          //     term 1 loses its id tiebreak    -> `missing`, above.
          //                                        The second tied row becomes
          //                                        UNREACHABLE, so the walk LOSES
          //                                        it, and row loss is what the
          //                                        partition assertions already
          //                                        covered. What the fixture
          //                                        change did was make that loss
          //                                        REACHABLE at all.
          //     the key ignored entirely        -> the order assertion, below.
          //                                        Nothing is lost — every row
          //                                        comes back exactly once — and
          //                                        the sequence is wrong.
          //
          // Neither is redundant and neither covers the other's class.
          //
          // AND BUILDING THE SECOND MUTANT TOOK THREE ATTEMPTS, all of which
          // "went red". `keyCol = 'id'` alone reds on `operator does not exist:
          // uuid < timestamp with time zone`, because the cursor still casts to
          // timestamptz. Fixing the predicate but not `params.push` reds on
          // `could not determine data type of parameter $1`, orphaned. Only the
          // third — order by id, cursor on id, one parameter — is
          // self-consistent, and it is the only one whose red is about ordering.
          // Two reds for the wrong reason before one for the right one, on a
          // mutation I had already reported as evidence.
          //
          // AND THE ORDER, which none of the three assertions above reads.
          //
          // They are all PARTITION properties — nothing missing, nothing twice,
          // the right count — and an implementation that ignores the sort key
          // entirely satisfies every one of them. `mokawlon-2f` measured it:
          // `ORDER BY d.id DESC` with the cursor `d.id < $i` serves all seven,
          // none missing, none repeated, count correct, all green. So the
          // fixture's tied-and-distinct timestamps bought nothing until this
          // assertion existed to spend them — the shape is "the fixture gained
          // the power and no assertion spends it", which is a fixture fix that
          // reads as a test fix and is not one.
          //
          // The mutant that admits is not hypothetical: `contractors.ts` warns
          // in prose about keying on `contractor_profiles.created_at` instead of
          // the account's. Every profile row here is written in one transaction,
          // so that column is ONE value for all seven and ordering by it
          // degenerates to exactly id DESC.
          //
          // EXPECTED IS WRITTEN OUT FROM THE FIXTURE'S CONSTRUCTION, never
          // computed by calling the route or re-deriving the sort in SQL — a
          // test that asks the code under test what the answer is agrees with it
          // about being wrong. Rows 0-3 share `now()`, 4/5/6 step back one day
          // each, and the ids ascend with `i`:
          //
          //     newest   created_at DESC, id DESC   ->  3 2 1 0 4 5 6
          //     rating   fair DESC NULLS LAST,      ->  4 6 5 3 2 1 0
          //              id DESC                        (4.4444, the 4.0000 tie by id, 3.4545)
          //
          // Neither is `6 5 4 3 2 1 0`, which is what plain id DESC gives, so
          // both arms now distinguish an implementation that reads its key from
          // one that does not.
          const order = sort === 'newest'
            ? [3, 2, 1, 0, 4, 5, 6]
            : [4, 6, 5, 3, 2, 1, 0];
          const expected = order.map((i) => inserted[i]);
          // Filtered to the fixture's own rows, in the order the walk served
          // them: the view may hold rows this test did not create, and their
          // placement is not this assertion's subject.
          const ours = seen.filter((id) => inserted.includes(id));
          assert.deepEqual(ours, expected,
            `${sort}: the walk served the fixture rows in the wrong order.\n`
            + `  got      ${ours.map((id) => inserted.indexOf(id)).join(' ')}\n`
            + `  expected ${order.join(' ')}`);
        }
      } finally { await owner.query('ROLLBACK'); await owner.end(); }
    });

  test('THE VIEW CARRIES NO PHONE, and the reason changed underneath it', async (t) => {
    if (needDb(t)) return;
    // A belt to the shaping's braces, asserted where it is true rather than
    // where it is convenient: if a phone ever appears in this view, this reds
    // before any route has to be careful about it.
    //
    // IT BRIEFLY CARRIED ONE AND THE ROUND TRIP IS THE LESSON. YOUR-STEPS AQ
    // answered that a contractor's phone is public, so `0200` added `a.phone`
    // here and this assertion was NARROWED to "exactly one phone". `0202` took
    // it straight back out, because the view is `security_invoker` and `0020`
    // hides `phone` from `mokawlon_ro` — so a caller lacking that one column was
    // refused the whole view, bare `count(*)` included (`mokawlon-2f` measured
    // it on a from-empty build).
    //
    // The decision stands and the DELIVERY changed: C2 reads the number from
    // `accounts` with a subquery, where only the app role can. A shared view is
    // the wrong place for a column not every reader of it may see, and this
    // assertion is what enforces that here.
    const { rows } = await pool!.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'contractor_directory'
          AND column_name ~ 'phone|email|national|suspend|deleted'`);
    assert.deepEqual(rows, [], 'contractor_directory grew a contact column');
  });

  test('AND THE REPORTING ROLE CAN STILL READ IT — the guard that was missing', async (t) => {
    if (needDb(t)) return;
    // Nothing read this view as `mokawlon_ro`. Thirteen db test files mention
    // the role and none for this view, so `0200` broke it invisibly: the guard
    // and the fixture absent in the same place, for the third time on this
    // branch.
    //
    // WHAT IS ASSERTED IS THE COLUMN PRIVILEGE, not a successful read. `ro`
    // cannot in fact SELECT from this view today, and that is a SEPARATE and
    // pre-existing defect: `accounts_read`'s disjunction references
    // `engagement_parties`, which `ro` has no grant on, so it is refused before
    // any column matters. Asserting "ro can read it" would therefore fail for a
    // reason this test is not about, and asserting "ro cannot" would freeze a
    // defect into a guard. So this asserts the thing `0200` actually broke:
    // every `accounts` column the view selects is one `ro` holds.
    const { rows } = await pool!.query(
      `SELECT a.attname AS col
         FROM pg_depend d
         JOIN pg_rewrite r ON r.oid = d.objid
         JOIN pg_attribute a ON a.attrelid = d.refobjid AND a.attnum = d.refobjsubid
        WHERE r.ev_class = 'contractor_directory'::regclass
          AND d.refobjid = 'accounts'::regclass AND d.refobjsubid > 0
          AND NOT has_column_privilege('mokawlon_ro', 'accounts', a.attname, 'SELECT')
        ORDER BY 1`);
    assert.deepEqual(rows.map((r) => r.col), [],
      'contractor_directory selects an accounts column mokawlon_ro cannot read, so that '
      + 'role is refused the entire view — including a bare count. See 0202.');
  });

  test('AND C1 STILL DOES NOT SELECT IT, though the view now offers it', async (t) => {
    if (needDb(t)) return;
    // The decision was "a contractor's phone is public", not "a contractor's
    // phone is downloadable fifty at a time". A list endpoint returns many rows
    // per request, so a number there is a bulk-harvest surface in a way a detail
    // page is not — a card links to the profile and the profile carries it.
    //
    // Asserted on the RESPONSE and not on the statement, because that is what a
    // caller receives: the row the query builds may carry anything.
    const page = await listContractors(db(), { limit: 5 });
    for (const item of page.items) {
      const body = JSON.stringify(item);
      assert.ok(!/\+?9665\d|XXXX|YYYY/.test(body),
        `the board served a phone: ${body.slice(0, 160)}`);
      assert.equal((item as unknown as Record<string, unknown>).phone, undefined,
        'the board declared a phone field');
    }

    // AND THE STATEMENT DOES NOT ASK FOR ONE, which the assertions above cannot
    // see. `mokawlon-2f` measured the mutant: add
    // `(SELECT a.phone FROM accounts a WHERE a.id = d.id) AS phone` to the board
    // and map nothing — 19/19 green. The value crosses the wire into this
    // process and is dropped by the mapper, invisible from the response.
    //
    // The ads strip has the same guard for the same reason. What makes this one
    // sharper is `0202`: the phone is off `contractor_directory` now, so the
    // obvious mutation (`d.phone`) is a loud 42703, and the LIVE mutant has to
    // reach past the view to `accounts` — which is exactly what the next person
    // wanting a number on the board would write, because the view no longer
    // offers one. The defence that removed the column is what makes the
    // surviving mutant the realistic one. (`mokawlon-e6` named the class.)
    const capture: string[] = [];
    await listContractors(
      { query: async (sql: string) => { capture.push(sql); return { rows: [] }; } },
      { limit: 5 });
    assert.ok(!/\bphone\b/.test(capture[0]),
      'the board SELECTs a phone it does not publish — fetched, mapped by nothing, '
      + 'and one mapper edit away from being served');
  });
});

describe("the card's new fields over real rows (8a)", () => {
  test('trades primary-first, the portfolio count, the response time, the join date, and the region filter', async (t) => {
    if (!CONN) { t.skip('no database'); return; }
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      await owner.query('BEGIN');
      const via = {
        query: async (sql: string, params: readonly unknown[] = []) =>
          ({ rows: (await owner.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
      };
      const place = (await owner.query(
        `SELECT c.id, c.region_id FROM cities c ORDER BY c.ordinal LIMIT 1`)).rows[0];
      const other = (await owner.query(
        `SELECT id FROM regions WHERE id <> $1 ORDER BY ordinal LIMIT 1`, [place.region_id])).rows[0].id;
      const { rows: [acc] } = await owner.query(
        `INSERT INTO accounts (phone, name, slug, city_id, region_id, created_at)
         VALUES ('+966552170003', 'مؤسسة البطاقة', 'c8a-card', $1, $2, now() - interval '400 days') RETURNING id, created_at`,
        [place.id, place.region_id]);
      await owner.query(
        // avg_response_minutes is GENERATED from the two counters, as the product fills
        // them: 4 answers totalling 170 minutes is 42.50.
        `INSERT INTO contractor_profiles (account_id, quote_responses, quote_response_minutes) VALUES ($1, 4, 170)`, [acc.id]);
      const trades = (await owner.query(`SELECT id FROM trades ORDER BY ordinal LIMIT 2`)).rows.map((r) => Number(r.id));
      // The PRIMARY trade at the HIGHER ordinal, so an order by ordinal alone would read it second.
      await owner.query(
        `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary) VALUES ($1,$2,1,false), ($1,$3,2,true)`,
        [acc.id, trades[0], trades[1]]);
      for (let i = 1; i <= 3; i++) {
        await owner.query(
          `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url) VALUES ($1,$2,'عمل',$3)`,
          [acc.id, i, `https://x/PORTFOLIO-SENTINEL-${i}.webp`]);
      }
      const page = await listContractors(via, { limit: 50 });
      const mine = page.items.find((c) => c.slug === 'c8a-card');
      assert.ok(mine, 'the fixture contractor is not in the directory');
      assert.deepEqual(mine.trades, [trades[1], trades[0]], 'the primary trade is not first');
      assert.equal(mine.portfolioCount, 3);
      assert.equal(mine.responseMinutes, 42.5);
      // THE EVIDENCE FLOOR: two answered quotes is not enough to publish a response time.
      await owner.query(
        `UPDATE contractor_profiles SET quote_responses = 2, quote_response_minutes = 60 WHERE account_id = $1`, [acc.id]);
      const thin = (await listContractors(via, { limit: 50 })).items.find((c) => c.slug === 'c8a-card');
      assert.equal(thin?.responseMinutes, null, 'a response time was published from two answers');
      const { rows: [raw] } = await owner.query(
        'SELECT avg_response_minutes FROM contractor_directory WHERE id = $1', [acc.id]);
      assert.equal(Number(raw.avg_response_minutes), 30, 'CONTROL: the view itself does average two answers');
      // The DAY in Riyadh, never the instant.
      const day = (await owner.query(
        `SELECT to_char(created_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD') AS d FROM accounts WHERE id = $1`, [acc.id])).rows[0].d;
      assert.equal(mine.joinedAt, day);
      assert.match(mine.joinedAt, /^\d{4}-\d{2}-\d{2}$/, 'the join date carries more than the day');
      assert.ok(!JSON.stringify(page.items).includes('PORTFOLIO-SENTINEL'), 'a portfolio photo reached the directory');
      // The region filter narrows to the contractor's own region and excludes it from another.
      const inRegion = await listContractors(via, { region: Number(place.region_id), limit: 50 });
      assert.ok(inRegion.items.some((c) => c.slug === 'c8a-card'), 'the region filter missed its own contractor');
      assert.ok(inRegion.items.every((c) => c.regionId === Number(place.region_id)), 'another region got through');
      const elsewhere = await listContractors(via, { region: Number(other), limit: 50 });
      assert.ok(!elsewhere.items.some((c) => c.slug === 'c8a-card'), 'the region filter matched another region');
      // joinedAfter narrows (54a): the account joined 400 days ago; a cutoff 401 days back
      // includes it and one 399 days back excludes it — the row that comes back empty BECAUSE
      // of the filter. 400 rather than 2 so a day of clock skew between this process and the
      // database cannot flip it; do not tighten for speed.
      const riyadhMidnight = (daysAgo: number) => {
        const d = new Date(Date.now() - daysAgo * 86400000 + 3 * 3600000);
        return `${d.toISOString().slice(0, 10)}T00:00:00+03:00`;
      };
      const before = await listContractors(via, { joinedAfter: riyadhMidnight(401), limit: 50 });
      assert.ok(before.items.some((c) => c.slug === 'c8a-card'), 'joinedAfter excluded an account that joined after it');
      const after = await listContractors(via, { joinedAfter: riyadhMidnight(399), limit: 50 });
      assert.ok(!after.items.some((c) => c.slug === 'c8a-card'), 'joinedAfter kept an account that joined before it');
      // THE PROPERTY, not the projection (54a fix, c8): the card publishes the join DAY, so no
      // caller may tell two accounts of one Riyadh day apart. Two contractors ten minutes apart;
      // every cutoff — before both, between them to the second, after both — returns both or
      // neither. The SELECT-list assertion above says the instant is not published; this says
      // it cannot be recovered through the filter either.
      for (const [slug, at] of [['c8a-twin-a', '2026-03-05T10:00:00+03:00'], ['c8a-twin-b', '2026-03-05T10:10:00+03:00']] as const) {
        const { rows: [twin] } = await owner.query(
          `INSERT INTO accounts (phone, name, slug, city_id, region_id, created_at) VALUES ($1, 'مقاول التوأم', $2, $3, $4, $5::timestamptz) RETURNING id`,
          [slug === 'c8a-twin-a' ? '+966552180143' : '+966552180144', slug, place.id, place.region_id, at]);
        await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [twin.id]);
      }
      const twins = (items: { slug: string | null }[]) => items.filter((c) => c.slug === 'c8a-twin-a' || c.slug === 'c8a-twin-b').length;
      for (const cutoff of ['2026-03-04T23:59:59+03:00', '2026-03-05T00:00:00+03:00', '2026-03-05T09:59:59+03:00', '2026-03-05T10:00:01+03:00', '2026-03-05T10:05:00+03:00', '2026-03-05T10:09:59+03:00', '2026-03-05T10:10:01+03:00', '2026-03-05T23:59:59+03:00', '2026-03-06T00:00:00+03:00']) {
        const n = twins((await listContractors(via, { joinedAfter: cutoff, limit: 50 })).items);
        assert.ok(n === 0 || n === 2, `joinedAfter=${cutoff} told the twins apart: ${n} of 2 — the day is published, the instant is not`);
      }
      assert.equal(twins((await listContractors(via, { joinedAfter: '2026-03-04T12:00:00+03:00', limit: 50 })).items), 2, 'the control: a cutoff the day before returns both');
      assert.equal(twins((await listContractors(via, { joinedAfter: '2026-03-05T12:00:00+03:00', limit: 50 })).items), 2, 'the control: a cutoff ON their day truncates to its midnight, and both joined after that');
      assert.equal(twins((await listContractors(via, { joinedAfter: '2026-03-06T00:00:00+03:00', limit: 50 })).items), 0, 'the control: a cutoff the day after returns neither');
    } finally {
      await owner.query('ROLLBACK');
      await owner.end();
    }
  });
});

describe("the card's stars, the board's order and the star floor are the OVERALL's (owner, 15 Nov 2026; 0456)", () => {
  // The owner, asked which number «٤٫٥ نجوم فأعلى» should read: «use the starts on hte cards and this should be the over all
  // rating which is the avrage of the three ratings types the goods the projects and hre properties»; and on the order: «one with
  // 5 ratings can be on top of one with 20 rating with 4.9 right». It replaces 8b's floor on the Bayesian score (mokawlon-47).
  test('the order is the fair score of the overall, the floor is the overall, and the card carries the overall beside the project figures', async (t) => {
    if (!CONN) { t.skip('no database'); return; }
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      await owner.query('BEGIN');
      const via = {
        query: async (sql: string, params: readonly unknown[] = []) =>
          ({ rows: (await owner.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
      };
      // Inside a transaction that is rolled back, so this file's numbers serve again (the walk above rolls back too).
      const PHONES = [...FIXTURE_PHONES, '+966552170003', '+966552170004', '+966552170005', '+966552170006'];
      const ids: Record<string, string> = {};
      // A contractor as the product leaves one: its counters first (account_ratings, as the rating triggers keep them), then its
      // profile, whose birth reads them (0456), with the project cache as reviews_aggregate leaves it. [count, sum] per kind.
      const contractor = async (slug: string, kinds: { project?: [number, number]; property?: [number, number]; good?: [number, number] }) => {
        const { rows: [a] } = await owner.query(
          `INSERT INTO accounts (phone, name, slug) VALUES ($1, 'نجوم', $2) RETURNING id`, [PHONES[Object.keys(ids).length], slug]);
        const [pc, ps] = kinds.project ?? [0, 0], [yc, ys] = kinds.property ?? [0, 0], [gc, gs] = kinds.good ?? [0, 0];
        if (pc + yc + gc > 0) {
          await owner.query(
            `INSERT INTO account_ratings (account_id, project_count, project_sum, property_count, property_sum, good_count, good_sum)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`, [a.id, pc, ps, yc, ys, gc, gs]);
        }
        await owner.query(
          `INSERT INTO contractor_profiles (account_id, rating_count, rating_sum, rating_avg, rating_score)
           VALUES ($1, $2::int, $3::numeric, CASE WHEN $2::int > 0 THEN round($3::numeric / $2::int, 3) END,
                   rating_score($2::int, CASE WHEN $2::int > 0 THEN $3::numeric / $2::int END))`, [a.id, pc, ps]);
        ids[slug] = a.id as string;
      };
      // WRITTEN OUT FROM THE CONSTRUCTION, never asked of the code: the overall (the kinds' one-decimal averages, averaged over
      // the kinds that have a rating), and rating_score(every rating, overall) = (n x overall + 20) / (n + 5).
      await contractor('q455-twenty-at-49', { project: [20, 98] });                  // 4.9 (20)  fair 4.7200  (the owner's example)
      await contractor('q455-fifty-at-46', { project: [50, 230] });                  // 4.6 (50)  fair 4.5455
      await contractor('q455-five-at-5', { project: [5, 25] });                      // 5.0 (5)   fair 4.5000  (the owner's example)
      await contractor('q455-twenty-at-44', { project: [20, 88] });                  // 4.4 (20)  fair 4.3200
      await contractor('q455-one-five', { project: [1, 5] });                        // 5.0 (1)   fair 4.1667
      await contractor('q455-half-and-half', { project: [1, 4], property: [1, 5] }); // 4.5 (2)   fair 4.1429  (4.0 and 5.0)
      await contractor('q455-five-and-three', { project: [3, 15], good: [1, 3] });   // 4.0 (4)   fair 4.0000  (5.0 and 3.0)
      await contractor('q455-five-and-one', { project: [10, 50], property: [10, 10] }); // 3.0 (20) fair 3.2000 (5.0 and 1.0)
      await contractor('q455-unrated', {});                                         // none
      const FAIR = ['q455-twenty-at-49', 'q455-fifty-at-46', 'q455-five-at-5', 'q455-twenty-at-44', 'q455-one-five',
                    'q455-half-and-half', 'q455-five-and-three', 'q455-five-and-one', 'q455-unrated'];
      // THE THREE ORDERS DISAGREE on these rows, so the assertion below tells the fair one from each other: by the plain overall
      // 'five-at-5' and 'one-five' (5.0) lead; by the project-only score (the order before 0456) 'five-and-one' is second (4.6667).
      const mine = (slugs: (string | null)[]) => slugs.filter((x): x is string => x !== null && x in ids);

      // The walk, two to a page, so the cursor is minted ON fixture rows and crosses the rated region into the unrated tail.
      const walked: (string | null)[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 60; page++) {
        const r = await listContractors(via, { sort: 'rating', limit: 2, cursor });
        walked.push(...r.items.map((c) => c.slug));
        if (!r.nextCursor) break;
        cursor = r.nextCursor;
      }
      assert.deepEqual(mine(walked), FAIR, 'the rating order is not the fair score of the overall');

      // «٤٫٥ نجوم فأعلى»: the overall the card shows, 4.5 included, in the fair order. Not 'twenty-at-44' (4.4); not
      // 'five-and-three' or 'five-and-one', whose PROJECT average is 5.0 (the card's number before 0456); not the unrated.
      const floor = (await listContractors(via, { sort: 'rating', minRating: 4.5, limit: 50 })).items.map((c) => c.slug);
      assert.deepEqual(mine(floor),
        ['q455-twenty-at-49', 'q455-fifty-at-46', 'q455-five-at-5', 'q455-one-five', 'q455-half-and-half'],
        'the star floor is not the stars the card shows');

      // The card: the overall and every rating it is made of, and the project figures beside it, unchanged.
      const cards = new Map((await listContractors(via, { sort: 'rating', limit: 50 })).items.map((c) => [c.slug, c]));
      assert.deepEqual(cards.get('q455-five-and-one')?.overall, { count: 20, avg: 3 });
      assert.deepEqual([cards.get('q455-five-and-one')?.ratingCount, cards.get('q455-five-and-one')?.ratingAvg], [10, 5],
        'the project figures (the page\'s «تقييم المشاريع») moved with the card\'s stars');
      assert.deepEqual(cards.get('q455-half-and-half')?.overall, { count: 2, avg: 4.5 });
      assert.deepEqual(cards.get('q455-unrated')?.overall, { count: 0, avg: null }, 'no rating is no stars, never 0.0');

      // A CURSOR MINTED BEFORE 0456 carries a project-only score, on the same scale: it casts, and lands in the new order where its
      // number is. 'five-and-one''s old score with its id: everything below 4.6667 follows, so the page starts at 'fifty-at-46'.
      const old = await listContractors(via, { sort: 'rating', limit: 50, cursor: encodeCursor('rating', '4.6667', ids['q455-five-and-one']) });
      assert.deepEqual(mine(old.items.map((c) => c.slug)), FAIR.slice(1), 'an old cursor did not land where its number is');
    } finally {
      await owner.query('ROLLBACK');
      await owner.end();
    }
  });
});

describe("the sitemap names the directory, and only the directory (8d)", () => {
  test('a live contractor is listed by slug; a suspended one and a customer are not', async (t) => {
    if (!CONN) { t.skip('no database'); return; }
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      await owner.query('BEGIN');
      const via = {
        query: async (sql: string, params: readonly unknown[] = []) =>
          ({ rows: (await owner.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
      };
      const account = async (phone: string, slug: string, contractor: boolean, suspended = false) => {
        const { rows: [a] } = await owner.query(
          `INSERT INTO accounts (phone, name, slug, suspended_at, suspended_until)
           VALUES ($1, 'خريطة', $2, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN now() + interval '30 days' END)
           RETURNING id`, [phone, slug, suspended]);
        if (contractor) await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [a.id]);
      };
      await account('+966552170009', 'c8d-live', true);
      await account('+966552170010', 'c8d-suspended', true, true);
      await account('+966552170011', 'c8d-customer', false);
      const slugs = (await contractorSitemap(via)).items.map((e) => e.slug);
      // Presence first: the query reached the fixture, so the absences below are decisions.
      assert.ok(slugs.includes('c8d-live'), 'the live contractor is not in the sitemap');
      assert.ok(!slugs.includes('c8d-suspended'), 'a suspended contractor is in the sitemap');
      assert.ok(!slugs.includes('c8d-customer'), 'a customer is in the sitemap');
      assert.ok(!slugs.some((s) => /\+?9665\d{8}/.test(s)), 'a phone is in the sitemap');
    } finally {
      await owner.query('ROLLBACK');
      await owner.end();
    }
  });
});

