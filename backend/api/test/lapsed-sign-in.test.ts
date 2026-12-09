// منصة مقاولون — a browser's lapsed sign-in on the routes that also take guests, without a database (W-2z).
//
// `mk_at` lives fifteen minutes and the browser drops it then; `mk_in`, the mark, lives as long as `mk_rt`. Every route
// that takes guests — G11, H8, I7, D8, O1, D1, D2 — took the mark without its token for a guest, so a signed-in
// visitor's view counted nobody (the W-2x review's F1). Each now answers it 401 `unauthenticated`, before any query,
// which is why no database is needed to see it; the website then refreshes once and asks again. G1 and G2 joined them
// when they began to leave out the caller's blocked advertisers (W-8a), C1 when the directory left out the caller's
// blocked contractors (W-8b), C7 when the gallery left out their photographs (W-8c), I1 when the sponsored strip left out
// their blocked publishers' ads (W-8f), O1b when a report could name content (REPORT-BY-CONTENT), H1 and H2 when the
// market left out the caller's blocked sellers (W-8a, RBC-c), D2b with D2's list of its customer's ratings (0391), G5 when a closed
// advert began to open for its owner and its taker (the owner, 25 Nov 2026), and the list is held, below, to
// every route of src/ that takes a guest through either guard.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { buildServer } from '../src/server.ts';
import { authFromEnv } from '../src/auth-config.ts';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const ENV = { OTP_PEPPER: 'p'.repeat(40), JWT_KID: 'k1', JWT_PRIVATE_KEY_PEM: keys.privateKey, JWT_PUBLIC_KEY_PEM: keys.publicKey,
  OTP_SENDER: 'log', SITE_ORIGIN: 'https://mokawlon.com' };
const ID = '01890a5d-ac96-774b-bcce-b30209a00999';
const WEB = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };

// Every route that takes guests, as the browser would ask it.
const ROUTES: [string, 'GET' | 'POST', string, object | undefined][] = [
  ['G11', 'POST', `/api/v1/properties/${ID}/views`, {}],
  ['H8', 'POST', `/api/v1/listings/${ID}/views`, {}],
  ['I7', 'POST', `/api/v1/ads/${ID}/views`, {}],
  ['D8', 'POST', `/api/v1/requests/${ID}/views`, {}],
  ['O1', 'POST', '/api/v1/reports', { reportedUserId: ID, kind: 'profile', reason: 'spam' }],
  ['O1b', 'POST', '/api/v1/reports/by-content', { propertyId: ID, reason: 'spam' }],
  ['D1', 'GET', '/api/v1/requests', undefined],
  ['D2', 'GET', `/api/v1/requests/${ID}`, undefined],
  ['D2b', 'GET', `/api/v1/requests/${ID}/poster-reviews`, undefined],
  // S-C1 (0427): a person's public profile and its ratings, through a thing; a guest reads every door but by-thread.
  ['P1', 'GET', `/api/v1/profiles/by-property/${ID}`, undefined],
  ['P1b', 'GET', `/api/v1/profiles/by-property/${ID}/ratings`, undefined],
  // S-C2 (0429): what the person publishes, through the same doors; a guest reads them as the profile.
  ['P1c', 'GET', `/api/v1/profiles/by-property/${ID}/properties`, undefined],
  ['P1d', 'GET', `/api/v1/profiles/by-property/${ID}/listings`, undefined],
  ['P1e', 'GET', `/api/v1/profiles/by-property/${ID}/projects`, undefined],
  ['G1', 'GET', '/api/v1/properties', undefined],
  ['G2', 'GET', '/api/v1/properties/strip', undefined],
  // G5 (25 Nov 2026): a CLOSED advert opens for its owner and its taker, so the detail asks who is reading.
  ['G5', 'GET', `/api/v1/properties/${ID}`, undefined],
  ['C1', 'GET', '/api/v1/contractors', undefined],
  ['C7', 'GET', '/api/v1/ideas', undefined],
  ['I1', 'GET', '/api/v1/ads/strip', undefined],
  ['H1', 'GET', '/api/v1/listings', undefined],
  ['H2', 'GET', '/api/v1/listings/strip', undefined],
  // H3 (goods P1b, 9 Dec 2026): a CLOSED good opens for its owner and its takers, so the detail asks who is reading.
  ['H3', 'GET', `/api/v1/listings/${ID}`, undefined],
];
// The reads among them: from another site a read answers a guest, where the others refuse.
const READS = new Set(['D1', 'D2', 'D2b', 'P1', 'P1b', 'P1c', 'P1d', 'P1e', 'G1', 'G2', 'G5', 'C1', 'C7', 'I1', 'H1', 'H2', 'H3']);

async function serve() {
  const r = await authFromEnv(ENV, () => {});
  assert.ok(r.ok, 'the test\'s own sign-in configuration');
  if (!r.ok) throw new Error('unreachable');
  // Past the guard every route reaches for the database, which is not there: a 500, and never the guard's 401.
  const app = buildServer({ probes: [], keys: [], auth: r.auth,
    tx: { connect: async () => { throw new Error('no db'); } },
    db: { query: async () => { throw new Error('no db'); } } as never });
  const token = (await r.auth.signer.sign({ accountId: ID, sessionId: ID })).token;
  return { app, token };
}

describe('the API\'s mark without its token, on every route that also takes guests', () => {
  for (const [name, method, url, payload] of ROUTES) {
    test(`${name}: 401 unauthenticated for the mark alone; a guest without it, or from the app; the account with its token`, async () => {
      const { app, token } = await serve();
      try {
        const ask = (headers: Record<string, string>) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
        const lapsed = await ask({ ...WEB, cookie: 'mk_in=1' });
        assert.deepEqual([lapsed.statusCode, lapsed.json()], [401, { error: { code: 'unauthenticated' } }], 'the mark alone was taken for a guest');
        // The same request, each way the guard must let through: past it, the absent database answers.
        for (const [why, headers] of [
          ['no mark', WEB],
          ['a mark that is not the API\'s value', { ...WEB, cookie: 'mk_in=0' }],
          ['the mark and its token', { ...WEB, cookie: `mk_in=1; mk_at=${token}` }],
          ['the app, which sends no cookies the API reads', { ...APP, cookie: 'mk_in=1' }],
        ] as [string, Record<string, string>][]) {
          const res = await ask(headers);
          assert.equal(res.statusCode, 500, `${why}: refused before the database (${res.statusCode} ${res.body})`);
        }
        // A token that does not verify is refused by the verifier's own code, mark or none.
        const bad = await ask({ ...WEB, cookie: 'mk_in=1; mk_at=nope' });
        assert.deepEqual([bad.statusCode, bad.json().error.code], [401, 'token_invalid']);
      } finally { await app.close(); }
    });
  }

  test('from another site the mark earns nothing: the guarded routes refuse the request, the reads take a guest', async () => {
    const { app } = await serve();
    try {
      for (const [name, method, url, payload] of ROUTES) {
        const res = await app.inject({ method, url, headers: { 'sec-fetch-site': 'cross-site', cookie: 'mk_in=1' }, ...(payload ? { payload } : {}) });
        if (READS.has(name)) assert.equal(res.statusCode, 500, `${name}: a cross-site read is a guest's (${res.body})`);
        else assert.deepEqual([res.statusCode, res.json()], [403, { error: { code: 'cross_site' } }], name);
      }
    } finally { await app.close(); }
  });
});

describe('the list is the set', () => {
  // Every route of src/ whose handler takes a guest through either guard — `viewer` (server.ts) or `signedInOrGuest`
  // (views-routes.ts, request-routes.ts, report-routes.ts) — matched one to one with ROUTES. A path built in a loop is
  // expanded from the loop's own array; a path the walk cannot read or expand fails, rather than passing unseen. And
  // the walk's registrations are held to the server's own, as sets: each one the walk reads is served, and the counts
  // agree, so a route registered in a way the walk does not read (`app.route(…)`, a plugin) fails.
  test('every guarded route in src/ is in the list above, once, and the list holds nothing else', async () => {
    const dir = new URL('../src/', import.meta.url);
    const all: { where: string; method: string; path: string; guarded: boolean }[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const src = readFileSync(new URL(f, dir), 'utf8');
      const at = [...src.matchAll(/\bapp\.(get|post|put|patch|delete)\(/g)].map((m) => m.index!);
      at.forEach((i, n) => {
        const route = src.slice(i, at[n + 1] ?? src.length);
        const guarded = /\b(?:viewer|signedInOrGuest)\(req\b/.test(route);
        // A helper that registers a route per call (`const action = (path: string, …) => { app.post(path, …` in
        // complaint-routes.ts) is expanded from its calls in the same file, as a loop is from its array.
        const helper = /^app\.(\w+)\((\w+),/.exec(route);
        if (helper) {
          const def = new RegExp(`const (\\w+) = \\(${helper[2]}: string[^]*$`).exec(src.slice(Math.max(0, i - 400), i));
          const calls = def ? [...src.matchAll(new RegExp(`^\\s*${def[1]}\\('([^']+)'`, 'gm'))].map((c) => c[1]) : [];
          assert.ok(calls.length > 0, `${f}: a route registered by a helper the walk cannot expand: ${route.slice(0, 80)}`);
          for (const one of calls) all.push({ where: f, method: helper[1].toUpperCase(), path: one, guarded });
          return;
        }
        const m = /^app\.(\w+)\((['`])([^'`]+)\2/.exec(route);
        assert.ok(m, `${f}: a route whose path the walk cannot read: ${route.slice(0, 80)}`);
        const [, method, , path] = m!;
        const vars = [...path.matchAll(/\$\{(\w+)\}/g)].map((v) => v[1]);
        let paths = [path];
        if (vars.length) {
          const loop = /for \(const \[(\w+)[^\]]*\] of \[([\s\S]*?)\] as [^)]*\)\s*\{\s*$/.exec(src.slice(Math.max(0, i - 600), i));
          assert.ok(loop && vars.length === 1 && vars[0] === loop[1], `${f}: ${path} is built in a way the walk cannot expand`);
          paths = [...loop![2].matchAll(/\[\s*'([^']+)'/g)].map((t) => path.replace(`\${${vars[0]}}`, t[1]));
          assert.ok(paths.length > 0, `${f}: ${path}'s loop array read empty`);
        }
        for (const one of paths) all.push({ where: f, method: method.toUpperCase(), path: one, guarded });
      });
    }
    const { app } = await serve();
    try {
      await app.ready();
      const served = [...app.printRoutes({ commonPrefix: false }).matchAll(/\(([A-Z, ]+)\)/g)]
        .flatMap((m) => m[1].split(', ')).filter((verb) => verb !== 'HEAD');
      // Each registration the walk read is one the server serves, so equal counts are equal sets: a line the walk takes
      // for a registration (an old note in a comment) cannot cancel one it misses (the reviewer's M4).
      const unserved = all.filter((r) => !app.hasRoute({ method: r.method as 'GET', url: r.path })).map((r) => `${r.method} ${r.path}`);
      assert.deepEqual(unserved, [], 'CONTROL: the walk read a registration the server does not serve');
      assert.equal(all.length, served.length, `CONTROL: the walk read ${all.length} registrations, the server holds ${served.length}`);
    } finally { await app.close(); }
    const found = all.filter((r) => r.guarded);
    const where = new Set(found.map((r) => r.where));
    assert.ok(['server.ts', 'views-routes.ts', 'request-routes.ts', 'report-routes.ts'].every((f) => where.has(f)) && found.length >= ROUTES.length,
      `CONTROL: the walk finds both guards in their four files (${[...where]}, ${found.length})`);
    const shape = (path: string) => new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`);
    // A STATIC segment beats a parameter, as the router resolves it (`/properties/strip` is G2's, not `/properties/:slugOrId`'s; the
    // detail route G5 is a parameter beside it since 25 Nov 2026): a listed URL belongs to the most specific route it fits, and a route
    // with a parameter is listed by the URLs no static route takes.
    const staticPaths = new Set(found.filter((r) => !r.path.includes(':')).map((r) => `${r.method} ${r.path}`));
    const takenByStatic = (method: string, url: string) => staticPaths.has(`${method} ${url}`);
    const unlisted = found.filter((r) => ROUTES.filter(([, method, url]) => method === r.method && shape(r.path).test(url)
      && (!r.path.includes(':') || !takenByStatic(method, url))).length !== 1);
    const unfound = ROUTES.filter(([, method, url]) => found.filter((r) => r.method === method && shape(r.path).test(url)
      && (!r.path.includes(':') || !takenByStatic(method, url))).length !== 1);
    assert.deepEqual(unlisted.map((r) => `${r.method} ${r.path} (${r.where})`), [], 'a route that takes a guest takes the mark, and is tested for it here');
    assert.deepEqual(unfound.map(([name]) => name), [], 'every listed route is one guarded route');
  });
});

describe('one reading of the token', () => {
  test('no route reads the access token but the guards, so none can take a lapsed sign-in for a guest on its own', () => {
    const dir = new URL('../src/', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
    assert.ok(files.includes('views-routes.ts') && files.length > 20, `CONTROL: the walk reads the API's routes (${files.length})`);
    const readers = files.filter((f) => /\baccessToken\(/.test(readFileSync(new URL(f, dir), 'utf8')));
    assert.deepEqual(readers, ['auth-routes.ts']);
  });
});
