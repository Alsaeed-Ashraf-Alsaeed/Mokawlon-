// منصة مقاولون — C6, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import {
  contractorGeo, MIN_FOR_PAGE, GEO_INDEX_SCHEMA, GROUPED_BY,
} from '../../core/src/contractor-geo.ts';
import { CONTRACTOR_FILTERS, CONTRACTOR_QUERY_SCHEMA } from '../../core/src/contractors.ts';

/** A fake that answers each statement in turn, so the three are distinguishable. */
function spy(...results: Record<string, unknown>[][]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      seen.push({ sql, params });
      return { rows: results[seen.length - 1] ?? [] };
    },
  };
  return { db, seen };
}

const city = (over: Record<string, unknown> = {}) =>
  ({ city_id: 3, name_ar: 'الرياض', region_id: 1, n: '42', ...over });
const pair = (over: Record<string, unknown> = {}) =>
  ({ city_id: 3, trade_id: 7, label: 'سباكة', n: '9', ...over });

describe('C6 counts what the sweep counted, in the database', () => {
  test('THE FLOOR IS EXPORTED AND NOT APPLIED', async () => {
    // The sitemap wants the pairs above it; the directory wants every pair that
    // exists, because that is its filter list — and a filter offered for a pair
    // that finds nothing is worse than a pair with one contractor in it.
    assert.equal(MIN_FOR_PAGE, 2);
    const { db, seen } = spy([city()], [pair({ n: '1' })], [{ n: '0' }]);
    const geo = await contractorGeo(db);
    assert.equal(geo.pairs.length, 1, 'a pair below the floor was dropped by the endpoint');
    assert.equal(geo.pairs[0].count, 1);
    for (const { sql } of seen) {
      assert.ok(!/HAVING/i.test(sql), 'a floor was pushed into SQL');
    }
  });

  test('IT COUNTS ONE CONTRACTOR ONCE PER PAIR, by the primary key', async () => {
    // `geoIndex.ts` kept a `seen` Set because a contractor can list the same
    // trade twice. `contractor_trades`' PK is `(account_id, trade_id)`, so a
    // duplicate cannot be stored — `count(*)` equals `count(DISTINCT account_id)`
    // by construction, and the db suite holds that against the real key.
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    assert.ok(seen[1].sql.includes('contractor_trades'), 'the pairs read no trade table');
    assert.ok(!/DISTINCT/i.test(seen[1].sql), 'a DISTINCT stands in for the key');
  });

  test('FREETEXT CANNOT REACH IT, because the join is to the taxonomy', async () => {
    // `services` mixed labels with free text — one account stores its whole
    // company bio, phone number included, as a "service". The sweep filtered
    // against a KNOWN_TRADES set; here `contractor_trades.trade_id` is a FK and
    // freetext lives in `contractor_profiles.services_freetext`.
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    assert.ok(seen[1].sql.includes('JOIN trades t'), 'the trade name is not taken from the taxonomy');
    assert.ok(!seen[1].sql.includes('services_freetext'), 'freetext reaches the landing pages');
  });

  test('the population is the directory, not every account', async () => {
    // Narrower than `wasCustomer == false`: also excludes suspended, deleted and
    // canary accounts, so a suspended contractor stops counting toward a city
    // page they can no longer be found on.
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    for (const { sql } of seen) {
      assert.ok(sql.includes('contractor_directory'), 'a statement read something wider');
      assert.ok(!/FROM accounts\b/.test(sql), 'a statement read accounts directly');
    }
  });
});

describe('C6 reports the unplaced instead of dropping them', () => {
  test('THE THIRD STATEMENT EXISTS, and it counts the null city', async () => {
    // `geoIndex.ts` did `if (!city) continue` and the number went nowhere, so
    // the index silently described a subset of the directory.
    const { db, seen } = spy([city()], [pair()], [{ n: '451' }]);
    const geo = await contractorGeo(db);
    assert.equal(geo.unplaced, 451);
    assert.equal(seen.length, 3, 'the unplaced count was not asked for');
    assert.ok(seen[2].sql.includes('city_id IS NULL'));
  });

  test('AND IT IS SKIPPED FOR ONE CITY, because it is not that city s number', async () => {
    const { db, seen } = spy([city()], [pair()]);
    const geo = await contractorGeo(db, 3);
    assert.equal(seen.length, 2, 'the global unplaced figure was fetched beside one city');
    assert.equal(geo.unplaced, 0);
    assert.ok(seen[0].params.includes(3), 'the city never reached the statement');
    assert.ok(seen[1].params.includes(3), 'the pairs were not narrowed to the city');
  });

  test('a non-integer city is ignored rather than half-applied', async () => {
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db, Number.NaN);
    assert.equal(seen.length, 3, 'a bad city narrowed the query anyway');
    assert.equal(seen[0].params.length, 0);
  });
});

describe('C6 orders and shapes what it returns', () => {
  test('busiest first, with a total order', async () => {
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    assert.ok(seen[0].sql.includes('ORDER BY count(*) DESC, d.city_id'));
    assert.ok(seen[1].sql.includes('ORDER BY count(*) DESC, d.city_id, ct.trade_id'));
  });

  test('counts arrive as numbers, not as the strings pg hands back', async () => {
    // `count(*)` is bigint and node-postgres gives it as a string; a response
    // schema typed `integer` would then serialise it wrongly or drop it.
    const { db } = spy([city({ n: '42' })], [pair({ n: '9' })], [{ n: '451' }]);
    const geo = await contractorGeo(db);
    assert.strictEqual(geo.cities[0].count, 42);
    assert.strictEqual(geo.pairs[0].count, 9);
    assert.strictEqual(geo.unplaced, 451);
  });

  test('a city with no region is null, not zero', async () => {
    const { db } = spy([city({ region_id: null })], [], [{ n: '0' }]);
    assert.equal((await contractorGeo(db)).cities[0].regionId, null);
  });
});

describe('the route serves the schema and nothing else', () => {
  const boot = async (...r: Record<string, unknown>[][]) => {
    const { db } = spy(...r);
    return buildServer({ probes: [], keys: [], db });
  };

  test('the index comes back whole', async () => {
    const app = await boot([city()], [pair()], [{ n: '451' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.cities[0].name, 'الرياض');
    assert.equal(body.pairs[0].tradeName, 'سباكة');
    assert.equal(body.unplaced, 451);
    await app.close();
  });

  test('GEO IS NOT READ AS A SLUG, though a contractor could be called that', async () => {
    // find-my-way prefers a static segment over a parametric one, so
    // `/contractors/geo` cannot fall through to `/contractors/:slugOrId`. Worth
    // asserting rather than trusting: the two routes answer different shapes and
    // the wrong one would 404 rather than error.
    const app = await boot([city()], [pair()], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo' });
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.json().cities), 'the detail route answered instead');
    await app.close();
  });

  test('AN UNKNOWN FILTER IS REFUSED, not silently dropped', async () => {
    const app = await boot([], [], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo?citty=3' });
    assert.equal(res.statusCode, 400, 'a misspelled filter was ignored and the index widened');
    await app.close();
  });

  test('a non-numeric city is 400', async () => {
    const app = await boot([], [], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo?city=abc' });
    assert.equal(res.statusCode, 400);
    await app.close();
  });

  test('without a database it is 503, never an empty index', async () => {
    // An empty index 404s every city page. `geoIndex.ts` needed a whole sentinel
    // class to stop its cache storing one; here it is a status code.
    const app = await buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo' });
    assert.equal(res.statusCode, 503);
    await app.close();
  });

  test('the schema names every field the mapper builds', async () => {
    const cityProps = GEO_INDEX_SCHEMA.properties.cities.items.properties;
    const pairProps = GEO_INDEX_SCHEMA.properties.pairs.items.properties;
    const { db } = spy([city()], [pair()], [{ n: '1' }]);
    const geo = await contractorGeo(db);
    for (const k of Object.keys(geo.cities[0])) {
      assert.ok(k in cityProps, `the serialiser will drop cities[].${k}`);
    }
    for (const k of Object.keys(geo.pairs[0])) {
      assert.ok(k in pairProps, `the serialiser will drop pairs[].${k}`);
    }
  });
});

describe('C6 groups only by dimensions the public directory can filter', () => {
  // The disclosure invariant, checkable rather than described. A cell of 1 in
  // this index says "one contractor in this city holds this trade" — which is
  // not a disclosure only because C1 will hand that contractor over to anyone
  // who asks with the same two predicates. k-anonymity binds when an aggregate
  // is the ONLY access to a population; here it is not.
  //
  // The moment this endpoint groups by something C1 cannot filter — verification
  // status, a rating band — the aggregate becomes the only access and a count of
  // 1 becomes a fact about an identifiable person. (`mokawlon-e6` raised it,
  // `mokawlon-2f` measured that it does not bind today and named the condition
  // under which it would.)

  test('EVERY GROUPED DIMENSION IS A DECLARED FILTER OF C1', async () => {
    // READ FROM C1'S OWN SCHEMA, which is why that schema is hoisted into
    // `contractors.ts` instead of sitting inline in the route. Comparing two
    // hand-written arrays would be a list agreeing with itself; this asks the
    // other endpoint's declaration.
    //
    // AN INJECTION PROBE WAS THE FIRST VERSION AND IT TESTED THE VALUE, NOT THE
    // DIMENSION. It sent `?<dim>=1` and required no 400, which passed only
    // because `city` and `trade` are both integers. Measured against C1:
    //
    //     ?city=1        200      ?verified=1      400   <- a REAL filter
    //     ?trade=1       200      ?verified=true   200   <- the same filter
    //     ?minRating=1   200      ?bogus=1         400   <- genuinely not one
    //
    // So it could not tell "C1 does not filter this" from "C1 does not accept 1
    // as this one's value", and the first grouping by a boolean or enum
    // dimension would have red with a message saying the small-cell question was
    // live when it was not — inviting either a suppression nothing needs or the
    // deletion of this assertion. (`mokawlon-2f`, walking back their own
    // suggestion after measuring it.)
    const filters = new Set<string>(CONTRACTOR_FILTERS);
    for (const dim of GROUPED_BY) {
      assert.ok(filters.has(dim),
        `C6 groups by '${dim}' and C1 does not filter by it, so a cell of one in `
        + 'this index is a fact no public list will give up — the small-cell '
        + 'question is live and this endpoint has to manage it');
    }
  });

  test('and C1 really declares those filters — the schema is the route s', async () => {
    // The structural check above trusts `CONTRACTOR_FILTERS`, a hand-written
    // subset. Two things keep it honest: every name in it must be a property of
    // the schema the route actually serves, and the integer ones must behave —
    // an injection control, valid only where the value type makes it valid.
    const declared = Object.keys(CONTRACTOR_QUERY_SCHEMA.properties);
    for (const f of CONTRACTOR_FILTERS) {
      assert.ok(declared.includes(f), `'${f}' is listed as a filter and C1 does not declare it`);
    }
    // Paging is declared and is not a filter; saying so stops the subset being
    // "widened" to the whole schema by someone tidying.
    for (const paging of ['sort', 'limit', 'cursor']) {
      assert.ok(declared.includes(paging));
      assert.ok(!(CONTRACTOR_FILTERS as readonly string[]).includes(paging),
        `'${paging}' pages the population, it does not narrow it`);
    }

    const app = await buildServer({ probes: [], keys: [], db: spy([], [], [{ n: '0' }]).db });
    for (const dim of GROUPED_BY) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/contractors?${dim}=1` });
      assert.notEqual(res.statusCode, 400,
        `C1 refused ?${dim}=1 — either it stopped declaring the filter, or this `
        + 'control has outlived the assumption that every grouped dimension is an integer');
    }
    // And EVERY declared filter is one the route accepts with a value of its own type (54a):
    // the list now holds a boolean, a number and an instant beside the integers, so the
    // probe carries a valid sample per filter rather than assuming `1` fits them all.
    // The instant is percent-encoded: a raw `+03:00` in a query is read as a SPACE and refused,
    // which is what every client of an RFC 3339 instant has to know (pinned in contractors.test.ts).
    const SAMPLE: Record<string, string> = { verified: 'true', minRating: '4', joinedAfter: encodeURIComponent('2026-01-01T00:00:00+03:00') };
    for (const f of CONTRACTOR_FILTERS) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/contractors?${f}=${SAMPLE[f] ?? '1'}` });
      assert.notEqual(res.statusCode, 400, `C1 refused a valid ?${f}= — it is listed as a filter and not accepted`);
    }
    await app.close();
  });

  test('and the declared list is what the statements actually group by', async () => {
    // The other half. The assertion above is worthless if `GROUPED_BY` has gone
    // stale against the SQL — a `GROUP BY` added without touching the list would
    // slip past it, which is the failure mode of every list written beside the
    // code it describes.
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    const grouped = seen
      .map((s) => s.sql.slice(s.sql.indexOf('GROUP BY')))
      .filter((g) => g.startsWith('GROUP BY'))
      .join(' ');

    // `city_id` and `trade_id` are how the columns are spelled; the outward
    // names are what C1 takes.
    const spelled: Record<string, string> = { city: 'city_id', trade: 'trade_id' };
    for (const dim of GROUPED_BY) {
      assert.ok(grouped.includes(spelled[dim]), `'${dim}' is declared and never grouped by`);
    }
    // And nothing is grouped by that is not declared. `c.name_ar`/`c.region_id`
    // ride along for the select list rather than being dimensions — they are
    // functionally determined by `city_id`, so they add no cell.
    const columns = grouped.match(/\b[a-z]+\.[a-z_]+\b/g) ?? [];
    const undeclared = columns.filter(
      (c) => !['d.city_id', 'ct.trade_id', 'c.name_ar', 'c.region_id', 't.label'].includes(c));
    assert.deepEqual(undeclared, [],
      `these are grouped by and not declared in GROUPED_BY: ${undeclared.join(', ')}`);
  });
});
