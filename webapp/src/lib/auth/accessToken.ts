// منصة مقاولون — the website's check of the new backend's access token.
//
// A COPY OF THE API'S, ON PURPOSE, AND HELD TO IT. The original is `makeVerifier` in
// `backend/api/src/tokens.ts`, with `jwkSet` in `jwks.ts`. The website cannot import them:
// its image carries `backend/core` and not `backend/api` (`webapp/Dockerfile`), core has no
// dependencies to carry `jose` for it, and the API's `jose` is another major version. So
// the website checks the token itself, the same way, and `accessToken.test.ts` runs the
// API's verifier and this one over the same tokens and requires the same answer for every
// one: a divergence is a red test, not a sign-in one side honours and the other refuses.
//
// What it checks is what the API checks, and nothing more: RS256 against the key the API
// publishes (`JWT_KID` and `JWT_PUBLIC_KEY_PEM`, the public half: the website never holds
// the private one), a `kid`, when there is one, that is a string, this issuer and audience,
// `sub` `sid` and `exp` present, and `sub` and `sid` uuids. Whether the SESSION is still
// live is the database's answer, which `withActor` asks (`app_session_assert`, 0221): a
// token that verifies is a claim, not yet a sign-in.
import { createLocalJWKSet, errors, exportJWK, importSPKI, jwtVerify, type JWK, type JWTVerifyGetKey } from 'jose';
import { StartupRefused } from '../../../../backend/core/src/connection.ts';

export const ISSUER = 'https://mokawlon.com';
export const AUDIENCE = 'mokawlon';

export type Verified =
  | { ok: true; accountId: string; sessionId: string; expiresAt: number }
  | { ok: false; code: 'token_expired' | 'token_invalid' };

export interface AccessTokenVerifier { verify(token: string): Promise<Verified> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The verifier for the key in `env`, or a refusal that names the variable and never its
 * value. Absent and malformed are refused alike: a site that started without a usable key
 * would render every signed-in page as signed out, with nothing to say why.
 */
export async function verifierFrom(env: Record<string, string | undefined>): Promise<AccessTokenVerifier> {
  const pem = env.JWT_PUBLIC_KEY_PEM;
  const kid = env.JWT_KID;
  if (!pem || !kid) {
    throw new StartupRefused(
      "MOKAWLON_SIGN_IN=api needs JWT_KID and JWT_PUBLIC_KEY_PEM: the public key the new backend's tokens are checked with",
      'config');
  }
  let jwk: JWK;
  try {
    jwk = await exportJWK(await importSPKI(pem, 'RS256'));
  } catch {
    throw new StartupRefused('JWT_PUBLIC_KEY_PEM is not an RS256 public key in SPKI form (the value is not printed)', 'config');
  }
  // `use` and `alg` pinned on the key, as `jwkSet` pins them: a verifier that pins them
  // cannot be handed a key for another purpose.
  const published = createLocalJWKSet({ keys: [{ ...jwk, kid, use: 'sig', alg: 'RS256' }] });
  // A `kid` that is there and is not a string matches no key in the API's jose (6); this one
  // (5) ignores it and takes the only key, so the website accepted kid null, 1 and {} where
  // the API refuses them (mokawlon-d5, W-1a round 1, Z2). Refused at the same step as there,
  // the choice of key, before the signature and the clock: a token that is also expired is
  // then invalid on both sides, not expired on one.
  const keys: JWTVerifyGetKey = (header, token) => {
    if (header.kid !== undefined && typeof header.kid !== 'string') throw new errors.JWKSNoMatchingKey();
    return published(header, token);
  };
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
