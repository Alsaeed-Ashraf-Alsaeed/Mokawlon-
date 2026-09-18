// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
 * 1,497 city/trade pairs have at least one contractor, but far fewer have two
 * or more. A page listing one result is a thin page — it competes with the
 * pages that deserve to rank, and search engines treat a directory full of them
 * as a directory of doorway pages. So combinations below {@link MIN_FOR_PAGE}
 * are reachable through the filtered directory but never given a URL of their
 * own.
 */
import { adminDb } from "@/lib/firebase/admin";
import { ALL_CITIES_SENTINEL, canonicalCity } from "@/lib/cities";
import { TRADES } from "@/lib/generated/services";
import { cachedListing } from "./cached";
import { publicReader } from "@/lib/postgres/reader";
import { geoIndexFor, heldGeoIndex, MIN_FOR_PAGE, type GeoIndex } from "./contractorGeoPostgres";

const KNOWN_TRADES = new Set(TRADES.map((t) => t.label));

/** Below this, a combination is served by the filtered directory, not a page. Core's C6
 *  owns the number (8b-ii), so the two databases cannot build different page sets. */
export { MIN_FOR_PAGE, type GeoIndex };

export { ALL_CITIES_SENTINEL };

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

/**
 * How long one process may reuse its snapshot.
 *
 * Matched to the `revalidate` on the pages this feeds. Without a TTL the cache
 * was permanent: a module-level variable, set on the first call and never
 * cleared, so the hourly revalidate on `/contractors/[city]` re-rendered a page
 * from a snapshot that could be days old. New cities never appeared, counts
 * never moved, and two instances holding different snapshots showed two
 * different numbers for the same city.
 */
const TTL_MS = 3_600_000;

/**
 * Hard ceiling on the sweep. `select()` trims the payload, not the bill —
 * Firestore charges one read per document matched — and this was the only
 * unbounded query in the data layer. 5,000 is twice today's directory.
 */
const MAX_SCAN = 5000;

let cached: { at: number; value: GeoIndex } | null = null;

/**
 * Two cache layers, and both are needed.
 *
 * The module-level `cached` above is per Node process: on Vercel that is per
 * lambda instance, thrown away on scale-to-zero, and never shared — so every
 * cold instance rendering any of ~1,600 ISR pages paid the full sweep. The
 * `unstable_cache` layer is the one shared across instances, keyed on nothing
 * because the index takes no input. The in-process copy stays as the fast
 * path in front of it.
 *
 * An empty index is returned but never cached by either layer: it means the
 * query came back with nothing — a transient failure, or credentials that were
 * not ready — and pinning that for an hour would 404 every city page until the
 * window passed. The thrown sentinel is what keeps `unstable_cache` from
 * storing it; the caller turns it back into an empty result.
 */
class EmptyIndex extends Error {}

const sharedGeoIndex = cachedListing<Record<string, never>, GeoIndex>(
  "geoIndex",
  async () => {
    const value = await buildGeoIndex();
    if (value.cities.length === 0) throw new EmptyIndex();
    return value;
  },
  TTL_MS / 1000,
);

// Built once per process, so the hold is shared by every page that asks — the choice lives
// in `contractorGeoPostgres.ts`, where a test reaches it.
const postgresGeoIndex = heldGeoIndex(publicReader);

/** The index from the database public pages read (8b-ii). */
export function geoIndex(): Promise<GeoIndex> {
  return geoIndexFor(process.env, postgresGeoIndex, firestoreGeoIndex);
}

async function firestoreGeoIndex(): Promise<GeoIndex> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (!configured()) return { cities: [], pairs: [] };

  let value: GeoIndex;
  try {
    value = await sharedGeoIndex();
  } catch (err) {
    if (err instanceof EmptyIndex) return { cities: [], pairs: [] };
    throw err;
  }
  cached = { at: Date.now(), value };
  return value;
}

async function buildGeoIndex(): Promise<GeoIndex> {
  const snap = await adminDb()
    .collection("users")
    .where("wasCustomer", "==", false)
    .select("services", "location")
    .limit(MAX_SCAN)
    .get();

  const cityCount = new Map<string, number>();
  const pairCount = new Map<string, number>();

  for (const doc of snap.docs) {
    const data = doc.data() as { services?: unknown; location?: unknown };
    // Folded to the canonical spelling before counting. 192 accounts are filed
    // under `جده` and 95 under `جدة`; counting them separately builds two city
    // pages each showing a third of the inventory.
    const city =
      typeof data.location === "string" ? canonicalCity(data.location) : "";
    if (!city || city === ALL_CITIES_SENTINEL) continue;

    cityCount.set(city, (cityCount.get(city) ?? 0) + 1);

    const services = Array.isArray(data.services) ? data.services : [];
    // A contractor can list the same trade twice; count them once per pair.
    const seen = new Set<string>();
    for (const raw of services) {
      if (typeof raw !== "string") continue;
      const trade = raw.trim();
      // Taxonomy trades only. `services` also carries freetext — one account
      // stores its entire company bio and phone number as a "service" — and a
      // pair page per typo is at best a doorway page and at worst a build
      // failure, when the string is long enough to blow the path limit of the
      // filesystem the prerender writes to. The directory's filter can still
      // find freetext; the landing-page mesh is for the taxonomy.
      if (!trade || seen.has(trade) || !KNOWN_TRADES.has(trade)) continue;
      seen.add(trade);
      const key = `${city}||${trade}`;
      pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
    }
  }

  const value: GeoIndex = {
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

  return value;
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
