// منصة مقاولون — G4, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import {
  propertyPlaces, MIN_FOR_PAGE, OFFER_GROUPS, PLACE_INDEX_SCHEMA,
} from '../../core/src/property-places.ts';

function spy(...answers: Record<string, unknown>[][]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      seen.push({ sql, params });
      return { rows: answers[seen.length - 1] ?? [] };
    },
  };
  return { db, seen };
}

// Four DISTINCT NON-ZERO counts. A bucket expected to be 0 is satisfied by a
// filter that matches nothing, so it asserts nothing about that filter.
const RIYADH = { city_id: 1, name_ar: 'الرياض', region_id: 1, total: '11',
                 sale: '5', rent: '3', wanted: '2', other: '1' };

describe('G4 is one GROUP BY, and reports what it cannot place', () => {
  test('it aggregates in SQL — no sweep, no cap, no cache', async () => {
    const { db, seen } = spy([RIYADH], [{ n: '4' }]);
    const out = await propertyPlaces(db);
    assert.ok(seen[0].sql.includes('GROUP BY'), 'the counts are not aggregated in SQL');
    assert.ok(!/LIMIT/i.test(seen[0].sql),
      'the aggregate is capped; the 5,000-document sweep is what this replaces');
    assert.deepEqual(out.items, [{
      cityId: 1, name: 'الرياض', regionId: 1, total: 11,
      byOffer: { sale: 5, rent: 3, wanted: 2, other: 1 },
    }]);
  });

  test('COUNTS ARRIVE AS STRINGS AND MUST NOT CONCATENATE', async () => {
    // `count(*)` is `bigint`, which `pg` hands back as a string to avoid losing
    // precision past 2^53. `Number()` is required, and the failure it prevents is
    // silent: `'5' + '3'` is `'53'`, a plausible number on a page of counts.
    const { db } = spy([RIYADH], [{ n: '4' }]);
    const out = await propertyPlaces(db);
    for (const [k, v] of Object.entries(out.items[0].byOffer)) {
      assert.equal(typeof v, 'number', `byOffer.${k} is a ${typeof v}`);
    }
    assert.equal(typeof out.items[0].total, 'number');
    assert.equal(typeof out.unplaced, 'number');
    // And the sum agrees, which a string concatenation could not satisfy.
    const summed = Object.values(out.items[0].byOffer).reduce((a, b) => a + b, 0);
    assert.equal(summed, out.items[0].total,
      'the per-offer counts do not sum to the total');
  });

  test('THE UNPLACED ARE COUNTED, not dropped', async () => {
    // `city_id` is null for «الكل» and for every city the ETL could not fold.
    // The Firestore version skipped them and the number went nowhere.
    const { db, seen } = spy([RIYADH], [{ n: '451' }]);
    const out = await propertyPlaces(db);
    assert.equal(out.unplaced, 451);
    assert.ok(seen[1].sql.includes('city_id IS NULL'),
      'the second statement does not count the unplaced');
  });

  test('and asking for ONE city asks for one, and reports no global figure', async () => {
    const { db, seen } = spy([RIYADH]);
    const out = await propertyPlaces(db, 1);
    assert.deepEqual(seen[0].params, [1]);
    assert.ok(seen[0].sql.includes('WHERE p.city_id = $1'));
    assert.equal(seen.length, 1, 'the unplaced count was read for a single-city request');
    // Zero rather than the global number: "how many adverts have no city" is not
    // a fact about city 1, and putting it beside one city's row invites reading
    // it as that city's.
    assert.equal(out.unplaced, 0);
  });

  test('a nonsense city is ignored rather than interpolated', async () => {
    for (const bad of [0, -3, 2.5, Number.NaN, undefined]) {
      const { db, seen } = spy([], [{ n: '0' }]);
      await propertyPlaces(db, bad as number);
      assert.deepEqual(seen[0].params, [],
        `city ${String(bad)} reached SQL as ${String(seen[0].params[0])}`);
      // NOT `!sql.includes('WHERE')`, which is true of the correct statement:
      // every count carries `FILTER (WHERE p.offer_group = ...)`. Third time
      // today that a bare substring stood in for a claim about a clause — the
      // check has to name the clause it means.
      assert.ok(!seen[0].sql.includes('WHERE p.city_id'),
        `a rejected city still produced a filter: ${seen[0].sql}`);
    }
  });

  test('THE THRESHOLD IS NOT APPLIED, and that is the point', async () => {
    // The sitemap wants cities above the floor; the board wants every city that
    // holds anything, because that is its filter list. Filtering here would
    // offer a filter that finds nothing, or hide a city the board will show.
    const thin = { ...RIYADH, city_id: 42, name_ar: 'حائل', total: '1',
                   sale: '1', rent: '0', wanted: '0', other: '0' };
    const { db } = spy([RIYADH, thin], [{ n: '0' }]);
    const out = await propertyPlaces(db);
    assert.equal(out.items.length, 2, 'a city below MIN_FOR_PAGE was dropped by the endpoint');
    assert.ok(out.items[1].total < MIN_FOR_PAGE, 'the fixture no longer exercises the case');
  });
});

describe('the G4 route answers', () => {
  const serve = async (deps: Record<string, unknown> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('no database is 503', async () => {
    const bare = await serve();
    const res = await bare.inject({ method: 'GET', url: '/api/v1/properties/places' });
    await bare.close();
    assert.equal(res.statusCode, 503);
  });

  test('PLACES IS NOT READ AS A SLUG', async () => {
    // Same static-beats-parameter property as `/strip`.
    const { db, seen } = spy([RIYADH], [{ n: '0' }]);
    const app = await serve({ db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/properties/places' });
    await app.close();
    assert.equal(res.statusCode, 200);
    assert.ok(!seen.some((q) => q.params.includes('places')),
      'the request reached the detail handler and `places` was read as a slug');
    assert.equal(res.json().items[0].name, 'الرياض');
  });

  test('a bad city is 400, not a silently dropped filter', async () => {
    const { db } = spy([RIYADH], [{ n: '0' }]);
    const app = await serve({ db });
    const bad = await app.inject({ method: 'GET', url: '/api/v1/properties/places?city=abc' });
    const over = await app.inject({ method: 'GET', url: '/api/v1/properties/places?city=99999' });
    const unknown = await app.inject({ method: 'GET', url: '/api/v1/properties/places?region=1' });
    await app.close();
    assert.equal(bad.statusCode, 400);
    assert.equal(over.statusCode, 400, 'a city above smallint was accepted');
    assert.equal(unknown.statusCode, 400, 'an unknown key was dropped rather than refused');
  });

  test('the schema declares every offer group the module counts', () => {
    // Guards the pair, not one side: a fifth group added to OFFER_GROUPS without
    // the schema would be serialised away, and the reverse would declare a field
    // nothing fills.
    const byOffer = (PLACE_INDEX_SCHEMA.properties.items.items.properties.byOffer
      .properties) as Record<string, unknown>;
    assert.deepEqual(Object.keys(byOffer).sort(), [...OFFER_GROUPS].sort(),
      'the response schema and OFFER_GROUPS disagree');
  });
});
