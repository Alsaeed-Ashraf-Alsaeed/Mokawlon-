// منصة مقاولون — sign-in's HTTP layer without a database (11c): configuration, tokens, and
// the answers the routes give before any query runs.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { importPKCS8, importSPKI, jwtVerify, decodeProtectedHeader, SignJWT } from 'jose';
import { buildServer } from '../src/server.ts';
import { authFromEnv, parseDemoAccounts } from '../src/auth-config.ts';
import { makeSigner, makeVerifier, ISSUER, AUDIENCE, ACCESS_TTL_SECONDS } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import { accessToken, crossSite } from '../src/auth-routes.ts';
// From where it is defined: the API and the website both read cookies with it (core/src/cookies.ts).
import { cookieValue } from '../../core/src/cookies.ts';

const pair = () => generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const A = pair();
const B = pair();
const PEPPER = 'p'.repeat(40);
const good = {
  OTP_PEPPER: PEPPER, JWT_KID: 'k1', JWT_PRIVATE_KEY_PEM: A.privateKey, JWT_PUBLIC_KEY_PEM: A.publicKey,
  OTP_SENDER: 'log', SITE_ORIGIN: 'https://mokawlon.com',
};

describe('sign-in configuration: every missing or bad piece is a named reason, never a value, never a throw', () => {
  test('complete, it is ready', async () => {
    const r = await authFromEnv(good, () => {});
    assert.equal(r.ok, true);
    assert.ok(r.ok && r.auth.secureCookies);
  });

  test('TOTP_KEK is optional: absent, no key; present, the key', async () => {
    const without = await authFromEnv(good, () => {});
    assert.ok(without.ok && without.auth.totpKey === null);
    const kek = Buffer.alloc(32, 3);
    const withKey = await authFromEnv({ ...good, TOTP_KEK: kek.toString('base64') }, () => {});
    assert.ok(withKey.ok && withKey.auth.totpKey?.equals(kek));
  });

  const cases: [string, Record<string, string | undefined>, RegExp][] = [
    ['no pepper', { OTP_PEPPER: undefined }, /OTP_PEPPER is not set/],
    ['a short pepper', { OTP_PEPPER: 'short' }, /OTP_PEPPER is shorter/],
    ['a demo list that does not parse', { DEMO_ACCOUNTS: '+966500000000=123456' }, /DEMO_ACCOUNTS/],
    ['no key id', { JWT_KID: undefined }, /JWT_KID/],
    ['a private key the JWKS does not publish', { JWT_PUBLIC_KEY_PEM: B.publicKey }, /not the one the JWKS publishes/],
    ['a private key that is not a key', { JWT_PRIVATE_KEY_PEM: 'not a pem' }, /does not parse/],
    ['the log sender in production', { NODE_ENV: 'production' }, /refused in production/],
    ['no sender', { OTP_SENDER: undefined }, /OTP_SENDER is not set/],
    ['a sender this build does not have', { OTP_SENDER: 'carrier-pigeon' }, /does not have/],
    ['no site origin', { SITE_ORIGIN: undefined }, /SITE_ORIGIN/],
    ['a TOTP key that is not 32 bytes', { TOTP_KEK: Buffer.alloc(16, 1).toString('base64') }, /TOTP_KEK/],
  ];
  for (const [name, over, reason] of cases) {
    test(name, async () => {
      const r = await authFromEnv({ ...good, ...over }, () => {});
      assert.equal(r.ok, false);
      if (r.ok) return;
      assert.match(r.reason, reason);
      // No value reaches a reason: not the pepper, not a key.
      for (const secret of [PEPPER, A.privateKey.slice(40, 80), B.publicKey.slice(40, 80)]) {
        assert.ok(!r.reason.includes(secret), `${name}: a secret is in the reason`);
      }
    });
  }

  test('a PKCS#1 private key is refused by name, where jose would have thrown its own error', async () => {
    const pkcs1 = generateKeyPairSync('rsa', {
      modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    });
    const r = await authFromEnv({ ...good, JWT_PRIVATE_KEY_PEM: pkcs1.privateKey, JWT_PUBLIC_KEY_PEM: pkcs1.publicKey }, () => {});
    assert.ok(!r.ok && /PKCS#8/.test(r.reason));
  });

  test('the demo list reads +number:code pairs, and nothing else', () => {
    assert.deepEqual([...parseDemoAccounts(' +966500000001:123456 ,+966500000002:4321')!],
      [['+966500000001', '123456'], ['+966500000002', '4321']]);
    assert.equal(parseDemoAccounts(undefined)?.size, 0);
    assert.equal(parseDemoAccounts('+966500000001'), null);
  });
});

describe('the access token', () => {
  test('RS256 under its kid, the account and the session only, fifteen minutes — no phone, no name', async () => {
    const signer = await makeSigner('k1', A.privateKey, A.publicKey);
    const { token, expiresInSeconds } = await signer.sign({
      accountId: '01890a5d-ac96-774b-bcce-b30209a00001', sessionId: '01890a5d-ac96-774b-bcce-b30209a00002',
    });
    assert.equal(expiresInSeconds, ACCESS_TTL_SECONDS);
    assert.deepEqual(decodeProtectedHeader(token), { alg: 'RS256', kid: 'k1', typ: 'JWT' });
    const { payload } = await jwtVerify(token, await importSPKI(A.publicKey, 'RS256'), { issuer: ISSUER, audience: AUDIENCE });
    assert.deepEqual(Object.keys(payload).sort(), ['aud', 'exp', 'iat', 'iss', 'jti', 'sid', 'sub']);
    assert.equal(payload.exp! - payload.iat!, ACCESS_TTL_SECONDS);
    // Another key does not verify it.
    await assert.rejects(async () => jwtVerify(token, await importSPKI(B.publicKey, 'RS256')));
  });
});

describe('the access token, checked', () => {
  const ACC = '01890a5d-ac96-774b-bcce-b30209a00001';
  const SID = '01890a5d-ac96-774b-bcce-b30209a00002';
  // A token as this service mints it, with one thing changed per case.
  const forge = async (over: { kid?: string; key?: string; iss?: string; aud?: string; sub?: string; sid?: string | null; exp?: number } = {}) => {
    const claims: Record<string, unknown> = over.sid === null ? {} : { sid: over.sid ?? SID };
    let j = new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: over.kid ?? 'k1', typ: 'JWT' })
      .setIssuer(over.iss ?? ISSUER).setAudience(over.aud ?? AUDIENCE).setSubject(over.sub ?? ACC).setIssuedAt();
    j = j.setExpirationTime(over.exp ?? Math.floor(Date.now() / 1000) + 600);
    return j.sign(await importPKCS8(over.key ?? A.privateKey, 'RS256'));
  };
  const verifier = async () => makeVerifier(await jwkSet([
    { kid: 'k1', publicKeyPem: A.publicKey }, { kid: 'k0', publicKeyPem: B.publicKey },
  ]));

  test('a token this service signs verifies, under the current key and a retired one still published', async () => {
    const v = await verifier();
    const signer = await makeSigner('k1', A.privateKey, A.publicKey);
    const { token } = await signer.sign({ accountId: ACC, sessionId: SID });
    const ok = await v.verify(token);
    assert.equal(ok.ok, true); if (ok.ok) { assert.deepEqual([ok.accountId, ok.sessionId], [ACC, SID]); assert.ok(ok.expiresAt > Date.now() / 1000, 'expiresAt is not the token\'s exp'); }
    const retired = await v.verify(await forge({ kid: 'k0', key: B.privateKey }));
    assert.equal(retired.ok, true); if (retired.ok) assert.deepEqual([retired.accountId, retired.sessionId], [ACC, SID]);
  });

  test('expired is token_expired; every other fault is token_invalid, never a throw', async () => {
    const v = await verifier();
    assert.deepEqual(await v.verify(await forge({ exp: Math.floor(Date.now() / 1000) - 5 })), { ok: false, code: 'token_expired' });
    const invalid = { ok: false, code: 'token_invalid' };
    const cases: [string, string][] = [
      ['another issuer', await forge({ iss: 'https://evil.example' })],
      ['another audience', await forge({ aud: 'someone-else' })],
      ['a key the set does not publish', await forge({ kid: 'k1', key: pair().privateKey })],
      ['a kid the set does not have', await forge({ kid: 'k9' })],
      ['a key published under another kid', await forge({ kid: 'k0', key: A.privateKey })],
      ['no session claim', await forge({ sid: null })],
      ['a subject that is not a uuid', await forge({ sub: '+966500000001' })],
      ['a session that is not a uuid', await forge({ sid: "x' OR 1=1" })],
      ['not a token', 'not.a.token'],
      ['empty', ''],
    ];
    for (const [name, token] of cases) assert.deepEqual(await v.verify(token), invalid, name);
    // alg none: the header claims no signature at all.
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify(
      { sub: ACC, sid: SID, iss: ISSUER, aud: AUDIENCE, exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url')}.`;
    assert.deepEqual(await v.verify(none), invalid, 'alg none');
  });

  test('the app presents a Bearer header, a browser the cookie, and neither is read from the other', () => {
    const req = (headers: Record<string, string>) => ({ headers }) as never;
    const app = { 'x-mokawlon-build': '34' };
    assert.equal(accessToken(req({ ...app, authorization: 'Bearer abc.def.ghi' })), 'abc.def.ghi');
    assert.equal(accessToken(req({ ...app, cookie: 'mk_at=abc.def.ghi' })), null);
    assert.equal(accessToken(req({ ...app, authorization: 'Basic abc' })), null);
    assert.equal(accessToken(req({ cookie: 'mk_at=abc.def.ghi' })), 'abc.def.ghi');
    assert.equal(accessToken(req({ authorization: 'Bearer abc.def.ghi' })), null);
  });
});

describe('the sign-in routes before any query', () => {
  test('unconfigured: every route answers 503 unavailable, never a success', async () => {
    const app = buildServer({ probes: [], keys: [] });
    for (const url of ['/api/v1/auth/otp/request', '/api/v1/auth/otp/verify', '/api/v1/auth/register', '/api/v1/auth/refresh',
      '/api/v1/auth/logout', '/api/v1/auth/logout-all']) {
      const body = url.endsWith('request') ? { phone: '+966500000001' }
        : url.endsWith('verify') ? { phone: '+966500000001', code: '123456' }
        : url.endsWith('register')
          ? { signupToken: 'x'.repeat(43), name: 'n', role: 'customer', consents: { terms: 'terms-x', privacy: 'privacy-x' }, adult: true }
          : {};
      const res = await app.inject({ method: 'POST', url, payload: body, headers: { 'x-mokawlon-build': '34' } });
      assert.equal(res.statusCode, 503, url);
      assert.deepEqual(res.json(), { error: { code: 'unavailable' } }, url);
    }
    await app.close();
  });

  test('configured: a browser request from another site is 403 cross_site; SMS is 503; an extra field is 400', async () => {
    const r = await authFromEnv(good, () => {});
    assert.ok(r.ok);
    if (!r.ok) return;
    const app = buildServer({ probes: [], keys: [], auth: r.auth, tx: { connect: async () => { throw new Error('no db'); } } });
    const post = (headers: Record<string, string>, payload: object = { phone: '+966500000001' }) =>
      app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload, headers });
    assert.deepEqual((await post({ 'sec-fetch-site': 'cross-site' })).json(), { error: { code: 'cross_site' } });
    assert.equal((await post({ origin: 'https://evil.example' })).statusCode, 403);
    const sms = await post({ 'x-mokawlon-build': '34' }, { phone: '+966500000001', channel: 'sms' });
    assert.deepEqual([sms.statusCode, sms.json()], [503, { error: { code: 'channel_unavailable', reason: 'sms' } }]);
    const extra = await post({ 'x-mokawlon-build': '34' }, { phone: '+966500000001', callMe: 'x' });
    assert.equal(extra.statusCode, 400);
    await app.close();
  });
});

describe('the helpers the cookie path uses', () => {
  test('cookieValue finds one cookie by name, and only that one', () => {
    assert.equal(cookieValue('a=1; mk_rt=abc%3D; mk_rt2=x', 'mk_rt'), 'abc=');
    assert.equal(cookieValue('mk_rtx=1', 'mk_rt'), null);
    assert.equal(cookieValue(undefined, 'mk_rt'), null);
    // A value that does not decode is no cookie, never a throw (mokawlon-47).
    assert.equal(cookieValue('mk_rt=%E0%A4%A', 'mk_rt'), null);
    assert.equal(cookieValue('mk_rt=%', 'mk_rt'), null);
    // The FIRST of a repeated name, and an undecodable first is none, not skipped for the next: the
    // website reads mk_at with this same function (core/src/cookies.ts), so it picks what the API picks.
    assert.equal(cookieValue('mk_rt=first; mk_rt=second', 'mk_rt'), 'first');
    assert.equal(cookieValue('mk_rt=%E0%A4%A; mk_rt=second', 'mk_rt'), null);
  });

  test('crossSite: the app is never cross-site; a browser must say it came from this site', () => {
    const req = (headers: Record<string, string>) => ({ headers }) as never;
    const site = 'https://mokawlon.com';
    assert.equal(crossSite(req({ 'x-mokawlon-build': '34', 'sec-fetch-site': 'cross-site' }), site), false);
    assert.equal(crossSite(req({ 'sec-fetch-site': 'same-origin' }), site), false);
    assert.equal(crossSite(req({ 'sec-fetch-site': 'none' }), site), false);
    assert.equal(crossSite(req({ 'sec-fetch-site': 'same-site' }), site), true);
    assert.equal(crossSite(req({ origin: site }), site), false);
    assert.equal(crossSite(req({}), site), true);
  });
});
