// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
import { propertyPins } from "../../../../backend/core/src/property-pins.ts";
import type { Queryer } from "../../../../backend/core/src/contractors.ts";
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

/** The map's pins, in the shape the map already reads. */
export async function pinsFromPostgres(db: Queryer, pl: Places): Promise<PropertyPin[]> {
  const { features } = await propertyPins(db);
  return Promise.all(features.map(async (f) => {
    const p = f.properties;
    const names = await pl.cardPlaceNames(p);
    const [lng, lat] = f.geometry.coordinates;
    return {
      id: p.slug ?? p.id,
      lat,
      lng,
      title: p.title,
      price: priceLabel(p),
      priceUnit: p.price !== null && p.price > 0 ? priceUnitLabel(p) : "",
      offer: cardOfferLabel({ offerType: p.offerType, offerGroup: GROUPS.find((g) => g === p.offerGroup) ?? null }) ?? "",
      type: typeLabel(p),
      city: names.city ?? "",
      district: names.district ?? "",
      thumb: p.coverImage ? safeImageUrl(p.coverImage) : "",
      offerGroup: p.offerGroup ?? "",
    };
  }));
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

/**
 * The Postgres pins as the site serves them: read through `reader`, and HELD. A map
 * request unheld is 500 pins and a cover lookup each — ~5,300 buffers — and a body
 * read cannot tell held from unheld, so the hold is chosen here, where a test reaches
 * it (`mokawlon-47`).
 */
export function heldPins(
  reader: () => Promise<Queryer>, pl: () => Places, ttlMs = PINS_TTL_MS, now: () => number = Date.now,
): () => Promise<PropertyPin[]> {
  return makeHeld(async () => pinsFromPostgres(await reader(), pl()), ttlMs, now);
}

/** Which pins the map gets: the held Postgres ones in postgres mode, Firestore's otherwise. */
export function pinsFor(
  env: Record<string, string | undefined>,
  postgres: () => Promise<PropertyPin[]>,
  firestore: () => Promise<PropertyPin[]>,
): Promise<PropertyPin[]> {
  return publicReadsFrom(env) === "postgres" ? postgres() : firestore();
}

