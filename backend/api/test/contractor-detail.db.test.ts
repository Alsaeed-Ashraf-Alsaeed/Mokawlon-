// منصة مقاولون — C2's SQL, against a real schema.
//
// Same reason as `contractors.db.test.ts`, which states it at length: nothing
// relates this package's column names to the columns that exist, so a migration
// renaming one would leave every unit test green. This runs the real statements
// and lets Postgres be the judge.
//
// THE SPLIT IN THIS FILE MIRRORS THAT ONE. The validity tests run as the APP
// role, because a statement that works as the owner proves nothing about the
// login the service uses — and one of them exists specifically to prove a
// GRANT. The shape test runs as the owner inside a rolled-back transaction,
// because it needs rows that no other connection may see, and it is therefore
// about the SQL's arithmetic and not about permissions. Said plainly so nobody
// reads its green as evidence about access.
//
// NO DEFAULT URL, and no skipping where a database was named: both rules and
// their reasons are in `contractors.db.test.ts`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { resolveContractor, contractorById } from '../../core/src/contractor-detail.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) {
      throw new Error(`no database was reached (${why}) — the checks below would `
        + 'have skipped and the run would have exited 0');
    }
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null;
    why = describeRejection(err);
    throw new Error(
      `DATABASE_URL names a database and it could not be reached (${why}) — `
      + 'the checks below would have skipped and the run would have exited 0. '
      + 'Unset DATABASE_URL to skip them deliberately, or point it at a database '
      + 'that is running.');
  }
  // Outside the catch above, so a wrong role is a failure and not a green skip.
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(
      `these tests certify the app role's access and are connected as '${who}' — `
      + 'DATABASE_URL must name mokawlon_owner, which is rewritten to mokawlon_app');
  }
});
after(async () => {
  await pool?.end();
  // The meter rows this file's calls charged (0582): its own key, so a second run within the hour starts fresh.
  if (CONN) {
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      await owner.query("DELETE FROM rate_limits WHERE scope = 'legacy_worker_address' AND key = $1", [METER_KEY]);
    } finally { await owner.end(); }
  }
});

/** Who this file's calls are charged to at the legacy door (0582, legal issue 31e): not an address, so no visitor's. */
const METER_KEY = 'test-contractor-detail-db';

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — C2's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

/**
 * Fixture numbers, written out and declared in
 * `backend/etl/fixtures/known-numbers.txt`, never assembled at runtime — an
 * assembled phone is invisible to the push gate's detector, which is worse than
 * either a declared literal or no fixture at all. The measurement and the
 * argument are at the top of `contractors.db.test.ts`; they are not repeated
 * here, because a second copy of that note is a second place for its own
 * example numbers to live.
 */
const UNKNOWN_PHONE = '+966590001999';
const DECOY_PHONE = '+966590001001';
const SUBJECT_PHONE = '+966590001007';
const CUSTOMER_PHONE = '+966590001042';
const LIVE_PHONE = '+966590001077';

// A uuid that is well-formed and belongs to nothing.
//
// HEX LETTERS RATHER THAN ZEROS, and not a cosmetic choice. The obvious
// placeholder fills its last group with zeros, which is a twelve-digit run and
// therefore phone-shaped, and the push gate's scanner refused the commit for
// it. It was right to: a scanner that reasoned about which long digit runs are
// "obviously" not numbers is a scanner that can be argued out of a real one.
// The fix is to stop it looking like a number, never to declare it as a known
// one.
//
// The first version of THIS COMMENT quoted the rejected placeholder, so the
// note about the hazard contained the hazard and was refused in turn. Worth
// leaving a line about, because it is the same shape as a sweep that matches
// its own retirement notice: describing a pattern in prose is one more place
// the pattern occurs.
const NOBODY = '01890a5d-ac96-774b-bcce-ffffffffffff';

describe("C2's statements are valid against the schema they describe", () => {
  test('the detail query names only columns that exist, and the app role may read them',
    async (t) => {
      if (needDb(t)) return;
      // Zero rows is the expected answer and is not the point — the point is
      // that Postgres parsed and planned every column, every sub-select and
      // every join in the statement the route actually issues. A renamed
      // `about_me`, a dropped `avg_response_minutes`, a `contractor_portfolio`
      // that lost `trade_ids`: each is 42703 here and green everywhere else.
      const body = await contractorById(via(pool!), NOBODY, 'id');
      assert.equal(body, null);
    });

  test('resolving by uuid and by slug are both valid, and neither opens the door',
    async (t) => {
      if (needDb(t)) return;
      assert.equal(await resolveContractor(via(pool!), NOBODY), null);
      // A slug-shaped address: no uuid cast, and it must not reach the legacy
      // lookup before the directory has been asked.
      assert.equal(await resolveContractor(via(pool!), 'no-such-slug-000000', METER_KEY), null);
    });

  test('THE APP ROLE MAY EXECUTE slug_resolve_worker, WHICH IS A GRANT AND NOT A SHAPE',
    async (t) => {
      if (needDb(t)) return;
      // `legacy_slugs` is readable by NO role — that is deliberate, because
      // `old_slug` for a worker is a phone number verbatim. The route reaches it
      // only through a SECURITY DEFINER function with `REVOKE ALL FROM PUBLIC`
      // and `GRANT EXECUTE` to `mokawlon_app` alone — since 0582 (legal issue
      // 31e) `slug_resolve_worker`, which charges the caller's meter first.
      //
      // So this asserts two different things that look alike from outside: that
      // the function exists with the signature the route calls (a wrong
      // argument order or type is 42883), and that this login is allowed to
      // call it (42501). Both arrive as a throw, and the message distinguishes
      // them for whoever reads the failure.
      const address = UNKNOWN_PHONE;
      const { rows } = await pool!.query(
        'SELECT slug_resolve_worker($1, $2) AS id', [address, METER_KEY]);
      assert.equal(rows[0].id, null, 'an unknown address resolved to something');
      // And the unmetered door no longer answers a contractor's address, to this login or any.
      await assert.rejects(
        () => pool!.query("SELECT slug_resolve('worker'::notification_target, $1) AS id", [address]),
        (err: { code?: string }) => err.code === '42501',
        'slug_resolve answered a worker address, which only the metered door may');
    });

  test('and the app role still cannot read the table behind it', async (t) => {
    if (needDb(t)) return;
    // The control for the test above: EXECUTE on the door is not SELECT on the
    // room. If this ever passes, the door stopped being the only way in and the
    // 3,071 rows behind it — every one an account id beside a phone number —
    // became enumerable by the login the API runs as.
    await assert.rejects(
      () => pool!.query('SELECT count(*) FROM legacy_slugs'),
      (err: { code?: string }) => err.code === '42501',
      'mokawlon_app can read legacy_slugs, which is the table slug_resolve exists to keep shut');
  });
});

describe('a customer is not a contractor, and the view is what says so', () => {
  test('a real contractor resolves, a customer does not, a deleted one stops',
    async (t) => {
    if (needDb(t)) return;
    // THE ASSERTION THE UNIT SUITE CANNOT MAKE. Against a fake database a
    // customer and an empty table give the same empty answer, so the exclusion
    // can only be shown where a customer actually exists and the real view
    // actually declines it. `mokawlon-3a` found the unit test that claimed this
    // and drove nothing.
    //
    // It also covers the shape 2f planted by hand: a 'worker' legacy address
    // pointing at an account with no profile. `slug_resolve` has no contractor
    // filter and `legacy_slugs` carries no constraint that supplies one, so the
    // door answers for it and only the destination re-check refuses.
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      await owner.query('BEGIN');

      // THE POSITIVE ARM FIRST, and it is not decoration. Everything else in
      // this test asserts `resolveContractor` returns NULL, so a version that
      // returned null unconditionally would pass all of it — the door control
      // below proves `slug_resolve` works and says nothing about the function
      // wrapping it. This arm is what makes the nulls mean "refused" rather
      // than "never worked".
      const { rows: [pro] } = await owner.query(
        'INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id, slug',
        [LIVE_PHONE, 'مقاول حقيقي']);
      await owner.query(
        'INSERT INTO contractor_profiles (account_id) VALUES ($1)', [pro.id]);
      await owner.query(
        `INSERT INTO legacy_slugs (entity, old_slug, entity_id)
         VALUES ('worker'::notification_target, $1, $2)`, [LIVE_PHONE, pro.id]);
      assert.deepEqual(await resolveContractor(via(owner), LIVE_PHONE, METER_KEY),
        { id: pro.id, slug: pro.slug, matchedBy: 'legacy' },
        'a real contractor did not resolve through their own legacy address, so '
        + 'every refusal below proves nothing');

      const { rows: [cust] } = await owner.query(
        'INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id, slug',
        [CUSTOMER_PHONE, 'عميل']);
      // No `contractor_profiles` row: that is the whole of what makes them a
      // customer, and 0030's own comment says so.
      const profiles = await owner.query(
        'SELECT count(*)::int n FROM contractor_profiles WHERE account_id = $1', [cust.id]);
      assert.equal(profiles.rows[0].n, 0, 'the fixture accidentally made a contractor');

      // By id, by their own canonical slug, and through the redirect door.
      assert.equal(await resolveContractor(via(owner), cust.id as string), null,
        'a customer resolved by id');
      assert.equal(await resolveContractor(via(owner), cust.slug as string), null,
        'a customer resolved by their own slug');

      await owner.query(
        `INSERT INTO legacy_slugs (entity, old_slug, entity_id)
         VALUES ('worker'::notification_target, $1, $2)`, [CUSTOMER_PHONE, cust.id]);
      // The control: the door DOES answer, so the refusal below is the
      // re-check's and not the door quietly finding nothing.
      const door = await owner.query(
        'SELECT slug_resolve_worker($1, $2) AS id', [CUSTOMER_PHONE, METER_KEY]);
      assert.equal(door.rows[0].id, cust.id,
        'the door did not resolve the planted address, so the next assertion proves nothing');
      assert.equal(await resolveContractor(via(owner), CUSTOMER_PHONE, METER_KEY), null,
        'a legacy address resolved to a customer');

      // AND ONE EXCLUSION THAT IS NOT THE PROFILE JOIN, which is the arm that
      // stops a narrow repair. `mokawlon-2f`'s point: substituting `accounts`
      // for the view drops all FOUR of its exclusions at once — no profile, not
      // deleted, not suspended, not canary — and the customer assertion above
      // catches that. But somebody fixing THAT red by bolting
      // `AND EXISTS (SELECT 1 FROM contractor_profiles …)` onto an `accounts`
      // query turns the customer case green again while a deleted contractor's
      // old address still resolves. This arm reds on that repair.
      //
      // One exclusion is enough here. The other two ride the same line and
      // belong to the view, which `backend/db` tests in its own right; the
      // point of this arm is that the re-check must read something carrying the
      // WHOLE set, not that each member needs a test at this layer.
      await owner.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [pro.id]);
      assert.equal(await resolveContractor(via(owner), LIVE_PHONE, METER_KEY), null,
        "a deleted contractor's legacy address still resolved");
    } finally {
      await owner.query('ROLLBACK').catch(() => {});
      await owner.end();
    }
  });
});

describe("C2's collections come back in the shape the route promises", () => {
  test('trades, areas, portfolio and counts, for one contractor', async (t) => {
    if (needDb(t)) return;
    // OWNER, IN A TRANSACTION THAT IS ALWAYS ROLLED BACK, for the same reason
    // the partition test in the sibling file gives: these rows are uncommitted
    // and no other connection could see them, so this is about the statement's
    // arithmetic rather than about permissions.
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      const asWho = (await owner.query('SELECT current_user')).rows[0].current_user;
      assert.equal(asWho, 'mokawlon_owner',
        `this fixture inserts rows and is connected as '${asWho}'`);
      await owner.query('BEGIN');

      // Reference ids from the seed rather than invented ones: `trade_id` and
      // `city_id` are real foreign keys and a made-up number is 23503.
      const trades = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows;
      const cities = (await owner.query('SELECT id FROM cities ORDER BY id LIMIT 2')).rows;
      assert.equal(trades.length, 2, 'the trade catalogue is not seeded');
      assert.equal(cities.length, 2, 'the city catalogue is not seeded');

      // TWO CONTRACTORS, AND THE ONE UNDER TEST IS THE SECOND. With one row in
      // an otherwise empty database, `WHERE d.id = $1` and `WHERE d.id = $1 OR
      // true` return the same thing — measured, that mutant survived — so the
      // test could not tell "the contractor asked for" from "the only
      // contractor there is". A decoy inserted first makes the difference
      // observable at `rows[0]`.
      const { rows: [decoy] } = await owner.query(
        'INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id',
        [DECOY_PHONE, 'مؤسسة أخرى']);
      await owner.query(
        'INSERT INTO contractor_profiles (account_id) VALUES ($1)', [decoy.id]);

      const ABOUT = 'نبذة للاختبار';
      const { rows: [acct] } = await owner.query(
        `INSERT INTO accounts (phone, name, about_me, city_id, region_id)
         VALUES ($1, $2, $3, $4, (SELECT region_id FROM cities WHERE id = $4))
         RETURNING id, slug, created_at`,
        [SUBJECT_PHONE, 'مؤسسة الاختبار', ABOUT, cities[0].id]);
      const id = acct.id as string;
      // Its counters before its profile, whose birth reads them for the stored overall (0456): three projects (13.5) and two
      // properties (8.0), so the overall, (4.5 + 4.0) / 2 = 4.25, rounds half away from zero to 4.3 over five ratings.
      await owner.query(
        `INSERT INTO account_ratings (account_id, project_count, project_sum, property_count, property_sum)
         VALUES ($1, 3, 13.5, 2, 8)`, [id]);
      await owner.query(
        `INSERT INTO contractor_profiles (account_id, rating_count, rating_avg, rating_score)
         VALUES ($1, 3, 4.5, 2.25)`, [id]);
      for (const [i, tr] of trades.entries()) {
        await owner.query(
          `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
           VALUES ($1, $2, $3, $4)`, [id, tr.id, i + 1, i === 0]);
      }
      for (const [i, c] of cities.entries()) {
        await owner.query(
          `INSERT INTO contractor_service_areas (account_id, city_id, is_primary)
           VALUES ($1, $2, $3)`, [id, c.id, i === 0]);
      }
      // Two more than the preview, so the cap and the total are distinguishable
      // — with exactly the preview count, a broken LIMIT and a correct one give
      // the same answer.
      const PHOTOS = 14;
      for (let i = 1; i <= PHOTOS; i++) {
        await owner.query(
          `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url)
           VALUES ($1, $2, $3, $4)`,
          [id, i, `عمل ${i}`, `https://files.mokawlon.com/public/images/x${i}.webp`]);
      }
      // TWO HIDDEN PHOTOGRAPHS, and they sit at ordinals 2 and 3 rather than at
      // the end — inside the preview window, so a route that ignores the switch
      // publishes them rather than merely miscounting. This route did: it had no
      // `is_hidden` clause at all, on either the strip or the total, and no test
      // here noticed because the fixture had nothing hidden in it. The fixture
      // gaining the power is what makes the assertions below able to fail.
      await owner.query(
        `UPDATE contractor_portfolio SET is_hidden = true
          WHERE account_id = $1 AND ordinal IN (2, 3)`, [id]);
      const HIDDEN = 2;
      await owner.query(
        `INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title)
         VALUES ($1, $2, $3)`, [id, 'job-1', 'مشروع']);

      const body = await contractorById(via(owner), id, 'id');
      assert.ok(body, 'the contractor did not come back at all');

      // IDENTITY FIRST. Everything below is about the row that came back, and
      // is worth nothing if it is somebody else's row.
      assert.equal(body.id, id, 'a different contractor came back');

      // EVERY SCALAR THE ROUTE PROMISES, read back as it went in. Not padding:
      // a column that stops arriving under the key `detail()` reads becomes an
      // empty string or a null rather than an error, so the failure is silent.
      // Measured — aliasing `d.about_me AS about_us` in the query left this
      // suite green until these lines existed, which is precisely the renamed
      // column this file was written to catch, arriving by the one route the
      // validity test cannot see.
      assert.equal(body.name, 'مؤسسة الاختبار');
      assert.equal(body.aboutMe, ABOUT);
      assert.equal(body.slug, acct.slug, 'the canonical address did not come back');
      assert.equal(body.cityId, Number(cities[0].id));
      assert.ok(body.regionId !== null, 'the region did not come back');
      assert.equal(body.verified, false, 'a fresh account is not verified');
      assert.equal(body.nafathVerified, false);
      assert.equal(body.isAvailable, true, 'the profile default did not come back');
      // The Riyadh DAY, never the instant.
      const day = new Date((acct.created_at as Date).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
      assert.equal(body.joinedAt, day);
      assert.equal(body.hourlyRateText, '');
      assert.equal(body.trades.length, 2);
      assert.equal(body.trades[0].isPrimary, true, 'trades are not ordered by ordinal');
      assert.equal(body.serviceAreas.length, 2);
      assert.equal(body.portfolio.length, 12, 'the portfolio preview is not capped');
      assert.equal(body.portfolioTotal, PHOTOS - HIDDEN,
        'the total counts hidden work, so it disagrees with what C4 will serve');
      assert.equal(body.jobsDoneCount, 1);
      assert.equal(body.ratingCount, 3);
      assert.equal(body.ratingAvg, 4.5);
      // The overall beside the project figures (0456): the card's stars, which the page's share text reads.
      assert.deepEqual(body.overall, { count: 5, avg: 4.3 });
      // The photos come back in album order, not whatever the planner chose —
      // and 2 and 3 are absent because they are hidden, so this one assertion
      // carries the order AND the switch.
      assert.deepEqual(body.portfolio.map((p) => p.ordinal),
        [1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
      // And a real URL survived the json round trip as itself.
      assert.equal(body.portfolio[0].imageUrl,
        'https://files.mokawlon.com/public/images/x1.webp');

      // HIDDEN WORK IS ABSENT FROM BOTH HALVES, asserted by name so a failure
      // says which property broke rather than only that a list changed.
      //
      // This route published hidden photographs on a public page and counted
      // them in the total, and nothing here went red, because the fixture had
      // none hidden — the guard was missing AND the thing that would have caught
      // it was missing in the same place. RLS is no backstop:
      // `contractor_portfolio_read` is `USING (true)`, so the app role sees every
      // row and the query is the only filter there is.
      //
      // `mokawlon-2f` measured the two runs that state the failure exactly, and
      // they are worth keeping as a pair rather than as one number:
      //
      //   NEW test vs the PRE-FIX shipped source   5 / 1   catches what shipped
      //   OLD test vs the PRE-FIX shipped source   6 / 0   why nothing went red
      //
      // The second line is the one that matters. The shipped code passed the
      // shipped test; a green suite was not evidence of anything here.
      //
      // ON HOW IT WAS FOUND, because the near-miss is the useful part. 2f read
      // this exact SELECT while checking which COLUMNS it published, quoted four
      // of its lines, and did not ask which ROWS it returned — on a public route,
      // on a table they had just established has no RLS barrier, which is the
      // combination that makes the query the only filter. Right file, wrong
      // question. Two questions, then, of any SELECT on a barrier-less table:
      // which columns, and which rows.
      const shown = body.portfolio.map((p) => p.id);
      const { rows: hiddenRows } = await owner.query(
        `SELECT id FROM contractor_portfolio
          WHERE account_id = $1 AND is_hidden`, [id]);
      assert.equal(hiddenRows.length, HIDDEN, 'the fixture hid nothing, so this proves nothing');
      for (const h of hiddenRows) {
        assert.ok(!shown.includes(h.id as string),
          'a photograph the contractor hid is on their public page');
      }

      // THREE OF THE FOUR ARE BACK, and this assertion has now been written
      // three ways — which is the record rather than churn.
      //
      // It first read `tradeIds`/`cityId` from columns nothing wrote, serving
      // `[]` and `null`. They were removed as redundant with the account fields
      // at the top level, since every photograph of one contractor had the same
      // values BY DEFINITION. YOUR-STEPS AP then made the columns an OVERRIDE
      // (`0203`), so "by definition" stopped being true — a photograph may name
      // its own trades and city and disagree — and redundant fields became
      // meaningful ones.
      //
      // `projectValue` is the one that did not come back: its UNIT is settled
      // (halalas, with a ceiling) and its DISCLOSURE is not.
      const item = body.portfolio[0] as unknown as Record<string, unknown>;
      assert.equal(item.projectValue, undefined,
        'a value whose unit is settled became a value to publish');
      assert.deepEqual(item.tradeIds, body.trades.map((t) => t.tradeId),
        'an untagged photograph did not fall back to the account s trades');
      assert.equal(item.cityId, body.cityId,
        'an unplaced photograph did not fall back to the account s city');
      assert.equal(item.completedOn, null, 'the fixture sets no completion date');
      assert.ok(body.trades.length > 0, 'the account-level trades are gone');
      assert.ok(body.cityId !== null, 'the account-level city is gone');

      // THE VISIBILITY FILTER IS THE VIEW'S AND NOT THE ROUTE'S, which is worth
      // one assertion because the route contains no `WHERE deleted_at IS NULL`
      // and a reader could reasonably wonder where it went.
      await owner.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [id]);
      assert.equal(await contractorById(via(owner), id, 'id'), null,
        'a deleted account was still served');
    } finally {
      await owner.query('ROLLBACK').catch(() => {});
      await owner.end();
    }
  });
});

describe("the response time keeps the card's evidence floor (8c)", () => {
  test('two answered quotes publish no response time; four do', async (t) => {
    if (needDb(t)) return;
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      await owner.query('BEGIN');
      const { rows: [acct] } = await owner.query(
        'INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id', [SUBJECT_PHONE, 'مؤسسة الرد']);
      // avg_response_minutes is GENERATED from the two counters: 60 / 2 = 30.
      await owner.query(
        `INSERT INTO contractor_profiles (account_id, quote_responses, quote_response_minutes)
         VALUES ($1, 2, 60)`, [acct.id]);
      const via = { query: async (sql: string, params: readonly unknown[] = []) =>
        ({ rows: (await owner.query(sql, params as unknown[])).rows as Record<string, unknown>[] }) };
      // A CONTROL that the view has a value to withhold, so the null below is the floor's.
      const { rows: [raw] } = await owner.query(
        'SELECT avg_response_minutes FROM contractor_directory WHERE id = $1', [acct.id]);
      assert.equal(Number(raw.avg_response_minutes), 30);
      assert.equal((await contractorById(via, acct.id, 'id'))?.avgResponseMinutes, null,
        'a response time was published from two answers');
      await owner.query(
        `UPDATE contractor_profiles SET quote_responses = 4, quote_response_minutes = 170 WHERE account_id = $1`,
        [acct.id]);
      assert.equal((await contractorById(via, acct.id, 'id'))?.avgResponseMinutes, 42.5);
    } finally {
      await owner.query('ROLLBACK');
      await owner.end();
    }
  });
});

