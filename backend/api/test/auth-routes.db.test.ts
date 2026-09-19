// منصة مقاولون — A1-A4 over HTTP, against the database, as the app role (11c).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { importSPKI, jwtVerify } from 'jose';
import { buildServer } from '../src/server.ts';
import { makeSigner, ISSUER, AUDIENCE } from '../src/tokens.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const APPNEW = '+966552170025';
const WEBBACK = '+966552170026';
const SUSPENDED = '+966552170027';
const ALL = [APPNEW, WEBBACK, SUSPENDED];
const SITE = 'https://mokawlon.com';

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM signup_tickets WHERE phone = ANY($1)', [ALL]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1'", [ALL]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [ALL]);
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 9), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: SITE, secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { if (owner && pool) await clean(); await pool?.end(); await owner?.end(); });

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

const server = () => buildServer({ probes: [], keys: [], auth, tx: pool! });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const WEB = { 'sec-fetch-site': 'same-origin' };
const cookiesOf = (res: { headers: Record<string, unknown> }): string[] => {
  const h = res.headers['set-cookie'];
  return Array.isArray(h) ? h.map(String) : h ? [String(h)] : [];
};
const valueOf = (cookies: string[], name: string) =>
  decodeURIComponent(cookies.find((c) => c.startsWith(`${name}=`))?.split(';')[0].slice(name.length + 1) ?? '');

describe('sign-in over HTTP', () => {
  test('THE APP: a new number — a wrong code, the right one, a ticket, registration, tokens in the body', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload, headers: APP });
    const a1 = await post('/api/v1/auth/otp/request', { phone: APPNEW });
    assert.deepEqual([a1.statusCode, a1.json()], [200, { expiresInSeconds: 300 }]);
    const code = sent.get(APPNEW)!;
    assert.match(code, /^\d{6}$/);
    // The code is in no response.
    assert.ok(!a1.body.includes(code));

    const wrong = await post('/api/v1/auth/otp/verify', { phone: APPNEW, code: code === '000000' ? '111111' : '000000' });
    assert.deepEqual([wrong.statusCode, wrong.json()], [400, { error: { code: 'wrong_code', attemptsRemaining: 4 } }]);

    const a2 = await post('/api/v1/auth/otp/verify', { phone: APPNEW, code });
    assert.equal(a2.statusCode, 200);
    const { isNew, signupToken } = a2.json();
    assert.equal(isNew, true);

    const a3 = await post('/api/v1/auth/register', { signupToken, name: 'مؤسسة التطبيق', role: 'contractor' });
    assert.equal(a3.statusCode, 200);
    const me = a3.json();
    assert.deepEqual(Object.keys(me).sort(),
      ['accessExpiresIn', 'accessToken', 'accountId', 'isNew', 'refreshToken', 'refreshValidUntil']);
    assert.equal(cookiesOf(a3).length, 0, 'the app was sent cookies');
    const { payload } = await jwtVerify(me.accessToken, await importSPKI(keys.publicKey, 'RS256'),
      { issuer: ISSUER, audience: AUDIENCE });
    assert.equal(payload.sub, me.accountId);
    // The session records the app's platform and build.
    const s = (await owner!.query('SELECT platform::text AS p, app_build AS b FROM sessions WHERE id = $1', [payload.sid])).rows[0];
    assert.deepEqual(s, { p: 'android', b: 34 });

    // The ticket signs in once; a made-up one is refused too.
    for (const token of [signupToken, 'y'.repeat(43)]) {
      const again = await post('/api/v1/auth/register', { signupToken: token, name: 'x', role: 'customer' });
      assert.deepEqual([again.statusCode, again.json()], [401, { error: { code: 'signup_token_invalid' } }]);
    }

    const a4 = await post('/api/v1/auth/refresh', { refreshToken: me.refreshToken });
    assert.equal(a4.statusCode, 200);
    assert.notEqual(a4.json().refreshToken, me.refreshToken);
    await app.close();
  });

  test('THE BROWSER: a returning customer gets HttpOnly cookies, no tokens in the body; reuse ends the family', async (t) => {
    if (needDb(t)) return;
    await owner!.query('INSERT INTO accounts (phone, name) VALUES ($1, $2)', [WEBBACK, 'عميل المتصفح']);
    const app = server();
    const a1 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: WEBBACK }, headers: WEB });
    // Exactly one key: the answer is the same for every well-formed number (mokawlon-47).
    assert.deepEqual([a1.statusCode, Object.keys(a1.json())], [200, ['expiresInSeconds']]);
    const a2 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: WEBBACK, code: sent.get(WEBBACK) }, headers: WEB });
    assert.equal(a2.statusCode, 200);
    assert.deepEqual(Object.keys(a2.json()).sort(), ['accountId', 'isNew']);
    const cookies = cookiesOf(a2);
    // The tokens are in the cookies and nowhere in the body — read in the raw body, not the parsed keys.
    for (const name of ['mk_at', 'mk_rt']) {
      const value = valueOf(cookies, name);
      assert.ok(value.length > 20, `no ${name} cookie`);
      assert.ok(!a2.body.includes(value), `${name} is in the body`);
    }

    // The same code again, after it signed in: refused by name, never a 500 (mokawlon-47).
    const reused = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: WEBBACK, code: sent.get(WEBBACK) }, headers: WEB });
    assert.deepEqual([reused.statusCode, reused.json()], [400, { error: { code: 'no_pending_code' } }]);
    assert.equal(cookiesOf(reused).length, 0, 'a refused verify set cookies');
    const at = cookies.find((c) => c.startsWith('mk_at='))!;
    const rt = cookies.find((c) => c.startsWith('mk_rt='))!;
    for (const c of [at, rt]) {
      assert.match(c, /; HttpOnly/); assert.match(c, /; SameSite=Lax/); assert.match(c, /; Secure/);
    }
    assert.match(at, /; Path=\/;/);
    // The refresh token goes only to the refresh route, never to a page render.
    assert.match(rt, /; Path=\/api\/v1\/auth;/);

    // Refresh by the cookie alone.
    const first = valueOf(cookies, 'mk_rt');
    const r1 = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {}, headers: { ...WEB, cookie: `mk_rt=${encodeURIComponent(first)}` } });
    assert.equal(r1.statusCode, 200);
    const next = valueOf(cookiesOf(r1), 'mk_rt');
    assert.ok(next && next !== first);
    assert.ok(!r1.body.includes(next) && !r1.body.includes(valueOf(cookiesOf(r1), 'mk_at')), 'a rotated token is in the body');

    // A refresh cookie that does not decode is an unknown token, not a 500.
    const garbled = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {}, headers: { ...WEB, cookie: 'mk_rt=%E0%A4%A' } });
    assert.deepEqual([garbled.statusCode, garbled.json()], [401, { error: { code: 'token_invalid' } }]);

    // The old cookie presented again, past the thirty-second grace: the family is revoked,
    // and the dead cookie is cleared.
    await owner!.query(`UPDATE sessions SET created_at = created_at - interval '1 minute'
                         WHERE account_id = $1`, [a2.json().accountId]);
    const replay = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {}, headers: { ...WEB, cookie: `mk_rt=${encodeURIComponent(first)}` } });
    assert.deepEqual([replay.statusCode, replay.json()], [401, { error: { code: 'session_revoked', reason: 'reuse' } }]);
    assert.match(cookiesOf(replay).join('\n'), /mk_rt=; .*Max-Age=0/);
    const newest = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {}, headers: { ...WEB, cookie: `mk_rt=${encodeURIComponent(next)}` } });
    assert.equal(newest.statusCode, 401, 'the newest token outlived its revoked family');
    await app.close();
  });

  test('a SUSPENDED account verifies its code and is refused a session: 403, and no session made', async (t) => {
    if (needDb(t)) return;
    const id = (await owner!.query(
      `INSERT INTO accounts (phone, name, suspended_at, suspended_until) VALUES ($1, 'موقوف', now(), now() + interval '1 day') RETURNING id`,
      [SUSPENDED])).rows[0].id;
    const app = server();
    await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: SUSPENDED }, headers: APP });
    const a2 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: SUSPENDED, code: sent.get(SUSPENDED) }, headers: APP });
    assert.deepEqual([a2.statusCode, a2.json()], [403, { error: { code: 'account_unavailable' } }]);
    assert.equal(Number((await owner!.query('SELECT count(*) FROM sessions WHERE account_id = $1', [id])).rows[0].count), 0);
    await app.close();
  });
});
