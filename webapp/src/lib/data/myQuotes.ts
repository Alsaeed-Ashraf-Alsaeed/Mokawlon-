// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { applicationFromJson, type Application } from "@/lib/models/application";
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
 */
export function applicationFromQuote(q: ListedQuote): Application {
  return {
    ...applicationFromJson({
      contractorPhone: "", contractorName: q.contractor.name, contractorImageUrl: q.contractor.imageUrl,
      message: q.message, date: q.filedAt, status: q.status, price: q.price, durationDays: q.durationDays,
      validDays: q.validDays, materials: q.materials, vat: q.vat, vatRate: q.vatRate,
      costLabour: q.costLabour, costMaterials: q.costMaterials, costEquipment: q.costEquipment, costOther: q.costOther,
      visitAt: q.visit.at ?? "", visitStatus: q.visit.status, visitProposedBy: "",
      negotiation: q.negotiation,
      rounds: q.thread.map((r) => ({ by: r.byRole, kind: r.kind, price: r.price, durationDays: r.durationDays, note: r.note, at: r.at })),
      proposedStages: q.proposedStages.map((s) => ({ id: s.stageKey, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note })),
    }),
    apiId: q.id,
    contractorId: q.contractor.id,
    visitProposedByMe: q.visit.proposedByMe,
  };
}
