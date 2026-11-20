// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Property listings — the site half of قسم العقارات.
 *
 * `allow read: if true`, like every browsing surface: guests are the
 * audience. What is not open is *showing* an unfit document — `isLive`
 * (status, pause switch, deal, run, REGA licence clock) is applied in this
 * file, so a pending or lapsed listing cannot reach a public surface by
 * someone forgetting the filter.
 *
 * ## The query shape, mirrored from the app
 *
 * `status` always, `offerGroup` always (the board's primary tab), then
 * optionally a place and a type. The place is one `array-contains` over
 * `placeTags` (the listing's city plus its region), which is what lets
 * filtering عسير reach a listing filed under أبها — the `whereIn` region
 * expansion the rest of the site uses would collide with the type `in` and
 * blow Firestore's 30-combination ceiling. The type is one key or a whole
 * group's keys via `in` (≤13). Price/area ranges and free text are narrowed
 * AFTER the fetch, inside the page the cursor walked. Six composite indexes
 * serve every query below; adding a filter means adding an index first.
 */
import { adminDb } from "@/lib/firebase/admin";
import { isModerator } from "@/lib/auth/moderators";
import { currentSession } from "@/lib/auth/server";
import {
  isLive,
  meetsRoomFilter,
  propertyFromJson,
  type Property,
  type OfferGroup,
  type PropertyStatus,
} from "@/lib/models/property";
import { typeSpec, PROPERTY_TYPES } from "@/lib/generated/propertySchema";
import { meetsTypeSpecs } from "@/lib/models/typeFilters";
import { asNum, asString } from "@/lib/models/parse";
import { ALL_CITIES_SENTINEL, canonicalCity, placeFilterTag } from "@/lib/cities";
import { cachedListing } from "./cached";
import { PAGE_SIZE, typeKeys } from "@/lib/models/propertyBoard";
export { PAGE_SIZE, typeKeys };

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);


/** The admin queue's page — capped, and the page SAYS so when it truncates
 *  rather than silently eating the backlog. */
export const QUEUE_LIMIT = 100;

const col = () => adminDb().collection("properties");

const fromDoc = (d: FirebaseFirestore.DocumentSnapshot): Property =>
  propertyFromJson(d.data() as Record<string, unknown>, d.id);

/**
 * The home strip: newest live listings across every offer. Over-fetches for
 * the liveness filter exactly as `liveAds` does — expiry and the licence
 * clock cannot share a range slot with the `date` ordering.
 */
export async function liveProperties(limit = 6): Promise<Property[]> {
  if (!configured()) return [];
  const snap = await col()
    .where("status", "==", "approved")
    .orderBy("date", "desc")
    .limit(limit * 3)
    .get();
  return snap.docs.map(fromDoc).filter((p) => isLive(p)).slice(0, limit);
}

export async function getProperty(id: string): Promise<Property | null> {
  if (!configured() || !id) return null;
  const doc = await col().doc(id).get();
  if (!doc.exists) return null;
  return fromDoc(doc);
}

/** The board's orders — core's SORTS (G1). `oldest` (c6a5d5b2, «الأقدم أولًا») is Postgres's: Firestore has no
 *  ascending date index, so on Firestore it reads as `newest` (see `listProperties`). */
export type PropertySort = "newest" | "oldest" | "priceAsc" | "priceDesc";

export interface PropertiesOptions {
  offerGroup?: OfferGroup;
  /** A city or a region — `placeTags` answers both. */
  place?: string;
  /** A district of `place`, narrowing it one more rung. Written into the same
   *  `placeTags` array as a `d:city:district` tag, so it costs the same one
   *  `array-contains` the city costs and needs no new index. Ignored when it is
   *  not a listed district of `place` — a hand-edited URL must not produce a
   *  filter the picker could never have set. */
  district?: string;
  /** A catalogue type key, or a `PropertyGroup` key for a whole group. */
  type?: string;
  /** Only listings posted at or after this `date` string — see `lib/since.ts`.
   *  A range on the field already ordered by, so it needs no new index. It is
   *  ignored under a price order, where `price` owns the one range slot. */
  postedAfter?: string | null;
  /**
   * The order. `newest` is the date order every index was built for. The two
   * price orders ride the four `…+price` composites in
   * `firestore.indexes.json`; under them the price window below is a real
   * `where` on the ordered field, and the cursor is the last price shown.
   */
  sort?: PropertySort;
  /** The price window. Server-side under a price order; under the date order
   *  it is applied to each fetched page, exactly as liveness is. */
  priceMin?: number | null;
  priceMax?: number | null;
  /** Refinements Firestore cannot index cheaply — a range on `area` or `specs.*`
   *  would each need their own composite family. Applied to each fetched page
   *  after the read, as the app does for the same fields. */
  areaMin?: number | null;
  areaMax?: number | null;
  rooms?: number | null;
  baths?: number | null;
  /** The ONE type's own filters (the app's 9008b09c4), only beside one type: the floors count, and the rest as the
   *  `spec` JSON G1 takes (`specsQuery`, typeFilters.ts). Postgres asks core; here they narrow each fetched page after
   *  the read, as the area and the counts above do. */
  floors?: number | null;
  spec?: string | null;
  cursor?: string | null;
  limit?: number;
}

export interface PropertiesPage {
  properties: Property[];
  nextCursor: string | null;
  exhausted: boolean;
}


/**
 * The public board. The cursor is the last row's `date` string — the field
 * the query orders by — so it survives a round-trip through a URL, exactly
 * like the requests board's.
 */
export async function listProperties(
  opts: PropertiesOptions = {},
): Promise<PropertiesPage> {
  const {
    offerGroup = "sale",
    place,
    district,
    type,
    postedAfter = null,
    sort = "newest",
    priceMin = null,
    priceMax = null,
    areaMin = null,
    areaMax = null,
    rooms = null,
    baths = null,
    floors = null,
    spec = null,
    cursor,
    limit = PAGE_SIZE,
  } = opts;
  const own = typeKeys(type).length === 1 ? specsOf(spec, floors) : null;
  // The two price orders, by name: `oldest` is a date order, and Firestore's indexes serve the date descending only,
  // so it reads as `newest` here (phase 2 does not extend the Firebase side; Postgres serves it).
  const byPrice = sort === "priceAsc" || sort === "priceDesc";
  if (!configured()) {
    return { properties: [], nextCursor: null, exhausted: true };
  }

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
  const keys = typeKeys(type);
  if (keys.length === 1) q = q.where("propertyType", "==", keys[0]);
  else if (keys.length > 1) q = q.where("propertyType", "in", keys.slice(0, 30));

  let query: FirebaseFirestore.Query;
  if (byPrice) {
    // «على السوم» listings store price 0 and would lead an ascending order;
    // a floor of 1 keeps them out unless a window from zero was asked for.
    q = q.where("price", ">=", priceMin ?? 1);
    if (priceMax !== null) q = q.where("price", "<=", priceMax);
    query = q.orderBy("price", sort === "priceDesc" ? "desc" : "asc");
  } else {
    if (postedAfter) q = q.where("date", ">=", postedAfter);
    query = q.orderBy("date", "desc");
  }
  query = query.limit(limit * 2);
  if (cursor) {
    // The cursor is a value on the ordered field. Under a price order that is
    // a number, and Firestore orders across types — a string cursor would
    // land past every number and restart the list. A cursor that does not
    // parse is dropped rather than passed through.
    if (byPrice) {
      const n = Number(cursor);
      if (Number.isFinite(n)) query = query.startAfter(n);
    } else {
      query = query.startAfter(cursor);
    }
  }

  const snap = await query.get();
  const rows = snap.docs.map(fromDoc);
  const inWindow = (p: Property): boolean => {
    if (!byPrice) {
      if (priceMin !== null && (p.price <= 0 || p.price < priceMin)) return false;
      if (priceMax !== null && (p.price <= 0 || p.price > priceMax)) return false;
    }
    if (areaMin !== null && p.area < areaMin) return false;
    if (areaMax !== null && (p.area <= 0 || p.area > areaMax)) return false;
    if (own && !meetsTypeSpecs(p.specs, own)) return false;
    return meetsRoomFilter(p, rooms, baths);
  };
  const liveRows = rows.filter((p) => isLive(p) && inWindow(p));
  const live = liveRows.slice(0, limit);
  const exhausted = snap.docs.length < limit * 2;

  // The cursor is the LAST ROW SHOWN when the page filled, not the last row
  // scanned. Scanning `limit * 2` and showing `limit` means the two can
  // differ by up to a page — and cursoring on the scanned one skipped every
  // live listing in between, permanently, on every board that had more live
  // rows than it showed. Only when the page did not fill is the last scanned
  // document the right place to resume from, because everything after the
  // last shown row was already examined and found not live.
  const filled = liveRows.length > limit;
  const cursorOf = (p: Property | undefined, d: FirebaseFirestore.DocumentSnapshot | undefined) =>
    byPrice
      ? (p ? String(p.price) : d ? String(asNum(d.get("price"))) : "")
      : (p ? p.date : asString(d?.get("date")));
  const nextCursor = exhausted && !filled
    ? null
    : (filled ? cursorOf(live.at(-1), undefined) : cursorOf(undefined, snap.docs.at(-1))) ||
      null;
  return { properties: live, nextCursor, exhausted: exhausted && !filled };
}

/** The type's own filters [listProperties] narrows a page by: the `spec` the board wrote, and the floors beside it. */
function specsOf(spec: string | null, floors: number | null): Record<string, unknown> | null {
  let parsed: unknown = {};
  try {
    parsed = spec ? JSON.parse(spec) : {};
  } catch {
    parsed = {};
  }
  const out = { ...(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {}) } as Record<string, unknown>;
  if (floors !== null) out.floors = { min: floors };
  return Object.keys(out).length > 0 ? out : null;
}

/** The cached public board — the read is the cost, the render is cheap. */
export const listPropertiesCached = cachedListing<
  PropertiesOptions,
  PropertiesPage
>("listProperties", listProperties, 900);

export const livePropertiesCached = cachedListing<
  { limit?: number },
  Property[]
>("liveProperties", (o) => liveProperties(o.limit ?? 6), 900);

/** Every listing this user published, whatever its status — the rejected
 *  ones carry the review note they need to act on. */
export async function myProperties(phone: string): Promise<Property[]> {
  if (!configured() || !phone) return [];
  const snap = await col()
    .where("ownerPhone", "==", phone)
    .orderBy("date", "desc")
    .limit(50)
    .get();
  return snap.docs.map(fromDoc);
}

/** The admin queue. Gated HERE on the viewer, as `reports` and
 *  `verificationQueue` in `moderation.ts` are — the Admin SDK bypasses rules,
 *  so `isModerator()` in the rules protects nothing on this path, and a gate
 *  that lives only in the page is one new caller away from leaking the
 *  pending queue. */
export async function propertiesByStatus(
  viewer: string | null,
  status: PropertyStatus | "all",
  limit = QUEUE_LIMIT,
): Promise<Property[]> {
  // Both factors, and read from the session rather than from the argument —
  // see `assertModerator` in `moderation.ts` for why. The Admin SDK bypasses
  // `firestore.rules`, so the step-up that guards this queue in the app is
  // ours to enforce again here.
  const { phone, elevated } = await currentSession();
  if (!phone || !isModerator(phone) || phone !== viewer) {
    throw new Error("not_a_moderator");
  }
  if (!elevated) throw new Error("elevation_required");
  if (!configured()) return [];
  let q: FirebaseFirestore.Query = col();
  if (status !== "all") q = q.where("status", "==", status);
  const snap = await q.orderBy("date", "desc").limit(limit).get();
  return snap.docs.map(fromDoc);
}

/** Up to four live lookalikes: same offer group, city and type. Served by
 *  the widest composite index; five reads at most. */
export async function similarProperties(p: Property): Promise<Property[]> {
  if (!configured() || !p.city) return [];
  const snap = await col()
    .where("status", "==", "approved")
    .where("offerGroup", "==", p.offerGroup)
    // The exact city, through the board's own index.
    .where("placeTags", "array-contains", p.city)
    .where("propertyType", "==", p.propertyType)
    .orderBy("date", "desc")
    .limit(5)
    .get();
  return snap.docs
    .map(fromDoc)
    .filter((x) => x.id !== p.id && isLive(x))
    .slice(0, 4);
}

/**
 * Ids + dates for the sitemap — a `select()` projection, so the hourly
 * rebuild reads keys, not forty-field documents. Liveness beyond `approved`
 * is not re-checked here: a stale sitemap URL renders a 404 page, which is
 * the acceptable failure, where reading every full document hourly is not.
 */
export async function allApprovedPropertyKeys(): Promise<
  { id: string; date: string }[]
> {
  if (!configured()) return [];
  const snap = await col()
    .where("status", "==", "approved")
    .orderBy("date", "desc")
    .limit(2000)
    .select("date")
    .get();
  return snap.docs.map((d) => ({ id: d.id, date: asString(d.get("date")) }));
}
