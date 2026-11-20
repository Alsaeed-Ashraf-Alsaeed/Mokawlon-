// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The board (G1) and the map (G3) filtered by one type's own questions (pfields batch 4, 0490), through the routes,
// over real adverts. Each filter must find exactly the adverts whose PAGE shows the answer asked for — never one
// whose stored value the page drops (a phone in a number field, a junk element in a list, a yes/no that is neither)
// — and the map must find the same ones as the list. Every expected set is written out by hand.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { describeRejection } from '../../core/src/errors.ts';
import { resetSpecCatalogue } from '../../core/src/property-detail.ts';
import { specFilterClause, type SpecFilter } from '../../core/src/properties.ts';
import { buildServer } from '../src/server.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';
const PHONE = '+966590049102';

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
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') throw new Error(`these tests certify the app role's reads, connected as '${who}'`);
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — the spec filters are NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

/**
 * Villas for rent, each answer stored the way some writer could have stored it: the loader writes Firestore
 * verbatim, so a number may be a string and a yes/no may be anything. The comment on each says what its PAGE shows.
 */
const FIXTURES: Record<string, { offer?: [string, string]; type?: string; specs: Record<string, unknown> }> = {
  // furnished «مفروشة بالكامل», pool yes, street 20, utilities كهرباء+ماء, deposit 5000, bills included, 2 floors
  A: { specs: { furnished: 'مفروشة بالكامل', pool: true, streetWidth: 20, utilities: ['كهرباء', 'ماء'],
    deposit: 5000, billsIncluded: true, floors: 2 } },
  // furnished «غير مفروشة», pool yes (the string "true"), street 15 (a string), deposit 7000 (a string), 3 floors;
  // utilities NOT shown: one element is not an option, so the page drops the whole answer
  B: { specs: { furnished: 'غير مفروشة', pool: 'true', streetWidth: '15', utilities: ['كهرباء', 'جاكوزي'],
    deposit: '7000', floors: 3 } },
  // furnished is a written «أخرى» (no option), pool no, 1 floor, utilities ماء + a written «أخرى»;
  // street NOT shown: 500000789 is far outside 0–200 — the shape of a phone typed into a number
  C: { specs: { furnished: 'أخرى: نصف مفروشة', pool: false, streetWidth: 500000789,
    utilities: ['ماء', 'أخرى: بئر'], floors: 1 } },
  // street 30 (a string with spaces); pool NOT shown ("yes" is not a yes/no); furnished NOT shown (a number);
  // utilities NOT shown (a string, not a list)
  D: { specs: { pool: 'yes', streetWidth: ' 30 ', furnished: 3, utilities: 'كهرباء' } },
  // facing شمالية, 5 floors; street NOT shown (Arabic-Indic digits); the building permit is text, never a filter;
  // kitchenInstalled is an apartment's question, stored here and NOT shown (the villa does not ask it)
  E: { specs: { streetWidth: '٢٠', facing: 'شمالية', buildingPermit: '12345', floors: 5, kitchenInstalled: true } },
  // the same answers as A on a villa for SALE, and on an apartment for rent: neither is a villa for rent
  S: { offer: ['sale', 'sale'], specs: { furnished: 'مفروشة بالكامل', pool: true, streetWidth: 20 } },
  P: { type: 'apartment', specs: { furnished: 'مفروشة بالكامل', elevator: true } },
};

describe('each clause G1 writes, evaluated over answers written out by hand', () => {
  // The catalogue has no option that is the text of a number or of a yes/no today, so the fixtures below cannot show
  // that a choice answered with the NUMBER 3 is not the option "3". The clause itself can: rendered by the code, run
  // over one row whose specs are given here, as the app role.
  const hits = async (filter: SpecFilter, specs: unknown): Promise<boolean> => {
    const params: unknown[] = [JSON.stringify(specs)];
    const clause = specFilterClause(filter, (v) => { params.push(v); return `$${params.length}`; });
    const { rows: [r] } = await pool!.query(`SELECT ${clause} AS hit FROM (SELECT $1::jsonb AS specs) p`, params);
    return r.hit === true;
  };
  const CASES: [SpecFilter, unknown, boolean, string][] = [
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: '3' }, true, 'the option "3"'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: 3 }, false, 'the NUMBER 3 is not the option "3": the page drops it'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: 'مفروشة' }, true, 'an option'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: ['مفروشة'] }, false, 'a list is not a choice'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: 'أخرى: 3' }, false, 'a written «أخرى» is no option'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: null }, false, 'null'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, {}, false, 'no answer'],
    // 0494 reads each arm as a containment: what a containment could take that the page does not show.
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: { 3: 1 } }, false, 'an object whose key is the option'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { a: { k: '3' } }, false, 'the key below the top level'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, [{ k: '3' }], false, 'specs that are a list'],
    [{ key: 'k', op: 'choice', values: ['3', 'مفروشة'] }, { k: '3 ' }, false, 'the option with a space after it'],
    [{ key: 'k', op: 'choice', values: ['a"b\\c'] }, { k: 'a"b\\c' }, true, 'an option holding a quote and a backslash'],
    [{ key: 'k"q', op: 'choice', values: ['3'] }, { 'k"q': '3' }, true, 'a key holding a quote'],
    [{ key: 'k', op: 'choices', values: ['3'], options: ['3', 'x'] }, { k: ['3'] }, true, 'a list holding the option'],
    [{ key: 'k', op: 'choices', values: ['3'], options: ['3', 'x'] }, { k: '3' }, false, 'a bare string, which ?| alone would take'],
    [{ key: 'k', op: 'choices', values: ['3'], options: ['3', 'x'] }, { k: ['3', 'y'] }, false, 'a list the page drops for its other element'],
    [{ key: 'k', op: 'choices', values: ['x'], options: ['3', 'x'] }, { k: ['x', 'أخرى: z'] }, true, 'an option beside one written «أخرى»'],
    [{ key: 'k', op: 'choices', values: ['3'], options: ['3', 'x'] }, { k: ['x'] }, false, 'a list without it'],
    [{ key: 'k', op: 'choices', values: ['3'], options: ['3', 'x'] }, { k: { 3: 1 } }, false, 'an object whose key is the option'],
    [{ key: 'k', op: 'choices', values: ['3'], options: ['3', 'x'] }, { k: [['3']] }, false, 'a list inside the list'],
    [{ key: 'k', op: 'choices', values: ['3', 'x'], options: ['3', 'x'] }, { k: ['x', '3'] }, true, 'either option asked, in any order'],
    [{ key: 'k', op: 'yes' }, { k: true }, true, 'true'],
    [{ key: 'k', op: 'yes' }, { k: 'true' }, true, 'the string "true", which the page shows as yes'],
    [{ key: 'k', op: 'yes' }, { k: false }, false, 'false'],
    [{ key: 'k', op: 'yes' }, { k: 'yes' }, false, '"yes" is not a yes/no'],
    [{ key: 'k', op: 'yes' }, { k: 'TRUE' }, false, '"TRUE" is not either'],
    [{ key: 'k', op: 'yes' }, { k: 1 }, false, 'a number'],
    [{ key: 'k', op: 'yes' }, { k: ['true'] }, false, 'a list'],
    [{ key: 'k', op: 'yes' }, { k: [true] }, false, 'a list holding true'],
    [{ key: 'k', op: 'yes' }, { k: { x: true } }, false, 'an object'],
    [{ key: 'k', op: 'yes' }, { a: { k: true } }, false, 'the key below the top level'],
    [{ key: 'k', op: 'yes' }, [{ k: true }], false, 'specs that are a list'],
    [{ key: 'k', op: 'yes' }, { k: 'true ' }, false, '"true" with a space after it'],
    [{ key: 'k', op: 'yes' }, { k: true, other: 1 }, true, 'true beside another answer'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: 5 }, true, 'inside'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: '5' }, true, 'a numeric string inside'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: 10 }, true, 'the upper end'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: 11 }, false, 'past the upper end'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: 0 }, false, 'below the lower end'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: '٥' }, false, 'an Arabic-Indic digit'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: true }, false, 'a yes/no'],
    [{ key: 'k', op: 'between', lo: 1, hi: 10 }, { k: [5] }, false, 'a list'],
  ];
  test('every case', async (t) => {
    if (needDb(t)) return;
    const wrong: string[] = [];
    for (const [filter, specs, want, why] of CASES) {
      if (await hits(filter, specs) !== want) wrong.push(`${filter.op} ${JSON.stringify(specs)}: ${why}`);
    }
    assert.deepEqual(wrong, []);
  });
});

describe('G1 and the map find exactly the villas whose page shows the answer', () => {
  const ids: Record<string, string> = {};
  let db: pg.Client | null = null;
  let app: ReturnType<typeof buildServer> | null = null;

  const sweep = async () => {
    try { await db!.query('ROLLBACK'); } catch { /* not in a transaction */ }
    await db!.query('BEGIN'); await db!.query("SELECT set_config('app.role', 'etl', true)");
    await db!.query(`DELETE FROM property_images WHERE property_id IN
      (SELECT id FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1))`, [PHONE]);
    await db!.query('DELETE FROM properties WHERE owner_id IN (SELECT id FROM accounts WHERE phone = $1)', [PHONE]);
    await db!.query('DELETE FROM accounts WHERE phone = $1', [PHONE]);
    await db!.query('COMMIT');
  };

  before(async () => {
    if (!CONN || !pool) return;
    db = new pg.Client({ connectionString: CONN }); await db.connect();
    await sweep();
    const owner = (await db.query("INSERT INTO accounts (phone, name, slug) VALUES ($1, 'معلن', 'pspec-0490') RETURNING id",
      [PHONE])).rows[0].id as string;
    await db.query('BEGIN');
    try {
      let n = 0;
      for (const [label, fx] of Object.entries(FIXTURES)) {
        n += 1;
        const [offerType, offerGroup] = fx.offer ?? ['yearlyRent', 'rent'];
        const id = (await db.query(
          `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, area,
                                   price, specs, ad_license_number, ad_license_expiry, location)
           VALUES ($1, $2, 'فيلا للتجربة', $3, $4, $5, 1, 400, 90000, $6::jsonb, $7,
                   (now() AT TIME ZONE 'Asia/Riyadh')::date + 200, point(46.7, 24.7)) RETURNING id`,
          [owner, `pspec-0490-${label}`, fx.type ?? 'villa', offerType, offerGroup, JSON.stringify(fx.specs),
           `70004910${String(n).padStart(2, '0')}`])).rows[0].id as string;
        for (const i of [1, 2, 3]) {
          await db.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
            [id, i, `https://files.mokawlon.com/public/images/s-${i}.webp`]);
        }
        await db.query("UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
        ids[label] = id;
      }
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    // A catalogue cached by another file's case must not decide this one's.
    resetSpecCatalogue();
    app = buildServer({ probes: [], keys: [], db: pool });
  });
  after(async () => {
    await app?.close();
    if (db) { try { await sweep(); } finally { await db.end(); } }
  });

  const label = (id: string) => Object.entries(ids).find(([, v]) => v === id)?.[0];
  /** The labels G1 answers for `query`, and the labels the map answers for the same query. */
  async function both(query: string): Promise<{ list: string[]; map: string[] }> {
    const list = await app!.inject({ method: 'GET', url: `/api/v1/properties?${query}&limit=50` });
    assert.equal(list.statusCode, 200, `G1 ${query}: ${list.body}`);
    const map = await app!.inject({ method: 'GET', url: `/api/v1/properties/pins?${query}` });
    assert.equal(map.statusCode, 200, `G3 ${query}: ${map.body}`);
    const mine = (xs: string[]) => xs.map(label).filter((x): x is string => x !== undefined).sort();
    return {
      list: mine((list.json() as { items: { id: string }[] }).items.map((i) => i.id)),
      map: mine((map.json() as { features: { id: string }[] }).features.map((f) => f.id)),
    };
  }
  const villaRent = (spec?: unknown, extra = '') => `type=villa&offerGroup=rent${extra}`
    + (spec === undefined ? '' : `&spec=${encodeURIComponent(JSON.stringify(spec))}`);

  test('CONTROL: with no spec, every villa for rent of mine is on the list and on the map', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await both(villaRent()), { list: ['A', 'B', 'C', 'D', 'E'], map: ['A', 'B', 'C', 'D', 'E'] });
  });

  test('CONTROL: each page shows what its fixture comment says, so the sets below are the pages\' own', async (t) => {
    if (needDb(t)) return;
    const page = async (l: string) => {
      const res = await app!.inject({ method: 'GET', url: `/api/v1/properties/${ids[l]}` });
      assert.equal(res.statusCode, 200, `${l}: ${res.body}`);
      return (res.json() as { specs: Record<string, unknown> }).specs;
    };
    // [villa, key, what the page shows — undefined where it shows nothing]
    for (const [l, key, shown] of [
      ['A', 'furnished', 'مفروشة بالكامل'], ['A', 'pool', true], ['A', 'streetWidth', 20],
      ['A', 'utilities', ['كهرباء', 'ماء']], ['A', 'deposit', 5000], ['A', 'billsIncluded', true], ['A', 'floors', 2],
      ['B', 'furnished', 'غير مفروشة'], ['B', 'pool', true], ['B', 'streetWidth', 15], ['B', 'utilities', undefined],
      ['B', 'deposit', 7000], ['B', 'floors', 3],
      ['C', 'furnished', 'أخرى: نصف مفروشة'], ['C', 'pool', false], ['C', 'streetWidth', undefined],
      ['C', 'utilities', ['ماء', 'أخرى: بئر']], ['C', 'floors', 1],
      ['D', 'pool', undefined], ['D', 'streetWidth', 30], ['D', 'furnished', undefined], ['D', 'utilities', undefined],
      ['E', 'streetWidth', undefined], ['E', 'facing', 'شمالية'], ['E', 'floors', 5], ['E', 'kitchenInstalled', undefined],
    ] as [string, string, unknown][]) {
      assert.deepEqual((await page(l))[key], shown, `${l}'s page shows ${key} as ${JSON.stringify(shown)}`);
    }
  });

  // [spec, the villas whose page shows it, why]
  const CASES: [unknown, string[], string][] = [
    [{ furnished: ['مفروشة بالكامل'] }, ['A'], 'one option; C wrote its own answer, D stored a number'],
    [{ furnished: ['مفروشة بالكامل', 'غير مفروشة'] }, ['A', 'B'], 'any of two options'],
    [{ pool: true }, ['A', 'B'], 'yes, as true and as "true"; C said no and D\'s "yes" is not an answer'],
    [{ streetWidth: { min: 15 } }, ['A', 'B', 'D'], 'at least 15: 20, "15" and " 30 "; C\'s 500000789 is out of range, E\'s digits are Arabic-Indic'],
    [{ streetWidth: { max: 20 } }, ['A', 'B'], 'at most 20'],
    [{ streetWidth: { min: 100 } }, [], 'THE RANGE IS BOUND: C stores 500000789, which is ≥ 100 and never shown'],
    [{ streetWidth: { min: 0, max: 200 } }, ['A', 'B', 'D'], 'the whole declared range is still only what is shown'],
    [{ utilities: ['كهرباء'] }, ['A'], 'B\'s list has an element that is no option, so its page drops the list; D stored a string'],
    [{ utilities: ['ماء'] }, ['A', 'C'], 'C\'s list is ماء and one written «أخرى», and is shown'],
    [{ deposit: { min: 6000 } }, ['B'], 'the rent block: "7000" is at least 6000, 5000 is not'],
    [{ billsIncluded: true }, ['A'], 'the rent block\'s yes/no'],
    [{ facing: ['شمالية'] }, ['E'], 'a choice only one villa answered'],
    [{ pool: true, furnished: ['غير مفروشة'] }, ['B'], 'two questions: both must hold'],
  ];

  for (const [spec, want, because] of CASES) {
    test(`${JSON.stringify(spec)} → ${want.join(', ') || 'none'} (${because})`, async (t) => {
      if (needDb(t)) return;
      assert.deepEqual(await both(villaRent(spec)), { list: want, map: want });
    });
  }

  test('CONTROL for the range: C really stores a number past 100, read the way the filter reads it', async (t) => {
    if (needDb(t)) return;
    // Without this, the empty answer above could mean the fixture never held the value at all.
    const { rows: [r] } = await pool!.query(
      `SELECT spec_number(specs -> 'streetWidth')::text AS n FROM properties_live WHERE id = $1`, [ids.C]);
    assert.equal(r.n, '500000789');
  });

  test('floors, the fourth count, as the card publishes it', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await both(villaRent(undefined, '&floors=2')), { list: ['A', 'B', 'E'], map: ['A', 'B', 'E'] });
    assert.deepEqual(await both(villaRent(undefined, '&floors=4')), { list: ['E'], map: ['E'] });
  });

  test('a spec on a sale villa or an apartment finds only those', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(await both(`type=villa&offerGroup=sale&spec=${encodeURIComponent('{"pool":true}')}`),
      { list: ['S'], map: ['S'] });
    assert.deepEqual(await both(`type=apartment&offerGroup=rent&spec=${encodeURIComponent('{"elevator":true}')}`),
      { list: ['P'], map: ['P'] });
  });

  test('refused with 400 bad_spec_filter on both routes, never answered as a wider board', async (t) => {
    if (needDb(t)) return;
    const enc = (s: unknown) => encodeURIComponent(typeof s === 'string' ? s : JSON.stringify(s));
    for (const [what, query] of [
      ['no type', `offerGroup=rent&spec=${enc({ pool: true })}`],
      ['a group of types', `types=villa&offerGroup=rent&spec=${enc({ pool: true })}`],
      ['a question the villa does not ask, though E stores it', villaRent({ kitchenInstalled: true })],
      ['written text', villaRent({ buildingPermit: ['12345'] })],
      ['a count with its own filter', villaRent({ floors: { min: 2 } })],
      ['the rent block under sale', `type=villa&offerGroup=sale&spec=${enc({ deposit: { min: 1 } })}`],
      ['an option the question does not have', villaRent({ furnished: ['نصف مفروشة'] })],
      ['below the declared range', villaRent({ streetWidth: { min: -1 } })],
      ['above the declared range', villaRent({ streetWidth: { max: 201 } })],
      ['a yes/no that is not true', villaRent({ pool: false })],
      ['not JSON', `type=villa&offerGroup=rent&spec=${enc('{pool:true}')}`],
      ['an empty object', villaRent({})],
    ]) {
      for (const route of ['/api/v1/properties', '/api/v1/properties/pins']) {
        const res = await app!.inject({ method: 'GET', url: `${route}?${query}` });
        assert.equal(res.statusCode, 400, `${route} — ${what}: ${res.statusCode} ${res.body}`);
        assert.equal((res.json() as { error: { code: string } }).error.code, 'bad_spec_filter', `${route} — ${what}`);
      }
    }
    // Longer than the schema allows: refused before it is read, by the schema's own code.
    const long = villaRent({ furnished: ['مفروشة بالكامل'] }) + '%20'.repeat(2001);
    for (const route of ['/api/v1/properties', '/api/v1/properties/pins']) {
      const res = await app!.inject({ method: 'GET', url: `${route}?${long}` });
      assert.equal(res.statusCode, 400, `${route} — a spec past 2,000 characters`);
    }
  });
});
