// منصة مقاولون — every route that declares a 400 lets the framework's validation failure say what to fix (ISSUES-19).
//
// server.ts's error handler answers a validation failure with `{error:{code:'validation_failed', issues}}`, each issue
// naming a field and never echoing its value. That body is then serialised through the route's declared 400, and
// fast-json-stringify drops any property the schema does not declare: nineteen routes declared a 400 without `issues`
// (eleven in server.ts as `ERROR_ONLY`, eight in me-routes.ts), so their callers got the code and nothing else. Held
// by VALUE across the whole set, taken from the definer: every route the server registers, as Fastify registers it.
// Each route's 400 is read the way Fastify picks the schema it serialises a 400 through: `400`, then `4xx`, then
// `default`, keys lowercased (lib/schemas.js getSchemaSerializer, lib/validation.js), so `4XX` counts too. The set
// fixes WHICH routes are read; the lookup is HOW, and a key we spell is only a spelling (rev11's IS-a). A 400 keyed
// by media type (`content`) reads as not carrying `issues`: a failure, the safe side.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import type { RouteOptions } from 'fastify';
import { buildServer } from '../src/server.ts';

type ErrorSchema = { properties?: { error?: { properties?: Record<string, unknown> } } };
/** Whether a declared response lets `issues` through: an array of strings under `error`. */
const carriesIssues = (s: unknown): boolean => {
  const issues = (s as ErrorSchema | undefined)?.properties?.error?.properties?.issues as { type?: string; items?: { type?: string } } | undefined;
  return issues?.type === 'array' && issues.items?.type === 'string';
};
const routeName = (r: RouteOptions) => `${[r.method].flat().join(',')} ${r.url}`;
/** The schema Fastify serialises a 400 through, in its own order. */
const for400 = (response: Record<string, unknown> | undefined): unknown => {
  const byKey = Object.fromEntries(Object.entries(response ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  return byKey['400'] ?? byKey['4xx'] ?? byKey.default;
};
const response = (r: RouteOptions) => (r.schema as { response?: Record<string, unknown> } | undefined)?.response;

describe('a declared 400 carries the validation failure\'s issues (ISSUES-19)', () => {
  const routes: RouteOptions[] = [];
  buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
  const declared = routes.filter((r) => for400(response(r)) !== undefined);

  test('every route the server registers that declares a 400 declares `issues` in it', () => {
    const without = declared.filter((r) => !carriesIssues(for400(response(r)))).map(routeName);
    assert.deepEqual(without, []);
    // CONTROL: the walk read the route table, and nearly every route declares a 400.
    assert.ok(declared.length > 190, `only ${declared.length} routes declare a 400`);
  });

  test('CONTROL: the check refuses a 400 that names the code alone, or `issues` of another shape', () => {
    const errorOnly = { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' } } } } };
    assert.equal(carriesIssues(errorOnly), false);
    assert.equal(carriesIssues({ properties: { error: { properties: { issues: { type: 'string' } } } } }), false);
    assert.equal(carriesIssues({ properties: { error: { properties: { issues: { type: 'array', items: { type: 'string' } } } } } }), true);
  });

  test('CONTROL: a 400 is read where Fastify reads it, whichever key it is spelled under', () => {
    const withIssues = { properties: { error: { properties: { issues: { type: 'array', items: { type: 'string' } } } } } };
    const errorOnly = { properties: { error: { properties: { code: { type: 'string' } } } } };
    for (const key of ['400', '4xx', '4XX', 'default']) {
      assert.equal(carriesIssues(for400({ [key]: errorOnly })), false, key);
      assert.equal(carriesIssues(for400({ [key]: withIssues })), true, key);
    }
    // The status first: a 400 that carries `issues` is not answered for by a `4xx` or a `default` that does not.
    assert.equal(carriesIssues(for400({ default: withIssues, '4xx': errorOnly })), false);
    assert.equal(carriesIssues(for400({ '4xx': withIssues, 400: errorOnly })), false);
    assert.equal(for400({ 200: withIssues, '5xx': withIssues }), undefined);
  });

  // ISSUES-SWEEP (rev11's stronger arm on FEATURE REVIEW 4, queued then): the lookup above reads what a schema SAYS;
  // this drives one validation failure through every route that declares a 400 and reads what ARRIVES, so a door no
  // schema shows (a route's own errorHandler, a serializer of its own, B-NUL's hook) is seen too; a route hook that
  // answers by design before validation (PATCH /me's `isAvailable: null`, 400 `invalid`) is not driven (rev11, FR25). The
  // failure is the cheapest the route's own schema refuses: an unknown query key where the query refuses unknowns
  // (`removeAdditional: false`), else a body of the wrong type, else a NUL (B-NUL's hook, before validation). A path
  // parameter takes `x`: a route that checks its shape refuses that first, which is the same failure. HEAD is
  // Fastify's own copy of each GET and answers no body.
  test('every route that declares a 400 answers a validation failure with its issues, as sent (ISSUES-SWEEP)', async () => {
    const app = buildServer({ probes: [], keys: [] });
    const kinds = new Map<string, number>();
    const wrong: string[] = [];
    let driven = 0;
    try {
      for (const r of declared) {
        const method = [r.method].flat()[0];
        if (method === 'HEAD') continue;
        const s = (r.schema ?? {}) as { querystring?: { additionalProperties?: unknown }; body?: unknown };
        const url = r.url.replace(/:(\w+)/g, 'x');
        const hasBody = !['GET', 'DELETE', 'OPTIONS'].includes(method) && s.body !== undefined;
        const kind = s.querystring?.additionalProperties === false ? 'query' : hasBody ? 'body' : 'nul';
        kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
        const res = await app.inject({
          method: method as 'GET', url: kind === 'query' ? `${url}?zz_sweep=1` : kind === 'nul' ? `${url}?zz_sweep=%00` : url,
          headers: { 'sec-fetch-site': 'same-origin', ...(kind === 'body' ? { 'content-type': 'application/json' } : {}) },
          ...(kind === 'body' ? { payload: '"sweep"' } : {}),
        });
        driven += 1;
        let error: { code?: unknown; issues?: unknown } | undefined;
        try { error = res.json().error; } catch { error = undefined; }
        const ok = res.statusCode === 400 && error?.code === 'validation_failed'
          && Array.isArray(error.issues) && error.issues.length > 0 && error.issues.every((i) => typeof i === 'string');
        if (!ok) wrong.push(`${routeName(r)} [${kind}] ${res.statusCode} ${res.body.slice(0, 120)}`);
      }
    } finally { await app.close(); }
    assert.deepEqual(wrong, []);
    // CONTROL: every route was driven, and each kind of failure was used.
    assert.equal(driven, declared.filter((r) => [r.method].flat()[0] !== 'HEAD').length);
    assert.ok(driven > 140, `only ${driven} routes driven`); // 148 at ISSUES-SWEEP, HEAD copies apart
    for (const k of ['query', 'body', 'nul']) assert.ok((kinds.get(k) ?? 0) > 0, `no route was driven by ${k}: ${JSON.stringify([...kinds])}`);
  });

  test('a validation failure on one route from each file that was fixed arrives with its issues, naming the field', async () => {
    const app = buildServer({ probes: [], keys: [] });
    // server.ts (was ERROR_ONLY): a limit below its minimum.
    const board = await app.inject({ method: 'GET', url: '/api/v1/listings/strip?limit=0' });
    // me-routes.ts (was its ERROR_WITH_FIELD): a trade id of the wrong type, refused before the sign-in is asked.
    const services = await app.inject({ method: 'PUT', url: '/api/v1/me/services', payload: { tradeIds: ['x'] } });
    for (const [res, field] of [[board, 'limit'], [services, 'tradeIds']] as const) {
      assert.equal(res.statusCode, 400, res.body);
      const { error } = res.json();
      assert.equal(error.code, 'validation_failed');
      assert.ok(Array.isArray(error.issues) && error.issues.some((i: string) => i.includes(field)), `no issue names ${field}: ${res.body}`);
    }
    await app.close();
  });
});
