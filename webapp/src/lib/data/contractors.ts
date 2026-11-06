// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Server-side reads of the contractor directory.
 *
 * Ported from `mobile-app/lib/data/web_services/users_firestore/users_firestore.dart` (the app's Firebase build, removed in API-ONLY f4894927)
 * (`paginateAllWorkers`, `getEachWorkerData`).
 *
 * ## Why this file exists at all
 *
 * The Admin SDK ignores `firestore.rules`. For this collection that happens to
 * be harmless — `match /users/{phone} { allow read: if true }`, so profiles are
 * already public and there is nothing the rules were hiding. That is a fact
 * about *this* collection, checked, not a general licence: anything added here
 * that reads a gated collection must re-apply the rule's filter by hand, and
 * this is the file to do it in rather than at each call site.
 */
import { adminDb } from "@/lib/firebase/admin";
import { userFromJson, type UserModel } from "@/lib/models/user";
import { withCityFilter } from "@/lib/cities";
import { cachedListing } from "@/lib/data/cached";
import { reviewFromJson, type Review } from "@/lib/models/review";

/** `users_firestore.dart:88` — the page size the app's Firebase build used (removed in API-ONLY f4894927). */
export const PAGE_SIZE = 15;

/**
 * Whether the server has credentials at all.
 *
 * Without them every read below throws, which would fail `next build` outright
 * — including for someone who has only just cloned the repo. So a *missing*
 * service account degrades to an empty result with a loud warning, while a
 * *present* one that then fails still throws, because at that point the error
 * is real and hiding it would produce exactly the silent empty page this file
 * warns about elsewhere.
 */
const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

function warnUnconfigured(what: string): void {
  console.warn(
    `[mokawlon] ${what} skipped: FIREBASE_SERVICE_ACCOUNT is not set, so this ` +
      `render has no Firestore access. The page will be empty. Set it in ` +
      `.env.local and in the Vercel project's environment variables.`,
  );
}

export interface ContractorPage {
  workers: UserModel[];
  /** Pass back as `cursor` for the next page. Null when the list is exhausted. */
  nextCursor: string | null;
  exhausted: boolean;
}

export interface ListOptions {
  service?: string | null;
  location?: string | null;
  /** Rating order deliberately ignores `service` and `location`, matching the
   *  app: the composite index for a filtered rating sort does not exist. */
  byRating?: boolean;
  /** Only accounts the server has marked `verified`. Backed by its own family
   *  of composite indexes — see the note on {@link listContractors}. */
  verifiedOnly?: boolean;
  /**
   * Floor on the star rating, e.g. 4 for "4 stars and up".
   *
   * A range filter's field must be the first `orderBy`, so this is only
   * expressible under the rating order — and it therefore *forces* it. That is
   * not a limitation to work around: "rated 4+, newest first" would have to
   * scan every rated document to order it by date, which is the expensive shape
   * this file exists to avoid. The caller gets the order the filter implies.
   *
   * Costs no new index: the range rides the same `ratingScore DESC` composites
   * the rating sort already uses.
   */
  minRating?: number | null;
  /**
   * Only accounts whose `date` sorts at or after this string.
   *
   * `date` is a stringified `DateTime.now()`, so a prefix comparison is a real
   * date comparison — and since `date` is already the ordered field under the
   * default sort, this range is free on the existing indexes too. Ignored under
   * the rating order, where `ratingScore` owns the first `orderBy`.
   */
  joinedAfter?: string | null;
  /** The `date` (or name) of the last document on the previous page. */
  cursor?: string | null;
  limit?: number;
}

/**
 * One page of contractors.
 *
 * Two orderings, exactly as the app has them:
 *
 * - **by date** — `date` is a *string* (`DateTime.now().toString()` at signup),
 *   so lexicographic descending is newest-first. Not a Timestamp; do not
 *   convert it.
 * - **by rating** — `ratingScore` is written only by the `onReviewWritten`
 *   trigger and *deleted* when a contractor's review count returns to zero.
 *   Firestore's `orderBy` excludes documents missing the field, so unrated
 *   accounts drop out for free — no isNull clause, no extra index.
 *
 * Every one of these query shapes is backed by a composite index in
 * `firestore.indexes.json`. A missing index does not fail quietly: the Admin
 * SDK throws `9 FAILED_PRECONDITION: The query requires an index`, the route
 * hits its error boundary, and the server log names the exact index — seen
 * first-hand when the verified filter shipped before its indexes had finished
 * building. If a listing is unexpectedly blank *without* that error, suspect
 * the data; with it, deploy `firestore.indexes.json` and wait for the build.
 */
export async function listContractors(
  opts: ListOptions = {},
): Promise<ContractorPage> {
  const {
    service,
    location,
    verifiedOnly = false,
    minRating = null,
    joinedAfter = null,
    cursor,
    limit = PAGE_SIZE,
  } = opts;

  // A rating floor is only expressible under the rating order — see the note on
  // `minRating`. Deciding that here rather than at the call site means the two
  // can never disagree and produce a query Firestore refuses.
  const byRating = opts.byRating === true || minRating !== null;

  if (!configured()) {
    warnUnconfigured("listContractors");
    return { workers: [], nextCursor: null, exhausted: true };
  }

  let q = adminDb()
    .collection("users")
    .where("wasCustomer", "==", false) as FirebaseFirestore.Query;

  // The same filters apply under either order. Rating order used to *replace*
  // them because the composite indexes for a filtered rating sort did not
  // exist — they do now (services CONTAINS / location ASC / wasCustomer ASC /
  // ratingScore DESC, in firestore.indexes.json). Unrated accounts still drop
  // out of a rating order: orderBy excludes documents missing the field.
  if (service) q = q.where("services", "array-contains", service);
  q = withCityFilter(q, location);
  // Equality first, then the range, then the order — the shape every composite
  // index in `firestore.indexes.json` is written to serve. A verified filter
  // needs its own family of those indexes; a missing one returns nothing at all
  // rather than erroring, so they ship together or not at all.
  if (verifiedOnly) q = q.where("verificationStatus", "==", "verified");

  if (byRating) {
    if (minRating !== null) q = q.where("ratingScore", ">=", minRating);
    q = q.orderBy("ratingScore", "desc");
  } else {
    if (joinedAfter) q = q.where("date", ">=", joinedAfter);
    q = q.orderBy("date", "desc");
  }

  q = q.limit(limit);

  if (cursor) {
    // startAfter on the ordered field rather than a DocumentSnapshot, so the
    // cursor survives a round trip through a URL — the app can hold a snapshot
    // in memory between pages, a stateless server render cannot.
    //
    // The type has to survive that round trip too. `date` is genuinely a
    // string, but `ratingScore` is a number written by `onReviewWritten`, and
    // Firestore orders *across* types: every string sorts after every number.
    // Handing `startAfter` the string "4.2" in a descending query therefore
    // skips the whole string band and lands back at the top of the numbers —
    // page two is page one, forever. So a rating cursor is parsed back to the
    // number it came from, and a cursor that will not parse is dropped rather
    // than passed through to restart the list silently.
    if (byRating) {
      const score = Number(cursor);
      if (Number.isFinite(score)) q = q.startAfter(score);
    } else {
      q = q.startAfter(cursor);
    }
  }

  const snap = await q.get();
  const workers = snap.docs.map((d) =>
    userFromJson(d.data() as Record<string, unknown>, d.id),
  );

  // A short page already proves the end; the app issues no count() either.
  const exhausted = snap.docs.length < limit;
  const last = workers.at(-1);
  const nextCursor = exhausted
    ? null
    : byRating
      ? // `?? ""` would have produced an empty-string cursor for a document the
        // orderBy cannot have returned; null is the honest answer, and it ends
        // the list rather than restarting it.
        (last?.ratingScore != null ? String(last.ratingScore) : null)
      : (last?.date ?? null);

  return { workers, nextCursor, exhausted };
}

/**
 * Whether any contractor carries a `ratingScore` at all.
 *
 * The field is written only by the `onReviewWritten` trigger and deleted when a
 * review count returns to zero, so until real reviews exist *every* rating query
 * matches nothing — see `earnedRating`. A sort control that is always empty is
 * worse than no sort control, so the directory asks this before drawing one.
 *
 * One document read, on a page revalidated hourly. It repairs itself with no
 * code change the moment the first review lands.
 */
async function anyRatedUncached(): Promise<boolean> {
  const { workers } = await listContractors({ byRating: true, limit: 1 });
  return workers.length > 0;
}

/**
 * Cached with the listing it decorates. Uncached, this was a Firestore read on
 * every single request to `/contractors` — a page that is dynamic and therefore
 * has no other cache in front of it — to answer a question whose answer is the
 * same for everybody and changes at most once, ever.
 */
export const anyRated = cachedListing("anyRated", anyRatedUncached, 1800);

/**
 * One contractor by phone, or null when there is no such document.
 *
 * The app throws a StateError here; a web page wants a 404 instead, so absence
 * is returned rather than raised.
 */
export async function getContractor(phone: string): Promise<UserModel | null> {
  if (!configured()) {
    warnUnconfigured("getContractor");
    return null;
  }
  const doc = await adminDb().collection("users").doc(phone).get();
  if (!doc.exists) return null;
  const user = userFromJson(doc.data() as Record<string, unknown>, doc.id);
  // A customer document is not a 404, but it is not a contractor profile
  // either — treat it as absent rather than rendering an empty profile.
  return user.wasCustomer ? null : user;
}

/**
 * Phones of contractors, for the sitemap and `generateStaticParams`.
 * Ordered by `date` so the newest are generated first.
 */
export async function allContractorPhones(max = 5000): Promise<string[]> {
  if (!configured()) {
    warnUnconfigured("allContractorPhones");
    return [];
  }
  const snap = await adminDb()
    .collection("users")
    .where("wasCustomer", "==", false)
    .orderBy("date", "desc")
    .limit(max)
    .select() // ids only — no document bodies, so this stays cheap
    .get();
  return snap.docs.map((d) => d.id);
}

/**
 * Headline counts for the landing page.
 *
 * Firestore's `count()` aggregation, not a document read: the figures are
 * shown to build confidence in the directory's size, and paying 2,512 reads an
 * hour to render "2,512" would be an absurd way to buy that.
 */
export async function siteStats(): Promise<{ contractors: number; cities: number } | null> {
  if (!configured()) return null;
  try {
    const snap = await adminDb()
      .collection("users")
      .where("wasCustomer", "==", false)
      .count()
      .get();
    return { contractors: snap.data().count, cities: 13 };
  } catch (err) {
    // A stat strip is decoration. It must never be the reason the landing page
    // 500s, so a failure here renders the page without it.
    console.error("siteStats failed", err);
    return null;
  }
}

/**
 * `listContractors`, cached across requests by its filters.
 *
 * `/contractors` reads `searchParams` and so renders dynamically; this is what
 * keeps that from meaning a live Firestore read on every crawler hit. Half an
 * hour is the window the page's own (dead) `revalidate` asked for. See
 * `./cached` for why the cache sits here rather than on the route.
 */
export const listContractorsCached = cachedListing(
  "listContractors",
  listContractors,
  1800,
);

/**
 * The newest written reviews for one contractor.
 *
 * World-readable by rule, so there is no gate to re-apply on this Admin read.
 * Ordered by the `date` field the rules require on create — the document id is
 * derived from the *rater's* phone, so id order is not time order. Capped: a
 * profile is a summary, not an archive.
 */
export async function listReviews(phone: string, max = 12): Promise<Review[]> {
  if (!configured()) {
    warnUnconfigured("listReviews");
    return [];
  }
  const snap = await adminDb()
    .collection("users")
    .doc(phone)
    .collection("reviews")
    .orderBy("date", "desc")
    .limit(max)
    .get();
  return snap.docs.map((d) => reviewFromJson(d.data() as Record<string, unknown>, d.id));
}
