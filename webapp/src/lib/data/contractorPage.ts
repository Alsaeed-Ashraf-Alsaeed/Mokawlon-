// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor's page, from whichever database public pages read (8c). The page holds a
 * `ContractorDetailView` and cards, and nothing else. The Postgres half is
 * `contractorPagePostgres.ts`.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { decodeSegment } from "@/lib/safe";
import { detailFromUser, type ContractorDetailView, type PortfolioView, type ReviewView } from "@/lib/models/contractorDetail";
import type { ContractorCardView } from "@/lib/models/contractorCard";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { allContractorPhones, getContractor, listReviews } from "./contractors";
import { listContractorCards } from "./contractorCards";
import {
  contractorPageFromPostgres, contractorRatingsFromPostgres, contractorReviewsFromPostgres, contractorSitemapFromPostgres, contractorWorksFromPostgres,
  reviewsPage, worksPage, type ContractorPageResult, type ContractorRatingsResult, type ContractorReviewsResult, type ContractorWorksResult,
} from "./contractorPagePostgres";
import { relatedFrom } from "./contractorRelated";

export type { ContractorPageResult, ContractorRatingsResult, ContractorReviewsResult, ContractorWorksResult };

export async function loadContractorPage(segment: string): Promise<ContractorPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    return contractorPageFromPostgres(await publicReader(), places(), trades(), decodeSegment(segment));
  }
  const phone = decodeSegment(segment);
  const worker = await getContractor(phone);
  if (!worker) return { kind: "missing" };
  return { kind: "page", view: detailFromUser(worker, await listReviews(worker.phone)) };
}

/**
 * The list of every review of one contractor (B2), from Postgres only. A page that reads Firestore draws the twelve it
 * reads and links nowhere (`ContractorDetailView.allReviews`), so the list is missing there.
 */
export async function loadContractorReviews(segment: string, cursor: string | null): Promise<ContractorReviewsResult> {
  if (publicReadsFrom(process.env) !== "postgres") return { kind: "missing" };
  return contractorReviewsFromPostgres(await publicReader(), decodeSegment(segment), cursor);
}

/** Whose ratings `/contractor/<slug>/reviews` shows (the public ratings page, S-C1), from Postgres only. */
export async function loadContractorRatings(segment: string): Promise<ContractorRatingsResult> {
  if (publicReadsFrom(process.env) !== "postgres") return { kind: "missing" };
  return contractorRatingsFromPostgres(await publicReader(), decodeSegment(segment));
}

/** The list's next page, after `cursor` (its «عرض المزيد»); `null` for a cursor C3 refuses, or off Postgres. */
export async function moreContractorReviews(
  accountId: string, cursor: string,
): Promise<{ reviews: ReviewView[]; nextCursor: string | null } | null> {
  if (publicReadsFrom(process.env) !== "postgres") return null;
  return reviewsPage(await publicReader(), accountId, cursor);
}

/**
 * The list of every work of one contractor (B2), from Postgres only, as the reviews' list. A page that reads Firestore
 * draws every work it holds and links nowhere (`ContractorDetailView.allWorks`), so the list is missing there.
 */
export async function loadContractorWorks(segment: string, cursor: string | null): Promise<ContractorWorksResult> {
  if (publicReadsFrom(process.env) !== "postgres") return { kind: "missing" };
  return contractorWorksFromPostgres(await publicReader(), decodeSegment(segment), cursor);
}

/** The list's next page, after `cursor` (its «عرض المزيد»); `null` for a cursor C4 refuses, or off Postgres. */
export async function moreContractorWorks(
  accountId: string, cursor: string,
): Promise<{ works: PortfolioView[]; nextCursor: string | null } | null> {
  if (publicReadsFrom(process.env) !== "postgres") return null;
  return worksPage(await publicReader(), accountId, cursor);
}

/** The related rail: see `contractorRelated.ts`. */
export async function relatedContractors(view: ContractorDetailView): Promise<ContractorCardView[]> {
  return relatedFrom(view, listContractorCards);
}

/**
 * The sitemap's contractor pages, from the database public pages read (8d). On Postgres,
 * name addresses only: the Firestore sitemap listed every contractor by phone, and on the
 * new platform no address carries one (owner, 18 September 2026). The live sitemap is
 * unchanged.
 */
export async function contractorSitemapPaths(): Promise<string[]> {
  if (publicReadsFrom(process.env) === "postgres") {
    const { paths, truncated } = await contractorSitemapFromPostgres(await publicReader());
    if (truncated) console.warn(`sitemap: the contractor directory filled the cap of ${paths.length}; the rest are not listed`);
    return paths;
  }
  return (await allContractorPhones()).map((phone) => `/contractor/${encodeURIComponent(phone)}`);
}
