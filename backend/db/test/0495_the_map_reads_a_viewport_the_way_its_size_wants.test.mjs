// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0495_the_map_reads_a_viewport_the_way_its_size_wants.sql`: that `<@@` is `<@` for a point
// and a box with another estimate and no index; that property_map_viewport_is_wide counts a box's live pins through
// properties_geo alone and says wide exactly from the cap the migration states; that property_map_pins writes `<@@`
// for a wide box and `<@` for the rest; and that the map's pins are the ones 0494's statement finds, in its order,
// whichever read a box gets. The plans themselves are measured at 74,150 adverts (the migration's header): a plan
// read off a test database's few rows says nothing either way (api/test/property-pins.db.test.ts, the note there).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const PHONE = '+966590049501';  // declared in backend/etl/fixtures/known-numbers.txt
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
const body = async (sig) => squash((await owner.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [sig])).rows[0].prosrc);
const WIDE = 'property_map_viewport_is_wide(float8, float8, float8, float8, integer)';
const MAP = 'property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric, numeric, '
  + 'timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb)';

describe('<@@ is <@ for a point and a box, with another estimate and no index', () => {
  test('the same function as <@, estimated by neqsel, a boolean, in no operator class', async () => {
    const { rows } = await owner.query(`
      SELECT o.oprnamespace::regnamespace::text AS ns, o.oprcode::text AS fn, o.oprrest::text AS rest,
             o.oprjoin::text AS joinsel, o.oprresult::regtype::text AS result, o.oprcom::int AS com,
             o.oprnegate::int AS neg, EXISTS (SELECT 1 FROM pg_amop a WHERE a.amopopr = o.oid) AS in_a_class,
             (SELECT c.oprcode::text FROM pg_operator c
               WHERE c.oprname = '<@' AND c.oprleft = 'point'::regtype AND c.oprright = 'box'::regtype) AS contained_by
        FROM pg_operator o
       WHERE o.oprname = '<@@' AND o.oprleft = 'point'::regtype AND o.oprright = 'box'::regtype`);
    assert.equal(rows.length, 1, 'no point <@@ box');
    assert.deepEqual({ ...rows[0] }, { ns: 'public', fn: 'on_pb', rest: 'neqsel', joinsel: '-', result: 'boolean', com: 0,
      neg: 0, in_a_class: false, contained_by: 'on_pb' });
    // CONTROL: the catalogue query sees an operator class when there is one: <@ is in GiST's, which properties_geo uses.
    const { rows: [c] } = await owner.query(`
      SELECT EXISTS (SELECT 1 FROM pg_amop a JOIN pg_operator o ON o.oid = a.amopopr JOIN pg_am m ON m.oid = a.amopmethod
                      WHERE o.oprname = '<@' AND o.oprleft = 'point'::regtype AND o.oprright = 'box'::regtype
                        AND m.amname = 'gist') AS gist`);
    assert.equal(c.gist, true);
  });

  test('so the two answer alike: inside, on an edge, at a corner, an inverted box, a point box, a NaN', async () => {
    const { rows: [r] } = await owner.query(`
      WITH v(x) AS (VALUES (-1.0::float8), (0), (0.5), (1), (2), ('NaN'::float8)),
           pts AS (SELECT point(a.x, b.x) AS pt FROM v a, v b),
           boxes(b) AS (VALUES (box(point(0, 0), point(1, 1))), (box(point(1, 1), point(0, 0))),
                               (box(point(0.5, 0.5), point(0.5, 0.5))), (box(point(0, 0), point('NaN'::float8, 1))))
      SELECT count(*) FILTER (WHERE (pt <@ b) IS DISTINCT FROM (pt <@@ b)) AS differ,
             count(*) FILTER (WHERE pt <@@ b) AS inside, count(*) AS pairs
        FROM pts, boxes`);
    assert.equal(Number(r.differ), 0, `${r.differ} of ${r.pairs} pairs differ`);
    // CONTROL: the pairs are not all outside: four corners and edges of the unit box, twice (it is also given inverted).
    assert.ok(Number(r.inside) >= 18, `only ${r.inside} of ${r.pairs} are inside`);
  });

  test('THE ESTIMATE: <@ is a thousandth of the table, <@@ almost all of it', async () => {
    const rowsOf = async (where) => (await owner.query(
      `EXPLAIN (FORMAT JSON) SELECT 1 FROM properties p WHERE ${where}`)).rows[0]['QUERY PLAN'][0].Plan['Plan Rows'];
    const all = await rowsOf('true');
    const contained = await rowsOf('p.location <@ box(point(34, 15), point(56, 33))');
    const wide = await rowsOf('p.location <@@ box(point(34, 15), point(56, 33))');
    assert.ok(wide >= 0.99 * all, `<@@ is estimated at ${wide} of ${all} rows`);
    assert.ok(contained <= Math.max(1, 0.002 * all), `<@ is estimated at ${contained} of ${all} rows`);
  });
});

describe('property_map_viewport_cap: where the two reads cost the same', () => {
  test('greatest(limit, ceil(sqrt(limit x pins))), worked by hand', async () => {
    // [limit, pins, cap]. 6,095² = 37,149,025 < 501 x 74,150 = 37,149,150, so 6,096; 501² = 501 x 501 exactly.
    const CASES = [[501, 74150, 6096], [501, 0, 501], [501, -1, 501], [501, 30, 501], [501, 501, 501], [501, 502, 502],
      [1, 2500, 50], [1, 2501, 51], [2, 2500, 71], [50, 74150, 1926], [501, 1000000, 22384], [1, 0, 1]];
    for (const [limit, pins, want] of CASES) {
      const { rows: [r] } = await owner.query('SELECT property_map_viewport_cap($1, $2) AS c', [limit, pins]);
      assert.equal(Number(r.c), want, `cap(${limit}, ${pins})`);
    }
    const { rows: [n] } = await owner.query(`SELECT property_map_viewport_cap(NULL, 5) IS NULL AS a,
                                                    property_map_viewport_cap(5, NULL) IS NULL AS b`);
    assert.deepEqual({ ...n }, { a: true, b: true }, 'STRICT');
  });

  test('IMMUTABLE, STRICT, PARALLEL SAFE, sql, not a definer; nobody but the owner may call it', async () => {
    const { rows: [r] } = await owner.query(`
      SELECT p.provolatile, p.proisstrict, p.proparallel, p.prosecdef, l.lanname,
             has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
             has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
             has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
             EXISTS (SELECT 1 FROM aclexplode(p.proacl) x WHERE x.grantee = 0) AS public
        FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = 'property_map_viewport_cap(integer, float8)'::regprocedure`);
    assert.deepEqual({ ...r }, { provolatile: 'i', proisstrict: true, proparallel: 's', prosecdef: false, lanname: 'sql',
      app: false, worker: false, ro: false, public: false });
  });
});

describe('property_map_viewport_is_wide', () => {
  test('its cap is properties_geo\'s own row count through property_map_viewport_cap', async () => {
    assert.ok((await body(WIDE)).includes(squash(`cap bigint := property_map_viewport_cap(p_limit, (SELECT c.reltuples
      FROM pg_class c WHERE c.oid = 'properties_geo'::regclass));`)), 'the cap is not taken as written here');
  });

  test('STABLE, STRICT, plpgsql, not a definer, a fixed path; nobody but the owner may call it', async () => {
    const { rows: [r] } = await owner.query(`
      SELECT p.provolatile, p.proisstrict, p.prosecdef, p.proconfig, l.lanname,
             has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
             has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
             has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
             EXISTS (SELECT 1 FROM aclexplode(p.proacl) x WHERE x.grantee = 0) AS public
        FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = $1::regprocedure`, [WIDE]);
    assert.deepEqual({ ...r }, { provolatile: 's', proisstrict: true, prosecdef: false, proconfig: ['search_path=public'],
      lanname: 'plpgsql', app: false, worker: false, ro: false, public: false });
    await assert.rejects(app.query('SELECT property_map_viewport_is_wide(34, 15, 56, 33, 501)'), (e) => e.code === '42501');
  });

  test('it counts through properties_geo alone: the index\'s predicate word for word, and its one column', async () => {
    // The count as the function writes it. Its WHERE is properties_geo's predicate and the box, so the index answers
    // it, and it names no other column, which the index can hand back: an index-only read counts it (measured at
    // 74,150 adverts: 61 buffers for 6,096 pins, no heap). A plan read here, over a test database's few rows, would
    // pick whichever index costs nothing (properties_strip, on an empty table), so the catalogue answers instead.
    const COUNT = `SELECT count(*) INTO n FROM (SELECT 1 FROM properties p
       WHERE p.status = 'approved' AND p.is_active AND p.owner_visible AND p.deleted_at IS NULL
         AND p.location <@ box(point(p_west, p_south), point(p_east, p_north)) LIMIT cap) s;`;
    assert.ok((await body(WIDE)).includes(squash(COUNT)), 'the function does not count as written here');
    const { rows: [ix] } = await owner.query(`
      SELECT pg_get_indexdef('properties_geo'::regclass) AS def,
             pg_index_column_has_property('properties_geo'::regclass, 1, 'returnable') AS returnable`);
    assert.equal(ix.def, 'CREATE INDEX properties_geo ON public.properties USING gist (location) WHERE ((status = '
      + "'approved'::moderation_status) AND is_active AND owner_visible AND (deleted_at IS NULL))",
    'properties_geo changed: the count above must say what it says');
    assert.equal(ix.returnable, true, 'properties_geo cannot hand back the location: no index-only read');
  });

  test('STRICT: a missing corner or limit is no answer', async () => {
    const { rows: [r] } = await owner.query(`SELECT property_map_viewport_is_wide(NULL, 15, 56, 33, 501) IS NULL AS a,
                                                    property_map_viewport_is_wide(34, 15, 56, 33, NULL) IS NULL AS b`);
    assert.deepEqual({ ...r }, { a: true, b: true });
  });
});

describe('over planted pins', () => {
  // A far corner of the Kingdom no other fixture uses, gridded W to a row, DX apart; every pin in one transaction, rolled
  // back. A row below the grid holds only hidden adverts, three to a spot: pending, switched off and deleted, which
  // properties_geo leaves out.
  const X0 = 55.05, Y0 = 16.05, DX = 0.012, W = 50;
  const at = (i) => [X0 + (i % W) * DX, Y0 + Math.floor(i / W) * DX];
  const tight = (from, to) => [at(from)[0] - DX / 4, at(from)[1] - DX / 4, at(to)[0] + DX / 4, at(to)[1] + DX / 4];
  let k = 0;
  const reltuples = async () => Number((await owner.query(
    "SELECT greatest(reltuples, 0) AS r FROM pg_class WHERE oid = 'properties_geo'::regclass")).rows[0].r);
  // The migration's rule, written out: wide from greatest(limit, ceil(sqrt(limit x properties_geo's reltuples))) pins.
  const cap = (limit, r) => Math.max(limit, Math.ceil(Math.sqrt(limit * r)));
  const wide = async (box, limit) => (await owner.query(
    'SELECT property_map_viewport_is_wide($1, $2, $3, $4, $5) AS w', [...box, limit])).rows[0].w;

  before(async () => {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    const r = await reltuples();
    assert.ok(r <= 2500, `properties_geo holds ${r} rows: the exact-boundary row below holds 50 pins, sqrt(2,500)`);
    // Enough that a whole-grid box is wide at small limits whatever this database holds: twice the smallest cap, and more.
    k = Math.max(120, 2 * cap(1, r) + 20);
    const own = (await owner.query("INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مالك', 'own-0495') RETURNING id",
      [PHONE])).rows[0].id;
    const city = (await owner.query("SELECT id FROM cities WHERE name_ar = 'الرياض'")).rows[0].id;
    // Three kinds, a pool on every other villa, and 21 posting times for k pins, so many share one and the id decides.
    await owner.query(`
      INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, area, specs,
                              ad_license_number, ad_license_expiry, status, reviewed_at, posted_at, expires_at, location)
      SELECT $1, 'map-0495-' || g, 'عقار ' || g,
             (ARRAY['villa', 'villa', 'apartment'])[1 + g % 3], (ARRAY['sale', 'yearlyRent', 'yearlyRent'])[1 + g % 3],
             (ARRAY['sale', 'rent', 'rent'])[1 + g % 3], $2, 500000, 300,
             CASE WHEN g % 3 < 2 THEN jsonb_build_object('pool', g % 2 = 0) ELSE '{"elevator": true}'::jsonb END,
             'AD-0495-' || g, '2999-01-01', 'approved', now(),
             date_trunc('minute', now()) - (g % 7) * interval '1 day' - (g % 3) * interval '1 hour',
             now() + interval '60 days',
             point($3::float8 + (g % $5::int) * $4::float8, $6::float8 + (g / $5::int) * $4::float8)
        FROM generate_series(0, $7 - 1) g`, [own, city, X0, DX, W, Y0, k]);
    await owner.query(`
      INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, area, specs,
                              ad_license_number, ad_license_expiry, status, reviewed_at, is_active, deleted_at, posted_at,
                              expires_at, location)
      SELECT $1, 'map-0495-hidden-' || g, 'مخفي ' || g, 'villa', 'sale', 'sale', $2, 1, 300, '{}'::jsonb,
             'AD-0495-H' || g, '2999-01-01', (ARRAY['pending', 'approved', 'approved'])[1 + g % 3]::moderation_status,
             CASE WHEN g % 3 > 0 THEN now() END,
             g % 3 <> 1, CASE WHEN g % 3 = 2 THEN now() END, now(), now() + interval '60 days',
             point($3::float8 + (g / 3) * $4::float8, $5::float8 - $4::float8)
        FROM generate_series(0, 3 * 30 - 1) g`, [own, city, X0, DX, Y0]);
  });
  after(async () => { await owner.query('ROLLBACK'); });

  test('THE CAP: wide exactly from the cap, and a hidden advert is not counted', async () => {
    for (let attempt = 1; ; attempt += 1) {
      const r = await reltuples();
      const c1 = cap(1, r);
      // A row's first c1 pins, then one fewer; and the row of 90 hidden adverts, which would be wide if they counted.
      const got = {
        atCap: await wide(tight(0, c1 - 1), 1),
        belowCap: c1 > 1 ? await wide(tight(0, c1 - 2), 1) : false,
        empty: await wide([X0 - 0.5, Y0 - 0.5, X0 - 0.4, Y0 - 0.4], 1),
        hidden: await wide([X0 - DX / 4, Y0 - DX - DX / 4, X0 + 29 * DX + DX / 4, Y0 - DX + DX / 4], 1),
      };
      // The whole grid, k pins: the largest limit whose cap is k or less, and the next.
      const top = Math.min(k, r > 0 ? Math.floor((k * k) / r) : k);
      const grid = tight(0, k - 1);
      got.gridTop = await wide([grid[0], grid[1], X0 + (W - 1) * DX + DX / 4, grid[3]], top);
      got.gridNext = await wide([grid[0], grid[1], X0 + (W - 1) * DX + DX / 4, grid[3]], top + 1);
      got.gridMore = await wide([grid[0], grid[1], X0 + (W - 1) * DX + DX / 4, grid[3]], k + 1);
      if ((await reltuples()) !== r && attempt < 3) continue;  // ANALYZE moved the count between: ask again
      assert.ok(c1 <= W, `the smallest cap is ${c1}, more than a row of ${W}`);
      assert.deepEqual(got, { atCap: true, belowCap: false, empty: false, hidden: false, gridTop: true, gridNext: false, gridMore: false },
        `reltuples ${r}, smallest cap ${c1}, ${k} pins, the limits ${top} and ${top + 1}`);
      break;
    }
  });

  test('property_map_pins writes <@@ for a wide box and <@ for the rest; nothing else reads the viewport', async () => {
    const src = await body(MAP);
    // 0499 writes the wide box with its two sides as well (db/test/0499_the_map_estimates_a_wide_viewport_by_its_sides).
    assert.ok(src.includes(squash(`IF property_map_viewport_is_wide(p_west, p_south, p_east, p_north, p_limit) THEN
        w := w || $c$ AND p.location OPERATOR(public.<@@) box(point($14, $15), point($16, $17))
                       AND p.location[0] BETWEEN $14 AND $16 AND p.location[1] BETWEEN $15 AND $17$c$;
      ELSE
        w := w || $c$ AND p.location <@ box(point($14, $15), point($16, $17))$c$;
      END IF;`)), 'the map does not pair the two reads with the answer as written here');
    assert.equal(src.split('box(point($14, $15), point($16, $17))').length - 1, 2, 'the viewport is written more than twice');
  });

  test('THE SAME PINS whichever read a box gets: 0494\'s statement, in its order, over boxes x filters x limits', async () => {
    // 0494's statement for these filters, written out: the gate, <@, the filters, newest first, the id deciding a tie.
    const want = async (box, limit, f) => (await owner.query(`
      SELECT p.id FROM properties_live p
       WHERE p.location IS NOT NULL AND account_is_live(p.owner_id)
         AND p.location <@ box(point($1, $2), point($3, $4))
         AND ($6::text IS NULL OR p.offer_group = $6) AND ($7::text IS NULL OR p.property_type = $7)
         AND (NOT $8::boolean OR (jsonb_typeof(p.specs -> 'pool') IN ('boolean', 'string') AND (p.specs ->> 'pool') = 'true'))
       ORDER BY p.posted_at DESC, p.id DESC LIMIT $5`,
    [...box, limit, f.group ?? null, f.type ?? null, f.pool === true])).rows.map((x) => x.id);
    const got = async (box, limit, f) => (await owner.query(`
      SELECT id FROM property_map_pins(p_offer_group => $6, p_type => $7, p_west => $1, p_south => $2, p_east => $3,
                                       p_north => $4, p_limit => $5, p_spec => $8::jsonb)`,
    [...box, limit, f.group ?? null, f.type ?? null, f.pool ? '[{"key":"pool","op":"yes"}]' : null])).rows.map((x) => x.id);
    const rows = Math.ceil(k / W);
    const BOXES = {
      grid: [X0 - DX / 4, Y0 - DX / 4, X0 + (W - 1) * DX + DX / 4, Y0 + (rows - 1) * DX + DX / 4],
      'the west half': [X0 - DX / 4, Y0 - DX / 4, X0 + 24 * DX + DX / 4, Y0 + (rows - 1) * DX + DX / 4],
      'one row': tight(0, W - 1),
      // The hidden row and the two above it: what is hidden is in neither answer.
      'the hidden row too': [X0 - DX / 4, Y0 - DX - DX / 4, X0 + 29 * DX + DX / 4, Y0 + DX + DX / 4],
      // Its edges run through pins, which are inside: <@ and on_pb are exact, not fuzzy.
      'edges on pins': [at(3)[0], at(3)[1], at(3 + 2 * W + 7)[0], at(3 + 2 * W + 7)[1]],
      'one pin': [...at(5), ...at(5)],
      empty: [X0 - 0.5, Y0 - 0.5, X0 - 0.4, Y0 - 0.4],
    };
    const FILTERS = { 'every pin': {}, rent: { group: 'rent' }, 'villas for rent': { group: 'rent', type: 'villa' },
      'a pool': { group: 'rent', type: 'villa', pool: true }, 'villas for sale': { group: 'sale', type: 'villa' } };
    const wrong = [];
    let wideCases = 0, narrowCases = 0, pins = 0;
    for (const [bname, box] of Object.entries(BOXES)) {
      for (const limit of [1, 2, 3, 7, 20, 501]) {
        const isWide = await wide(box, limit);
        for (const [fname, f] of Object.entries(FILTERS)) {
          const [a, b] = [await want(box, limit, f), await got(box, limit, f)];
          if (isWide) wideCases += 1; else narrowCases += 1;
          pins += a.length;
          if (JSON.stringify(a) !== JSON.stringify(b)) wrong.push(`${bname}, limit ${limit}, ${fname} (${isWide ? 'wide' : 'narrow'}): 0494 ${a.length}, 0495 ${b.length}`);
        }
      }
    }
    assert.deepEqual(wrong, []);
    // CONTROLS: both reads ran, and the comparison is over pins, not over empty answers.
    assert.ok(wideCases >= 20 && narrowCases >= 20, `${wideCases} wide and ${narrowCases} narrow cases`);
    assert.ok(pins >= 1000, `only ${pins} pins compared`);
  });
});
