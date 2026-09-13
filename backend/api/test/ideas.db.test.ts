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
import { listIdeas, ideaByAddress } from '../src/ideas.ts';
import { describeRejection } from '../src/health.ts';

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
after(async () => { if (client) { await client.query('ROLLBACK'); await client.end(); } });

function needDb(t: { skip(reason: string): void }): boolean {
  if (client) return false;
  console.log(`NO DATABASE — C7/C8 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

/** Every photo the gallery serves for a query, followed across its own cursors. */
const walk = async (q: Record<string, unknown> = {}) => {
  const seen: string[] = [];
  let cursor: string | undefined;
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
