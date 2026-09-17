// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Which places hold enough listings to deserve a page of their own.
 *
 * The contractor directory has 292 landing pages — a page per city and per
 * city×trade — while the property board, which is the platform's lead product,
 * had five URLs and not one of them named a city. «عقارات للبيع في الرياض» is
 * the highest-volume query this site could answer and there was nothing for it
 * to land on. This index is what decides which cities get one.
 *
 * Counted per offer group, not just per city, because «للبيع في جدة» and
 * «للإيجار في جدة» are different searches and a city may deserve a page for one
 * and not the other. A page listing nothing is worse than no page: it is a
 * thin result competing with the board that does have the listings.
 *
 * The shape mirrors `geoIndex` deliberately — same TTL, same two cache layers,
 * same refusal to cache an empty sweep — because it has the same failure modes
 * and the reasons are written out there.
 */
import { adminDb } from "@/lib/firebase/admin";
import { canonicalCity } from "@/lib/cities";
import type { OfferGroup } from "@/lib/models/property";
import { cachedListing } from "./cached";
import { publicReader } from "@/lib/postgres/reader";
import { heldPlaceIndex, placeIndexFor } from "./propertyPlacesPostgres";

/** Below this a city is served by the board's own filter, not by a page. */
export const MIN_FOR_PAGE = 3;

export interface PlaceCount {
  city: string;
  count: number;
  /** Per offer group, so a page is only built for a group that has listings. */
  byOffer: Record<OfferGroup, number>;
}

export interface PropertyPlaceIndex {
  cities: PlaceCount[];
}

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);
const TTL_MS = 3_600_000;

/** As in `geoIndex`: `select()` trims the payload, not the bill. */
const MAX_SCAN = 5000;

let cached: { at: number; value: PropertyPlaceIndex } | null = null;

class EmptyIndex extends Error {}

const OFFERS: OfferGroup[] = ["sale", "rent", "wanted", "other"];

async function buildIndex(): Promise<PropertyPlaceIndex> {
  const snap = await adminDb()
    .collection("properties")
    .where("status", "==", "approved")
    .select("city", "offerGroup")
    .limit(MAX_SCAN)
    .get();

  const tally = new Map<string, PlaceCount>();
  for (const doc of snap.docs) {
    // The city as filed, folded onto its canonical spelling — جده and جدة are
    // one place and must not be two pages competing for the same query.
    const city = canonicalCity(doc.get("city"));
    if (!city) continue;
    const offer = (doc.get("offerGroup") as OfferGroup) ?? "sale";
    if (!OFFERS.includes(offer)) continue;

    const row = tally.get(city) ?? {
      city,
      count: 0,
      byOffer: { sale: 0, rent: 0, wanted: 0, other: 0 },
    };
    row.count += 1;
    row.byOffer[offer] += 1;
    tally.set(city, row);
  }

  return {
    cities: [...tally.values()].sort((a, b) => b.count - a.count),
  };
}

const sharedIndex = cachedListing<Record<string, never>, PropertyPlaceIndex>(
  "propertyPlaceIndex",
  async () => {
    const value = await buildIndex();
    if (value.cities.length === 0) throw new EmptyIndex();
    return value;
  },
  TTL_MS / 1000,
);

// Postgres: one GROUP BY over the live board, held a few minutes per process. Which
// database answers, and that the Postgres answer is the HELD one, is decided in
// `propertyPlacesPostgres.ts`, where a test reaches it (`mokawlon-47`: reverting this
// line to an unheld read passed every test while the choice lived here).
const postgresIndex = heldPlaceIndex(publicReader);

export function propertyPlaceIndex(): Promise<PropertyPlaceIndex> {
  return placeIndexFor(process.env, postgresIndex, firestoreIndex);
}

async function firestoreIndex(): Promise<PropertyPlaceIndex> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (!configured()) return { cities: [] };
  let value: PropertyPlaceIndex;
  try {
    value = await sharedIndex();
  } catch (err) {
    if (err instanceof EmptyIndex) return { cities: [] };
    console.error("propertyPlaceIndex failed", err);
    return { cities: [] };
  }
  cached = { at: Date.now(), value };
  return value;
}

/** One city's counts, or null when it holds nothing. */
export async function placeCount(city: string): Promise<PlaceCount | null> {
  const canonical = canonicalCity(city);
  if (!canonical) return null;
  const { cities } = await propertyPlaceIndex();
  return cities.find((c) => c.city === canonical) ?? null;
}
