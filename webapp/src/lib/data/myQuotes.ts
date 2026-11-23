// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { applicationFromJson } from "@/lib/models/application";
import type { ProjectOffer } from "@/lib/models/projectOffers";
import type { ListedQuote } from "../../../../backend/core/src/application-read.ts";

/**
 * One quote on the visitor's own project (core's listQuotes, D11 — what the API's GET /requests/:id/applications
 * answers), as the app's API build reads it for the customer's offers (quotes_api.dart's quoteRowJsonFromApi and
 * threadFromApi), into the site's offer (W-2o): the quote's address, the contractor's name and photo, the terms and the
 * standing, the cost lines (the quote's parties read them), the staged bid, the visit — whose proposer is said only as
 * «the reader's own or not» — and the negotiation, each round by its side's role.
 *
 * WHAT IT LEAVES BEHIND, ON PURPOSE: core's row carries the visit's proposer and each round's mover as account ids,
 * which the API's serialiser drops (QUOTE_ROW, ROUND_OUT) and which this keeps out of the offer the page hands its
 * client component — whatever crosses into it is written into the page. No phone either: the new backend sends none,
 * so what the card keys on a phone is not drawn for a quote from it (the app's CustomerQuotes, divergence 1).
 *
 * WHAT IT KEEPS: the contractor's account (`contractor.id`), which the API's QUOTE_ROW answers the customer too, and
 * which «مراسلة» on the offer opens a conversation by (J2 by account, W-14c), as the app's API build opens one
 * (applications_section.dart's _chatParty).
 *
 * AND WHAT DESIGN C DRAWS BESIDE IT (01541695, 22b6aef7): the contractor's stars, the overall and its count (0456), the
 * fair score «الأفضل تقييماً» orders by, and whether a hire of another quote turned this one out (0479) — read as the
 * app's quoteRowJsonFromApi and `_stars` read them: no stars unless one to five from at least one rating, and no fair
 * score without stars.
 */
export function applicationFromQuote(q: ListedQuote): ProjectOffer {
  return {
    ...applicationFromJson({
      contractorPhone: "", contractorName: q.contractor.name, contractorImageUrl: q.contractor.imageUrl,
      message: q.message, date: q.filedAt, status: q.status, price: q.price, durationDays: q.durationDays,
      validDays: q.validDays, materials: q.materials, vat: q.vat, vatRate: q.vatRate,
      costLabour: q.costLabour, costMaterials: q.costMaterials, costEquipment: q.costEquipment, costOther: q.costOther,
      visitAt: q.visit.at ?? "", visitStatus: q.visit.status, visitProposedBy: "",
      negotiation: q.negotiation,
      // The offer sheet's terms (0501), as the app's quoteRowJsonFromApi passes them (myOffers.ts says why).
      filedPrice: q.filedPrice, filedDurationDays: q.durationDays, priceMode: q.priceMode, startsOn: q.startsOn,
      endsOn: q.endsOn, priceLines: q.priceLines, warranty: q.warranty,
      rounds: q.thread.map((r) => ({ by: r.byRole, kind: r.kind, price: r.price, durationDays: r.durationDays, note: r.note, at: r.at })),
      proposedStages: q.proposedStages.map((s) => ({ id: s.stageKey, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note, endsOn: s.endsOn })),
    }),
    apiId: q.id,
    contractorId: q.contractor.id,
    visitProposedByMe: q.visit.proposedByMe,
    ...starsOf(q.contractor.overall, q.contractor.fair),
    lostToHire: q.lostToHire === true,
    contractorSlug: q.contractor.slug ?? "",
  };
}

/** The app's `_stars` and `_finite` (service_application_model.dart). */
function starsOf(overall: { count: number; avg: number | null } | undefined, fair: number | null | undefined):
  Pick<ProjectOffer, "contractorRating" | "contractorRatingCount" | "contractorFair"> {
  const avg = overall?.avg;
  const count = overall?.count ?? 0;
  const rated = typeof avg === "number" && Number.isFinite(avg) && avg >= 1 && avg <= 5 && count >= 1;
  return rated
    ? { contractorRating: avg, contractorRatingCount: Math.trunc(count), contractorFair: typeof fair === "number" && Number.isFinite(fair) ? fair : null }
    : { contractorRating: null, contractorRatingCount: 0, contractorFair: null };
}
