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

/** Approved, active, unexpired — what a visitor may see. */
export async function liveAds(limit = 20): Promise<SponsoredAd[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("sponsoredAds")
    .where("status", "==", "approved")
    .limit(limit * 3)
    .get();
  return snap.docs
    .map((d) => adFromJson(d.data() as Record<string, unknown>, d.id))
    .filter((a) => isLive(a))
    // `date` is a string, so lexicographic descending is newest-first. Sorted
    // here rather than in the query: adding an orderBy to the status filter
    // needs a composite index that does not exist, and a missing index fails
    // this query silently and completely.
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export async function getAd(id: string): Promise<SponsoredAd | null> {
  if (!configured()) return null;
  const doc = await adminDb().collection("sponsoredAds").doc(id).get();
  if (!doc.exists) return null;
  return adFromJson(doc.data() as Record<string, unknown>, doc.id);
}

/** Every ad this user published, whatever its status — including rejected ones,
 *  which they need to see to act on the reviewer's note. */
export async function myAds(phone: string): Promise<SponsoredAd[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("sponsoredAds")
    .where("publisherPhone", "==", phone)
    .limit(50)
    .get();
  return snap.docs
    .map((d) => adFromJson(d.data() as Record<string, unknown>, d.id))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** For the moderation queue. */
export async function adsByStatus(status: string, limit = 50): Promise<SponsoredAd[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collection("sponsoredAds")
    .where("status", "==", status)
    .limit(limit)
    .get();
  return snap.docs
    .map((d) => adFromJson(d.data() as Record<string, unknown>, d.id))
    .sort((a, b) => b.date.localeCompare(a.date));
}
