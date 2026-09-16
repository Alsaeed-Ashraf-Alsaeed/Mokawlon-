// منصة مقاولون — which database the website's PUBLIC pages read.
//
// Production has no Postgres yet — servers come last — so the default is what
// production runs today: Firestore. Postgres is switched on per environment, and
// only for public reads: `/me` and `/admin` stay on Firestore until the write
// flip, so a signed-in user always reads their own writes (migration plan, §9).
//
// Anything but the two known values is REFUSED rather than read as the default.
// A typo that quietly meant "firestore" would look like a cutover that worked and
// never happened. And the value is not echoed: a connection string pasted into the
// wrong variable would otherwise be printed by the check meant to catch it.
import { StartupRefused } from '../../../../backend/core/src/connection.ts';

export type PublicReads = 'firestore' | 'postgres';

export function publicReadsFrom(env: Record<string, string | undefined>): PublicReads {
  const value = env.MOKAWLON_PUBLIC_READS;
  if (value === undefined || value === '' || value === 'firestore') return 'firestore';
  if (value === 'postgres') return 'postgres';
  throw new StartupRefused(
    "MOKAWLON_PUBLIC_READS is set to something other than 'postgres' or 'firestore' — refusing to guess "
    + 'which database public pages read. (The value is not printed, in case it was a connection string.)',
    'config');
}
