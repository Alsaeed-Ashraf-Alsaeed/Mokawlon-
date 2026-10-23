// منصة مقاولون — what a contractor's own quote asks of the sign-in the build runs (W-2s): who is signed in and their quote
// on the project, the quote filed or re-filed, taken back, and the contractor's answer to the customer's counter.
// Firebase's engine makes the form's own writes; the new backend's asks the API. Chosen by quoteChoice.ts.
import type { QuoteDraft } from "@/lib/api/quotes";
import type { Application, RoundKind } from "@/lib/models/application";

/** The project quoted on: Firebase addresses it by the customer's number and its date, the new backend by its id. */
export interface QuoteProject {
  /** The customer's number on Firebase; "" on the new backend, which sends none. */
  customerPhone: string;
  /** Firebase's document id (the project's date), or the new backend's project id. */
  id: string;
  /** Copied onto a Firebase offer for «عروضي» and the customer's card; the new backend reads them from the project. */
  customerName: string;
  projectSummary: string;
  projectLocation: string;
}

export type QuoteStep = { ok: true } | { ok: false; message: string };

/** The terms of an answer to the customer's counter: taken, refused, or a counter of the contractor's own. */
export interface QuoteRound {
  kind: RoundKind;
  /** The counter's price; on an acceptance, the standing price Firebase's offer takes. */
  price: number;
  /** The counter's duration in days, 0 for unchanged. */
  durationDays: number;
  note: string;
}

export interface QuoteEngine {
  /** Who is signed in and their quote on the project. Null for nobody; `me` is the number on Firebase and "" on the new
   *  backend, which knows the caller; `existing` null for no quote, or for a read that failed — an empty form still works. */
  open(project: QuoteProject): Promise<{ me: string; existing: Application | null } | null>;
  /** Files the quote, or re-files the one there, and says which; `quote` is the quote as it now stands. */
  file(project: QuoteProject, me: string, draft: QuoteDraft, existing: Application | null):
    Promise<{ ok: true; isNew: boolean; quote: Application } | { ok: false; message: string }>;
  /** Takes it back; the customer is told. */
  withdraw(project: QuoteProject, me: string, existing: Application): Promise<QuoteStep>;
  /** The contractor's answer to the customer's counter; the customer is told. */
  respond(project: QuoteProject, offer: Application, round: QuoteRound): Promise<QuoteStep>;
}
