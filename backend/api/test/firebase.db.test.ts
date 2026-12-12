// منصة مقاولون — FIREBASE-SMS over HTTP, against the database (owner, 7 Nov: "sms with firebase"): POST
// /api/v1/auth/firebase takes the ID token Firebase issued after its SMS check and answers as A2 does. Tokens are signed
// with a test key and checked against a local key set: never Google, never a real SMS.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createPublicKey } from 'node:crypto';
import pg from 'pg';
import { SignJWT, createLocalJWKSet, exportJWK, importPKCS8 } from 'jose';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { firebaseVerifier } from '../src/firebase-token.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { LEGAL, publishLegal, removeAccounts } from './legal-fixture.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
let unpublish: (() => Promise<void>) | null = null;
// Declared in backend/etl/fixtures/known-numbers.txt.
const NEW = '+966552183703', BACK = '+966552183704', SUSPENDED = '+966552183705', BUSY = '+966552183706';
const ALL = [NEW, BACK, SUSPENDED, BUSY];
const PROJECT = 'mokawlon-test';
const rsa = () => generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const API_KEY = rsa(), GOOGLE = rsa();
let auth: AuthDeps;
let iat = Math.floor(Date.now() / 1000) - 5;
/** A Firebase ID token for `phone`, as Firebase issues one after its SMS check; each call a new token. */
const idToken = async (phone: string, over: Record<string, unknown> = {}) => new SignJWT({
  iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: `uid-${phone.slice(-4)}`, iat: iat++, exp: Math.floor(Date.now() / 1000) + 3600,
  auth_time: Math.floor(Date.now() / 1000) - 10, phone_number: phone, firebase: { sign_in_provider: 'phone' }, ...over,
}).setProtectedHeader({ alg: 'RS256', kid: 'g1', typ: 'JWT' }).sign(await importPKCS8(GOOGLE.privateKey, 'RS256'));

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM signup_tickets WHERE phone = ANY($1)', [ALL]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1'", [ALL]);
  await removeAccounts(owner!, ALL);
}
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 5), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', API_KEY.privateKey, API_KEY.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: API_KEY.publicKey }])), totpKey: null,
    sender: { name: 'none', send: async () => { throw new Error('nothing is sent by WhatsApp here'); } },
    firebase: firebaseVerifier({ projectId: PROJECT, keys: createLocalJWKSet({ keys: [{ ...(await exportJWK(createPublicKey(GOOGLE.publicKey))), kid: 'g1', alg: 'RS256' }] }) }),
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    unpublish = await publishLegal(owner);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) { await clean(); await unpublish?.(); } } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const WEB = { 'sec-fetch-site': 'same-origin' };
const server = (a: AuthDeps = auth) => buildServer({ probes: [], keys: [], auth: a, tx: pool! });
type App = ReturnType<typeof server>;
const door = (app: App, token: string, headers: Record<string, string> = APP) =>
  app.inject({ method: 'POST', url: '/api/v1/auth/firebase', payload: { idToken: token }, headers });

describe('SMS sign-in through Firebase (POST /auth/firebase)', () => {
  test('a new number: a sign-up ticket, as A2 gives one, then A3 makes the account and signs it in', async (t) => {
    if (needDb(t)) return; const app = server();
    try {
      const r = await door(app, await idToken(NEW));
      assert.equal(r.statusCode, 200, r.body);
      const b = r.json();
      assert.equal(b.isNew, true); assert.ok(typeof b.signupToken === 'string' && b.signupToken.length > 20);
      const reg = await app.inject({ method: 'POST', url: '/api/v1/auth/register', headers: APP,
        payload: { signupToken: b.signupToken, name: 'عميل جديد', role: 'customer', consents: LEGAL, adult: true } });
      assert.equal(reg.statusCode, 200, reg.body);
      assert.ok(reg.json().accessToken);
      const { rows: [o] } = await owner!.query('SELECT channel::text AS channel, consumed_at IS NOT NULL AS spent FROM otp_requests WHERE phone = $1', [NEW]);
      assert.deepEqual(o, { channel: 'sms', spent: true });
    } finally { await app.close(); }
  });
  test('a returning number signs in: tokens for the app, cookies for the browser; the same token twice is 409, a refreshed one signs in', async (t) => {
    if (needDb(t)) return; const app = server();
    try {
      const id = (await owner!.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'عائد', true) RETURNING id", [BACK])).rows[0].id;
      const token = await idToken(BACK);
      const a = await door(app, token);
      assert.equal(a.statusCode, 200, a.body);
      assert.deepEqual([a.json().accountId, a.json().isNew, typeof a.json().accessToken, typeof a.json().refreshToken], [id, false, 'string', 'string']);
      assert.deepEqual([(await door(app, token)).statusCode, (await door(app, token)).json()], [409, { error: { code: 'token_used' } }]);
      const w = await door(app, await idToken(BACK), WEB);
      assert.equal(w.statusCode, 200, w.body);
      assert.equal(w.json().accessToken, undefined, 'no token in a browser\'s body');
      assert.ok(String(w.headers['set-cookie']).includes('mk_at='));
      assert.equal(Number((await owner!.query('SELECT count(*) FROM sessions WHERE account_id = $1', [id])).rows[0].count), 2);
    } finally { await app.close(); }
  });
  test('refused by name: a bad token, a stale sign-in, a suspended account, a cross-site browser; SMS off when no project is set', async (t) => {
    if (needDb(t)) return; const app = server();
    try {
      const refused = async (p: Promise<{ statusCode: number; json(): unknown }>) => { const r = await p; return [r.statusCode, r.json()]; };
      assert.deepEqual(await refused(door(app, await idToken(BACK, { aud: 'someone-else' }))), [400, { error: { code: 'invalid_token' } }]);
      assert.deepEqual(await refused(door(app, await idToken(BACK, { auth_time: Math.floor(Date.now() / 1000) - 3600 }))), [400, { error: { code: 'stale_token' } }]);
      assert.deepEqual(await refused(door(app, 'x'.repeat(30))), [400, { error: { code: 'invalid_token' } }]);
      const sus = (await owner!.query(`INSERT INTO accounts (phone, name, suspended_at, suspended_until) VALUES ($1, 'موقوف', now(), now() + interval '1 day') RETURNING id`, [SUSPENDED])).rows[0].id;
      assert.deepEqual(await refused(door(app, await idToken(SUSPENDED))), [403, { error: { code: 'account_unavailable' } }]);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM sessions WHERE account_id = $1', [sus])).rows[0].count), 0);
      assert.deepEqual(await refused(door(app, await idToken(BACK), { 'sec-fetch-site': 'cross-site' })), [403, { error: { code: 'cross_site' } }]);
      // The client names no number: a phone beside the token is an unknown field.
      const extra = await app.inject({ method: 'POST', url: '/api/v1/auth/firebase', headers: APP, payload: { idToken: await idToken(BACK), phone: NEW } });
      assert.equal(extra.statusCode, 400);
      // Google's keys out of reach: the network's, not the person's — 503 unavailable, one operator line, no session.
      const heard: string[] = [];
      const down = buildServer({ probes: [], keys: [], auth: { ...auth, firebase: { mode: 'google', check: async () => ({ ok: false, code: 'keys_unavailable' }) } },
        tx: pool!, health: { onFailure: (_n: string, m: string) => { heard.push(m); } } });
      try {
        assert.deepEqual(await refused(door(down, await idToken(BACK))), [503, { error: { code: 'unavailable' } }]);
        assert.deepEqual(heard, ["FIREBASE-SMS: Google's securetoken keys could not be fetched; SMS sign-in answers 503 until they can"]);
      } finally { await down.close(); }
      const off = server({ ...auth, firebase: null });
      try { assert.deepEqual(await refused(door(off, await idToken(BACK))), [503, { error: { code: 'channel_unavailable', reason: 'sms' } }]); }
      finally { await off.close(); }
    } finally { await app.close(); }
  });
  test('A1\'s daily meter for the number counts SMS sign-ins too: the eleventh of the day is 429 daily_limit', async (t) => {
    if (needDb(t)) return; const app = server();
    try {
      await owner!.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'كثير', true)", [BUSY]);
      for (let i = 0; i < 10; i++) {
        await owner!.query("DELETE FROM rate_limits WHERE key = '127.0.0.1'");  // the address's meter is not this test's
        assert.equal((await door(app, await idToken(BUSY))).statusCode, 200, `sign-in ${i + 1}`);
      }
      await owner!.query("DELETE FROM rate_limits WHERE key = '127.0.0.1'");
      const r = await door(app, await idToken(BUSY));
      assert.deepEqual([r.statusCode, r.json()], [429, { error: { code: 'daily_limit' } }]);
    } finally { await app.close(); }
  });
});
