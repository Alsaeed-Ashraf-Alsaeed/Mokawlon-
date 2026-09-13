// منصة مقاولون — C7 and C8, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../src/properties.ts';
import { encodeCursor } from '../src/cursor.ts';
import {
  listIdeas, ideaByAddress, MAX_LIMIT, DEFAULT_LIMIT,
  IDEA_PAGE_SCHEMA, IDEA_ITEM_SCHEMA,
} from '../src/ideas.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099c0001';

function spy(rows: Record<string, unknown>[] = []) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

const photo = (over: Record<string, unknown> = {}) => ({
  id: ID, title: 'مجلس', note: 'تنفيذ كامل',
  image_url: 'https://files.mokawlon.com/public/images/a.webp',
  trade_ids: [7, 3], city_id: 3,
  created_at: new Date('2026-03-04T09:00:00Z'), sort_key: '2026-03-04 09:00:00+00',
  contractor_slug: 'abu-khalid-x7k2qp', contractor_name: 'أبو خالد',
  contractor_image_url: 'https://files.mokawlon.com/public/images/p.webp',
  contractor_verified: true, ...over,
});

describe('C7 publishes the maker, and never their number', () => {
  test('THE PHONE COMES OFF, and the account row is not even reachable', async () => {
    // Today's `IdeaPhoto` carries `contractorPhone` on a public grid of
    // photographs, with no action attached to it. The slug is what a reader
    // needs, and it is the address the migration created so that a phone would
    // stop being one.
    const { db, seen } = spy([photo({ phone: '+966500000000', account_id: ID })]);
    const page = await listIdeas(db);
    const item = page.items[0] as unknown as Record<string, unknown>;
    for (const gone of ['contractorPhone', 'phone', 'accountId', 'account_id']) {
      assert.equal(item[gone], undefined, `an idea published ${gone}`);
    }
    assert.equal(page.items[0].contractorSlug, 'abu-khalid-x7k2qp');

    // The join target carries no phone column at all, so this cannot regress by
    // someone adding a field to the mapper later.
    assert.ok(seen[0].sql.includes('contractor_directory'),
      'joined something other than the directory, which may carry a phone');
    assert.ok(!seen[0].sql.includes('JOIN accounts'), 'the account row is reachable');
  });

  test('THE JOIN IS INNER, unlike C3 — a photo with no maker is not shown', async () => {
    // C3 joins LEFT because a review is a rating that must still count even when
    // its author's row is withheld. A photograph is only ever an advertisement
    // for the person who made it, so one whose contractor the directory declines
    // — suspended, deleted, or not a contractor — is not published at all.
    const { db, seen } = spy([]);
    await listIdeas(db);
    const { sql } = seen[0];
    assert.ok(/\bJOIN contractor_directory\b/.test(sql), 'the directory is not joined');
    assert.ok(!/LEFT\s+JOIN contractor_directory/.test(sql),
      'work with no maker would be published');
  });
});

describe('C7 filters on the contractor, because a photo has neither field', () => {
  test('THE TRADE FILTER DOES NOT TOUCH THE DEAD COLUMN', async () => {
    // `contractor_portfolio.trade_ids` has no writer: the ETL's portfolio INSERT
    // does not name it, and the Firestore source has no
    // per-photo trade to fill it from. Measured on 20,000 rows, `@>` walked all
    // 20,000, removed all 20,000, and served an empty gallery with a 200 for a
    // trade that 186 photos matched. That is a correctness failure first.
    const { db, seen } = spy([]);
    await listIdeas(db, { trade: 7 });
    const { sql, params } = seen[0];
    assert.ok(sql.includes('contractor_trades'), 'the trade filter reads no account trade');
    assert.ok(!sql.includes('p.trade_ids'), 'the trade filter still reads the dead column');
    assert.ok(!sql.includes('@>'), 'a containment operator survives');
    assert.ok(params.includes(7), 'the trade never reached the statement');
  });

  test('THE CITY FILTER SELECTS ON THE DIRECTORY, not on the photo', async () => {
    const { db, seen } = spy([]);
    await listIdeas(db, { city: 3 });
    const { sql, params } = seen[0];
    assert.ok(sql.includes('d.city_id'), 'the city filter does not read the directory');
    assert.ok(!sql.includes('p.city_id'), 'the city filter still reads the dead column');
    assert.ok(params.includes(3), 'the city never reached the statement');
  });

  test('WHAT IS FILTERED IS WHAT IS SHOWN — both come from the account', async () => {
    // Filtering on one field and publishing another is how a page shows a photo
    // that does not match the filter that found it.
    const { db, seen } = spy([photo()]);
    const page = await listIdeas(db, { trade: 7, city: 3 });
    const { sql } = seen[0];
    assert.ok(sql.includes('FROM contractor_trades ct WHERE ct.account_id = p.account_id'),
      'the published trades do not come from the account');
    assert.ok(sql.includes('d.city_id'), 'the published city does not come from the account');
    assert.deepEqual(page.items[0].tradeIds, [7, 3], 'the aggregate lost its order');
    assert.equal(page.items[0].cityId, 3);
  });

  test('an always-null field is not published', async () => {
    // `completed_on` and `project_value` have no writer either. A field null for
    // every row that exists is a promise about a shape the data never had.
    const { db, seen } = spy([photo({ completed_on: new Date('2026-02-01'), project_value: 9 })]);
    const page = await listIdeas(db);
    const item = page.items[0] as unknown as Record<string, unknown>;
    assert.equal(item.completedOn, undefined, 'an always-null field was published');
    assert.equal(item.projectValue, undefined, 'a value with no declared unit was published');
    for (const col of ['completed_on', 'project_value']) {
      assert.ok(!seen[0].sql.includes(col), `${col} is still selected`);
    }
  });
});

describe('C7 pages the way every other board does', () => {
  test('hidden work stays hidden, and the clause is written out', async () => {
    // It is the predicate of both partial indexes this query can reach, and the
    // planner will not infer it from anything else.
    const { db, seen } = spy([]);
    await listIdeas(db);
    assert.ok(seen[0].sql.includes('NOT p.is_hidden'),
      'hidden work would be published, and no partial index is reached');
  });

  test('the cap is bounded and n+1 is read, not served', async () => {
    const many = Array.from({ length: 4 }, (_, i) => photo({ id: `${ID}${i}` }));
    const { db } = spy(many);
    const page = await listIdeas(db, { limit: 3 });
    assert.equal(page.items.length, 3, 'the probe row was served');
    assert.ok(page.nextCursor !== null, 'a full page minted no cursor');

    const { db: db2, seen } = spy([]);
    await listIdeas(db2, { limit: MAX_LIMIT + 900 });
    assert.equal(seen[0].params[seen[0].params.length - 1], MAX_LIMIT + 1,
      'the cap was not clamped');

    const { db: db3, seen: s3 } = spy([]);
    await listIdeas(db3);
    assert.equal(s3[0].params[s3[0].params.length - 1], DEFAULT_LIMIT + 1,
      'the default is not the documented one');
  });

  test('a short page mints no cursor, and a mangled one is refused', async () => {
    const { db } = spy([photo()]);
    assert.equal((await listIdeas(db, { limit: 3 })).nextCursor, null);

    const { db: db2 } = spy([]);
    await assert.rejects(() => listIdeas(db2, { cursor: 'not-a-cursor' }),
      'a mangled cursor silently served page one');
  });

  test('the cursor is a keyset on the pair, never an offset', async () => {
    const { db, seen } = spy([]);
    await listIdeas(db, { cursor: encodeCursor('newest', '2026-03-04 09:00:00+00', ID) });
    const { sql } = seen[0];
    assert.ok(sql.includes('(p.created_at, p.id) <'), 'the keyset is not a tuple comparison');
    assert.ok(!/\bOFFSET\b/.test(sql), 'an offset survives');
  });
});

describe('C8 resolves the address the old site minted', () => {
  // The live id is `encodeURIComponent(imageUrl)`, and a Firebase Storage URL
  // carries `%2F` in its object path — so the stored id contains `%252F`, and a
  // router that decodes the segment hands back `%2F`: one decode short of the
  // URL and one decode past the id. Decoding again produced a literal `/`,
  // matched no photo, and 404'd every `/ideas/[id]` page on the live site.
  const RAW = 'https://firebasestorage.googleapis.com/v0/b/m/o/images%2Fa.jpg?alt=media';
  const STORED = encodeURIComponent(RAW);

  test('a uuid is matched as an id and says so', async () => {
    const { db, seen } = spy([photo()]);
    const hit = await ideaByAddress(db, ID);
    assert.equal(hit?.matchedBy, 'id');
    assert.ok(seen[0].sql.includes('p.id = $1::uuid'), 'a uuid took the legacy arm');
  });

  test('THE DECODED FORM AND THE STORED FORM ARE BOTH TRIED', async () => {
    // What the router hands over is `RAW`; what the column holds is `STORED`.
    // Matching only what arrived is the bug that 404'd the whole gallery.
    const { db, seen } = spy([photo()]);
    const hit = await ideaByAddress(db, RAW);
    assert.equal(hit?.matchedBy, 'legacy');
    const tried = seen[0].params[0] as string[];
    assert.ok(tried.includes(STORED), 'the stored spelling was never tried');
    assert.ok(tried.includes(RAW), 'the arriving spelling was never tried');
    assert.ok(STORED.includes('%252F'), 'the fixture lost the double escape it exists for');
  });

  test('an id that is already stored-shaped is not double-encoded away', async () => {
    const { db, seen } = spy([]);
    await ideaByAddress(db, STORED);
    const tried = seen[0].params[0] as string[];
    assert.ok(tried.includes(STORED), 'the stored spelling was re-encoded past itself');
  });

  test('IT IS MATCHED AS AN OPAQUE STRING — never parsed, decoded or rewritten', async () => {
    const { db, seen } = spy([]);
    await ideaByAddress(db, RAW);
    const { sql } = seen[0];
    assert.ok(sql.includes('p.legacy_photo_id = ANY($1::text[])'),
      'the legacy id is not matched as a plain string');
    for (const bad of ['like', 'LIKE', 'similarity', 'replace(', 'decode']) {
      assert.ok(!sql.includes(bad), `the legacy address is being ${bad}-ed`);
    }
  });

  test('a shared image URL resolves deterministically, newest first', async () => {
    // The unique index is `(account_id, image_url)`, so two contractors may
    // publish the same URL: two rows, one legacy id. The old sweep took whatever
    // it met first.
    const { db, seen } = spy([photo()]);
    await ideaByAddress(db, RAW);
    const { sql } = seen[0];
    assert.ok(sql.includes('ORDER BY p.created_at DESC, p.id DESC'), 'the pick is not ordered');
    assert.ok(/LIMIT 1\b/.test(sql), 'more than one row can come back');
  });

  test('hidden work is not reachable by its address either', async () => {
    for (const address of [ID, RAW]) {
      const { db, seen } = spy([]);
      await ideaByAddress(db, address);
      assert.ok(seen[0].sql.includes('NOT p.is_hidden'), `${address} reaches hidden work`);
    }
  });

  test('a miss is null, not a throw', async () => {
    const { db } = spy([]);
    assert.equal(await ideaByAddress(db, ID), null);
    assert.equal(await ideaByAddress(db, RAW), null);
  });
});

describe('the routes serve the schema and nothing else', () => {
  const boot = async (rows: Record<string, unknown>[]) => {
    const { db } = spy(rows);
    const app = await buildServer({ probes: [], keys: [], db });
    return app;
  };

  test('THE SERIALISER DROPS WHAT THE SCHEMA DOES NOT NAME', async () => {
    // `fast-json-stringify` drops undeclared keys at every level. That is the
    // last line, not the first — the mapper already never builds them.
    const app = await boot([photo({ phone: '+966500000000', project_value: 9 })]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ideas' });
    assert.equal(res.statusCode, 200);
    const item = res.json().items[0] as Record<string, unknown>;
    for (const gone of ['phone', 'contractorPhone', 'projectValue', 'completedOn']) {
      assert.equal(item[gone], undefined, `the route served ${gone}`);
    }
    assert.equal(item.contractorSlug, 'abu-khalid-x7k2qp');
    await app.close();
  });

  test('AN UNKNOWN FILTER IS REFUSED, not silently dropped', async () => {
    // A dropped filter does not fail closed on a listing, it WIDENS: the caller
    // receives every trade and the page renders it as the answer.
    const app = await boot([]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ideas?trades=7' });
    assert.equal(res.statusCode, 400, 'a misspelled filter was ignored and the page widened');
    await app.close();
  });

  test('a mangled cursor is 400 and names itself', async () => {
    const app = await boot([]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ideas?cursor=nonsense' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'bad_cursor');
    await app.close();
  });

  test('THE ROUTER HANDS THE PARAM OVER DECODED — measured, not assumed', async () => {
    // The whole reason `ideaByAddress` re-encodes. If this ever stops being
    // true the re-encode becomes the bug instead of the fix, and this is where
    // that shows up.
    const RAW = 'https://firebasestorage.googleapis.com/v0/b/m/o/images%2Fa.jpg?alt=media';
    const { db, seen } = spy([]);
    const app = await buildServer({ probes: [], keys: [], db });
    await app.inject({ method: 'GET', url: `/api/v1/ideas/${encodeURIComponent(RAW)}` });
    const tried = seen[0].params[0] as string[];
    assert.ok(tried.includes(RAW),
      'the router no longer decodes the segment; the re-encode is now the bug');
    assert.ok(tried.includes(encodeURIComponent(RAW)), 'the stored spelling was not tried');
    await app.close();
  });

  test('a legacy address is answered with a 301 and no body', async () => {
    // Redirect hygiene: a crawler or cache should learn the canonical address.
    // This asserted that the reply withheld the Firebase Storage host, which was
    // protecting a string every idea card already carries — `image_url` is stored
    // verbatim and published as `imageUrl`, including by this route's own 200
    // arm. That assertion is gone rather than weakened; see the route comment.
    const app = await boot([photo()]);
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/ideas/${encodeURIComponent('https://firebasestorage.googleapis.com/o/a.jpg')}`,
    });
    assert.equal(res.statusCode, 301);
    assert.equal(res.headers.location, `/api/v1/ideas/${ID}`);
    assert.equal(res.json().error.code, 'moved');
    assert.equal(res.json().id, undefined, 'a redirect carried the item as well');
    await app.close();
  });

  test('a uuid is served 200, not redirected', async () => {
    const app = await boot([photo()]);
    const res = await app.inject({ method: 'GET', url: `/api/v1/ideas/${ID}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().id, ID);
    await app.close();
  });

  test('an unknown address is 404', async () => {
    const app = await boot([]);
    const res = await app.inject({ method: 'GET', url: `/api/v1/ideas/${ID}` });
    assert.equal(res.statusCode, 404);
    await app.close();
  });

  test('without a database both answer 503, never an empty gallery', async () => {
    const app = await buildServer({ probes: [], keys: [] });
    for (const url of ['/api/v1/ideas', `/api/v1/ideas/${ID}`]) {
      const res = await app.inject({ method: 'GET', url });
      assert.equal(res.statusCode, 503, `${url} answered without a database`);
    }
    await app.close();
  });

  test('the two schemas name the same item shape', async () => {
    assert.deepEqual(IDEA_PAGE_SCHEMA.properties.items.items, IDEA_ITEM_SCHEMA,
      'the gallery and the detail page can disagree about what a photo is');
  });
});
