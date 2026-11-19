// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Reads for سوق المواد والمعدات.
 *
 * Fifteen composite indexes serve every query below, and the arithmetic that
 * holds it there is worth stating because adding one filter can double it:
 *
 *   2 (place or not) x 2 (category or not) x 3 (orders) + 3 maintenance = 15
 *
 * `status` and `offerGroup` are in EVERY query — the offer group is a tab that
 * changes the page, not a filter on it — so they are a prefix on all twelve
 * and multiply nothing. A third optional server-side filter would make it 24.
 * That is why condition, brand, delivery and the quantity window refine each
 * fetched page instead, exactly as area and rooms do on the property board.
 *
 * Adding a filter means adding an index first.
 */
import { adminDb } from "@/lib/firebase/admin";
import { asNum, asString } from "@/lib/models/parse";
import { ALL_CITIES_SENTINEL, canonicalCity, placeFilterTag } from "@/lib/cities";
import { PAGE_SIZE as BOARD_PAGE_SIZE, categoryKeys as boardCategoryKeys } from "@/lib/models/marketplaceBoard";
import {
  type Listing,
  type ListingCondition,
  type ListingOfferGroup,
  isLive,
  listingFromJson,
} from "@/lib/models/listing";
import { cachedListing } from "./cached";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

const col = () => adminDb().collection("listings");

export const PAGE_SIZE = BOARD_PAGE_SIZE;

/** The board's orders — core's SORTS (H1). `oldest` (96270aa8, «الأقدم أولًا») is Postgres's: on Firestore it reads
 *  as `newest` (see `listListings`). */
export type ListingSort = "newest" | "oldest" | "priceAsc" | "priceDesc";

export interface ListingsOptions {
  offerGroup?: ListingOfferGroup;
  /** A city, a region, or a catalogue GROUP key — see `categoryKeys`. */
  place?: string;
  /** A district of `place`, narrowing it one more rung. Written into the same
   *  `placeTags` array as a `d:city:district` tag, so it costs the same one
   *  `array-contains` the city costs and needs no new index. Ignored when it is
   *  not a listed district of `place` — a hand-edited URL must not produce a
   *  filter the picker could never have set. */
  district?: string;
  category?: string;
  condition?: ListingCondition;
  brand?: string;
  deliveryOnly?: boolean;
  qtyMin?: number | null;
  priceMin?: number | null;
  priceMax?: number | null;
  postedAfter?: string | null;
  sort?: ListingSort;
  cursor?: string | null;
  limit?: number;
}

export interface ListingsPage {
  listings: Listing[];
  nextCursor: string | null;
  exhausted: boolean;
}

const fromDoc = (d: FirebaseFirestore.QueryDocumentSnapshot): Listing =>
  listingFromJson(d.data() as Record<string, unknown>, d.id);

/**
 * The catalogue keys a `category` filter means.
 *
 * The value may be one leaf key or a whole group. Only the leaf is stored on a
 * document — storing the group too would add a second indexed axis and double
 * the index family — so a group filter expands to an `in` over its leaves,
 * the way `typeKeys()` does for properties.
 *
 * Sliced at ten rather than Firestore's thirty. An `in` combined with an
 * `array-contains` runs one query per value, and a materials group has more
 * leaves than a property group does; ten is the point where the latency stops
 * being worth the completeness.
 */
function categoryKeys(value: string | undefined): string[] {
  return boardCategoryKeys(value).slice(0, 10);
}

export async function listListings(
  opts: ListingsOptions = {},
): Promise<ListingsPage> {
  const {
    offerGroup = "sale",
    place,
    district,
    category,
    condition,
    brand,
    deliveryOnly = false,
    qtyMin = null,
    priceMin = null,
    priceMax = null,
    postedAfter = null,
    sort = "newest",
    cursor,
    limit = PAGE_SIZE,
  } = opts;

  if (!configured()) {
    return { listings: [], nextCursor: null, exhausted: true };
  }

  // The two price orders, by name: `oldest` is a date order Firestore's indexes do not serve, read as `newest` here.
  const byPrice = sort === "priceAsc" || sort === "priceDesc";

  let q = col()
    .where("status", "==", "approved")
    .where("offerGroup", "==", offerGroup);

  const narrowed = canonicalCity(place);
  if (narrowed && narrowed !== ALL_CITIES_SENTINEL) {
    // One tag, never two: `array-contains` takes a single value, and narrowing
    // is the whole point — a district filter that also matched its city would
    // be a city filter with extra steps.
    q = q.where("placeTags", "array-contains", placeFilterTag(narrowed, district));
  }

  const keys = categoryKeys(category);
  if (keys.length === 1) q = q.where("category", "==", keys[0]);
  else if (keys.length > 1) q = q.where("category", "in", keys);

  let query: FirebaseFirestore.Query;
  if (byPrice) {
    // «السعر عند الطلب» is stored as 0 and would lead an ascending order; a
    // floor of 1 keeps it out unless a window from zero was asked for.
    q = q.where("price", ">=", priceMin ?? 1);
    if (priceMax !== null) q = q.where("price", "<=", priceMax);
    query = q.orderBy("price", sort === "priceDesc" ? "desc" : "asc");
  } else {
    // A range on the already-ordered field is free. Under a price order it
    // cannot coexist with the price range, so it is dropped there.
    if (postedAfter) q = q.where("date", ">=", postedAfter);
    query = q.orderBy("date", "desc");
  }

  query = query.limit(limit * 2);
  if (cursor) {
    // The cursor is a value on the ordered field. Under a price order that is
    // a number, and Firestore orders across types — a string cursor would
    // land past every number and restart the list.
    if (byPrice) {
      const n = Number(cursor);
      if (Number.isFinite(n)) query = query.startAfter(n);
    } else {
      query = query.startAfter(cursor);
    }
  }

  const snap = await query.get();
  const rows = snap.docs.map(fromDoc);

  /** The refinements that do not earn an index. */
  const matches = (l: Listing): boolean => {
    if (!byPrice) {
      if (priceMin !== null && (l.price <= 0 || l.price < priceMin)) return false;
      if (priceMax !== null && (l.price <= 0 || l.price > priceMax)) return false;
    }
    if (condition && l.condition !== condition) return false;
    if (qtyMin !== null && l.quantity < qtyMin) return false;
    if (deliveryOnly && !l.deliveryAvailable) return false;
    if (brand) {
      const wanted = brand.trim();
      if (wanted && !l.brand.includes(wanted)) return false;
    }
    return true;
  };

  const liveRows = rows.filter((l) => isLive(l) && matches(l));
  const live = liveRows.slice(0, limit);
  const exhausted = snap.docs.length < limit * 2;

  // The cursor is the LAST ROW SHOWN when the page filled, not the last row
  // scanned. Scanning `limit * 2` and showing `limit` means the two differ by
  // up to a page, and cursoring on the scanned one skips every live row in
  // between — permanently, on every board with more live rows than it shows.
  // Only when the page did not fill is the last scanned document the right
  // place to resume, because everything after the last shown row was already
  // examined and found not live.
  const filled = liveRows.length > limit;
  const cursorOf = (
    l: Listing | undefined,
    d: FirebaseFirestore.DocumentSnapshot | undefined,
  ): string =>
    byPrice
      ? l
        ? String(l.price)
        : d
          ? String(asNum(d.get("price")))
          : ""
      : l
        ? l.date
        : asString(d?.get("date"));

  const nextCursor =
    exhausted && !filled
      ? null
      : (filled
          ? cursorOf(live.at(-1), undefined)
          : cursorOf(undefined, snap.docs.at(-1))) || null;

  return { listings: live, nextCursor, exhausted: exhausted && !filled };
}

export async function getListing(id: string): Promise<Listing | null> {
  if (!configured() || !id) return null;
  const doc = await col().doc(id).get();
  return doc.exists ? listingFromJson(doc.data() as Record<string, unknown>, doc.id) : null;
}

/**
 * A listing by the URL the old marketplace used.
 *
 * `/marketplace/{sellerPhone}__{date}` is 624 live links and every saved-item
 * id. Resolved through `legacySlug`, which is an automatic single-field index
 * and costs no composite. The caller issues a 301 to the new id so the link
 * equity consolidates rather than splitting between two URLs.
 */
export async function getListingByLegacySlug(
  slug: string,
): Promise<Listing | null> {
  if (!configured() || !slug.includes("__")) return null;
  const snap = await col().where("legacySlug", "==", slug).limit(1).get();
  const doc = snap.docs[0];
  return doc ? listingFromJson(doc.data() as Record<string, unknown>, doc.id) : null;
}

/** The newest live listings, for the home strip. */
export async function liveListings(limit = 6): Promise<Listing[]> {
  const { listings } = await listListings({ limit });
  return listings;
}

/** One seller's own listings, every status, newest first. */
export async function myListings(phone: string): Promise<Listing[]> {
  if (!configured() || !phone) return [];
  const snap = await col()
    .where("ownerPhone", "==", phone)
    .orderBy("date", "desc")
    .limit(60)
    .get();
  return snap.docs.map(fromDoc);
}

/** The review queue. */
export async function listingsByStatus(
  status: "pending" | "approved" | "rejected",
  limit = 100,
): Promise<Listing[]> {
  if (!configured()) return [];
  const snap = await col()
    .where("status", "==", status)
    .orderBy("date", "desc")
    .limit(limit)
    .get();
  return snap.docs.map(fromDoc);
}

export async function pendingListingCount(): Promise<number> {
  if (!configured()) return 0;
  const snap = await col().where("status", "==", "pending").count().get();
  return snap.data().count;
}

/** Every live listing's id, for the sitemap. */
export async function allLiveListingKeys(
  max = 5000,
): Promise<{ id: string; date: string }[]> {
  if (!configured()) return [];
  const snap = await col()
    .where("status", "==", "approved")
    .orderBy("date", "desc")
    .limit(max)
    .select("date")
    .get();
  return snap.docs.map((d) => ({ id: d.id, date: asString(d.get("date")) }));
}

export async function listingsCount(): Promise<number> {
  if (!configured()) return 0;
  const snap = await col().where("status", "==", "approved").count().get();
  return snap.data().count;
}

/** The cached public board — the read is the cost, the render is cheap. */
export const listListingsCached = cachedListing<ListingsOptions, ListingsPage>(
  "listListings",
  listListings,
  900,
);

export const liveListingsCached = cachedListing<
  { limit?: number },
  Listing[]
>("liveListings", ({ limit }) => liveListings(limit ?? 6), 900);
