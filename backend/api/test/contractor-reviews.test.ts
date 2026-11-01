// منصة مقاولون — C3 and C4, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import {
  contractorReviews, contractorPhotos, CRITERIA, MAX_LIMIT,
  REVIEW_PAGE_SCHEMA, PHOTO_PAGE_SCHEMA,
} from '../../core/src/contractor-reviews.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099c0001';
const LEAK = '+9665XXXXXXXX';

function spy(rows: Record<string, unknown>[] = []) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

const review = (over: Record<string, unknown> = {}) => ({
  id: ID, rate: '4.5', body: 'عمل ممتاز', reply: null, replied_at: null,
  written_at: new Date('2026-03-04T09:00:00Z'), legacy: false,
  criteria: { workmanship: 5, punctuality: 4 }, rater_name: 'خالد',
  sort_key: '2026-03-04 09:00:00+00', ...over,
});

describe('C3 names the reviewer and never identifies them', () => {
  test('THE RATER ID NEVER LEAVES, and the name does', async () => {
    // A uuid is a perfect grouping key — anyone could collect every review one
    // person has written across every contractor. A name is what the reader
    // needs and is a poor handle.
    const { db } = spy([review({ rater_id: ID, subject_id: ID, engagement_id: ID })]);
    const page = await contractorReviews(db, ID);
    const item = page.items[0] as unknown as Record<string, unknown>;
    for (const gone of ['raterId', 'rater_id', 'subjectId', 'subject_id',
                        'engagementId', 'engagement_id']) {
      assert.equal(item[gone], undefined, `a review published ${gone}`);
    }
    assert.equal(page.items[0].raterName, 'خالد', 'the reviewer has no name');
  });

  test('IT JOINS LEFT, so a review is never dropped for want of a name', async () => {
    // An INNER join would silently drop a review whose author row the RLS policy
    // declines. A missing name is a display problem; a missing review is a
    // rating the page does not account for.
    const { db, seen } = spy([review({ rater_name: null })]);
    const page = await contractorReviews(db, ID);
    assert.ok(seen[0].sql.includes('LEFT JOIN accounts'),
      'the reviewer join is not LEFT, so an invisible author drops the review');
    assert.equal(page.items.length, 1, 'a nameless review was dropped');
    assert.equal(page.items[0].raterName, '');
  });

  test('CRITERIA IS FILTERED TO THE FOUR THE ENUM DECLARES', async () => {
    // Unlike `specs`, this key set is closed and enforced by the database, so it
    // is declarable — and anything outside it is dropped rather than published.
    const { db } = spy([review({
      criteria: { workmanship: 5, punctuality: 4, callMe: LEAK, injected: 9 },
    })]);
    const page = await contractorReviews(db, ID);
    assert.deepEqual(page.items[0].criteria, { workmanship: 5, punctuality: 4 });
    for (const k of Object.keys(page.items[0].criteria)) {
      assert.ok((CRITERIA as readonly string[]).includes(k), `${k} is not a declared criterion`);
    }
  });

  test('scores arrive as numbers, not as the strings pg hands back', async () => {
    const { db } = spy([review({ rate: '4.5', criteria: { workmanship: '5' } })]);
    const page = await contractorReviews(db, ID);
    assert.equal(typeof page.items[0].rate, 'number');
    assert.equal(page.items[0].rate, 4.5);
    assert.equal(typeof page.items[0].criteria.workmanship, 'number');
  });

  test('THE SUBJECT IS BOUND AND THE CURSOR IS A PARAMETER', async () => {
    const { db, seen } = spy([review()]);
    await contractorReviews(db, ID, { cursor: encodeCursor('newest', '2026-01-01 00:00:00+00', ID), limit: 5 });
    assert.equal(seen[0].params[0], ID, 'the subject is not the first parameter');
    assert.ok(seen[0].sql.includes('r.subject_id = $1::uuid'));
    assert.ok(seen[0].sql.includes('(r.written_at, r.id) < ('),
      'the keyset is not a two-term tuple, so a tie loses rows');
    assert.equal(seen[0].params[seen[0].params.length - 1], 6, 'the cap is not asked as n+1');
  });

  test('a mangled cursor is refused, not ignored', async () => {
    const { db } = spy([]);
    await assert.rejects(() => contractorReviews(db, ID, { cursor: 'not-a-cursor' }));
  });
});

describe('C4 pages one contractor s work', () => {
  const photo = (over: Record<string, unknown> = {}) => ({
    id: ID, title: 'مجلس', note: 'تنفيذ كامل', image_url: 'https://x/1.webp',
    trade_ids: [7, 3], city_id: 3, completed_on: new Date('2026-02-01T00:00:00Z'),
    created_at: new Date('2026-03-04T09:00:00Z'), sort_key: '2026-03-04 09:00:00+00',
    ...over,
  });

  test('HIDDEN WORK STAYS HIDDEN, and the clause is written out', async () => {
    // `is_hidden` is the owner's own switch. It is also the predicate of two
    // PARTIAL indexes, which the planner will not infer from anything else.
    const { db, seen } = spy([photo()]);
    await contractorPhotos(db, ID);
    assert.ok(seen[0].sql.includes('NOT p.is_hidden'),
      'a hidden portfolio item would be published, and no partial index is reached');
  });

  test('PROJECT VALUE IS NOT PUBLISHED, because its unit is unsettled', async () => {
    // bigint with no unit stated anywhere in the schema — `hourly_rate_minor`
    // documents itself as halalas and this column does not.
    const { db, seen } = spy([photo({ project_value: 250000 })]);
    const page = await contractorPhotos(db, ID);
    const item = page.items[0] as unknown as Record<string, unknown>;
    assert.equal(item.projectValue, undefined, 'a value with no declared unit was published');
    assert.ok(!seen[0].sql.includes('project_value'), 'the column is still selected');
  });

  test('TRADES AND CITY ARE THE PHOTOGRAPH S OWN, falling back to the account s', async () => {
    // This asserted the opposite twice, and both were right at the time.
    //
    // It first read `p.trade_ids`/`p.city_id` as the photograph's, when nothing
    // wrote them — `[]` and `null` for every row in existence. The assertion
    // became "read the account, never the photo column". YOUR-STEPS AP then
    // answered "make them useful" and `0203` made the columns an OVERRIDE, so
    // the rule is now: the photograph when it says, the account when it does not.
    //
    // A fake db returns whatever it is handed, so it cannot tell the sources
    // apart by VALUE; the discriminator is the shape of the statement.
    // `contractor-reviews.db.test.ts` holds the behaviour against real rows.
    const { db, seen } = spy([photo()]);
    const page = await contractorPhotos(db, ID);
    const { sql } = seen[0];

    assert.ok(sql.includes("CASE WHEN p.trade_ids <> '{}'"),
      'a tagged photograph is not judged on its own tags');
    assert.ok(sql.includes('contractor_trades'), 'an untagged one does not fall back to the account');
    assert.ok(sql.includes('coalesce(p.city_id'), 'the city does not fall back');
    assert.deepEqual(page.items[0].tradeIds, [7, 3], 'the aggregate lost its order');
  });

  test('completedOn is published again, because the column has a reader now', async () => {
    // Dropped as null for every row in existence — true of a column with no
    // writer, and not true of one `0203` gave a meaning.
    // A STRING: the statement asks for `completed_on::text`, because a DATE
    // parsed in JS lands at LOCAL midnight and toISOString then gives the
    // previous day east of UTC. Measured; Riyadh is UTC+3.
    const { db, seen } = spy([photo({ completed_on: '2026-02-01' })]);
    const page = await contractorPhotos(db, ID);
    assert.equal(page.items[0].completedOn, '2026-02-01');
    assert.ok(seen[0].sql.includes('p.completed_on'), 'the column is not selected');
    const { db: db2 } = spy([photo({ completed_on: null })]);
    assert.equal((await contractorPhotos(db2, ID)).items[0].completedOn, null,
      'an absent date is a gap rather than a null');
  });

  test('the cap is bounded and n+1 is read, not served', async () => {
    const many = Array.from({ length: 4 }, (_, i) => photo({ id: `${ID}${i}` }));
    const { db } = spy(many);
    const page = await contractorPhotos(db, ID, { limit: 3 });
    assert.equal(page.items.length, 3, 'the probe row was served');
    assert.ok(page.nextCursor !== null, 'a full page minted no cursor');

    const { db: db2, seen } = spy([]);
    await contractorPhotos(db2, ID, { limit: MAX_LIMIT + 900 });
    assert.equal(seen[0].params[seen[0].params.length - 1], MAX_LIMIT + 1,
      'the cap was not clamped');
  });
});

describe('the C3 and C4 routes answer', () => {
  const serve = async (deps: Record<string, unknown> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('503 without a database, on both', async () => {
    const bare = await serve();
    for (const s of ['reviews', 'photos']) {
      const res = await bare.inject({ method: 'GET', url: `/api/v1/contractors/${ID}/${s}` });
      assert.equal(res.statusCode, 503, `${s} answered ${res.statusCode}`);
    }
    await bare.close();
  });

  test('A MANGLED CURSOR IS 400 AND NAMES ITSELF', async () => {
    // Answering page one would restart a caller's pagination silently.
    //
    // THE CONTRACTOR HAS TO RESOLVE FIRST. My first version handed the route an
    // empty fake, so `resolveContractor` returned null and the reply was 404 —
    // green on the status being "not 200" and measuring nothing about cursors.
    // The route's own order is resolve, then page, and a test for the second
    // step has to get past the first.
    const db: Queryer = {
      query: async (sql) => ({
        rows: sql.includes('accounts') || sql.includes('contractor_directory')
          ? [{ id: ID, slug: 'khalid-riyadh-7h3k9q' }] : [],
      }),
    };
    const app = await serve({ db });
    const res = await app.inject({
      method: 'GET', url: `/api/v1/contractors/${ID}/reviews?cursor=rubbish` });
    await app.close();
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'bad_cursor');
  });

  test('an unknown query key is refused, not dropped', async () => {
    const { db } = spy([]);
    const app = await serve({ db });
    const res = await app.inject({
      method: 'GET', url: `/api/v1/contractors/${ID}/photos?hidden=1` });
    await app.close();
    assert.equal(res.statusCode, 400);
  });

  test('the schemas declare the four criteria and no handle on anybody', () => {
    const r = REVIEW_PAGE_SCHEMA.properties.items.items.properties;
    assert.deepEqual(
      Object.keys(r.criteria.properties as Record<string, unknown>).sort(),
      [...CRITERIA].sort(), 'the schema and the criterion enum disagree');
    for (const gone of ['raterId', 'subjectId', 'engagementId']) {
      assert.ok(!(gone in r), `the review schema names ${gone}`);
    }
    const p = PHOTO_PAGE_SCHEMA.properties.items.items.properties;
    for (const gone of ['projectValue', 'accountId', 'isHidden']) {
      assert.ok(!(gone in p), `the photo schema names ${gone}`);
    }
    assert.ok('imageUrl' in p, 'the photo schema was not read');
  });
});
