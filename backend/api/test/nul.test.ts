// منصة مقاولون — a NUL in anything a request carries is refused at the door, on every route, before the route runs
// (B-NUL).
//
// Postgres text cannot hold U+0000. A value carrying one passed every schema that did not name it and failed at the
// bind, as a 500 after the route had run: rev11 measured it on the eight public routes keyed by `slugOrId`, and
// projectSummary had needed a pattern of its own for it (F3). The set is every route the server registers, read from
// the definer (buildServer's onRoute), and each part a request carries: its parameters, its query, and, where the
// method has one, its body. Headers, and a NUL written raw into the path, are the HTTP parser's: refused before any
// route is found.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import type { RouteOptions } from 'fastify';
import { buildServer, hasNul } from '../src/server.ts';

const NUL = 'a\u0000b';
const refused = (part: string) => ({ error: { code: 'validation_failed', issues: [`${part} must not contain U+0000`] } });
const WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

describe('a NUL is refused at the door, on every route the server registers (B-NUL)', () => {
  const routes: RouteOptions[] = [];
  const app = buildServer({ probes: [], keys: [], onRoute: (r) => { routes.push(r); } });
  // Every method of every route, HEAD left out: Fastify adds one beside each GET, and it answers with no body to read.
  // Read after ready, so a route a plugin registers late is in the set too.
  let doors: { method: string; url: string }[] = [];
  before(async () => {
    await app.ready();
    doors = routes.flatMap((r) => [r.method].flat().filter((m) => m !== 'HEAD').map((method) => ({ method: method as string, url: r.url })));
  });
  after(() => app.close());
  /** The route's address with each parameter given `value`. */
  const at = (url: string, value: string) => url.replace(/:[A-Za-z0-9_]+/g, encodeURIComponent(value));
  const ask = (method: string, url: string, payload?: unknown) =>
    app.inject({ method: method as 'GET', url, ...(payload === undefined ? {} : { payload: payload as object }) });

  test('in a path parameter, the query and the body: 400, naming the part and nothing it was sent', async () => {
    const wrong: string[] = [];
    let asked = 0;
    for (const d of doors) {
      const cells: [string, string, unknown?][] = [['querystring', `${at(d.url, 'x')}?nul=${encodeURIComponent(NUL)}`]];
      if (/:[A-Za-z]/.test(d.url)) cells.push(['params', at(d.url, NUL)]);
      if (WITH_BODY.has(d.method)) cells.push(['body', at(d.url, 'x'), { nul: NUL, nested: [{ deeper: NUL }] }]);
      for (const [part, url, payload] of cells) {
        asked += 1;
        const res = await ask(d.method, url, payload);
        if (res.statusCode !== 400 || res.body !== JSON.stringify(refused(part))) wrong.push(`${d.method} ${d.url} ${part}: ${res.statusCode} ${res.body.slice(0, 80)}`);
      }
    }
    assert.deepEqual(wrong, []);
    // CONTROL: the walk read the routes it should have, in each part.
    assert.ok(doors.length > 100, `only ${doors.length} doors found`);
    assert.ok(asked > 2 * doors.length, `only ${asked} cells asked`);
  });

  test('CONTROL: the same cells without the NUL are not that refusal', async () => {
    const same: string[] = [];
    for (const d of doors) {
      const cells: [string, unknown?][] = [[`${at(d.url, 'ab')}?nul=ab`]];
      if (WITH_BODY.has(d.method)) cells.push([at(d.url, 'x'), { nul: 'ab' }]);
      for (const [url, payload] of cells) {
        const res = await ask(d.method, url, payload);
        if (res.body.includes('U+0000')) same.push(`${d.method} ${d.url}`);
      }
    }
    assert.deepEqual(same, []);
  });

  test('a key carrying a NUL is refused too, and a path no route matches keeps its one answer, 404', async () => {
    const key = await ask('POST', '/api/v1/reports', { [NUL]: 'x' });
    assert.equal(key.statusCode, 400);
    assert.deepEqual(key.json(), refused('body'));
    const text = await app.inject({ method: 'POST', url: '/api/v1/reports', headers: { 'content-type': 'text/plain' }, payload: NUL });
    assert.deepEqual(text.json(), refused('body'));
    for (const url of ['/nope/a%00b', '/api/v1/nope/a%00b']) {
      const res = await ask('GET', url);
      assert.equal(res.statusCode, 404, url);
      assert.deepEqual(res.json(), { error: { code: 'not_found' } }, url);
    }
  });
});

describe('the walk itself', () => {
  test('finds a NUL in a string, a key or a value at any depth, and nothing else', () => {
    for (const yes of [NUL, { a: NUL }, { [NUL]: 1 }, [1, [2, [3, { b: [NUL] }]]], { a: { b: { c: { d: NUL } } } }]) assert.equal(hasNul(yes), true, JSON.stringify(yes));
    for (const no of ['ab', '', null, undefined, 0, true, { a: 'b' }, [1, 'x', { y: null }], { a: '\u0001\u001f' }]) assert.equal(hasNul(no), false, JSON.stringify(no));
  });
  test('a body nested as deep as its size allows does not run it out of stack', () => {
    let deep: unknown = NUL;
    for (let i = 0; i < 200_000; i++) deep = [deep];
    assert.equal(hasNul(deep), true);
  });
});

describe('what the HTTP parser refuses before any route: a NUL in a header, or raw in the path', () => {
  test('400 in the envelope, closed', async () => {
    const app = buildServer({ probes: [], keys: [] });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as AddressInfo;
    const raw = (request: string) => new Promise<string>((resolve, reject) => {
      const s = connect(port, '127.0.0.1');
      let got = '';
      s.on('data', (d) => { got += d.toString('latin1'); });
      s.on('close', () => resolve(got));
      s.on('error', (e: NodeJS.ErrnoException) => (e.code === 'ECONNRESET' || e.code === 'EPIPE' ? resolve(got) : reject(e)));
      s.write(request);
    });
    try {
      for (const [what, request] of [
        ['a header the API reads', `GET /health HTTP/1.1\r\nHost: x\r\nX-Mokawlon-Platform: ${NUL}\r\n\r\n`],
        ['the user agent', `GET /health HTTP/1.1\r\nHost: x\r\nUser-Agent: ${NUL}\r\n\r\n`],
        ['the path, unescaped', `GET /api/v1/ads/${NUL} HTTP/1.1\r\nHost: x\r\n\r\n`],
      ]) {
        const got = await raw(request);
        assert.match(got, /^HTTP\/1\.1 400 /, what);
        assert.deepEqual(JSON.parse(got.slice(got.indexOf('\r\n\r\n') + 4)), { error: { code: 'bad_request' } }, what);
        assert.match(got.slice(0, got.indexOf('\r\n\r\n')), /\r\nconnection: close/i, `${what}: closed`);
      }
    } finally {
      await app.close();
    }
  });
});
