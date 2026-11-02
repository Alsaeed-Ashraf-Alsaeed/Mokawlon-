// منصة مقاولون — every route that declares a 400 lets the framework's validation failure say what to fix (ISSUES-19).
//
// server.ts's error handler answers a validation failure with `{error:{code:'validation_failed', issues}}`, each issue
// naming a field and never echoing its value. That body is then serialised through the route's declared 400, and
// fast-json-stringify drops any property the schema does not declare: nineteen routes declared a 400 without `issues`
// (eleven in server.ts as `ERROR_ONLY`, eight in me-routes.ts), so their callers got the code and nothing else. Held
// by VALUE across the whole set, taken from the definer: every route the server registers, as Fastify registers it.
// A new route whose 400 drops `issues` fails here however its schema is spelled.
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

describe('a declared 400 carries the validation failure\'s issues (ISSUES-19)', () => {
  const routes: RouteOptions[] = [];
  buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
  const declared = routes.filter((r) => (r.schema as { response?: Record<string, unknown> } | undefined)?.response?.['400'] !== undefined);

  test('every route the server registers that declares a 400 declares `issues` in it', () => {
    const without = declared.filter((r) => !carriesIssues((r.schema as { response: Record<string, unknown> }).response['400'])).map(routeName);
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
