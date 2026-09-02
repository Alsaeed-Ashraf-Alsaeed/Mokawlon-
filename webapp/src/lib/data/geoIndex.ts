import "server-only";

/**
 * The city × trade index behind the location landing pages.
 *
 * Built from one `select("services","location")` query over the contractor
 * collection rather than a query per combination: Firestore has no group-by, and
 * 222 counting queries per build would cost more than reading every document
 * once with its two relevant fields.
 *
 * ## Why there is a floor
 *
 * 1,497 city/trade pairs have at least one contractor, but only 222 have three
 * or more. A page listing one result is a thin page — it competes with the
 * pages that deserve to rank, and search engines treat a directory full of them
 * as a directory of doorway pages. So combinations below {@link MIN_FOR_PAGE}
 * are reachable through the filtered directory but never given a URL of their
 * own.
 */
import { adminDb } from "@/lib/firebase/admin";

/** Below this, a combination is served by the filtered directory, not a page. */
export const MIN_FOR_PAGE = 3;

/** The "all cities" sentinel that heads `AllCities.cities`. It is a filter
 *  value, not a place — 439 contractor accounts carry it as their location. */
export const ALL_CITIES_SENTINEL = "الكل";

export interface GeoIndex {
  /** city -> contractor count, descending. */
  cities: Array<{ city: string; count: number }>;
  /** `city||trade` -> contractor count, for pairs at or above the floor. */
  pairs: Array<{ city: string; trade: string; count: number }>;
}

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

let cached: GeoIndex | null = null;

export async function geoIndex(): Promise<GeoIndex> {
  if (cached) return cached;
  if (!configured()) return { cities: [], pairs: [] };

  const snap = await adminDb()
    .collection("users")
    .where("wasCustomer", "==", false)
    .select("services", "location")
    .get();

  const cityCount = new Map<string, number>();
  const pairCount = new Map<string, number>();

  for (const doc of snap.docs) {
    const data = doc.data() as { services?: unknown; location?: unknown };
    const city = typeof data.location === "string" ? data.location.trim() : "";
    if (!city || city === ALL_CITIES_SENTINEL) continue;

    cityCount.set(city, (cityCount.get(city) ?? 0) + 1);

    const services = Array.isArray(data.services) ? data.services : [];
    // A contractor can list the same trade twice; count them once per pair.
    const seen = new Set<string>();
    for (const raw of services) {
      if (typeof raw !== "string") continue;
      const trade = raw.trim();
      if (!trade || seen.has(trade)) continue;
      seen.add(trade);
      const key = `${city}||${trade}`;
      pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
    }
  }

  cached = {
    cities: [...cityCount.entries()]
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => b.count - a.count),
    pairs: [...pairCount.entries()]
      .filter(([, count]) => count >= MIN_FOR_PAGE)
      .map(([key, count]) => {
        const [city, trade] = key.split("||");
        return { city, trade, count };
      })
      .sort((a, b) => b.count - a.count),
  };
  return cached;
}

/** Trades worth a page in this city, most populous first. */
export async function tradesInCity(
  city: string,
): Promise<Array<{ trade: string; count: number }>> {
  const { pairs } = await geoIndex();
  return pairs
    .filter((p) => p.city === city)
    .map(({ trade, count }) => ({ trade, count }));
}

export async function cityCount(city: string): Promise<number> {
  const { cities } = await geoIndex();
  return cities.find((c) => c.city === city)?.count ?? 0;
}

/**
 * Cities whose name is a different spelling of the same place.
 *
 * `AllCities.cities` is append-only and carries both `جده` and `جدة`, with 83
 * and 38 contractors filed under them respectively. Neither can be removed
 * without orphaning those accounts, so the pages cross-link instead: a visitor
 * who lands on one spelling can still reach the other 38 contractors.
 *
 * Keyed both ways so a lookup works from either spelling.
 */
export const SPELLING_VARIANTS: Record<string, string> = {
  "جده": "جدة",
  "جدة": "جده",
};
