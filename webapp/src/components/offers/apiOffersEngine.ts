// منصة مقاولون — the customer's offers on the new backend (W-2o), as the app's API build sends them (quotes_api.dart's
// approve, fileRound and setVisit; requests_writes.dart's complete): D16, D15 (the customer's moves on the price talk, 0489), D17 and D6, each
// by the quote's and the project's addresses. The doors tell the other party themselves — the applicants of a hire (0259), the other side of a
// round or a visit (0262), the hire of a completion (0300) — so nothing here rings anyone. A refusal reads as the app
// reads each: a hire's, a round's and a visit's by apiMessage (the cubit raises it as said), a completion's by
// kApiMessages over the reason, else the app's line.
import type { ApiError } from "@/lib/api/client";
import { SIGN_IN_MESSAGES, apiMessage } from "@/lib/api/messages";
import { completeProject, decideOffer, fileRound, roundBody, setVisit } from "@/lib/api/offers";
import { clampRoundNote, type Application } from "@/lib/models/application";
import { jobTitle, type OfferRound, type OfferStep, type OffersEngine, type OffersProject } from "./offersEngine";

/** The app's line for a completion its table does not name (applications_section.dart's _confirmComplete). */
export const COMPLETE_FAILED = "تعذر تأكيد الإنجاز، حاول مرة أخرى";

/** An offer this build did not read from the API has no address to act by: said before a byte, as the app says it. */
const NO_ADDRESS: OfferStep = { ok: false, message: "لم يعد هذا العرض متاحًا" };

const done = (sent: { ok: true } | { ok: false; error: ApiError }): OfferStep =>
  sent.ok ? { ok: true } : { ok: false, message: apiMessage(sent.error) };

/** D15, the customer's move on the price talk (0489), as the app's cubit files it: the note bounded as the door counts it
 *  (clampRoundNote: trimmed, its spaces collapsed, 280 code points), a counter with the numbers it states, an acceptance
 *  and a refusal with none (roundToApi), and never milestones — those are the contractor's. */
async function respond(project: OffersProject, offer: Application, round: OfferRound): Promise<OfferStep> {
  if (!offer.apiId) return NO_ADDRESS;
  return done(await fileRound(project.id, offer.apiId, roundBody({
    kind: round.kind, price: round.price, durationDays: round.durationDays, note: clampRoundNote(round.note),
  })));
}

export const apiOffersEngine: OffersEngine = {
  async approve(project, chosen) {
    if (!chosen.apiId) return NO_ADDRESS;
    return done(await decideOffer(project.id, chosen.apiId, "approved"));
  },

  async reject(project, offer) {
    if (!offer.apiId) return NO_ADDRESS;
    return done(await decideOffer(project.id, offer.apiId, "rejected"));
  },

  async counter(project, offer, round) {
    return respond(project, offer, { kind: "counter", ...round });
  },

  respond,

  async setVisit(project, offer, status, visitAt) {
    if (!offer.apiId) return NO_ADDRESS;
    return done(await setVisit(project.id, offer.apiId, status, visitAt));
  },

  async complete(project, details) {
    const sent = await completeProject(project.id, jobTitle(details));
    if (sent.ok) return { ok: true };
    const key = typeof sent.error.reason === "string" ? sent.error.reason : sent.error.code;
    return { ok: false, message: Object.hasOwn(SIGN_IN_MESSAGES, key) ? SIGN_IN_MESSAGES[key] : COMPLETE_FAILED };
  },
};
