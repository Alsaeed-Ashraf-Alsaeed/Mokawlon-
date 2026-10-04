// منصة مقاولون — which database the website's PUBLIC pages read.
//
// Production has no Postgres yet — servers come last — so the default is what
// production runs today: Firestore. Postgres is switched on per environment, and
// only for public reads: `/me` and `/admin` stay on Firestore until the write
// flip, so a signed-in user always reads their own writes (migration plan, §9).
//
// EVERY PUBLIC SURFACE NOW FOLLOWS THIS SWITCH (10). What still stands between it and
// production is outside the website: the expiry sweeps' worker (below), the database server
// and a full load. The contractor
// surfaces are ready as of 8d: the directory (8a); the home strip, city, city-and-trade and
// trade pages with their JSON-LD, and which landing pages exist (8b); the contractor's own
// page and its related rail, with every old phone address redirecting permanently to the
// name (8c); and the sitemap, by name (8d). The new platform publishes no number in any
// address (owner, 18 September 2026).
//
// The sponsored strip and an advert's page read the same switch since 9: no publisher, no
// login number, and the old Firestore addresses redirect permanently to the slug.
//
// The ideas gallery and a photograph's page follow it since 10: the maker by name and name
// address, and the old addresses (the encoded image URL) redirecting permanently to the
// photograph's id. So does the home page's trust strip (C5, held five minutes). The signed-in saved list stays on Firestore until the write flip, like every
// `/me` page: DELIBERATELY LEFT, not missed. It is unindexed, and the same 308 covers its
// links (`mokawlon-47`, 8a and 8b audits).
//
// AND THE EXPIRY SWEEPS, which have no running caller yet. The boards' indexes are partial
// on `is_active`, and the views filter expiry above the scan, so an advert, listing or
// property past its end costs every board render until `retire_expired_*` retires it
// (`mokawlon-47`, 9 audit: 20,000 expired ads cost the home strip 20,603 buffers against
// 526 swept). The ETL runs all three once after it loads (`backend/etl/src/sweep.mjs`); the
// worker's hourly cron must be running before the switch, or the cost grows with every
// advert that expires afterwards.
//
// AND THE APP: apple-app-site-association claims "/contractor/*" for the app. That holds for
// a name address, but the app must then resolve a SLUG address, not only a phone one: a
// shared link to the new page opens the app, which today reads the segment as a phone
// (`mokawlon-47`, 8d audit). It is the app's half of the switch, with the app's API work.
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

/** A tab of the requests board: its open requests, its closed ones, or the two together. */
export type RequestBoardTab = 'open' | 'closed' | 'all';

/**
 * The requests board's tabs in this mode, in the order the page draws them — asked by the board
 * page before it offers a chip. Firestore's board has «المفتوحة» and «الكل». Postgres has
 * «المفتوحة» and «المغلقة» (0317; the owner, 29 September 2026), the closed tab reading
 * `request_shown`, and no list of the two together — «الكل» there would repeat «المفتوحة». The app
 * asks its store the same two questions (`RequestsReads.holdsClosed`, `holdsAll`).
 */
export function requestBoardTabs(env: Record<string, string | undefined>): readonly RequestBoardTab[] {
  return publicReadsFrom(env) === 'postgres' ? ['open', 'closed'] : ['open', 'all'];
}

/**
 * The tab a board URL's `status` asks for, when [tabs] has it, and the `status` the board's reader
 * takes for that tab. A tab the mode does not have — `status=all` on Postgres, `status=closed` on
 * Firestore, any other word — is the open board, as such a link always answered.
 */
export function requestBoardTabFor(
  tabs: readonly RequestBoardTab[], status: string | undefined,
): { tab: RequestBoardTab; status: 'open' | 'closed' | 'any' } {
  const tab = tabs.find((t) => t !== 'open' && t === status) ?? 'open';
  return { tab, status: tab === 'all' ? 'any' : tab };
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

