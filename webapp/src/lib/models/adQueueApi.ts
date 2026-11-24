// منصة مقاولون — the sponsored ads queue on the new backend (W-12c): what a row shows, what a decision sends to the API's
// I11, and what its answer means. AdQueueApi draws these and decides nothing.
//
// The Firebase half (AdQueue) is the model: the pending ads, each shown with its text and photographs, approved
// («اعتماد») or refused («رفض») with a note the advertiser reads, in its words. That half also writes the advertiser's
// notice itself, the one queue with no trigger behind it; on the new backend the decision tells the publisher in the
// same transaction (I11's ad_review, 0253), so this half writes nothing but the decision.
import type { ApiResult } from "../api/client";
import { DECISION_FAILED, decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";

/** One row as the page draws it: only what is shown, so nothing else reaches the browser. */
export interface AdRowApi {
  id: string;
  title: string;
  details: string;
  photos: string[];
  /** The ad's city, by the catalogue's name; null where it names none. */
  place: string | null;
  publisherName: string;
  /** The number the ad itself publishes for contact. */
  contactPhone: string;
}

/** Core's I10 row, narrowed to the row (`AdRowApi`), with the city's name the catalogue gives it. */
export function adRow(
  a: { id: string; title: string; details: string; photos: { url: string }[]; publisherName: string; contactPhone: string | null },
  place: string | null,
): AdRowApi {
  return {
    id: a.id, title: a.title, details: a.details, photos: a.photos.map((p) => p.url), place,
    publisherName: a.publisherName, contactPhone: a.contactPhone ?? "",
  };
}

/** The queue's sentences: the Firebase half's, word for word, and this half's own where that half has none. */
export const AD_QUEUE_COPY = {
  empty: "لا توجد إعلانات بانتظار المراجعة",
  approve: "اعتماد",
  reject: "رفض",
  // MODERATOR-IN-ADVERT (owner, 6 Nov: "when accept or reject show a toast confirmation"): the app's showDoneToast, word
  // for word, drawn where the decided row stood.
  approved: "تم اعتماد الإعلان",
  rejected: "تم رفض الإعلان وإبلاغ صاحبه",
  // The app's refusal dialog (ad_queue_api_page.dart's `_ReasonDialog`): its title, its hint, its button. The reason is
  // asked for on a refusal only, and may be left empty, as there.
  noteLabel: "سبب الرفض",
  notePlaceholder: "يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله",
  // The Firebase half's line (AdQueue.tsx), which that half still draws; the API half says the app's words below.
  failed: DECISION_FAILED,
  // The app's words for a decision that could not be taken (ad_queue_api_page.dart's `_decide`): `approve ? … : …`.
  approveFailed: "تعذر اعتماد الإعلان",
  rejectFailed: "تعذر رفض الإعلان",
  // This half's own: an ad no longer there for I11 to decide — withdrawn — on its 404. One another moderator
  // decided meanwhile is not refused; the door decides it again (adminDecision, W-12 F1).
  gone: "لم يعد هذا الإعلان بانتظار المراجعة",
} as const;

/**
 * I11's body: the verdict, and the note on a refusal only — an approval sends none, as the app's `_approve` sends none
 * (the parity sweep of 9 Nov found the site's approval carrying whatever was typed in the refusal's field). The run is
 * the API's default, 0100's thirty days, as the Firebase half sets none.
 */
export function adDecisionBody(status: "approved" | "rejected", note: string): { status: "approved" | "rejected"; note: string | null } {
  return { status, note: status === "rejected" ? decisionNote(note) : null };
}

/** I11's answer (`adminDecision`): not waiting any more on 404 alone — I11 refuses nothing else by name; a failure in the app's words. */
export function adDecisionAnswered(r: ApiResult<unknown>, status: "approved" | "rejected"): Decided {
  return answered(
    r, { gone: AD_QUEUE_COPY.gone, failed: { approve: AD_QUEUE_COPY.approveFailed, reject: AD_QUEUE_COPY.rejectFailed } }, status === "approved",
  );
}
