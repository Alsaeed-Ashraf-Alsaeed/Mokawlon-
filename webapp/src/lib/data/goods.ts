// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Server-side reads of the materials marketplace.
 *
 * Ported from `paginateAllGoods`
 * (`mobile-app/lib/data/web_services/users_firestore/users_firestore.dart:326-344`, the app's Firebase build, removed in API-ONLY f4894927).
 *
 * Listings live at `users/{sellerPhone}/goods/{date}` and are read with a
 * **collection-group** query — the feed is not rooted at any one seller.
 * `firestore.rules` authorises that through a separate recursive-wildcard rule
 * (`match /{path=**}/goods/{goodDate}`), because a collection-group query is
 * not covered by the nested `users/{phone}/goods/{id}` block. Both are `allow
 * read: if true`, so nothing here is hidden by rules the Admin SDK bypasses.
 *
 * One thing the rules do NOT do is filter blocked users: the app drops any
 * listing whose `phone` is in the reader's own `BlockedUsers` set, client-side,
 * after the query. A public page has no reader to block on behalf of, so that
 * post-filter has no equivalent here — worth remembering before this data is
 * reused on a signed-in screen, which *does* need it.
 */
import { adminDb } from "@/lib/firebase/admin";
import { goodFromJson, type GoodModel } from "@/lib/models/good";
import { cachedListing } from "@/lib/data/cached";
import { withCityFilter } from "@/lib/cities";

/** `users_firestore.dart:88` — the page size the app's Firebase build used (removed in API-ONLY f4894927). */
export const PAGE_SIZE = 15;

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

export interface GoodsPage {
  goods: GoodModel[];
  nextCursor: string | null;
  exhausted: boolean;
}

export interface GoodsOptions {
  /** Only heavy equipment, when true. Omitted entirely when null. */
  largeEquipment?: boolean | null;
  location?: string | null;
  /** Only listings posted at or after this `date` string — see `lib/since.ts`. */
  postedAfter?: string | null;
  /** The `date` of the last document on the previous page. */
  cursor?: string | null;
  limit?: number;
}

export async function listGoods(opts: GoodsOptions = {}): Promise<GoodsPage> {
  const {
    largeEquipment = null,
    location = null,
    postedAfter = null,
    cursor,
    limit = PAGE_SIZE,
  } = opts;

  if (!configured()) {
    console.warn("[mokawlon] listGoods skipped: FIREBASE_SERVICE_ACCOUNT is not set.");
    return { goods: [], nextCursor: null, exhausted: true };
  }

  let q = adminDb().collectionGroup("goods") as FirebaseFirestore.Query;
  if (largeEquipment !== null) q = q.where("wasLargeEquipment", "==", largeEquipment);
  // A range on `date`, which is the ordered field — no new index. See lib/since.
  if (postedAfter) q = q.where("date", ">=", postedAfter);
  // Alias-folded rather than a bare `==` on the raw `?city=` parameter: 52 of
  // the listings this reads are still filed under a variant spelling, so a
  // filter on جدة was missing every good stored as جده.
  q = withCityFilter(q, location);
  // `date` is a string here too, so lexicographic descending is newest-first.
  q = q.orderBy("date", "desc").limit(limit);
  if (cursor) q = q.startAfter(cursor);

  const snap = await q.get();
  const goods = snap.docs.map((d) =>
    goodFromJson(d.data() as Record<string, unknown>, {
      id: d.id,
      // The parent of a `goods` document is the seller's user document, so the
      // seller's phone is in the path even when the payload omits it.
      sellerPhone: d.ref.parent.parent?.id,
    }),
  );

  const exhausted = snap.docs.length < limit;
  return {
    goods,
    nextCursor: exhausted ? null : (goods.at(-1)?.date ?? null),
    exhausted,
  };
}

/** One listing, addressed the way its document is keyed. */
export async function getGood(
  sellerPhone: string,
  date: string,
): Promise<GoodModel | null> {
  if (!configured()) return null;
  const doc = await adminDb()
    .collection("users")
    .doc(sellerPhone)
    .collection("goods")
    .doc(date)
    .get();
  if (!doc.exists) return null;
  return goodFromJson(doc.data() as Record<string, unknown>, {
    id: doc.id,
    sellerPhone,
  });
}

/** Seller/date pairs for the sitemap. */
export async function allGoodKeys(
  max = 5000,
): Promise<Array<{ sellerPhone: string; date: string }>> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collectionGroup("goods")
    .orderBy("date", "desc")
    .limit(max)
    .select()
    .get();
  return snap.docs
    .map((d) => ({ sellerPhone: d.ref.parent.parent?.id ?? "", date: d.id }))
    .filter((k) => k.sellerPhone);
}

/** How many listings exist, for the landing page. See `siteStats`. */
export async function goodsCount(): Promise<number | null> {
  if (!configured()) return null;
  try {
    return (await adminDb().collectionGroup("goods").count().get()).data().count;
  } catch (err) {
    console.error("goodsCount failed", err);
    return null;
  }
}

/**
 * `listGoods`, cached across requests by its filters. `/marketplace` reads
 * `searchParams` and renders dynamically, so without this every request is a
 * live collection-group read. Half an hour, as the page's dead `revalidate`
 * intended. See `./cached`.
 */
export const listGoodsCached = cachedListing("listGoods", listGoods, 1800);
