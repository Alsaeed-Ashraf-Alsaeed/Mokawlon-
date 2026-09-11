// A location naming several cities is several cities.
//
// The owner decided on 11 September 2026 (YOUR-STEPS, item A) that a contractor
// who writes «جده ومكه» serves both and appears under each. `splitCities` is
// pure over a resolver, so this holds it to that without a database; the real
// resolver asks the catalogue the same question one span at a time.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { placeResolver, splitCities } from '../src/place.mjs';

const CATALOGUE = new Map([
  ['جده', 1], ['جدة', 1], ['مكه', 2], ['مكة المكرمة', 2], ['الدمام', 3], ['الخبر', 4],
  ['الرياض', 5], ['الخرج', 6], ['وادي الدواسر', 7], ['خميس مشيط', 8],
]);
const resolve = async (text) => CATALOGUE.get(text) ?? null;

describe('a location naming several cities is several cities (owner decision A)', () => {
  test('two cities joined by و, by a space, or by a comma', async () => {
    assert.deepEqual(await splitCities('جده ومكه', resolve), [1, 2]);
    assert.deepEqual(await splitCities('الدمام الخبر', resolve), [3, 4]);
    assert.deepEqual(await splitCities('الرياض، الخرج', resolve), [5, 6]);
    assert.deepEqual(await splitCities('الرياض و الخرج', resolve), [5, 6]);
  });

  test('a city whose name has two words, or begins with و, is one city', async () => {
    assert.deepEqual(await splitCities('مكة المكرمة جدة', resolve), [2, 1]);
    assert.deepEqual(await splitCities('وادي الدواسر الرياض', resolve), [7, 5]);
    assert.deepEqual(await splitCities('خميس مشيط وجده', resolve), [8, 1]);
  });

  test('anything that is not a city leaves the string unresolved rather than guessed at', async () => {
    assert.equal(await splitCities('جده حي البوادي', resolve), null);
    assert.equal(await splitCities('جده وما حولها', resolve), null);
    assert.equal(await splitCities('', resolve), null);
  });

  test('the same city written twice is that city once', async () => {
    assert.deepEqual(await splitCities('جده جدة', resolve), [1]);
  });
});

describe('and the resolver tries a list only once one place has failed (owner decision A)', () => {
  // A stand-in for the database, answering the two questions `placeResolver`
  // asks: a name as a city (one parameter), and a city with a district (two).
  // The dry load cannot hold the resolver to this, because its check asks the
  // same resolver; these answers come from this file's catalogue instead.
  const REGION = 9;
  const DISTRICTS = new Map([['جده|البوادي', 11]]);
  const db = {
    async query(_sql, params) {
      if (params.length === 1) {
        const id = CATALOGUE.get(params[0]);
        return { rows: id ? [{ id, region_id: REGION }] : [] };
      }
      const [head, tail] = params;
      const district = DISTRICTS.get(`${head}|${tail}`);
      return { rows: district ? [{ id: CATALOGUE.get(head), region_id: REGION, district_id: district }] : [] };
    },
  };

  test('a location naming two cities resolves to both, the first leading', async () => {
    const hit = await (await placeResolver(db)).city('جده ومكه');
    assert.equal(hit.city, 1);
    assert.deepEqual(hit.cities, [1, 2]);
  });

  test('a city with its district is one place, not a list', async () => {
    const hit = await (await placeResolver(db)).city('جده حي البوادي');
    assert.equal(hit.city, 1);
    assert.equal(hit.district, 11);
    assert.equal(hit.cities, undefined);
  });

  test('and one city is that city, with no list', async () => {
    assert.deepEqual(await (await placeResolver(db)).city('الرياض'),
      { city: 5, region: REGION, sentinel: false });
  });
});
