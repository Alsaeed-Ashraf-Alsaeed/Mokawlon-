// منصة مقاولون — C7 and C8 against the schema, and against rows that exist.
//
// WHAT THE UNIT SUITE CANNOT REACH. Its `spy()` fake returns its fixed rows
// whatever the SQL says, so every assertion there about the FILTERS is an
// assertion about statement text: that `contractor_trades` is named and
// `p.trade_ids` is not. That is the right guard for a refactor and it is not
// evidence that the filter selects the correct photographs, because no filter
// ever ran. Nor can a fake show an ORDER BY — the same hole `mokawlon-2f`
// measured on C3/C4, where a suite stayed green with the sort key deleted.
//
// So this file walks an ANTI-CORRELATED fixture: `created_at` counts DOWN as the
// uuidv7 ids count UP, so newest-first is the exact reverse of `id DESC` and an
// implementation that ignores the column produces the opposite list rather than
// the same one.
//
// AND IT CARRIES ITS OWN POSITIVE CONTROL FOR THE COLUMN THAT HAS NO WRITER.
// The claim this endpoint was rewritten around is that `contractor_portfolio`'s
// `trade_ids` and `city_id` are empty for every row in existence, so filtering
// on them served an empty gallery with a 200. A test that only shows the new
// filter working is consistent with the old one working too. Each filter test
// therefore ALSO reads the dead column on its own fixture rows and asserts it is
// empty — the mechanism, beside the result.
//
// WHAT THIS FILE DOES NOT CERTIFY, so nobody reads it as more than it is. The
// fixture is built and read over ONE connection as the owner with
// `app.role='etl'`, and `relforcerowsecurity` is false on `accounts` and
// `contractor_portfolio`, so the owner is exempt and every read here sees rows
// regardless of what the policies say. This is an ORDER, FILTER and JOIN suite.
// The app role's actual visibility of `contractor_portfolio` is certified by the
// committed arm in `contractor-reviews.db.test.ts`, which is the one place here
// that pays the price of a second connection — see its header for why that
// price is real and why no second arm should be added lightly.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { listIdeas, ideaByAddress } from '../../core/src/ideas.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let client: pg.Client | null = null, why = '';

const via = (c: pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

// Declared in `backend/etl/fixtures/known-numbers.txt`, written out rather than
// interpolated: a number built from a template is invisible to the scanner that
// reads that file, and the effect of hiding one is the same whether or not it
// was meant as an evasion.
const PHONES = {
  a: '+966590008006', b: '+966590008007', c: '+966590008008', d: '+966590008009',
};

// The address the old site minted: `encodeURIComponent(imageUrl)`. The URL has a
// `%2F` of its own, so the stored id carries `%252F` — the double escape that
// 404'd every idea page when it was decoded one time too many.
const LEGACY_URL = 'https://firebasestorage.googleapis.com/v0/b/m/o/images%2Fk.jpg?alt=media';
const LEGACY_ID = encodeURIComponent(LEGACY_URL);

let A = '', B = '', C = '', D = '';
const photosA: string[] = [];   // 5, anti-correlated, city 3, trades 7 and 9
let photoB = '', photoC = '', photoD = '', hidden = '', legacyPhoto = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('SELECT 1');
  } catch (err) {
    client = null; why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  await client.query('BEGIN');
  await client.query("SET LOCAL app.role = 'etl'");

  const account = async (phone: string, slug: string, name: string, city: number) => {
    const { rows: [r] } = await client!.query(
      `INSERT INTO accounts (phone, name, slug, city_id) VALUES ($1,$2,$3,$4) RETURNING id`,
      [phone, name, slug, city]);
    return r.id as string;
  };
  const contractor = async (id: string, trades: number[]) => {
    await client!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    for (let k = 0; k < trades.length; k += 1) {
      await client!.query(
        `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
         VALUES ($1,$2,$3,$4)`, [id, trades[k], k + 1, k === 0]);
    }
  };
  let seq = 0;
  const photo = async (
    owner: string, ordinal: number, daysOld: number,
    over: { hidden?: boolean; legacy?: string } = {},
  ) => {
    const { rows: [p] } = await client!.query(
      `INSERT INTO contractor_portfolio
         (account_id, ordinal, title, image_url, created_at, is_hidden, legacy_photo_id)
       VALUES ($1,$2,$3,$4, now() - ($5::int * interval '1 day'), $6, $7) RETURNING id`,
      // THE URL MUST NOT CONTAIN THE ACCOUNT ID. A first draft built it as
      // `https://x/${owner}-${ordinal}.webp`, which put the uuid into the item
      // through a field that legitimately carries it — and the phone/id test
      // below went red on the fixture rather than on the code. Production URLs
      // are keyed by the OBJECT's own uuid, never the owner's.
      [owner, ordinal, `مشروع ${ordinal}`,
       `https://files.mokawlon.com/public/images/${(seq += 1)}.webp`,
       daysOld, over.hidden === true, over.legacy ?? null]);
    return p.id as string;
  };

  A = await account(PHONES.a, 'c7-a', 'مقاول أ', 3);
  B = await account(PHONES.b, 'c7-b', 'مقاول ب', 5);
  C = await account(PHONES.c, 'c7-c', 'مقاول ج', 3);
  D = await account(PHONES.d, 'c7-d', 'مقاول د', 3);
  // ALL FOUR GET A PROFILE, AND THAT IS NOT A CHOICE.
  // `contractor_portfolio.account_id` references `contractor_profiles`, not
  // `accounts` — measured, 23503 on the first draft of this fixture, which gave
  // D no profile in order to test a customer's photo. There is no such photo: a
  // portfolio row cannot exist without a contractor profile behind it, so the
  // directory's inner join can never be the thing that catches one. What it
  // catches is the directory's OTHER predicates, and those are what C and D
  // exercise below.
  await contractor(A, [7, 9]);
  await contractor(B, [9]);
  await contractor(C, [7]);
  await contractor(D, [7]);

  // A's five, newest first in insertion order: ids ascend as `created_at` falls.
  for (let k = 0; k < 5; k += 1) photosA.push(await photo(A, k + 1, k));
  photoB = await photo(B, 1, 10);
  photoC = await photo(C, 1, 11);
  photoD = await photo(D, 1, 12);
  hidden = await photo(A, 6, 13, { hidden: true });
  legacyPhoto = await photo(A, 7, 14, { legacy: LEGACY_ID });

  // Two contractors the directory declines for its two different reasons. In
  // both cases the account row and the portfolio row are still there, and only
  // the view's predicate removes them — which is what makes the join's work
  // visible rather than incidental.
  await client.query(
    `UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '30 days'
      WHERE id = $1`, [C]);
  await client.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [D]);
});
after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

function needDb(t: { skip(reason: string): void }): boolean {
  if (client) return false;
  console.log(`NO DATABASE — C7/C8 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

/** Every photo the gallery serves for a query, followed across its own cursors. */
const walk = async (q: Record<string, unknown> = {}) => {
  const seen: string[] = [];
  let cursor: string | undefined;
  // `limit: 2` under `guard < 20` sees at most 40 rows, and the fixture is
  // nowhere near that. If it ever crosses, a "must NOT include" assertion could
  // pass because the walk stopped early rather than because the row was
  // filtered — the page-cap shape D1's partition test has. Protected today by
  // the exact-set assertion on `photosA`, which reds first if the walk goes
  // short. (`mokawlon-3a`, as a latent note rather than a finding.)
  for (let guard = 0; guard < 20; guard += 1) {
    const page = await listIdeas(via(client!), { limit: 2, cursor, ...q });
    seen.push(...page.items.map((i) => i.id));
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return seen;
};

/** What the abandoned filter would have matched, on these same rows. */
const deadColumns = async () => {
  const { rows } = await client!.query(
    `SELECT count(*)::int AS n,
            count(*) FILTER (WHERE trade_ids <> '{}')::int AS with_trades,
            count(city_id)::int AS with_city
       FROM contractor_portfolio WHERE account_id = ANY($1::uuid[])`, [[A, B, C, D]]);
  return rows[0] as { n: number; with_trades: number; with_city: number };
};

describe('C7 serves the gallery newest first', () => {
  test('THE ORDER IS THE FIXTURE S, and paging reproduces it exactly', async (t) => {
    if (needDb(t)) return;
    const seen = await walk();
    const mine = seen.filter((id) => photosA.includes(id));
    // Row 0 is `now()`, row 4 is four days old, ids ascend — so newest-first is
    // 0 1 2 3 4, the REVERSE of `id DESC`.
    assert.deepEqual(mine, photosA,
      `the gallery served A's photos in the wrong order.\n  got      `
      + `${mine.map((id) => photosA.indexOf(id)).join(' ')}\n  expected 0 1 2 3 4`);
    assert.equal(new Set(seen).size, seen.length, 'a photo was served twice across pages');
  });

  test('the gallery indexes break a tie DESC, as C7 and C8 read it (0218)', async (t) => {
    if (needDb(t)) return;
    // Pinned by definition: a tiebreak ASC against the query's DESC made every page inside a
    // tie group read all of it, and the loader writes one large tie group (0218's header).
    const { rows } = await client!.query(
      `SELECT indexname, indexdef FROM pg_indexes
        WHERE tablename = 'contractor_portfolio'
          AND indexname IN ('contractor_portfolio_gallery', 'contractor_portfolio_city')
        ORDER BY indexname`);
    assert.deepEqual(rows.map((r) => r.indexdef), [
      'CREATE INDEX contractor_portfolio_city ON public.contractor_portfolio USING btree '
        + '(city_id, created_at DESC, id DESC) WHERE (NOT is_hidden)',
      'CREATE INDEX contractor_portfolio_gallery ON public.contractor_portfolio USING btree '
        + '(created_at DESC, id DESC) WHERE (NOT is_hidden)',
    ]);
  });

  test('hidden work is not in the gallery', async (t) => {
    if (needDb(t)) return;
    assert.ok(!(await walk()).includes(hidden), 'the owner s own switch was ignored');
  });
});

describe('C7 filters on the contractor, and the dead columns prove it had to', () => {
  test('THE TRADE FILTER SELECTS THE RIGHT PHOTOGRAPHS', async (t) => {
    if (needDb(t)) return;
    const dead = await deadColumns();
    assert.equal(dead.with_trades, 0,
      `the fixture filled contractor_portfolio.trade_ids on ${dead.with_trades} of `
      + `${dead.n} rows, so this test no longer separates the two implementations`);

    // A holds trades 7 and 9; B holds 9 only.
    const seven = await walk({ trade: 7 });
    assert.ok(photosA.every((id) => seven.includes(id)), 'a matching photo was dropped');
    assert.ok(!seven.includes(photoB), "a photo of B's was served for a trade B does not hold");
    assert.ok(seven.length > 0, 'the trade filter served an empty gallery — the old behaviour');

    const nine = await walk({ trade: 9 });
    assert.ok(nine.includes(photoB), 'B holds trade 9 and was not served');
    assert.ok(photosA.every((id) => nine.includes(id)), 'A holds trade 9 too and was dropped');

    // A trade nobody holds is empty — so "served rows" above is a choice the
    // filter made, not a filter that never ran.
    assert.deepEqual(await walk({ trade: 61 }), [], 'an unheld trade served photographs');
  });

  test('THE CITY FILTER SELECTS ON THE ACCOUNT, not on the photo row', async (t) => {
    if (needDb(t)) return;
    const dead = await deadColumns();
    assert.equal(dead.with_city, 0,
      `the fixture filled contractor_portfolio.city_id on ${dead.with_city} of `
      + `${dead.n} rows, so this test no longer separates the two implementations`);

    const three = await walk({ city: 3 });      // A lives in 3, B in 5
    assert.ok(photosA.every((id) => three.includes(id)), 'a photo in the city was dropped');
    assert.ok(!three.includes(photoB), 'a photo from another city was served');

    const five = await walk({ city: 5 });
    assert.deepEqual(five, [photoB], 'the other city served the wrong set');
  });

  test('the two filters compose rather than replacing one another', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await walk({ trade: 9, city: 5 }), [photoB]);
    // B is in city 5 and holds 9, but not 7: the pair must intersect.
    assert.deepEqual(await walk({ trade: 7, city: 5 }), [],
      'the two filters did not intersect — one of them was dropped');
  });

  test('WHAT IS SHOWN IS WHAT WAS FILTERED', async (t) => {
    if (needDb(t)) return;
    const page = await listIdeas(via(client!), { trade: 7, limit: 50 });
    const item = page.items.find((i) => i.id === photosA[0]);
    assert.ok(item, "A's newest photo was not served for a trade A holds");
    assert.ok(item.tradeIds.includes(7), 'the filter matched on a trade the item does not show');
    assert.deepEqual(item.tradeIds, [7, 9], 'the published trades lost their order');
    assert.equal(item.cityId, 3, 'the published city is not the account s');
  });
});

describe('AP: a photograph may disagree with its contractor', () => {
  // THE POINT OF THE OVERRIDE, against real rows. A fake cannot show it: the
  // whole question is whether the CASE picks the photograph's value over the
  // account's, and a fake returns whatever it is handed either way.
  //
  // The fixture is built so the two disagree in both directions at once — the
  // photograph names a trade its contractor does NOT hold, and a city its
  // contractor is NOT in. If the override is not applied, the photo comes back
  // with A's trades and A's city, which the assertions below name explicitly.

  test('ITS OWN TRADE AND CITY WIN, and the contractor s are not shown', async (t) => {
    if (needDb(t)) return;
    const { rows: [p] } = await client!.query(
      `INSERT INTO contractor_portfolio
         (account_id, ordinal, title, image_url, created_at, trade_ids, city_id)
       VALUES ($1, 20, 'عمل في مدينة أخرى',
               'https://files.mokawlon.com/public/images/ap-1.webp',
               now(), ARRAY[$2::smallint], $3) RETURNING id`,
      [A, 61, 5]);

    const page = await listIdeas(via(client!), { limit: 50 });
    const item = page.items.find((i) => i.id === (p.id as string))!;
    assert.ok(item, 'the tagged photograph did not come back at all');
    assert.deepEqual(item.tradeIds, [61],
      'the photograph names trade 61; its contractor holds 7 and 9, and '
      + `the gallery showed ${item.tradeIds.join(', ')}`);
    assert.equal(item.cityId, 5,
      'the photograph names city 5 and its contractor is in 3, and the gallery '
      + 'showed the contractor s');
  });

  test('AND THE FILTER AGREES WITH WHAT IT SHOWS, in both directions', async (t) => {
    if (needDb(t)) return;
    // Filtering on one value and publishing another is the defect this endpoint
    // already had. Here the tagged photo must be FOUND by its own trade and NOT
    // found by its contractor's — the second half is what makes it an override
    // rather than an addition.
    const { rows: [p] } = await client!.query(
      `SELECT id FROM contractor_portfolio WHERE account_id = $1 AND ordinal = 20`, [A]);
    const tagged = p.id as string;

    const byOwn = await walk({ trade: 61 });
    assert.ok(byOwn.includes(tagged), 'the photograph is not found by the trade it names');

    const byContractor = await walk({ trade: 7 });
    assert.ok(!byContractor.includes(tagged),
      'the photograph names trade 61 and was still served under its contractor s 7 — '
      + 'the tag narrows nothing, so it is decoration rather than an override');

    // Its untagged siblings are unaffected and still answer to the account.
    assert.ok(photosA.every((id) => byContractor.includes(id)),
      'an untagged photograph stopped falling back to its contractor');
  });

  test('THE CITY FILTER AGREES WITH WHAT IT SHOWS, in both directions, and follows a contractor who moves (0335)', async (t) => {
    if (needDb(t)) return;
    // The filter reads the stored `effective_city_id`; the item shows the coalesce read live. They
    // agree only while the triggers keep them agreeing — which is what a move tests.
    const { rows: [p] } = await client!.query(
      `SELECT id FROM contractor_portfolio WHERE account_id = $1 AND ordinal = 20`, [A]);
    const tagged = p.id as string;
    assert.ok((await walk({ city: 5 })).includes(tagged), 'the photograph is not found by the city it names');
    assert.ok(!(await walk({ city: 3 })).includes(tagged),
      'the photograph names city 5 and was still served under its contractor s 3');

    await client!.query('UPDATE accounts SET city_id = 7 WHERE id = $1', [A]);
    try {
      const seven = await walk({ city: 7 });
      assert.ok(photosA.every((id) => seven.includes(id)), 'a moved contractor s photographs are not found in the new city');
      assert.ok(!seven.includes(tagged), 'the photograph that names city 5 moved with its contractor');
      assert.ok(!(await walk({ city: 3 })).some((id) => photosA.includes(id)), 'the old city still serves them');
      const shown = (await listIdeas(via(client!), { city: 7, limit: 50 })).items.find((i) => i.id === photosA[0])!;
      assert.equal(shown.cityId, 7, 'filtered by the new city and shown in the old one');
    } finally {
      await client!.query('UPDATE accounts SET city_id = 3 WHERE id = $1', [A]);
    }
  });

  test('C7 FILTERS BY THE STORED CITY AND REGION, not by the live coalesce — the indexes serve the stored ones (0335, 0546)', async (t) => {
    if (needDb(t)) return;
    // The two agree while the triggers work, so only a row where they DISAGREE can tell which one the
    // query reads: the stored value moved behind the trigger's back, the trigger off for one statement.
    // Inside the suite's own transaction (the owner may), which the file rolls back at the end — never a
    // BEGIN/COMMIT of its own, which would commit every fixture above.
    const victim = photosA[0];
    await client!.query('ALTER TABLE contractor_portfolio DISABLE TRIGGER contractor_portfolio_effective_city');
    try {
      // The PAIR, a city in its region: 0546 holds the two together (a foreign key and a CHECK), trigger or no trigger.
      await client!.query('UPDATE contractor_portfolio SET effective_city_id = 7, effective_region_id = 7 WHERE id = $1', [victim]);
    } finally {
      await client!.query('ALTER TABLE contractor_portfolio ENABLE TRIGGER contractor_portfolio_effective_city');
    }
    try {
      assert.ok((await walk({ city: 7 })).includes(victim), 'the stored city 7 did not find it: the query reads something else');
      assert.ok(!(await walk({ city: 3 })).includes(victim), 'found by the live city 3: the query reads the coalesce, which no index serves');
      assert.ok((await walk({ region: 7 })).includes(victim), 'the stored region 7 did not find it: the query reads something else');
      assert.ok(!(await walk({ region: 3 })).includes(victim), 'found by the live region 3: the query does not read the stored region');
    } finally {
      await client!.query('UPDATE contractor_portfolio SET effective_city_id = NULL WHERE id = $1', [victim]);
    }
  });

  test('REGION (0546): a region\'s own entry widens to its whole region; the photograph\'s own city still decides; it composes, and follows a move', async (t) => {
    if (needDb(t)) return;
    // A is filed under 3, a region's own entry; the tagged photograph names 5, another region's.
    const { rows: [p] } = await client!.query(
      `SELECT id FROM contractor_portfolio WHERE account_id = $1 AND ordinal = 20`, [A]);
    const tagged = p.id as string;
    const { rows: [c] } = await client!.query(
      'SELECT id FROM cities WHERE region_id = 3 AND NOT is_region ORDER BY id LIMIT 1');
    // B (region 5, trade 9) shows work in a city of region 3 that is not its entry: what `city=3` never found.
    const { rows: [w] } = await client!.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url, created_at, city_id)
       VALUES ($1, 21, 'عمل في مدينة من المنطقة', 'https://files.mokawlon.com/public/images/region-1.webp', now(), $2)
       RETURNING id`, [B, c.id]);
    const widened = w.id as string;
    try {
      const three = await walk({ region: 3 });
      assert.ok(photosA.every((id) => three.includes(id)), 'the region dropped a photograph filed under its own entry');
      assert.ok(three.includes(widened), 'the region did not reach its other cities');
      assert.ok(!three.includes(photoB), 'a photograph of another region was served');
      assert.ok(!three.includes(tagged), 'the photograph names city 5 and was served under its contractor s region');
      assert.ok((await walk({ region: 5 })).includes(tagged), 'the photograph is not found by the region of the city it names');
      // CONTROL: the city alone does not widen, which is the defect this fixes.
      assert.ok(!(await walk({ city: 3 })).includes(widened), 'city=3 found a photograph of another city');
      // AND, with a trade and with a city.
      const sevens = await walk({ region: 3, trade: 7 });
      assert.ok(photosA.every((id) => sevens.includes(id)) && !sevens.includes(widened), 'region and trade do not intersect');
      assert.deepEqual(await walk({ region: 3, city: c.id }), [widened]);
      assert.deepEqual(await walk({ region: 3, city: 5 }), [], 'a city of another region is not in the region');
      // A contractor who moves to another region takes the photographs that name no city with them.
      await client!.query('UPDATE accounts SET city_id = 7 WHERE id = $1', [A]);
      try {
        const seven = await walk({ region: 7 });
        assert.ok(photosA.every((id) => seven.includes(id)), 'a moved contractor s photographs are not in the new region');
        assert.ok(!(await walk({ region: 3 })).some((id) => photosA.includes(id)), 'the old region still serves them');
      } finally {
        await client!.query('UPDATE accounts SET city_id = 3 WHERE id = $1', [A]);
      }
    } finally {
      await client!.query('DELETE FROM contractor_portfolio WHERE id = $1', [widened]);
    }
  });

  test('A COMPLETION DATE ARRIVES AS A STRING, which is the timezone-proof claim',
    async (t) => {
      if (needDb(t)) return;
      await client!.query(
        `UPDATE contractor_portfolio SET completed_on = DATE '2026-02-01'
          WHERE account_id = $1 AND ordinal = 20`, [A]);

      // THE VALUE ASSERTION ALONE WAS DEGENERATE AND `mokawlon-2f` MEASURED IT.
      // node-postgres parses a DATE at LOCAL midnight, so dropping the
      // `::text` cast only changes the answer EAST of UTC:
      //
      //     UTC                   2026-02-01  both ways   <- cannot fail
      //     America/Los_Angeles   2026-02-01  both ways   <- cannot fail
      //     Asia/Riyadh           2026-01-31  without     <- the bug
      //     Pacific/Apia          2026-01-31  without
      //
      // The product's entire user base is UTC+3 and a CI runner defaults to
      // UTC, so an assertion on the VALUE could not distinguish the fixed code
      // from the broken code in the place it most needs to. Same shape as a
      // fixture degenerate on its sort key — except the degenerate value here
      // is the DEFAULT environment.
      //
      // WHAT ACTUALLY GUARDS THE CAST IS IN THE UNIT SUITE, and it is neither
      // of the two things 2f and I proposed: `ideas.test.ts` asserts the
      // STATEMENT contains `completed_on::text`. That is timezone-independent
      // and names the mechanism directly. Measured against the nastiest mutant —
      // drop the cast AND "helpfully" restore `iso(...).slice(0,10)` in the
      // mapper, which is green on a value assertion under UTC — it reds there
      // and nowhere else.
      //
      // The value assertion below also catches the simpler mutant under UTC,
      // but only because the mapper is now `String()`: a `Date` renders as
      // "Sun Feb 01 2026 …" rather than being quietly normalised. That is an
      // accident of the mapper, not a property to rely on.
      //
      // The two queries here are a CONTROL on the driver, not a guard on this
      // endpoint: they assert that `pg` still parses a bare DATE into a `Date`,
      // which is the behaviour the cast exists to avoid. If that ever stops
      // being true the cast becomes unnecessary and this control says so.
      const { rows } = await client!.query(
        `SELECT completed_on::text AS with_cast, completed_on AS without_cast
           FROM contractor_portfolio WHERE account_id = $1 AND ordinal = 20`, [A]);
      assert.equal(typeof rows[0].with_cast, 'string',
        'the cast no longer yields a string, so the endpoint is parsing a date in JS');
      assert.ok(rows[0].without_cast instanceof Date,
        'pg no longer parses a bare DATE into a Date — if that is true the cast is '
        + 'unnecessary, and this control has outlived the driver behaviour it guards');

      const page = await listIdeas(via(client!), { limit: 50 });
      const item = page.items.find((i) => i.completedOn !== null);
      assert.ok(item, 'no photograph came back with a completion date');
      assert.equal(item.completedOn, '2026-02-01',
        'the date is wrong — under a UTC runner this can only mean the mapper, since '
        + 'the timezone bug it used to catch is invisible here');
    });

  test('and project_value is still not on the wire, unit or no unit', async (t) => {
    if (needDb(t)) return;
    await client!.query(
      `UPDATE contractor_portfolio SET project_value = 25000000
        WHERE account_id = $1 AND ordinal = 20`, [A]);
    const body = JSON.stringify(await listIdeas(via(client!), { limit: 50 }));
    assert.ok(!body.includes('25000000'), 'the project value reached a public card');
    assert.ok(!body.includes('projectValue'), 'the field is declared');
  });
});

describe('C7 shows no work without a maker', () => {
  test('A SUSPENDED CONTRACTOR S WORK LEAVES WITH THEM', async (t) => {
    if (needDb(t)) return;
    // The row is still in `contractor_portfolio`; only the directory's predicate
    // removes it. An INNER join is what turns that into an absent tile.
    const { rows } = await client!.query(
      'SELECT count(*)::int AS n FROM contractor_portfolio WHERE id = $1', [photoC]);
    assert.equal(rows[0].n, 1, 'the fixture row is gone, so this proves nothing');
    assert.ok(!(await walk()).includes(photoC), "a suspended contractor's work is on the grid");
  });

  test('A DELETED ACCOUNT S WORK GOES WITH IT — the directory s other predicate', async (t) => {
    if (needDb(t)) return;
    // Deletion here is SOFT: the account row survives and so does the portfolio
    // row, because the account was never removed for the cascades to follow.
    // Only `deleted_at IS NULL` in the directory takes the photograph off the
    // grid, and an INNER join is what turns that into an absent tile.
    const { rows } = await client!.query(
      'SELECT count(*)::int AS n FROM contractor_portfolio WHERE id = $1', [photoD]);
    assert.equal(rows[0].n, 1, 'the fixture row is gone, so this proves nothing');
    assert.ok(!(await walk()).includes(photoD), 'a deleted account s work is on the grid');
  });

  test('the maker is published by slug and name, never by phone', async (t) => {
    if (needDb(t)) return;
    const page = await listIdeas(via(client!), { limit: 50 });
    const item = page.items.find((i) => i.id === photosA[0])!;
    assert.equal(item.contractorSlug, 'c7-a');
    assert.equal(item.contractorName, 'مقاول أ');
    const body = JSON.stringify(item);
    assert.ok(!body.includes('96659'), 'a phone reached the item');
    assert.ok(!body.includes(A), "the maker's account id reached the item");
  });
});

describe('C8 resolves a real stored address', () => {
  test('THE DECODED FORM FINDS THE STORED ONE — the whole bug, end to end', async (t) => {
    if (needDb(t)) return;
    // What a router hands over is `LEGACY_URL`; what the column holds is
    // `LEGACY_ID`. Matching only what arrived is what 404'd the gallery.
    const { rows } = await client!.query(
      'SELECT legacy_photo_id FROM contractor_portfolio WHERE id = $1', [legacyPhoto]);
    assert.equal(rows[0].legacy_photo_id, LEGACY_ID, 'the fixture did not store the encoded id');
    assert.ok(LEGACY_ID.includes('%252F'), 'the fixture lost the double escape it exists for');

    const hit = await ideaByAddress(via(client!), LEGACY_URL);
    assert.equal(hit?.matchedBy, 'legacy', 'the decoded address found nothing');
    assert.equal(hit?.item.id, legacyPhoto);
  });

  test('the stored spelling resolves too', async (t) => {
    if (needDb(t)) return;
    const hit = await ideaByAddress(via(client!), LEGACY_ID);
    assert.equal(hit?.item.id, legacyPhoto, 'the id as stored did not resolve');
  });

  test('a uuid resolves as an id, and carries the maker', async (t) => {
    if (needDb(t)) return;
    const hit = await ideaByAddress(via(client!), photosA[0]);
    assert.equal(hit?.matchedBy, 'id');
    assert.equal(hit?.item.contractorSlug, 'c7-a');
    assert.deepEqual(hit?.item.tradeIds, [7, 9]);
  });

  test('hidden work is not reachable by its address', async (t) => {
    if (needDb(t)) return;
    assert.equal(await ideaByAddress(via(client!), hidden), null);
  });

  test('a suspended contractor s photo is not reachable by its address either', async (t) => {
    if (needDb(t)) return;
    // The join is INNER here for the same reason it is in the gallery: the
    // detail page would otherwise render a photograph with no one behind it.
    assert.equal(await ideaByAddress(via(client!), photoC), null);
  });

  test('an address nobody minted is null', async (t) => {
    if (needDb(t)) return;
    assert.equal(await ideaByAddress(via(client!), 'https://example.invalid/nothing.jpg'), null);
    assert.equal(
      await ideaByAddress(via(client!), '01890a5d-ac96-774b-bcce-b302099cffff'), null);
  });
});
