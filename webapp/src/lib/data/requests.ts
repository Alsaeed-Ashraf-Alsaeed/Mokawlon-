// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Server-side reads of the project-requests board.
 *
 * Ported from `paginateAskedServices`
 * (`mobile-app/lib/data/web_services/users_firestore/users_firestore.dart:658`, the app's Firebase build, removed in API-ONLY f4894927).
 *
 * Requests live at `users/{customerPhone}/askedServices/{date}` and are read
 * with a **collection-group** query, authorised by the recursive-wildcard rule
 * `match /{path=**}/askedServices/{serviceDate} { allow read: if true }`. The
 * nested `users/{phone}/askedServices/{id}` block does not cover a collection
 * group query; that is why the wildcard rule exists at all.
 *
 * ## The query is `orderBy('date')` and nothing else, on purpose
 *
 * `firestore.indexes.json` has **no** composite index on `askedServices`. Every
 * filter below therefore runs in memory over documents already fetched, exactly
 * as the app does it. Moving `isOpen`, `services` or `location` into the
 * Firestore query would need a composite index each, and a missing index here
 * fails *silently and totally* — the query returns nothing and the board
 * renders empty rather than erroring.
 *
 * The Dart carries a standing note about this: `isOpen` cannot become a `where`
 * clause until a backfill has written the field onto every document that
 * predates it, because `orderBy`/`where` drop documents missing the field.
 * The same trap applies to anything added here. Do not "optimise" a filter into
 * the query without adding the index and running the backfill first.
 */
import { adminDb } from "@/lib/firebase/admin";
import { cachedListing } from "@/lib/data/cached";
import {
  askedServiceFromJson,
  awaitingReview,
  isOpen as requestIsOpen,
  type AskedServiceModel,
  type AskedServiceStatus,
} from "@/lib/models/askedService";
import { asString } from "@/lib/models/parse";
import { cityMatches } from "@/lib/cities";

/** `users_firestore.dart:88` — the page size the app's Firebase build used (removed in API-ONLY f4894927). */
export const PAGE_SIZE = 15;

/**
 * How many underlying Firestore pages one call will scan before giving up on
 * filling a page.
 *
 * The open/closed filter is served by an index now, so the common case fills in
 * one page. What is still post-query is the trade and the city, and a narrow
 * pair of those — one trade in one small city — can walk a long way through the
 * backlog for a handful of matches. The
 * cap is what stops a single page view from reading the whole collection: worst
 * case is `MAX_SCANS * PAGE_SIZE` documents, and the caller still gets a cursor
 * to continue from, so nothing is lost except the illusion that the page was
 * free.
 */
const MAX_SCANS = 6;

const configured = (): boolean => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);

function warnUnconfigured(what: string): void {
  console.warn(
    `[mokawlon] ${what} skipped: FIREBASE_SERVICE_ACCOUNT is not set, so this ` +
      `render has no Firestore access. The page will be empty. Set it in ` +
      `.env.local and in the Vercel project's environment variables.`,
  );
}

export interface RequestsPage {
  requests: AskedServiceModel[];
  /** Pass back as `cursor`. Null when the backlog is exhausted. */
  nextCursor: string | null;
  exhausted: boolean;
}

export interface RequestsOptions {
  /** Only requests posted at or after this `date` string — see `lib/since.ts`.
   *  Unlike every other filter in this file this one IS a `where`: a range on
   *  the field the query already orders by needs no composite index, and the
   *  collection-group single-field index on `date` that the ordering already
   *  depends on serves it. */
  postedAfter?: string | null;
  /** One trade. A request with an **empty** `services` list is uncategorised
   *  and stays visible under every trade — see {@link matchesService}. */
  service?: string | null;
  location?: string | null;
  /** Defaults to `open`: a board of jobs nobody can bid on is not a board.
   *  Pass null for everything. */
  status?: AskedServiceStatus | "any" | null;
  /** The `date` of the last document *scanned* by the previous call — not the
   *  last one shown, which would skip everything filtered out between them. */
  cursor?: string | null;
  limit?: number;
}

/**
 * Whether a request belongs under `service`.
 *
 * **An empty `services` list means uncategorised, and uncategorised requests
 * match everything.** Every request posted before the field existed has none,
 * and dropping them would silently delete the back catalogue from the board.
 * This is `AskedService.matchesServices` in the Dart, and the reasoning there
 * is the reason it is reproduced rather than simplified.
 */
const matchesService = (r: AskedServiceModel, service: string): boolean =>
  r.services.length === 0 || r.services.includes(service);

function matches(r: AskedServiceModel, opts: RequestsOptions): boolean {
  const status = opts.status === undefined ? "open" : opts.status;
  // Nothing unreviewed reaches a public listing, whatever else was asked for.
  //
  // `open` is safe without this — a pending project is written `isOpen: false`,
  // so the indexed filter never returns one — but `any` is not, and `any` is
  // what the owner-facing counts and the «كل الطلبات» view pass. It surfaced
  // under مغلق, described as something it is not. The owner's own list reads
  // through `myRequests`, which is a different query and deliberately shows
  // both.
  if (awaitingReview(r.status)) return false;
  // `open` is served by the query now (see `openIsIndexed`), so re-testing it
  // here is free but redundant; every OTHER status is still a post-filter,
  // because `isOpen` is a boolean and cannot distinguish inProgress from
  // completed. Left in place so this function stays the single answer to
  // "does this row belong", whichever path fetched it.
  if (status && status !== "any" && r.status !== status) return false;
  if (opts.service && !matchesService(r, opts.service)) return false;
  // Both sides folded: this compares a raw `?city=` parameter against a stored
  // value, and either can be a variant spelling.
  if (!cityMatches(r.location, opts.location)) return false;
  return true;
}

/**
 * One page of project requests, newest first.
 *
 * Keeps scanning while a page comes back full but nothing in it matched — an
 * empty result from one underlying page means "nothing here matched", not "end
 * of data", and treating those as the same is the bug the Dart's `QueryPage`
 * comment warns about.
 */
export async function listRequests(
  opts: RequestsOptions = {},
): Promise<RequestsPage> {
  const { postedAfter = null, cursor, limit = PAGE_SIZE } = opts;

  if (!configured()) {
    warnUnconfigured("listRequests");
    return { requests: [], nextCursor: null, exhausted: true };
  }

  let base: FirebaseFirestore.Query = adminDb().collectionGroup("askedServices");

  // The board's default — and its only indexed status filter.
  //
  // `where('isOpen', '==', true)` does NOT match a document that lacks the
  // field: Firestore does not index a missing field, so such a row is not
  // "false", it is invisible. Every request written before the lifecycle
  // shipped lacked it, which is why this whole file filtered in memory for so
  // long. `backend/tools/backfill_asked_service_status.js` put `isOpen` and `status` on
  // all of them, and both front ends have written both on create since;
  // `openIsIndexed` is only true because that backfill has run.
  //
  // The win is the scan loop below: with an indexed filter a page of open
  // requests comes back in ONE underlying page instead of walking up to
  // MAX_SCANS of them and discarding the closed ones.
  const openIsIndexed = (opts.status === undefined || opts.status === "open");
  if (openIsIndexed) base = base.where("isOpen", "==", true);

  if (postedAfter) base = base.where("date", ">=", postedAfter);
  // `date` is a string here too, so lexicographic descending is newest-first.
  // Not a Timestamp; do not convert it.
  base = base.orderBy("date", "desc");

  const requests: AskedServiceModel[] = [];
  let at: string | null = cursor ?? null;
  let exhausted = false;

  for (let scan = 0; scan < MAX_SCANS && requests.length < limit; scan++) {
    let q = base.limit(limit);
    if (at) q = q.startAfter(at);

    const snap = await q.get();
    if (snap.empty) {
      exhausted = true;
      break;
    }

    for (const doc of snap.docs) {
      const r = askedServiceFromJson(doc.data() as Record<string, unknown>, {
        id: doc.id,
        // The parent of an `askedServices` document is the customer's user
        // document, so the phone is in the path even when the payload omits it.
        customerPhone: doc.ref.parent.parent?.id,
      });
      if (matches(r, opts)) requests.push(r);
    }

    // The field the query orders by, not the document id. The two are the same
    // string today — `date` is both — and `getRequestByDate` relies on that. But
    // nothing enforces it, and a single document written with an id that does
    // not match its `date` would make `startAfter` land in the wrong place and
    // silently skip or repeat a whole page of the board.
    at = asString(snap.docs.at(-1)?.get("date")) || at;
    if (snap.docs.length < limit) {
      exhausted = true;
      break;
    }
  }

  return {
    requests: requests.slice(0, limit),
    nextCursor: exhausted ? null : at,
    exhausted,
  };
}

/**
 * One request, by the pair that actually addresses its document.
 *
 * A direct read at `users/{customerPhone}/askedServices/{date}` — one document,
 * no query, no index. `getRequestByDate` below exists only because the PUBLIC
 * url deliberately omits the customer's phone; wherever both halves are already
 * known (the saved-projects shortlist keys by `customerPhone|date`) this is the
 * cheaper read and the one to use.
 */
export async function getRequestFor(
  customerPhone: string,
  date: string,
): Promise<AskedServiceModel | null> {
  if (!configured() || !customerPhone || !date) return null;
  const doc = await adminDb()
    .collection("users")
    .doc(customerPhone)
    .collection("askedServices")
    .doc(date)
    .get();
  if (!doc.exists) return null;
  return askedServiceFromJson(doc.data() as Record<string, unknown>, {
    id: doc.id,
    customerPhone,
  });
}

/**
 * One request, found by its date alone.
 *
 * This is what the public detail page uses, because the URL deliberately does
 * not carry the customer's phone — see `requestSlugFor`. `date` is both the
 * document id and a field on the document, so a collection-group equality on
 * the field finds it without knowing the parent. That costs one indexed query
 * instead of a direct read, which is the price of keeping a private
 * individual's number out of a public URL.
 *
 * ## Why this is a bounded range and not `where('date', '==', date)`
 *
 * The obvious equality form does not work against this database, and fails
 * loudly rather than quietly: Firestore answers it with
 * `FAILED_PRECONDITION — the query requires a COLLECTION_GROUP_ASC index for
 * collection askedServices and field date`. Automatic single-field indexes are
 * collection-scoped; the only collection-group index this field has is the
 * descending one, which is what lets `listRequests` order by it at all.
 *
 * `orderBy(desc).startAt(x).endAt(x)` selects exactly the same single value and
 * is served by that existing descending index, so this needs no index
 * deployment to work. Verified against production: it returns the one document
 * whose id is `x`.
 *
 * `limit(2)` rather than `limit(1)` so a collision is *detected* rather than
 * silently resolved. Two requests sharing a microsecond-precision timestamp
 * should not happen; if it ever does, the newest-first ordering makes the
 * choice deterministic and the log says it happened.
 */
export async function getRequestByDate(
  date: string,
): Promise<AskedServiceModel | null> {
  if (!configured()) {
    warnUnconfigured("getRequestByDate");
    return null;
  }

  const snap = await adminDb()
    .collectionGroup("askedServices")
    .orderBy("date", "desc")
    .startAt(date)
    .endAt(date)
    .limit(2)
    .get();

  if (snap.empty) return null;
  if (snap.size > 1) {
    console.warn(`[mokawlon] two requests share the date ${date}`);
  }

  const doc = snap.docs[0];
  return askedServiceFromJson(doc.data() as Record<string, unknown>, {
    id: doc.id,
    customerPhone: doc.ref.parent.parent?.id,
  });
}

/**
 * The dates of open requests, newest first — the sitemap's whole input, since
 * a date is the whole URL.
 *
 * Only open requests are listed. A closed project is a page that will never
 * change again and that nobody can act on, and filling a sitemap with them
 * spends the crawl budget that should reach the jobs still taking offers.
 * The filter runs in memory for the reason the whole file does.
 */
export async function allOpenRequestDates(max = 2000): Promise<string[]> {
  if (!configured()) return [];
  // Projected to the three fields `requestIsOpen` reads. The full document
  // carries `serviceDetails` (up to 4,000 chars) and two image lists, and
  // this runs over 2,000 of them every hour for a list of URLs.
  const snap = await adminDb()
    .collectionGroup("askedServices")
    .orderBy("date", "desc")
    .limit(max)
    .select("date", "isOpen", "status")
    .get();
  return snap.docs
    .map((d) =>
      askedServiceFromJson(d.data() as Record<string, unknown>, {
        id: d.id,
        customerPhone: d.ref.parent.parent?.id,
      }),
    )
    .filter((r) => requestIsOpen(r) && r.date)
    .map((r) => r.date);
}

/**
 * `listRequests`, cached across requests by its filters.
 *
 * The shortest window of the three at 15 minutes, matching the page's dead
 * `revalidate`: an open project board goes stale faster than a directory, and a
 * contractor who arrives after a job closes has wasted the trip. See `./cached`.
 */
export const listRequestsCached = cachedListing("listRequests", listRequests, 900);

/* ---------------------------------------------------------------------------
 * The review queue
 * ------------------------------------------------------------------------- */

/** How many rows one queue page shows. Matches the property queue's ceiling —
 *  a queue longer than this has a staffing problem, not a paging one. */
export const REVIEW_QUEUE_LIMIT = 50;

/** One project, as the queue needs it: the model plus who owns it. */
export interface ReviewRow extends AskedServiceModel {
  /** The parent document's id. Authoritative — the payload's own
   *  `customerPhone` predates the rule that checks it, and the decision write
   *  has to address the right subcollection. */
  ownerPhone: string;
}

/**
 * Projects in one review state, newest first.
 *
 * Served by the `status ASC, date DESC` collection-group index — the same shape
 * as the board's own `isOpen ASC, date DESC`, and the same cost: one equality
 * and the ordering, with no post-filter. A queue that reads past what it is not
 * showing is a queue that bills for other people's projects.
 *
 * Read with the Admin SDK, which bypasses `firestore.rules` — so the caller
 * must have proved they are a moderator first. Every /admin page does that
 * twice: once as a redirect for the reader, once as this check for the data.
 */
export async function projectsForReview(
  status: Extract<AskedServiceStatus, "pending" | "rejected">,
): Promise<ReviewRow[]> {
  if (!configured()) return [];
  const snap = await adminDb()
    .collectionGroup("askedServices")
    .where("status", "==", status)
    .orderBy("date", "desc")
    .limit(REVIEW_QUEUE_LIMIT)
    .get();
  return snap.docs.map((d) => ({
    ...askedServiceFromJson(d.data() as Record<string, unknown>, { id: d.id }),
    ownerPhone: d.ref.parent.parent?.id ?? "",
  }));
}
