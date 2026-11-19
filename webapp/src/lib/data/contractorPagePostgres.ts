// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor's page from Postgres (8c): core's C2 resolution and body, and the newest
 * reviews (C3), as the page's own shape — the contractor twin of `requestPagePostgres.ts`.
 *
 * `resolveContractor` accepts the slug, the uuid, and a legacy address from `legacy_slugs`,
 * where the ETL put the old `/contractor/+9665…` URLs: every contractor address published
 * before the switch, because the phone WAS the address. Anything but the canonical slug is
 * answered with a REDIRECT to it (owner, 18 September 2026: no phone in any address on the
 * new platform); a destination the directory does not show is missing, not a redirect to a
 * 404. The proxy redirects first (`contractorAddress.ts`); this is the page's own answer for
 * a request that reaches it anyway.
 */
import { contractorById, resolveContractor } from "../../../../backend/core/src/contractor-detail.ts";
import { contractorPhotos, contractorReviews, DEFAULT_LIMIT } from "../../../../backend/core/src/contractor-reviews.ts";
import { BadCursorError } from "../../../../backend/core/src/cursor.ts";
import { contractorSitemap, type Queryer } from "../../../../backend/core/src/contractors.ts";
import {
  contractorDetailFromCore, reviewFromCore, tradeOrder, workFromCore, type ContractorDetailView, type PortfolioView,
  type ReviewView,
} from "@/lib/models/contractorDetail";
import type { Places } from "./placeCatalogue";
import type { Trades } from "./tradeCatalogue";

export type ContractorPageResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  | { kind: "page"; view: ContractorDetailView };

/**
 * One page of C3, as the app's profile holds it (`UsersCubit`'s first reviews page, fifteen): the page draws six, and
 * whether there are more is the page's length or its cursor, as the app reads it (B2). The list of every review reads
 * its own pages of the same size.
 */
export const REVIEWS_PAGE = DEFAULT_LIMIT;

export async function contractorPageFromPostgres(
  db: Queryer, pl: Places, tr: Trades, segment: string,
): Promise<ContractorPageResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveContractor(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/contractor/${encodeURIComponent(hit.slug)}` };
  }
  const detail = await contractorById(db, hit.id, hit.matchedBy);
  if (!detail) return { kind: "missing" };
  const [reviews, trades, place] = await Promise.all([
    contractorReviews(db, detail.id, { limit: REVIEWS_PAGE }),
    tr.tradeNames(tradeOrder(detail.trades)),
    pl.cardPlaceNames({ cityId: detail.cityId, districtId: null }),
  ]);
  return {
    kind: "page",
    view: contractorDetailFromCore(detail, reviews.items, { trades, city: place.city }, reviews.nextCursor),
  };
}

/** The list of every review of one contractor (B2), as `/contractor/<slug>/reviews` draws it. */
export type ContractorReviewsResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  /** The `?after=` it was given is not a cursor C3 minted: the list starts again at its first page. */
  | { kind: "restart"; to: string }
  | {
      kind: "page";
      /** The profile's address, which the list's own is under. */
      profilePath: string;
      /** The heading's name, «مقاول» when there is none, as the profile's. */
      name: string;
      /** The served count, C2's `ratingCount`, for the title. */
      served: number;
      /** The contractor's account, whose reply widget it is and whose pages «عرض المزيد» reads. */
      accountId: string;
      reviews: ReviewView[];
      nextCursor: string | null;
    };

/**
 * The list's page from Postgres: the contractor by the profile's own resolution, then one C3 page from `cursor`, or
 * from the newest. Any address but the slug is a redirect to the slug's list, as the profile's (no phone in any
 * address, owner, 18 September 2026); a cursor C3 refuses starts the list again rather than drawing a page it did not
 * ask for. Two queries: C2's body, for the name and the count, and the page.
 */
export async function contractorReviewsFromPostgres(
  db: Queryer, segment: string, cursor: string | null,
): Promise<ContractorReviewsResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveContractor(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/contractor/${encodeURIComponent(hit.slug)}/reviews` };
  }
  const detail = await contractorById(db, hit.id, hit.matchedBy);
  if (!detail) return { kind: "missing" };
  const profilePath = `/contractor/${encodeURIComponent(detail.slug ?? detail.id)}`;
  const page = await reviewsPage(db, detail.id, cursor);
  if (page === null) return { kind: "restart", to: `${profilePath}/reviews` };
  return {
    kind: "page",
    profilePath,
    name: detail.name.trim() || "مقاول",
    served: detail.ratingCount,
    accountId: detail.id,
    reviews: page.reviews,
    nextCursor: page.nextCursor,
  };
}

/** Whose ratings `/contractor/<slug>/reviews` shows: the contractor behind an address, by its canonical slug (anything else is
 *  a redirect to it), with the name, photo and address the page draws; missing without a slug, which the door needs. */
export type ContractorRatingsResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  | { kind: "page"; slug: string; profilePath: string; name: string; imageUrl: string };

export async function contractorRatingsFromPostgres(db: Queryer, segment: string): Promise<ContractorRatingsResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveContractor(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/contractor/${encodeURIComponent(hit.slug)}/reviews` };
  }
  const detail = await contractorById(db, hit.id, hit.matchedBy);
  if (!detail || !detail.slug) return { kind: "missing" };
  return {
    kind: "page",
    slug: detail.slug,
    profilePath: `/contractor/${encodeURIComponent(detail.slug)}`,
    name: detail.name.trim() || "مقاول",
    imageUrl: detail.imageUrl ?? "",
  };
}

/**
 * One more page of the list (its «عرض المزيد»), after `cursor`: `null` when C3 refuses the cursor, which the list says
 * in the API's words for it.
 */
export async function reviewsPage(
  db: Queryer, accountId: string, cursor: string | null,
): Promise<{ reviews: ReviewView[]; nextCursor: string | null } | null> {
  try {
    const page = await contractorReviews(db, accountId, { limit: REVIEWS_PAGE, ...(cursor ? { cursor } : {}) });
    return { reviews: page.items.map(reviewFromCore), nextCursor: page.nextCursor };
  } catch (err) {
    if (err instanceof BadCursorError && cursor) return null;
    throw err;
  }
}

/** A list's page size for every work: one C4 page, fifteen, as the app's ContractorWorksPage reads it. */
export const WORKS_PAGE = DEFAULT_LIMIT;

/** The list of every work of one contractor (B2), as `/contractor/<slug>/works` draws it. */
export type ContractorWorksResult =
  | { kind: "missing" }
  | { kind: "redirect"; to: string }
  /** The `?after=` it was given is not a cursor C4 minted: the list starts again at its first page. */
  | { kind: "restart"; to: string }
  | {
      kind: "page";
      /** The profile's address, which the list's own is under. */
      profilePath: string;
      /** The heading's name, «مقاول» when there is none, as the profile's. */
      name: string;
      /** The served count, C2's `portfolioTotal`, for the title. */
      served: number;
      /** The contractor's account, whose pages «عرض المزيد» reads. */
      accountId: string;
      /** The page's works; `null` when C4 did not answer, which the list says in the app's words. */
      works: PortfolioView[] | null;
      nextCursor: string | null;
    };

/**
 * The list's page from Postgres, as the reviews' list reads its own: the contractor by the profile's resolution, then
 * one C4 page from `cursor`, or from the newest. Any address but the slug is a redirect to the slug's list; a cursor C4
 * refuses starts the list again. A first page that does not come is the app's «تعذر تحميل الأعمال», not the error
 * page: the name and the count are already in hand. Two queries: C2's body and the page.
 */
export async function contractorWorksFromPostgres(
  db: Queryer, segment: string, cursor: string | null,
): Promise<ContractorWorksResult> {
  const address = segment.trim();
  if (address === "") return { kind: "missing" };
  const hit = await resolveContractor(db, address);
  if (!hit) return { kind: "missing" };
  if (hit.matchedBy !== "slug" && hit.slug !== null) {
    return { kind: "redirect", to: `/contractor/${encodeURIComponent(hit.slug)}/works` };
  }
  const detail = await contractorById(db, hit.id, hit.matchedBy);
  if (!detail) return { kind: "missing" };
  const profilePath = `/contractor/${encodeURIComponent(detail.slug ?? detail.id)}`;
  const page = await worksPage(db, detail.id, cursor).catch((err: unknown) => {
    console.error("contractor works: C4 did not answer", err);
    return "unread" as const;
  });
  if (page === null) return { kind: "restart", to: `${profilePath}/works` };
  return {
    kind: "page",
    profilePath,
    name: detail.name.trim() || "مقاول",
    served: detail.portfolioTotal,
    accountId: detail.id,
    works: page === "unread" ? null : page.works,
    nextCursor: page === "unread" ? null : page.nextCursor,
  };
}

/**
 * One page of the list (its «عرض المزيد»), after `cursor`: `null` when C4 refuses the cursor, which the list says in
 * the API's words for it.
 */
export async function worksPage(
  db: Queryer, accountId: string, cursor: string | null,
): Promise<{ works: PortfolioView[]; nextCursor: string | null } | null> {
  try {
    const page = await contractorPhotos(db, accountId, { limit: WORKS_PAGE, ...(cursor ? { cursor } : {}) });
    return { works: page.items.map(workFromCore), nextCursor: page.nextCursor };
  } catch (err) {
    if (err instanceof BadCursorError && cursor) return null;
    throw err;
  }
}

/**
 * The sitemap's contractor entries from Postgres (8d): name addresses only, from core's
 * directory enumerator, and whether the cap left anybody out (core asks for one row past
 * it). C2's header records the Firestore sitemap truncating silently at the same 5,000.
 */
export async function contractorSitemapFromPostgres(
  db: Queryer,
): Promise<{ paths: string[]; truncated: boolean }> {
  const { items, truncated } = await contractorSitemap(db);
  return { paths: items.map((e) => `/contractor/${encodeURIComponent(e.slug)}`), truncated };
}
