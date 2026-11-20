// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0499_the_map_estimates_a_wide_viewport_by_its_sides.sql`: that properties carries statistics
// on location[0] and location[1] and the planner reads a box's two sides from them; that property_map_pins puts the
// corners in order before anything reads them and writes a wide box with its two sides; that the two sides hold every
// point the box holds, for every box (corners in either order, a NaN, an infinity, a negative zero, a point); and that
// the map's pins are the ones 0494's statement finds, in its order, whatever order the corners come in. The plans are
// measured at 74,150 adverts (the migration's header): a plan read off a test database's few rows says nothing.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const PHONE = '+966590049901';  // declared in backend/etl/fixtures/known-numbers.txt
let owner, app;
before(async () => {
  owner = new pg.Client({ connectionString: databaseUrl() });
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  await owner.connect();
  await app.connect();
  assert.equal((await app.query('SELECT current_user')).rows[0].current_user, 'mokawlon_app');
});
after(async () => { await owner?.end(); await app?.end(); });

const squash = (s) => s.replace(/\s+/g, ' ').trim();
const MAP = 'property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric, numeric, '
  + 'timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb)';
const body = async () => squash((await owner.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [MAP])).rows[0].prosrc);
const SIDES = 'AND p.location[0] BETWEEN $14 AND $16 AND p.location[1] BETWEEN $15 AND $17';

describe('the statistics', () => {
  test('properties_map_lng and properties_map_lat: statistics on location[0] and location[1], on properties', async () => {
    const { rows } = await owner.query(`
      SELECT s.stxname AS name, s.stxkind::text AS kind, pg_get_statisticsobjdef(s.oid) AS def
        FROM pg_statistic_ext s WHERE s.stxrelid = 'properties'::regclass AND s.stxname LIKE 'properties\\_map\\_%'
       ORDER BY 1`);
    assert.deepEqual(rows.map((r) => ({ ...r })), [
      { name: 'properties_map_lat', kind: '{e}', def: 'CREATE STATISTICS public.properties_map_lat ON (location[1]) FROM properties' },
      { name: 'properties_map_lng', kind: '{e}', def: 'CREATE STATISTICS public.properties_map_lng ON (location[0]) FROM properties' },
    ]);
  });
});

describe('the map writes it', () => {
  test('the corners are put in order after the four-or-none check and before anything reads them', async () => {
    const src = await body();
    const order = squash(`SELECT least(p_west, p_east), least(p_south, p_north), greatest(p_west, p_east), greatest(p_south, p_north)
      INTO p_west, p_south, p_east, p_north;`);
    assert.equal(src.split(order).length - 1, 1, 'the corners are not put in order, once, as written here');
    const at = (s) => { const i = src.indexOf(s); assert.ok(i >= 0, `not in the body: ${s}`); return i; };
    assert.ok(at("a viewport needs all four corners' USING ERRCODE = '22023'; END IF; IF p_west IS NOT NULL THEN") < at(order),
      'the corners are put in order before the box is known to have all four');
    assert.ok(at(order) < at('IF property_map_viewport_is_wide(p_west, p_south, p_east, p_north, p_limit) THEN'),
      'the box is measured before its corners are in order');
    assert.ok(at(order) < at('RETURN QUERY EXECUTE'));
  });

  test('a wide box is written with its two sides, a narrow one without them, and nothing else writes them', async () => {
    const src = await body();
    assert.ok(src.includes(squash(`IF property_map_viewport_is_wide(p_west, p_south, p_east, p_north, p_limit) THEN
        w := w || $c$ AND p.location OPERATOR(public.<@@) box(point($14, $15), point($16, $17))
                       ${SIDES}$c$;
      ELSE
        w := w || $c$ AND p.location <@ box(point($14, $15), point($16, $17))$c$;
      END IF;`)), 'the wide box is not written with its two sides as here');
    assert.equal(src.split(SIDES).length - 1, 1, 'the two sides are written more than once');
    assert.equal(src.split('p.location[0] BETWEEN').length - 1, 1);
    assert.equal(src.split('p.location[1] BETWEEN').length - 1, 1);
  });

  test('only the app role may call it, as the owner, with a fixed path: the grant written again after the replace', async () => {
    const { rows: [f] } = await owner.query(`
      SELECT p.prosecdef, p.provolatile, p.proconfig, p.prorows, p.proacl::text[] AS acl, pg_get_userbyid(p.proowner) AS owner
        FROM pg_proc p WHERE p.oid = $1::regprocedure`, [MAP]);
    assert.equal(f.prosecdef, true);
    assert.equal(f.provolatile, 's');
    assert.equal(f.prorows, 501);
    assert.deepEqual([...f.proconfig].sort(), ['jit=off', 'search_path=public']);
    assert.deepEqual([...f.acl].sort(), [`${f.owner}=X/${f.owner}`, `mokawlon_app=X/${f.owner}`].sort());
    assert.equal((await app.query('SELECT count(*) AS n FROM property_map_pins(p_limit => 1)')).rows.length, 1);
  });
});

describe('the two sides hold every point the box holds', () => {
  test('for every box and point: the corners in either order, a NaN, an infinity, a negative zero, a point box', async () => {
    // Every box of four corners drawn from these, every point of two: the box as <@ reads it, against the box AND the
    // two sides with the corners put in order as the map puts them.
    const { rows: [r] } = await owner.query(`
      WITH v(x) AS (VALUES (-1.0::float8), ('-0'::float8), (0.5), (1), (2), ('NaN'::float8), ('Infinity'::float8),
                           ('-Infinity'::float8)),
           pts AS (SELECT point(a.x, b.x) AS pt FROM v a, v b),
           boxes AS (SELECT a.x AS w, b.x AS s, c.x AS e, d.x AS n FROM v a, v b, v c, v d),
           pairs AS (
             SELECT pt <@ box(point(w, s), point(e, n)) AS inside,
                    pt[0] BETWEEN least(w, e) AND greatest(w, e) AND pt[1] BETWEEN least(s, n) AND greatest(s, n) AS sides,
                    pt[0] BETWEEN w AND e AND pt[1] BETWEEN s AND n AS sides_as_given
               FROM pts, boxes)
      SELECT count(*) FILTER (WHERE inside IS DISTINCT FROM (inside AND sides)) AS differ,
             count(*) FILTER (WHERE inside) AS inside,
             count(*) FILTER (WHERE sides AND NOT inside) AS sides_alone_more,
             count(*) FILTER (WHERE inside AND NOT sides_as_given) AS unordered_lose,
             count(*) AS pairs
        FROM pairs`);
    assert.equal(Number(r.differ), 0, `${r.differ} of ${r.pairs} pairs: a point in the box is outside its two sides`);
    // CONTROLS: the pairs are not all outside; the sides alone hold more than the box (a NaN corner: the box holds
    // nothing, a side ending at NaN holds every number), so the box is still asked; and the sides with the corners as
    // given lose points an inverted box holds, so their order is what keeps them.
    assert.ok(Number(r.inside) >= 10000, `only ${r.inside} of ${r.pairs} pairs are inside`);
    assert.ok(Number(r.sides_alone_more) >= 1000, `the sides alone hold ${r.sides_alone_more} pairs the box does not`);
    assert.ok(Number(r.unordered_lose) >= 1000, `the sides as given lose ${r.unordered_lose} pairs`);
  });
});

describe('over planted pins', () => {
  // Two clusters in a corner of the Kingdom no other fixture uses, at the same latitudes, 2 degrees apart; every pin in
  // one transaction, rolled back, and the table analysed after it again. A: W x H pins, DX apart; B: the same, east.
  const XA = 51.05, XB = 53.05, Y0 = 31.05, DX = 0.01, W = 30, H = 20, K = W * H;
  const box = (x0, i0, j0, i1, j1) => [x0 + i0 * DX - DX / 4, Y0 + j0 * DX - DX / 4, x0 + i1 * DX + DX / 4, Y0 + j1 * DX + DX / 4];
  const A = box(XA, 0, 0, W - 1, H - 1), B = box(XB, 0, 0, W - 1, H - 1);
  const rowsOf = async (where) => (await owner.query(
    `EXPLAIN (FORMAT JSON) SELECT 1 FROM properties_live p WHERE p.location IS NOT NULL ${where}`)).rows[0]['QUERY PLAN'][0].Plan['Plan Rows'];
  // The wide box's clauses as the map writes them, with the corners for $14..$17.
  const wideRows = (b) => rowsOf(`AND p.location OPERATOR(public.<@@) box(point(${b[0]}, ${b[1]}), point(${b[2]}, ${b[3]}))
    AND p.location[0] BETWEEN ${b[0]} AND ${b[2]} AND p.location[1] BETWEEN ${b[1]} AND ${b[3]}`);
  // Whether the map reads a box as wide: box() orders the corners itself, so they go as given.
  const wide = async (b, limit) => (await owner.query('SELECT property_map_viewport_is_wide($1, $2, $3, $4, $5) AS w',
    [...b, limit])).rows[0].w;

  before(async () => {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    const own = (await owner.query("INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مالك', 'own-0499') RETURNING id",
      [PHONE])).rows[0].id;
    const city = (await owner.query("SELECT id FROM cities WHERE name_ar = 'الرياض'")).rows[0].id;
    // Villas for rent and for sale and apartments for rent by turns, a pool on every other villa, a price by tens of
    // thousands, and 31 posting times for each cluster's K pins, so many share one and the id decides.
    for (const [c, x0] of [['a', XA], ['b', XB]]) {
      await owner.query(`
        INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, area, specs,
                                ad_license_number, ad_license_expiry, status, reviewed_at, posted_at, expires_at, location)
        SELECT $1, 'map-0499-' || $2 || g, 'عقار ' || g,
               (ARRAY['villa', 'villa', 'apartment'])[1 + g % 3], (ARRAY['sale', 'yearlyRent', 'yearlyRent'])[1 + g % 3],
               (ARRAY['sale', 'rent', 'rent'])[1 + g % 3], $3, 10000 * (1 + g % 97), 300,
               CASE WHEN g % 3 < 2 THEN jsonb_build_object('pool', g % 2 = 0) ELSE '{"elevator": true}'::jsonb END,
               'AD-0499-' || $2 || g, '2999-01-01', 'approved', now(),
               date_trunc('minute', now()) - (g % 31) * interval '1 hour', now() + interval '60 days',
               point($4::float8 + (g % $6::int) * $5::float8, $7::float8 + (g / $6::int) * $5::float8)
          FROM generate_series(0, $8 - 1) g`, [own, c, city, x0, DX, W, Y0, K]);
    }
    // The planner reads what ANALYZE found: here, the planted pins with whatever this database already held.
    await owner.query('ANALYZE properties');
  });
  after(async () => {
    await owner.query('ROLLBACK');
    // ANALYZE writes a table's row count in place, past any rollback: analysed again, the count is the table's own.
    await owner.query('ANALYZE properties');
  });

  test('THE ESTIMATE: the planner reads a wide box\'s two sides from the statistics, not as almost every row', async (t) => {
    const all = await rowsOf('');
    const inA = Number((await owner.query(`SELECT count(*) AS n FROM properties_live p
      WHERE p.location <@ box(point($1, $2), point($3, $4))`, A)).rows[0].n);
    assert.equal(inA, K, 'CONTROL: the box over A holds every pin of A and nothing else');
    const got = { kingdom: await wideRows([34, 15, 56, 33]), a: await wideRows(A), between: await wideRows([52.0, Y0, 52.5, Y0 + 0.2]) };
    t.diagnostic(JSON.stringify({ all, K, ...got }));
    // The box over the Kingdom keeps every row, and the one over A about A's pins (its latitudes are B's too, and the
    // planner multiplies the two sides: A of all, by A and B of all); between the two, none. Without the statistics two
    // ranges are 0.005 each, so the Kingdom would be a row; without the sides, <@@ alone, every box almost every row.
    assert.ok(got.kingdom >= 0.9 * all, `the Kingdom's box is estimated at ${got.kingdom} of ${all} rows`);
    assert.ok(got.a >= 0.5 * K && got.a <= 1.5 * K, `the box over A (${K} pins) is estimated at ${got.a} of ${all} rows`);
    assert.ok(got.between <= 0.05 * all, `a box between the two is estimated at ${got.between} of ${all} rows`);
    // CONTROL: <@@ alone is almost every row for the box over A, as 0495 wrote it.
    assert.ok(await rowsOf(`AND p.location OPERATOR(public.<@@) box(point(${A[0]}, ${A[1]}), point(${A[2]}, ${A[3]}))`) >= 0.9 * all);
  });

  test('THE SAME PINS as 0494\'s statement, in its order, whatever order the corners come in', async (t) => {
    // 0494's statement for these filters, written out: the gate, <@, the filters, newest first, the id deciding a tie.
    // With whether each pin lies on the box's edge: <@ and on_pb are exact, so it is inside.
    const want = async (b, limit, f) => (await owner.query(`
      SELECT p.id, p.location[0] IN (least($1::float8, $3::float8), greatest($1::float8, $3::float8))
                OR p.location[1] IN (least($2::float8, $4::float8), greatest($2::float8, $4::float8)) AS edge
        FROM properties_live p
       WHERE p.location IS NOT NULL AND account_is_live(p.owner_id)
         AND p.location <@ box(point($1, $2), point($3, $4))
         AND ($6::text IS NULL OR p.offer_group = $6) AND ($7::text IS NULL OR p.property_type = $7)
         AND ($9::numeric IS NULL OR p.price >= $9)
         AND (NOT $8::boolean OR (jsonb_typeof(p.specs -> 'pool') IN ('boolean', 'string') AND (p.specs ->> 'pool') = 'true'))
       ORDER BY p.posted_at DESC, p.id DESC LIMIT $5`,
    [...b, limit, f.group ?? null, f.type ?? null, f.pool === true, f.price ?? null])).rows;
    const got = async (b, limit, f) => (await owner.query(`
      SELECT id FROM property_map_pins(p_offer_group => $6, p_type => $7, p_price_min => $9, p_west => $1, p_south => $2,
                                       p_east => $3, p_north => $4, p_limit => $5, p_spec => $8::jsonb)`,
    [...b, limit, f.group ?? null, f.type ?? null, f.pool ? '[{"key":"pool","op":"yes"}]' : null, f.price ?? null]))
      .rows.map((x) => x.id);
    const [w, s, e, n] = A;
    const BOXES = {
      A, 'A, east before west': [e, s, w, n], 'A, north before south': [w, n, e, s], 'A, both': [e, n, w, s],
      'A and B': [A[0], A[1], B[2], B[3]], 'A and B, both': [B[2], B[3], A[0], A[1]],
      'the Kingdom': [34, 15, 56, 33], 'every point': [-Infinity, -Infinity, Infinity, Infinity],
      'a NaN corner': [w, s, NaN, n], 'a few pins of A, both': box(XA, 12, 5, 3, 2),
      'between the two': [52.0, Y0, 52.5, Y0 + 0.2],
      // Its corners on A's corner pins, computed as the pins were, so every edge runs through pins.
      'edges on pins of A': [XA, Y0, XA + (W - 1) * DX, Y0 + (H - 1) * DX],
      'edges on pins of A, both': [XA + (W - 1) * DX, Y0 + (H - 1) * DX, XA, Y0],
    };
    const FILTERS = { 'every pin': {}, rent: { group: 'rent' }, 'villas for rent': { group: 'rent', type: 'villa' },
      'a pool': { group: 'rent', type: 'villa', pool: true }, 'a sale from 900,000': { group: 'sale', price: 900000 },
      'a sale from 300,000': { group: 'sale', price: 300000 } };
    const wrong = [];
    const seen = { cases: 0, pins: 0, wide: 0, narrow: 0, wideSwappedPins: 0, wideEdgePins: 0, nanPins: 0 };
    for (const [bname, b] of Object.entries(BOXES)) {
      for (const limit of [501, 50, 2, 1]) {
        const isWide = await wide(b, limit);
        for (const [fname, f] of Object.entries(FILTERS)) {
          const [rows, m] = [await want(b, limit, f), await got(b, limit, f)];
          const a = rows.map((x) => x.id);
          seen.cases += 1;
          seen.pins += a.length;
          seen[isWide ? 'wide' : 'narrow'] += 1;
          if (isWide && (b[0] > b[2] || b[1] > b[3])) seen.wideSwappedPins += a.length;
          if (isWide) seen.wideEdgePins += rows.filter((x) => x.edge).length;
          if (bname === 'a NaN corner') seen.nanPins += m.length;
          if (JSON.stringify(a) !== JSON.stringify(m)) wrong.push(`${bname}, limit ${limit}, ${fname} (${isWide ? 'wide' : 'narrow'}): 0494 ${a.length}, the map ${m.length}`);
        }
      }
    }
    t.diagnostic(JSON.stringify(seen));
    assert.deepEqual(wrong, []);
    // CONTROLS: both reads ran, over pins; a wide box with its corners out of order held pins, where the sides with the
    // corners as given hold none; pins on a wide box's edge were in the answers, which sides read as strictly inside
    // would leave out; and a NaN corner holds nothing either way.
    assert.ok(seen.wide >= 60 && seen.narrow >= 20, JSON.stringify(seen));
    assert.ok(seen.pins >= 5000 && seen.wideSwappedPins >= 1000, JSON.stringify(seen));
    assert.ok(seen.wideEdgePins >= 20, JSON.stringify(seen));
    assert.equal(seen.nanPins, 0);
  });
});
