// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { applicationFromJson, type Application } from "@/lib/models/application";
import {
  cardEdge, chipFromStatus, messagesCustomer, offerTitle, offerUpdatesFor, pillTone, standingOf,
  type CardEdge, type OfferChip, type OfferUpdate, type PillTone,
} from "@/lib/models/myOffers";
import type { OfferRow } from "@/lib/data/me";
import type { MyOffer } from "../../../../backend/core/src/application-read.ts";

/**
 * One card of «عروضي», everything the page draws for it and nothing more (my_offers_page.dart's _OfferCard): what it
 * opens, its title and place, the chip it stands under (its pill and its edge), the offer's terms for the offer line,
 * what the customer did and whose move it is, and whether «مراسلة العميل» is on it. Server-side: of it, only the
 * project's id, the project's line and the quote's status reach a client component (MessageCustomer, WithdrawMyOffer).
 */
export interface MyOfferCard {
  /** The card's identity in the list: the quote's id on the new backend, the document's path on Firebase. */
  key: string;
  /** The project's id on the new backend — the quote's own `requestId`, there whether or not D19 still lists the project:
   *  what «عرضي على هذا المشروع» opens by, «سحب العرض» withdraws by (D14) and «مراسلة العميل» opens the hire's
   *  conversation by (J2 by hire). Null on Firebase. */
  requestId: string | null;
  /** What the whole card opens: «عرضي على هذا المشروع» (`/me/offers/<project>`, the app's MyQuotePage) on the new backend,
   *  as the app opens it for every row, its project gone or not (D2 says which); the project's public page on Firebase. */
  href: string | null;
  title: string;
  /** The project's line (D19's `request.details`, cut to 200 by core), '' where D19 lists no project: J2's summary. */
  projectSummary: string;
  /** The project's city, '' where none is known. */
  location: string;
  /** The customer's name: '' on the new backend, which sends no customer (D19); drawn only where there is one. */
  customerName: string;
  standing: OfferChip;
  pill: PillTone;
  edge: CardEdge;
  /** The offer's terms and standing, read as the app reads them, for the offer line and the updates. */
  quote: Application;
  updates: OfferUpdate[];
  messagesCustomer: boolean;
}

/**
 * D19's offer (core's myOffers) as the app's API build reads it (quotes_api.dart's offerJsonFromApi, then
 * ServiceApplication.fromJson): the terms and the standing, the visit by its moment and status and whether the reader
 * proposed it, the talk in order with each round's side by its role, the milestones by their `stageKey`, the project's
 * line and city. NOT the account ids core's row carries — the contractor's, the visit's proposer's, each round's author's
 * — none of which the card draws: the visit's proposer as `visitProposedByMe` only, a round's author as its role only.
 */
export function applicationFromOffer(o: MyOffer, city: string): Application {
  return {
    ...applicationFromJson({
      contractorPhone: "",
      message: o.message,
      date: o.filedAt,
      status: o.status,
      price: o.price,
      durationDays: o.durationDays,
      validDays: o.validDays,
      materials: o.materials,
      vat: o.vat,
      vatRate: o.vatRate,
      costLabour: o.costLabour,
      costMaterials: o.costMaterials,
      costEquipment: o.costEquipment,
      costOther: o.costOther,
      negotiation: o.negotiation,
      visitAt: o.visit.at ?? "",
      visitStatus: o.visit.status,
      visitProposedBy: "",
      rounds: o.thread.map((r) => ({ by: r.byRole, kind: r.kind, price: r.price, durationDays: r.durationDays, note: r.note, at: r.at })),
      proposedStages: o.proposedStages.map((s) => ({ id: s.stageKey, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note, endsOn: s.endsOn })),
      projectSummary: o.request?.details ?? "",
      projectLocation: city,
      customerName: "",
      // The offer sheet's terms (0501), as the app's offerJsonFromApi passes them: the price as sent (its days the offer's
      // own: a talk moves the price alone), how it is priced, its own lines, when it runs, its warranty.
      filedPrice: o.filedPrice,
      filedDurationDays: o.durationDays,
      priceMode: o.priceMode,
      startsOn: o.startsOn,
      endsOn: o.endsOn,
      priceLines: o.priceLines,
      warranty: o.warranty,
    }),
    apiId: o.id,
    visitProposedByMe: o.visit.proposedByMe,
  };
}

/** One of the visitor's own quotes as «عروضي» draws it on the new backend, `city` the name of its project's city. */
export function offerCardFromMine(o: MyOffer, city: string | null): MyOfferCard {
  const quote = applicationFromOffer(o, city ?? "");
  const standing = standingOf({ chip: o.chip, status: quote.status, lostToHire: o.lostToHire });
  const updates = offerUpdatesFor(quote);
  return {
    key: o.id,
    requestId: o.requestId,
    href: `/me/offers/${encodeURIComponent(o.requestId)}`,
    title: offerTitle(quote.projectSummary, o.filedAt),
    projectSummary: quote.projectSummary,
    location: quote.projectLocation,
    customerName: "",
    standing,
    pill: pillTone(standing),
    edge: cardEdge(standing, updates),
    quote,
    updates,
    messagesCustomer: messagesCustomer(standing, o.requestId),
  };
}

/**
 * A Firebase build's row (the fifty newest documents filed under the visitor's number) as the same card: its standing by
 * its own status (no project state, no chip), titled by its project's date (the row carries no excerpt), opening the
 * project's public page by the address its date makes. No talk, no visit, no conversation by hire and no withdrawal:
 * the row carries none of them, and new work is the new backend's.
 */
export function offerCardFromFirebase(row: OfferRow): MyOfferCard {
  const quote = applicationFromJson({
    contractorPhone: "",
    message: row.message,
    date: row.date,
    status: row.status,
    price: row.price ?? 0,
    durationDays: row.durationDays ?? 0,
    materials: row.materials,
  });
  const standing = chipFromStatus({ status: quote.status, lostToHire: false });
  return {
    key: row.path,
    requestId: null,
    href: row.href,
    title: offerTitle("", row.serviceDate),
    projectSummary: "",
    location: "",
    customerName: "",
    standing,
    pill: pillTone(standing),
    edge: cardEdge(standing, []),
    quote,
    updates: [],
    messagesCustomer: false,
  };
}
