// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { awaitingReview, type AskedServiceStatus } from "@/lib/models/askedService";
import type { OfferRow } from "@/lib/data/me";
import type { MyOffer } from "../../../../backend/core/src/application-read.ts";

/**
 * One of the contractor's own quotes as «عروضي» lists it on the new backend (core's myOffers, D19 — what the API's GET
 * /me/offers answers), as the app's API build reads it for its offers page (quotes_api.dart's offerJsonFromApi): the
 * quote's address, its message, its standing, its price, its duration and its materials, and when it was filed (W-2q).
 * The project is linked by its canonical address, the slug D19's row carries — by its id the public page answers a
 * redirect, and a prefetched redirect looped (the W-2n review's F1) — and only where the public page shows it: not a
 * project awaiting review or turned down, and not one taken down, which D19 lists with no project at all.
 *
 * And on an approved quote, the project's payment schedule by the project's id (`planHref`): the hired contractor's page
 * for it, as the app draws «مراحل المشروع والدفعات» on the project once the quote is approved — on no other quote, and on
 * none whose project D19 no longer lists.
 *
 * And the project's id itself (`requestId`), where «سحب العرض» takes the quote back by it (D14): the same id `planHref`
 * already carries, on any quote whose project D19 lists.
 *
 * WHAT IT LEAVES BEHIND: the account ids core's row carries — the contractor's own, the visit's proposer's — none of
 * which the list draws.
 */
export function offerRowFromMine(o: MyOffer): OfferRow {
  return {
    path: o.id,
    customerPhone: "",
    serviceDate: "",
    message: o.message,
    price: o.price,
    durationDays: o.durationDays,
    materials: o.materials,
    status: o.status,
    date: o.filedAt,
    href: o.request && !awaitingReview(o.request.status as AskedServiceStatus) ? `/requests/${encodeURIComponent(o.request.slug)}` : null,
    planHref: o.request && o.status === "approved" ? `/me/offers/${encodeURIComponent(o.request.id)}/plan` : null,
    requestId: o.request?.id ?? null,
  };
}
