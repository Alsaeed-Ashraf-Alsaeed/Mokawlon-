// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0502_a_number_range_is_read_through_its_own_index.sql`: that spec_number reads every value as
// 0490's body read it, and NULL for the strings 0490's body raised on, so a save never raises; that properties holds
// one whole (not partial) index on (property_type, spec_number(specs -> key)) for each number filter the app's drawer
// offers, and none for another; that each index holds what spec_number reads; and that the planner reads a range few
// adverts reach through the index and walks for one most reach, in the board's statement and in the map. The plans at
// 74,150 adverts are the migration's header; schema-audit pins spec_number as a function these indexes keep.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..', '..');
const NUMBERS = JSON.parse(readFileSync(join(HERE, 'spec-number-cases.json'), 'utf8'));

let owner, app;
before(async () => {
  owner = new pg.Client({ connectionString: databaseUrl() });
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  await owner.connect();
  await app.connect();
  assert.equal((await app.query('SELECT current_user')).rows[0].current_user, 'mokawlon_app');
});
after(async () => { await owner?.end(); await app?.end(); });

// Strings at numeric's two limits, on either side: 131,072 digits before the point (leading zeros aside), 16,383 after.
const D = (n, c = '9') => c.repeat(n);
const EDGES = [
  [D(131072), true], [D(131073), false], ['-' + D(131072), true], [D(131073, '0') + '1', true],
  ['1.' + D(16383), true], ['1.' + D(16384), false], ['1.' + D(16384, '0'), false], ['0.' + D(16383, '0') + '1', false],
  ['1.' + D(16383) + '   ', true], [' ' + '1.' + D(16383), true], [D(131072) + '.' + D(16383), true],
  [D(131073) + '.5', false], ['　' + D(131073) + '\t', false],
];

describe('spec_number', () => {
  test('reads every value as 0490\'s body read it, and NULL where that body raised', async () => {
    // 0490's body, as that migration wrote it, beside the one 0502 gives; one transaction, rolled back.
    const src = readFileSync(join(REPO, 'backend/db/migrations/0490_the_board_filters_by_one_types_own_questions.sql'), 'utf8');
    const from = src.indexOf('CREATE FUNCTION spec_number(v jsonb)');
    const old = src.slice(from, src.indexOf('$$;', from) + 3).replace('spec_number(v jsonb)', 'spec_number_0490(v jsonb)');
    const extra = ['0', '7', '-3', '0012', '1.50', '-0.25', ' 12 ', ' 12　', '​12', '1.', '.5', '- 1', '1 2',
      '١٢', 'abc', '', '1e3', '0x1F', '+5'].map((s) => JSON.stringify(s));
    const values = [...NUMBERS.cases.map((c) => c.json ?? JSON.stringify(c.value)), ...extra, '3', '2.5', '-4', '1e3', '0',
      'null', 'true', '[1]', '{"a": 1}', ...EDGES.map(([s]) => JSON.stringify(s))];
    let same = 0, raised = 0;
    await owner.query('BEGIN');
    try {
      await owner.query(old);
      for (const v of values) {
        await owner.query('SAVEPOINT v');
        let before;
        try { before = (await owner.query('SELECT spec_number_0490($1::jsonb)::text AS n', [v])).rows[0].n; } catch (e) {
          assert.equal(e.code, '22003', `0490's body raised something else than an overflow on ${v.slice(0, 40)}`);
          before = 'raised';
          await owner.query('ROLLBACK TO SAVEPOINT v');
        }
        const now = (await owner.query('SELECT spec_number($1::jsonb)::text AS n', [v])).rows[0].n;
        if (before === 'raised') { assert.equal(now, null, `a string 0490 raised on reads ${String(now).slice(0, 40)}`); raised++; }
        else { assert.equal(now, before, `${v.slice(0, 60)} read ${String(before).slice(0, 40)}, now ${String(now).slice(0, 40)}`); same++; }
      }
    } finally { await owner.query('ROLLBACK'); }
    // CONTROLS: 0490's body refused the strings past the limits, and read the rest, many of them numbers.
    assert.equal(raised, EDGES.filter(([, holds]) => !holds).length, `0490's body raised on ${raised} values`);
    assert.ok(same >= 70, `only ${same} values compared`);
  });

  test('a string at the limits reads its number, past them none, as a parameter and written into the query', async () => {
    for (const [s, holds] of EDGES) {
      const want = holds ? (await app.query('SELECT btrim($1, E\' \\t\\u00a0\\u3000\')::numeric::text AS n', [s])).rows[0].n : null;
      const asParam = (await app.query('SELECT spec_number($1::jsonb)::text AS n', [JSON.stringify(s)])).rows[0].n;
      const asLiteral = (await app.query(`SELECT spec_number(${app.escapeLiteral(JSON.stringify(s))}::jsonb)::text AS n`)).rows[0].n;
      assert.equal(asParam, want, `${s.length} characters as a parameter`);
      assert.equal(asLiteral, want, `${s.length} characters as a literal`);
    }
  });
});

describe('the indexes', () => {
  // What the drawer offers: every «at least» or «at most» chip (kTypeFilters), the counts aside (kCountFilterParams).
  const dart = readFileSync(join(REPO, 'mobile-app/lib/data/properties/type_filters.dart'), 'utf8');
  const chips = new Set([...dart.matchAll(/TypeFilterSpec\('([A-Za-z]+)', TypeFilterMode\.at(?:Least|Most)\b/g)].map((m) => m[1]));
  const countsAt = dart.indexOf('const Map<String, String> kCountFilterParams');
  const counts = new Set([...dart.slice(countsAt, dart.indexOf('};', countsAt)).matchAll(/'([A-Za-z]+)': '[a-z]+'/g)].map((m) => m[1]));
  const drawer = [...chips].filter((k) => !counts.has(k)).sort();
  const numberIndexes = async () => (await owner.query(`
    SELECT c.relname AS name, pg_get_indexdef(i.indexrelid) AS def, i.indpred IS NULL AS whole, am.amname AS am
      FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_am am ON am.oid = c.relam
     WHERE i.indrelid = 'properties'::regclass AND pg_get_indexdef(i.indexrelid) LIKE '%spec_number%'
     ORDER BY 1`)).rows;

  test('one for each number the app\'s drawer filters by, whole, on (property_type, the number), and none else', async () => {
    // CONTROLS: the drawer was read, its counts were found and left out, and its number chips are there.
    // `bedrooms` is a chalet's and a rest house's rooms, sent as `rooms` (pathwalk round 5, item 53), so it is a count too.
    assert.deepEqual([...counts].sort(), ['bathrooms', 'bedrooms', 'floors', 'rooms', 'roomsCount']);
    assert.ok(drawer.includes('streetWidth') && drawer.includes('floorNumber') && drawer.length >= 9, drawer.join(', '));
    const got = await numberIndexes();
    const key = (def) => (def.match(/spec_number\(\(specs -> '([A-Za-z]+)'::text\)\)/) ?? [])[1];
    assert.deepEqual(got.map((r) => key(r.def)).sort(), drawer, 'the number indexes are not the drawer\'s numbers');
    for (const r of got) {
      const k = key(r.def);
      assert.equal(r.def, `CREATE INDEX ${r.name} ON public.properties USING btree (property_type, spec_number((specs -> '${k}'::text)))`);
      // WHOLE: the planner reads no partial index's statistics, and these are what it estimates a range from.
      assert.equal(r.whole, true, `${r.name} is partial`);
    }
  });

  test('each number the drawer filters by is a declared number question with a range, which the API takes', async () => {
    const { rows } = await owner.query(`SELECT key FROM spec_fields WHERE catalogue = 'property'
      AND kind IN ('integer', 'decimal') AND min_value IS NOT NULL AND max_value IS NOT NULL GROUP BY key`);
    const declared = new Set(rows.map((r) => r.key));
    assert.deepEqual(drawer.filter((k) => !declared.has(k)), [], 'a drawer number the catalogue does not declare');
  });
});

describe('over planted villas for rent', () => {
  // An area no other fixture uses, passed on every call, and pins in Riyadh; one transaction, rolled back, the table
  // analysed in it and after it. Each villa answers the street width and its age with the same number, 10 to 49; and five answers of other
  // shapes the index must read as spec_number does: a padded string, a decimal string, a word, and two strings numeric
  // cannot hold.
  const AREA = 43211, N = 720;
  const ODD = [' 12 ', '12.50', 'واسع', '1.' + D(16384), D(131073)];
  before(async () => {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    const own = (await owner.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ('own-0502', 'مالك', true) RETURNING id")).rows[0].id;
    await owner.query(`
      INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, price, area, specs,
                              ad_license_number, ad_license_expiry, status, reviewed_at, posted_at, expires_at, location)
      SELECT $1, 'board-0502-' || g, 'عقار ' || g, 'villa', 'yearlyRent', 'rent', 100000 + g, $2,
             CASE WHEN g < $4 THEN jsonb_build_object('streetWidth', ($5::text[])[g + 1], 'ageYears', ($5::text[])[g + 1])
                  ELSE jsonb_build_object('streetWidth', 10 + g % 40, 'ageYears', 10 + g % 40) END,
             'AD-0502-' || g, '2999-01-01', 'approved', now(), now() - g * interval '1 minute', now() + interval '60 days',
             point(46.70 + (g % 30) * 0.001, 24.70 + (g / 30) * 0.001)
        FROM generate_series(0, $3 - 1) g`, [own, AREA, N, ODD.length, ODD]);
    await owner.query('ANALYZE properties');
  });
  after(async () => {
    await owner.query('ROLLBACK');
    // ANALYZE writes a table's row count in place, past any rollback: analysed again, the count is the table's own.
    await owner.query('ANALYZE properties');
  });

  const RANGES = [[10, 49], [12, 12], [12.5, 12.5], [31, 31], [0, 200], [-5, 9], [50, 200], [1, 2]];
  const ids = async (lo, hi, path) => {
    await owner.query('SAVEPOINT p');
    try {
      for (const off of path === 'index' ? ['enable_seqscan', 'enable_bitmapscan'] : ['enable_indexscan', 'enable_bitmapscan', 'enable_indexonlyscan']) {
        await owner.query(`SET LOCAL ${off} = off`);
      }
      const sql = `SELECT p.id FROM properties p WHERE p.property_type = 'villa' AND p.area = ${AREA}
        AND spec_number(p.specs -> 'streetWidth') BETWEEN ${lo} AND ${hi}`;
      const plan = JSON.stringify((await owner.query(`EXPLAIN (FORMAT JSON) ${sql}`)).rows[0]['QUERY PLAN']);
      assert.equal(plan.includes('properties_number_street_width'), path === 'index', `${lo}-${hi} by ${path}: ${plan.slice(0, 300)}`);
      return (await owner.query(sql)).rows.map((r) => r.id).sort();
    } finally { await owner.query('ROLLBACK TO SAVEPOINT p'); }
  };

  test('THE INDEX HOLDS WHAT spec_number READS: each range, read through it and read row by row, the same adverts', async () => {
    let found = 0;
    for (const [lo, hi] of RANGES) {
      const byIndex = await ids(lo, hi, 'index'), byRow = await ids(lo, hi, 'rows');
      assert.deepEqual(byIndex, byRow, `${lo}-${hi}: the index and the rows disagree`);
      found += byRow.length;
    }
    // CONTROLS: the padded and the decimal string were found (12 holds 17 numbers and the padded one, 12.5 the decimal).
    assert.equal((await ids(12, 12, 'rows')).length, 18);
    assert.equal((await ids(12.5, 12.5, 'rows')).length, 1);
    assert.ok(found > N, `only ${found} rows found over the ranges`);
  });

  test('THE ESTIMATE is the index\'s statistics: a range none reaches a row or so, one all reach most of them', async () => {
    const rows = async (lo, hi) => (await owner.query(`EXPLAIN (FORMAT JSON) SELECT 1 FROM properties p
      WHERE p.property_type = 'villa' AND spec_number(p.specs -> 'streetWidth') BETWEEN ${lo} AND ${hi}`)).rows[0]['QUERY PLAN'][0].Plan['Plan Rows'];
    const none = await rows(150, 200), all = await rows(10, 200);
    assert.ok(none <= 5, `a range no answer reaches is estimated at ${none} rows`);
    // Without the statistics both would be the planner's guess for a range, a two-hundredth of the villas.
    assert.ok(all >= N / 10, `a range every planted answer is in is estimated at ${all} rows of ${N}`);
  });

  // Each of the two below in a savepoint of its own, so a failure in one leaves the planted transaction to the other.
  const inSavepoint = (fn) => async () => {
    await owner.query('SAVEPOINT t');
    try {
      await owner.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', '', true)");
      await fn();
    } finally { await owner.query('ROLLBACK TO SAVEPOINT t'); }
  };

  test('THE BOARD reads a range none reaches through the index, and one all reach by walking its order', inSavepoint(async () => {
    const plan = async (lo, hi) => {
      const spec = JSON.stringify([{ key: 'streetWidth', op: 'between', lo, hi }]);
      const { rows: [{ s }] } = await owner.query(`SELECT property_board_sql(p_offer_group => 'rent', p_type => 'villa',
        p_area_min => ${AREA}, p_area_max => ${AREA}, p_spec => $1::jsonb) AS s`, [spec]);
      await owner.query('SET LOCAL plan_cache_mode = force_custom_plan');
      await owner.query(`PREPARE board_0502(text, text, text[], integer, integer, integer, numeric, numeric, numeric, numeric,
        timestamptz, integer, integer, text, uuid, uuid, boolean, integer, integer, jsonb) AS ${s}`);
      try {
        // EXECUTE's arguments are written in: a utility statement takes no bound parameter.
        const { rows: [r] } = await owner.query(`EXPLAIN (ANALYZE, FORMAT JSON) EXECUTE board_0502('rent', 'villa', NULL, NULL,
          NULL, NULL, NULL, NULL, ${AREA}, ${AREA}, NULL, NULL, NULL, NULL, NULL, NULL, false, 21, NULL, ${owner.escapeLiteral(spec)}::jsonb)`);
        const nodes = [];
        const visit = (n) => { nodes.push(n); (n.Plans ?? []).forEach(visit); };
        visit(r['QUERY PLAN'][0].Plan);
        return { rows: nodes[0]['Actual Rows'], read: nodes.filter((n) => n['Relation Name'] === 'properties' && n['Actual Loops'] > 0) };
      } finally { await owner.query('DEALLOCATE board_0502'); }
    };
    const none = await plan(150, 200), all = await plan(10, 200);
    assert.equal(none.rows, 0, 'CONTROL: a range no answer reaches found adverts');
    assert.equal(all.rows, 21, 'CONTROL: a range every answer is in did not fill the page');
    assert.ok(none.read.length >= 1 && none.read.every((n) => n['Index Name'] === 'properties_number_street_width'),
      `a range no answer reaches is read through ${none.read.map((n) => n['Index Name'] ?? n['Node Type']).join(', ')}`);
    assert.ok(all.read.every((n) => n['Index Name'] !== 'properties_number_street_width'),
      'a range every answer is in is read through the number index');
  }));

  test('THE MAP reads a range none reaches through the index, and one all reach without it', inSavepoint(async () => {
    // This transaction's own count of scans of the index, which the map's statement adds to when it reads through it.
    const scans = async () => Number((await owner.query(
      "SELECT pg_stat_get_xact_numscans('properties_number_street_width'::regclass) AS n")).rows[0].n);
    const pins = async (lo, hi) => {
      const before = await scans();
      const { rows: [r] } = await owner.query(`SELECT count(*)::int AS n FROM property_map_pins('rent', 'villa', NULL, NULL,
        NULL, NULL, NULL, NULL, ${AREA}, ${AREA}, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 501, NULL, $1::jsonb)`,
      [JSON.stringify([{ key: 'streetWidth', op: 'between', lo, hi }])]);
      return { pins: r.n, scans: (await scans()) - before };
    };
    const none = await pins(150, 200), all = await pins(10, 200);
    assert.equal(none.pins, 0, 'CONTROL: a range no answer reaches found pins');
    assert.equal(all.pins, 501, 'CONTROL: a range every answer is in did not fill the map');
    assert.ok(none.scans >= 1, 'the map did not read a range no answer reaches through the index');
    assert.equal(all.scans, 0, 'the map read a range every answer is in through the index');
  }));
});
