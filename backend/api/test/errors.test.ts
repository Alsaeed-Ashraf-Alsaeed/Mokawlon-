// منصة مقاولون — what an error looks like from outside.
//
// The plan's error model says `code` is the only thing a client switches on, so
// every failure this service produces has to arrive as `{error:{code}}`. Without
// an error handler Fastify answers in its own shape and `code` is a framework
// constant — a Dart `switch` written against the documented set falls through to
// its default, silently, for every validation failure.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/contractors.ts';
import { SpecNotWhole } from '../../core/src/spec-filter.ts';

const okDb: Queryer = { query: async () => ({ rows: [] }) };
const throwingDb = (e: unknown): Queryer => ({ query: async () => { throw e; } });

describe('every failure arrives in one envelope', () => {
  test('an unknown route answers the envelope, and does not reflect the path or query it was sent', async () => {
    // Fastify's default body was `{message: "Route PUT:/… not found", …}`: the request echoed
    // back, a push token in a path included (56a), in a shape the app decoded as `bad_request`.
    const app = buildServer({ probes: [], keys: [], db: okDb });
    try {
      const asked = [
        ['GET', '/api/v1/no-such-route'],
        ['PUT', '/api/v1/push-tokens/SECRET-sent-in-a-path-0000000000'],
        ['DELETE', '/nowhere/at/all?token=SECRET-sent-in-a-query'],
        ['POST', '/api/v1/SECRET-as-a-segment'],
      ] as const;
      for (const [method, url] of asked) {
        const res = await app.inject({ method, url });
        assert.equal(res.statusCode, 404, `${method} ${url}`);
        assert.deepEqual(res.json(), { error: { code: 'not_found' } }, `${method} ${url}`);
        assert.equal(res.body.includes('SECRET'), false, `${method} ${url}: the answer reflects what was sent`);
      }
    } finally { await app.close(); }
  });

  test('A VALIDATION FAILURE ON A ROUTE THAT DECLARES A 400 IS NOT A 500',
    async () => {
      // THE REGRESSION THIS FILE EXISTS FOR. D1 declares a 400 response schema
      // for its own `bad_cursor` envelope, and Fastify then serialises every
      // 400 on that route through it — including its own validation error,
      // whose shape has no `error` object. Serialisation fails,
      // `FST_ERR_FAILED_ERROR_SERIALIZATION` is raised, and a mistyped query
      // parameter comes back as a 500. Measured before the fix; the first route
      // to describe its own 400 breaks every framework 400 beside it.
      const app = buildServer({ probes: [], keys: [], db: okDb });
      // `status` names a tab since 0317 (open or closed); `pending` is no tab, and never will be.
      for (const url of ['/api/v1/requests?status=pending',
                         '/api/v1/requests?limit=999',
                         '/api/v1/requests?limit=notanumber']) {
        const res = await app.inject({ method: 'GET', url });
        assert.equal(res.statusCode, 400, `${url} did not answer 400`);
        assert.equal(res.json().error.code, 'validation_failed', url);
      }
      await app.close();
    });

  test('and the route WITHOUT a declared 400 answers the same way', async () => {
    // A route that declares no 400 never hit the defect above — and before the
    // handler existed it answered `code: "FST_ERR_VALIDATION"`, a framework
    // constant where the plan promises a domain code. Both kinds now agree,
    // which is the point of a handler rather than a per-route fix. This was C1
    // until C1 declared its own 400 for `bad_cursor` (NIT-2b); /api/v1/places
    // declares none, and refuses a key it does not know.
    const app = buildServer({ probes: [], keys: [], db: okDb });
    const res = await app.inject({ method: 'GET', url: '/api/v1/places?bogus=1' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'validation_failed');
    await app.close();
  });

  test('the issues say what is wrong and never echo what was sent', async () => {
    // An error body that reflects input is a reflection surface. ajv's message
    // names the field and the rule; the value that failed stays out.
    const app = buildServer({ probes: [], keys: [], db: okDb });
    const secret = 'wA1kEr-9XQ';
    const res = await app.inject({
      method: 'GET', url: `/api/v1/contractors?minRating=9&sort=${secret}` });
    assert.equal(res.statusCode, 400);
    const body = res.body;
    assert.ok(!body.includes(secret), 'the rejected value came back in the error');
    assert.ok(Array.isArray(res.json().error.issues), 'no issues were reported at all');
    assert.ok(res.json().error.issues.some((i: string) => i.includes('minRating')
      || i.includes('sort')), `the issues name no field: ${body}`);
    await app.close();
  });

  test('AN UNEXPECTED THROW IS A CODE, NOT A MESSAGE', async () => {
    // The default handler puts `err.message` in the body. That is the same
    // disclosure `/health` was cleaned of, arriving by a different door — a
    // connection error from `pg` carries the host, the port and the database
    // name, and this service's failures all pass through here.
    const secret = 'postgres://mokawlon_app:hunter2@10.8.0.2:5432/mokawlon';
    const logged: [string, string][] = [];
    const app = buildServer({
      probes: [], keys: [], db: throwingDb(new Error(`connect failed: ${secret}`)),
      health: { onFailure: (n, m) => { logged.push([n, m]); } },
    });
    const res = await app.inject({ method: 'GET', url: '/api/v1/requests' });
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.json(), { error: { code: 'internal' } });
    assert.ok(!res.body.includes('hunter2'), 'a credential reached the caller');
    assert.ok(!res.body.includes('10.8.0.2'), 'the database address reached the caller');

    // RECORDED RATHER THAN PUBLISHED, which is the whole split. A 500 whose
    // reason went nowhere is a 500 nobody can diagnose, so the sink is the
    // control: without this assertion the test would pass just as well for a
    // handler that threw the reason away.
    assert.equal(logged.length, 1, 'the failure was not reported to the sink');
    assert.ok(logged[0][1].includes('hunter2'),
      'the sink got a redacted reason, so the reason is now nowhere');
    await app.close();
  });

  test('a rejection that is not an Error still becomes a code', async () => {
    // `throw 'a string'`, a null-prototype object, a Proxy that throws on read
    // — the shapes `describeRejection` was written for, arriving through the
    // route rather than through a probe.
    // INDEXED, AND THE VALUES ARE NEVER NAMED IN A MESSAGE. `String(thrown)` on
    // the Proxy below throws, so an assertion message that interpolates the case
    // reports a TypeError instead of the assertion that failed. I wrote exactly
    // this in `health.test.ts` earlier, fixed it, left a comment about it, and
    // then wrote it again here — which is the argument for the rule being
    // mechanical rather than remembered: never read a hostile fixture in the
    // text of an assertion about it.
    const cases: unknown[] = ['a string', null, undefined, 42,
                              new Proxy({}, { get() { throw new Error('no'); } })];
    for (const [i, thrown] of cases.entries()) {
      const logged: string[] = [];
      const app = buildServer({
        probes: [], keys: [], db: throwingDb(thrown),
        health: { onFailure: (_n, m) => { logged.push(m); } },
      });
      const res = await app.inject({ method: 'GET', url: '/api/v1/requests' });
      assert.equal(res.statusCode, 500, `case ${i} was not a 500`);
      assert.deepEqual(res.json(), { error: { code: 'internal' } });
      assert.equal(logged.length, 1, `case ${i}: no reason recorded`);
      assert.ok(logged[0].length > 0, `case ${i}: an empty reason was recorded`);
      await app.close();
    }
  });

  test('A WHOLE-NUMBER REFUSAL ARRIVES AS ITS OWN NAMED 400, FROM ANY ROUTE, AND NOTHING ELSE WITH A `field` DOES (goods E6S)', async () => {
    // The handler's arm answers `SpecNotWhole` (thrown by a write door's filter) and only that: by the CODE and a string `field`.
    // A mutant that answered any error carrying a `field` (M14c), or dropped the code check, would turn a 500 into a 400 here.
    // Without a database, and through a route that declares NO response schema, so the body is exactly what the handler sent:
    // the write routes declare `field` in their 400 (`errorResponses`), which the database tests read back through the real doors,
    // and a GET board's `ERROR_WITH_ISSUES` does not, which is why this does not borrow one.
    const named = async (thrown: unknown) => {
      const logged: string[] = [];
      const app = buildServer({ probes: [], keys: [], db: okDb, health: { onFailure: (_n, m) => { logged.push(m); } } });
      app.get('/api/v1/_whole-test', async () => { throw thrown; });
      try { return { res: await app.inject({ method: 'GET', url: '/api/v1/_whole-test' }), logged }; } finally { await app.close(); }
    };
    const refused = await named(new SpecNotWhole('operatingHours'));
    assert.equal(refused.res.statusCode, 400);
    assert.deepEqual(refused.res.json(), { error: { code: 'spec_not_whole', field: 'operatingHours' } }, 'the wire body, written out');
    assert.equal(refused.logged.length, 0, 'a caller\'s refusal is not a failure to report');
    // The same, from a database call on a route that declares its own 400: the arm answers, whatever the route's schema keeps.
    const viaDb = buildServer({ probes: [], keys: [], db: throwingDb(new SpecNotWhole('operatingHours')) });
    try {
      const res = await viaDb.inject({ method: 'GET', url: '/api/v1/requests' });
      assert.equal(res.statusCode, 400);
      assert.equal(res.json().error.code, 'spec_not_whole');
    } finally { await viaDb.close(); }
    // Not this refusal: another code that carries a field, a plain Error that carries a field, a field of the wrong type, no field.
    for (const [i, thrown] of ([
      { code: 'other', field: 'x' },
      Object.assign(new Error('x'), { field: 'x' }),
      { code: 'spec_not_whole', field: 5 },
      { code: 'spec_not_whole' },
    ] as unknown[]).entries()) {
      const out = await named(thrown);
      assert.equal(out.res.statusCode, 500, `case ${i} was answered ${out.res.statusCode}`);
      assert.deepEqual(out.res.json(), { error: { code: 'internal' } }, `case ${i}`);
      assert.equal(out.logged.length, 1, `case ${i}: the failure was not reported`);
    }
  });

  test('a sink that throws does not turn a 500 into a crash', async () => {
    // The reporter must not become the failure — the same property the health
    // endpoint holds, on the path every route's errors take.
    const app = buildServer({
      probes: [], keys: [], db: throwingDb(new Error('boom')),
      health: { onFailure: () => { throw new Error('the log service is down'); } },
    });
    const res = await app.inject({ method: 'GET', url: '/api/v1/requests' });
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.json(), { error: { code: 'internal' } });
    assert.ok(!res.body.includes('log service'), "the sink's own failure was published");
    await app.close();
  });
});
