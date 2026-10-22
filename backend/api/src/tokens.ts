// منصة مقاولون — the access token: what a signed-in request carries (plan §3).
//
// RS256, fifteen minutes, `{ iss, aud, sub: account, sid: session, iat, exp, jti }` — NO
// PHONE AND NO NAME. The token is read by the API on every request and by the website's
// server render (its own copy of `makeVerifier`, held to this one by a differential test:
// webapp/src/lib/auth/accessToken.ts), and a claim it carries is a claim every log line and
// every leaked header carries.
// The account id is the only identity; the rest is read from the database under row
// security, which is where it is allowed to be read.
//
// The refresh token is not a JWT: it is 32 random bytes the database knows only by hash,
// rotated on every use (`core/src/auth.ts`, 0020).

import { createPublicKey, randomUUID } from 'node:crypto';
import { SignJWT, createLocalJWKSet, errors, importPKCS8, jwtVerify } from 'jose';
import type { JwkSet } from './jwks.ts';

export const ISSUER = 'https://mokawlon.com';
export const AUDIENCE = 'mokawlon';
export const ACCESS_TTL_SECONDS = 15 * 60;

export interface TokenSigner {
  kid: string;
  sign(who: { accountId: string; sessionId: string }): Promise<{ token: string; expiresInSeconds: number }>;
}

export class SignerInvalidError extends Error {}

/**
 * A signer for `kid`, from the private key's PEM — REFUSED unless its public half is the
 * public key the JWKS publishes under the same `kid`. A signer whose key the JWKS does not
 * carry mints tokens no verifier accepts: every sign-in would succeed and every request
 * after it would be a 401, with nothing at startup to say why.
 */
export async function makeSigner(kid: string, privateKeyPem: string, publishedPublicPem: string): Promise<TokenSigner> {
  let derived: string;
  let published: string;
  try {
    derived = createPublicKey(privateKeyPem).export({ type: 'spki', format: 'pem' }).toString();
    published = createPublicKey(publishedPublicPem).export({ type: 'spki', format: 'pem' }).toString();
  } catch {
    throw new SignerInvalidError(`key '${kid}': the private key or the published public key does not parse`);
  }
  if (derived !== published) {
    throw new SignerInvalidError(`key '${kid}': the private key is not the one the JWKS publishes under this kid`);
  }
  let key: Awaited<ReturnType<typeof importPKCS8>>;
  try {
    key = await importPKCS8(privateKeyPem, 'RS256');
  } catch {
    // A PKCS#1 key (`BEGIN RSA PRIVATE KEY`) parses above and not here: jose wants PKCS#8.
    // A fixed message, because this reads a PRIVATE key and a library's error is not
    // promised to leave it out.
    throw new SignerInvalidError(`key '${kid}': the private key is not an RS256 key in PKCS#8 form`);
  }
  return {
    kid,
    async sign({ accountId, sessionId }) {
      // ONE reading of the clock for both claims: `setIssuedAt()` and a relative
      // `setExpirationTime('900s')` each read it, and across a second's edge the token
      // lived 901 seconds (the push gate caught it, batch 15).
      const now = Math.floor(Date.now() / 1000);
      const token = await new SignJWT({ sid: sessionId })
        .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setSubject(accountId)
        .setIssuedAt(now)
        .setExpirationTime(now + ACCESS_TTL_SECONDS)
        .setJti(randomUUID())
        .sign(key);
      return { token, expiresInSeconds: ACCESS_TTL_SECONDS };
    },
  };
}

/** Who a verified access token says is asking, or why it does not say. */
export type Verified =
  | { ok: true; accountId: string; sessionId: string; /** `exp`, epoch seconds: a stream closes here (J7, K3). */ expiresAt: number }
  | { ok: false; code: 'token_expired' | 'token_invalid' };

export interface TokenVerifier { verify(token: string): Promise<Verified> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Checks an access token against the key set the JWKS publishes — the current key AND any
 * retired one still listed, so a token signed just before a rotation keeps working for its
 * fifteen minutes. RS256 only, this issuer and audience only, and `sub` and `sid` must be
 * uuids: they go into the transaction's identity, and a token whose claims are not the ones
 * this service mints is not one of ours, whoever signed it.
 *
 * Only the signature and the clock are checked here. Whether the SESSION is still live is
 * the database's answer, and `withActor` asks it before a signed-in actor's work
 * (`app_session_assert`, 0221): an access token outlives a logout as a claim, and the
 * transaction it opens refuses it.
 */
export function makeVerifier(set: JwkSet): TokenVerifier {
  const keys = createLocalJWKSet(set);
  return {
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, keys, {
          algorithms: ['RS256'], issuer: ISSUER, audience: AUDIENCE, requiredClaims: ['sub', 'sid', 'exp'],
        });
        const accountId = payload.sub;
        const sessionId = payload.sid;
        if (typeof accountId !== 'string' || !UUID.test(accountId) || typeof sessionId !== 'string' || !UUID.test(sessionId)) {
          return { ok: false, code: 'token_invalid' };
        }
        return { ok: true, accountId, sessionId, expiresAt: Number(payload.exp) };
      } catch (err) {
        return { ok: false, code: err instanceof errors.JWTExpired ? 'token_expired' : 'token_invalid' };
      }
    },
  };
}
