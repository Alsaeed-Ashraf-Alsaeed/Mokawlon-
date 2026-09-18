// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A contractor's page, from whichever database public pages read (8c). The page holds a
 * `ContractorDetailView` and cards, and nothing else. The Postgres half is
 * `contractorPagePostgres.ts`.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { decodeSegment } from "@/lib/safe";
import { detailFromUser, type ContractorDetailView } from "@/lib/models/contractorDetail";
import type { ContractorCardView } from "@/lib/models/contractorCard";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { getContractor, listReviews } from "./contractors";
import { listContractorCards } from "./contractorCards";
import { contractorPageFromPostgres, type ContractorPageResult } from "./contractorPagePostgres";
import { relatedFrom } from "./contractorRelated";

export type { ContractorPageResult };

export async function loadContractorPage(segment: string): Promise<ContractorPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    return contractorPageFromPostgres(await publicReader(), places(), trades(), decodeSegment(segment));
  }
  const phone = decodeSegment(segment);
  const worker = await getContractor(phone);
  if (!worker) return { kind: "missing" };
  return { kind: "page", view: detailFromUser(worker, await listReviews(worker.phone)) };
}

/** The related rail: see `contractorRelated.ts`. */
export async function relatedContractors(view: ContractorDetailView): Promise<ContractorCardView[]> {
  return relatedFrom(view, listContractorCards);
}
