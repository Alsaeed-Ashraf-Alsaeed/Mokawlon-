// منصة مقاولون — D2, without a database.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import { readCatalogue } from '../../core/src/spec-filter.ts';
import {
  filterRequestSpecs, publicOffBoardSpecs, resolveRequest, requestById, resetProjectCatalogue,
  resetScopeGroups, REQUEST_DETAIL_SCHEMA,
} from '../../core/src/request-detail.ts';
import { shownState } from '../../core/src/requests.ts';
import { encodeCursor } from '../../core/src/cursor.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099c0001';
/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';

/** The catalogue as `spec_fields` returns it for `catalogue = 'project'`. */
const CATALOGUE = [
  { owner_key: 'plumbing', key: 'fixtureCount', kind: 'integer', options: null,
    min_value: '0', max_value: '500' },
  { owner_key: 'plumbing', key: 'pipeMaterial', kind: 'choice',
    options: ['نحاس', 'بولي بروبلين'] },
  { owner_key: 'painting', key: 'wallArea', kind: 'decimal', options: null,
    min_value: '1', max_value: '100000' },
  // The pseudo-groups. Every key here is declared under no real type — the
  // population that a read by `owner_key` alone would silently drop.
  { owner_key: 'COMMON', key: 'budgetNote', kind: 'text', options: null },
  { owner_key: 'SITE', key: 'floorNumber', kind: 'integer', options: null,
    min_value: '0', max_value: '200' },
  { owner_key: 'TIMELINE', key: 'startWithin', kind: 'choice',
    options: ['فوراً', 'خلال أسبوع'] },
  { owner_key: 'EXECUTION', key: 'labourOnlyRate', kind: 'decimal', options: null,
    min_value: '0', max_value: '100000' },
  { owner_key: 'SUPPLY_SCOPE', key: 'deliveryTerms', kind: 'choice',
    options: ['تسليم بالموقع', 'استلام من المستودع'] },
  { owner_key: 'PROFESSIONAL', key: 'drawingSet', kind: 'choice',
    options: ['معماري', 'إنشائي'] },
];
const TYPES = [
  { key: 'plumbing', family_key: 'mep' },
  { key: 'painting', family_key: 'finishes' },
];
const SCOPES = [
  { key: 'labourOnly', group_key: 'execution' },
  { key: 'supplyOnly', group_key: 'supply' },
  { key: 'designOnly', group_key: 'professional' },
];

const answering = (byTable: Record<string, Record<string, unknown>[]>): Queryer => ({
  query: async (sql) => {
    const hit = Object.keys(byTable).filter((t) => sql.includes(t));
    if (hit.length !== 1) {
      throw new Error(
        `the fake answers for [${Object.keys(byTable)}] and this query matched `
        + `${hit.length} of them: ${sql}`);
    }
    return { rows: byTable[hit[0]] };
  },
});

const load = async () => {
  resetProjectCatalogue();
  return readCatalogue(
    answering({ spec_fields: CATALOGUE, project_types: TYPES }),
    'project', 'project_types', 'family_key');
};
const groups = new Map(SCOPES.map((s) => [s.key, s.group_key]));

beforeEach(() => { resetProjectCatalogue(); resetScopeGroups(); });

describe('a project composes four sources, and the fourth depends on the SCOPE', () => {
  test('THE THREE UNCONDITIONAL BLOCKS REACH EVERY REQUEST', async () => {
    // 33 of the real catalogue's 93 keys are declared under no type at all.
    // Reading by `owner_key` alone drops them and fails closed, which is why
    // nothing would notice.
    const cat = await load();
    const out = filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly', {
      fixtureCount: 3, budgetNote: 'ميزانية مرنة', floorNumber: 2,
      startWithin: 'فوراً',
    });
    assert.deepEqual(out, {
      fixtureCount: 3, budgetNote: 'ميزانية مرنة', floorNumber: 2,
      startWithin: 'فوراً',
    }, 'COMMON, SITE or TIMELINE did not reach a request');
  });

  test('AND EXACTLY ONE CONTRACT BLOCK, CHOSEN BY THE SCOPE S GROUP', async () => {
    // The conditional that keys off something other than the type, which is what
    // makes it easy to get wrong: every other conditional in this codebase reads
    // the type. `supply` selects `SUPPLY_SCOPE`, so the mapping cannot be an
    // upper-case of the group name — that works for two of three.
    const cat = await load();
    const all = { labourOnlyRate: 90, deliveryTerms: 'تسليم بالموقع', drawingSet: 'معماري' };
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly', all),
      { labourOnlyRate: 90 }, 'an execution scope did not get exactly EXECUTION');
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'supplyOnly', all),
      { deliveryTerms: 'تسليم بالموقع' }, 'a supply scope did not get SUPPLY_SCOPE');
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'designOnly', all),
      { drawingSet: 'معماري' }, 'a professional scope did not get PROFESSIONAL');
  });

  test('a missing or unknown scope keeps the three and loses only the block', async () => {
    // `sectionsFor` builds the first three sections before it looks at the scope,
    // so the site and timing questions were asked and answered regardless.
    // Dropping everything would be a different and worse answer.
    const cat = await load();
    const given = { floorNumber: 2, labourOnlyRate: 90 };
    for (const scope of [null, 'noSuchScope']) {
      assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', scope, given),
        { floorNumber: 2 }, `scope ${String(scope)} lost the unconditional blocks`);
    }
  });

  test("ANOTHER TYPE'S KEY IS UNDECLARED HERE", async () => {
    const cat = await load();
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly', { wallArea: 40 }), {});
    assert.deepEqual(filterRequestSpecs(cat, groups, 'painting', 'labourOnly', { wallArea: 40 }),
      { wallArea: 40 });
  });

  test('AN UNKNOWN TYPE, AND A PSEUDO-GROUP POSING AS ONE, PUBLISH NOTHING', async () => {
    const cat = await load();
    assert.deepEqual(filterRequestSpecs(cat, groups, 'timeTravel', 'labourOnly', { floorNumber: 2 }), {});
    assert.deepEqual(filterRequestSpecs(cat, groups, null, 'labourOnly', { floorNumber: 2 }), {});
    // The control: an owner key that IS in the catalogue but is not a type. A
    // request claiming to be a COMMON would otherwise collect every shared key.
    for (const pseudo of ['COMMON', 'SITE', 'TIMELINE', 'EXECUTION', 'SUPPLY_SCOPE', 'PROFESSIONAL']) {
      assert.deepEqual(filterRequestSpecs(cat, groups, pseudo, 'labourOnly', { floorNumber: 2 }), {},
        `${pseudo} was addressable as a project type`);
    }
  });

  test('and the value checks are the shared ones', async () => {
    const cat = await load();
    // A phone is a valid integer; the declared RANGE is what refuses it.
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly',
      { fixtureCount: '0500000789' }), {});
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly',
      { fixtureCount: '3' }), { fixtureCount: 3 });
    // A choice must be one of its declared options.
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly',
      { pipeMaterial: LEAK }), {});
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly',
      { pipeMaterial: 'نحاس' }), { pipeMaterial: 'نحاس' });
  });
});

describe('the request page carries no handle on the household', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: ID, slug: 'plumbing-riyadh-7h3k9q', details: 'تسريب في المطبخ',
    city_id: 3, region_id: 1, district_id: 42, project_type_key: 'plumbing',
    contract_scope: 'labourOnly', budget_min: '500.00', budget_max: '2000.00',
    is_urgent: true, applications_count: 4, views: 51,
    published_at: new Date('2026-03-04T09:00:00Z'),
    specs: { fixtureCount: 3, floorNumber: 2, callMe: LEAK },
    trades: [7, 3], site_photos: ['https://x/site1.webp'],
    inspiration_photos: ['https://x/insp1.webp'],
    ...over,
  });

  test('A LOCATION IS A PERSON HERE, NOT A PRODUCT', async () => {
    // G5 publishes `location_url` and G3 the coordinate itself, because a
    // property's location IS the advert. A request is somebody asking a stranger
    // to come to where they live, so the city and district are the whole of it.
    resetProjectCatalogue(); resetScopeGroups();
    const db = answering({
      request_shown: [row({ location: '(46,24)', location_url: 'https://maps.example/x',
                            location_raw: 'خلف المسجد', customer_id: ID })],
      spec_fields: CATALOGUE, project_types: TYPES, project_scopes: SCOPES,
    });
    const body = (await requestById(db, ID))!;
    const shape = body as unknown as Record<string, unknown>;
    for (const gone of ['location', 'locationUrl', 'location_url', 'locationRaw',
                        'customerId', 'customer_id', 'contactPhone']) {
      assert.equal(shape[gone], undefined, `the request page carries ${gone}`);
    }
    assert.equal(body.details, 'تسريب في المطبخ', 'the body is empty; this proves nothing');
    assert.equal(body.cityId, 3, 'the city is what a contractor needs and it is gone');
  });

  test('THE DESCRIPTION IS A STRING on the page since 0316: a null reads as a blank description, in the shaping and on the wire', async () => {
    resetProjectCatalogue(); resetScopeGroups();
    const db = answering({
      request_shown: [row({ details: null })], spec_fields: CATALOGUE, project_types: TYPES, project_scopes: SCOPES,
    });
    assert.equal((await requestById(db, ID))!.details, '');
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: REQUEST_DETAIL_SCHEMA } } },
      async () => ({ id: ID, details: null, status: 'open', publishedAt: 'p', specs: {}, trades: [], posterRating: { average: null, count: 0 },
        posterReviews: { items: [], nextCursor: null } }));
    const res = await app.inject({ method: 'GET', url: '/x' });
    assert.equal(res.json().details, '', 'the schema let a null through');
    await app.close();
  });

  test('the specs are filtered on the way through, and both photo kinds stay apart',
    async () => {
      resetProjectCatalogue(); resetScopeGroups();
      const db = answering({
        request_shown: [row()], spec_fields: CATALOGUE,
        project_types: TYPES, project_scopes: SCOPES,
      });
      const body = (await requestById(db, ID))!;
      assert.deepEqual(body.specs, { fixtureCount: 3, floorNumber: 2 });
      assert.deepEqual(body.sitePhotos, ['https://x/site1.webp']);
      assert.deepEqual(body.inspirationPhotos, ['https://x/insp1.webp']);
      assert.deepEqual(body.trades, [7, 3], 'the trades lost the order the customer chose');
    });

  test('ONE STATEMENT FOR THE ROW AND ITS CHILDREN', async () => {
    resetProjectCatalogue(); resetScopeGroups();
    const seen: string[] = [];
    const db: Queryer = {
      query: async (sql) => {
        seen.push(sql);
        if (sql.includes('request_shown')) return { rows: [row()] };
        if (sql.includes('spec_fields')) return { rows: CATALOGUE };
        if (sql.includes('project_types')) return { rows: TYPES };
        return { rows: SCOPES };
      },
    };
    await requestById(db, ID);
    const board = seen.filter((s) => s.includes('request_shown'));
    assert.equal(board.length, 1, 'the body cost more than one read of the row');
    for (const child of ['request_trades', 'request_photos']) {
      assert.ok(board[0].includes(child), `${child} is not in the same statement`);
    }
    // The kinds are split in SQL, not in JS: a client rendering them in one
    // strip would show somebody's kitchen beside the kitchen they want.
    assert.ok(board[0].includes("p.kind = 'site'") && board[0].includes("p.kind = 'inspiration'"),
      'the photo kinds are not separated in the query');
  });
});

describe('the request page carries no handle on the household — and prints no state the view must not hold', () => {
  test('a row that says `pending` (a widened view) is printed `closed` and gets the public answers alone; the same row open gets every answer (rev, OC-3 LOW 4)', async () => {
    for (const [status, printed, keys] of [
      ['pending', 'closed', ['fixtureCount', 'floorNumber']],
      ['open', 'open', ['budgetNote', 'fixtureCount', 'floorNumber']],
    ] as const) {
      resetProjectCatalogue(); resetScopeGroups();
      const db = answering({
        request_shown: [{
          id: ID, slug: 'plumbing-riyadh-7h3k9q', details: 'تسريب في المطبخ', city_id: 3, region_id: 1,
          district_id: 42, project_type_key: 'plumbing', contract_scope: 'labourOnly', budget_min: null,
          budget_max: null, is_urgent: false, applications_count: 0, views: 0, status,
          published_at: new Date('2026-03-04T09:00:00Z'), trades: [], site_photos: [], inspiration_photos: [],
          specs: { fixtureCount: 3, floorNumber: 2, budgetNote: 'اتصل بعد العصر' },
        }],
        spec_fields: CATALOGUE, project_types: TYPES, project_scopes: SCOPES,
      });
      const body = (await requestById(db, ID))!;
      assert.equal(body.status, printed, status);
      assert.deepEqual(Object.keys(body.specs).sort(), keys, `${status}: the answers`);
    }
  });
});

describe('the D2 route answers', () => {
  const serve = async (deps: Record<string, unknown> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('503 without a database, 404 for anything unresolvable', async () => {
    const bare = await serve();
    const res = await bare.inject({ method: 'GET', url: '/api/v1/requests/anything' });
    await bare.close();
    assert.equal(res.statusCode, 503);

    const app = await serve({ db: answering({ request_shown: [], slug_resolve: [{ id: null }] }) });
    const miss = await app.inject({ method: 'GET', url: '/api/v1/requests/nothing-here' });
    await app.close();
    assert.equal(miss.statusCode, 404);
  });

  test('a malformed uuid never reaches a ::uuid cast', async () => {
    const seen: string[] = [];
    const db: Queryer = {
      query: async (sql) => { seen.push(sql); return { rows: [] }; },
    };
    await resolveRequest(db, "'; DROP TABLE requests--");
    assert.ok(!seen[0].includes('id = $1::uuid'),
      `a malformed address reached the uuid cast: ${seen[0]}`);
    assert.ok(seen[0].includes('slug = $1'));
  });

  test('A LEGACY ADDRESS IS CHECKED AGAINST THE VIEW AGAIN, then 301s', async () => {
    let call = 0;
    const db: Queryer = {
      query: async () => {
        call += 1;
        if (call === 1) return { rows: [] };                 // not a canonical slug
        if (call === 2) return { rows: [{ id: ID }] };        // slug_resolve finds it
        return { rows: [] };                                  // the view declines
      },
    };
    assert.equal(await resolveRequest(db, '2026-01-02 10:00:00'), null);
    assert.equal(call, 3, 'the second look at the view was skipped');
  });

  test('and the response schema names no handle on the customer', () => {
    const declared = Object.keys(REQUEST_DETAIL_SCHEMA.properties as Record<string, unknown>);
    for (const gone of ['location', 'locationUrl', 'locationRaw', 'customerId',
                        'contactPhone', 'legacyKey', 'reviewNote']) {
      assert.ok(!declared.includes(gone), `the schema names ${gone}`);
    }
    assert.ok(declared.includes('cityId') && declared.includes('details'),
      `the schema was not read: ${declared}`);
  });

  // `status` WAS on the list above: a page echoing a status column would report whatever a widened
  // view let through — a pending or rejected project's state. It is published (H5-1b-2, then 0317,
  // the closed tab) and keeps that property by construction: the page reads `request_shown`, which
  // admits four states by name — open, closed, under way, finished — and never pending or rejected
  // (0317's db test reads the view's rows by state). Pinned here in the SQL the page issues.
  test('`status`: the project\'s own, read from the view of what a visitor may open — never another source', async () => {
    const seen: string[] = [];
    const db: Queryer = { query: async (sql: string) => { seen.push(sql); return { rows: [] }; } };
    await requestById(db, ID);
    const [page] = seen;
    assert.match(page, /FROM request_shown r/, 'the page reads another source than the shown view');
    assert.match(page, /r\.status::text AS status/, 'the page reports a status it does not read');
    assert.doesNotMatch(page, /'open' AS status/, 'the page still reports the open board\'s literal');
  });
});

describe('OFF THE OPEN BOARD a stranger reads what is declared public, and nothing else (the owner, 4 October 2026)', () => {
  test('every bounded answer and the free-text answers the decision leaves public; the access notes, the moving addresses and a free-text field added later are dropped unread — while the parties read them all', async () => {
    resetProjectCatalogue();
    const cat = await readCatalogue(answering({ spec_fields: [
      { owner_key: 'plumbing', key: 'fixtureCount', kind: 'integer', options: null, min_value: '0', max_value: '500' },
      { owner_key: 'plumbing', key: 'pipeMaterial', kind: 'choice', options: ['نحاس', 'بولي بروبلين'] },
      { owner_key: 'SITE', key: 'accessNotes', kind: 'text', options: null },
      { owner_key: 'SITE', key: 'hasParking', kind: 'boolean', options: null },
      { owner_key: 'TIMELINE', key: 'hardDeadline', kind: 'text', options: null },
      { owner_key: 'COMMON', key: 'buildingType', kind: 'text', options: null },
      { owner_key: 'COMMON', key: 'poolSize', kind: 'text', options: null },
      { owner_key: 'COMMON', key: 'fromCity', kind: 'text', options: null },
      { owner_key: 'COMMON', key: 'toCity', kind: 'text', options: null },
      // THE CANARY: a free-text field a later seed adds, named nowhere in the code.
      { owner_key: 'COMMON', key: 'gateCode', kind: 'text', options: null },
      { owner_key: 'COMMON', key: 'rooms', kind: 'multiChoice', options: ['غرفة', 'صالة'] },
      { owner_key: 'COMMON', key: 'budgetCap', kind: 'decimal', options: null, min_value: '0', max_value: '1000000' },
    ], project_types: TYPES }), 'project', 'project_types', 'family_key');
    const given = {
      fixtureCount: 3, pipeMaterial: 'نحاس', accessNotes: 'البيت فاضي أيام الأسبوع', hasParking: true,
      hardDeadline: 'قبل رمضان', buildingType: 'فيلا', poolSize: '4×8', fromCity: 'حي الملقا', toCity: 'حي النرجس',
      gateCode: '4471', rooms: ['غرفة'], budgetCap: 50000,
    };
    assert.deepEqual(filterRequestSpecs(cat, groups, 'plumbing', 'labourOnly', given), given, 'the parties do not read every answer');
    const { accessNotes: _notes, fromCity: _from, toCity: _to, gateCode: _canary, ...pub } = given;
    assert.deepEqual(publicOffBoardSpecs(cat, groups, 'plumbing', 'labourOnly', given), pub, 'a stranger reads more, or less, than is declared public');
    assert.deepEqual(publicOffBoardSpecs(cat, groups, null, 'labourOnly', given), {}, 'a project with no type has no answers, off the board as on it');
  });
});

describe('A STATE IS PRINTED ONLY IF THE VIEW MAY HOLD IT (rev, OC-3 LOW 4)', () => {
  test('the four `request_shown` holds pass as themselves; anything else is `closed`, never itself and never `open`', () => {
    for (const s of ['open', 'closed', 'inProgress', 'completed']) assert.equal(shownState(s), s);
    for (const s of ['pending', 'rejected', 'archived', '', null, undefined, 3]) assert.equal(shownState(s), 'closed', String(s));
  });
});

// W-8g: the app's saved projects screen skipped, on Firebase, a request whose customer the caller blocked, by the
// customer's number — which D2 does not send. So D2 answers the one bit: whether the caller blocked the customer, from
// the caller's own `blocks` rows, the direction D1's clause reads. Never the customer.
describe('W-8g: WHETHER THE CALLER BLOCKED THE CUSTOMER — one boolean from the caller\'s own block, never the customer', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: ID, slug: 'plumbing-riyadh-7h3k9q', details: 'تسريب في المطبخ', city_id: 3, project_type_key: 'plumbing',
    contract_scope: 'labourOnly', status: 'open', published_at: new Date('2026-03-04T09:00:00Z'), specs: {},
    trades: [], site_photos: [], inspiration_photos: [], ...over,
  });

  test('the statement asks the caller\'s own block of the project\'s customer, in one direction, and selects no customer', async () => {
    const seen: string[] = [];
    const db: Queryer = { query: async (sql: string) => { seen.push(sql); return { rows: [] }; } };
    await requestById(db, ID);
    const [page] = seen;
    const clause = /EXISTS \(SELECT 1 FROM blocks bl\s+WHERE ([\s\S]*?)\) AS customer_blocked_by_caller/.exec(page);
    assert.ok(clause, `the page does not ask the caller's blocks: ${page}`);
    assert.equal(clause[1].replace(/\s+/g, ' ').trim(), 'bl.blocker_id = app_account_id() AND bl.blocked_id = r.customer_id',
      'not the caller\'s own block of the customer — the other direction would tell a customer who blocked them');
    // The customer is read three times — by the party flag, by this one, and by «ملغي»'s party test (0390: the cancel time is
    // told to the customer and the hire it ended, so the caller is compared with the project's customer, on the table's own
    // row) — and selected by none: each is a comparison with the caller, never a column returned.
    assert.deepEqual(page.match(/[\w.]*customer_id[^,\n]*/g)?.map((m) => m.replace(/\s+/g, ' ').trim()),
      ['r.customer_id = app_account_id()', 'r.customer_id) AS customer_blocked_by_caller', 'q.customer_id = app_account_id()'],
      'the customer is read somewhere else, or selected');
  });

  test('true for a row that says so, false for one that does not or says nothing; and on the wire through the schema', async () => {
    const at = async (over: Record<string, unknown>) => (await requestById(answering({
      request_shown: [row(over)], spec_fields: CATALOGUE, project_types: TYPES, project_scopes: SCOPES,
    }), ID))!.customerBlockedByCaller;
    assert.equal(await at({ customer_blocked_by_caller: true }), true);
    assert.equal(await at({ customer_blocked_by_caller: false }), false);
    assert.equal(await at({}), false, 'a row without the column read as blocked');
    assert.equal(await at({ customer_blocked_by_caller: null }), false);
    // A property the schema does not declare is dropped by the serialiser, silently: the route would answer without it.
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: REQUEST_DETAIL_SCHEMA } } },
      async () => ({ id: ID, details: '', status: 'open', publishedAt: 'p', specs: {}, trades: [], customerBlockedByCaller: true, posterRating: { average: null, count: 0 },
        posterReviews: { items: [], nextCursor: null } }));
    assert.equal((await app.inject({ method: 'GET', url: '/x' })).json().customerBlockedByCaller, true, 'the schema dropped it');
    await app.close();
  });
  test('G2 (0382): the customer\'s stars — shaped from the door\'s two columns, and on the wire through the schema', async () => {
    const at = async (over: Record<string, unknown>) => (await requestById(answering({
      request_shown: [row(over)], spec_fields: CATALOGUE, project_types: TYPES, project_scopes: SCOPES,
    }), ID))!.posterRating;
    // pg answers a numeric as a string; an unrated customer as NULL and 0.
    assert.deepEqual(await at({ rating_average: '4.25', rating_count: 2 }), { average: 4.25, count: 2 });
    assert.deepEqual(await at({ rating_average: null, rating_count: 0 }), { average: null, count: 0 });
    // Read from the door, by the project — never by the customer.
    const seen: string[] = [];
    await requestById({ query: async (sql: string) => { seen.push(sql); return { rows: [] }; } } as unknown as Queryer, ID);
    assert.match(seen[0], /CROSS JOIN LATERAL request_poster_rating\(r\.id\) pr/);
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: REQUEST_DETAIL_SCHEMA } } }, async () => ({ id: ID, details: '', status: 'open', publishedAt: 'p',
      specs: {}, trades: [], posterRating: { average: 4.25, count: 2, customerId: 'leak' }, posterReviews: { items: [], nextCursor: null } }));
    const body = (await app.inject({ method: 'GET', url: '/x' })).json();
    assert.deepEqual(body.posterRating, { average: 4.25, count: 2 }, 'the schema dropped the rating, or let another key through');
    await app.close();
  });

  test('G2\'s list (0391): D2\'s jsonb shaped as the page\'s rows are — ISO times, the cursor from the last row kept — and on the wire, nothing of the reviewer', async () => {
    resetProjectCatalogue(); resetScopeGroups();
    // As jsonb renders a row of request_poster_reviews: numbers as numbers, times with microseconds and an offset.
    const jsonbRow = (i: number, extra: Record<string, unknown> = {}) => ({
      id: `01890a5d-ac96-774b-bcce-b30209a00${String(100 + i)}`, rate: 4.5, body: `تعليق ${i}`, reply: null, replied_at: null,
      written_at: `2026-11-0${9 - i}T10:00:00.123456+00:00`, legacy: false, sort_key: `2026-11-0${9 - i} 10:00:00.123456+00`, ...extra,
    });
    const at = async (rows: unknown[]) => (await requestById(answering({
      request_shown: [row({ poster_reviews: rows })], spec_fields: CATALOGUE, project_types: TYPES, project_scopes: SCOPES,
    }), ID))!.posterReviews;
    const four = [jsonbRow(1, { reply: 'رد', replied_at: '2026-11-09T11:00:00.5+00:00' }), jsonbRow(2), jsonbRow(3), jsonbRow(4)];
    const page = await at(four);
    assert.deepEqual(page.items.map((r) => [r.rate, r.body, r.reply, r.repliedAt, r.writtenAt, r.legacy]), [
      [4.5, 'تعليق 1', 'رد', '2026-11-09T11:00:00.500Z', '2026-11-08T10:00:00.123Z', false],
      [4.5, 'تعليق 2', null, null, '2026-11-07T10:00:00.123Z', false],
      [4.5, 'تعليق 3', null, null, '2026-11-06T10:00:00.123Z', false],
    ]);
    // The fourth says there is more; the cursor is the third's stored key, not its display value.
    assert.equal(page.nextCursor, encodeCursor('newest', '2026-11-06 10:00:00.123456+00', four[2].id));
    assert.deepEqual(await at(four.slice(0, 3)).then((p) => p.nextCursor), null);
    assert.deepEqual(await at([]), { items: [], nextCursor: null });
    // Asked for one more than it shows, in the same statement as the row.
    const seen: string[] = [];
    await requestById({ query: async (sql: string) => { seen.push(sql); return { rows: [] }; } } as unknown as Queryer, ID);
    assert.match(seen[0], /FROM request_poster_reviews\(r\.id, NULL, NULL, 4\) x\) AS poster_reviews/);
    // On the wire: a key the schema does not declare is dropped, the reviewer's above all.
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: REQUEST_DETAIL_SCHEMA } } }, async () => ({ id: ID, details: '', status: 'open', publishedAt: 'p',
      specs: {}, trades: [], posterRating: { average: 4.5, count: 1 },
      posterReviews: { items: [{ ...page.items[0], raterName: 'leak', raterId: 'leak', id: 'leak' }], nextCursor: null } }));
    const body = (await app.inject({ method: 'GET', url: '/x' })).json();
    assert.deepEqual(Object.keys(body.posterReviews.items[0]).sort(), ['body', 'legacy', 'rate', 'repliedAt', 'reply', 'writtenAt']);
    await app.close();
  });
});
