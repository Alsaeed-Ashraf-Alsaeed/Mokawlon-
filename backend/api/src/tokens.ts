// منصة مقاولون — the access token: what a signed-in request carries (plan §3).
//
// RS256, fifteen minutes, `{ iss, aud, sub: account, sid: session, iat, exp, jti }` — NO
// PHONE AND NO NAME. The token is read by the API on every request and by the website's
// proxy, and a claim it carries is a claim every log line and every leaked header carries.
// The account id is the only identity; the rest is read from the database under row
// security, which is where it is allowed to be read.
//
// The refresh token is not a JWT: it is 32 random bytes the database knows only by hash,
// rotated on every use (`core/src/auth.ts`, 0020).

import { createPublicKey, randomUUID } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';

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
      const token = await new SignJWT({ sid: sessionId })
        .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setSubject(accountId)
        .setIssuedAt()
        .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
        .setJti(randomUUID())
        .sign(key);
      return { token, expiresInSeconds: ACCESS_TTL_SECONDS };
    },
  };
}
