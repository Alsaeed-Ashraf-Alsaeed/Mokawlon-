// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A request's page, from whichever database public pages read (7b). The page holds a
 * `RequestDetailView` and nothing else. The Postgres half is `requestPagePostgres.ts`.
 *
 * ## A request awaiting review, or refused, has no page on either database
 *
 * The Firestore page answers 404 for both — the URL is only the date and so is guessable,
 * and to everyone but its owner the request does not exist yet; its owner reads it on
 * «طلباتي». `request_board` excludes them as well, so postgres mode inherits the same
 * answer without a second rule. Unlike the marketplace (6b) there is no seller's view to
 * preserve here: the request page never had one.
 */
import { publicReadsFrom } from "@/lib/postgres/mode";
import { publicReader } from "@/lib/postgres/reader";
import { awaitingReview, parseRequestSlug } from "@/lib/models/askedService";
import { detailFromRequest } from "@/lib/models/requestDetail";
import { places } from "./placeCatalogue";
import { trades } from "./tradeCatalogue";
import { getRequestByDate } from "./requests";
import { requestPageFromPostgres, type RequestPageResult } from "./requestPagePostgres";

export type { RequestPageResult };

export async function loadRequestPage(segment: string): Promise<RequestPageResult> {
  if (publicReadsFrom(process.env) === "postgres") {
    return requestPageFromPostgres(await publicReader(), places(), trades(), segment);
  }
  const date = parseRequestSlug(segment);
  if (!date) return { kind: "missing" };
  const r = await getRequestByDate(date);
  if (!r || awaitingReview(r.status)) return { kind: "missing" };
  return { kind: "page", view: detailFromRequest(r) };
}
