// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The city and city×trade index behind the contractor landing pages, from Postgres (8b-ii):
 * core's C6 (`contractorGeo`), in the shape the Firestore index already has. Kept apart from
 * `geoIndex.ts` so it can be tested without Firestore — the twin of
 * `propertyPlacesPostgres.ts`, whose header argues the holding.
 *
 * It decides which landing pages EXIST (a city with no contractor is a 404, a pair below
 * the floor has no page), what their counts say, and what the sitemap lists. So it moved
 * with the cards: a city page in Postgres mode whose existence still came from Firestore
 * would 404 wherever Firestore had no credentials, and show one database's count above the
 * other database's cards where it had.
 *
 * ## What differs from the Firestore index, on purpose
 *
 *  - A city is the catalogue's `city_id`, named canonically; Firestore folded a free-text
 *    location. A contractor whose place never resolved counts under no city, as the
 *    Firestore sweep skipped one it could not fold. Core reports how many as `unplaced`;
 *    the website has no reader for it and does not carry it.
 *  - A trade is a catalogue row, so the Firestore filter for free text posing as a trade
 *    (`KNOWN_TRADES`) has nothing to remove.
 *  - The counts are of the directory VIEW, which leaves out a deleted, suspended or canary
 *    account; the Firestore sweep counted every contractor document.
 *
 * Either difference can decide whether a city or pair PAGE EXISTS. When 8d's diff_boards
 * compares the landing pages, a page that is a 404 on one database only is one of these,
 * and must be declared there, not read as a defect (`mokawlon-47`, 8b audit).
 */
import { contractorGeo, MIN_FOR_PAGE } from "../../../../backend/core/src/contractor-geo.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { makeHeld } from "./held";

export { MIN_FOR_PAGE };

/** The website's shape of the index: names, not ids — the pages address cities and trades by name. */
export interface GeoIndex {
  /** city -> contractor count, descending. */
  cities: Array<{ city: string; count: number }>;
  /** `city||trade` -> contractor count, for pairs at or above the floor. */
  pairs: Array<{ city: string; trade: string; count: number }>;
}

export async function geoIndexFromPostgres(db: Queryer): Promise<GeoIndex> {
  const geo = await contractorGeo(db);
  const cityName = new Map(geo.cities.map((c) => [c.cityId, c.name]));
  return {
    // Core orders both by count descending with an id tiebreak; the order is kept.
    cities: geo.cities.map((c) => ({ city: c.name, count: c.count })),
    pairs: geo.pairs
      .filter((p) => p.count >= MIN_FOR_PAGE && cityName.has(p.cityId))
      .map((p) => ({ city: cityName.get(p.cityId) as string, trade: p.tradeName, count: p.count })),
  };
}

/** How long a Postgres index is reused: `propertyPlacesPostgres.ts` says why five minutes. */
export const GEO_INDEX_TTL_MS = 5 * 60_000;

/** The Postgres index as the site serves it: read through `reader`, held, not kept on failure. */
export function heldGeoIndex(
  reader: () => Promise<Queryer>, now: () => number = Date.now, ttlMs = GEO_INDEX_TTL_MS,
): () => Promise<GeoIndex> {
  return makeHeld(async () => geoIndexFromPostgres(await reader()), ttlMs, now);
}

/** Which index a page gets: the held Postgres one in postgres mode, Firestore's otherwise. */
export function geoIndexFor(
  env: Record<string, string | undefined>,
  postgres: () => Promise<GeoIndex>,
  firestore: () => Promise<GeoIndex>,
): Promise<GeoIndex> {
  return publicReadsFrom(env) === "postgres" ? postgres() : firestore();
}
