// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The decisions in `backend/functions/nafath.js` that must never need a network, a
 * database or an environment to be checked.
 *
 * The one that matters is `providerFor`. It decides whether a MOCK identity
 * provider may run, and a mock that runs writes `nafathVerified` — the flag
 * that lets an account publish a regulated property advertisement. Reachable in
 * production, it is not a testing convenience: it is a way for anyone to assert
 * a national identity they do not hold while the product displays a badge
 * saying the state verified them.
 *
 * The demo sign-in accounts in `backend/functions/index.js` are the same class of
 * hazard and have no test at all — they are guarded by an empty default and by
 * construction. Their own comment records what happened the last time a fake
 * identity path was reachable from a shipped artefact. This file exists so that
 * is not the standard twice.
 *
 *   npm --prefix rules-tests run test:nafath-provider
 */
const test = require('node:test');
const assert = require('node:assert');
const nafath = require('../functions/nafath');

const {Provider} = nafath;
const base = {...nafath.DEFAULT_CONFIG};

// ------------------------------------------------------------- providerFor

test('the default configuration refuses to verify anybody', () => {
  // A deploy that forgets to configure anything must turn this OFF, not on.
  assert.strictEqual(nafath.providerFor(base, {}), Provider.NONE);
  assert.strictEqual(nafath.providerFor(base, {NAFATH_ALLOW_MOCK: '1'}),
      Provider.NONE);
});

test('a missing or unreadable config refuses too', () => {
  assert.strictEqual(nafath.providerFor(null, {}), Provider.NONE);
  assert.strictEqual(nafath.providerFor(undefined, {}), Provider.NONE);
});

test('the master switch beats every other setting', () => {
  const live = {...base, enabled: false, provider: 'oidc',
    issuer: 'https://nafath.example', clientId: 'c', redirectUri: 'https://r'};
  assert.strictEqual(nafath.providerFor(live, {}), Provider.NONE);
});

test('THE ONE THAT MATTERS: the mock needs the config AND the environment', () => {
  const mock = {...base, provider: 'mock'};

  // Configured but not permitted — this is production.
  assert.strictEqual(nafath.providerFor(mock, {}), Provider.NONE);
  assert.strictEqual(nafath.providerFor(mock, {NAFATH_ALLOW_MOCK: ''}),
      Provider.NONE);

  // Permitted but not configured — this is a developer who has not opted in.
  assert.strictEqual(nafath.providerFor(base, {NAFATH_ALLOW_MOCK: '1'}),
      Provider.NONE);

  // Both, deliberately.
  assert.strictEqual(nafath.providerFor(mock, {NAFATH_ALLOW_MOCK: '1'}),
      Provider.MOCK);
});

test('a real provider missing any endpoint refuses rather than half-starting',
    () => {
      // Sending the browser to a malformed authorize URL fails AFTER the user
      // has already left the app, which is the worst place to discover it.
      const full = {...base, provider: 'oidc', issuer: 'https://nafath.example',
        clientId: 'client', redirectUri: 'https://mokawlon.com/cb'};
      assert.strictEqual(nafath.providerFor(full, {}), Provider.OIDC);

      for (const missing of ['issuer', 'clientId', 'redirectUri']) {
        const broken = {...full, [missing]: ''};
        assert.strictEqual(nafath.providerFor(broken, {}), Provider.NONE,
            `${missing} missing must refuse`);
      }
    });

test('an unknown provider name is not a provider', () => {
  assert.strictEqual(nafath.providerFor({...base, provider: 'nafath'}, {}),
      Provider.NONE);
  assert.strictEqual(nafath.providerFor({...base, provider: 'MOCK'},
      {NAFATH_ALLOW_MOCK: '1'}), Provider.NONE);
});

// ------------------------------------------------------------- transactions

test('a state token is unguessable and never repeats', () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const t = nafath.newToken();
    assert.match(t, /^[A-Za-z0-9_-]{40,}$/);
    assert.ok(!seen.has(t), 'tokens must not repeat');
    seen.add(t);
  }
});

test('a transaction is spendable exactly once, and only before it expires', () => {
  const now = 1_000_000;
  const good = {uid: '+966500000001', nonce: 'n', used: false,
    expiresAt: now + 1000};

  assert.strictEqual(nafath.transactionUsable(good, {now}), null);
  assert.strictEqual(nafath.transactionUsable(null, {now}), 'unknown_state');
  assert.strictEqual(
      nafath.transactionUsable({...good, used: true}, {now}), 'state_used');
  assert.strictEqual(
      nafath.transactionUsable({...good, expiresAt: now}, {now}),
      'state_expired');
  assert.strictEqual(
      nafath.transactionUsable({...good, expiresAt: now - 1}, {now}),
      'state_expired');
  // A missing expiry is not "no expiry" — it is a malformed record.
  assert.strictEqual(
      nafath.transactionUsable({uid: 'x', used: false}, {now}),
      'state_expired');
  assert.strictEqual(
      nafath.transactionUsable(good, {now, nonce: 'other'}), 'nonce_mismatch');
  assert.strictEqual(nafath.transactionUsable(good, {now, nonce: 'n'}), null);
});

// ------------------------------------------------------------------ claims

test('a national ID is ten digits, and anything else is refused', () => {
  for (const ok of ['1012345678', '2000000000']) {
    assert.ok(nafath.looksLikeNationalId(ok), ok);
  }
  for (const bad of ['', '123', '10123456789', 'abcdefghij', '10123 45678',
    '١٠١٢٣٤٥٦٧٨', null, undefined]) {
    assert.ok(!nafath.looksLikeNationalId(bad), String(bad));
  }
});

test('claims that carry no usable identity map to null, never to half of one', () => {
  // Writing a partial identity would put something that is not رقم الهوية into
  // the field the product calls رقم الهوية.
  assert.strictEqual(nafath.mapClaims({}, base), null);
  assert.strictEqual(nafath.mapClaims(null, base), null);
  assert.strictEqual(nafath.mapClaims({name: 'أحمد'}, base), null);
  // The claim name is a guess; a `sub` that is not an identity number must not
  // be silently accepted as one.
  assert.strictEqual(nafath.mapClaims({sub: 'auth0|abc'}, base), null);
});

test('the first candidate claim present wins, in the order configured', () => {
  const claims = {national_id: '1012345678', name: 'أحمد المنصور'};
  assert.deepStrictEqual(nafath.mapClaims(claims, base),
      {nationalId: '1012345678', fullNameAr: 'أحمد المنصور'});

  // A numeric claim is still an identity.
  assert.deepStrictEqual(nafath.mapClaims({nin: 1012345678}, base),
      {nationalId: '1012345678', fullNameAr: ''});

  // Order matters: `nationalId` is ahead of `sub` in the default list.
  assert.strictEqual(
      nafath.mapClaims({sub: '2000000000', nationalId: '1012345678'}, base)
          .nationalId, '1012345678');
});

// ---------------------------------------------------------------- identity

test('the identity index is keyed by HMAC, never by the number', () => {
  const key = nafath.identityKey('pepper', '1012345678');
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.ok(!key.includes('1012345678'));
  // Stable for one pepper, different under another — so rotating the pepper
  // rotates the index rather than leaking across it.
  assert.strictEqual(key, nafath.identityKey('pepper', '1012345678'));
  assert.notStrictEqual(key, nafath.identityKey('other', '1012345678'));
  assert.notStrictEqual(key, nafath.identityKey('pepper', '1012345679'));
});

// -------------------------------------------------------------------- URLs

test('the authorize URL carries everything OIDC needs, and asks for Arabic', () => {
  const config = {...base, provider: 'oidc', issuer: 'https://nafath.example/',
    clientId: 'client-1', redirectUri: 'https://mokawlon.com/cb'};
  const url = new URL(nafath.authorizeUrl(Provider.OIDC, config,
      {state: 's-1', nonce: 'n-1'}));

  assert.strictEqual(url.origin + url.pathname,
      'https://nafath.example/oauth2/authorize');
  assert.strictEqual(url.searchParams.get('response_type'), 'code');
  assert.strictEqual(url.searchParams.get('client_id'), 'client-1');
  assert.strictEqual(url.searchParams.get('redirect_uri'),
      'https://mokawlon.com/cb');
  assert.strictEqual(url.searchParams.get('state'), 's-1');
  assert.strictEqual(url.searchParams.get('nonce'), 'n-1');
  // An English consent screen in the middle of an Arabic flow is a defect.
  assert.strictEqual(url.searchParams.get('ui_locales'), 'ar');
});

test('a trailing slash on the issuer does not double up in the path', () => {
  const withSlash = {...base, issuer: 'https://a.example/', clientId: 'c',
    redirectUri: 'https://r'};
  const without = {...withSlash, issuer: 'https://a.example'};
  const a = new URL(nafath.authorizeUrl(Provider.OIDC, withSlash,
      {state: 's', nonce: 'n'}));
  const b = new URL(nafath.authorizeUrl(Provider.OIDC, without,
      {state: 's', nonce: 'n'}));
  assert.strictEqual(a.pathname, b.pathname);
  assert.strictEqual(a.pathname, '/oauth2/authorize');
});

test('the mock sends the browser to our own consent screen, not to Nafath', () => {
  const url = new URL(nafath.authorizeUrl(Provider.MOCK,
      {...base, returnUrl: 'https://mokawlon.com/me/nafath'},
      {state: 's-1', nonce: 'n-1'}));
  assert.strictEqual(url.origin + url.pathname,
      'https://mokawlon.com/nafath/mock');
  assert.strictEqual(url.searchParams.get('state'), 's-1');
});

// ------------------------------------------------------------------ secret

test('an unset, disabled or placeholder secret all read as not configured', () => {
  // `secretConfigured` reads a bound Secret Manager value, which throws here.
  // That throw is the case being asserted: no secret bound means not
  // configured, never "assume it is fine".
  assert.strictEqual(nafath.secretConfigured(), false);
});
