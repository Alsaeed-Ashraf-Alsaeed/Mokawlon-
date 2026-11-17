// منصة مقاولون — H1's SQL, against a real schema.
//
// Nothing relates this package's column names to the columns that exist, so a
// migration renaming one leaves every unit test green. This runs the real
// statement and lets Postgres be the judge. The role split and why a NAMED and
// unreachable database is a failure rather than a skip are in
// `contractors.db.test.ts`.
//
// FIXTURE NUMBERS ARE LITERALS AND ARE DECLARED, and different from every other
// db test's: `node --test` runs files in parallel, and two rolled-back
// transactions inserting the same phone would meet on the unique index.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { listListings, listingStrip, listingSitemap, liveListingCount, decodeCursor, SORTS, type Sort } from '../../core/src/listings.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { buildServer } from '../src/server.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';

const OWNER_A = '+966590005001';
const OWNER_B = '+966590005002';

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
    pool = null;
    why = describeRejection(err);
    throw new Error(
      `DATABASE_URL names a database and it could not be reached (${why}) — `
      + 'the checks below would have skipped and the run would have exited 0.');
  }
  // WHO IS CONNECTED IS PART OF THE CLAIM.
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(`these tests certify the app role's access, connected as '${who}'`);
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — H1's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("H1's statement is valid against the schema it describes", () => {
  test('every column it names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    const page = await listListings(via(pool!), {});
    assert.ok(Array.isArray(page.items));
  });

  test('every filter is valid SQL, all twelve at once', async (t) => {
    if (needDb(t)) return;
    const page = await listListings(via(pool!), {
      offerGroup: 'sale', category: 'cement', city: 1, region: 1, district: 1,
      condition: 'used', brand: 'كاتربيلر', deliveryOnly: true, qtyMin: 1,
      priceMin: 1, priceMax: 9_000_000, postedAfter: '2020-01-01T00:00:00Z',
    });
    assert.ok(Array.isArray(page.items));
  });

  test('the cursor predicate is valid SQL under every sort, including the null tail',
    async (t) => {
      if (needDb(t)) return;
      // Minted by the encoder, never assembled inline: a hand-built cursor is a
      // shape the code does not mint, which has made a test stay green while
      // page two was a 500 and go red while the route was fine.
      for (const sort of SORTS) {
        const key = sort === 'newest' || sort === 'oldest' ? '2026-01-01 00:00:00.123456+00' : '2500.00';
        const page = await listListings(via(pool!), {
          sort, cursor: encodeCursor(sort, key, '01890a5d-ac96-774b-bcce-fffffffff101') });
        assert.ok(Array.isArray(page.items), `${sort} paged cursor`);
      }
      for (const sort of ['priceAsc', 'priceDesc'] as Sort[]) {
        const page = await listListings(via(pool!), {
          sort, cursor: encodeCursor(sort, null, '01890a5d-ac96-774b-bcce-fffffffff102') });
        assert.ok(Array.isArray(page.items), `${sort} null-key tail`);
      }
    });

  test('AND THE BOARD PUBLISHES NO CONTACT, NO COORDINATE, NO SPECS', async (t) => {
    if (needDb(t)) return;
    // The view keeps them for H3, the detail page; the response is where they
    // leave. Read from a page's shape so it follows the code — `card()` builds
    // field by field, and a field added there without a decision shows here.
    const page = await listListings(via(pool!), { limit: 1 });
    const shape = Object.keys((page.items[0] ?? {
      id: '', slug: null, title: '', description: '', categoryKey: null,
      offerType: null, offerGroup: null, condition: null, brand: null, model: null,
      quantity: null, minOrder: null, unitKey: null, unitRaw: null, price: null,
      priceText: '', priceUnit: null, priceNegotiable: false, vatIncluded: false,
      cityId: null, regionId: null, districtId: null, districtRaw: null,
      deliveryScope: null, deliveryAvailable: false, dealStatus: null,
      coverImage: null, postedAt: '',
    }) as unknown as Record<string, unknown>);
    for (const forbidden of ['contactPhone', 'contact_phone', 'location', 'locationUrl',
                             'location_url', 'locationRaw', 'ownerId', 'owner_id',
                             'specs', 'legacyKey', 'legacySlug', 'migrated', 'status']) {
      assert.ok(!shape.includes(forbidden), `the board publishes ${forbidden}`);
    }
    // THE CONTROL: every assertion above is an absence and an empty shape
    // satisfies all of them.
    assert.ok(shape.includes('priceText') && shape.includes('title'),
      `the card shape was not read, so the absences checked nothing: ${shape}`);
  });

  test('and the view it reads still hides the columns f0a8b4f took away', async (t) => {
    if (needDb(t)) return;
    const { rows } = await pool!.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'listings_live'`);
    const cols = rows.map((r) => String(r.column_name));
    for (const forbidden of ['legacy_slug', 'legacy_key', 'legacy_contact_phone',
                             'location_raw', 'review_note', 'reviewed_by']) {
      assert.ok(!cols.includes(forbidden), `listings_live carries ${forbidden}`);
    }
    assert.ok(cols.includes('title') && cols.includes('price_text'),
      `listings_live was not found, so the assertion checked nothing: ${cols}`);
  });

  test('BOTH PRICE DIRECTIONS ALREADY HAD AN INDEX, WITHOUT A nullif', async (t) => {
    if (needDb(t)) return;
    // The properties board needed `nullif(price, 0)` because its column is
    // `NOT NULL DEFAULT 0`, and that took it off an index until a matching
    // expression index and a descending twin were added. `listings.price` is
    // NULLABLE, and `0090` declared both directions in `7828099` — whose message
    // is "Unpriced is not free, and the number cannot contradict the words".
    //
    // Pinned so a later hand cannot make `listings` match `properties` by
    // reflex: adding a `nullif` here would take THIS board off two indexes that
    // already exist, which is the properties defect run in reverse.
    //
    //   indoption, measured: 0 = ASC NULLS LAST, 1 = DESC NULLS LAST
    const EXPECTED = {
      newest:    { orderBy: 'l.posted_at DESC', key: 'posted_at', opt: 3 },
      // The same index read backwards: DESC NULLS FIRST walked the other way is ASC NULLS LAST, and posted_at is NOT
      // NULL. The plan test below shows the backward scan; this keeps the index's own direction pinned.
      oldest:    { orderBy: 'l.posted_at ASC', key: 'posted_at', opt: 3 },
      priceAsc:  { orderBy: 'l.price ASC NULLS LAST', key: 'price', opt: 0 },
      priceDesc: { orderBy: 'l.price DESC NULLS LAST', key: 'price', opt: 1 },
    } as const;
    const { rows: keys } = await pool!.query(`
      SELECT c.relname AS index,
             pg_get_indexdef(i.indexrelid, k.ord::int, true) AS keydef,
             i.indoption[k.ord - 1] AS opt
        FROM pg_index i
        JOIN pg_class c ON c.oid = i.indexrelid
        JOIN pg_class t ON t.oid = i.indrelid,
             LATERAL generate_series(1, i.indnkeyatts) k(ord)
       WHERE t.relname = 'listings' AND i.indpred IS NOT NULL`);

    for (const sort of SORTS) {
      const want = EXPECTED[sort as keyof typeof EXPECTED];
      const emitted = await captureSql({ sort });
      const orderKey = /ORDER BY (.+?), l\.id (?:ASC|DESC)/.exec(emitted)?.[1]?.trim();
      assert.equal(orderKey, want.orderBy,
        `${sort} orders by \`${orderKey}\`; an index covers \`${want.orderBy}\``);
      assert.ok(keys.some((r) => String(r.keydef) === want.key && Number(r.opt) === want.opt),
        `no partial index on listings has \`${want.key}\` with indoption ${want.opt}, so `
        + `${sort} sorts the whole live partition on every page`);
    }
    // DISCRIMINATION CONTROL: the ascending index must not satisfy the
    // descending requirement, or the direction half proves nothing.
    const asc = keys.filter((r) => r.index === 'listings_board_price'
      && String(r.keydef) === 'price');
    assert.equal(asc.length, 1, 'listings_board_price was not found');
    assert.notEqual(Number(asc[0].opt), EXPECTED.priceDesc.opt,
      'the ascending index satisfies the descending requirement');
  });

  test("AND THE BRAND FILTER CARRIES ITS INDEX'S PARTIAL PREDICATE, AND ITS OPERATOR IS ONE THE APP ROLE CAN INDEX", async (t) => {
    if (needDb(t)) return;
    // A PARTIAL index is only usable by a query the planner can prove stays
    // inside the predicate. `listings_brand_prefix` (0478) is `WHERE (brand <> '')`,
    // and `^@` alone does not prove it — the same clause the old equality needed,
    // measured then at 30,000 live listings: Seq Scan 45.2 ms without it, Bitmap
    // Index Scan 3.5 ms with it.
    //
    // Pinned against the CATALOGUE rather than a plan, for the reason the
    // properties pin records: a plan at fixture scale measures the fixture. Both
    // sides are literals so neither derives from what it guards.
    const emitted = await captureSql({ brand: 'براند' });
    const { rows } = await pool!.query(
      `SELECT pg_get_indexdef(c.oid) AS def
         FROM pg_class c WHERE c.relname = 'listings_brand_prefix' AND c.relkind = 'i'`);
    assert.equal(rows.length, 1, 'listings_brand_prefix is gone; the brand filter has no index');
    // SP-GiST, on the stored fold, partial on a brand: text_ops serves `^@`, a btree under en_US does not.
    assert.equal(String(rows[0].def),
      "CREATE INDEX listings_brand_prefix ON public.listings USING spgist (brand_folded) WHERE (brand <> ''::text)");
    assert.ok(emitted.includes("l.brand <> '' AND l.brand_folded ^@ ar_fold("),
      `the brand filter does not carry the index's predicate or its operator:\n${emitted}`);
    // THE OPERATOR IS LEAKPROOF, AND LIKE'S IS NOT — the half that decides whether `mokawlon_app`
    // reaches the index at all (0478: under RLS a user qual becomes an index condition only when
    // leakproof). Measured at 100,000 rows as the app role: `^@` 3 buffers, any LIKE 1,227. The
    // control keeps a future «contains» from looking free: textlike is the trap, read from the catalogue.
    const { rows: ops } = await pool!.query(
      `SELECT o.oprname, p.proleakproof FROM pg_operator o JOIN pg_proc p ON p.oid = o.oprcode
        WHERE o.oprname IN ('^@', '~~') AND o.oprleft = 'text'::regtype AND o.oprright = 'text'::regtype
        ORDER BY o.oprname`);
    assert.deepEqual(ops.map((r) => `${r.oprname} ${r.proleakproof}`), ['^@ true', '~~ false']);
    // The btree 0198 added for the old equality is gone: nothing writes `brand_folded =` any more.
    const { rows: old } = await pool!.query(`SELECT 1 FROM pg_class WHERE relname = 'listings_brand_folded'`);
    assert.equal(old.length, 0, 'listings_brand_folded is back: an index no query reads');
    // AND THE COLUMN SIDE IS NOT A FUNCTION CALL. This is the half that decides
    // whether `mokawlon_app` can reach the index at all: under RLS a user qual
    // sinks below the security qual only when leakproof, and `ar_fold` is not.
    // On the column it is fatal, on the parameter it is constant-folded away.
    assert.ok(!emitted.includes('ar_fold(l.brand)'),
      'the fold moved back onto the column; the index is unreachable under RLS');
    // The generated column exists and the view exposes it — without both, the
    // assertion above passes while the statement cannot run.
    const { rows: col } = await pool!.query(
      `SELECT is_generated FROM information_schema.columns
        WHERE table_name = 'listings' AND column_name = 'brand_folded'`);
    assert.equal(col[0]?.is_generated, 'ALWAYS', 'brand_folded is not a generated column');
    const { rows: viewCol } = await pool!.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_name = 'listings_live' AND column_name = 'brand_folded'`);
    assert.equal(viewCol.length, 1, 'listings_live does not expose brand_folded');
    // CONTROL, and it is the distinction that bounds this to one filter: an
    // equality DOES reach a `NOT NULL` partial index unaided, because `=` is
    // strict and the planner proves non-nullness from the operator. So the
    // district filter needs no such clause, and this test is not an argument for
    // adding predicates everywhere.
    const dist = await captureSql({ district: 42 });
    assert.ok(dist.includes('l.district_id = $1') && !dist.includes('district_id IS NOT NULL'),
      'the district filter grew a redundant predicate: strictness already covers it');
  });
});

/** The statement the route emits, without running it. */
async function captureSql(q: Parameters<typeof listListings>[1]): Promise<string> {
  let sql = '';
  await listListings({ query: async (text) => { sql = text; return { rows: [] }; } }, q);
  return sql;
}

describe('the board pages over real rows, and an unpriced listing is not free', () => {
  let client: pg.Client | null = null;

  before(async () => {
    if (!CONN) return;
    // As the OWNER: the fixtures write columns `app_lock_cols` locks the app out
    // of, and approving is a moderator's door. The reads under test still go
    // through `listListings`, issuing exactly what the route issues.
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const own = async (phone: string) => (await client!.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'بائع',$2) RETURNING id`,
      [phone, `own-h1-${phone.slice(-4)}`])).rows[0].id;
    const a = await own(OWNER_A), b = await own(OWNER_B);
    // Two rows TIE at 2000 so the id tiebreak is exercised, and THREE carry a
    // null price so a page boundary at limit 2 falls inside the unpriced tail —
    // the arm that is otherwise never entered, which `mokawlon-fa` established
    // on the properties board by walking 1, 2 and 3 unpriced rows.
    const rows: [string, number | null][] = [
      ['h1-a', 1000], ['h1-b', 2000], ['h1-c', 2000], ['h1-d', 3000],
      ['h1-e', null], ['h1-f', null], ['h1-g', null],
    ];
    // `posted_at` IS SET, ANTI-CORRELATED WITH INSERTION ORDER — the same edit
    // `properties.db.test.ts` needed, because the two suites were written from
    // one template and the template never touched the column. Every row took
    // `DEFAULT now()`, which is the TRANSACTION timestamp and therefore identical
    // for all seven, so `id DESC` alone decided the order and `id` is uuidv7.
    // `mokawlon-2f` measured three wrong implementations passing: the ordering
    // ignoring `posted_at`, the ordering reversed, and — the one that matters —
    // the keyset cursor dropping the timestamp from its tuple, which is the bug
    // shipped once in `contractors.ts` and again in `requests.ts`.
    //
    // `k` counts UP with insertion order so `h1-a` is `now()` and `h1-g` six days
    // old: newest-first is a…g, the exact reverse of id DESC, so an
    // implementation that ignores the column produces the opposite list rather
    // than the same one. Set at INSERT rather than in the approval UPDATE below,
    // because a column written after approval reads as a seller edit.
    let k = -1;
    for (const [slug, price] of rows) {
      k += 1;
      const id = (await client.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type,
                               offer_group, price, price_text, quantity, posted_at)
         VALUES ($1,$2,'أسمنت مقاوم للكبريتات','cement','sale','sale',$3,$4,$5,$6)
         RETURNING id`,
        [slug.endsWith('a') ? a : b, slug, price,
         price === null ? 'السعر بعد المعاينة' : '',
         // One with an unstated quantity, for the sentinel test below.
         slug === 'h1-a' ? 0 : 500,
         new Date(Date.now() - k * 86_400_000)])).rows[0].id;
      await client.query(
        `INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`,
        [id]);
      await client.query(
        `UPDATE listings SET status='approved', reviewed_at=now(),
           expires_at = now() + interval '90 days' WHERE id=$1`, [id]);
    }
  });
  after(async () => {
    if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } }
  });

  const mine = (p: { items: { slug: string | null }[] }) =>
    p.items.map((i) => i.slug).filter((s): s is string => !!s?.startsWith('h1-'));

  for (const sort of SORTS) {
    test(`${sort}: paging in twos reproduces the single page exactly, tail included`,
      async (t) => {
        if (needDb(t)) return;
        // The fixtures are in an uncommitted transaction on `client`, so the
        // reads run on it too — `pool` is a different connection and cannot see
        // them. Still the app role's SQL.
        const q = via(client!);
        const all = mine(await listListings(q, { sort, limit: 50 }));
        assert.equal(all.length, 7, `the fixtures are not all live: ${all}`);

        const walked: string[] = [];
        const minted: string[] = [];
        let cursor: string | undefined;
        for (let guard = 0; guard < 12; guard++) {
          const page = await listListings(q, { sort, limit: 2, cursor });
          walked.push(...mine(page));
          if (!page.nextCursor) break;
          minted.push(page.nextCursor);
          cursor = page.nextCursor;
        }
        // ORDER, not membership: a set comparison passes on a board served
        // backwards.
        assert.deepEqual(walked, all,
          `paging ${sort} in twos did not reproduce the single page`);
        assert.equal(new Set(walked).size, walked.length,
          `paging ${sort} served a row twice: ${walked}`);
        // AND THE TAIL ARM RAN. A fixture that never mints a null-key cursor
        // walks correctly through a branch that was never entered.
        if (sort === 'priceAsc' || sort === 'priceDesc') {
          assert.ok(minted.some((c) => decodeCursor(c, sort)?.key === null),
            `no null-key cursor was minted, so the unpriced tail arm never ran`);
        }
      });
  }

  test('the unpriced listings sort last under both price orders', async (t) => {
    if (needDb(t)) return;
    const q = via(client!);
    for (const sort of ['priceAsc', 'priceDesc'] as Sort[]) {
      const got = mine(await listListings(q, { sort, limit: 50 }));
      assert.deepEqual(got.slice(-3).sort(), ['h1-e', 'h1-f', 'h1-g'],
        `${sort} did not put the three unpriced listings last: ${got}`);
    }
  });

  test('A PRICE RANGE EXCLUDES THE UNPRICED, AND SO DOES A QUANTITY RANGE', async (t) => {
    if (needDb(t)) return;
    const q = via(client!);
    // `price` is nullable, so a NULL is already outside every comparison and no
    // `nullif` is needed. This pins the behaviour anyway, because the properties
    // board reached the same answer through different machinery and a later hand
    // could "align" them and break one of the two.
    assert.deepEqual(mine(await listListings(q, { priceMax: 100, limit: 50 })), [],
      'a price ceiling admitted a listing with no price');
    assert.deepEqual(mine(await listListings(q, { priceMin: 900, priceMax: 1100, limit: 50 })),
      ['h1-a'], 'the price range matched nothing, so the check above said nothing');

    // `quantity` IS a sentinel: NOT NULL DEFAULT 0, and the schema's own
    // `CHECK (min_order <= quantity OR quantity = 0)` says zero means
    // unspecified. `h1-a` is the one with no stated quantity.
    //
    // A FLOOR OF ZERO IS THE DISCRIMINATING CASE, and a floor of 1 is not. This
    // test first asked `qtyMin: 1` — which excludes a quantity of 0 whether or
    // not the sentinel is understood, so the mutation that reads the raw column
    // passed it. Exactly the trap `mokawlon-2f` found in the properties filter
    // test, where `priceMin: 1` masked a `priceMax` leak: a bound that happens
    // to exclude the sentinel by arithmetic cannot witness that anything
    // excludes it on purpose.
    //
    // Zero is also the realistic query — it is where a UI slider starts, and it
    // is what decides whether this whole class of listing exists for a caller
    // who did not deliberately raise the floor.
    const atZero = mine(await listListings(q, { qtyMin: 0, limit: 50 }));
    assert.ok(!atZero.includes('h1-a'),
      `a quantity floor of 0 matched a listing whose quantity nobody stated: ${atZero}`);
    assert.equal(atZero.length, 6,
      `the floor of 0 matched ${atZero.length} of the 6 with a stated quantity: ${atZero}`);
    // And a real floor still filters, so the emptiness above is about the
    // sentinel rather than about a predicate that matches nothing.
    assert.deepEqual(mine(await listListings(q, { qtyMin: 501, limit: 50 })), [],
      'a floor above every stated quantity still matched something');
    assert.equal(mine(await listListings(q, { qtyMin: 500, limit: 50 })).length, 6,
      'a floor at the stated quantity matched nothing, so the checks above said nothing');
  });

  test('a group of categories returns exactly those categories, from real rows', async (t) => {
    if (needDb(t)) return;
    // 6a: the website board filters by a whole listing group. The unit test pins the SQL;
    // this pins that ANY($1::text[]) answers against the column. Every H1 fixture is
    // `cement`, so one row of another category joins it here, inside the same rolled-back
    // transaction, and is removed again before the next test counts.
    const q = via(client!);
    const own = (await client!.query(`SELECT owner_id FROM listings WHERE slug = 'h1-a'`)).rows[0].owner_id;
    const other = (await client!.query(
      `SELECT key FROM listing_types WHERE key <> 'cement' ORDER BY ordinal LIMIT 1`)).rows[0].key as string;
    await client!.query('SAVEPOINT cat');
    try {
      const { rows: [l] } = await client!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
         VALUES ($1,'h1-cat-other','صنف آخر للاختبار',$2,'sale','sale',1) RETURNING id`, [own, other]);
      await client!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [l.id]);
      await client!.query(`UPDATE listings SET status='approved', reviewed_at=now(),
         expires_at = now() + interval '90 days' WHERE id=$1`, [l.id]);
      const cats = async (categories: string[]) => [...new Set(
        (await listListings(q, { categories, limit: 50 })).items
          .filter((i) => i.slug?.startsWith('h1-')).map((i) => i.categoryKey))].sort();
      assert.deepEqual(await cats(['cement']), ['cement']);
      assert.deepEqual(await cats([other]), [other], 'CONTROL: the other category is live and found');
      assert.deepEqual(await cats(['cement', other]), ['cement', other].sort());
      assert.deepEqual(await cats([]), []);
    } finally {
      await client!.query('ROLLBACK TO SAVEPOINT cat');
    }
  });

  test('listings_strip (0217, 0321) exists with exactly the board\'s four conditions, ordered as H2 and the sitemap order, the tiebreak included', async (t) => {
    if (needDb(t)) return;
    const { rows } = await client!.query(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'listings' AND indexname = 'listings_strip'`);
    assert.equal(rows.length, 1, 'listings_strip is gone: H2 and the sitemap fall back to a Seq Scan (0217)');
    assert.equal(rows[0].indexdef,
      "CREATE INDEX listings_strip ON public.listings USING btree (posted_at DESC, id DESC) "
      + "WHERE ((status = 'approved'::moderation_status) AND is_active AND owner_visible AND (deleted_at IS NULL))");
  });

  test('the sitemap and the count (6c) see exactly the live fixtures, by slug', async (t) => {
    if (needDb(t)) return;
    const q = via(client!);
    const mineIn = (slugs: string[]) => slugs.filter((s) => s.startsWith('h1-')).sort();
    const all = mineIn((await listingSitemap(q, 5000)).map((e) => e.slug));
    assert.deepEqual(all, ['h1-a', 'h1-b', 'h1-c', 'h1-d', 'h1-e', 'h1-f', 'h1-g']);
    // The last change a crawler is told is `updated_at`, not `posted_at`. The fixtures post
    // up to six days back and were written now, so the two differ on every row but h1-a.
    const stamps = (await client!.query(
      `SELECT slug, updated_at, posted_at FROM listings WHERE slug LIKE 'h1-%'`)).rows;
    const told = new Map((await listingSitemap(q, 5000)).map((e) => [e.slug, e.updatedAt]));
    const old = stamps.find((r) => r.slug === 'h1-g');
    assert.ok(old && old.updated_at.getTime() !== old.posted_at.getTime(), 'CONTROL: h1-g was posted before it was written');
    for (const r of stamps) assert.equal(told.get(r.slug), r.updated_at.toISOString(), `${r.slug}: the sitemap's date`);
    const before = await liveListingCount(q);
    assert.ok(before >= 7, `count ${before}`);
    // A paused listing leaves both, in the same transaction, and comes back.
    await client!.query('SAVEPOINT sm');
    try {
      await client!.query(`UPDATE listings SET is_active = false WHERE slug = 'h1-a'`);
      assert.ok(!(await listingSitemap(q, 5000)).some((e) => e.slug === 'h1-a'), 'a paused listing is in the sitemap');
      assert.equal(await liveListingCount(q), before - 1);
    } finally {
      await client!.query('ROLLBACK TO SAVEPOINT sm');
    }
  });

  test('and a zero quantity reaches the client as null, not as zero', async (t) => {
    if (needDb(t)) return;
    const q = via(client!);
    const page = await listListings(q, { limit: 50 });
    const a = page.items.find((i) => i.slug === 'h1-a');
    const b = page.items.find((i) => i.slug === 'h1-b');
    assert.equal(a?.quantity, null, 'an unstated quantity reached the client as 0');
    assert.equal(b?.quantity, 500, 'a stated quantity did not survive, so the check above is vacuous');
    // AND PRICE IS NOT TREATED THE SAME WAY, which is the difference from the
    // properties board: a nullable column says absent when it means absent, so
    // `card()` passes it through rather than reading zero as a sentinel.
    assert.equal(page.items.find((i) => i.slug === 'h1-e')?.price, null);
    assert.equal(page.items.find((i) => i.slug === 'h1-e')?.priceText, 'السعر بعد المعاينة');
  });
});

describe('«الأقدم أولًا» and the brand from its first letters (owner, 17 Nov 2026: the goods drawer)', () => {
  let client: pg.Client | null = null;
  // Slugs `h1old-` and `h1br-`, NOT `h1-`: the suite above counts its seven `h1-` rows exactly, and this one runs in
  // its own transaction on its own seller (590005004, declared), so neither sees the other's rows.
  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const seller = (await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ('+966590005004','بائع','own-h1-5004') RETURNING id`)).rows[0].id;
    const live = async (slug: string, brand: string, at: Date) => {
      const id = (await client!.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, quantity, brand, posted_at)
         VALUES ($1,$2,'مكيف سبليت','cement','sale','sale',1500,1,$3,$4) RETURNING id`,
        [seller, slug, brand, at])).rows[0].id;
      await client!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [id]);
      await client!.query(
        `UPDATE listings SET status='approved', reviewed_at=now(), expires_at = now() + interval '90 days' WHERE id=$1`, [id]);
    };
    // Three on ONE instant and one a day older, inserted tied-older-tied-tied so the id order (uuidv7) is not the date
    // order: only a tie shows whether `oldest` breaks it the way it reads (id ASC), the half of the reversal a walk over
    // distinct dates cannot see.
    const tied = new Date(Date.now() - 20 * 86_400_000);
    const older = new Date(tied.getTime() - 86_400_000);
    for (const [slug, at] of [['h1old-t1', tied], ['h1old-o', older], ['h1old-t2', tied], ['h1old-t3', tied]] as const) {
      await live(slug, '', at);
    }
    // Brands, as sellers type them: two that share their first letters, a Latin one in capitals, one with an
    // alef-hamza the fold reads as a bare alef, one spelt with % and _, its LIKE-twin, and one with no brand at all.
    const now = new Date();
    for (const [slug, brand] of [
      ['h1br-sj', 'سامسونج'], ['h1br-sg', 'سامسونغ برو'], ['h1br-cat', 'Caterpillar'], ['h1br-otis', 'أوتيس'],
      ['h1br-pct', '50%_off'], ['h1br-like', '50xxoff'], ['h1br-none', ''],
    ] as const) {
      await live(slug, brand, now);
    }
  });
  after(async () => {
    if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } }
  });

  test('oldest is newest reversed WHOLE: the date ascending, a tie broken by id ascending, a walk in ones the same',
    async (t) => {
      if (needDb(t)) return;
      const q = via(client!);
      const mine = (p: { items: { slug: string | null }[] }) =>
        p.items.map((i) => i.slug).filter((x): x is string => !!x?.startsWith('h1old-'));
      // LITERALS, not derived: the day-older one first, then the tied three in insertion (uuidv7, so id) order.
      const OLDEST = ['h1old-o', 'h1old-t1', 'h1old-t2', 'h1old-t3'];
      assert.deepEqual(mine(await listListings(q, { offerGroup: 'sale', sort: 'oldest', limit: 50 })), OLDEST,
        'oldest did not read the date ascending with the id tiebreak ascending');
      // THE CONTROL: newest is the exact reverse, so the fixture separates the two orders and the ties are real.
      assert.deepEqual(mine(await listListings(q, { offerGroup: 'sale', sort: 'newest', limit: 50 })),
        [...OLDEST].reverse(), 'newest is not the reverse of oldest over these rows');
      const walked: string[] = [];
      let cursor: string | undefined;
      for (let guard = 0; guard < 400; guard++) {
        const page = await listListings(q, { offerGroup: 'sale', sort: 'oldest', limit: 1, cursor });
        walked.push(...mine(page));
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      assert.deepEqual(walked, OLDEST, 'walking oldest one row at a time dropped, repeated or reordered a tied row');
    });

  test('AND oldest is served by a date index read backwards, with no sort, as newest is read forwards',
    async (t) => {
      if (needDb(t)) return;
      // THE PLAN, NOT THE TEXT, as the app role. With sorting disabled, a query no index orders still comes back with a
      // Sort node (a disabled node is chosen when nothing else can answer), so the absence of one is the proof.
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query('SET LOCAL enable_sort = off');
        for (const [sort, direction] of [['oldest', 'Backward'], ['newest', 'Forward']] as const) {
          let sql = ''; let params: unknown[] = [];
          await listListings({ query: async (text, values) => { sql = text; params = [...(values ?? [])]; return { rows: [] }; } },
            { offerGroup: 'sale', sort });
          const out = (await c.query(`EXPLAIN (FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'];
          const nodes: Record<string, unknown>[] = [];
          const walk = (n: Record<string, unknown>) => {
            nodes.push(n);
            for (const k of (n.Plans as Record<string, unknown>[] | undefined) ?? []) walk(k);
          };
          walk(out[0].Plan);
          // The cover-image subquery sorts nothing either (listing_images' primary key is (listing_id, ordinal)).
          assert.deepEqual(nodes.filter((n) => String(n['Node Type']).includes('Sort')).map((n) => n['Node Type']), [],
            `${sort} sorts the offer group instead of reading an index`);
          // EITHER DATE INDEX, as G1's test accepts: `listings_board` (offer_group, posted_at DESC, id DESC) or
          // `listings_strip` (posted_at DESC, id DESC) filtered by the group — the planner's cost call on the rows it
          // sees. Both end in the id, so both give the tiebreak too.
          const board = nodes.find((n) => n['Index Name'] === 'listings_board' || n['Index Name'] === 'listings_strip');
          assert.ok(board, `${sort} reads neither date index: ${nodes.map((n) => `${n['Node Type']} ${n['Index Name'] ?? ''}`).join(' / ')}`);
          assert.equal(board!['Scan Direction'], direction, `${sort} reads ${board!['Index Name']} ${board!['Scan Direction']}`);
        }
      } finally {
        await c.query('ROLLBACK');
        c.release();
      }
    });

  test('the brand is found from its first letters, folded, % and _ as letters, the middle of a name not at all',
    async (t) => {
      if (needDb(t)) return;
      const q = via(client!);
      const found = async (brand: string) =>
        (await listListings(q, { brand, limit: 50 })).items.map((i) => i.slug ?? '')
          .filter((x) => x.startsWith('h1br-')).sort();
      // LITERALS, each against a fixture where the wrong answer exists.
      assert.deepEqual(await found('سامس'), ['h1br-sg', 'h1br-sj'], 'the first letters did not find both brands');
      assert.deepEqual(await found('سامسونج'), ['h1br-sj'], 'the whole name no longer finds itself, or finds its neighbour');
      assert.deepEqual(await found('  سامسونغ   برو '), ['h1br-sg'], 'the blanks a phone keyboard leaves broke the match');
      assert.deepEqual(await found('cat'), ['h1br-cat'], 'a Latin brand is matched by its case');
      assert.deepEqual(await found('اوت'), ['h1br-otis'], 'the fold no longer reads أ as ا');
      assert.deepEqual(await found('50%'), ['h1br-pct'], '% was read as a wildcard');
      assert.deepEqual(await found('50%_'), ['h1br-pct'], '_ was read as a wildcard');
      assert.deepEqual(await found('50_'), [], '_ was read as a wildcard (50xxoff is its LIKE-twin)');
      // A PREFIX, AND THE TEST SAYS SO: the middle of a name is not searched (0478, the index the app role can reach).
      assert.deepEqual(await found('سونج'), [], 'the middle of a name matched: a LIKE, off the index for the app role');
      // AND BLANKS ARE NO FILTER: every fixture, the unbranded one included.
      assert.deepEqual(await found('   '),
        ['h1br-cat', 'h1br-like', 'h1br-none', 'h1br-otis', 'h1br-pct', 'h1br-sg', 'h1br-sj'],
        'a blank brand filtered the board');
    });
});

describe('a whole group at once (53b fix, c8): H1 takes `categories`', () => {
  test('several keys narrow the board to those keys on the server; one key with a comma is refused', async (t) => {
    if (needDb(t)) return;
    // Fixtures need the owner (the app cannot insert approved rows); the route runs as the app.
    // Everything after connect() is inside the try, so a killed run leaves neither a client
    // open nor a row behind — and the sweep at the start clears what one still did.
    const db = new pg.Client({ connectionString: CONN }); await db.connect();
    const PHONE = '+966552180139';
    const sweep = async () => {
      await db.query('BEGIN'); await db.query("SELECT set_config('app.role', 'etl', true)");
      await db.query('DELETE FROM listing_images WHERE listing_id IN (SELECT id FROM listings WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1))', [PHONE]);
      await db.query('DELETE FROM listings WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1)', [PHONE]);
      await db.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
      await db.query('COMMIT');
    };
    let app: ReturnType<typeof buildServer> | null = null;
    try {
      await sweep();
      const stamp = Date.now().toString(36);
      const owner = (await db.query("INSERT INTO accounts (phone, name, slug) VALUES ($1, 'بائع', $2) RETURNING id", [PHONE, `grp-${stamp}`])).rows[0].id as string;
      const keys = (await db.query("SELECT type_key FROM listing_type_offers WHERE offer_key = 'sale' GROUP BY type_key ORDER BY type_key LIMIT 3")).rows.map((row: { type_key: unknown }) => String(row.type_key));
      assert.equal(keys.length, 3, 'three sale categories in the seed');
      await db.query('BEGIN');
      try {
        for (const k of keys) {
          const id = (await db.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, quantity) VALUES ($1, $2, 'صنف للتجربة', $3, 'sale', 'sale', 10, 1) RETURNING id`, [owner, `grp-${stamp}-${k}`, k])).rows[0].id;
          await db.query("INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/g.webp')", [id]);
          await db.query("UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
        }
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
      app = buildServer({ probes: [], keys: [], db: pool! });
      const two = await app.inject({ method: 'GET', url: `/api/v1/listings?offerGroup=sale&categories=${keys[0]}&categories=${keys[2]}&limit=50` });
      assert.equal(two.statusCode, 200, two.body);
      const got = (two.json().items as { categoryKey: string; id: string }[]).map((i) => i.categoryKey);
      assert.ok(got.length >= 2 && got.every((k) => k === keys[0] || k === keys[2]), `rows outside the two keys: ${got}`);
      assert.ok(got.includes(keys[0]) && got.includes(keys[2]), 'both wanted keys answered');
      const one = await app.inject({ method: 'GET', url: `/api/v1/listings?offerGroup=sale&categories=${keys[1]}&limit=50` });
      assert.deepEqual([...new Set((one.json().items as { categoryKey: string }[]).map((i) => i.categoryKey))], [keys[1]], 'a single categories= is that one key');
      for (const bad of [`category=${keys[0]},${keys[1]}`, `categories=${keys[0]},${keys[1]}`, 'categories=']) {
        const res: { statusCode: number; body: string } = await app.inject({ method: 'GET', url: `/api/v1/listings?offerGroup=sale&${bad}` });
        assert.equal(res.statusCode, 400, `${bad} answered ${res.statusCode}: ${res.body}`);
      }
    } finally {
      await app?.close();
      try { await sweep(); } finally { await db.end(); }
    }
  });
});

describe("H2's strip runs against the schema and returns the whole card", () => {
  let client: pg.Client | null = null;
  const slugs = ['h2-old', 'h2-mid', 'h2-new'];

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [a] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'بائع','own-h2') RETURNING id`,
      ['+966590005003']);
    // POSTED NEWEST LAST, so newest-first is the reverse of insertion and of the
    // uuidv7 ids. A fixture whose newest row is also its first would let an
    // implementation that ignores `posted_at` produce the same list.
    //
    // The catalogue keys are literals, as H1's fixture above uses them — a first
    // draft joined `listing_type_offers` for them and used `o.offer_type`, a
    // column that table does not have (its columns are `type_key, offer_key,
    // ordinal`). The literals are what the sibling fixture already proves valid.
    for (let k = 0; k < slugs.length; k += 1) {
      const { rows: [l] } = await client.query(
        `INSERT INTO listings (owner_id, slug, title, description, category_key,
                               offer_type, offer_group, price, posted_at)
         VALUES ($1,$2,$3,'وصف','cement','sale','sale',100,
                 now() - (($4)::int * interval '1 day')) RETURNING id`,
        [a.id, slugs[k], `عرض ${k}`, slugs.length - 1 - k]);
      await client.query(
        `INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)`,
        [l.id, `https://files.mokawlon.com/public/images/h2-${k}.webp`]);
      // Approval is a separate UPDATE for the same reason H1's fixture does it
      // that way: `listings_live` needs approved AND unexpired, and a column
      // written at INSERT beside `status` reads as something the seller set.
      await client.query(
        `UPDATE listings SET status='approved', reviewed_at=now(),
           expires_at = now() + interval '90 days' WHERE id=$1`, [l.id]);
    }
  });
  after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

  test('THE SHARED COLUMN LIST IS VALID SQL against the live view', async (t) => {
    if (needDb(t)) return;
    // The unit suite proves the strip and the board name the same columns. Only
    // this proves those names exist — a typo in `CARD_COLUMNS` is 42703 and would
    // break BOTH endpoints, which is the cost of sharing the definition and the
    // reason it is worth one real query.
    const items = await listingStrip(via(client!), 24);
    assert.ok(items.length >= slugs.length, 'the fixture rows did not come back');
  });

  test('NEWEST FIRST, and the fixture disagrees with id order', async (t) => {
    if (needDb(t)) return;
    const items = await listingStrip(via(client!), 24);
    const mine = items.filter((i) => i.slug !== null && slugs.includes(i.slug))
      .map((i) => i.slug);
    assert.deepEqual(mine, ['h2-new', 'h2-mid', 'h2-old'],
      `the strip served ${mine.join(' ')} — newest-first is the reverse of insertion here`);
  });

  test('the cover image is the first photo, not a row per photo', async (t) => {
    if (needDb(t)) return;
    // The subquery rather than a join: a listing has many photos and a join
    // would return the row once each, so a 6-row strip could carry 3 listings.
    const { rows: [l] } = await client!.query(
      `SELECT id FROM listings WHERE slug = 'h2-new'`);
    await client!.query(
      `INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 2, $2)`,
      [l.id, 'https://files.mokawlon.com/public/images/h2-second.webp']);
    const items = await listingStrip(via(client!), 24);
    const newest = items.filter((i) => i.slug === 'h2-new');
    assert.equal(newest.length, 1, 'a second photo produced a second card');
    // `h2-new` is slugs[2], so its ordinal-1 photo is h2-2.webp. The second
    // photo inserted above is h2-second.webp, and the point is that it does NOT
    // become the cover and does NOT become a second card.
    assert.match(newest[0].coverImage ?? '', /h2-2\.webp$/, 'the cover is not the first photo');
    assert.ok(!(newest[0].coverImage ?? '').includes('h2-second'),
      'the later photo became the cover');
  });

  test('the limit is a real limit', async (t) => {
    if (needDb(t)) return;
    assert.equal((await listingStrip(via(client!), 2)).length, 2);
  });
});
