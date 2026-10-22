// منصة مقاولون — who signs a visitor in: Firebase, or the new backend.
//
// Production signs in through Firebase today, so that is the default. `api` is the new
// backend's sign-in: the API's codes and its HttpOnly cookies (`mk_at`, `mk_rt`,
// `backend/api/src/auth-routes.ts`). It is switched on per environment while the signed-in
// pages are wired to it, batch by batch; both clients' writes flip together on the day the
// platform moves (migration plan, §9). It is NOT for an environment with visitors until no
// page reads the visitor from Firebase any more, public pages included (/request-quote
// reads one): a page not yet wired cannot see a sign-in made here.
//
// `api` needs public pages on Postgres too: one database per visitor. Someone signed in on
// the new backend who read the public board from Firestore would not find their own advert
// on it. So that pair is refused rather than half-honoured.
//
// Anything but the two known values is REFUSED rather than read as the default, and the
// value is not echoed, for the reasons `publicReadsFrom` gives (`../postgres/mode.ts`).
import { StartupRefused } from '../../../../backend/core/src/connection.ts';
import { publicReadsFrom } from '../postgres/mode';
import { ACCESS_COOKIE } from './apiAccount';
import type { SignIn } from './builtSignIn';

export type { SignIn };

/** Firebase's session cookie (`app/api/session/route.ts`), named here so this module stays importable from the proxy. */
const FIREBASE_SESSION_COOKIE = 'mokawlon_session';

/** A sign-in value on its own: unset, empty or `firebase` is Firebase, `api` the new backend, anything else refused, unprinted. */
function parsed(value: string | undefined, variable: string): SignIn {
  if (value === undefined || value === '' || value === 'firebase') return 'firebase';
  if (value === 'api') return 'api';
  throw new StartupRefused(
    `${variable} is set to something other than 'api' or 'firebase' — refusing to guess who signs `
    + 'visitors in. (The value is not printed, in case it was a secret.)',
    'config');
}

export function signInFrom(env: Record<string, string | undefined>): SignIn {
  const mode = parsed(env.MOKAWLON_SIGN_IN, 'MOKAWLON_SIGN_IN');
  if (mode === 'api' && publicReadsFrom(env) !== 'postgres') {
    throw new StartupRefused(
      'MOKAWLON_SIGN_IN=api needs MOKAWLON_PUBLIC_READS=postgres: a visitor signed in on the new backend '
      + 'reads public pages from the same database.',
      'config');
  }
  return mode;
}

/**
 * Refuses to start a build in another sign-in mode from the one it was BUILT for (W-1c). The browser's half
 * of the sign-in is decided at build: next.config inlines MOKAWLON_SIGN_IN into both bundles as
 * MOKAWLON_BUILT_FOR_SIGN_IN (`./builtSignIn`), so a build for Firebase started with MOKAWLON_SIGN_IN=api
 * would serve pages that sign visitors in through Firebase to a server that reads `mk_at`, and the reverse.
 *
 * `built` is that inlined value, which the caller passes as the literal
 * `process.env.MOKAWLON_BUILT_FOR_SIGN_IN`, the one spelling Next replaces. A build that had no
 * MOKAWLON_SIGN_IN was built for Firebase, the default then and now, so empty reads as `firebase`, and a
 * start for `api` against it is refused: it fails closed, as `refuseBuildMismatch` does for public reads.
 */
export function refuseSignInBuildMismatch(built: string | undefined, env: Record<string, string | undefined>): void {
  const builtFor = parsed(built, "the build's MOKAWLON_SIGN_IN");
  const running = signInFrom(env);
  if (builtFor !== running) {
    throw new StartupRefused(
      `this build signs visitors in through ${builtFor} and is started for ${running}: its pages would sign `
      + 'visitors in one way and its server read them the other. Build it for the mode it runs in.',
      'config');
  }
}

/**
 * The cookie whose presence lets a request into `/me` and `/admin` (the proxy's gate): the
 * session cookie of whichever sign-in is on. Presence only, as before, and a cookie of the
 * OTHER sign-in opens nothing. Behind the gate, in Firebase mode, the page verifies who it
 * is; in api mode, until it is wired to `currentAccount()`, it refuses by name instead
 * (`refuseFirebaseIdentity` below), so presence still opens nothing.
 */
export function signedInCookie(env: Record<string, string | undefined>): string {
  return signInFrom(env) === 'api' ? ACCESS_COOKIE : FIREBASE_SESSION_COOKIE;
}

/**
 * Refuses a read of the FIREBASE identity while visitors sign in on the new backend. Called
 * first by each of its server doors (`currentPhone`, `requirePhone` and `currentSession` in
 * `./server.ts`, and the session route's POST): a page not yet wired to `currentAccount()`
 * fails by name in `api` mode, rather than finding nobody signed in and sending a visitor the
 * API signed in back to /login, or reading Firestore for an account that lives in Postgres.
 */
export function refuseFirebaseIdentity(env: Record<string, string | undefined>, caller: string): void {
  if (signInFrom(env) === 'api') {
    throw new Error(
      `${caller} reads the Firebase sign-in, and visitors sign in on the new backend (MOKAWLON_SIGN_IN=api): `
      + 'this page is not wired to it yet. Read the visitor with currentAccount() (lib/auth/account.ts).');
  }
}
