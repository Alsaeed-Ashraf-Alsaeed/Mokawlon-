// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Sponsored announcements.
 *
 * `allow read: if true` and it has to be — the strip is the first thing a new
 * visitor sees, before any sign-in, so a guest reads it. A pending ad is
 * therefore readable by anyone who guesses a document id, which is accepted: it
 * holds nothing its author is not actively asking to broadcast.
 *
 * What is *not* accepted is showing one. `isLive` is applied here rather than
 * at each call site, so a pending or expired ad cannot reach a public surface
 * by someone forgetting the filter.
 */
import { adminDb } from "@/lib/firebase/admin";
import { adFromJson, isLive, type SponsoredAd } from "@/lib/models/sponsoredAd";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

/**
 * Approved, active, unexpired — what a visitor may see.
 *
 * ## Order in the query, not after the slice
 *
 * This used to fetch `limit * 3` with no `orderBy` and sort the result in
 * memory. Firestore returns an unordered `limit` in **document id** order, so
 * that sorted an arbitrary slice: once more than 60 ads were approved, a newly
 * approved one could never reach the strip no matter how recent it was, and an
 * advertiser paid for a placement they did not get.
 *
 * `firestore.indexes.json` already carries `(status ASC, date DESC)` for this
 * collection, so the ordering costs nothing to add. `date` is a string, and
 * lexicographic descending is newest-first — do not convert it.
 *
 * The over-fetch stays, because `isLive` also drops switched-off and expired
 * ads and that filter cannot live in the query: `isActive` is absent on
 * documents written before the field existed, and `orderBy`/`where` drop
 * documents missing a field entirely.
 */
export async function liveAds(limit = 20): Promise<SponsoredAd[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("sponsoredAds")
    .where("status", "==", "approved")
    .orderBy("date", "desc")
    .limit(limit * 3)
    .get();
  return snap.docs
    .map((d) => adFromJson(d.data() as Record<string, unknown>, d.id))
    .filter((a) => isLive(a))
    .slice(0, limit);
}

export async function getAd(id: string): Promise<SponsoredAd | null> {
  if (!configured()) return null;
  const doc = await adminDb().collection("sponsoredAds").doc(id).get();
  if (!doc.exists) return null;
  return adFromJson(doc.data() as Record<string, unknown>, doc.id);
}

/** Every ad this user published, whatever its status — including rejected ones,
 *  which they need to see to act on the reviewer's note.
 *
 *  Ordered in the query, on the existing `(publisherPhone ASC, date DESC)`
 *  index, so the 50 returned are the newest 50 rather than the first 50 by
 *  document id. */
export async function myAds(phone: string): Promise<SponsoredAd[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("sponsoredAds")
    .where("publisherPhone", "==", phone)
    .orderBy("date", "desc")
    .limit(50)
    .get();
  return snap.docs.map((d) => adFromJson(d.data() as Record<string, unknown>, d.id));
}

/**
 * One of my ads, by id, or `null`.
 *
 * Scoped to the caller's own phone rather than fetched by id alone: the page
 * that renders it is the edit form, and a document you can rewrite should never
 * be one you reached by editing a URL.
 */
export async function myAd(
  phone: string,
  id: string,
): Promise<SponsoredAd | null> {
  if (!configured() || !phone || !id) return null;
  const doc = await adminDb().collection("sponsoredAds").doc(id).get();
  if (!doc.exists) return null;
  const ad = adFromJson(doc.data() as Record<string, unknown>, doc.id);
  return ad.publisherPhone === phone ? ad : null;
}

/** For the moderation queue. Ordered on `(status ASC, date DESC)`, so a full
 *  page is the newest ones rather than an arbitrary slice — see `liveAds`. */
export async function adsByStatus(status: string, limit = 50): Promise<SponsoredAd[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("sponsoredAds")
    .where("status", "==", status)
    .orderBy("date", "desc")
    .limit(limit)
    .get();
  return snap.docs.map((d) => adFromJson(d.data() as Record<string, unknown>, d.id));
}
