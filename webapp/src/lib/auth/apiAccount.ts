// منصة مقاولون — who a request is signed in as on the new backend, from its `mk_at`.
//
// The pure half of `currentAccount()` (`./account.ts`), with the verifier and the database
// handed in, so every answer below is tested without a server: a module that imports
// `server-only` is outside the unit suite (`vitest.config.ts`).
import type { AccessTokenVerifier } from './accessToken';
import { cookieValue } from '../../../../backend/core/src/cookies.ts';

/** The access token's cookie, as the API sets it for a browser: HttpOnly, fifteen minutes, path `/`. */
export const ACCESS_COOKIE = 'mk_at';

/**
 * The access token in a request's Cookie header, read as the API reads it (`accessToken` in
 * `backend/api/src/auth-routes.ts`): through core's one reading, so the FIRST `mk_at`, and one
 * that does not decode is none. Not Next's `cookies()`, which keeps the LAST of a repeated name
 * and skips one that does not decode: the website and the API picking different cookies out of
 * one header is one request with two identities (mokawlon-d5, W-1a round 1, Z1).
 */
export function accessTokenFrom(cookieHeader: string | null | undefined): string | undefined {
  return cookieValue(cookieHeader, ACCESS_COOKIE) ?? undefined;
}

/** The account fields a signed-in render needs, read from the database, never from the token. */
export interface AccountRow {
  id: string;
  phone: string | null;
  name: string;
  role: 'customer' | 'contractor';
}

export interface SignedInAccount extends AccountRow {
  sessionId: string;
}

/**
 * The account a request is signed in as, or null.
 *
 *   no cookie                              null, and the database is not asked
 *   a token that does not verify           null, and the database is not asked; an EXPIRED one
 *                                          too, because a render cannot refresh it (`mk_rt` is
 *                                          on `/api/v1/auth` only, and never reaches a page)
 *   verified, and the sign-in has ended    null (`isEnded`: `withActor`'s liveness check, 0221)
 *   verified, and the account is gone      null (the read answers no row)
 *   verified, and the row is another's     null: the read is the token's own account or nothing
 *   verified and live                      the account, with the session it is signed in by
 *
 * Any other failure of the read is thrown: a database that cannot answer is not "signed out".
 */
export async function accountFrom(
  token: string | undefined,
  verifier: AccessTokenVerifier,
  read: (who: { accountId: string; sessionId: string }) => Promise<AccountRow | null>,
  isEnded: (err: unknown) => boolean,
): Promise<SignedInAccount | null> {
  const found = await signedInRead(token, verifier, read, isEnded);
  if (!found) return null;
  const { row, sessionId } = found;
  return { id: row.id, phone: row.phone, name: row.name, role: row.role, sessionId };
}

/**
 * What `read` answers for the account a request is signed in as, with the session, or null: `accountFrom`'s rules,
 * every one of them, for a read that answers more than the four fields (the account pages', W-2a). The same table:
 * no cookie, a token that does not verify, an ended sign-in, no row, or another account's row is null, and any other
 * failure of the read is thrown.
 */
export async function signedInRead<R extends { id: string }>(
  token: string | undefined,
  verifier: AccessTokenVerifier,
  read: (who: { accountId: string; sessionId: string }) => Promise<R | null>,
  isEnded: (err: unknown) => boolean,
): Promise<{ row: R; sessionId: string } | null> {
  if (!token) return null;
  const v = await verifier.verify(token);
  if (!v.ok) return null;
  let row: R | null;
  try {
    row = await read({ accountId: v.accountId, sessionId: v.sessionId });
  } catch (err) {
    if (isEnded(err)) return null;
    throw err;
  }
  if (!row || row.id !== v.accountId) return null;
  return { row, sessionId: v.sessionId };
}
