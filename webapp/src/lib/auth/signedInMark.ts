// منصة مقاولون — the header's mark on the new backend: `mk_in`, the one sign-in cookie a script can read (W-1f).
//
// The API sets it beside its HttpOnly tokens, for as long as `mk_rt` lives, and clears it wherever it clears `mk_rt`
// (`backend/api/src/auth-routes.ts`): signing out, signing out everywhere, an account deleted, a refresh refused. It
// carries no authority and nothing about the account. The header draws «حسابي» or «دخول» from it on pages that stay
// static, as a Firebase build draws them from `mokawlon_uid` (`AccountMenu`); `/me` still checks `mk_at` on the server.
//
// Read through core's one reading of a Cookie header, the FIRST of a repeated name, as the API reads its own cookies.
// Imports nothing of the server's: the header imports it.
import { cookieValue } from '../../../../backend/core/src/cookies.ts';

/** The cookie's name: the API's `SIGNED_IN_COOKIE`, held to it by a test. */
export const SIGNED_IN_MARK = 'mk_in';

/** Whether a Cookie header (`document.cookie`, in the browser) carries the mark: `mk_in=1`, and nothing else. */
export function holdsSignIn(cookieHeader: string | null | undefined): boolean {
  return cookieValue(cookieHeader, SIGNED_IN_MARK) === '1';
}
