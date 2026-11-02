// منصة مقاولون — what the framework refuses before a route runs answers in the envelope and names nothing it was sent,
// and the router never refuses a parameter a route's own schema accepts (ENVELOPE-414).
//
// Three doors Fastify answered itself, outside `{error:{code}}`: a path parameter over find-my-way's bound (414), a path
// that does not decode (400), both echoing the path; and what the HTTP parser refuses on the socket (431, 408, 400).
// And the bound itself, 100 by default, sat under C8's legacy arm, which declares 900 because its addresses are
// Firebase Storage URLs: every real one was a 414. The bound is held against the whole set, from the definer: every
// route the server registers, as Fastify registers it.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { RouteOptions } from 'fastify';
import { buildServer, MAX_PARAM_LENGTH } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';

const ENVELOPE = { error: { code: 'bad_request' } };
const ID = '01890a5d-ac96-774b-bcce-b302099c0001';

type ParamsSchema = { params?: { properties?: Record<string, { maxLength?: number }> } };
/** Each declared path parameter's bound, by route. */
const declaredBounds = (routes: RouteOptions[]) => routes.flatMap((r) =>
  Object.entries((r.schema as ParamsSchema | undefined)?.params?.properties ?? {})
    .filter(([, p]) => typeof p.maxLength === 'number')
    .map(([name, p]) => ({ at: `${[r.method].flat().join(',')} ${r.url} :${name}`, maxLength: p.maxLength as number })));
const overTheRouter = (bounds: { at: string; maxLength: number }[]) => bounds.filter((b) => b.maxLength > MAX_PARAM_LENGTH).map((b) => b.at);

describe('the router never refuses a parameter a route accepts (ENVELOPE-414)', () => {
  const routes: RouteOptions[] = [];
  buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
  const bounds = declaredBounds(routes);

  test('no route declares a path parameter longer than the router lets through, and the widest is the bound', () => {
    assert.deepEqual(overTheRouter(bounds), []);
    // CONTROL, and the other side: the walk read the routes' parameters, and the bound is no wider than one asks.
    assert.ok(bounds.length > 5, `only ${bounds.length} bounded parameters found`);
    assert.equal(Math.max(...bounds.map((b) => b.maxLength)), MAX_PARAM_LENGTH);
  });

  test('CONTROL: the check finds a parameter declared over the bound', () => {
    assert.deepEqual(overTheRouter([{ at: 'GET /x :a', maxLength: MAX_PARAM_LENGTH + 1 }, { at: 'GET /y :b', maxLength: MAX_PARAM_LENGTH }]), ['GET /x :a']);
  });

  test('a legacy idea address of a real length reaches its route: 301 to the id, where the router answered 414', async () => {
    // The shape C8's arm exists for, made up: a Firebase Storage download URL, 183 characters decoded.
    const address = 'https://firebasestorage.googleapis.com/v0/b/example-site.appspot.com/o/portfolio%2Fabcdefghijklmnopqrstuvwxyzab%2Fmajlis-front.jpg?alt=media&token=' + ID;
    assert.ok(address.length > 100, 'the address is under the old bound, and proves nothing');
    const db: Queryer = { query: async () => ({ rows: [{ id: ID, title: 'مجلس', note: '', image_url: address, trade_ids: [], city_id: 3,
      created_at: new Date('2026-03-04T09:00:00Z'), sort_key: '2026-03-04 09:00:00+00', contractor_slug: 'abu-khalid-x7k2qp',
      contractor_name: 'أبو خالد', contractor_image_url: '', contractor_verified: false }] }) };
    const app = buildServer({ probes: [], keys: [], db });
    const res = await app.inject({ method: 'GET', url: `/api/v1/ideas/${encodeURIComponent(address)}` });
    assert.equal(res.statusCode, 301, res.body);
    assert.equal(res.headers.location, `/api/v1/ideas/${ID}`);
    await app.close();
  });
});

describe('what the framework refuses before a route runs answers in the envelope, and echoes nothing (ENVELOPE-414)', () => {
  test('a parameter over the bound: 414, the envelope, and not the path; one AT the bound reaches its route', async () => {
    const app = buildServer({ probes: [], keys: [] });
    // The router's own bound, read by behaviour on each side of the line: the constant could say 900 while the
    // router still held 100, and the pin above, which reads the routes, would not see it.
    const at = await app.inject({ method: 'GET', url: `/api/v1/listings/${'q'.repeat(MAX_PARAM_LENGTH)}` });
    assert.notEqual(at.statusCode, 414, `a parameter at the bound was refused by the router: ${at.body.slice(0, 80)}`);
    const res = await app.inject({ method: 'GET', url: `/api/v1/listings/${'q'.repeat(MAX_PARAM_LENGTH + 1)}` });
    assert.equal(res.statusCode, 414);
    assert.deepEqual(res.json(), ENVELOPE);
    assert.ok(!res.body.includes('qqqq') && !res.body.includes('/api/v1'), `the path came back: ${res.body.slice(0, 80)}`);
    await app.close();
  });

  test('a path that does not decode: 400, the envelope, and not the path, on a route or on none', async () => {
    const app = buildServer({ probes: [], keys: [] });
    // The last two: no route matches, so the not-found handler (56a) is never asked; the router refuses first.
    for (const url of ['/api/v1/listings/%zz', '/api/v1/listings/%E0%A4%A', '/api/v1/listings/a%2', '/api/v1/listings/%',
      '/api/v1/nope/%zz', '/nope/%E0%A4%A']) {
      const res = await app.inject({ method: 'GET', url });
      assert.equal(res.statusCode, 400, url);
      assert.deepEqual(res.json(), ENVELOPE, url);
      assert.ok(!res.body.includes('%') && !res.body.includes('nope') && !res.body.includes('/api/v1'), `the path came back: ${res.body}`);
    }
    await app.close();
  });

  test('what the HTTP parser refuses on the socket: Fastify\'s statuses, in the envelope', async () => {
    const app = buildServer({ probes: [], keys: [] });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as AddressInfo;
    /** Everything the server writes back to one raw request, until it closes the connection. */
    const raw = (request: string) => new Promise<string>((resolve, reject) => {
      const s = connect(port, '127.0.0.1');
      let got = '';
      s.on('data', (d) => { got += d.toString('latin1'); });
      s.on('close', () => resolve(got));
      s.on('error', (e: NodeJS.ErrnoException) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? resolve(got) : reject(e)));
      s.write(request);
    });
    try {
      const cases = [
        // A header block over Node's limit (16 KiB): 431.
        { what: 'a header block too large', request: `GET /health HTTP/1.1\r\nHost: x\r\nX-Pad: ${'p'.repeat(20_000)}\r\n\r\n`, status: 431 },
        // A request line that does not parse: 400.
        { what: 'a request that does not parse', request: 'NOT A REQUEST\r\n\r\n', status: 400 },
      ];
      for (const c of cases) {
        const got = await raw(c.request);
        assert.match(got, new RegExp(`^HTTP/1\\.1 ${c.status} `), `${c.what}: ${got.slice(0, 60)}`);
        const body = got.slice(got.indexOf('\r\n\r\n') + 4);
        assert.deepEqual(JSON.parse(body), ENVELOPE, c.what);
        assert.ok(!got.includes('ppppp') && !got.includes('NOT A'), `${c.what}: the request came back`);
      }
    } finally {
      await app.close();
    }
  });
});
