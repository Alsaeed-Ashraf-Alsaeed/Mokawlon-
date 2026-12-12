// منصة مقاولون — A1-A4 over HTTP, against the database, as the app role (11c).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import pg from 'pg';
import { importSPKI, jwtVerify } from 'jose';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier, ISSUER, AUDIENCE } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import { base32Decode, codeFor, generateSecret, sealSecret, STEP_SECONDS } from '../src/totp.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { isSessionEnded, withActor } from '../../core/src/actor.ts';
import { LEGAL, publishLegal, removeAccounts } from './legal-fixture.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
let unpublish: (() => Promise<void>) | null = null;

// Declared in backend/etl/fixtures/known-numbers.txt.
const APPNEW = '+966552170025';
const WEBBACK = '+966552170026';
const SUSPENDED = '+966552170027';
const APPOUT = '+966552170030';
const WEBOUT = '+966552170031';
const OTHER = '+966552170032';
const MOD = '+966552170035';
const MODNEW = '+966552170036';
const PLAIN = '+966552170037';
const ALL = [APPNEW, WEBBACK, SUSPENDED, APPOUT, WEBOUT, OTHER, MOD, MODNEW, PLAIN];
const SITE = 'https://mokawlon.com';

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const KEK = randomBytes(32);
const sent = new Map<string, string>();
let auth: AuthDeps;

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM signup_tickets WHERE phone = ANY($1)', [ALL]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1'", [ALL]);
  await owner!.query('DELETE FROM push_tokens WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [ALL]);
  await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE scope = 'moderator_totp' AND key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))", [ALL]);
  await removeAccounts(owner!, ALL);
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 9), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: KEK,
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
    unpublish = await publishLegal(owner);
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => {
  try { if (owner && pool) { await clean(); await unpublish?.(); } } finally { await pool?.end(); await owner?.end(); }
});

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

    // A name with no letter or digit is refused by its field, as B2 refuses it (Y3), before the ticket is read: the
    // same ticket then makes the account.
    for (const bad of ['!!!', '\u200b']) {
      const refused = await post('/api/v1/auth/register', { signupToken, name: bad, role: 'contractor', consents: LEGAL, adult: true });
      assert.deepEqual([refused.statusCode, refused.json()], [400, { error: { code: 'invalid', field: 'name' } }], JSON.stringify(bad));
    }
    // No acceptance is no account (owner, 22 October 2026), and a missing half names itself; an acceptance of a
    // version that is not the published one is the screen's stale text, a conflict the person can act on.
    const missing: [object | undefined, string][] = [
      [undefined, "body must have required property 'consents'"],
      [{ terms: LEGAL.terms }, "/consents must have required property 'privacy'"],
    ];
    for (const [consents, issue] of missing) {
      const unaccepted = await post('/api/v1/auth/register', { signupToken, name: 'مؤسسة التطبيق', role: 'contractor', consents, adult: true });
      assert.deepEqual([unaccepted.statusCode, unaccepted.json()], [400, { error: { code: 'validation_failed', issues: [issue] } }]);
    }
    const stale = await post('/api/v1/auth/register',
      { signupToken, name: 'مؤسسة التطبيق', role: 'contractor', consents: { ...LEGAL, privacy: 'privacy-000000000000' }, adult: true });
    assert.deepEqual([stale.statusCode, stale.json()], [409, { error: { code: 'conflict', reason: 'legal_changed' } }]);
    // 29-a (0580): «أقر بأن عمري 18 سنة أو أكثر» unticked is the person's to fix, by its field, before the ticket is read;
    // left out of the body, the body is refused as any missing field is. The same ticket then makes the account.
    const minor = await post('/api/v1/auth/register', { signupToken, name: 'مؤسسة التطبيق', role: 'contractor', consents: LEGAL, adult: false });
    assert.deepEqual([minor.statusCode, minor.json()], [400, { error: { code: 'invalid', field: 'adult' } }]);
    const unstated = await post('/api/v1/auth/register', { signupToken, name: 'مؤسسة التطبيق', role: 'contractor', consents: LEGAL });
    assert.deepEqual([unstated.statusCode, unstated.json()],
      [400, { error: { code: 'validation_failed', issues: ["body must have required property 'adult'"] } }]);
    assert.equal(Number((await owner!.query('SELECT count(*) FROM accounts WHERE phone = $1', [APPNEW])).rows[0].count), 0);
    // No version published at all is not the screen's stale text (the T-1 review's L1): the platform's to fix, so
    // refused as not configured, which the operator hears, and the ticket left for the account below.
    const heard: string[] = [];
    const reporting = buildServer({ probes: [], keys: [], auth, tx: pool!, health: { onFailure: (_n: string, m: string) => { heard.push(m); } } });
    await owner!.query("DELETE FROM app_config WHERE key = 'legal'");
    try {
      const unpublished = await reporting.inject({ method: 'POST', url: '/api/v1/auth/register', headers: APP,
        payload: { signupToken, name: 'مؤسسة التطبيق', role: 'contractor', consents: LEGAL, adult: true } });
      assert.deepEqual([unpublished.statusCode, unpublished.json()], [503, { error: { code: 'not_configured' } }]);
      assert.deepEqual(heard, ["A3: app_config has no 'legal' row, so every sign-up is refused until the versions are published"]);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM accounts WHERE phone = $1', [APPNEW])).rows[0].count), 0);
    } finally {
      await publishLegal(owner!);
      await reporting.close();
    }
    const a3 = await post('/api/v1/auth/register', { signupToken, name: 'مؤسسة التطبيق', role: 'contractor', consents: LEGAL, adult: true });
    assert.equal(a3.statusCode, 200);
    const me = a3.json();
    assert.deepEqual((await owner!.query(
      'SELECT document, version FROM account_consents WHERE account_id = $1 ORDER BY document', [me.accountId])).rows,
    [{ document: 'privacy', version: LEGAL.privacy }, { document: 'terms', version: LEGAL.terms }]);
    const stated = (await owner!.query('SELECT adult_declared_at, created_at FROM accounts WHERE id = $1', [me.accountId])).rows[0];
    assert.ok(stated.adult_declared_at instanceof Date, 'the statement is kept, with when (0580)');
    // Out of the directory at once: other test files page it at the same time, and a new
    // contractor there moves their pages (mokawlon-a0, 14 — the canary fixtures' reason).
    await owner!.query('UPDATE accounts SET is_canary = true WHERE id = $1', [me.accountId]);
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
      const again = await post('/api/v1/auth/register', { signupToken: token, name: 'x', role: 'customer', consents: LEGAL, adult: true });
      assert.deepEqual([again.statusCode, again.json()], [401, { error: { code: 'signup_token_invalid' } }]);
    }

    const a4 = await post('/api/v1/auth/refresh', { refreshToken: me.refreshToken });
    assert.equal(a4.statusCode, 200);
    assert.notEqual(a4.json().refreshToken, me.refreshToken);
    await app.close();
  });

  test('THE BROWSER: a returning customer gets its tokens as HttpOnly cookies and the header\'s readable mark, no tokens in the body; reuse ends the family', async (t) => {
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
    // The header's mark (W-1f): `mk_in=1` on `/`, readable by a script, for exactly as long as mk_rt.
    const mark = cookies.find((c) => c.startsWith('mk_in='))!;
    assert.match(mark, /^mk_in=1; Path=\/; Max-Age=\d+; SameSite=Lax; Secure$/);
    assert.doesNotMatch(mark, /HttpOnly/);
    const maxAge = (c: string) => Number(/Max-Age=(\d+)/.exec(c)![1]);
    assert.ok(maxAge(mark) > 86_400 && maxAge(mark) === maxAge(rt), `mk_in lives ${maxAge(mark)} s, mk_rt ${maxAge(rt)} s`);
    assert.equal(cookies.length, 3, `cookies: ${cookies.map((c) => c.split('=')[0]).join(', ')}`);

    // Refresh by the cookie alone.
    const first = valueOf(cookies, 'mk_rt');
    const r1 = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {}, headers: { ...WEB, cookie: `mk_rt=${encodeURIComponent(first)}` } });
    assert.equal(r1.statusCode, 200);
    const next = valueOf(cookiesOf(r1), 'mk_rt');
    assert.ok(next && next !== first);
    assert.ok(!r1.body.includes(next) && !r1.body.includes(valueOf(cookiesOf(r1), 'mk_at')), 'a rotated token is in the body');
    assert.equal(valueOf(cookiesOf(r1), 'mk_in'), '1', 'a refresh did not renew the header mark');

    // A refresh cookie that does not decode is an unknown token, not a 500.
    const garbled = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {}, headers: { ...WEB, cookie: 'mk_rt=%E0%A4%A' } });
    assert.deepEqual([garbled.statusCode, garbled.json()], [401, { error: { code: 'token_invalid' } }]);
    // A refused refresh clears the mark with the dead refresh cookie: the header stops drawing «حسابي». And the access
    // token, so the request the site's door asks again after it goes as a guest (the W-2z review's F1).
    assert.match(cookiesOf(garbled).join('\n'), /mk_in=; Path=\/; Max-Age=0; SameSite=Lax/);
    assert.match(cookiesOf(garbled).join('\n'), /mk_at=; Path=\/; Max-Age=0/);

    // The old cookie presented again, past the thirty-second grace: the family is revoked,
    // and the dead cookie is cleared.
    await owner!.query(`UPDATE sessions SET created_at = created_at - interval '1 minute'
                         WHERE account_id = $1`, [a2.json().accountId]);
    const replay = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: {}, headers: { ...WEB, cookie: `mk_rt=${encodeURIComponent(first)}` } });
    assert.deepEqual([replay.statusCode, replay.json()], [401, { error: { code: 'session_revoked', reason: 'reuse' } }]);
    assert.match(cookiesOf(replay).join('\n'), /mk_rt=; .*Max-Age=0/);
    assert.match(cookiesOf(replay).join('\n'), /mk_in=; Path=\/; Max-Age=0/);
    assert.match(cookiesOf(replay).join('\n'), /mk_at=; Path=\/; Max-Age=0/);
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

describe('signing out over HTTP (12)', () => {
  /** A returning account signed in through A1-A2, as the app or as a browser. */
  const signIn = async (app: ReturnType<typeof server>, phone: string, headers: Record<string, string>) => {
    await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers });
    return app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers });
  };
  const live = async (accountId: string) => Number((await owner!.query(
    'SELECT count(*) FROM sessions WHERE account_id = $1 AND revoked_at IS NULL', [accountId])).rows[0].count);

  test('THE APP: no token, a bad one, an expired one are 401s by name; then A5 ends the sign-in and its refresh', async (t) => {
    if (needDb(t)) return;
    await owner!.query('INSERT INTO accounts (phone, name) VALUES ($1, $2)', [APPOUT, 'عميل التطبيق']);
    const app = server();
    const me = (await signIn(app, APPOUT, APP)).json();
    assert.equal(await live(me.accountId), 1);
    const post = (url: string, payload: object, extra: Record<string, string> = {}) =>
      app.inject({ method: 'POST', url, payload, headers: { ...APP, ...extra } });

    assert.deepEqual((await post('/api/v1/auth/logout', {})).json(), { error: { code: 'unauthenticated' } });
    assert.deepEqual((await post('/api/v1/auth/logout', {}, { authorization: 'Bearer x.y.z' })).json(), { error: { code: 'token_invalid' } });
    const stale = await auth.signer.sign({ accountId: me.accountId, sessionId: '01890a5d-ac96-774b-bcce-b30209a00009' });
    // A token of ours whose fifteen minutes are over.
    const expired = await (async () => {
      const { SignJWT, importPKCS8 } = await import('jose');
      return new SignJWT({ sid: me.accountId }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(ISSUER)
        .setAudience(AUDIENCE).setSubject(me.accountId).setIssuedAt(1).setExpirationTime(2)
        .sign(await importPKCS8(keys.privateKey, 'RS256'));
    })();
    assert.deepEqual((await post('/api/v1/auth/logout', {}, { authorization: `Bearer ${expired}` })).json(), { error: { code: 'token_expired' } });
    // A verified token whose session does not exist signs nobody out.
    const ghost = await post('/api/v1/auth/logout', {}, { authorization: `Bearer ${stale.token}` });
    assert.deepEqual([ghost.statusCode, ghost.json()], [401, { error: { code: 'session_revoked' } }]);
    assert.equal(await live(me.accountId), 1, 'a failed sign-out ended the sign-in');

    // This device's push token goes with it; nobody else's can be named.
    const other = (await owner!.query(`INSERT INTO accounts (phone, name) VALUES ($1, 'آخر') RETURNING id`, [OTHER])).rows[0].id;
    // Legacy rows (0294): forgotten here, never pushed to.
    await owner!.query(`INSERT INTO push_tokens (token, account_id, platform, legacy) VALUES ('tok-mine-0000000000000000000000', $1, 'android', true), ('tok-theirs-000000000000000000000', $2, 'android', true)`,
      [me.accountId, other]);
    const bearer = { authorization: `Bearer ${me.accessToken}` };
    // A suspension ends every sign-in at once, token or not (0221, mokawlon-47).
    await owner!.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1`, [me.accountId]);
    const suspended = await post('/api/v1/auth/logout-all', {}, bearer);
    assert.deepEqual([suspended.statusCode, suspended.json()], [401, { error: { code: 'session_revoked' } }]);
    await owner!.query('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [me.accountId]);
    // Another account's token first: 204, and it is not theirs to delete. Then this
    // device's own, on the sign-out itself (the first A5 ends the sign-in, so it must be last).
    const theirs = await post('/api/v1/auth/logout', { pushToken: 'tok-theirs-000000000000000000000' }, bearer);
    assert.equal(theirs.statusCode, 204);
    assert.equal(await live(me.accountId), 0);
    await owner!.query(`UPDATE sessions SET revoked_at = NULL, revoked_reason = NULL WHERE account_id = $1`, [me.accountId]);
    const mine = await post('/api/v1/auth/logout', { pushToken: 'tok-mine-0000000000000000000000' }, bearer);
    assert.deepEqual([mine.statusCode, mine.body], [204, '']);
    const left = (await owner!.query(`SELECT token FROM push_tokens WHERE token IN ('tok-mine-0000000000000000000000', 'tok-theirs-000000000000000000000') ORDER BY token`)).rows;
    assert.deepEqual(left.map((r) => r.token), ['tok-theirs-000000000000000000000'], 'the wrong push token was deleted');
    assert.equal(await live(me.accountId), 0, 'A5 left the sign-in live');
    const r = (await owner!.query('SELECT revoked_reason FROM sessions WHERE account_id = $1', [me.accountId])).rows;
    assert.deepEqual(r.map((x) => x.revoked_reason), ['logout']);
    // The refresh token is dead with it; the access token lives out its minutes, by design,
    // but A6 needs a LIVE session, so it is refused.
    const re = await post('/api/v1/auth/refresh', { refreshToken: me.refreshToken });
    assert.equal(re.statusCode, 401);
    const all = await post('/api/v1/auth/logout-all', {}, bearer);
    assert.deepEqual([all.statusCode, all.json()], [401, { error: { code: 'session_revoked' } }]);
    await app.close();
  });

  test('A token for ANOTHER account\'s session is refused, and that session lives', async (t) => {
    if (needDb(t)) return;
    const app = server();
    // OTHER has an account from the test above; sign it in, then name its session in a token for APPOUT.
    const theirs = (await signIn(app, OTHER, APP)).json();
    const sid = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL', [theirs.accountId])).rows[0].id;
    const mine = (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [APPOUT])).rows[0].id;
    const forged = await auth.signer.sign({ accountId: mine, sessionId: sid });
    for (const url of ['/api/v1/auth/logout', '/api/v1/auth/logout-all']) {
      const out = await app.inject({ method: 'POST', url, payload: {}, headers: { ...APP, authorization: `Bearer ${forged.token}` } });
      assert.deepEqual([out.statusCode, out.json()], [401, { error: { code: 'session_revoked' } }], url);
    }
    assert.equal(await live(theirs.accountId), 1, "another account's sign-in was ended");
    await app.close();
  });

  test('THE BROWSER: A6 by the cookie ends every sign-in and clears its cookies; from another site it is refused', async (t) => {
    if (needDb(t)) return;
    await owner!.query('INSERT INTO accounts (phone, name) VALUES ($1, $2)', [WEBOUT, 'عميل المتصفح الثاني']);
    const app = server();
    const first = await signIn(app, WEBOUT, WEB);
    await owner!.query(`UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [WEBOUT]);
    await signIn(app, WEBOUT, APP);   // a second device
    const id = first.json().accountId;
    assert.equal(await live(id), 2);
    const cookie = `mk_at=${encodeURIComponent(valueOf(cookiesOf(first), 'mk_at'))}`;

    const cross = await app.inject({ method: 'POST', url: '/api/v1/auth/logout-all', payload: {}, headers: { 'sec-fetch-site': 'cross-site', cookie } });
    assert.deepEqual([cross.statusCode, cross.json()], [403, { error: { code: 'cross_site' } }]);
    // The browser's cookie is not a Bearer header, and an app request does not read cookies.
    const asApp = await app.inject({ method: 'POST', url: '/api/v1/auth/logout-all', payload: {}, headers: { ...APP, cookie } });
    assert.deepEqual(asApp.json(), { error: { code: 'unauthenticated' } });
    assert.equal(await live(id), 2);

    const all = await app.inject({ method: 'POST', url: '/api/v1/auth/logout-all', payload: {}, headers: { ...WEB, cookie } });
    assert.deepEqual([all.statusCode, all.json()], [200, { revoked: 2 }]);
    assert.equal(await live(id), 0);
    const cleared = cookiesOf(all).join('\n');
    assert.match(cleared, /mk_at=; Path=\/; Max-Age=0/);
    assert.match(cleared, /mk_rt=; Path=\/api\/v1\/auth; Max-Age=0/);
    assert.match(cleared, /mk_in=; Path=\/; Max-Age=0/);
    // A5 afterwards: the sign-in has ended, so the token is refused — and the cookies are
    // cleared anyway (mokawlon-47 F2: before 0221 this answered 204 having ended nothing).
    const again = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', payload: {}, headers: { ...WEB, cookie } });
    assert.deepEqual([again.statusCode, again.json()], [401, { error: { code: 'session_revoked' } }]);
    assert.match(cookiesOf(again).join('\n'), /mk_at=; Path=\/; Max-Age=0/);
    assert.match(cookiesOf(again).join('\n'), /mk_in=; Path=\/; Max-Age=0/);
    // mokawlon-47's probe: the same token, straight at the database as the transaction's
    // identity, writing its own row after sign-out-everywhere. Refused, and nothing written.
    const { sid } = JSON.parse(Buffer.from(decodeURIComponent(cookie.slice(6)).split('.')[1], 'base64url').toString());
    await assert.rejects(() => withActor(pool!, { role: 'user', accountId: id, sessionId: sid }, (tx) =>
      tx.query(`UPDATE accounts SET name = 'written after sign-out' WHERE id = app_account_id()`)), (e) => isSessionEnded(e));
    assert.equal((await owner!.query('SELECT name FROM accounts WHERE id = $1', [id])).rows[0].name, 'عميل المتصفح الثاني');
    await app.close();
  });
});

describe('the moderator second factor over HTTP (13)', () => {
  const secret = generateSecret();
  const now = () => codeFor(base32Decode(secret)!, Math.floor(Date.now() / 1000 / STEP_SECONDS));
  /** A returning account signed in as the app; answers its id, its session and the Bearer header. */
  const signedIn = async (app: ReturnType<typeof server>, phone: string) => {
    await owner!.query(`UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [phone]);
    await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
    const me = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
    const sid = JSON.parse(Buffer.from(me.accessToken.split('.')[1], 'base64url').toString()).sid as string;
    return { id: me.accountId as string, sid, headers: { ...APP, authorization: `Bearer ${me.accessToken}` } };
  };
  const elevateWith = (app: ReturnType<typeof server>, headers: Record<string, string>, code: string) =>
    app.inject({ method: 'POST', url: '/api/v1/auth/elevate', payload: { code }, headers });
  const failures = async (id: string) => Number((await owner!.query(
    'SELECT count(*) FROM moderator_totp_challenges WHERE account_id = $1 AND failed', [id])).rows[0].count);
  const isModerator = (id: string, sid: string) => withActor(pool!, { role: 'user', accountId: id, sessionId: sid },
    async (tx) => (await tx.query('SELECT app_is_moderator() AS v')).rows[0].v);

  test('a wrong code is refused AND counted; the right one elevates this sign-in; a second tap spends nothing', async (t) => {
    if (needDb(t)) return;
    const id = (await owner!.query(`INSERT INTO accounts (phone, name) VALUES ($1, 'مشرف') RETURNING id`, [MOD])).rows[0].id;
    await owner!.query('INSERT INTO moderators (account_id, totp_secret_enc, enrolled_at) VALUES ($1, $2, now())',
      [id, sealSecret(KEK, id, secret)]);
    const app = server();
    const me = await signedIn(app, MOD);
    assert.equal(await isModerator(me.id, me.sid), false);

    const right = now();
    const wrong = await elevateWith(app, me.headers, right === '000000' ? '111111' : '000000');
    assert.deepEqual([wrong.statusCode, wrong.json()], [403, { error: { code: 'wrong_code' } }]);
    // COMMITTED: the guess cost its attempt.
    assert.equal(await failures(id), 1);
    assert.equal(await isModerator(me.id, me.sid), false, 'a wrong code elevated');

    const ok = await elevateWith(app, me.headers, right);
    assert.equal(ok.statusCode, 200);
    const until = Date.parse(ok.json().modUntil);
    assert.ok(Math.abs(until - (Date.now() + 12 * 3600_000)) < 60_000, 'not twelve hours');
    assert.deepEqual(Object.keys(ok.json()), ['modUntil']);
    assert.equal(await isModerator(me.id, me.sid), true);

    const challenges = async () => Number((await owner!.query('SELECT count(*) FROM moderator_totp_challenges WHERE account_id = $1', [id])).rows[0].count);
    const before = await challenges();
    const again = await elevateWith(app, me.headers, right);
    assert.deepEqual([again.statusCode, again.json()], [409, { error: { code: 'conflict', reason: 'already_elevated' } }]);
    assert.equal(await challenges(), before, 'a second tap spent an attempt');

    // The same six digits on ANOTHER device's sign-in: matched, but its step is spent — refused and counted.
    const second = await signedIn(app, MOD);
    const replay = await elevateWith(app, second.headers, right);
    assert.deepEqual([replay.statusCode, replay.json()], [403, { error: { code: 'wrong_code' } }]);
    assert.equal(await failures(id), 2);
    assert.equal(await isModerator(second.id, second.sid), false, 'a replayed code elevated a second sign-in');

    // Five failures in fifteen minutes lock the account out, the right code included.
    for (let i = 0; i < 3; i++) assert.equal((await elevateWith(app, second.headers, right === '000000' ? '111111' : '000000')).statusCode, 403);
    const locked = await elevateWith(app, second.headers, right);
    assert.deepEqual([locked.statusCode, locked.json()], [429, { error: { code: 'too_many_attempts' } }]);

    // Signing out ends the elevation with the sign-in.
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/logout', payload: {}, headers: me.headers })).statusCode, 204);
    const s2 = await owner!.query('SELECT count(*)::int AS n FROM moderator_elevations WHERE account_id = $1 AND revoked_at IS NULL', [id]);
    assert.equal(s2.rows[0].n, 0, 'the elevation outlived its sign-in');
    await app.close();
  });

  test('not a moderator is 403; a moderator with no authenticator is 412; a secret sealed for another moderator does not open', async (t) => {
    if (needDb(t)) return;
    const plain = (await owner!.query(`INSERT INTO accounts (phone, name) VALUES ($1, 'عادي') RETURNING id`, [PLAIN])).rows[0].id;
    const fresh = (await owner!.query(`INSERT INTO accounts (phone, name) VALUES ($1, 'مشرف جديد') RETURNING id`, [MODNEW])).rows[0].id;
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [fresh]);
    const app = server();
    const p = await signedIn(app, PLAIN);
    assert.deepEqual((await elevateWith(app, p.headers, now())).json(), { error: { code: 'forbidden' } });
    const f = await signedIn(app, MODNEW);
    const pending = await elevateWith(app, f.headers, now());
    assert.deepEqual([pending.statusCode, pending.json()], [412, { error: { code: 'not_enrolled' } }]);
    // The moderator's row is given the PLAIN account's sealed secret: it does not open, which
    // is the server's fault and not a guess — 503, NOTHING counted (not even an open
    // challenge), and the operator told without the secret (mokawlon-47, 13).
    const sealedForAnother = sealSecret(KEK, plain, secret);
    await owner!.query('UPDATE moderators SET totp_secret_enc = $2, enrolled_at = now() WHERE account_id = $1',
      [fresh, sealedForAnother]);
    const heard: string[] = [];
    const reporting = buildServer({ probes: [], keys: [], auth, tx: pool!, health: { onFailure: (_n: string, m: string) => { heard.push(m); } } });
    const unopened = await elevateWith(reporting, f.headers, now());
    assert.deepEqual([unopened.statusCode, unopened.json()], [503, { error: { code: 'elevation_unavailable' } }]);
    assert.equal(Number((await owner!.query('SELECT count(*) FROM moderator_totp_challenges WHERE account_id = $1', [fresh])).rows[0].count), 0,
      'an attempt the server could not judge was charged');
    assert.equal(heard.length, 1);
    assert.match(heard[0], /format 1\) did not open under TOTP_KEK/);
    for (const leak of [secret, KEK.toString('base64'), fresh, MODNEW]) assert.ok(!heard[0].includes(leak), 'the report carries a value');
    await reporting.close();
    assert.equal(await isModerator(f.id, f.sid), false);
    // A malformed code is the schema's 400, and costs nothing.
    assert.equal((await elevateWith(app, f.headers, '12345')).statusCode, 400);
    await app.close();
  });

  test('a code that matched this clock and not the database\'s is counted, and flagged as clock skew', async (t) => {
    if (needDb(t)) return;
    const { elevate } = await import('../../core/src/auth.ts');
    const id = (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [MODNEW])).rows[0].id;
    await owner!.query('UPDATE moderators SET totp_secret_enc = $2, enrolled_at = now(), totp_last_step = NULL WHERE account_id = $1',
      [id, sealSecret(KEK, id, secret)]);
    await owner!.query('DELETE FROM moderator_totp_challenges WHERE account_id = $1', [id]);
    const sid = (await owner!.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '1 day') RETURNING id`, [id])).rows[0].id;
    const farStep = Math.floor(Date.now() / 1000 / STEP_SECONDS) + 5;
    const out = await withActor(pool!, { role: 'user', accountId: id, sessionId: sid },
      (tx) => elevate(tx, { code: '123456' }, () => farStep));
    assert.deepEqual(out, { outcome: 'wrong_code', clockSkew: true });
    assert.equal(await failures(id), 1, 'a skewed step was not counted');
  });

  test('with no TOTP_KEK, A7 alone is 503 not_configured', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth: { ...auth, totpKey: null }, tx: pool! });
    const p = await signedIn(app, PLAIN);
    const r = await elevateWith(app, p.headers, '123456');
    assert.deepEqual([r.statusCode, r.json()], [503, { error: { code: 'not_configured' } }]);
    await app.close();
  });
});

describe('enrolling a moderator, out of band (13)', () => {
  test('only as the owner, only a listed moderator, once unless replaced — and a replacement ends the old elevation', async (t) => {
    if (needDb(t)) return;
    const { enrolModerator } = await import('../src/enrol-moderator.ts');
    const { openSecret: open } = await import('../src/totp.ts');
    const id = (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [MODNEW])).rows[0]?.id
      ?? (await owner!.query(`INSERT INTO accounts (phone, name) VALUES ($1, 'مشرف جديد') RETURNING id`, [MODNEW])).rows[0].id;
    await owner!.query('DELETE FROM moderators WHERE account_id = $1', [id]);

    // The app role is refused before anything is read.
    const asApp = await pool!.connect();
    try {
      const refused = await enrolModerator(asApp, KEK, MODNEW);
      assert.ok(!refused.ok && /owner url/.test(refused.reason));
    } finally { asApp.release(); }

    const notListed = await enrolModerator(owner!, KEK, MODNEW);
    assert.ok(!notListed.ok && /not a moderator/.test(notListed.reason));
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
    const first = await enrolModerator(owner!, KEK, MODNEW);
    assert.ok(first.ok);
    if (!first.ok) return;
    assert.match(first.uri, /^otpauth:\/\/totp\/Mokawlon%3A%2B966552170036\?secret=/);
    const row = (await owner!.query('SELECT totp_secret_enc AS s FROM moderators WHERE account_id = $1', [id])).rows[0];
    assert.equal(open(KEK, id, row.s), first.secret, 'the stored secret does not open to the one printed');
    assert.ok(!row.s.includes(Buffer.from(first.secret)), 'the secret is stored as it is');

    const twice = await enrolModerator(owner!, KEK, MODNEW);
    assert.ok(!twice.ok && /--replace/.test(twice.reason));
    // A live elevation, then a replacement: new secret, old step forgotten, elevation ended.
    const sid = (await owner!.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, uuidv7(), sha256(gen_random_uuid()::text::bytea), now() + interval '1 day') RETURNING id`, [id])).rows[0].id;
    await owner!.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [id, sid]);
    await owner!.query('UPDATE moderators SET totp_last_step = 1 WHERE account_id = $1', [id]);
    const replaced = await enrolModerator(owner!, KEK, MODNEW, true);
    assert.ok(replaced.ok && replaced.secret !== first.secret);
    const after = (await owner!.query(
      `SELECT m.totp_last_step AS step, (SELECT count(*)::int FROM moderator_elevations e WHERE e.account_id = m.account_id AND e.revoked_at IS NULL) AS live
         FROM moderators m WHERE m.account_id = $1`, [id])).rows[0];
    assert.deepEqual(after, { step: null, live: 0 });
    for (const bad of ['0552170036', '+9665', 'x']) {
      const r = await enrolModerator(owner!, KEK, bad);
      assert.ok(!r.ok, bad);
    }
  });
});

// 0403 (A5). The owner's decision, 11 Nov 2026 (first-hand: «no password even when the app ships»), is an accepted decision; this holds
// the IMPLEMENTATION over HTTP, as the app role and on real sign-ins: a listed moderator is let in by the switch on the very token they
// already hold, and by nothing else. The database's own truth table is backend/db/test/0403_*.test.mjs.
describe('the moderator second factor, switched off by the owner (0403, A5)', () => {
  const KEY = 'moderator_second_factor';
  // Built at run time from a prefix of this block's own: no number is written here (known-numbers.txt needs no entry).
  const PREFIX = '+9665594';
  let n = 0;
  const made: string[] = [];
  let kept: { value: unknown; note: string; is_public: boolean } | null = null;
  const sw = async (state: 'absent' | 'false' | 'true') => {
    await owner!.query('DELETE FROM app_config WHERE key = $1', [KEY]);
    if (state === 'absent') return;
    await owner!.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, false)', [KEY, JSON.stringify({ required: state === 'true' }), 'test']);
  };
  before(async () => {
    if (!owner || !pool) return;
    kept = (await owner.query('SELECT value, note, is_public FROM app_config WHERE key = $1', [KEY])).rows[0] ?? null;
    await sw('absent');
  });
  after(async () => {
    if (!owner || !pool) return;
    try {
      await owner.query('DELETE FROM app_config WHERE key = $1', [KEY]);
      if (kept) await owner.query('INSERT INTO app_config (key, value, note, is_public) VALUES ($1, $2::jsonb, $3, $4)', [KEY, JSON.stringify(kept.value), kept.note, kept.is_public]);
    } finally {
      await owner.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [made]);
      await owner.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [made]);
      await removeAccounts(owner, made);
    }
  });
  const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
  /** An account that exists, listed or not, signed in as the app: its id and the Bearer header. */
  const person = async (app: ReturnType<typeof serve>, name: string, listed: boolean) => {
    const phone = `${PREFIX}${String(++n).padStart(5, '0')}`; made.push(phone);
    const id = (await owner!.query('INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id', [phone, name])).rows[0].id as string;
    if (listed) await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
    await owner!.query("DELETE FROM rate_limits WHERE key = '127.0.0.1'");
    await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
    const d = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
    assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
    return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
  };
  const NOT_ELEVATED = [403, { error: { code: 'forbidden', reason: 'not_elevated' } }];

  test('a listed moderator who has not stepped up: refused with no row, in on the SAME token once the row says false, refused again the request after it is removed — never for someone not listed', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const mod = await person(app, 'مشرف', true), plain = await person(app, 'عادي', false);
      const queue = (who: { headers: Record<string, string> }) => app.inject({ method: 'GET', url: '/api/v1/admin/reports', headers: who.headers });
      const refused = (r: { statusCode: number; json(): unknown }) => [r.statusCode, r.json()];
      const stands = async (who: { headers: Record<string, string> }) => {
        const v = (await app.inject({ method: 'GET', url: '/api/v1/me', headers: who.headers })).json();
        return [v.isListedModerator, v.isModerator];
      };

      await sw('absent');
      assert.deepEqual(refused(await queue(mod)), NOT_ELEVATED, 'closed: no row, the default of every database built from the migrations');
      assert.deepEqual(await stands(mod), [true, false]);

      await sw('false');
      assert.equal((await queue(mod)).statusCode, 200, 'open: the same token, no new sign-in');
      assert.deepEqual(await stands(mod), [true, true], '/me says elevated from sign-in, and still says listed');
      assert.deepEqual(refused(await queue(plain)), NOT_ELEVATED, 'open, and still nothing for someone who is not listed');
      assert.deepEqual(await stands(plain), [false, false]);

      await sw('true');
      assert.deepEqual(refused(await queue(mod)), NOT_ELEVATED, 'a row that says true asks for the code');
      await sw('false');
      assert.equal((await queue(mod)).statusCode, 200, 'control: open again');
      // The remedy printed in docs/SECURITY.md, as printed: the very next request is refused, on the same token.
      await owner!.query("DELETE FROM app_config WHERE key = 'moderator_second_factor';");
      assert.deepEqual(refused(await queue(mod)), NOT_ELEVATED, 'the request after the remedy');
    } finally { await app.close(); }
  });

  test('POST /auth/elevate: closed it wants an authenticator that is not enrolled (412); open it has nothing left to do (409 already_elevated) and charges no attempt', async (t) => {
    if (needDb(t)) return;
    const app = serve();
    try {
      const mod = await person(app, 'مشرف بلا مصادق', true);   // listed, NOT enrolled
      const challenges = async () => Number((await owner!.query('SELECT count(*) FROM moderator_totp_challenges WHERE account_id = $1', [mod.id])).rows[0].count);
      const elevate = () => app.inject({ method: 'POST', url: '/api/v1/auth/elevate', payload: { code: '123456' }, headers: mod.headers });
      const before = await challenges();
      await sw('absent');
      const closed = await elevate();
      assert.deepEqual([closed.statusCode, closed.json()], [412, { error: { code: 'not_enrolled' } }]);
      await sw('false');
      const open = await elevate();
      assert.deepEqual([open.statusCode, open.json()], [409, { error: { code: 'conflict', reason: 'already_elevated' } }]);
      assert.equal(await challenges(), before, 'no attempt was charged, either way');
    } finally { await app.close(); }
  });
});
