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

export type SignIn = 'firebase' | 'api';

export function signInFrom(env: Record<string, string | undefined>): SignIn {
  const value = env.MOKAWLON_SIGN_IN;
  let mode: SignIn;
  if (value === undefined || value === '' || value === 'firebase') mode = 'firebase';
  else if (value === 'api') mode = 'api';
  else {
    throw new StartupRefused(
      "MOKAWLON_SIGN_IN is set to something other than 'api' or 'firebase' — refusing to guess who signs "
      + 'visitors in. (The value is not printed, in case it was a secret.)',
      'config');
  }
  if (mode === 'api' && publicReadsFrom(env) !== 'postgres') {
    throw new StartupRefused(
      'MOKAWLON_SIGN_IN=api needs MOKAWLON_PUBLIC_READS=postgres: a visitor signed in on the new backend '
      + 'reads public pages from the same database.',
      'config');
  }
  return mode;
}
