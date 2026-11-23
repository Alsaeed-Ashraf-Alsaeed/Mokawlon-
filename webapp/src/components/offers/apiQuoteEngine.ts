// منصة مقاولون — a contractor's own quote on the new backend (W-2s), as the app's API build sends it (quotes_api.dart's
// fetchMyQuote, fileQuote, withdrawOffer and fileRound): D12, D13, D14 and D15, each by the project's address and
// signed. The doors tell the customer themselves — of a new quote and a withdrawal (0307, 0308), of a round (0262) — and
// time the contractor's response (0040), so nothing here rings anyone. A refusal reads as the app's cubit raises it:
// apiMessage, said as it is.
import { fileRound, roundBody } from "@/lib/api/offers";
import { applicationFromMine, fileMyQuote, myQuote, quoteBody, withdrawMyQuote } from "@/lib/api/quotes";
import { apiMessage } from "@/lib/api/messages";
import { clampRoundNote } from "@/lib/models/application";
import { withStageIds } from "@/lib/stageIds";
import type { QuoteEngine, QuoteStep } from "./quoteEngine";

/** A quote this build did not read from the API has no address to answer by: said before a byte, as the app says it. */
const NO_ADDRESS: QuoteStep = { ok: false, message: "لم يعد هذا العرض متاحًا" };

export const apiQuoteEngine: QuoteEngine = {
  // D12. Nobody signed in is a 401; no quote of the caller's, or no such project, one 404 (the app's fetchMyQuote reads
  // it as none); any other failure is thrown, as fetchMyQuote rethrows it: the caller says the read failed.
  async open(project) {
    const read = await myQuote(project.id);
    if (read.ok) return { me: "", existing: applicationFromMine(read.data) };
    if (read.status === 401) return null;
    if (read.status === 404) return { me: "", existing: null };
    throw new Error(`D12 ${read.status} ${read.error.code}`);
  },

  // D13, then D12 again: the quote as the server now holds it — its address, its standing, and the visit and the
  // negotiation a re-file keeps (the app's sheet reloads the quote the same way). The milestones' keys made unique, their
  // titles trimmed and their notes clamped, as Firebase's writes make them: one key twice is D13's `duplicate_stage`.
  async file(project, _me, draft, existing) {
    const terms = {
      ...draft,
      proposedStages: withStageIds(draft.proposedStages).map((st) => ({ ...st, title: st.title.trim(), note: clampRoundNote(st.note) })),
    };
    const sent = await fileMyQuote(project.id, terms);
    if (!sent.ok) return { ok: false, message: apiMessage(sent.error) };
    const read = await myQuote(project.id);
    if (read.ok) return { ok: true, isNew: sent.data.isNew, quote: applicationFromMine(read.data) };
    // D13 filed it and only the read-back failed (the W-2s review's N1): the quote is on file and the customer told, so
    // it is no refusal — the app's cubit takes D13's answer as the result. The quote is the terms as sent, with D13's
    // address and standing and what a re-file keeps of the one there (its date, its negotiation, its rounds, its visit),
    // as Firebase's path builds its quote from what it wrote; the next open reads the server's.
    return {
      ok: true,
      isNew: sent.data.isNew,
      quote: applicationFromMine({
        ...quoteBody(terms),
        // The days as the server keeps them: the period's, else the offer's own.
        durationDays: terms.durationDays,
        id: sent.data.id,
        status: sent.data.status,
        filedAt: existing?.date ?? "",
        negotiation: existing?.negotiation ?? "none",
        thread: (existing?.rounds ?? []).map((r) => ({ byRole: r.by, kind: r.kind, price: r.price, durationDays: r.durationDays, note: r.note, at: r.at })),
        visitAt: existing?.visitAt ?? "",
        visitStatus: existing?.visitStatus ?? "none",
        ...(existing?.visitProposedByMe !== undefined ? { visitProposedByMe: existing.visitProposedByMe } : {}),
      }),
    };
  },

  async withdraw(project) {
    const sent = await withdrawMyQuote(project.id);
    return sent.ok ? { ok: true } : { ok: false, message: apiMessage(sent.error) };
  },

  // D15 by the quote's own address: an acceptance carries no number (it accepts the counter it answers, 0263), a counter
  // its price and its duration when it states one, the note with any of them (the app's roundToApi) — and the milestones
  // re-split to the round's price, on a counter or an acceptance, never on a refusal (0489: the door saves them with the
  // round, in its savepoint, and refuses a staged offer's price they do not add up to).
  async respond(project, offer, round) {
    if (!offer.apiId) return NO_ADDRESS;
    const sent = await fileRound(project.id, offer.apiId, roundBody({
      kind: round.kind, price: round.price, durationDays: round.durationDays, note: clampRoundNote(round.note),
      ...(round.proposedStages ? { proposedStages: round.proposedStages } : {}),
    }));
    return sent.ok ? { ok: true } : { ok: false, message: apiMessage(sent.error) };
  },
};
