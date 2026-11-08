// منصة مقاولون — FIREBASE-SMS: the Firebase ID token check (firebase-token.ts) and the configuration that turns it on.
// Tokens are signed here with a key made for the test and checked against a local key set — never Google's, never a
// real SMS. Every rule is a refusal, each shown to bite on its own.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { SignJWT, createLocalJWKSet, exportJWK, importPKCS8, type JWTPayload } from 'jose';
import { claimsCheck, firebaseVerifier, FRESH_SECONDS, GOOGLE_KEYS } from '../src/firebase-token.ts';
import { authFromEnv } from '../src/auth-config.ts';

const PROJECT = 'mokawlon-test';
const NOW = 1_800_000_000;
const pem = () => generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const GOOD_KEY = pem(), OTHER_KEY = pem();
const jwkOf = async (k: { publicKey: string }, kid: string) => {
  const { createPublicKey } = await import('node:crypto');
  return { ...(await exportJWK(createPublicKey(k.publicKey))), kid, alg: 'RS256', use: 'sig' };
};
const keySet = async () => createLocalJWKSet({ keys: [await jwkOf(GOOD_KEY, 'g1')] });
const claims = (over: Record<string, unknown> = {}): JWTPayload => ({
  iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: 'uid-123', iat: NOW - 10, exp: NOW + 3600,
  auth_time: NOW - 20, phone_number: '+966500000001', firebase: { sign_in_provider: 'phone', identities: { phone: ['+966500000001'] } }, ...over,
});
const sign = async (p: JWTPayload, o: { key?: { privateKey: string }; kid?: string; alg?: string } = {}) =>
  new SignJWT(p).setProtectedHeader({ alg: o.alg ?? 'RS256', kid: o.kid ?? 'g1', typ: 'JWT' })
    .sign(await importPKCS8((o.key ?? GOOD_KEY).privateKey, o.alg ?? 'RS256'));
const unsigned = (p: JWTPayload) =>
  `${Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(p)).toString('base64url')}.`;
const google = async () => firebaseVerifier({ projectId: PROJECT, keys: await keySet(), now: () => NOW });
const emulator = () => firebaseVerifier({ projectId: PROJECT, emulator: true, now: () => NOW });

describe('a Firebase ID token, checked', () => {
  test('a fresh phone sign-in for this project, signed by Google\'s key: the number, the uid, when', async () => {
    assert.deepEqual(await (await google()).check(await sign(claims())), { ok: true, phone: '+966500000001', uid: 'uid-123', authTime: NOW - 20 });
    assert.equal(GOOGLE_KEYS, 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  });
  test('each claim refuses on its own', async () => {
    const v = await google();
    for (const [why, over] of [
      ['another project\'s issuer', { iss: 'https://securetoken.google.com/someone-else' }],
      ['another audience', { aud: 'someone-else' }],
      ['expired', { exp: NOW - 120 }],
      ['issued in the future', { iat: NOW + 600 }],
      ['no uid', { sub: '' }],
      ['another provider', { firebase: { sign_in_provider: 'password' } }],
      ['no provider at all', { firebase: undefined }],
      ['no number', { phone_number: undefined }],
      ['a number that is not one', { phone_number: '0500000001' }],
      ['a sign-in in the future', { auth_time: NOW + 600 }],
    ] as [string, Record<string, unknown>][]) assert.deepEqual(await v.check(await sign(claims(over))), { ok: false, code: 'invalid_token' }, why);
    assert.deepEqual(await v.check(await sign(claims({ auth_time: NOW - FRESH_SECONDS - 1 }))), { ok: false, code: 'stale_token' }, 'an old sign-in');
    assert.deepEqual(await v.check(await sign(claims({ auth_time: NOW - FRESH_SECONDS + 1 }))), { ok: true, phone: '+966500000001', uid: 'uid-123', authTime: NOW - FRESH_SECONDS + 1 });
  });
  test('the signature: another key, an unknown kid, another algorithm, none at all, or not a token — invalid', async () => {
    const v = await google();
    assert.deepEqual(await v.check(await sign(claims(), { key: OTHER_KEY })), { ok: false, code: 'invalid_token' }, 'another key under the kid');
    assert.deepEqual(await v.check(await sign(claims(), { kid: 'nobody' })), { ok: false, code: 'invalid_token' }, 'an unknown kid');
    assert.deepEqual(await v.check(await sign(claims(), { alg: 'RS512' })), { ok: false, code: 'invalid_token' }, 'RS512');
    assert.deepEqual(await v.check(unsigned(claims())), { ok: false, code: 'invalid_token' }, 'an unsigned token outside the emulator');
    assert.deepEqual(await v.check('not.a.token'), { ok: false, code: 'invalid_token' });
  });
  test('RS256 alone, even from a key set that does not pin an algorithm itself', async () => {
    const { createPublicKey } = await import('node:crypto');
    const loose = createLocalJWKSet({ keys: [{ ...(await exportJWK(createPublicKey(GOOD_KEY.publicKey))), kid: 'g1' }] });
    const v = firebaseVerifier({ projectId: PROJECT, keys: loose, now: () => NOW });
    assert.equal((await v.check(await sign(claims()))).ok, true, 'the control: RS256 from the same set');
    assert.deepEqual(await v.check(await sign(claims(), { alg: 'RS512' })), { ok: false, code: 'invalid_token' });
  });
  test('keys that cannot be fetched are the network\'s, not the token\'s', async () => {
    const down = firebaseVerifier({ projectId: PROJECT, now: () => NOW, keys: async () => { throw new TypeError('fetch failed'); } });
    assert.deepEqual(await down.check(await sign(claims())), { ok: false, code: 'keys_unavailable' });
  });
  test('the emulator: an unsigned token passes every OTHER check; a signed one is not the emulator\'s', async () => {
    const v = emulator();
    assert.equal(v.mode, 'emulator');
    assert.deepEqual(await v.check(unsigned(claims())), { ok: true, phone: '+966500000001', uid: 'uid-123', authTime: NOW - 20 });
    assert.deepEqual(await v.check(unsigned(claims({ aud: 'someone-else' }))), { ok: false, code: 'invalid_token' });
    assert.deepEqual(await v.check(unsigned(claims({ firebase: { sign_in_provider: 'anonymous' } }))), { ok: false, code: 'invalid_token' });
    assert.deepEqual(await v.check(unsigned(claims({ auth_time: NOW - 3600 }))), { ok: false, code: 'stale_token' });
    // No signature check runs here to look at the dates for it: the claims check is the only one.
    assert.deepEqual(await v.check(unsigned(claims({ exp: NOW - 120 }))), { ok: false, code: 'invalid_token' }, 'an expired unsigned token');
    assert.deepEqual(await v.check(await sign(claims())), { ok: false, code: 'invalid_token' });
  });
  test('claimsCheck is the same rule in both modes', () => {
    assert.deepEqual(claimsCheck(claims(), PROJECT, NOW), { ok: true, phone: '+966500000001', uid: 'uid-123', authTime: NOW - 20 });
  });
});

describe('FIREBASE_PROJECT_ID and FIREBASE_AUTH_EMULATOR_HOST', () => {
  const k = pem();
  const good = { OTP_PEPPER: 'p'.repeat(40), JWT_KID: 'k1', JWT_PRIVATE_KEY_PEM: k.privateKey, JWT_PUBLIC_KEY_PEM: k.publicKey,
    SITE_ORIGIN: 'https://mokawlon.com', OTP_SENDER: 'log' };
  test('unset, sign-in runs and SMS has no verifier; set, Google\'s; with the emulator, the emulator\'s', async () => {
    const none = await authFromEnv(good, () => {});
    assert.ok(none.ok && (none.auth.firebase ?? null) === null);
    const g = await authFromEnv({ ...good, FIREBASE_PROJECT_ID: 'mokawlon78' }, () => {});
    assert.ok(g.ok && g.auth.firebase?.mode === 'google');
    const e = await authFromEnv({ ...good, FIREBASE_PROJECT_ID: 'mokawlon78', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }, () => {});
    assert.ok(e.ok && e.auth.firebase?.mode === 'emulator');
  });
  for (const [name, over, reason] of [
    ['the emulator in production', { NODE_ENV: 'production', OTP_SENDER: 'appsenders', APPSENDER_APP_KEY: 'a', APPSENDER_AUTH_KEY: 'b',
      FIREBASE_PROJECT_ID: 'mokawlon78', FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }, /unsigned tokens and is refused in production/],
    ['the emulator without a project', { FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }, /without FIREBASE_PROJECT_ID/],
    ['a project id that is not one', { FIREBASE_PROJECT_ID: 'Mokawlon 78!' }, /not a Firebase project id/],
  ] as [string, Record<string, string>, RegExp][]) {
    test(name, async () => {
      const r = await authFromEnv({ ...good, ...over }, () => {});
      assert.ok(!r.ok, `${name} was accepted`);
      assert.match(r.reason, reason);
    });
  }
  test('production takes a project id and Google\'s keys', async () => {
    const r = await authFromEnv({ ...good, NODE_ENV: 'production', OTP_SENDER: 'appsenders', APPSENDER_APP_KEY: 'a', APPSENDER_AUTH_KEY: 'b', FIREBASE_PROJECT_ID: 'mokawlon78' }, () => {});
    assert.ok(r.ok && r.auth.firebase?.mode === 'google');
  });
});
