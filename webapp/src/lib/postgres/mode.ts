// منصة مقاولون — which database the website's PUBLIC pages read.
//
// Production has no Postgres yet — servers come last — so the default is what
// production runs today: Firestore. Postgres is switched on per environment, and
// only for public reads: `/me` and `/admin` stay on Firestore until the write
// flip, so a signed-in user always reads their own writes (migration plan, §9).
//
// NOT READY TO SWITCH IN PRODUCTION until batches 8c and 8d land. A Firestore contractor card links
// to `/contractor/<phone>`, and the new platform publishes no number in any address (owner,
// 18 September 2026). The directory (8a) and the home strip, city, city-and-trade and trade
// pages with their JSON-LD (8b) now build their cards from the database public pages read.
// Still Firestore in either mode: the contractor PAGE itself, which is the phone address,
// and its related rail (both 8c). The signed-in saved list stays on Firestore until the
// write flip, like every `/me` page: DELIBERATELY LEFT, not missed. It is unindexed, and
// 8c's permanent redirect from the phone address covers its links (`mokawlon-47`, 8a and
// 8b audits). The landing pages' counts and which
// of them exist follow the same switch since 8b-ii. The sitemap still lists every
// contractor by `/contractor/<phone>` from Firestore (8d).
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

/**
 * Refuses to start an image in a different public-reads mode from the one it was BUILT
 * for (5g). Pages with `revalidate` are prerendered at build time from whichever database
 * the build read, and served as built until they revalidate — up to an hour of the home
 * page and the sitemap from the other database. The Dockerfile records the build's mode
 * in `MOKAWLON_BUILT_FOR_PUBLIC_READS`. A PRODUCTION process without it is an image built
 * before 5g, and every such image was built for Firestore — so unset means `firestore`
 * there, and it fails closed rather than going unchecked (`mokawlon-47`). A dev server and
 * the tests are not production and are not checked.
 */
export function refuseBuildMismatch(env: Record<string, string | undefined>): void {
  let built = env.MOKAWLON_BUILT_FOR_PUBLIC_READS;
  if (built === undefined || built === '') {
    if (env.NODE_ENV !== 'production') return;
    built = 'firestore';
  }
  const builtFor = publicReadsFrom({ MOKAWLON_PUBLIC_READS: built });
  const running = publicReadsFrom(env);
  if (builtFor !== running) {
    throw new StartupRefused(
      `this image was built to read public pages from ${builtFor} and is started reading ${running} — `
      + 'its prerendered pages would show the other database. Build the image for the mode it runs in.',
      'config');
  }
}

