// منصة مقاولون — the marketplace queue on the new backend (W-12d): what a row shows, what a decision sends to the API's
// H11, and what its answer means. ListingQueueApi draws these and decides nothing.
//
// The Firebase half (ListingQueue) is the model: the listings waiting, oldest first, each with what an approval vouches
// for on the row — its photographs, its kind and offer, the price, how much in what unit, the condition, the city and
// the seller — approved («اعتماد») for a run the moderator picks, or refused («رفض») for one of the catalogue's reasons,
// which the seller reads as it is; in its words. On the new backend the decision tells the seller in the same
// transaction (H11's 0243), as the Firebase half's trigger does.
import type { ApiResult } from "../api/client";
import { LISTING_DURATION_DAYS } from "../generated/listingSchema";
import { CONDITION_LABEL } from "./listing";
import { cardOfferLabel, cardPriceLabel, cardTypeLabel, conditionFromCore, priceUnitFromCore } from "./listingCard";
import { decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";

/**
 * One row as the page draws it: only what is shown, so nothing else reaches the browser. No link to the listing's page,
 * as the Firebase half's title has: on the new backend that page reads `listings_live`, approved only, so a listing
 * waiting here would open as «not found».
 */
export interface ListingRowApi {
  id: string;
  title: string;
  description: string;
  cover: string | null;
  photoCount: number;
  typeLabel: string;
  offerLabel: string;
  price: string;
  /** How much, with its unit; null where the seller stated none. */
  quantity: string | null;
  condition: string | null;
  city: string | null;
  sellerName: string;
}

const given = (s: string | null | undefined): string | null => (s && s.trim() ? s.trim() : null);

/** Core's H10 row, narrowed to the row (`ListingRowApi`), labelled as the site's cards label core's listings. */
export function listingRow(
  l: {
    id: string; slug: string; title: string; description: string; categoryKey: string; offerType: string;
    price: number | null; priceText: string; priceUnit: string | null; quantity: number | null; unitKey: string | null;
    unitRaw: string | null; condition: string | null; photos: string[]; sellerName: string;
  },
  city: string | null,
): ListingRowApi {
  const unit = given(l.unitKey) ?? given(l.unitRaw);
  const condition = conditionFromCore(l.condition);
  return {
    id: l.id,
    title: l.title,
    description: l.description,
    cover: l.photos[0] ?? null,
    photoCount: l.photos.length,
    typeLabel: cardTypeLabel({ category: given(l.categoryKey) }),
    offerLabel: cardOfferLabel({ offerType: given(l.offerType) }),
    price: cardPriceLabel({
      priceText: given(l.priceText), price: l.price !== null && l.price > 0 ? l.price : null,
      priceUnit: priceUnitFromCore(l.priceUnit), unit,
    }),
    quantity: l.quantity === null ? null : `${l.quantity} ${unit ?? ""}`.trim(),
    condition: condition === null ? null : CONDITION_LABEL[condition],
    city,
    sellerName: l.sellerName,
  };
}

/** The runs a moderator can choose: the Firebase half's, its default — the composer's own — in the middle. */
export const RUN_OPTIONS = [14, 30, LISTING_DURATION_DAYS, 180] as const;

/** The queue's sentences: the Firebase half's, word for word, and this half's own where that half has none. */
export const LISTING_QUEUE_COPY = {
  empty: "لا توجد عروض بانتظار المراجعة",
  approve: "اعتماد",
  reject: "رفض",
  // MODERATOR-IN-ADVERT (owner, 6 Nov: "when accept or reject show a toast confirmation"): the app's showDoneToast, word
  // for word, drawn where the decided row stood.
  approved: "تم اعتماد العرض",
  rejected: "تم رفض العرض وإبلاغ صاحبه",
  noPhoto: "بدون صورة",
  untitled: "بدون عنوان",
  run: "مدة العرض",
  needsReason: "اختر سبب الرفض — يصل صاحب العرض كما هو.",
  // The app's refusal dialog (listing_queue_api_page.dart's `_ReasonDialog`): the reasons fill a field the moderator may
  // write in, up to 300, with this hint (the parity sweep of 9 Nov found the site's chips with no field).
  noteLabel: "سبب الرفض",
  notePlaceholder: "يصل هذا النص لصاحب العرض — اشرح ما يجب تعديله",
  // The Firebase half's line (ListingQueue.tsx), which that half still draws; the API half says the app's words below.
  failed: "تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف.",
  // The app's words for a decision that could not be taken (listing_queue_api_page.dart's `_decide`): `approve ? … : …`.
  approveFailed: "تعذر اعتماد العرض",
  rejectFailed: "تعذر رفض العرض",
  // This half's own: a listing no longer there for H11 to decide — withdrawn — on its 404. One another moderator
  // decided meanwhile is not refused; the door decides it again (adminDecision, W-12 F1).
  gone: "لم يعد هذا العرض بانتظار المراجعة",
} as const;

/**
 * H11's body, or the sentence that stops it: an approval for its run, which H11 counts from the decision; a refusal for
 * its reason, which the seller reads — and none without one, as the Firebase half refuses to send it.
 */
export function listingDecisionBody(
  status: "approved" | "rejected", reason: string, runDays: number,
): { ok: true; body: { status: "approved"; runDays: number } | { status: "rejected"; note: string } } | { ok: false; message: string } {
  if (status === "approved") return { ok: true, body: { status, runDays } };
  const note = decisionNote(reason);
  return note === null ? { ok: false, message: LISTING_QUEUE_COPY.needsReason } : { ok: true, body: { status, note } };
}

/** H11's answer (`adminDecision`): not waiting any more on 404 alone; a failure in the app's words for the decision taken. */
export function listingDecisionAnswered(r: ApiResult<unknown>, status: "approved" | "rejected"): Decided {
  return answered(
    r, { gone: LISTING_QUEUE_COPY.gone, failed: { approve: LISTING_QUEUE_COPY.approveFailed, reject: LISTING_QUEUE_COPY.rejectFailed } },
    status === "approved",
  );
}
