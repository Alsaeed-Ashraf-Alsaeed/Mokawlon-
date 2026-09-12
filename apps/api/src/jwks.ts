// منصة مقاولون — the public half of the signing key, and what it must not serve.
//
// `/api/v1/.well-known/jwks.json` is how every verifier — the website's own
// server render, a future service, anything holding one of our access tokens —
// learns which public keys may have signed it. The plan puts the current key
// and any retired ones here with `max-age=3600`, so rotation is "add the new
// `kid`, keep the old one at least sixteen minutes, drop it".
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
export async function jwkSet(keys: readonly SigningKey[]): Promise<JwkSet> {
  const out: JWK[] = [];
  for (const k of keys) {
    const jwk = await exportJWK(await importSPKI(k.publicKeyPem, 'RS256'));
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
