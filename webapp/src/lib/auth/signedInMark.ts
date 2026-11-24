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

const listeners = new Set<() => void>();

/**
 * WHOSE sign-in this tab holds, as a counter: it moves each time that may have changed hands: the person's own sign-out (and a deleted
 * account), and a sign-in. NOT a session that ended (`markMayHaveChanged`): the same account signs in again and what it left unsent is sent
 * then. What waits in a line of sends (`@/lib/savedPending`'s `inOrder`) carries the number it was made under and does nothing once it has
 * moved: the app's `_generation` (`load` and `clearInMemory` move it and drop `_sending`), the round 18 review's S3: a press queued behind a send
 * that was still out, then a sign-out and another account's sign-in on the same tab, was sent as the other account.
 */
let hands = 0;
export const signInHands = (): number => hands;
export function signInChangedHands(): void {
  hands += 1;
}

/**
 * For a gate's `useSyncExternalStore`. A sign-in or out navigates, and the gates read the mark again with the page;
 * a refresh the API refuses clears it in place (`@/lib/api/auth`, refresh), and the gates drawn for a signed-in visitor
 * are told by `markMayHaveChanged`, so they draw a signed-out visitor's instead.
 */
export function subscribeToMark(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const ends = new Set<(code: string) => void>();

/**
 * For the page's one sentence of an ended sign-in (`@/components/auth/SignInEnded`): told the refusal's code when the
 * API refused a refresh — `session_revoked` (signed out elsewhere, suspended, deleted, caught reused) or `token_invalid`
 * (no refresh cookie that renews) — as the app's ApiClient ends a session on any refusal of its refresh and tells that
 * code's sentence (session_teardown.dart; the W-2z review's F3). A sign-out the person chose tells no end in the tab
 * that chose it (`logout` refreshes quietly); another tab learns of it by its own refusal.
 */
export function onSignInEnded(listener: (code: string) => void): () => void {
  ends.add(listener);
  return () => {
    ends.delete(listener);
  };
}

/** Tells every gate listening (`subscribeToMark`) to read the mark again; given an end's code, `onSignInEnded`'s first. */
export function markMayHaveChanged(endedWith?: string): void {
  if (endedWith) for (const listener of ends) listener(endedWith);
  for (const listener of listeners) listener();
}
