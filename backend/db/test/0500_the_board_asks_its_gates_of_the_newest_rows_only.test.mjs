// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0500_the_board_asks_its_gates_of_the_newest_rows_only.sql`: that property_board_sql writes the
// statement the migration describes (the filters' first 2 x limit adverts in the page's order, materialized; the gates
// asked of them in order; a second arm, every clause as before, over the adverts c did not hold, only when c held
// 2 x limit and the first arm came out short; no outer ORDER BY); that the gates are written only where the two arms
// ask them; and that every page, in each of the four orders, for a guest, an owner, a caller who blocked an advertiser
// and a moderator, is the slice of the one ordered answer it should be when the gates refuse none, some or all of the
// first rows. api/test/property-board-page.db.test.ts holds the second arm to core's listProperties, text for text, and
// the plans; the plans are measured at 74,150 adverts (the migration's header).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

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
const SQL_FN = 'property_board_sql(text, text, text[], integer, integer, integer, numeric, numeric, numeric, numeric, '
  + 'timestamptz, integer, integer, integer, jsonb, text, text, uuid)';
const body = async () => squash((await owner.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [SQL_FN])).rows[0].prosrc);
const GATE = "((p.status = 'approved' AND account_is_live(p.owner_id)) OR p.owner_id = $16 OR $17)";

describe('the statement', () => {
  test('c is the filters alone, in the page\'s order, twice the limit, materialized', async () => {
    assert.ok((await body()).includes(squash(`RETURN $q$WITH c AS MATERIALIZED (
         SELECT p.* FROM properties_live p
          WHERE true$q$ || w || $q$
          ORDER BY $q$ || ord || $q$ LIMIT 2 * $18)
       SELECT * FROM (`)), 'c is not the filters\' first 2 x limit adverts as the migration writes them');
  });

  test('the first arm asks the gates of c\'s rows, in c\'s order', async () => {
    assert.ok((await body()).includes(squash(`SELECT * FROM (
         ($q$ || cols || $q$
            FROM c p
           WHERE ${GATE}$q$ || g || $q$
           ORDER BY $q$ || ord || $q$)
         UNION ALL`)), 'the first arm is not c with the gates, in the page\'s order');
  });

  test('the second arm: only when c held 2 x limit, the adverts c did not hold, every clause as listProperties writes it', async () => {
    assert.ok((await body()).includes(squash(`UNION ALL
         ($q$ || cols || $q$ FROM properties_live p
      WHERE ${GATE}$q$ || a || $q$
             AND (SELECT count(*) FROM c) = 2 * $18
             AND p.id <> ALL (SELECT q.id FROM c q)
           ORDER BY $q$ || ord || $q$)
       ) u
       LIMIT $18$q$;`)), 'the second arm is not 0494\'s statement over what c did not hold, gated on c being full');
  });

  test('NO OUTER ORDER BY, one statement, and the gate in each arm once and never in c', async () => {
    const src = await body();
    // A sort or a merge over the arms would start the second one at once; the arms come out in order without it.
    assert.ok(src.includes(squash(') u LIMIT $18$q$; END')), 'something stands between the arms and the limit');
    assert.equal(src.split('RETURN ').length - 1, 1, 'the board writes more than one statement');
    assert.equal(src.split('WITH c AS').length - 1, 1);
    assert.equal(src.split('account_is_live(p.owner_id)').length - 1, 2, 'the owner\'s gate is not asked once per arm');
    for (const [part, n] of [['|| w ||', 1], ['|| g ||', 1], ['|| a ||', 1]]) {
      assert.equal(src.split(part).length - 1, n, `${part} is not written into the statement once`);
    }
  });

  test('THE GATES ARE WRITTEN INTO g, never into w; a holds the filters and the gates, as 0494 wrote them', async () => {
    const src = await body();
    const parts = [...src.matchAll(/\b([wga]) := \1 \|\| (?:format\()?\$c\$(.*?)\$c\$/g)].map((m) => [m[1], m[2]]);
    assert.ok(parts.filter(([k]) => k === 'w').length >= 20, 'CONTROL: the clauses were not found in the body');
    const gate = /spec_fields|spec_choices_published|account_is_live/;
    assert.deepEqual(parts.filter(([k, s]) => k === 'w' && gate.test(s)), [], 'a gate is in w, so c asks it of every match');
    // The four gates 0490 and 0494 wrote, each after its filter: the type's bounds for rooms, baths, floors; the options.
    assert.deepEqual(parts.filter(([k]) => k === 'g')
      .map(([, s]) => s.match(/^ AND (greatest\(\(SELECT p\.\w+|\(SELECT p\.\w+|spec_choices_published)/)?.[1] ?? s),
      ['greatest((SELECT p.rooms', '(SELECT p.bathrooms', '(SELECT p.floors', 'spec_choices_published']);
    // c's cursor and blocks are the second arm's too: one text, written into both.
    assert.ok(src.includes(squash('w := w || cur; a := a || cur;')), 'the cursor is not in c and the second arm alike');
  });

  test('nobody but the owner may write the statement; the page is still the app role\'s', async () => {
    const { rows: [f] } = await owner.query(`SELECT p.prosecdef, p.provolatile, p.proacl::text[] AS acl,
      pg_get_userbyid(p.proowner) AS owner FROM pg_proc p WHERE p.oid = $1::regprocedure`, [SQL_FN]);
    assert.equal(f.prosecdef, false);
    assert.equal(f.provolatile, 's');
    assert.deepEqual([...f.acl], [`${f.owner}=X/${f.owner}`]);
    await assert.rejects(app.query('SELECT property_board_sql()'), (e) => e.code === '42501');
    assert.equal((await app.query('SELECT count(*) AS n FROM property_board_page(p_limit => 1)')).rows.length, 1);
  });
});

describe('over planted adverts: every page of every order is its slice of the one answer', () => {
  // An area no other fixture uses, passed as the only area on every call, so every row a call sees is planted here and
  // which of them the gates refuse is decided here; one transaction, rolled back. Three to a posting time and eighteen
  // to a price, so a tie runs across c's last row and the id decides it; one in seven unpriced, the price orders' tail.
  // Triple k belongs to `live` when k % 3 = 0, `other` when 1, `mine` (a caller) when 2; floors 2 when k % 3 = 1, else 5
  // (refused when the villa's bound is lowered to 3); gas alone when k % 3 = 2, else gas and an option the call may
  // leave unpublished; and one advert in five water alone, which a gas filter's containment (in c) must leave out.
  const AREA = 43210, TRIPLES = 240, N = 3 * TRIPLES;
  const GAS = 'غاز مركزي', SUN = 'شمسي', OPTS = ['كهرباء', 'ماء', GAS];
  const accounts = {};
  let session = '';

  before(async () => {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    for (const who of ['live', 'other', 'mine', 'blocker', 'moderator']) {
      accounts[who] = (await owner.query(
        "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'مالك', true) RETURNING id", [`own-0500-${who}`])).rows[0].id;
    }
    await owner.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [accounts.blocker, accounts.live]);
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [accounts.moderator]);
    const { rows: [s] } = await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(convert_to(gen_random_uuid()::text, 'UTF8')), now() + interval '1 hour')
      RETURNING id, family_id`, [accounts.moderator]);
    session = s.id;
    await owner.query(`INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at)
      VALUES ($1, $2, $3, now() + interval '1 hour')`, [accounts.moderator, s.id, s.family_id]);
    await owner.query(`
      INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, price, area, specs,
                              ad_license_number, ad_license_expiry, status, reviewed_at, posted_at, expires_at)
      SELECT (ARRAY[$1::uuid, $2::uuid, $3::uuid])[(g / 3) % 3 + 1], 'board-0500-' || g, 'عقار ' || g,
             'villa', 'yearlyRent', 'rent', CASE WHEN g % 7 = 3 THEN NULL ELSE 100000 + (g % 40) * 1000 END, $4,
             jsonb_build_object('floors', CASE WHEN (g / 3) % 3 = 1 THEN 2 ELSE 5 END, 'rooms', 4, 'bathrooms', 2,
                                'utilities', CASE WHEN g % 5 = 4 THEN '["ماء"]'::jsonb
                                                  WHEN (g / 3) % 3 = 2 THEN jsonb_build_array($5::text)
                                                  ELSE jsonb_build_array($5::text, $6::text) END),
             'AD-0500-' || g, '2999-01-01', 'approved', now(),
             date_trunc('minute', now()) + interval '30 days' - (g / 3) * interval '1 minute', now() + interval '60 days'
        FROM generate_series(0, $7 - 1) g`,
    [accounts.live, accounts.other, accounts.mine, AREA, GAS, SUN, N]);
  });
  after(async () => { await owner.query('ROLLBACK'); });

  // Each filter as the board is called with it, and as 0494's statement asks it: its filter (w) and its gate (g).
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
  const and = (...fs) => ({ args: Object.assign({}, ...fs.map((f) => f.args)), spec: fs.flatMap((f) => f.spec),
    w: fs.map((f) => f.w).join(' '), g: fs.map((f) => f.g).join(' ') });
  const FILTERS = {
    'villas for rent': VR,
    'floors >= 2': and(VR, FLOORS),
    'rooms >= 3': and(VR, ROOMS),
    'gas, one option unpublished': and(VR, gas(OPTS)),
    'floors >= 2 and gas, every option published': and(VR, FLOORS, gas([...OPTS, SUN])),
  };
  const ORDERS = {
    newest: ['p.posted_at', 'p.posted_at DESC, p.id DESC'], oldest: ['p.posted_at', 'p.posted_at ASC, p.id ASC'],
    priceAsc: ['p.price', 'p.price ASC NULLS LAST, p.id DESC'], priceDesc: ['p.price', 'p.price DESC NULLS LAST, p.id DESC'],
  };
  const CALLERS = {
    'a guest': () => [null, false, ''],
    'an owner (mine)': () => [accounts.mine, false, ''],
    'a caller who blocked live': () => [accounts.blocker, false, ''],
    'an elevated moderator': () => [accounts.moderator, true, session],
  };
  const suspend = async (...who) => {
    const ids = who.map((w) => accounts[w]);
    await owner.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = ANY($1::uuid[])`, [ids]);
    // Suspending an account also hides its adverts (owner_visible, 0205's sweep), and properties_live reads that flag.
    // Put it back, so only account_is_live stands between these adverts and the board: the gate under test.
    await owner.query('UPDATE properties SET owner_visible = true WHERE owner_id = ANY($1::uuid[])', [ids]);
    const { rows: [r] } = await owner.query(`
      SELECT (SELECT count(*) FROM properties_live WHERE owner_id = ANY($1::uuid[]))::int AS live,
             (SELECT count(*) FILTER (WHERE account_is_live(id)) FROM accounts WHERE id = ANY($1::uuid[]))::int AS gate`, [ids]);
    assert.ok(r.live > 0 && r.gate === 0, 'CONTROL: the suspended owners\' adverts are not live, or their accounts are');
  };
  const floorsBound = (max) => owner.query(
    "UPDATE spec_fields SET max_value = $1 WHERE catalogue = 'property' AND owner_key = 'villa' AND key = 'floors'", [max]);
  const STATES = {
    'nothing refused': async () => {},
    'one owner in three suspended': () => suspend('other'),
    'two owners in three suspended, mine one of them': () => suspend('other', 'mine'),
    'every owner suspended': () => suspend('live', 'other', 'mine'),
    'the villa\'s floors bound lowered to 3': () => floorsBound(3),
    'the villa\'s floors bound lowered to 1': () => floorsBound(1),
  };

  test('THE SECOND ARM NEVER STARTS when the first fills the page: no merge or sort over the arms reaches it', async () => {
    // A guest's first page of planted villas for rent, nothing refused: the first arm gives all 21 from c's first 21.
    const { rows: [{ s }] } = await owner.query(`SELECT property_board_sql(p_offer_group => 'rent', p_type => 'villa',
      p_area_min => ${AREA}, p_area_max => ${AREA}) AS s`);
    await owner.query(`PREPARE board_0500(text, text, text[], integer, integer, integer, numeric, numeric, numeric, numeric,
      timestamptz, integer, integer, text, uuid, uuid, boolean, integer, integer, jsonb) AS ${s}`);
    try {
      const { rows: [r] } = await owner.query(`EXPLAIN (ANALYZE, FORMAT JSON) EXECUTE board_0500('rent', 'villa', NULL,
        NULL, NULL, NULL, NULL, NULL, ${AREA}, ${AREA}, NULL, NULL, NULL, NULL, NULL, NULL, false, 21, NULL, NULL)`);
      const nodes = [];
      // The page's own nodes: a card's correlated sub-selects (its cover image, a type's bounds) are rows' work.
      const visit = (n) => { nodes.push(n); (n.Plans ?? []).filter((x) => x['Parent Relationship'] !== 'SubPlan').forEach(visit); };
      visit(r['QUERY PLAN'][0].Plan);
      assert.equal(nodes[0]['Actual Rows'], 21, 'CONTROL: the page is not full');
      const reads = nodes.filter((n) => n['Relation Name'] === 'properties').map((n) => n['Actual Loops']);
      assert.deepEqual(reads.sort(), [0, 1], `c and the second arm read properties ${JSON.stringify(reads)} times`);
      // Between the limit and the arms stands a plain Append: a merge or a sort there would start both arms at once.
      let top = nodes[0];
      while (top && !/Append|Sort/.test(top['Node Type'])) top = (top.Plans ?? []).find((x) => x['Parent Relationship'] === 'Outer');
      assert.equal(top?.['Node Type'], 'Append', 'the arms are merged or sorted before the limit');
    } finally { await owner.query('DEALLOCATE board_0500'); }
  });

  test('THE SAME PAGES as 0494\'s one statement, slice for slice, over states x filters x callers x orders x limits', async (t) => {
    // 0494's statement without its limit or cursor, written out: the whole answer in the order, and, for every advert
    // the filters let in (what c is cut from), whether the gates pass it.
    const whole = async (f, sort, [me, moderator]) => (await owner.query(`
      SELECT p.id, ${ORDERS[sort][0]}::text AS key,
             (((p.status = 'approved' AND account_is_live(p.owner_id)) OR p.owner_id = $1 OR $2) ${f.g}) IS TRUE AS ok
        FROM properties_live p
       WHERE nullif(p.area, 0) >= ${AREA} AND nullif(p.area, 0) <= ${AREA} ${f.w}
         AND NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = $1 AND bl.blocked_id = p.owner_id)
       ORDER BY ${ORDERS[sort][1]}`, [me, moderator])).rows;
    const page = async (f, sort, limit, cursor) => (await owner.query(`
      SELECT b.id, b.sort_key AS key FROM property_board_page(p_offer_group => $1, p_type => $2, p_area_min => $3,
        p_area_max => $3, p_rooms => $4, p_floors => $5, p_spec => $6::jsonb, p_sort => $7, p_cursor_key => $8,
        p_cursor_id => $9::uuid, p_limit => $10) WITH ORDINALITY AS b ORDER BY b.ordinality`,
    [f.args.p_offer_group ?? null, f.args.p_type ?? null, AREA, f.args.p_rooms ?? null, f.args.p_floors ?? null,
      f.spec.length ? JSON.stringify(f.spec) : null, sort, cursor?.key ?? null, cursor?.id ?? null, limit])).rows;
    const wrong = [];
    const seen = { cases: 0, pages: 0, rows: 0, none: 0, all: 0, second: 0, reads: 0, oldestIsAnAdvert: 0, tieAcross: 0, tail: 0 };
    for (const [sname, set] of Object.entries(STATES)) {
      await owner.query('SAVEPOINT state');
      await set();
      for (const [fname, f] of Object.entries(FILTERS)) {
        for (const [cname, caller] of Object.entries(CALLERS)) {
          const [me, moderator, sess] = caller();
          await owner.query("SELECT set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)",
            [me ?? '', sess]);
          for (const sort of Object.keys(ORDERS)) {
            const all = await whole(f, sort, [me, moderator]);
            const answer = all.filter((x) => x.ok);
            // From the first page, and in a price order from the unpriced tail's first advert too: three pages of
            // twenty do not reach it otherwise.
            const tail = sort.startsWith('price') ? answer.findIndex((x) => x.key === null) : -1;
            const starts = [[null, 0], ...(tail >= 0 ? [[{ key: null, id: answer[tail].id }, tail + 1]] : [])];
            for (const [limit, [start, from0]] of [21, 3, 2].flatMap((l) => starts.map((st) => [l, st]))) {
              seen.cases += 1;
              // Each page from the last one's cursor, as core mints it: the last row it keeps, of limit - 1.
              let cursor = start, at = from0;
              for (let n = 0; n < 3; n += 1) {
                const got = await page(f, sort, limit, cursor);
                const want = answer.slice(at, at + limit).map((x) => ({ id: x.id, key: x.key }));
                seen.pages += 1;
                seen.rows += got.length;
                if (JSON.stringify(got) !== JSON.stringify(want)) {
                  wrong.push(`${sname} / ${fname} / ${cname} / ${sort} / limit ${limit}${start ? ' / from the tail' : ''} / page ${n + 1}: ${want.length} rows, the board ${got.length}`);
                  break;
                }
                // Which path the page took, read off c: the 2 x limit adverts after the cursor that the filters let in.
                const from = cursor === null ? 0 : all.findIndex((x) => x.id === cursor.id) + 1;
                const c = all.slice(from, from + 2 * limit), passed = c.filter((x) => x.ok).length, next = all[from + 2 * limit];
                if (c.length > 0 && passed === c.length) seen.none += 1;
                if (c.length === 2 * limit && passed === 0) seen.all += 1;
                if (c.length === 2 * limit && passed < limit) {
                  seen.second += 1;
                  if (got.length > passed) seen.reads += 1;
                  // c's last row passes: an arm that let it in again would show it twice.
                  if (c.at(-1).ok) seen.oldestIsAnAdvert += 1;
                  // The row after c's last has its key and passes: a keyset on the key alone would skip it.
                  if (next?.ok && next.key === c.at(-1).key) seen.tieAcross += 1;
                }
                if (cursor !== null && cursor.key === null) seen.tail += 1;
                if (got.length < limit) break;
                at += limit - 1;
                cursor = { key: got[limit - 2].key, id: got[limit - 2].id };
              }
            }
          }
        }
      }
      await owner.query('ROLLBACK TO SAVEPOINT state');
    }
    t.diagnostic(JSON.stringify(seen));
    assert.deepEqual(wrong, []);
    // CONTROLS: each path ran, over adverts rather than empty pages.
    assert.ok(seen.cases >= 1400 && seen.rows >= 20000, JSON.stringify(seen));
    assert.ok(seen.none >= 200 && seen.all >= 100, `the gates did not refuse none and all often enough: ${JSON.stringify(seen)}`);
    assert.ok(seen.second >= 300 && seen.reads >= 200, `the second arm did not read on often enough: ${JSON.stringify(seen)}`);
    assert.ok(seen.oldestIsAnAdvert >= 20 && seen.tieAcross >= 5, `c's last row and its tie were not tested: ${JSON.stringify(seen)}`);
    assert.ok(seen.tail >= 20, `no page started in the unpriced tail: ${JSON.stringify(seen)}`);
  });
});
