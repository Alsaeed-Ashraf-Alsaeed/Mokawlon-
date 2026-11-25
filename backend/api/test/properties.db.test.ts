// منصة مقاولون — G1's SQL, against a real schema.
//
// Nothing relates this package's column names to the columns that exist, so a
// migration renaming one leaves every unit test green. This runs the real
// statement and lets Postgres be the judge. The split between the app role and
// the owner, and why a database that is NAMED and unreachable is a failure
// rather than a skip, are argued in `contractors.db.test.ts`.
//
// FIXTURE NUMBERS ARE LITERALS AND ARE DECLARED, and they are DIFFERENT from
// every other db test's. `node --test` runs test FILES in parallel, so two
// rolled-back transactions inserting the same phone would meet on the unique
// index and one would fail — an intermittent red with nothing wrong.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { readFileSync } from 'node:fs';
import { listProperties, decodeCursor, SORTS, COUNT_KEYS, roomsKeyOf, type Sort } from '../../core/src/properties.ts';
import { propertyById, resetSpecCatalogue } from '../../core/src/property-detail.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { buildServer } from '../src/server.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';

const OWNER_A = '+966590004001';
const OWNER_B = '+966590004002';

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
      + 'the checks below would have skipped and the run would have exited 0. '
      + 'Unset DATABASE_URL to skip them deliberately, or point it at a database '
      + 'that is running.');
  }
  // WHO IS CONNECTED IS PART OF THE CLAIM. A test deriving its login by
  // string-substituting a URL once passed four of five "the app role may read
  // them" assertions while connected as `mokawlon_worker`.
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(
      `these tests certify the app role's access and are connected as '${who}'`);
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — G1's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

/**
 * The statement the route emits, without running it. A recording `Queryer`, so
 * the text under test is the one the real code builds rather than one this file
 * writes down — the same reason cursors are minted through the encoder here.
 */
async function captureSql(q: Parameters<typeof listProperties>[1]): Promise<string> {
  let sql = '';
  await listProperties({ query: async (text) => { sql = text; return { rows: [] }; } }, q);
  return sql;
}

describe("G1's statement is valid against the schema it describes", () => {
  test('every column it names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    // Zero rows is not the point. The point is that Postgres parsed and planned
    // every column of the statement the route issues — a renamed
    // `advertiser_role`, a dropped `price_negotiable`, an `ad_license_number`
    // that moves: each is 42703 here and green everywhere else.
    const page = await listProperties(via(pool!), {});
    assert.ok(Array.isArray(page.items));
  });

  test('every filter is valid SQL, all twelve at once', async (t) => {
    if (needDb(t)) return;
    const page = await listProperties(via(pool!), {
      offerGroup: 'sale', type: 'villa', city: 1, region: 1, district: 1,
      priceMin: 1, priceMax: 9_000_000, areaMin: 1, areaMax: 10_000,
      postedAfter: '2020-01-01T00:00:00Z', rooms: 1, baths: 1,
    });
    assert.ok(Array.isArray(page.items));
  });

  test('the cursor predicate is valid SQL under every sort, including the null tail',
    async (t) => {
      if (needDb(t)) return;
      // THE CURSOR IS MINTED BY THE ENCODER, never assembled inline. A
      // hand-built cursor is a shape the code does not mint: on C1 that made a
      // test stay GREEN while page two was a 500, and on D1 it made one go RED
      // while the route was fine. Both are a test asserting about an artefact it
      // invented. Minting through the same function the route uses means the
      // shape cannot drift, and the encoder needs no rows — so this does not
      // skip on a thin board, which is the condition this suite exists to refuse.
      for (const sort of ['newest', 'oldest', 'priceAsc', 'priceDesc'] as Sort[]) {
        const key = sort === 'newest' || sort === 'oldest' ? '2026-01-01 00:00:00.123456+00' : '2500000.00';
        const page = await listProperties(via(pool!), {
          sort, cursor: encodeCursor(sort, key, '01890a5d-ac96-774b-bcce-fffffffff001') });
        assert.ok(Array.isArray(page.items), `${sort} paged cursor`);
      }
      // AND THE TAIL ARM, which is a different predicate and only a price sort
      // reaches it: `price IS NULL AND id < $1`. A `wanted` advert routinely has
      // no price, so the tail is real rather than defensive, and it is the arm
      // that would re-serve itself for ever if the id comparison went the wrong
      // way — the defect `contractors.ts` records having shipped once.
      for (const sort of ['priceAsc', 'priceDesc'] as Sort[]) {
        const page = await listProperties(via(pool!), {
          sort, cursor: encodeCursor(sort, null, '01890a5d-ac96-774b-bcce-fffffffff002') });
        assert.ok(Array.isArray(page.items), `${sort} null-key tail`);
      }
    });

  test('AND THE BOARD PUBLISHES NO CONTACT, NO NATIONAL ADDRESS, NO COORDINATE',
    async (t) => {
      if (needDb(t)) return;
      // THE VIEW CARRIES THEM AND THE RESPONSE MUST NOT, which is the opposite
      // of `request_board`'s arrangement and is correct: the same view serves
      // G5, the detail page, which needs the advertiser's number. So the check
      // is on what THIS ROUTE SELECTS, not on the view's column list — a
      // property test would be measuring the wrong artefact.
      //
      // Read from a real page's shape rather than from the source, so it follows
      // the code: `card()` builds field by field, and a field added there
      // without a decision shows up here.
      const page = await listProperties(via(pool!), { limit: 1 });
      const shape = Object.keys(
        (page.items[0] ?? {
          id: '', slug: null, title: '', description: '', propertyType: null,
          offerType: null, offerGroup: null, advertiserRole: null, cityId: null,
          regionId: null, districtId: null, districtRaw: null, area: null,
          price: null, priceNegotiable: false, dealStatus: null,
          adLicenseNumber: null, adLicenseExpiry: null, coverImage: null, postedAt: '',
          rooms: null, bedrooms: null, bathrooms: null, floors: null,
        }) as unknown as Record<string, unknown>);
      for (const forbidden of ['contactPhone', 'contact_phone', 'nationalAddress',
                               'national_address', 'location', 'locationUrl',
                               'location_url', 'locationRaw', 'ownerId', 'owner_id',
                               'specs', 'falLicenseNumber', 'rightsNotes',
                               'reviewNote', 'reviewedBy', 'legacyKey']) {
        assert.ok(!shape.includes(forbidden),
          `the property board publishes ${forbidden}, which a card must not carry`);
      }
      // THE CONTROL, because every assertion above is an absence and an empty
      // shape satisfies all of them. `adLicenseNumber` is the one that must be
      // present: REGA م٨/١١ requires the advertising licence on the
      // advertisement, and the live card already renders it.
      assert.ok(shape.includes('adLicenseNumber') && shape.includes('price')
                && shape.includes('title'),
        `the card shape was not read, so the absences above checked nothing: ${shape}`);
    });

  test('and the view it reads still hides the columns two commits took away', async (t) => {
    if (needDb(t)) return;
    // A schema claim, needing no privilege, so it holds as any role. Separate
    // from the shape test above because it is about a DIFFERENT artefact: the
    // route could stop naming a column and the view would still carry it to the
    // next route written.
    const { rows } = await pool!.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'properties_live'`);
    const cols = rows.map((r) => String(r.column_name));
    for (const forbidden of ['legacy_key', 'legacy_contact_phone', 'location_raw']) {
      assert.ok(!cols.includes(forbidden),
        `properties_live carries ${forbidden}; f0a8b4f took it off this view`);
    }
    // THE CONTROL NAMES COLUMNS THE VIEW SELECTS. It first named
    // `owner_visible`, which the view FILTERS ON and does not carry — so the
    // control failed while every real assertion passed, which is the harmless
    // direction and still a wrong instrument: a control has to be about the
    // artefact it is certifying was found.
    assert.ok(cols.includes('title') && cols.includes('deal_status'),
      `properties_live was not found, so the assertion above checked nothing: ${cols}`);
  });
});

/** The cases every surface runs: the website card and filter, G1's card and filter, G5. */
interface RoomCase {
  name: string; type: string; specs: Record<string, unknown>;
  card: { rooms: number | null; bedrooms: number | null; bathrooms: number | null; floors: number | null };
  rooms: number | null; baths: number | null; passes: boolean;
}
const ROOM_CASES: RoomCase[] = JSON.parse(readFileSync(
  new URL('../../db/test/room-count-cases.json', import.meta.url), 'utf8')).cases;

describe('a whole group at once (53c): G1 takes `types`, and a card says when its licence lapses', () => {
  test('several type keys narrow the board on the server, an empty key set is refused, and the card carries adLicenseExpiry', async (t) => {
    if (needDb(t)) return;
    const db = new pg.Client({ connectionString: CONN }); await db.connect();
    const PHONE = '+966552180140';
    const sweep = async () => {
      try { await db.query('ROLLBACK'); } catch { /* not in a transaction */ }
      await db.query('BEGIN'); await db.query("SELECT set_config('app.role', 'etl', true)");
      await db.query('DELETE FROM property_images WHERE property_id IN (SELECT id FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1))', [PHONE]);
      await db.query('DELETE FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1)', [PHONE]);
      await db.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
      await db.query('COMMIT');
    };
    let app: ReturnType<typeof buildServer> | null = null;
    try {
      await sweep();
      const stamp = Date.now().toString(36);
      const owner = (await db.query("INSERT INTO accounts (phone, name, slug) VALUES ($1, 'معلن', $2) RETURNING id", [PHONE, `ptypes-${stamp}`])).rows[0].id as string;
      // Four types the catalogue sells as `sale` (`property_type_offers` decides): three
      // inserted, the fourth kept for the arm that must come back empty.
      const sale = (await db.query("SELECT type_key FROM property_type_offers WHERE offer_key = 'sale' ORDER BY type_key LIMIT 4")).rows.map((row: { type_key: unknown }) => String(row.type_key));
      assert.equal(sale.length, 4, 'four sale types in the seed');
      const keys = sale.slice(0, 3);
      await db.query('BEGIN');
      try {
        for (const k of keys) {
          const id = (await db.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, ad_license_number, ad_license_expiry)
            VALUES ($1, $2, 'عقار للتجربة', $3, 'sale', 'sale', 300, '7000099998', (now() AT TIME ZONE 'Asia/Riyadh')::date + 200) RETURNING id`, [owner, `ptypes-${stamp}-${k}`, k])).rows[0].id;
          for (const i of [1, 2, 3]) await db.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)', [id, i, `https://files.mokawlon.com/public/images/t-${i}.webp`]);
          await db.query("UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
        }
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
      app = buildServer({ probes: [], keys: [], db: pool! });
      const mine = (res: { json(): { items: { propertyType: string; adLicenseExpiry: string | null; title: string }[] } }) =>
        res.json().items.filter((i) => i.title === 'عقار للتجربة');
      const two = await app.inject({ method: 'GET', url: `/api/v1/properties?offerGroup=sale&types=${keys[0]}&types=${keys[2]}&limit=50` });
      assert.equal(two.statusCode, 200, two.body);
      assert.deepEqual(mine(two).map((i) => i.propertyType).sort(), [keys[0], keys[2]].sort(), 'the plural narrows to exactly the two keys');
      const one = await app.inject({ method: 'GET', url: `/api/v1/properties?offerGroup=sale&types=${keys[1]}&limit=50` });
      assert.deepEqual(mine(one).map((i) => i.propertyType), [keys[1]], 'a single types= is that one key');
      const none = await app.inject({ method: 'GET', url: `/api/v1/properties?offerGroup=sale&types=${sale[3]}&limit=50` });
      assert.deepEqual(mine(none), [], 'a key with no rows answers none of mine — the clause narrows, it is not always true');
      // The card says when the licence lapses: a date, YYYY-MM-DD, 200 days out.
      const card = mine(two)[0];
      assert.match(String(card.adLicenseExpiry), /^\d{4}-\d{2}-\d{2}$/, `adLicenseExpiry on the card: ${card.adLicenseExpiry}`);
      for (const bad of [`type=${keys[0]},${keys[2]}`, `types=${keys[0]},${keys[2]}`, 'types=']) {
        const res: { statusCode: number; body: string } = await app.inject({ method: 'GET', url: `/api/v1/properties?offerGroup=sale&${bad}` });
        assert.equal(res.statusCode, 400, `${bad} answered ${res.statusCode}: ${res.body}`);
      }
    } finally {
      await app?.close();
      try { await sweep(); } finally { await db.end(); }
    }
  });
});

describe('the board pages over real rows without dropping or repeating one', () => {
  // THE ONE THING NO UNIT TEST CAN CHECK. `cursor.ts` says so itself: it cannot
  // know whether a route's ORDER BY matches its predicate, and that mismatch is
  // the other half of the family it was written for. Three sorts, and the price
  // ones carry a NULLS LAST tail whose predicate is three terms — the shape that
  // silently drops the tied rows, or re-serves the tail for ever, when a
  // comparison points the wrong way.
  let client: pg.Client | null = null;

  before(async () => {
    if (!CONN) return;
    // As the OWNER: the fixtures need to write columns the app role is locked
    // out of by `app_lock_cols`, and approving an advert is a moderator's door.
    // The reads under test still go through `pool`, which is the app role.
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const own = async (phone: string) => (await client!.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,$2,$3) RETURNING id`,
      [phone, 'مالك', `own-g1-${phone.slice(-4)}`])).rows[0].id;
    const a = await own(OWNER_A), b = await own(OWNER_B);
    // A licence that has NOT lapsed, by Riyadh's date and read from the database (0247).
    const liveLicence = (await client.query(
      `SELECT to_char((now() AT TIME ZONE 'Asia/Riyadh')::date + 365, 'YYYY-MM-DD') AS d`)).rows[0].d as string;
    // Prices chosen so two rows TIE — the id tiebreak is only exercised by a
    // tie, and a keyset that forgets it drops one of the pair on every page
    // boundary.
    //
    // AND ONE AT ZERO, WHICH IS WHAT "NO PRICE" LOOKS LIKE HERE. `price` is
    // `NOT NULL DEFAULT 0`, so «السعر بعد المعاينة» lands as 0 rather than NULL
    // — the route sorts on `nullif(price, 0)` for exactly that reason. This
    // fixture first tried NULL and Postgres refused with 23502, which is how the
    // route's original NULLS LAST machinery was found to be guarding a state the
    // schema forbids.
    //
    // THREE UNPRICED, NOT ONE, AND THE NUMBER IS LOAD-BEARING. The tail arm —
    // `cursor.key === null`, `p.price = 0 AND p.id < …` — is only reached when
    // a page boundary falls INSIDE the tail, because that is the only way a
    // null-key cursor gets minted. `mokawlon-fa` walked it:
    //
    //     1 unpriced  [[a,c],[b,d],[e]]        tail branch reached: false
    //     2 unpriced  [[a,c],[b,d],[f,e]]      tail branch reached: false
    //     3 unpriced  [[a,c],[b,d],[g,f],[e]]  tail branch reached: TRUE
    //
    // Two is not enough: both fit on the last page, so `rows.length > limit` is
    // false and no cursor is minted at all. They predicted two would do it and
    // were wrong, which is how the boundary was found.
    //
    // And the mutation is what makes the count worth defending. Flip that arm's
    // tiebreak to `p.id > cursor.id` — the exact defect its own comment says
    // `contractors.ts` shipped once — and with one or two unpriced rows every
    // assertion still passes. With three, the walk serves one row twice and
    // never serves another. A guarded branch no fixture can enter is the same
    // green-by-absence this file's other controls exist to refuse.
    // THE UNPRICED THREE ARE REAL NULLS NOW. `price` is nullable — the owner
    // aligned it with `listings.price` and `sponsored_ads.price` — so
    // «السعر بعد المعاينة» is an absence again. This fixture held zeros for two
    // commits, while the column was `NOT NULL DEFAULT 0`: it tried NULL first,
    // Postgres refused with 23502, and that refusal is how the route's original
    // NULLS LAST machinery was found to be guarding a state the schema forbade.
    // The column is now what the code first assumed.
    const rows: [string, number | null, string][] = [
      ['g1-a', 1_000_000, 'sale'], ['g1-b', 2_000_000, 'sale'],
      ['g1-c', 2_000_000, 'sale'], ['g1-d', 3_000_000, 'sale'],
      ['g1-e', null, 'wanted'], ['g1-f', null, 'wanted'], ['g1-g', null, 'wanted'],
    ];
    // AND `posted_at` IS SET, ANTI-CORRELATED WITH INSERTION ORDER, which is the
    // difference between a paging test and a paging-shaped test.
    //
    // This fixture never touched the column, so every row took `DEFAULT now()`
    // — and `now()` is the TRANSACTION timestamp, identical for all seven.
    // `mokawlon-2f` measured what that let through: with every timestamp equal,
    // `id DESC` alone determines the order, and `id` is uuidv7 so it follows
    // insertion order. THREE wrong implementations passed —
    //
    //     posted_at ignored entirely        same page
    //     posted_at ASC instead of DESC     same page
    //     the cursor dropping the timestamp from its tuple      same page 2
    //
    // — and the third is the bug this project has shipped twice, in
    // `contractors.ts` and again in `requests.ts`. The row comparison degenerates
    // to `id < $2` when every key ties, so the component the test exists to guard
    // is never exercised.
    //
    // DISTINCTNESS ALONE IS NOT ENOUGH. If the timestamps ascend with insertion
    // order then `posted_at DESC` and `id DESC` agree again and the first two
    // mutants come back. `k` counts UP with insertion order, so `g1-a` is
    // `now()` and `g1-g` is six days old — newest-first is a…g, the exact
    // REVERSE of id DESC.
    //
    // I WROTE THIS BACKWARDS FIRST and the mutants nearly passed it. With `k`
    // counting down, `g1-g` was newest, `posted_at DESC` agreed with `id DESC`
    // again, and the degeneracy this edit removes was restored in a different
    // spelling. Mutants A and B still went red — which read as proof — because
    // they also break the price sorts' NULLS LAST, nothing to do with this
    // column. Only mutant C, the cursor dropping its timestamp, actually tests
    // it, and it survived. A mutation that reds for the wrong reason is
    // indistinguishable from one that reds for the right reason unless you read
    // WHICH test failed.
    let k = -1;
    for (const [slug, price, group] of rows) {
      k += 1;
      // OMITTED, NOT NULL, for the licence columns on a «مطلوب». Measured:
      // `ad_license_number` is NOT NULL **with a default**, so passing null is a
      // 23502 while leaving it out takes the default. `wanted` is exempt from the
      // photo floor and from the view's expiry check, not from the column. Two
      // fixture refusals in a row here, both of them the schema telling me
      // something the route's code had assumed.
      // SET IN THE INSERT, NOT IN THE UPDATE BELOW, and the first attempt taught
      // me why: `trg_properties_owner_edit` treats a changed column as a seller
      // edit and sends the advert back to `pending`, so adding `posted_at` to
      // the approval UPDATE left one row of seven live. Same shape as the
      // listings publish trigger, which `0198` had to add a column to. A column
      // written after approval is an edit; a column written at insert is data.
      const cols = ['owner_id', 'slug', 'title', 'property_type', 'offer_type',
                    'offer_group', 'price', 'posted_at'];
      const vals: unknown[] = [slug.endsWith('a') ? a : b, slug,
                               'فيلا للبيع بحي الملقا', 'villa',
                               // THE PAIR COMES FROM THE CATALOGUE, and it is a
                               // real foreign key: `(offer_type, offer_group)`
                               // references `property_offer_types`, so `wanted`
                               // is a GROUP and `wantedBuy` is the type in it.
                               // I invented `(wanted, wanted)` and got a 23503 —
                               // the third fixture refusal here, and the third
                               // time the schema knew something the route's
                               // author had assumed.
                               group === 'wanted' ? 'wantedBuy' : 'sale',
                               group === 'wanted' ? 'wanted' : 'sale', price,
                               new Date(Date.now() - k * 86_400_000)];
      if (group !== 'wanted') {
        cols.push('ad_license_number', 'ad_license_expiry');
        // RELATIVE, and Riyadh's. 0247 refuses an insert on a licence that has already
        // lapsed, so a fixed date is a fixture that starts refusing on a particular morning.
        vals.push('7200012345', liveLicence);
      }
      const id = (await client.query(
        `INSERT INTO properties (${cols.join(',')})
         VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`,
        vals)).rows[0].id;
      if (group !== 'wanted') {
        await client.query(
          `INSERT INTO property_images (property_id, ordinal, url) VALUES
             ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`,
          [id]);
      }
      await client.query(
        `UPDATE properties SET status='approved', reviewed_at=now(),
           expires_at = now() + interval '60 days' WHERE id=$1`, [id]);
    }
    // THE ROOM-COUNT CASES, one live advert each, slugged `g1rf-<n>` so the paging
    // tests above (which read `g1-`) never see them, and offered to RENT so the
    // cases can be queried apart from them. Specs are written verbatim; the type is
    // the case's, because what is published depends on what the type declares.
    let n = 0;
    for (const c of ROOM_CASES) {
      // THE OFFER HAS TO BE ONE THIS TYPE IS ADVERTISED UNDER. This used to take the first
      // `rent` offer alphabetically — `dailyRent` — and pair it with every case's type,
      // including `residentialLand`, which nobody lets by the night. `property_type_offers`
      // said so all along and nothing read it until 0245; the fixture was inventing pairs
      // the catalogue never listed, which is the thing that trigger exists to stop.
      const offer = (await client.query(
        `SELECT o.offer_key AS key FROM property_type_offers o
           JOIN property_offer_types f ON f.key = o.offer_key
          WHERE o.type_key = $1 AND f.group_key = 'rent'
          ORDER BY o.offer_key LIMIT 1`, [c.type])).rows[0]?.key;
      assert.ok(offer, `${c.type} is advertised under no rent offer, so this case would insert NULL`);
      const id = (await client.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                                 price, specs, ad_license_number, ad_license_expiry, posted_at)
         VALUES ($1, $2, 'عقار للإيجار', $3, $4, 'rent', 50000, $5::jsonb,
                 '7200012345', $6::date, now() - interval '30 days') RETURNING id`,
        [a, `g1rf-${n++}`, c.type, offer, JSON.stringify(c.specs), liveLicence])).rows[0].id;
      await client.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
      await client.query(
        `UPDATE properties SET status='approved', reviewed_at=now(),
           expires_at = now() + interval '60 days' WHERE id=$1`, [id]);
    }
    // «الأقدم أولًا» (owner, 17 Nov 2026): four sale villas slugged `g1old-`, three on ONE instant and one a day
    // older, inserted tied-older-tied-tied so the id order is not the date order. The `g1-` rows above have distinct
    // dates, so only a tie shows whether `oldest` breaks it the way it reads (id ASC) — the half of the reversal a
    // walk over distinct dates cannot see.
    const tied = new Date(Date.now() - 20 * 86_400_000);
    const older = new Date(tied.getTime() - 86_400_000);
    for (const [slug, at] of [['g1old-t1', tied], ['g1old-o', older], ['g1old-t2', tied], ['g1old-t3', tied]] as const) {
      const id = (await client.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, price, posted_at,
                                 ad_license_number, ad_license_expiry)
         VALUES ($1, $2, 'فيلا للبيع', 'villa', 'sale', 'sale', 1500000, $3, '7200012345', $4::date) RETURNING id`,
        [a, slug, at, liveLicence])).rows[0].id;
      await client.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
      await client.query(
        `UPDATE properties SET status='approved', reviewed_at=now(),
           expires_at = now() + interval '60 days' WHERE id=$1`, [id]);
    }
  });
  after(async () => {
    if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } }
  });

  /** The route's own function, at a limit that cannot page. */
  const q0 = (q: ReturnType<typeof via>, filters: Parameters<typeof listProperties>[1]) =>
    listProperties(q, { ...filters, limit: 50 });

  for (const sort of ['newest', 'oldest', 'priceAsc', 'priceDesc'] as Sort[]) {
    test(`${sort}: paging in twos reproduces the single page exactly, tail included`,
      async (t) => {
        if (needDb(t)) return;
        // THE FIXTURES ARE IN AN UNCOMMITTED TRANSACTION on `client`, so the
        // reads have to run on it too — `pool` is a different connection and
        // cannot see them. Still the app role's SQL: `listProperties` is handed
        // this connection and issues exactly what the route issues.
        const q = via(client!);
        const whole = await listProperties(q, { sort, limit: 50 });
        const mine = (p: { items: { slug: string | null }[] }) =>
          p.items.map((i) => i.slug).filter((s): s is string => !!s?.startsWith('g1-'));
        const all = mine(whole);
        assert.equal(all.length, 7, `the fixtures are not all live: ${all}`);

        const walked: string[] = [];
        const minted: string[] = [];
        let cursor: string | undefined;
        // A runaway guard, not a page count: the room-filter adverts share this board,
        // so a walk in twos is about twenty pages.
        for (let guard = 0; guard < 100; guard++) {
          const page: { items: { slug: string | null }[]; nextCursor: string | null } =
            await listProperties(q, { sort, limit: 2, cursor });
          walked.push(...mine(page));
          if (!page.nextCursor) break;
          minted.push(page.nextCursor);
          cursor = page.nextCursor;
        }
        // ORDER TOO, not just membership. A predicate that pages correctly and
        // orders wrongly is a different defect and this is the only place it
        // shows: a set comparison would pass on a board served backwards.
        assert.deepEqual(walked, all,
          `paging ${sort} in twos did not reproduce the single page — dropped or repeated`);
        assert.equal(new Set(walked).size, walked.length,
          `paging ${sort} served a row twice: ${walked}`);
        // AND THE TAIL ARM WAS ENTERED, for the price sorts. Asserting the walk
        // is correct says nothing about WHICH code produced it — a fixture that
        // never mints a null-key cursor walks correctly through a branch that
        // was never run, which is how the mutant above stayed invisible. This
        // reads the cursors the route actually minted.
        if (sort === 'priceAsc' || sort === 'priceDesc') {
          assert.ok(minted.some((c) => decodeCursor(c, sort)?.key === null),
            `no null-key cursor was minted, so the unpriced tail arm never ran: ${minted.length} pages`);
        }
      });
  }

  test('oldest is newest reversed WHOLE: the date ascending, a tie broken by id ascending, a walk in ones the same',
    async (t) => {
      if (needDb(t)) return;
      const q = via(client!);
      const mine = (p: { items: { slug: string | null }[] }) =>
        p.items.map((i) => i.slug).filter((x): x is string => !!x?.startsWith('g1old-'));
      // LITERALS, not derived: the day-older one first, then the tied three in insertion (uuidv7, so id) order.
      const OLDEST = ['g1old-o', 'g1old-t1', 'g1old-t2', 'g1old-t3'];
      const whole = mine(await listProperties(q, { offerGroup: 'sale', sort: 'oldest', limit: 50 }));
      assert.deepEqual(whole, OLDEST, 'oldest did not read the date ascending with the id tiebreak ascending');
      // THE CONTROL: newest is the exact reverse, so the fixture separates the two orders and the ties are real.
      assert.deepEqual(mine(await listProperties(q, { offerGroup: 'sale', sort: 'newest', limit: 50 })),
        [...OLDEST].reverse(), 'newest is not the reverse of oldest over these rows');

      const walked: string[] = [];
      let cursor: string | undefined;
      for (let guard = 0; guard < 400; guard++) {
        const page: { items: { slug: string | null }[]; nextCursor: string | null } =
          await listProperties(q, { offerGroup: 'sale', sort: 'oldest', limit: 1, cursor });
        walked.push(...mine(page));
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      assert.deepEqual(walked, OLDEST, 'walking oldest one row at a time dropped, repeated or reordered a tied row');
    });

  test('AND oldest is served by a date index read backwards, with no sort, as newest is read forwards',
    async (t) => {
      if (needDb(t)) return;
      // THE PLAN, NOT THE TEXT. With sorting disabled, a query no index orders comes back with a Sort node (a disabled
      // node is still chosen when nothing else can answer), so the absence of one is the proof an index gave the order.
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query('SET LOCAL enable_sort = off');
        const plan = async (sort: Sort) => {
          let sql = ''; let params: unknown[] = [];
          await listProperties({ query: async (text, values) => { sql = text; params = values ?? []; return { rows: [] }; } },
            { offerGroup: 'sale', sort });
          const out = (await c.query(`EXPLAIN (FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'];
          const nodes: Record<string, unknown>[] = [];
          const walk = (n: Record<string, unknown>) => {
            nodes.push(n);
            for (const k of (n.Plans as Record<string, unknown>[] | undefined) ?? []) walk(k);
          };
          walk(out[0].Plan);
          return nodes;
        };
        for (const [sort, direction] of [['oldest', 'Backward'], ['newest', 'Forward']] as const) {
          const nodes = await plan(sort);
          const sorts = nodes.filter((n) => String(n['Node Type']).includes('Sort'));
          assert.deepEqual(sorts.map((n) => n['Node Type']), [], `${sort} sorts the offer group instead of reading an index`);
          // EITHER DATE INDEX, as 0321's plan test accepts: `properties_board` (offer_group, posted_at DESC, id DESC) or
          // `properties_strip` (posted_at DESC, id DESC) filtered by the group — which one is the planner's cost call on
          // the rows it sees (an empty database picks the strip). Both end in the id, so both give the tiebreak too.
          const board = nodes.find((n) => n['Index Name'] === 'properties_board' || n['Index Name'] === 'properties_strip');
          assert.ok(board, `${sort} reads neither date index: ${nodes.map((n) => `${n['Node Type']} ${n['Index Name'] ?? ''}`).join(' / ')}`);
          assert.equal(board!['Scan Direction'], direction, `${sort} reads ${board!['Index Name']} ${board!['Scan Direction']}`);
        }
      } finally {
        await c.query('ROLLBACK');
        c.release();
      }
    });

  test('AND IS IN NO PRICE RANGE AT ALL, which the ordering alone did not settle',
    async (t) => {
      if (needDb(t)) return;
      // `mokawlon-2f`'s measurement, against the real statement. Before this,
      // `priceMax=100` returned the unpriced advert — a caller asking for
      // properties under 100 riyals was served a villa priced «بعد المعاينة», as
      // the only result — and `priceMin=1` removed every unpriced advert from
      // every filtered search without saying so.
      const q = via(client!);
      const mine = (p: { items: { slug: string | null }[] }) =>
        p.items.map((i) => i.slug).filter((x): x is string => !!x?.startsWith('g1-'));

      assert.deepEqual(mine(await q0(q, { priceMax: 100 })), [],
        'a price ceiling admitted an advert with no price stated');
      assert.deepEqual(mine(await q0(q, { priceMin: 1, priceMax: 100 })), [],
        'a floor and a ceiling disagree about the unpriced advert');
      // THE CONTROL, in both directions: the filter works on adverts that DO
      // have a price, so the two empties above are about the sentinel and not
      // about a predicate that matches nothing.
      assert.deepEqual(mine(await q0(q, { priceMin: 900_000, priceMax: 1_100_000 })),
        ['g1-a'], 'the price range matched nothing at all, so the checks above said nothing');
      // And the unpriced advert is still ON the board when nobody filters by
      // price — excluded from a RANGE, not hidden from the product.
      assert.ok(mine(await q0(q, {})).includes('g1-e'),
        'the unpriced advert left the board entirely');
    });

  test('AND EVERY SORT THE BOARD OFFERS HAS AN INDEX IN ITS OWN DIRECTION',
    async (t) => {
      if (needDb(t)) return;
      // THE COST OF THE SENTINEL FIX, AND THE PIN THAT KEEPS IT PAID.
      // `nullif(price, 0)` is not sargable against an index on the bare column,
      // so `dbeb04c` — right about the semantics — silently took the board off
      // `properties_board_price`. `mokawlon-2f` measured it at 50,000 live rows,
      // 5,000 unpriced, through `properties_live`:
      //
      //     ORDER BY price              Index Scan + Incremental Sort   5,001 rows
      //     ORDER BY nullif(price,0)    Parallel Seq Scan + full Sort  50,000 rows
      //
      // and how to read that is the part worth keeping: wall clock was 9.1 ms
      // against 9.9 ms, because at 50k on a cached table a seq scan keeps up.
      // The PLAN is the finding — a scan stopped by the LIMIT against one bounded
      // by the table, diverging with the table rather than with each other.
      //
      // DIRECTION IS PART OF THE PAIRING AND I LEFT IT OUT. `9d7aa31` claimed
      // "all three route shapes come back Index Scan". Three shapes were
      // measured and every one was ASC; `priceDesc` was never run. A btree on
      // `nullif(price,0)` is ASC NULLS LAST and read backwards gives DESC NULLS
      // FIRST — the board asks DESC NULLS LAST, which no scan direction of it
      // provides, so the planner declines AT ANY COST: with `enable_seqscan =
      // off` it still falls to a bitmap scan on `properties_geo` plus a full
      // sort. Structural, not a cost crossover, which is why table size was not
      // the explanation. Hence `properties_board_price_desc`.
      //
      // So this iterates EVERY sort. A pin that checks the one the author
      // happened to try is the same defect as the plan test that passed on an
      // index used for a query nobody issues.
      //
      // BOTH SIDES ARE LITERALS HERE. The expected ORDER BY is not read from the
      // route and the expected direction bits are not read from the index —
      // either would be the guard deriving its expectation from the thing it
      // guards.
      //
      //   indoption, measured rather than remembered:
      //     0 = ASC NULLS LAST   1 = DESC NULLS LAST   3 = DESC NULLS FIRST
      const EXPECTED = {
        newest:    { orderBy: 'p.posted_at DESC', key: 'posted_at', opt: 3 },
        // The same index, read backwards: DESC NULLS FIRST walked the other way is ASC NULLS LAST, and posted_at is
        // NOT NULL. The plan test above shows the backward scan; this keeps the index's own direction pinned.
        oldest:    { orderBy: 'p.posted_at ASC', key: 'posted_at', opt: 3 },
        priceAsc:  { orderBy: 'p.price ASC NULLS LAST',  key: 'price', opt: 0 },
        priceDesc: { orderBy: 'p.price DESC NULLS LAST', key: 'price', opt: 1 },
      } as const;

      const { rows: keys } = await pool!.query(`
        SELECT c.relname AS index,
               pg_get_indexdef(i.indexrelid, k.ord::int, true) AS keydef,
               i.indoption[k.ord - 1] AS opt
          FROM pg_index i
          JOIN pg_class c ON c.oid = i.indexrelid
          JOIN pg_class t ON t.oid = i.indrelid,
               LATERAL generate_series(1, i.indnkeyatts) k(ord)
         WHERE t.relname = 'properties' AND i.indpred IS NOT NULL`);

      for (const sort of SORTS) {
        const want = EXPECTED[sort as keyof typeof EXPECTED];
        const emitted = await captureSql({ sort });
        const orderKey = /ORDER BY (.+?), p\.id (?:ASC|DESC)/.exec(emitted)?.[1]?.trim();
        assert.equal(orderKey, want.orderBy,
          `${sort} orders by \`${orderKey}\`; an index covers \`${want.orderBy}\` and `
          + 'Postgres matches an index expression structurally, so any other shape is a '
          + 'silent full sort');

        const covering = keys.filter((r) =>
          String(r.keydef) === want.key && Number(r.opt) === want.opt);
        assert.ok(covering.length > 0,
          `no partial index on properties has \`${want.key}\` with indoption ${want.opt}, `
          + `so ${sort} sorts the whole live partition on every page. Found:\n  `
          + keys.filter((r) => String(r.keydef) === want.key)
              .map((r) => `${r.index}: ${r.keydef} opt=${r.opt}`).join('\n  '));
      }

      // DISCRIMINATION CONTROL. Every assertion above is a match, and a matcher
      // that accepted anything would satisfy them all. `properties_board_price`
      // carries the ASC form, so it must NOT satisfy the DESC requirement —
      // which is exactly the mistake this test exists to record.
      const asc = keys.filter((r) => r.index === 'properties_board_price'
        && String(r.keydef) === EXPECTED.priceDesc.key);
      assert.equal(asc.length, 1, 'properties_board_price was not found');
      assert.notEqual(Number(asc[0].opt), EXPECTED.priceDesc.opt,
        'the ascending index satisfies the descending requirement, so the direction '
        + 'half of this check proves nothing');
    });

  test('a group of types returns exactly those types, from real rows', async (t) => {
    if (needDb(t)) return;
    // 5d: the website board filters by a whole PropertyGroup. The unit test pins the
    // SQL; this pins that ANY($1::text[]) against the enum-free text column answers.
    const all = await q0(via(client!), { offerGroup: 'rent', limit: 50 });
    const present = [...new Set(all.items.map((i) => i.propertyType))].filter((x): x is string => x !== null);
    assert.ok(present.length >= 2, `CONTROL: the fixture holds ${present.length} rent types`);
    const [a, b] = present;
    const one = await q0(via(client!), { offerGroup: 'rent', types: [a], limit: 50 });
    assert.ok(one.items.length > 0 && one.items.every((i) => i.propertyType === a), `types [${a}]`);
    const two = await q0(via(client!), { offerGroup: 'rent', types: [a, b], limit: 50 });
    assert.deepEqual([...new Set(two.items.map((i) => i.propertyType))].sort(), [a, b].sort());
    const none = await q0(via(client!), { offerGroup: 'rent', types: [], limit: 50 });
    assert.equal(none.items.length, 0);
  });

  test('THE ROOM FILTERS ANSWER EVERY SHARED CASE the way the website does', async (t) => {
    if (needDb(t)) return;
    // `backend/db/test/room-count-cases.json` is the rule, and the website's
    // `meetsRoomFilter` runs the same file, so the Postgres board and the Firestore
    // board cannot disagree about which listings pass (`mokawlon-84`). Each case
    // is its own advert, queried with that case's thresholds only.
    const q = via(client!);
    const wrong: string[] = [];
    let passed = 0;
    for (const [i, c] of ROOM_CASES.entries()) {
      const page = await q0(q, { offerGroup: 'rent', ...(c.rooms === null ? {} : { rooms: c.rooms }),
                                 ...(c.baths === null ? {} : { baths: c.baths }) });
      const here = page.items.some((it) => it.slug === `g1rf-${i}`);
      if (here) passed++;
      if (here !== c.passes) wrong.push(`${c.name}: ${here ? 'passed' : 'excluded'}`);
    }
    assert.deepEqual(wrong, [], 'G1 disagrees with the shared room-filter cases');
    // CONTROLS: the fixtures are live (the unfiltered case found its advert), and the
    // filters both admit and exclude — agreement is not every advert missing.
    assert.ok(passed > 0 && passed < ROOM_CASES.length, `${passed} of ${ROOM_CASES.length} adverts passed`);
  });

  test('AND THE CARD PUBLISHES THE COUNTS EVERY CASE SAYS, from real rows', async (t) => {
    if (needDb(t)) return;
    // The disclosure half: a count the type does not declare, or one outside its
    // range, reaches no caller of G1, the strip or the similar rail (`mokawlon-84`).
    const page = await q0(via(client!), { offerGroup: 'rent' });
    const wrong: string[] = [];
    for (const [i, c] of ROOM_CASES.entries()) {
      const it = page.items.find((x) => x.slug === `g1rf-${i}`);
      if (!it) { wrong.push(`${c.name}: not on the board`); continue; }
      const got = { rooms: it.rooms, bedrooms: it.bedrooms, bathrooms: it.bathrooms, floors: it.floors };
      if (JSON.stringify(got) !== JSON.stringify(c.card)) wrong.push(`${c.name}: ${JSON.stringify(got)}`);
    }
    assert.deepEqual(wrong, [], 'G1 publishes counts the shared cases do not');
  });

  test('and G5 publishes the same counts in its specs, the raw value replaced or removed', async (t) => {
    if (needDb(t)) return;
    // The card and the detail page read the same `publishedCount`, so an advert no
    // longer shows one count on the board and another on its own page.
    resetSpecCatalogue();
    const ids = (await client!.query(
      `SELECT slug, id FROM properties WHERE slug LIKE 'g1rf-%'`)).rows;
    const wrong: string[] = [];
    for (const [i, c] of ROOM_CASES.entries()) {
      const id = ids.find((r) => r.slug === `g1rf-${i}`)?.id;
      const body = id ? await propertyById(via(client!), String(id)) : null;
      if (!body) { wrong.push(`${c.name}: no detail`); continue; }
      // A hotel's rooms are published under its own key, `roomsCount` (0209).
      const got = Object.fromEntries(COUNT_KEYS.map((k) =>
        [k, body.specs[k === 'rooms' ? roomsKeyOf(c.type) : k] ?? null]));
      if (JSON.stringify(got) !== JSON.stringify(c.card)) wrong.push(`${c.name}: ${JSON.stringify(got)}`);
      // And under the key it does NOT declare, nothing: a hotel's stray `rooms` is gone.
      if (roomsKeyOf(c.type) !== 'rooms' && 'rooms' in body.specs) wrong.push(`${c.name}: a stray rooms published`);
    }
    assert.deepEqual(wrong, [], 'G5 publishes counts the shared cases do not');
  });

  test('none of the four count keys is declared by a pseudo-group, which publishedCount assumes', async (t) => {
    if (needDb(t)) return;
    // `publishedCount` reads the TYPE's own declaration, where `filterSpecs` also
    // composes BUILT, COMMON and RENT. They agree only while no pseudo-group
    // declares a count; the day one does, the lookup has to learn the composition.
    const { rows } = await client!.query(
      `SELECT f.owner_key, f.key FROM spec_fields f
        WHERE f.catalogue = 'property' AND f.key = ANY($1)
          AND NOT EXISTS (SELECT 1 FROM property_types t WHERE t.key = f.owner_key)`, [[...COUNT_KEYS, 'roomsCount']]);
    assert.deepEqual(rows, []);
    // CONTROL: the keys are declared at all, so the empty result is about owners.
    const { rows: [d] } = await client!.query(
      `SELECT count(*)::int AS n FROM spec_fields WHERE catalogue = 'property' AND key = ANY($1)`, [[...COUNT_KEYS]]);
    assert.ok(d.n > 30, `only ${d.n} declarations of the count keys`);
  });

  test('no type declares both rooms and bedrooms, which the card and the filter both assume', async (t) => {
    if (needDb(t)) return;
    // The card shows rooms, else bedrooms; the filter takes the greater of the two.
    // They agree only while no type declares both — true today (bedrooms only on the
    // chalet and the rest house) and pinned here, so a catalogue change that makes
    // them disagree reds instead of drifting (`mokawlon-84`).
    const { rows } = await client!.query(
      `SELECT owner_key FROM spec_fields WHERE catalogue = 'property' AND key = 'rooms'
       INTERSECT
       SELECT owner_key FROM spec_fields WHERE catalogue = 'property' AND key = 'bedrooms'`);
    assert.deepEqual(rows, []);
    // CONTROL: both keys are declared by somebody, so the empty intersection is a fact.
    const { rows: [c] } = await client!.query(
      `SELECT count(*) FILTER (WHERE key = 'rooms')::int AS r, count(*) FILTER (WHERE key = 'bedrooms')::int AS b
         FROM spec_fields WHERE catalogue = 'property'`);
    assert.ok(c.r > 0 && c.b > 0, JSON.stringify(c));
  });

  test("the real query's row has exactly the columns the card reads, written out", async (t) => {
    if (needDb(t)) return;
    // THE ONE PARTY THAT CANNOT BE EDITED TO AGREE. A literal list, not read from
    // `PROPERTY_CARD_COLUMNS`: a column dropped from the SELECT, the mapper and
    // the schema together agrees with every declaration and not with this
    // (`mokawlon-3a`). Editing it changes what three endpoints publish.
    let raw: Record<string, unknown>[] = [];
    const recording = { query: async (sql: string, params: readonly unknown[] = []) => {
      const rows = (await client!.query(sql, params as unknown[])).rows;
      // The page's ONE licence-check read (`withLicenceChecks`, 25 Nov 2026) is not the card's statement: only the card's row is read.
      if (!sql.includes('ad_licence_check_id IS NOT NULL')) raw = rows;
      return { rows };
    } };
    await listProperties(recording, { limit: 1 });
    assert.ok(raw.length > 0, 'no row came back, so the key set was not read');
    assert.deepEqual(Object.keys(raw[0]).sort(), [
      'ad_license_expiry', 'ad_license_number', 'advertiser_role', 'area', 'bathrooms', 'bedrooms', 'city_id',
      'cover_image', 'deal_status', 'description', 'district_id', 'district_raw', 'floors',
      'id', 'offer_group', 'offer_type', 'posted_at', 'price', 'price_negotiable',
      'property_type', 'region_id', 'rooms', 'slug', 'sort_key', 'title',
    ]);
  });

  test('the unpriced advert sorts last under both price orders, and is reached', async (t) => {
    if (needDb(t)) return;
    // THIS IS THE TEST THAT WOULD HAVE CAUGHT THE REAL BUG. Sorting on the raw
    // `price` column puts a 0 — "price on request" — at the TOP of cheapest
    // first, which is where the largest single group of adverts would have
    // landed. `nullif(price, 0)` with NULLS LAST is what puts it last under
    // both orders, and paging is what proves the tail is REACHED rather than
    // merely ordered: the tail arm is the one that can serve nothing for ever.
    // `g1-e` is the `wanted` advert priced at 0.
    const q = via(client!);
    for (const sort of ['priceAsc', 'priceDesc'] as Sort[]) {
      const whole = await listProperties(q, { sort, limit: 50 });
      const mine = whole.items.map((i) => i.slug).filter((s) => s?.startsWith('g1-'));
      assert.deepEqual(mine.slice(-3).sort(), ['g1-e', 'g1-f', 'g1-g'],
        `${sort} did not put the three unpriced adverts last: ${mine}`);
    }
  });
});
