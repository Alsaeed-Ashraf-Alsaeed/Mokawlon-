// منصة مقاولون — the public half of the signing key, and what it must not serve.
//
// `/api/v1/.well-known/jwks.json` is how a verifier outside this service — a
// future service, anything holding one of our access tokens — learns which
// public keys may have signed it. The website's server render does not ask it:
// it is given the same public key in its own environment (`JWT_KID` and
// `JWT_PUBLIC_KEY_PEM`, webapp/src/lib/auth/accessToken.ts), one key, as
// `keysFromEnv` below reads one — so a rotation has to reach the website's
// environment as well as this list. The plan puts the current key and any
// retired ones here with `max-age=3600`, so rotation is "add the new `kid`,
// keep the old one at least sixteen minutes, drop it".
//
// AN EMPTY KEY SET IS NOT AN ANSWER. Served as `200 {"keys": []}` it is
// indistinguishable, to a cache and to a client, from "this issuer currently
// has no valid keys" — and a verifier that treats an empty set as "no key
// matched" will refuse every real token, while one written less carefully will
// skip verification it could not perform. Both are the misconfiguration
// arriving as an outcome instead of an error, and the second is a hole.
// (`mokawlon-3a` named this class before the file existed.)
//
// So with nothing configured this refuses: 503, `not_configured`, and no cache
// header, because a cached emptiness outlives the deploy that fixes it.
import { exportJWK, importSPKI, type JWK } from 'jose';

export interface SigningKey {
  /** The `kid` that appears in every token header this key signs. */
  kid: string;
  /** PEM, public half. The private half never reaches this module. */
  publicKeyPem: string;
}

export interface JwkSet { keys: JWK[] }

/**
 * The public JWK for each configured key.
 *
 * RS256 is fixed rather than read from configuration: it is what the tokens
 * declare, and a key set that advertises an algorithm nothing signs with is a
 * way for a verifier to be talked into accepting something else.
 */
export class KeyInvalidError extends Error {
  // FIELDS ASSIGNED EXPLICITLY, never `constructor(readonly kid: string)`. Node
  // runs this file in strip-only mode: it erases annotations and will not
  // SYNTHESISE code, so a parameter property is `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`
  // at load — which takes the whole module, and with it every test that imports
  // it. Same family as `enum`, `namespace` and emitting decorators. Nothing in
  // this package may use any of them.
  readonly kid: string;
  constructor(kid: string, cause: unknown) {
    super(`key '${kid}' is not a usable RS256 public key`);
    this.kid = kid;
    this.cause = cause;
  }
}

/**
 * ONE BAD KEY REFUSES THE WHOLE SET, rather than publishing the rest.
 *
 * A partially published set is worse than none: a token signed by the key that
 * failed to parse is rejected by every verifier holding the partial set, and
 * the operator sees a working endpoint. The absent-key rule above already says
 * an incomplete answer must not be served as a successful one, and a set
 * missing a key it should contain is the same thing arriving differently.
 */
export async function jwkSet(keys: readonly SigningKey[]): Promise<JwkSet> {
  const out: JWK[] = [];
  for (const k of keys) {
    let jwk: JWK;
    try {
      jwk = await exportJWK(await importSPKI(k.publicKeyPem, 'RS256'));
    } catch (err) {
      // `importSPKI` rejects on a bad PEM, and nothing caught it — so the
      // endpoint that refuses an ABSENT key answered 500 on an INVALID one,
      // reading like a bug in the service rather than a misconfiguration. A PEM
      // pasted into an environment variable with mangled newlines is the
      // ordinary form of this. (`mokawlon-3a`, measured at the endpoint.)
      throw new KeyInvalidError(k.kid, err);
    }
    // `use` and `alg` are advisory in the spec and load-bearing in practice: a
    // verifier that pins them cannot be handed a key for a different purpose.
    out.push({ ...jwk, kid: k.kid, use: 'sig', alg: 'RS256' });
  }
  return { keys: out };
}

/**
 * Reads the signing key from the environment, or returns none.
 *
 * Returning an empty array rather than throwing is deliberate: the process must
 * start without a key so that `/health` can say so, and the refusal belongs at
 * the endpoint. A server that will not boot reports nothing at all.
 */
export function keysFromEnv(env: Record<string, string | undefined>): SigningKey[] {
  const pem = env.JWT_PUBLIC_KEY_PEM;
  const kid = env.JWT_KID;
  if (!pem || !kid) return [];
  return [{ kid, publicKeyPem: pem }];
}
