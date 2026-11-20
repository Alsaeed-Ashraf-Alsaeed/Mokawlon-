// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0496_the_map_asks_its_gates_of_the_newest_rows_only.sql`: that property_map_pins writes the
// statement the migration describes (the filters' newest 2 x limit rows, materialized; the gates asked of them in order;
// a second arm that reads on after them only when there were 2 x limit of them and the first arm came out short; no
// outer ORDER BY); that the gates are written only where the two arms ask them; and that the pins are the ones 0495's
// statement finds, in its order, when the gates refuse none, some or all of the newest rows. The plans are measured at
// 74,150 adverts (the migration's header): a plan read off a test database's few rows says nothing either way.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const PHONES = ['+966590049601', '+966590049602'];  // declared in backend/etl/fixtures/known-numbers.txt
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
// A pin's columns, as 0480 wrote them.
const COLS = `p.id, p.slug, p.location[0], p.location[1], p.title, p.price, p.price_negotiable, p.property_type,
  p.offer_type, p.offer_group, p.city_id, p.district_id, p.district_raw,
  (SELECT i.url FROM property_images i WHERE i.property_id = p.id ORDER BY i.ordinal LIMIT 1)`;

describe('the statement', () => {
  test('c is the filters alone, newest first, twice the limit, materialized', async () => {
    assert.ok((await body()).includes(squash(`RETURN QUERY EXECUTE
        $q$WITH c AS MATERIALIZED (
             SELECT p.* FROM properties_live p
              WHERE p.location IS NOT NULL$q$ || w || $q$
              ORDER BY p.posted_at DESC, p.id DESC LIMIT 2 * $18)
           SELECT * FROM (`)), 'c is not the filters\' newest 2 x limit rows as the migration writes them');
  });

  test('the first arm asks the gates of c\'s rows, in c\'s order', async () => {
    assert.ok((await body()).includes(squash(`SELECT * FROM (
             (SELECT ${COLS}
                FROM c p
               WHERE account_is_live(p.owner_id)$q$ || g || $q$
              ORDER BY p.posted_at DESC, p.id DESC)
             UNION ALL`)), 'the first arm is not c with the gates, newest first');
  });

  test('the second arm: only when c held 2 x limit rows, after c\'s oldest, the filters and the gates again', async () => {
    assert.ok((await body()).includes(squash(`UNION ALL
             (SELECT ${COLS}
                FROM properties_live p
               WHERE p.location IS NOT NULL AND account_is_live(p.owner_id)$q$ || w || g || $q$
                 AND (SELECT count(*) FROM c) = 2 * $18
                 AND (p.posted_at, p.id) < (SELECT q.posted_at, q.id FROM c q ORDER BY q.posted_at, q.id LIMIT 1)
               ORDER BY p.posted_at DESC, p.id DESC)
           ) u`)), 'the second arm does not read on after c\'s oldest row, gated on c being full');
  });

  test('NO OUTER ORDER BY: the limit follows the two arms directly, and there is one statement', async () => {
    const src = await body();
    // A sort or a merge over the arms would start the second one at once; the arms come out in order without it.
    assert.ok(src.includes(squash(') u LIMIT $18$q$ USING p_offer_group,')), 'something stands between the arms and the limit');
    assert.equal(src.split('RETURN QUERY').length - 1, 1, 'the map runs more than one statement');
    assert.equal(src.split('WITH c AS').length - 1, 1);
  });

  test('THE GATES ARE WRITTEN INTO g, never into w, and each arm asks them once', async () => {
    const src = await body();
    const parts = [...src.matchAll(/\b([wg]) := \1 \|\| (?:format\()?\$c\$(.*?)\$c\$/g)].map((m) => [m[1], m[2]]);
    assert.ok(parts.filter(([k]) => k === 'w').length >= 20, 'CONTROL: the clauses were not found in the body');
    const gate = /spec_fields|spec_choices_published|account_is_live/;
    assert.deepEqual(parts.filter(([k, s]) => k === 'w' && gate.test(s)), [], 'a gate is in w, so c asks it of every match');
    // The four gates 0490 and 0494 wrote, each after its filter: the type's bounds for rooms, baths, floors; the options.
    assert.deepEqual(parts.filter(([k]) => k === 'g')
      .map(([, s]) => s.match(/^ AND (greatest\(\(SELECT p\.\w+|\(SELECT p\.\w+|spec_choices_published)/)?.[1] ?? s),
      ['greatest((SELECT p.rooms', '(SELECT p.bathrooms', '(SELECT p.floors', 'spec_choices_published']);
    // The owner's gate and g: once in each arm, never in c.
    assert.equal(src.split('account_is_live(p.owner_id)').length - 1, 2, 'the owner\'s gate is not asked once per arm');
    assert.equal(src.split('|| g ||').length - 1, 2, 'g is not asked once per arm');
  });

  test('only the app role may call it, as the owner, with a fixed path: the grant written again after the replace', async () => {
    const { rows: [f] } = await owner.query(`
      SELECT p.prosecdef, p.provolatile, p.proconfig, p.proacl::text[] AS acl, pg_get_userbyid(p.proowner) AS owner
        FROM pg_proc p WHERE p.oid = $1::regprocedure`, [MAP]);
    assert.equal(f.prosecdef, true);
    assert.equal(f.provolatile, 's');
    assert.deepEqual([...f.proconfig].sort(), ['jit=off', 'search_path=public']);
    assert.deepEqual([...f.acl].sort(), [`${f.owner}=X/${f.owner}`, `mokawlon_app=X/${f.owner}`].sort());
    assert.equal((await app.query('SELECT count(*) AS n FROM property_map_pins(p_limit => 1)')).rows.length, 1);
  });
});

describe('over planted pins: the gates refuse none, some or all of the newest rows', () => {
  // A corner of the Kingdom no other fixture uses, W to a row; every pin in one transaction, rolled back. Each is posted
  // in the future, so it is newer than any advert another test left: a filter's newest 2 x limit rows are planted ones,
  // and which of them the gates refuse is decided here. Three to a posting time, so a tie runs across c's last row and
  // the id decides it. Triple k: the live owner's when k % 3 = 0 (the other owner is suspended in two states); floors 2
  // when k % 3 = 1, else 5 (refused when the villa's bound is lowered to 3); gas alone when k % 3 = 2, else gas and an
  // option the call may leave unpublished.
  const X0 = 36.25, Y0 = 31.25, DX = 0.004, W = 60, TRIPLES = 470, N = 3 * TRIPLES;
  const GAS = 'غاز مركزي', SUN = 'شمسي', OPTS = ['كهرباء', 'ماء', GAS];
  const accounts = {};

  before(async () => {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    for (const [i, who] of ['live', 'other'].entries()) {
      accounts[who] = (await owner.query("INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مالك', $2) RETURNING id",
        [PHONES[i], `own-0496-${who}`])).rows[0].id;
    }
    const city = (await owner.query("SELECT id FROM cities WHERE name_ar = 'الرياض'")).rows[0].id;
    await owner.query(`
      INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, area, specs,
                              ad_license_number, ad_license_expiry, status, reviewed_at, posted_at, expires_at, location)
      SELECT CASE WHEN (g / 3) % 3 = 0 THEN $1::uuid ELSE $2::uuid END, 'map-0496-' || g, 'عقار ' || g,
             'villa', 'yearlyRent', 'rent', $3, 500000, 300,
             jsonb_build_object('floors', CASE WHEN (g / 3) % 3 = 1 THEN 2 ELSE 5 END, 'rooms', 4, 'bathrooms', 2,
                                'streetWidth', 20,
                                'utilities', CASE WHEN (g / 3) % 3 = 2 THEN jsonb_build_array($4::text)
                                                  ELSE jsonb_build_array($4::text, $5::text) END),
             'AD-0496-' || g, '2999-01-01', 'approved', now(),
             date_trunc('minute', now()) + interval '30 days' - (g / 3) * interval '1 minute',
             now() + interval '60 days',
             point($6::float8 + (g % $8::int) * $7::float8, $9::float8 + (g / $8::int) * $7::float8)
        FROM generate_series(0, $10 - 1) g`,
    [accounts.live, accounts.other, city, GAS, SUN, X0, DX, W, Y0, N]);
  });
  after(async () => { await owner.query('ROLLBACK'); });

  // Each filter as the map is called with it, and as 0495's statement wrote it: its filter (w) and its gate (g).
  const VR = { args: { p_offer_group: 'rent', p_type: 'villa' }, spec: [], w: "AND p.offer_group = 'rent' AND p.property_type = 'villa'", g: '' };
  const bound = (col, key) => `EXISTS (SELECT 1 FROM spec_fields f WHERE f.catalogue = 'property'
    AND f.owner_key = p.property_type AND f.key = ${key}
    AND (f.min_value IS NULL OR p.${col} >= f.min_value) AND (f.max_value IS NULL OR p.${col} <= f.max_value))`;
  const FLOORS = { args: { p_floors: 2 }, spec: [], w: 'AND p.floors >= 2', g: `AND ${bound('floors', "'floors'")}` };
  const ROOMS = { args: { p_rooms: 3 }, spec: [], w: 'AND greatest(p.rooms, p.bedrooms) >= 3',
    g: `AND greatest(CASE WHEN ${bound('rooms', "CASE p.property_type WHEN 'hotel' THEN 'roomsCount' ELSE 'rooms' END")} THEN p.rooms END,
                     CASE WHEN ${bound('bedrooms', "'bedrooms'")} THEN p.bedrooms END) >= 3` };
  const gas = (options) => ({ args: {}, spec: [{ key: 'utilities', op: 'choices', values: [GAS], options }],
    w: `AND p.specs -> 'utilities' @> '["${GAS}"]'::jsonb`,
    g: `AND spec_choices_published(p.specs -> 'utilities', ARRAY[${options.map((o) => `'${o}'`).join(', ')}]::text[])` });
  const street = (lo, hi) => ({ args: {}, spec: [{ key: 'streetWidth', op: 'between', lo, hi }],
    w: `AND spec_number(p.specs -> 'streetWidth') BETWEEN ${lo} AND ${hi}`, g: '' });
  const and = (...fs) => ({ args: Object.assign({}, ...fs.map((f) => f.args)), spec: fs.flatMap((f) => f.spec),
    w: fs.map((f) => f.w).join(' '), g: fs.map((f) => f.g).join(' ') });
  const FILTERS = {
    'every pin': { args: {}, spec: [], w: '', g: '' },
    'villas for rent': VR,
    'floors >= 2': and(VR, FLOORS),
    'gas, every option published': and(VR, gas([...OPTS, SUN])),
    'gas, one option unpublished': and(VR, gas(OPTS)),
    'gas, none of its options published': and(VR, gas(['كهرباء'])),
    'rooms >= 3': and(VR, ROOMS),
    'floors >= 2 and gas, one unpublished': and(VR, FLOORS, gas(OPTS)),
    'a street 10 to 30 wide': and(VR, street(10, 30)),
    'a street nobody\'s answer is in': and(VR, street(900, 999)),
  };
  const rows = Math.ceil(N / W);
  const BOXES = {
    none: null,
    grid: [X0 - DX / 4, Y0 - DX / 4, X0 + (W - 1) * DX + DX / 4, Y0 + (rows - 1) * DX + DX / 4],
    'a few pins': [X0 + 10 * DX - DX / 4, Y0 + 5 * DX - DX / 4, X0 + 15 * DX + DX / 4, Y0 + 7 * DX + DX / 4],
  };
  const suspend = async (...who) => {
    const ids = who.map((w) => accounts[w]);
    await owner.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = ANY($1::uuid[])`, [ids]);
    // Suspending an account also hides its adverts (owner_visible, 0205's sweep), and properties_live reads that flag.
    // Put it back, so only account_is_live stands between these adverts and the map: the gate under test.
    await owner.query('UPDATE properties SET owner_visible = true WHERE owner_id = ANY($1::uuid[])', [ids]);
    const { rows: [r] } = await owner.query(`
      SELECT (SELECT count(*) FROM properties_live WHERE owner_id = ANY($1::uuid[]))::int AS live,
             (SELECT count(*) FILTER (WHERE account_is_live(id)) FROM accounts WHERE id = ANY($1::uuid[]))::int AS gate`, [ids]);
    assert.ok(r.live > 0 && r.gate === 0, 'CONTROL: the suspended owners\' adverts are not live, or their accounts are');
  };
  const floorsBound = (max) => owner.query(
    "UPDATE spec_fields SET max_value = $1 WHERE catalogue = 'property' AND owner_key = 'villa' AND key = 'floors'", [max]);
  const STATES = {
    'nothing refused': { boxes: ['none', 'grid', 'a few pins'], set: async () => {} },
    'the villa\'s floors bound lowered to 3': { boxes: ['none', 'grid'], set: () => floorsBound(3) },
    'the villa\'s floors bound lowered to 1': { boxes: ['none'], set: () => floorsBound(1) },
    'the owner of two triples in three suspended': { boxes: ['none', 'grid', 'a few pins'], set: () => suspend('other') },
    'both owners suspended': { boxes: ['none'], set: () => suspend('live', 'other') },
  };

  test('THE SAME PINS as 0495\'s statement, in its order, over states x filters x viewports x limits', async (t) => {
    // 0495's statement, written out: the gates and the filters together, newest first, the id deciding a tie.
    const want = async (box, f, limit) => {
      const where = `p.location IS NOT NULL ${box ? 'AND p.location <@ box(point($1, $2), point($3, $4))' : ''} ${f.w}`;
      const answer = (await owner.query(`SELECT p.id FROM properties_live p
         WHERE ${where} AND account_is_live(p.owner_id) ${f.g} ORDER BY p.posted_at DESC, p.id DESC LIMIT ${limit}`,
      box ?? [])).rows.map((x) => x.id);
      // What 0496's c holds (the filters alone) and the row after it, each with whether the gates pass it.
      const c = (await owner.query(`SELECT p.id, p.posted_at, (account_is_live(p.owner_id) ${f.g}) IS TRUE AS ok
          FROM properties_live p WHERE ${where} ORDER BY p.posted_at DESC, p.id DESC LIMIT ${2 * limit + 1}`, box ?? [])).rows;
      return { answer, c };
    };
    const got = async (box, f, limit) => (await owner.query(`
      SELECT id FROM property_map_pins(p_offer_group => $1, p_type => $2, p_rooms => $3, p_floors => $4, p_west => $5,
                                       p_south => $6, p_east => $7, p_north => $8, p_limit => $9, p_spec => $10::jsonb)`,
    [f.args.p_offer_group ?? null, f.args.p_type ?? null, f.args.p_rooms ?? null, f.args.p_floors ?? null,
      ...(box ?? [null, null, null, null]), limit, f.spec.length ? JSON.stringify(f.spec) : null])).rows.map((x) => x.id);
    const wrong = [];
    const seen = { cases: 0, pins: 0, none: 0, all: 0, second: 0, reads: 0, oldestIsAPin: 0, tieAcross: 0 };
    for (const [sname, s] of Object.entries(STATES)) {
      await owner.query('SAVEPOINT state');
      await s.set();
      for (const bname of s.boxes) {
        for (const [fname, f] of Object.entries(FILTERS)) {
          for (const limit of [501, 50, 2, 1]) {
            const [{ answer, c }, pins] = [await want(BOXES[bname], f, limit), await got(BOXES[bname], f, limit)];
            seen.cases += 1;
            seen.pins += answer.length;
            if (JSON.stringify(pins) !== JSON.stringify(answer)) {
              wrong.push(`${sname} / ${bname} / ${fname} / limit ${limit}: 0495 ${answer.length}, the map ${pins.length}`);
            }
            // Which path the answer took, read off c: every row of it a pin; none; or too few, so the second arm read on.
            const inC = c.slice(0, 2 * limit), passed = inC.filter((x) => x.ok).length, next = c[2 * limit];
            if (inC.length > 0 && passed === inC.length) seen.none += 1;
            if (inC.length === 2 * limit && passed === 0) seen.all += 1;
            if (inC.length === 2 * limit && passed < limit) {
              seen.second += 1;
              if (answer.length > passed) seen.reads += 1;
              // c's oldest row is a pin: a keyset that let it in again would show it twice.
              if (inC.at(-1).ok) seen.oldestIsAPin += 1;
              // The row after c's oldest has its time and is a pin: a keyset on the time alone would skip it.
              if (next?.ok && +next.posted_at === +inC.at(-1).posted_at) seen.tieAcross += 1;
            }
          }
        }
      }
      await owner.query('ROLLBACK TO SAVEPOINT state');
    }
    t.diagnostic(JSON.stringify(seen));
    assert.deepEqual(wrong, []);
    // CONTROLS: each path ran, over pins rather than empty answers.
    assert.ok(seen.cases >= 300 && seen.pins >= 20000, JSON.stringify(seen));
    assert.ok(seen.none >= 50 && seen.all >= 10, `the gates did not refuse none and all often enough: ${JSON.stringify(seen)}`);
    assert.ok(seen.second >= 30 && seen.reads >= 20, `the second arm did not read on often enough: ${JSON.stringify(seen)}`);
    assert.ok(seen.oldestIsAPin >= 2 && seen.tieAcross >= 1, `c's last row and its tie were not tested: ${JSON.stringify(seen)}`);
  });
});
