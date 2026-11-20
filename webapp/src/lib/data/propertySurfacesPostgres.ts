// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The last public property surfaces, from Postgres (5f): the home strip (core G2), the
 * map's pins (core G3) and the sitemap's addresses (core `propertySitemap`). Kept apart
 * from the Firestore modules so it can be tested without them.
 *
 * Every address is the SLUG. A pin's `id` is what the map links to and keys its markers
 * by, so on Postgres it is the slug too: a pin linking to a uuid or a Firestore id
 * would work, and every click would be a redirect.
 */
import { propertyStrip, propertySitemap } from "../../../../backend/core/src/property-related.ts";
import { propertyPins, type PinQuery } from "../../../../backend/core/src/property-pins.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
import { boardFilters, boardOptions, pinsKey, type BoardFilters } from "@/lib/models/boardFilters";
import { boardQueryFor, specCatalogueFor } from "./propertyCardsPostgres";
import type { Catalogue } from "../../../../backend/core/src/spec-filter.ts";
import { cardOfferLabel, priceLabel, priceUnitLabel, typeLabel } from "@/lib/models/property";
import { cardFromCore, type PropertyCardView } from "@/lib/models/propertyCard";
import { safeImageUrl } from "@/lib/safe";
import type { Places } from "./placeCatalogue";
import { publicReadsFrom } from "@/lib/postgres/mode";
import { makeHeld } from "./held";
import type { PropertyPin } from "./propertyPins";

const GROUPS = ["sale", "rent", "wanted", "other"] as const;

/** The home strip's cards. */
export async function stripFromPostgres(db: Queryer, pl: Places, limit: number): Promise<PropertyCardView[]> {
  const items = await propertyStrip(db, limit);
  return Promise.all(items.map(async (c) => cardFromCore(c, await pl.cardPlaceNames(c))));
}

/** The map's pins and whether the cap was reached, so the sheet can say «من أول N» instead of implying all. */
export interface PinsPage {
  pins: PropertyPin[];
  truncated: boolean;
}

/**
 * The board's filters as core's G3 query (3eb0ef22: the map's «الفلاتر» «does the exact same as the listings
 * properties»): the same translation the board's G1 read makes in `propertyCardsPostgres.ts` — the place through
 * `boardPlaceFilter`, a type key as `type` and a group as `types`, the window as that day's Riyadh midnight, the six
 * ranges — and core renders them with the same `boardFilterWhere`. The order is no part of it: the map orders its own
 * list. `null` is a place the catalogue does not know: no pins, and no query.
 */
export async function pinQueryFor(pl: Places, f: BoardFilters, cat: Catalogue | null = null): Promise<PinQuery | null> {
  const q = await boardQueryFor(pl, boardOptions(f), cat);
  if (q === null) return null;
  const { sort: _sort, limit: _limit, cursor: _cursor, ...filters } = q;
  return filters;
}

/** The map's pins for the board's filters, in the shape the map already reads. */
export async function pinsFromPostgres(
  db: Queryer, pl: Places, filters: BoardFilters = boardFilters(),
): Promise<PinsPage> {
  const q = await pinQueryFor(pl, filters, await specCatalogueFor(db, boardOptions(filters)));
  if (q === null) return { pins: [], truncated: false };
  const { features, truncated } = await propertyPins(db, q);
  const pins = await Promise.all(features.map(async (f) => {
    const p = f.properties;
    const names = await pl.cardPlaceNames(p);
    const [lng, lat] = f.geometry.coordinates;
    return {
      id: p.slug ?? p.id,
      lat,
      lng,
      title: p.title,
      price: priceLabel(p),
      amount: p.price !== null && p.price > 0 ? p.price : null,
      priceUnit: p.price !== null && p.price > 0 ? priceUnitLabel(p) : "",
      offer: cardOfferLabel({ offerType: p.offerType, offerGroup: GROUPS.find((g) => g === p.offerGroup) ?? null }) ?? "",
      type: typeLabel(p),
      city: names.city ?? "",
      district: names.district ?? "",
      thumb: p.coverImage ? safeImageUrl(p.coverImage) : "",
      offerGroup: p.offerGroup ?? "",
    };
  }));
  return { pins, truncated };
}

/** The sitemap's property paths and their last change. */
export async function sitemapFromPostgres(db: Queryer): Promise<{ path: string; lastModified: string }[]> {
  return (await propertySitemap(db)).map((e) => ({
    path: `/properties/${encodeURIComponent(e.slug)}`,
    lastModified: e.updatedAt,
  }));
}

/** How long a process reuses the Postgres pins: as long as the Firestore pins are cached. */
export const PINS_TTL_MS = 300_000;

/** How many filter sets a process holds pins for at once; the least recently asked is let go past it. */
export const PINS_HELD_SETS = 24;

/**
 * The Postgres pins as the site serves them: read through `reader`, and HELD — under the board's filters, the order
 * aside (`pinsKey`), as the app's cubit holds its pins: a filter changed is a new read, the same filters again within
 * the window are none, and an answer is never served for filters it was not read for. A map request unheld is 500 pins
 * and a cover lookup each — ~5,300 buffers — and a body read cannot tell held from unheld, so the hold is chosen here,
 * where a test reaches it (`mokawlon-47`). At most [PINS_HELD_SETS] sets are kept.
 */
export function heldPins(
  reader: () => Promise<Queryer>, pl: () => Places, ttlMs = PINS_TTL_MS, now: () => number = Date.now,
  sets = PINS_HELD_SETS,
): (f: BoardFilters) => Promise<PinsPage> {
  const held = new Map<string, () => Promise<PinsPage>>();
  return (f) => {
    const key = pinsKey(f);
    let get = held.get(key);
    if (get) {
      held.delete(key);
    } else {
      get = makeHeld(async () => pinsFromPostgres(await reader(), pl(), f), ttlMs, now);
      if (held.size >= sets) held.delete(held.keys().next().value as string);
    }
    // Last asked, last in: the first key is always the one asked longest ago.
    held.set(key, get);
    return get();
  };
}

/** Which pins the map gets: the held Postgres ones in postgres mode, Firestore's otherwise. */
export function pinsFor(
  env: Record<string, string | undefined>,
  postgres: (f: BoardFilters) => Promise<PinsPage>,
  firestore: (f: BoardFilters) => Promise<PinsPage>,
  f: BoardFilters,
): Promise<PinsPage> {
  return publicReadsFrom(env) === "postgres" ? postgres(f) : firestore(f);
}

