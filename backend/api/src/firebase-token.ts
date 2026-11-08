// منصة مقاولون — a Firebase ID token, checked: the proof an SMS sign-in brings (owner, 7 Nov, first-hand: "sms with
// firebase"). Firebase sends and checks the SMS code on the phone or in the browser; what reaches this API is the ID
// token Firebase then issues, and its `phone_number` claim is the only thing that names the number. The door is
// POST /api/v1/auth/firebase (auth-routes.ts); what it records is 0380's.
//
// The checks are Firebase's own rules for verifying an ID token
// (firebase.google.com/docs/auth/admin/verify-id-tokens), each one a refusal:
//   * RS256, signed by a key Google publishes for securetoken (`GOOGLE_KEYS`, fetched and cached by jose's remote set,
//     which honours the endpoint's caching);
//   * `iss` https://securetoken.google.com/<project> and `aud` <project>, the project from FIREBASE_PROJECT_ID;
//   * `exp` in the future, `iat` not; `sub` a non-empty uid;
//   * `firebase.sign_in_provider` 'phone' and a `phone_number`: a token from any other sign-in names no number.
// And one of ours: `auth_time`, when the person entered the SMS code, within `FRESH_SECONDS`. A Firebase ID token
// lives an hour and refreshes for ever; a sign-in proof is the code just entered, not a session Firebase still holds.
//
// THE EMULATOR (FIREBASE_AUTH_EMULATOR_HOST, as firebase-admin reads it): the local Auth emulator issues UNSIGNED
// tokens (alg none) in the same form. With it set, the signature and the key fetch are skipped and every other check
// stands. auth-config.ts refuses it in production, so no production server can take an unsigned token; without it,
// an unsigned token is `invalid_token`.
import { createRemoteJWKSet, decodeJwt, decodeProtectedHeader, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';

export const GOOGLE_KEYS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
/** How old the SMS sign-in behind a token may be. */
export const FRESH_SECONDS = 300;
const SKEW_SECONDS = 60;

export type FirebaseCheck =
  | { ok: true; phone: string; uid: string; authTime: number }
  | { ok: false; code: 'invalid_token' | 'stale_token' }
  /** Google's keys could not be fetched: not the token's fault, and not the person's (503 unavailable). */
  | { ok: false; code: 'keys_unavailable' };

export interface FirebaseVerifier {
  readonly mode: 'google' | 'emulator';
  check(idToken: string): Promise<FirebaseCheck>;
}

const INVALID = { ok: false, code: 'invalid_token' } as const;

/** The claims every mode checks, after the signature (or, in the emulator, instead of it). */
export function claimsCheck(p: JWTPayload, projectId: string, nowSeconds: number): FirebaseCheck {
  if (p.iss !== `https://securetoken.google.com/${projectId}`) return INVALID;
  if (p.aud !== projectId) return INVALID;
  if (typeof p.exp !== 'number' || p.exp <= nowSeconds - SKEW_SECONDS) return INVALID;
  if (typeof p.iat !== 'number' || p.iat > nowSeconds + SKEW_SECONDS) return INVALID;
  if (typeof p.sub !== 'string' || p.sub.length === 0 || p.sub.length > 128) return INVALID;
  const fb = (p as { firebase?: { sign_in_provider?: unknown } }).firebase;
  if (fb?.sign_in_provider !== 'phone') return INVALID;
  const phone = (p as { phone_number?: unknown }).phone_number;
  if (typeof phone !== 'string' || !/^\+\d{6,15}$/.test(phone)) return INVALID;
  const authTime = (p as { auth_time?: unknown }).auth_time;
  if (typeof authTime !== 'number' || authTime > nowSeconds + SKEW_SECONDS) return INVALID;
  if (authTime < nowSeconds - FRESH_SECONDS) return { ok: false, code: 'stale_token' };
  return { ok: true, phone, uid: p.sub, authTime };
}

export function firebaseVerifier(o: {
  projectId: string;
  emulator?: boolean;
  /** The key set: Google's, fetched, unless a test hands one in. */
  keys?: JWTVerifyGetKey;
  now?: () => number;
}): FirebaseVerifier {
  const now = o.now ?? (() => Math.floor(Date.now() / 1000));
  if (o.emulator) {
    return {
      mode: 'emulator',
      async check(idToken) {
        try {
          if (decodeProtectedHeader(idToken).alg !== 'none') return INVALID;
          return claimsCheck(decodeJwt(idToken), o.projectId, now());
        } catch { return INVALID; }
      },
    };
  }
  const keys = o.keys ?? createRemoteJWKSet(new URL(GOOGLE_KEYS), { timeoutDuration: 5000 });
  return {
    mode: 'google',
    async check(idToken) {
      let payload: JWTPayload;
      try {
        // Signature and algorithm only: the dates and names are `claimsCheck`'s, the same in both modes.
        ({ payload } = await jwtVerify(idToken, keys, { algorithms: ['RS256'], clockTolerance: SKEW_SECONDS, currentDate: new Date(now() * 1000) }));
      } catch (err) {
        // jose names every verdict about the TOKEN with an ERR_J… code (a bad signature, no matching key, a malformed
        // token, an expired one). A key set that timed out, or a fetch that failed, is the network's.
        const code = String((err as { code?: unknown } | null)?.code ?? '');
        return code.startsWith('ERR_J') && code !== 'ERR_JWKS_TIMEOUT' ? INVALID : { ok: false, code: 'keys_unavailable' };
      }
      return claimsCheck(payload, o.projectId, now());
    },
  };
}
