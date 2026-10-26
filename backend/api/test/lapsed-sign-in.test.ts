// منصة مقاولون — a browser's lapsed sign-in on the routes that also take guests, without a database (W-2z).
//
// `mk_at` lives fifteen minutes and the browser drops it then; `mk_in`, the mark, lives as long as `mk_rt`. Every route
// that takes guests — G11, H8, I7, D8, O1, D1, D2 — took the mark without its token for a guest, so a signed-in
// visitor's view counted nobody (the W-2x review's F1). Each now answers it 401 `unauthenticated`, before any query,
// which is why no database is needed to see it; the website then refreshes once and asks again. G1 and G2 joined them
// when they began to leave out the caller's blocked advertisers (W-8a), C1 when the directory left out the caller's
// blocked contractors (W-8b), C7 when the gallery left out their photographs (W-8c), and the list is held to every
// route that reads a viewer, below.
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
  ['D1', 'GET', '/api/v1/requests', undefined],
  ['D2', 'GET', `/api/v1/requests/${ID}`, undefined],
  ['G1', 'GET', '/api/v1/properties', undefined],
  ['G2', 'GET', '/api/v1/properties/strip', undefined],
  ['C1', 'GET', '/api/v1/contractors', undefined],
  ['C7', 'GET', '/api/v1/ideas', undefined],
];
// The reads among them: from another site a read answers a guest, where the others refuse.
const READS = new Set(['D1', 'D2', 'G1', 'G2', 'C1', 'C7']);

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
  test('every route of server.ts that reads a viewer is in the list above', () => {
    const src = readFileSync(new URL('../src/server.ts', import.meta.url), 'utf8');
    const routes = src.split(/(?=\bapp\.(?:get|post|put|patch|delete)\(')/).filter((r) => /^app\./.test(r));
    const viewers = routes.filter((r) => /\bviewer\(req\b/.test(r)).map((r) => /^app\.\w+\('([^']+)'/.exec(r)![1]);
    assert.ok(routes.length > 20 && viewers.includes('/api/v1/requests'), `CONTROL: the walk reads the routes (${routes.length}, ${viewers})`);
    const missing = viewers.filter((path) => {
      const shape = new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`);
      return !ROUTES.some(([, method, url]) => method === 'GET' && shape.test(url));
    });
    assert.deepEqual(missing, [], 'a route that reads a viewer takes the mark, and is tested for it here');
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
