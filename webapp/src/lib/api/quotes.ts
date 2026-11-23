// منصة مقاولون — a contractor's own quote on a project, on the new backend (W-2s), as the app's API build sends it
// (mobile-app/lib/data/api/quotes_api.dart's fetchMyQuote, fileQuote and withdrawOffer): D12 reads it, D13 files it or
// re-files the one there and D14 takes it back — each by the project's address and signed: the quote is the caller's,
// and the API knows the caller from the session, never from a phone in a path. Each answers by the API's error model;
// its words are the engine's.
import { apiGet, apiRequest, type ApiResult } from "./client";
import { applicationFromJson, type Application, type ProposedStage, type QuotePriceLine, type QuotePriceMode } from "@/lib/models/application";

const mine = (project: string) => `/requests/${encodeURIComponent(project)}/applications/me`;

type Json = Record<string, unknown>;
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => typeof x === "object" && x !== null) : []);

/**
 * D12's quote as the site's offer — the app's quoteJsonFromApi, key for key: the quote's address (what a round and a
 * visit are filed by), the terms, the standing and the cost lines, filedAt as the date, a visit with no moment as none,
 * whether the reader proposed the visit (`visitProposedByMe`, relative to the caller: the API sends no proposer), the
 * negotiation in order with each round's side by its role, and the staged bid with each `stageKey` as the milestone's
 * id; and `lostToHire` (0479: a hire of another quote turned it out — the bar's «لم يتم اختيار عرضك»), only when it is
 * so. No phone: the API sends none, and the quote is the caller's own.
 */
export function applicationFromMine(q: Json): Application & { lostToHire?: boolean } {
  return {
    ...applicationFromJson({
      contractorPhone: "",
      message: q.message, date: q.filedAt, status: q.status, price: q.price, durationDays: q.durationDays,
      validDays: q.validDays, materials: q.materials, vat: q.vat, vatRate: q.vatRate,
      costLabour: q.costLabour, costMaterials: q.costMaterials, costEquipment: q.costEquipment, costOther: q.costOther,
      negotiation: q.negotiation, visitAt: q.visitAt ?? "", visitStatus: q.visitStatus ?? "none", visitProposedBy: "",
      rounds: list(q.thread).map((r) => ({ by: r.byRole, kind: r.kind, price: r.price, durationDays: r.durationDays, note: r.note, at: r.at })),
      proposedStages: list(q.proposedStages).map((s) => ({ id: s.stageKey, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note, endsOn: s.endsOn })),
      // The offer sheet's terms (0501): how it is priced, its own lines, when it runs, its warranty.
      priceMode: q.priceMode, priceLines: list(q.priceLines), startsOn: q.startsOn, endsOn: q.endsOn, warranty: q.warranty,
      // What the offer was FILED at before a talk moved it (0501's `filedPrice`; the card strikes it beside the price that
      // stands), and its days: 0501 keeps none of its own as sent (a talk moves the price alone, never the period), so the
      // days as sent are the offer's own. Written only where the server sent a price, as the app's quoteJsonFromApi writes
      // them.
      ...(q.filedPrice != null ? { filedPrice: q.filedPrice } : {}),
      ...(q.filedDurationDays != null
        ? { filedDurationDays: q.filedDurationDays }
        : q.filedPrice != null ? { filedDurationDays: q.durationDays ?? 0 } : {}),
    }),
    apiId: typeof q.id === "string" ? q.id : "",
    ...(typeof q.visitProposedByMe === "boolean" ? { visitProposedByMe: q.visitProposedByMe } : {}),
    ...(q.lostToHire === true ? { lostToHire: true } : {}),
  };
}

/** A quote's terms, as the sheet sends them (the app's `applyToAskedServiceFromCubit` over QuoteSheetValues): the message,
 *  the price and how it is set, the priced lines, the period (both days or '' and ''), the days (the period's, else an
 *  older offer's own), the warranty and the milestones with their end dates. */
export interface QuoteDraft {
  message: string;
  price: number;
  priceMode: QuotePriceMode;
  priceLines: QuotePriceLine[];
  startsOn: string;
  endsOn: string;
  durationDays: number;
  warranty: string;
  proposedStages: ProposedStage[];
}

/** A quote as D13 takes it — the app's quoteDraftToApi, key for key the API's QuoteDraft, and nothing about its standing.
 *  The body is `additionalProperties: false`, so a key more is a 400 rather than a key ignored. The offer sheet's shape
 *  (0501; the owner, 20 Nov 2026): the period null and null when there is none (which clears a stored one), the days sent
 *  only where there is no period, as the length of an older offer; nothing of tax, validity, «شروط السعر» or the four
 *  fixed cost lines, whose defaults the server writes. A milestone's end date only when it has one: one sent without it
 *  keeps the date stored under its key (`stagesToApi`). */
export function quoteBody(d: QuoteDraft): Json {
  const period = d.startsOn !== "" && d.endsOn !== "";
  return {
    message: d.message,
    price: d.price,
    priceMode: d.priceMode,
    priceLines: d.priceLines.map((l) => ({ label: l.label, amount: l.amount })),
    startsOn: period ? d.startsOn : null,
    endsOn: period ? d.endsOn : null,
    ...(period ? {} : { durationDays: d.durationDays }),
    warranty: d.warranty,
    proposedStages: d.proposedStages.map((s) => ({
      stageKey: s.id, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note,
      ...(s.endsOn ? { endsOn: s.endsOn } : {}),
    })),
  };
}

/** GET …/applications/me (D12): the caller's own quote, or 404 — no quote of theirs, or no such project: one answer. */
export function myQuote(project: string, fetcher?: typeof fetch): Promise<ApiResult<Json>> {
  return apiGet<Json>(mine(project), fetcher);
}

/** PUT …/applications/me (D13): file it, or re-file the one there; `isNew` says which. The door tells the customer of
 *  a new one and times the response in the save's own transaction (0307, 0308). */
export function fileMyQuote(project: string, draft: QuoteDraft, fetcher?: typeof fetch): Promise<ApiResult<{ id: string; isNew: boolean; status: string }>> {
  return apiRequest<{ id: string; isNew: boolean; status: string }>("PUT", mine(project), quoteBody(draft), fetcher);
}

/** DELETE …/applications/me (D14): take it back while the customer has not decided; the door tells them (0307). */
export function withdrawMyQuote(project: string, fetcher?: typeof fetch): Promise<ApiResult<unknown>> {
  return apiRequest<unknown>("DELETE", mine(project), undefined, fetcher);
}
