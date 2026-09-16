// منصة مقاولون — S1, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import { appVersion, APP_VERSION_SCHEMA } from '../../core/src/app-version.ts';

function spy(rows: Record<string, unknown>[] = []) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

const PLAY = 'https://play.google.com/store/apps/details?id=com.mokawlon';
const STORE = 'https://apps.apple.com/sa/app/mokawlon/id123';
const rows = (over: Record<string, Record<string, unknown>> = {}) => [
  { platform: 'android', min_build: 34, update_url: PLAY, ...over.android },
  { platform: 'ios', min_build: 34, update_url: STORE, ...over.ios },
];

describe('S1 serves the four keys the gate reads', () => {
  test('the configured case, unchanged', async () => {
    const c = await appVersion(spy(rows()).db);
    assert.deepEqual(c, {
      minBuildAndroid: 34, minBuildIos: 34,
      updateUrlAndroid: PLAY, updateUrlIos: STORE,
    });
  });

  test('THE WEB ROW IS NOT SERVED, and it is not fetched either', async () => {
    // It exists in the table and has no consumer — the website is re-fetched on
    // every load and has nothing to gate. A field nobody decided to publish is
    // how a client comes to depend on one.
    const { db, seen } = spy(rows());
    const c = await appVersion(db);
    assert.equal((c as unknown as Record<string, unknown>).web, undefined);
    assert.ok(seen[0].sql.includes("IN ('ios', 'android')"), 'the query fetched every platform');
  });

  test('THE LEGACY updateUrl KEY IS ABSENT, so iOS can never be sent to Google Play', async () => {
    // The Dart gate reads `updateUrlIos` and falls back to `updateUrl`, which
    // holds a Play address. SECURITY.md:85-89 — raise `minBuildIos` without
    // setting `updateUrlIos` "and every iPhone user is walled out of the app
    // with a button that sends them to a store they cannot install from."
    // Serving no fallback removes the mechanism.
    const c = await appVersion(spy(rows()).db) as unknown as Record<string, unknown>;
    assert.equal(c.updateUrl, undefined, 'the cross-platform fallback is back');
    const props = APP_VERSION_SCHEMA.properties as Record<string, unknown>;
    assert.equal(props.updateUrl, undefined,
      'the schema would serialise a fallback if the mapper ever built one');
  });

  test('a platform absent from the table is no gate, not a crash', async () => {
    const c = await appVersion(spy([rows()[0]]).db);
    assert.equal(c.minBuildIos, 0, 'a missing row became a gate');
    assert.equal(c.updateUrlIos, '');
  });

  test('an empty table is no gate at all', async () => {
    const c = await appVersion(spy([]).db);
    assert.equal(c.minBuildAndroid, 0);
    assert.equal(c.minBuildIos, 0);
  });
});

describe('S1 hands the gate numbers it cannot misread', () => {
  // THE WALL-WITH-NO-DOOR GUARD THAT USED TO BE HERE IS GONE, and its removal is
  // the point. `0170_config.sql` carries CHECK ((min_build = 0) OR (update_url
  // <> '')), so a build number with no URL cannot be stored — the guard was
  // unreachable, and it PASSED its tests because a fake can hand back a row
  // Postgres would refuse. `app-version.db.test.ts` pins the constraint and
  // demonstrates the refusal; that is where a rule about what may be STORED
  // belongs.

  test('a negative or non-numeric build is zero, not NaN', async () => {
    // The CHECK bounds `min_build` to 0..100000, so this too is defence against
    // something the column refuses — kept, unlike the other, because it guards
    // the CONVERSION rather than the value: `Number(undefined)` is NaN whatever
    // the database allows, and NaN serialises out of an `integer` field
    // entirely. A missing `minBuildIos` reads to the gate as "no gate".
    for (const bad of [-1, 'abc', null, undefined, Number.NaN]) {
      const c = await appVersion(spy(rows({ ios: { min_build: bad } })).db);
      assert.strictEqual(c.minBuildIos, 0,
        `min_build ${JSON.stringify(bad)} became ${c.minBuildIos}`);
    }
  });

  test('a fractional build is truncated rather than served as a fraction', async () => {
    const c = await appVersion(spy(rows({ ios: { min_build: 34.9 } })).db);
    assert.strictEqual(c.minBuildIos, 34);
  });

  test('THE URL IS TRIMMED, because a stray space is not a store address', async () => {
    const c = await appVersion(spy(rows({ ios: { update_url: `  ${STORE}  ` } })).db);
    assert.equal(c.updateUrlIos, STORE);
  });

  test('a URL with no build number is served whole', async () => {
    // The safe half-state, and the order SECURITY.md asks for: set the store
    // address first, raise the number second.
    const c = await appVersion(spy(rows({ ios: { min_build: 0 } })).db);
    assert.equal(c.minBuildIos, 0);
    assert.equal(c.updateUrlIos, STORE, 'the URL was dropped with the gate');
  });
});

describe('the route is reachable by the builds it is about to refuse', () => {
  const boot = async (r?: Record<string, unknown>[]) =>
    buildServer({ probes: [], keys: [], db: spy(r ?? rows()).db });

  test('it answers 200 with the four keys', async () => {
    const app = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/config/app-version' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().minBuildIos, 34);
    assert.equal(res.json().updateUrlIos, STORE);
    await app.close();
  });

  test('it is cacheable for five minutes', async () => {
    const app = await boot();
    const res = await app.inject({ method: 'GET', url: '/api/v1/config/app-version' });
    assert.match(res.headers['cache-control'] as string, /max-age=300/);
    await app.close();
  });

  test('WITHOUT A DATABASE IT IS 503, NOT A FABRICATED ZERO', async () => {
    // `minBuild: 0` would be indistinguishable from a real "no gate", so an
    // outage would silently disarm the gate for its duration. The client fails
    // open on any error of its own accord, so the open outcome is reached either
    // way — this way by a client deciding rather than a server asserting
    // something untrue.
    const app = await buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/config/app-version' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().minBuildIos, undefined, 'a zero was served on failure');
    await app.close();
  });

  test('a parameter is refused rather than ignored', async () => {
    const app = await boot();
    const res = await app.inject({
      method: 'GET', url: '/api/v1/config/app-version?platform=ios' });
    assert.equal(res.statusCode, 400,
      'a filter was accepted, so a client could ask for half the answer');
    await app.close();
  });

  test('the schema names every field the mapper builds', async () => {
    const c = await appVersion(spy(rows()).db);
    for (const k of Object.keys(c)) {
      assert.ok(k in APP_VERSION_SCHEMA.properties, `the serialiser will drop ${k}`);
    }
    for (const k of ['minBuildAndroid', 'minBuildIos', 'updateUrlAndroid', 'updateUrlIos']) {
      assert.ok((APP_VERSION_SCHEMA.required as readonly string[]).includes(k),
        `${k} is optional, so a dropped value reads to the gate as "no gate"`);
    }
  });
});
