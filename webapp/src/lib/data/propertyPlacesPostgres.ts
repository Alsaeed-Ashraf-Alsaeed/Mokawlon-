// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The city index the property board and the city pages read, from Postgres (5d):
 * core's G4 (`propertyPlaces`), one `GROUP BY` over the live board, in the shape the
 * Firestore index already has. Kept apart from `propertyPlaces.ts` so it can be tested
 * without Firestore.
 *
 * Core counts only live adverts and names each city canonically, so nothing is folded
 * here. Its `unplaced` figure has no reader on the website yet and is not carried.
 *
 * ## Held for a few minutes per process
 *
 * Uncached, it cost a sequential scan of the board with `account_is_live` per row
 * from row security — 41,721 buffers and ~100 ms at 20,000 live listings, growing
 * with the board — on every board render, every filter change and every page, and
 * TWICE per city page (metadata and page) (`mokawlon-47`). A city index a few
 * minutes old is what the Firestore one was an hour old. A failed read is not kept:
 * the page fails, rather than showing a city list that reads "no city has a listing".
 */
import { propertyPlaces } from "../../../../backend/core/src/property-places.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import type { PropertyPlaceIndex } from "./propertyPlaces";
import { publicReadsFrom } from "@/lib/postgres/mode";

export async function placeIndexFromPostgres(db: Queryer): Promise<PropertyPlaceIndex> {
  const { items } = await propertyPlaces(db);
  return {
    cities: items.map((c) => ({ city: c.name, count: c.total, byOffer: { ...c.byOffer } })),
  };
}

/** How long a Postgres city index is reused. */
export const PLACE_INDEX_TTL_MS = 5 * 60_000;

/** A loader held for `ttlMs`, shared by concurrent callers, not kept on failure. */
export function makePlaceIndex(
  load: () => Promise<PropertyPlaceIndex>, now: () => number = Date.now, ttlMs = PLACE_INDEX_TTL_MS,
): () => Promise<PropertyPlaceIndex> {
  let held: Promise<PropertyPlaceIndex> | undefined;
  let at = 0;
  return () => {
    if (!held || now() - at >= ttlMs) {
      at = now();
      held = load().catch((err: unknown) => { held = undefined; throw err; });
    }
    return held;
  };
}

/** The Postgres city index as the site serves it: read through `reader`, and held. */
export function heldPlaceIndex(
  reader: () => Promise<Queryer>, now: () => number = Date.now, ttlMs = PLACE_INDEX_TTL_MS,
): () => Promise<PropertyPlaceIndex> {
  return makePlaceIndex(async () => placeIndexFromPostgres(await reader()), now, ttlMs);
}

/** Which index a page gets: the held Postgres one in postgres mode, Firestore's otherwise. */
export function placeIndexFor(
  env: Record<string, string | undefined>,
  postgres: () => Promise<PropertyPlaceIndex>,
  firestore: () => Promise<PropertyPlaceIndex>,
): Promise<PropertyPlaceIndex> {
  return publicReadsFrom(env) === "postgres" ? postgres() : firestore();
}

