// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «عرضي على هذا المشروع»'s read, on the server, as the app reads the page (my_quote_page.dart's readAgain: the
 * project's state first, then the quote): ONE transaction as the signed-in visitor, with the functions the API's routes
 * call —
 *
 *  1. core's requestById (D2, GET /requests/:id, read as the caller): the project, open or not, and its location, which
 *     the SQL tells the contractor with a live hire on it and nobody else (`siteLocation`, the owner, 16 Nov 2026);
 *  2. core's myQuote (D12, GET /requests/:id/applications/me): the caller's own quote with its rounds in order, and
 *     whether a hire of another quote turned it out (`lostToHire`, 0479);
 *  3. only where there is no quote of the caller's: core's readMe (B1) for whether the caller is a contractor at all
 *     (the app's `_isContractor`), and, for a contractor on an open project, core's myRequestById (D10) for whether the
 *     project is their own (`_isOwner`) — the two readers to whom the app's section offers no quote.
 *
 * Then the place and trade names from the site's catalogues (read once per process, not per page). Read cost: two core
 * reads per view (D2's one statement, D12's two), three or four on a project with no quote of the caller's; nothing in
 * the browser but the cards that ask their own (the rating's F5).
 *
 * Not signed in: `signedOut`, and the page sends the visitor to sign in. A project the caller may not open (pending,
 * refused, deleted): `gone`, one answer for all of them, which the page says as the app's «عروضي» does. Not an id at
 * all: `missing`, nothing asked.
 */
import { asVisitor } from "@/lib/auth/account";
import { applicationFromMine } from "@/lib/api/quotes";
import { places } from "@/lib/data/placeCatalogue";
import { trades } from "@/lib/data/tradeCatalogue";
import { UUID_PATTERN } from "../../../../../backend/core/src/ids.ts";
import { readMe } from "../../../../../backend/core/src/me.ts";
import { myQuote } from "../../../../../backend/core/src/application-write.ts";
import { requestById } from "../../../../../backend/core/src/request-detail.ts";
import { myRequestById } from "../../../../../backend/core/src/request-write.ts";
import type { MyQuote } from "@/lib/models/quoteJourney";
import { myQuotePageOf, type MyQuotePageView, type ProjectRead, type ShownStatus } from "./myQuotePage";

/** A project's id as the API takes one (core's UUID_PATTERN, which D2 and D12 check before their query). */
const AN_ID = new RegExp(UUID_PATTERN);

const SHOWN: readonly ShownStatus[] = ["open", "closed", "inProgress", "completed"];

export type MyQuoteRead = { kind: "signedOut" } | { kind: "missing" } | { kind: "gone" } | { kind: "page"; view: MyQuotePageView };

/** core's D12 row as the page's quote: the app's API build's reading (applicationFromMine), with lostToHire. */
export function quoteFromCore(row: Record<string, unknown>): MyQuote {
  return { ...applicationFromMine(row), lostToHire: row.lostToHire === true };
}

export async function readMyQuotePage(id: string): Promise<MyQuoteRead> {
  if (!AN_ID.test(id)) return { kind: "missing" };
  const found = await asVisitor(async (tx) => {
    const detail = await requestById(tx, id);
    if (!detail) return null;
    const row = await myQuote(tx, id);
    if (row) return { detail, row, contractor: true, own: false };
    const me = await readMe(tx);
    const contractor = me?.role === "contractor";
    // Only where the bar would otherwise offer a first quote: an open project, to a contractor.
    const own = contractor && detail.status === "open" ? (await myRequestById(tx, id)) !== null : false;
    return { detail, row: null, contractor, own };
  });
  if (!found) return { kind: "signedOut" };
  const v = found.value;
  if (!v || !SHOWN.includes(v.detail.status as ShownStatus)) return { kind: "gone" };
  const d = v.detail;
  const [names, tradeNames] = await Promise.all([
    places().cardPlaceNames({ cityId: d.cityId, districtId: d.districtId, districtRaw: null }),
    trades().tradeNames(d.trades),
  ]);
  const project: ProjectRead = {
    id: d.id,
    slug: d.slug,
    details: d.details,
    status: d.status as ShownStatus,
    applicationsCount: d.applicationsCount,
    budgetMin: d.budgetMin,
    budgetMax: d.budgetMax,
    projectTypeKey: d.projectTypeKey,
    contractScope: d.contractScope,
    posterFirstName: d.posterFirstName,
    sitePhotos: d.sitePhotos,
    specs: d.specs,
    siteLocation: d.siteLocation,
    city: names.city,
    district: names.district,
    trades: tradeNames,
  };
  const quote = v.row ? quoteFromCore(v.row as unknown as Record<string, unknown>) : null;
  return { kind: "page", view: myQuotePageOf(project, quote, { contractor: v.contractor, own: v.own, accountId: found.accountId }) };
}
