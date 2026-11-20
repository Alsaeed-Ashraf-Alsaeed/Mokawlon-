// منصة مقاولون — 0493: G1 through property_board_page is G1 under row security, page for page, planned with the statistics.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Each claim is held against `listProperties`: the statement row security plans today, which the website still
// sends. None is held against a copy of it written here.
//   1. THE STATEMENT is listProperties' own, text for text, the gate aside: for every filter, order and cursor. Since
//      0500 that is its second arm, and c and the first arm split the second arm's clauses between them: every filter
//      in c, every gate (the type's declared bounds, a multiChoice's published options) in the first arm.
//   2. THE GATE is the two policies' arms. They are pinned to pg_policy, and the pages are walked for a guest, a
//      signed-in stranger, an owner whose account is suspended, an elevated moderator and a caller who blocked an
//      advertiser, every order, every page.
//   3. THE PLAN reads the board's indexes in order, c and the second arm alike, and sorts nothing. A price bound against
//      its own order is an index condition here and a filter under row security, which is what the function is for. The
//      second arm's read never starts when c was not full. Which rows each arm gives, as the gates refuse none, some or
//      all of the first ones: db/test/0500_the_board_asks_its_gates_of_the_newest_rows_only.test.mjs.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  listProperties, propertyBoardPage, decodeCursor, SORTS, type Sort, type PropertyQuery, type SpecFilter,
} from '../../core/src/properties.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, own: pg.Client | null = null, why = '';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    own = new pg.Client({ connectionString: CONN });
    await own.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null; why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  // WHO IS CONNECTED IS PART OF THE CLAIM: the walks certify the app role's read, the plans the owner's.
  assert.equal((await pool.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await own.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_owner');
});
after(async () => { await pool?.end(); await own?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — 0493 is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.PoolClient | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});
const flat = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
const GATE = "((p.status = 'approved' AND account_is_live(p.owner_id)) OR p.owner_id = $16 OR $17)";

/** The function's arguments, by name, from a query as core holds it — the same mapping `propertyBoardPage` binds. */
function argsFor(q: PropertyQuery, cursor: { key: string | null; id: string } | null): [string, unknown][] {
  return [
    ['p_offer_group => $1::text', q.offerGroup ?? null], ['p_type => $2::text', q.type ?? null],
    ['p_types => $3::text[]', q.types === undefined ? null : [...q.types]], ['p_city => $4::integer', q.city ?? null],
    ['p_region => $5::integer', q.region ?? null], ['p_district => $6::integer', q.district ?? null],
    ['p_price_min => $7::numeric', q.priceMin ?? null], ['p_price_max => $8::numeric', q.priceMax ?? null],
    ['p_area_min => $9::numeric', q.areaMin ?? null], ['p_area_max => $10::numeric', q.areaMax ?? null],
    ['p_posted_after => $11::timestamptz', q.postedAfter ?? null], ['p_rooms => $12::integer', q.rooms ?? null],
    ['p_baths => $13::integer', q.baths ?? null], ['p_floors => $14::integer', q.floors ?? null],
    ['p_spec => $15::jsonb', q.specFilters === undefined || q.specFilters.length === 0 ? null : JSON.stringify(q.specFilters)],
    ['p_sort => $16::text', q.sort ?? 'newest'], ['p_cursor_key => $17::text', cursor?.key ?? null],
    ['p_cursor_id => $18::uuid', cursor?.id ?? null],
  ];
}
/** property_board_sql's statement for a query, read as the owner (nobody else may call it). */
async function statementFor(q: PropertyQuery): Promise<string> {
  const cursor = q.cursor === undefined ? null : decodeCursor(q.cursor, q.sort ?? 'newest');
  const args = argsFor(q, cursor);
  const { rows: [r] } = await own!.query(`SELECT property_board_sql(${args.map(([a]) => a).join(', ')}) AS s`,
    args.map(([, v]) => v));
  return String(r.s);
}
/** listProperties' statement and values for a query, without running it. */
async function g1(q: PropertyQuery): Promise<{ sql: string; params: unknown[] }> {
  let sql = '', params: unknown[] = [];
  await listProperties({ query: async (t, v) => { sql = t; params = [...(v ?? [])]; return { rows: [] }; } }, q);
  return { sql, params };
}

describe("0493's statement is listProperties' own, the gate aside", () => {
  // Every value a sentinel of its own, so each of listProperties' parameters says which argument binds it there.
  const DATE_KEY = '2026-01-02 03:04:05.123456+00', PRICE_KEY = '90011.00';
  const CURSOR_ID = '01890a5d-ac96-774b-bcce-0493000c0001';
  const LIMIT = 7;
  // Filter i of $20: a field as text, a list as a text[] (a sub-select), or a field as it is, JSON (0494's options).
  const at = (i: number, field: string, as: 'text' | 'list' | 'json' = 'text') => as === 'text'
    ? `($20 -> ${i} ->> '${field}')` : as === 'json' ? `($20 -> ${i} -> '${field}')`
      : `ARRAY(SELECT jsonb_array_elements_text($20 -> ${i} -> '${field}'))`;
  const SLOT = new Map<unknown, string>([
    ['SENT_OG', '$1'], ['SENT_TY', '$2'], ['SENT_TS', '$3'], [90001, '$4'], [90002, '$5'], [90003, '$6'],
    [90004, '$7'], [90005, '$8'], [90006, '$9'], [90007, '$10'], ['2001-02-03T04:05:06.000Z', '$11'], [90008, '$12'],
    [90009, '$13'], [90010, '$19'],
    // A choice's and a multiChoice's options go as one JSON list (0494): the definer reads the list as it came.
    ['SK0', at(0, 'key')], [JSON.stringify(['SV0']), at(0, 'values', 'json')], ['SK1', at(1, 'key')],
    [JSON.stringify(['SV1']), at(1, 'values', 'json')], ['SO1', at(1, 'options', 'list')], ['SK2', at(2, 'key')],
    ['SK3', at(3, 'key')], [91001, at(3, 'lo')], [91002, at(3, 'hi')],
    [DATE_KEY, '$14'], [PRICE_KEY, '$14'], [CURSOR_ID, '$15'], [LIMIT + 1, '$18'],
  ]);
  const SPEC: SpecFilter[] = [
    { key: 'SK0', op: 'choice', values: ['SV0'] }, { key: 'SK1', op: 'choices', values: ['SV1'], options: ['SO1'] },
    { key: 'SK2', op: 'yes' }, { key: 'SK3', op: 'between', lo: 91001, hi: 91002 },
  ];
  const EVERY: PropertyQuery = {
    offerGroup: 'SENT_OG', type: 'SENT_TY', types: ['SENT_TS'], city: 90001, region: 90002, district: 90003,
    priceMin: 90004, priceMax: 90005, areaMin: 90006, areaMax: 90007, postedAfter: '2001-02-03T04:05:06.000Z',
    rooms: 90008, baths: 90009, floors: 90010, specFilters: SPEC,
  };
  const QUERIES: [string, PropertyQuery][] = [
    ['nothing', {}],
    ...(Object.keys(EVERY) as (keyof PropertyQuery)[]).map((k): [string, PropertyQuery] => [k, { [k]: EVERY[k] } as PropertyQuery]),
    ['an empty group of types', { types: [] }],
    ['every filter at once', EVERY],
  ];
  const CURSORS = (sort: Sort): [string, string | undefined][] => sort === 'newest' || sort === 'oldest'
    ? [['first page', undefined], ['a page after a cursor', encodeCursor(sort, DATE_KEY, CURSOR_ID)]]
    : [['first page', undefined], ['a page after a cursor', encodeCursor(sort, PRICE_KEY, CURSOR_ID)],
       ['a page in the unpriced tail', encodeCursor(sort, null, CURSOR_ID)]];

  // 0500: the statement is c (the filters' first 2 x limit adverts), the first arm (the gates asked of c's rows) and the
  // second (0494's one statement over the adverts c did not hold). Each part found by its fixed text, flattened.
  const C_HEAD = flat(`WITH c AS MATERIALIZED (
         SELECT p.* FROM properties_live p
          WHERE true`);
  const MID = ' LIMIT 2 * $18) SELECT * FROM ( (', UNION = ') UNION ALL (', TAIL = ') ) u LIMIT $18';
  const AFTER_C = ' AND (SELECT count(*) FROM c) = 2 * $18 AND p.id <> ALL (SELECT q.id FROM c q)';
  /** A statement's three parts: c's filters and order; the first arm's columns, gates and order; the second arm's. */
  function parts(s: string, where: string) {
    assert.ok(s.startsWith(C_HEAD) && s.endsWith(TAIL) && s.split(MID).length === 2 && s.split(UNION).length === 2,
      `${where}: the statement is not c and two arms:\n${s}`);
    const c = s.slice(C_HEAD.length, s.indexOf(MID));
    const [arm1, arm2] = s.slice(s.indexOf(MID) + MID.length, s.length - TAIL.length).split(UNION);
    const cut = (arm: string, from: string) => {
      const i = arm.indexOf(` FROM ${from} p WHERE ${GATE}`), j = arm.lastIndexOf(' ORDER BY ');
      assert.ok(i > 0 && j > i, `${where}: an arm is not the card's columns from ${from}, the gate, then the order:\n${arm}`);
      return { cols: arm.slice(0, i), where: arm.slice(i + ` FROM ${from} p WHERE ${GATE}`.length, j), ord: arm.slice(j + 10) };
    };
    return { w: c.slice(0, c.lastIndexOf(' ORDER BY ')), ord: c.slice(c.lastIndexOf(' ORDER BY ') + 10), arm1: cut(arm1, 'c'),
      arm2: cut(arm2, 'properties_live'), second: arm2 };
  }
  /** A WHERE's conjuncts: split where an AND stands at the top (a BETWEEN's own aside, and none inside a quote), and
   *  inside a bracketed conjunction with no OR at its top; each without the brackets that wrap all of it. */
  function conjuncts(s: string): string[] {
    if (s === '') return [];
    const top = (x: string) => {
      const out: string[] = [];
      let depth = 0, from = 0, quoted = false, between = false;
      for (let i = 0; i < x.length; i++) {
        const ch = x[i];
        if (ch === "'") quoted = !quoted;
        if (quoted) continue;
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        else if (depth === 0 && x.startsWith(' BETWEEN ', i)) between = true;
        else if (depth === 0 && x.startsWith(' AND ', i)) {
          if (between) between = false;
          else { out.push(x.slice(from, i)); from = i + 5; }
        }
      }
      out.push(x.slice(from));
      return out;
    };
    const unwrap = (x: string): string | null => {
      if (!x.startsWith('(') || !x.endsWith(')')) return null;
      let depth = 0, quoted = false;
      for (let i = 0; i < x.length; i++) {
        if (x[i] === "'") quoted = !quoted;
        if (quoted) continue;
        if (x[i] === '(') depth++;
        else if (x[i] === ')' && --depth === 0) return i === x.length - 1 ? x.slice(1, -1) : null;
      }
      return null;
    };
    const orAtTop = (x: string) => top(x.replace(/ OR /g, ' AND ')).length > top(x).length;
    const bare = (x: string): string => { const inner = unwrap(x); return inner === null ? x : bare(inner); };
    return top(s.startsWith(' AND ') ? s.slice(5) : s).flatMap((x) => {
      const inner = bare(x);
      return top(inner).length > 1 && !orAtTop(inner) ? conjuncts(inner) : [inner];
    });
  }
  const isGate = (x: string) => /spec_fields|spec_choices_published/.test(x);

  test('for every filter, every order and every cursor: the second arm is the same text, with the gate in front of it', async (t) => {
    if (needDb(t)) return;
    let compared = 0;
    for (const [label, q0] of QUERIES) {
      for (const sort of SORTS) {
        for (const [where, cursor] of CURSORS(sort)) {
          const q: PropertyQuery = { ...q0, sort, cursor, limit: LIMIT };
          const { sql, params } = await g1(q);
          const expected = flat(sql.replace(/\$(\d+)/g, (_m, n: string) => {
            const v = params[Number(n) - 1];
            const slot = SLOT.get(Array.isArray(v) ? v[0] : v);
            if (slot === undefined) throw new Error(`${label}, ${sort}, ${where}: listProperties bound ${String(v)}, which no argument binds`);
            return slot;
          }).replace(/app_account_id\(\)/g, '$16'));
          const { second } = parts(flat(await statementFor(q)), `${label}, ${sort}, ${where}`);
          // 0494's statement: the two conjuncts that start the second arm after c taken out, the page's limit put back.
          assert.equal(second.split(AFTER_C).length, 2, `${label}, ${sort}, ${where}: the second arm is not gated on c:\n${second}`);
          const got = `${second.replace(AFTER_C, '')} LIMIT $18`;
          assert.equal(got.split(`WHERE ${GATE} AND `).length, 2, `${label}, ${sort}, ${where}: the gate is not where it belongs:\n${got}`);
          assert.equal(got.replace(`WHERE ${GATE} AND `, 'WHERE '), expected,
            `${label}, ${sort}, ${where}: the second arm is another statement than listProperties`);
          compared++;
        }
      }
    }
    // 18 queries, 4 orders, 2 or 3 cursors each.
    assert.equal(compared, QUERIES.length * 10);
  });

  test('0500: c reads every filter but the gates, the first arm asks the gates of c, and both read in the page\'s order', async (t) => {
    if (needDb(t)) return;
    let gates = 0;
    for (const [label, q0] of QUERIES) {
      for (const sort of SORTS) {
        for (const [where, cursor] of CURSORS(sort)) {
          const at = `${label}, ${sort}, ${where}`;
          const s = parts(flat(await statementFor({ ...q0, sort, cursor, limit: LIMIT })), at);
          assert.equal(s.arm2.where.split(AFTER_C).length, 2, `${at}: the second arm is not gated on c`);
          const every = conjuncts(s.arm2.where.replace(AFTER_C, ''));
          assert.ok(every.length >= 1 && every.every((x) => x.length > 0), `${at}: CONTROL: no clauses read off the second arm`);
          // The gates are the type's declared bounds and a multiChoice's published options (the owner's is in GATE).
          assert.deepEqual(conjuncts(s.w), every.filter((x) => !isGate(x)), `${at}: c does not read every filter, or reads a gate`);
          assert.deepEqual(conjuncts(s.arm1.where), every.filter(isGate), `${at}: the first arm does not ask exactly the gates`);
          assert.equal(s.arm1.cols, s.arm2.cols, `${at}: the two arms give different columns`);
          assert.deepEqual([s.ord, s.arm1.ord], [s.arm2.ord, s.arm2.ord], `${at}: c and the arms are not in one order`);
          gates += every.filter(isGate).length;
        }
      }
    }
    // CONTROL: rooms, baths, floors and the multiChoice each bring their gate, in every order and cursor.
    assert.ok(gates >= 4 * 10 * 2, `the gates were not found in the second arm (${gates})`);
  });

  test('the gate is the two policies on properties, arm for arm, and nothing else may read the table', async (t) => {
    if (needDb(t)) return;
    // A policy changed or added here changes what row security shows on G1, and property_board_sql does not follow by
    // itself: replace its gate to match, then this list.
    const { rows } = await own!.query(
      `SELECT polname, polcmd, polpermissive, polroles::regrole[]::text[] AS roles, pg_get_expr(polqual, polrelid) AS qual
         FROM pg_policy WHERE polrelid = 'properties'::regclass ORDER BY polname`);
    assert.deepEqual(rows.map((r) => [r.polname, r.polcmd, r.polpermissive, [...r.roles].sort(), r.qual]), [
      ['properties_board', 'r', true, ['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker'],
       "(((status = 'approved'::moderation_status) AND account_is_live(owner_id)) OR (owner_id = app_account_id()) OR app_is_moderator())"],
      ['properties_own', '*', true, ['mokawlon_app'], '(owner_id = app_account_id())'],
    ]);
    // Read as the owner WITHOUT row security: forcing it on the owner would put the policies back under the function.
    const { rows: [rel] } = await own!.query(
      `SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid = 'properties'::regclass`);
    assert.deepEqual([rel.relrowsecurity, rel.relforcerowsecurity], [true, false]);
  });

  test('and the page function binds the values where the statement reads them, the caller read once', async (t) => {
    if (needDb(t)) return;
    // The plans below bind the same twenty in this order; a reordered USING would plan one statement and run another.
    const { rows: [f] } = await own!.query(
      `SELECT prosrc FROM pg_proc WHERE proname = 'property_board_page' AND pronamespace = 'public'::regnamespace`);
    assert.ok(flat(String(f.prosrc)).includes(flat(`RETURN QUERY EXECUTE property_board_sql(p_offer_group, p_type,
      p_types, p_city, p_region, p_district, p_price_min, p_price_max, p_area_min, p_area_max, p_posted_after, p_rooms,
      p_baths, p_floors, p_spec, p_sort, p_cursor_key, p_cursor_id)
      USING p_offer_group, p_type, p_types, p_city, p_region, p_district, p_price_min, p_price_max,
        p_area_min, p_area_max, p_posted_after, p_rooms, p_baths, p_cursor_key, p_cursor_id,
        app_account_id(), app_is_moderator(), p_limit, p_floors, p_spec;`)), String(f.prosrc));
  });
});

describe('0493 gives each caller the page row security gives them', () => {
  const TAG = `g1d-${process.pid}-`;
  // Every advert of this file has an area in this band, and no other file's does: the walks read only these.
  const BAND = { areaMin: 77700, areaMax: 77800 };
  const accounts: Record<string, string> = {};
  const names: Record<string, string> = {};
  let session = '';
  const inEtl = async <T>(work: () => Promise<T>): Promise<T> => {
    await own!.query('BEGIN');
    try {
      await own!.query("SELECT set_config('app.role','etl',true)");
      const out = await work();
      await own!.query('COMMIT');
      return out;
    } catch (e) { await own!.query('ROLLBACK'); throw e; }
  };
  // By the prefix, not this run's pid: a run that died before its `after` leaves its rows for the next one.
  const cleanup = () => inEtl(async () => {
    const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE 'g1d-%'`;
    await own!.query(`DELETE FROM moderator_elevations WHERE account_id IN (${mine})`);
    await own!.query(`DELETE FROM moderators WHERE account_id IN (${mine})`);
    await own!.query(`DELETE FROM sessions WHERE account_id IN (${mine})`);
    await own!.query(`DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`);
    await own!.query(`DELETE FROM property_images WHERE property_id IN (SELECT id FROM properties WHERE owner_id IN (${mine}))`);
    await own!.query(`DELETE FROM properties WHERE owner_id IN (${mine})`);
    await own!.query(`DELETE FROM accounts WHERE legacy_phone LIKE 'g1d-%'`);
  });

  before(async () => {
    if (!CONN || !own) return;
    await cleanup();
    for (const who of ['seller', 'blocked', 'gone', 'barred', 'stranger', 'blocker', 'moderator']) {
      accounts[who] = (await inEtl(() => own!.query(
        'INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${who}`, 'معلن'])))
        .rows[0].id as string;
    }
    // One instant for the whole fixture, so equal offsets are equal timestamps: the orders meet ties on both keys.
    const base = (await own!.query(`SELECT date_trunc('second', now()) - interval '1 hour' AS t`)).rows[0].t as Date;
    let n = 0;
    const make = async (name: string, o: { owner?: string; type?: string; offer?: [string, string];
      price?: number | null; at?: number; pool?: boolean; licence?: boolean; pending?: boolean; change?: string } = {}) => {
      n += 1;
      const type = o.type ?? 'villa';
      const specs = type === 'villa' ? { pool: o.pool ?? false, rooms: 4, bathrooms: 3 } : { rooms: 2, bathrooms: 1 };
      await inEtl(async () => {
        const { rows: [p] } = await own!.query(
          `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, area, price,
                                   specs, ad_license_number, ad_license_expiry, expires_at, posted_at)
           VALUES ($1, $2, 'عقار للاختبار', $3, $4, $5, 1, $6, $7, $8::jsonb, $9,
                   (now() AT TIME ZONE 'Asia/Riyadh')::date + CASE WHEN $10 THEN 400 ELSE -1 END,
                   now() + interval '60 days', $11::timestamptz - make_interval(secs => $12))
           RETURNING id`,
          [accounts[o.owner ?? 'seller'], `${TAG}${n}`, type, (o.offer ?? ['yearlyRent', 'rent'])[0],
           (o.offer ?? ['yearlyRent', 'rent'])[1], 77700 + n, o.price === undefined ? 400000 : o.price,
           JSON.stringify(specs), `72${String(process.pid % 10000).padStart(4, '0')}${String(n).padStart(4, '0')}`,
           o.licence ?? true, base, o.at ?? 0]);
        await own!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
                     ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [p.id]);
        if (!o.pending) await own!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [p.id]);
        if (o.change) await own!.query(`UPDATE properties SET ${o.change} WHERE id = $1`, [p.id]);
        names[p.id as string] = name;
      });
    };
    // On the board: two prices tied and two unpriced, two instants tied, two types, two groups, a pool on two.
    await make('villa 500k', { price: 500000, at: 1, pool: true });
    await make('villa 300k a', { price: 300000, at: 2 });
    await make('villa 300k b', { price: 300000, at: 2, pool: true });
    await make('villa unpriced a', { price: null, at: 3 });
    await make('villa unpriced b', { price: null, at: 3 });
    await make('apartment 100k', { type: 'apartment', price: 100000, at: 4 });
    await make('apartment for sale', { type: 'apartment', offer: ['sale', 'sale'], price: 900000, at: 5 });
    await make('villa for sale unpriced', { offer: ['sale', 'sale'], price: null, at: 6 });
    await make('reserved', { price: 200000, at: 7, change: `deal_status = 'reserved'` });
    await make('wanted, its licence lapsed', { offer: ['wantedBuy', 'wanted'], price: null, at: 8, licence: false });
    // Off the board for everybody: each differs from a live advert in one state.
    await make('pending', { at: 9, pending: true });
    await make('rejected', { at: 10, change: `status = 'rejected'` });
    await make('deleted', { at: 11, change: 'deleted_at = now()' });
    await make('paused', { at: 12, change: 'is_active = false' });
    await make('hidden by its owner', { at: 13, change: 'owner_visible = false' });
    await make('expired', { at: 14, change: `expires_at = now() - interval '1 day'` });
    await make('licence lapsed', { at: 15, change: `ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date - 1` });
    await make('closed', { at: 16, change: `deal_status = 'closed'` });
    // Off the public board by their owners' accounts alone, which is the policy's `account_is_live` arm.
    await make('owner deleted', { owner: 'gone', price: 250000, at: 17 });
    await make('owner suspended', { owner: 'barred', price: 260000, at: 18 });
    // On the board for everybody but the caller who blocked their advertiser.
    await make('blocked villa', { owner: 'blocked', price: 350000, at: 19, pool: true });
    await make('blocked apartment', { owner: 'blocked', type: 'apartment', offer: ['sale', 'sale'], price: 120000, at: 20 });
    await inEtl(async () => {
      await own!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [accounts.gone]);
      await own!.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = $1`,
        [accounts.barred]);
      // A deletion or a suspension also hides the adverts (owner_visible), and properties_live reads that flag. Put it
      // back, so these two differ from a live advert in the ACCOUNT alone (0480's test does the same).
      await own!.query('UPDATE properties SET owner_visible = true WHERE owner_id = ANY($1::uuid[])', [[accounts.gone, accounts.barred]]);
      await own!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [accounts.blocker, accounts.blocked]);
      await own!.query('INSERT INTO moderators (account_id) VALUES ($1)', [accounts.moderator]);
      const { rows: [s] } = await own!.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256(convert_to(gen_random_uuid()::text, 'UTF8')), now() + interval '1 hour') RETURNING id, family_id`, [accounts.moderator]);
      session = s.id as string;
      await own!.query(`INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at)
                        VALUES ($1, $2, $3, now() + interval '1 hour')`, [accounts.moderator, s.id, s.family_id]);
    });
  });
  after(async () => { if (own && CONN) await cleanup(); });

  const ON_THE_BOARD = ['villa 500k', 'villa 300k a', 'villa 300k b', 'villa unpriced a', 'villa unpriced b',
    'apartment 100k', 'apartment for sale', 'villa for sale unpriced', 'reserved', 'wanted, its licence lapsed',
    'blocked villa', 'blocked apartment'];
  const VIEWERS: [string, string[]][] = [
    ['a guest', ON_THE_BOARD],
    ['a signed-in stranger', ON_THE_BOARD],
    ['the owner whose account is suspended', [...ON_THE_BOARD, 'owner suspended']],
    ['an elevated moderator', [...ON_THE_BOARD, 'owner deleted', 'owner suspended']],
    ['the caller who blocked an advertiser', ON_THE_BOARD.filter((x) => !x.startsWith('blocked'))],
  ];
  /** As `viewer`, on one connection and one snapshot, so another file's commit cannot fall between the two reads. */
  async function as<T>(viewer: string, work: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await pool!.connect();
    try {
      await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      const who = { 'a signed-in stranger': [accounts.stranger, ''], 'the owner whose account is suspended': [accounts.barred, ''],
        'an elevated moderator': [accounts.moderator, session], 'the caller who blocked an advertiser': [accounts.blocker, ''] }[viewer];
      if (who) {
        await c.query(`SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true),
                              set_config('app.session_id',$2,true)`, who);
      }
      return await work(c);
    } finally { await c.query('ROLLBACK'); c.release(); }
  }
  const named = (ids: string[]) => ids.map((id) => names[id] ?? `another file's ${id}`);
  type Read = typeof listProperties;
  async function walk(read: Read, c: pg.PoolClient, q: PropertyQuery): Promise<string[]> {
    const out: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 40; i++) {
      const page = await read(via(c), { ...q, limit: 2, cursor });
      out.push(...page.items.map((x) => x.id));
      if (page.nextCursor === null) return named(out);
      cursor = page.nextCursor;
    }
    throw new Error('the walk did not end');
  }

  test('CONTROL: the fixture stands where this test thinks, and each caller is who it says', async (t) => {
    if (needDb(t)) return;
    for (const [viewer, want] of VIEWERS) {
      await as(viewer, async (c) => {
        const { rows: [w] } = await c.query('SELECT app_account_id() AS me, app_is_moderator() AS moderator');
        assert.equal(w.moderator, viewer === 'an elevated moderator', `${viewer}: app_is_moderator() said ${w.moderator}`);
        assert.equal(w.me === null, viewer === 'a guest', `${viewer}: app_account_id() said ${w.me}`);
        const page = await listProperties(via(c), { ...BAND, limit: 50 });
        // Positive first: every caller's set differs from another's in the arm it exercises.
        assert.deepEqual(named(page.items.map((x) => x.id)).sort(), [...want].sort(), `${viewer} reads another board`);
      });
    }
  });

  const QUERIES: [string, PropertyQuery][] = [
    ['nothing else', {}],
    ['for rent', { offerGroup: 'rent' }],
    ['villas for rent', { offerGroup: 'rent', type: 'villa' }],
    ['a group of types', { types: ['villa', 'apartment'] }],
    ['up to 300,000', { priceMax: 300000 }],
    ['three rooms or more', { rooms: 3 }],
    ['villas for rent with a pool', { offerGroup: 'rent', type: 'villa', specFilters: [{ key: 'pool', op: 'yes' }] }],
  ];
  for (const [viewer] of VIEWERS) {
    test(`${viewer}: every page of every order and filter is the page row security gives, row for row`, async (t) => {
      if (needDb(t)) return;
      await as(viewer, async (c) => {
        for (const [label, q0] of QUERIES) {
          for (const sort of SORTS) {
            const q = { ...BAND, ...q0, sort };
            const rls = await walk(listProperties, c, q);
            const whole = named((await listProperties(via(c), { ...q, limit: 50 })).items.map((x) => x.id));
            assert.deepEqual(rls, whole, `CONTROL, ${label}, ${sort}: paging listProperties in twos is not its whole page`);
            assert.deepEqual(await walk(propertyBoardPage, c, q), rls, `${label}, ${sort}: the function's pages differ`);
          }
        }
        // A walk that is empty everywhere would pass all of the above.
        assert.ok((await walk(propertyBoardPage, c, { ...BAND })).length >= 10, `${viewer}: the board came back empty`);
      });
    });
  }
});

describe("0493's plan: the board's own indexes, in order, and a price bound inside the index", () => {
  const TYPES = 'text, text, text[], integer, integer, integer, numeric, numeric, numeric, numeric, timestamptz, integer, '
    + 'integer, text, uuid, uuid, boolean, integer, integer, jsonb';
  type Node = Record<string, unknown> & { Plans?: Node[] };
  /** The page-level nodes of a plan; a card's correlated subqueries are rows' work, not the page's. */
  const pageNodes = (plan: Node): Node[] => {
    const out: Node[] = [];
    const visit = (n: Node) => { out.push(n); (n.Plans ?? []).filter((x) => x['Parent Relationship'] !== 'SubPlan').forEach(visit); };
    visit(plan);
    return out;
  };
  /** The function's statement planned as the definer plans it: the owner, a guest's identity bound as the page binds
   *  it. Sequential and bitmap scans and sorts are priced out, as 0321's test prices them, to ask whether an index CAN
   *  give the page its order. */
  async function planned(q: PropertyQuery,
      off = ['enable_seqscan', 'enable_bitmapscan', 'enable_sort', 'enable_incremental_sort'], analyze = false): Promise<Node[]> {
    const sql = await statementFor(q);
    const cursor = q.cursor === undefined ? null : decodeCursor(q.cursor, q.sort ?? 'newest');
    const inner = [q.offerGroup ?? null, q.type ?? null, q.types ?? null, q.city ?? null, q.region ?? null,
      q.district ?? null, q.priceMin ?? null, q.priceMax ?? null, q.areaMin ?? null, q.areaMax ?? null,
      q.postedAfter ?? null, q.rooms ?? null, q.baths ?? null, cursor?.key ?? null, cursor?.id ?? null, null, false, 16,
      q.floors ?? null, q.specFilters === undefined ? null : JSON.stringify(q.specFilters)];
    const lit = (v: unknown) => v === null ? 'NULL' : Array.isArray(v)
      ? own!.escapeLiteral(`{${v.map((x) => JSON.stringify(String(x))).join(',')}}`) : own!.escapeLiteral(String(v));
    let prepared = false;
    await own!.query('BEGIN');
    try {
      for (const setting of off) await own!.query(`SET LOCAL ${setting} = off`);
      await own!.query(`PREPARE board_page_plan(${TYPES}) AS ${sql}`);
      prepared = true;
      const { rows: [r] } = await own!.query(`EXPLAIN (${analyze ? 'ANALYZE, ' : ''}FORMAT JSON) EXECUTE board_page_plan(${inner.map(lit).join(', ')})`);
      return pageNodes(r['QUERY PLAN'][0].Plan as Node);
    } finally {
      // A prepared statement is the session's, not the transaction's: the rollback leaves it.
      await own!.query('ROLLBACK');
      if (prepared) await own!.query('DEALLOCATE board_page_plan');
    }
  }
  const scanOf = (nodes: Node[]) => nodes.find((n) => n['Index Name'] !== undefined);
  /** 0500: the page's reads of properties: c's, and the second arm's. */
  const scansOf = (nodes: Node[]) => nodes.filter((n) => n['Relation Name'] === 'properties');
  const sortsOf = (nodes: Node[]) => nodes.filter((n) => String(n['Node Type']).includes('Sort')).map((n) => n['Node Type']);

  test('each order is read from its index in its own direction, with no sort, on the first page and after a cursor', async (t) => {
    if (needDb(t)) return;
    // EITHER DATE INDEX for a date order, as 0321's and properties.db.test.ts' plan tests accept: which one is the
    // planner's call on the rows it sees (an empty database picks the strip). Each ends in the id, so each gives the tiebreak.
    const CASES: [string, PropertyQuery, string[], string][] = [
      ['newest', { offerGroup: 'rent' }, ['properties_board', 'properties_strip'], 'Forward'],
      ['newest of one type', { offerGroup: 'rent', type: 'villa' }, ['properties_board_type', 'properties_board', 'properties_strip'], 'Forward'],
      ['oldest', { offerGroup: 'rent', sort: 'oldest' }, ['properties_board', 'properties_strip'], 'Backward'],
      ['cheapest', { offerGroup: 'rent', sort: 'priceAsc' }, ['properties_board_price'], 'Forward'],
      ['dearest', { offerGroup: 'rent', sort: 'priceDesc' }, ['properties_board_price_desc'], 'Forward'],
      ['newest, after a cursor', { offerGroup: 'rent', cursor: encodeCursor('newest', '2026-01-01 00:00:00.123456+00', '01890a5d-ac96-774b-bcce-0493000c0002') },
       ['properties_board', 'properties_strip'], 'Forward'],
      ['dearest, in the unpriced tail', { offerGroup: 'rent', sort: 'priceDesc', cursor: encodeCursor('priceDesc', null, '01890a5d-ac96-774b-bcce-0493000c0003') },
       ['properties_board_price_desc'], 'Forward'],
    ];
    for (const [label, q, indexes, direction] of CASES) {
      const nodes = await planned(q);
      // 0500: the first arm reads c in c's order, which the planner carries out of the CTE: no sort there either.
      assert.deepEqual(sortsOf(nodes), [], `${label}: the page is sorted, so no index gave it its order`);
      const scans = scansOf(nodes);
      assert.equal(scans.length, 2, `${label}: properties is read ${scans.length} times, not by c and the second arm`);
      for (const scan of scans) {
        assert.ok(indexes.includes(String(scan['Index Name'])), `${label}: read through ${scan['Index Name']}`);
        assert.equal(scan['Scan Direction'], direction, `${label}: ${scan['Index Name']} read ${scan['Scan Direction']}`);
      }
    }
  });

  test('A PRICE BOUND AGAINST ITS ORDER IS AN INDEX CONDITION HERE, and a filter under row security', async (t) => {
    if (needDb(t)) return;
    // The case 0493 measured at 74,756 buffers against 293: «dearest first, up to 300,000» read every advert priced
    // above the bound, paying account_is_live on each, because `numeric_le` is not leakproof.
    const q: PropertyQuery = { offerGroup: 'rent', sort: 'priceDesc', priceMax: 300000 };
    const scans = scansOf(await planned(q));
    assert.equal(scans.length, 2, 'properties is not read by c and the second arm');
    for (const scan of scans) {
      assert.equal(scan['Index Name'], 'properties_board_price_desc');
      assert.match(String(scan['Index Cond']), /price <= /, `the bound is not in the index condition: ${scan['Index Cond']}`);
    }
    // THE CONTROL: the same statement as listProperties sends it, as the app role, under the same settings.
    const c = await pool!.connect();
    try {
      await c.query('BEGIN');
      for (const off of ['enable_seqscan', 'enable_bitmapscan', 'enable_sort', 'enable_incremental_sort']) {
        await c.query(`SET LOCAL ${off} = off`);
      }
      const { sql, params } = await g1(q);
      const { rows: [r] } = await c.query(`EXPLAIN (FORMAT JSON) ${sql}`, params);
      const rls = scanOf(pageNodes(r['QUERY PLAN'][0].Plan as Node));
      assert.equal(rls?.['Index Name'], 'properties_board_price_desc', 'CONTROL: row security read another index');
      assert.doesNotMatch(String(rls!['Index Cond']), /price/, 'CONTROL: row security put the bound in the index after all');
      assert.match(String(rls!.Filter), /price <= /, 'CONTROL: the bound is not where row security leaves it');
    } finally { await c.query('ROLLBACK'); c.release(); }
  });

  test('0500: THE SECOND ARM NEVER STARTS when c held fewer than twice the limit, though the first came out short', async (t) => {
    if (needDb(t)) return;
    // An area nobody's advert has: c holds none of the 32 it may (planned binds a limit of 16), the first arm gives
    // nothing, and the second arm's read of properties must never start, for its count of c says there is no more.
    for (const sort of SORTS) {
      const nodes = await planned({ offerGroup: 'rent', areaMin: 9999999, areaMax: 9999999, sort }, [], true);
      const loops = scansOf(nodes).map((n) => n['Actual Loops']);
      assert.deepEqual(loops.sort(), [0, 1], `${sort}: c and the second arm read properties ${JSON.stringify(loops)} times`);
      assert.equal(nodes[0]['Actual Rows'], 0, `${sort}: CONTROL: the page is not empty`);
    }
  });

  test('0494: A YES, A CHOICE AND A MULTICHOICE REACH THE PLANNER AS THE ARRAY they ask specs to contain', async (t) => {
    if (needDb(t)) return;
    // The cases 0494 measured at 40,394 and 34,364 buffers against 308 and 644: 0490's clauses gave the planner no
    // statistics to read (and its options a sub-select it could not see into), so it expected one row and read the
    // slice. Each arm is now `specs @> ANY(<array>)` with the array computed while planning, from the bound filter.
    const q: PropertyQuery = { offerGroup: 'rent', type: 'villa', specFilters: [
      { key: 'pool', op: 'yes' }, { key: 'furnished', op: 'choice', values: ['مفروشة بالكامل', 'غير مفروشة'] },
      { key: 'utilities', op: 'choices', values: ['ماء'], options: ['كهرباء', 'ماء'] }] };
    const nodes = await planned(q, []);
    const text = nodes.map((n) => [n.Filter, n['Index Cond'], n['Recheck Cond']].filter(Boolean).join(' ')).join(' ');
    for (const array of [
      `'{"{\\"pool\\": true}","{\\"pool\\": \\"true\\"}"}'::jsonb[]`,
      `'{"{\\"furnished\\": \\"مفروشة بالكامل\\"}","{\\"furnished\\": \\"غير مفروشة\\"}"}'::jsonb[]`,
      `'{"{\\"utilities\\": [\\"ماء\\"]}"}'::jsonb[]`,
    ]) {
      assert.ok(text.includes(`specs @> ANY (${array})`), `the plan does not ask specs to contain ${array}:\n${text}`);
    }
    assert.doesNotMatch(text, /spec_answer_(is|holds)|jsonb_typeof|\?\|/, `a helper or 0490's clause is left in the plan:\n${text}`);
  });
});

describe('0493: who may call it, and what it refuses', () => {
  test('only the app role may run the page, as its owner with a fixed path; nobody but the owner may write its statement', async (t) => {
    if (needDb(t)) return;
    const { rows } = await own!.query(
      `SELECT p.proname, p.prosecdef, p.provolatile, p.proconfig, p.proacl::text[] AS acl, pg_get_userbyid(p.proowner) AS owner,
              (SELECT coalesce(array_agg(r ORDER BY r), '{}') FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r
                WHERE has_function_privilege(r, p.oid, 'EXECUTE')) AS callers
         FROM pg_proc p WHERE p.proname IN ('property_board_page', 'property_board_sql')
          AND p.pronamespace = 'public'::regnamespace ORDER BY p.proname`);
    assert.deepEqual(rows.map((r) => r.proname), ['property_board_page', 'property_board_sql'], 'one of each, no overload');
    const [page, sql] = rows;
    assert.equal(page.prosecdef, true);
    assert.equal(page.provolatile, 's', 'STABLE: it reads, and may not be called per row as VOLATILE');
    assert.deepEqual([...page.proconfig].sort(), ['jit=off', 'search_path=public']);
    assert.deepEqual(page.callers, ['mokawlon_app']);
    assert.deepEqual([...page.acl].sort(), [`${page.owner}=X/${page.owner}`, `mokawlon_app=X/${page.owner}`].sort(),
      'PUBLIC or another role holds EXECUTE on the page');
    // The statement's writer reads no table and runs as its caller: the page function, as the owner.
    assert.equal(sql.prosecdef, false);
    assert.equal(sql.provolatile, 's');
    assert.deepEqual([...sql.proconfig], ['search_path=public']);
    assert.deepEqual(sql.callers, []);
    assert.deepEqual([...sql.acl], [`${sql.owner}=X/${sql.owner}`], 'a role other than the owner holds EXECUTE on the statement');
  });

  test('the caller cannot widen the cap, name another order, or pass a cursor or a spec list core does not mint', async (t) => {
    if (needDb(t)) return;
    const thirteen = JSON.stringify(Array.from({ length: 13 }, () => ({ key: 'pool', op: 'yes' })));
    for (const [label, args] of [
      ['limit 52', 'p_limit => 52'], ['limit 0', 'p_limit => 0'], ['limit NULL', 'p_limit => NULL'],
      ['another order', `p_sort => 'cheapest'`], ['no order', 'p_sort => NULL'],
      ['a date cursor without its key', `p_cursor_id => '01890a5d-ac96-774b-bcce-0493000c0004'`],
      ['a key without its id', `p_sort => 'priceAsc', p_cursor_key => '10'`],
      ['a spec that is not a list', `p_spec => '{"key":"pool","op":"yes"}'`], ['an empty spec list', `p_spec => '[]'`],
      ['thirteen spec filters', `p_spec => '${thirteen}'`], ['a spec filter with no key', `p_spec => '[{"op":"yes"}]'`],
      ['a spec filter of no kind', `p_spec => '[{"key":"pool","op":"maybe"}]'`],
      // 0494: an option that is not text would be matched as itself, where 0490 matched its text.
      ['a choice whose option is a number', `p_spec => '[{"key":"furnished","op":"choice","values":[5]}]'`],
      ['a multiChoice with no options', `p_spec => '[{"key":"utilities","op":"choices","options":["ماء"]}]'`],
    ] as const) {
      await assert.rejects(pool!.query(`SELECT count(*) FROM property_board_page(${args})`),
        (e: { code?: string }) => e.code === '22023', `${label} was served`);
    }
    // CONTROL: the edges are served.
    for (const args of ['p_limit => 51', 'p_limit => 1', `p_sort => 'priceAsc', p_cursor_id => '01890a5d-ac96-774b-bcce-0493000c0005'`]) {
      assert.equal((await pool!.query(`SELECT count(*) FROM property_board_page(${args})`)).rows.length, 1, args);
    }
  });
});
