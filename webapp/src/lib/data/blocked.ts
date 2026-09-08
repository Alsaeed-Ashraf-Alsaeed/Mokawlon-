// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Who a signed-in reader has blocked.
 *
 * ## Why this file exists
 *
 * Blocking is stored at `users/{phone}/blocked/{otherPhone}` and it is a
 * *reader-side* filter: nothing is hidden in the database, and no rule enforces
 * it. The phone app drops blocked people's rows client-side after every query —
 * `firestore.rules` cannot express "not in the caller's block list" without a
 * `get()` per document, which is why it was built that way and why it stays
 * that way.
 *
 * The website inherited the storage and the settings screen without the filter,
 * so `/me/blocked` listed accounts it then did nothing about. This is the
 * filter.
 *
 * ## Where it applies, and where it deliberately does not
 *
 * It applies wherever there is a **reader to filter on behalf of** — that is,
 * the signed-in surfaces under `/me`. `myThreads` is the one that matters most:
 * a blocked person's messages must not arrive.
 *
 * It does **not** apply to `/contractors`, `/marketplace`, `/requests` or any
 * other public page, and that is a decision rather than an omission. Those pages
 * are rendered once and served to everyone — anonymous, shared-cache,
 * crawlable. Filtering them per reader would make every one of them a
 * per-user dynamic render, which is the cost the directory is built to avoid,
 * and it would still not hide anything: a blocked account's public profile is
 * public, reachable by anyone including the person who blocked them, exactly as
 * it is on the phone app's own guest browsing.
 *
 * `/me/blocked`'s copy says what actually holds. Keep the two in step.
 */
import { adminDb } from "@/lib/firebase/admin";

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

/** Compared by digits throughout: a uid is `+966…` while a stored key may not
 *  be, and a `+` of difference must not silently un-block someone. */
const digits = (s: string): string => s.replace(/\D/g, "");

/**
 * The set of phone numbers `phone` has blocked, keyed by digits.
 *
 * Ids only — `.select()` fetches no document bodies, because the id *is* the
 * blocked number and nothing else in the document is read. A block list is a
 * handful of entries in practice; the cap is there so a hostile one cannot make
 * a page render expensive.
 *
 * Never throws. A failure here must not take down an inbox: the honest
 * degradation is an unfiltered list, which is what the site did before this
 * existed, rather than an error page.
 */
export async function blockedSet(phone: string): Promise<Set<string>> {
  if (!configured()) return new Set();
  try {
    const snap = await adminDb()
      .collection("users")
      .doc(phone)
      .collection("blocked")
      .limit(500)
      .select()
      .get();
    return new Set(snap.docs.map((d) => digits(d.id)));
  } catch (err) {
    console.error("blockedSet failed", err);
    return new Set();
  }
}

/** Whether `other` is in an already-loaded block set. */
export const isBlocked = (blocked: Set<string>, other: string): boolean =>
  blocked.has(digits(other));
