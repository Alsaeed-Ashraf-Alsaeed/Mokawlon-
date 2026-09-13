// منصة مقاولون — the key set, and the emptiness it must never serve as success.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildServer } from '../src/server.ts';
import { keysFromEnv } from '../src/jwks.ts';

/// Generated per run, never a literal: a PEM in a tracked file is a key in the
/// repository even when it is a throwaway, and `*.pem` is gitignored for that
/// reason.
function aKey(kid: string) {
  const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, publicKeyPem: publicKey.export({ type: 'spki', format: 'pem' }).toString() };
}

describe('the key set refuses rather than serving an empty one', () => {
  test('no key configured is 503, and is NOT cached', async () => {
    // `200 {"keys": []}` is indistinguishable from "this issuer has no valid
    // keys": a strict verifier then refuses every real token and a lax one
    // skips the verification it could not perform. And a cached emptiness
    // outlives the deploy that fixes the configuration.
    const app = buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/.well-known/jwks.json' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'not_configured');
    assert.equal(res.headers['cache-control'], undefined,
      'an empty key set was made cacheable');
    await app.close();
  });

  test('a configured key is published with its kid, use and alg', async () => {
    const app = buildServer({ probes: [], keys: [aKey('k1')] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/.well-known/jwks.json' });
    assert.equal(res.statusCode, 200);
    const { keys } = res.json();
    assert.equal(keys.length, 1);
    assert.equal(keys[0].kid, 'k1');
    assert.equal(keys[0].use, 'sig');
    assert.equal(keys[0].alg, 'RS256');
    assert.equal(keys[0].kty, 'RSA');
    assert.match(res.headers['cache-control'] as string, /max-age=3600/);
    await app.close();
  });

  test('the private half never reaches the response', async () => {
    // `exportJWK` on a public key cannot emit `d`, but this is the assertion
    // that would notice the day somebody passes the private PEM in by mistake.
    const app = buildServer({ probes: [], keys: [aKey('k1')] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/.well-known/jwks.json' });
    const [jwk] = res.json().keys;
    for (const secret of ['d', 'p', 'q', 'dp', 'dq', 'qi']) {
      assert.equal(jwk[secret], undefined, `the key set published '${secret}'`);
    }
    await app.close();
  });

  test('a retired key is served beside the current one, which is how rotation works',
    async () => {
      const app = buildServer({ probes: [], keys: [aKey('new'), aKey('old')] });
      const res = await app.inject({ method: 'GET', url: '/api/v1/.well-known/jwks.json' });
      assert.deepEqual(res.json().keys.map((k: { kid: string }) => k.kid), ['new', 'old']);
      await app.close();
    });

  test('a malformed key refuses like an absent one, rather than crashing',
    async () => {
      // The endpoint that refuses an ABSENT key crashed on an INVALID one:
      // `importSPKI` rejects on a bad PEM and nothing caught it, so a 500 went
      // out reading like a bug in the service rather than a misconfiguration.
      // A PEM pasted into an environment variable with mangled newlines is the
      // ordinary form of this and needs no new code to reach.
      // (`mokawlon-3a`, measured at the endpoint.)
      const bad = [
        '',
        'not a pem at all',
        '-----BEGIN PUBLIC KEY-----',
        '-----BEGIN PUBLIC KEY-----\nnonsense\n-----END PUBLIC KEY-----\n',
      ];
      for (const publicKeyPem of bad) {
        const app = buildServer({ probes: [], keys: [{ kid: 'k1', publicKeyPem }] });
        const res = await app.inject({ method: 'GET', url: '/api/v1/.well-known/jwks.json' });
        assert.equal(res.statusCode, 503,
          `a malformed key gave ${res.statusCode}: ${JSON.stringify(publicKeyPem.slice(0, 20))}`);
        assert.equal(res.json().error.code, 'key_invalid');
        assert.equal(res.headers['cache-control'], undefined,
          'a broken key set was made cacheable');
        await app.close();
      }
    });

  test('a throwing sink does not turn a key refusal into a 500', async () => {
    // Same door, second site: the JWKS route reports through the sink too, and
    // it was bare. Measured at 500/leaks=true. (`mokawlon-3a`.)
    const SECRET = 'secret-host:5432 unreachable';
    const app = buildServer({
      probes: [], keys: [{ kid: 'k1', publicKeyPem: 'not a pem' }],
      health: { onFailure: () => { throw new Error(SECRET); } },
    });
    const res = await app.inject({ method: 'GET', url: '/api/v1/.well-known/jwks.json' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'key_invalid');
    assert.equal(res.body.includes(SECRET), false, "the sink's own message leaked");
    await app.close();
  });

  test('half a configuration is no configuration', async () => {
    // A PEM with no `kid` cannot be selected by a token header, and a `kid`
    // with no PEM verifies nothing. Either alone would publish a key set that
    // looks configured.
    const pem = aKey('x').publicKeyPem;
    assert.deepEqual(keysFromEnv({}), []);
    assert.deepEqual(keysFromEnv({ JWT_PUBLIC_KEY_PEM: pem }), []);
    assert.deepEqual(keysFromEnv({ JWT_KID: 'k1' }), []);
    assert.equal(keysFromEnv({ JWT_PUBLIC_KEY_PEM: pem, JWT_KID: 'k1' }).length, 1);
  });
});
