// منصة مقاولون — what the customer's offers ask of the sign-in the build runs (W-2o): the decision that hires one or turns
// it down, the customer's counter on its negotiation, a visit (by either party), and the project confirmed done. Firebase's
// engine makes the components' own writes; the new backend's asks the API. Chosen by offersChoice.ts.
import type { Application, RoundKind, SiteVisitStatus } from "@/lib/models/application";

/** The project the offers are on: Firebase addresses it by the customer's number and its date, the new backend by its id. */
export interface OffersProject {
  customerPhone: string;
  /** Firebase's document id (the project's date), or the new backend's project id. */
  id: string;
  /** Firebase's notices name the customer; the new backend's doors know them. */
  customerName: string;
}

export type OfferStep = { ok: true } | { ok: false; message: string };

/** The customer's move on an offer's price talk (0489): a new price of their own (`counter`: the price, the days or 0, and
 *  the message the door requires), or an answer to the contractor's latest price — taken (`accepted`, no number of its
 *  own: it accepts the price it answers) or refused (`declined`, a reason optional). A customer's move never carries
 *  milestones: those are the contractor's to re-split. */
export interface OfferRound {
  kind: RoundKind;
  price: number;
  durationDays: number;
  note: string;
}

export interface OffersEngine {
  /** Hires `chosen`: it goes approved, every other undecided offer rejected, the project in progress — one decision,
   *  and the applicants told. `offers` are all the project's, which Firebase's batch decides one by one. */
  approve(project: OffersProject, chosen: Application, offers: Application[]): Promise<OfferStep>;
  /** Turns one offer down, and tells its contractor. */
  reject(project: OffersProject, offer: Application): Promise<OfferStep>;
  /** The customer's counter on the offer's negotiation: a price, a duration (0 for unchanged) and a short reason. It never
   *  touches the offer's status, and the contractor is told. */
  counter(project: OffersProject, offer: Application, round: { price: number; durationDays: number; note: string }): Promise<OfferStep>;
  /** Any move of the customer's on the price talk (0489): a new price, or the contractor's price taken or refused; the
   *  contractor is told by the door. The new backend's alone (D15): a Firebase build has the counter only. */
  respond?(project: OffersProject, offer: Application, round: OfferRound): Promise<OfferStep>;
  /** A visit proposed at `visitAt` (an instant, ISO), or the other side's proposal confirmed or declined, by `myPhone`. */
  setVisit(project: OffersProject, offer: Application, status: Exclude<SiteVisitStatus, "none">, visitAt: string | null, myPhone: string): Promise<OfferStep>;
  /** «تم إنجاز المشروع»: the hired project closed and the contractor credited with the job. `details` titles it;
   *  `contractorPhone` is the hired contractor's, which Firebase credits by (the new backend knows the hire). */
  complete(project: OffersProject, details: string, contractorPhone: string): Promise<OfferStep>;
}

/** The job's title on the contractor's record, as the app makes it (user_cubit.dart's `_excerpt`, max 60). */
export function jobTitle(details: string, max = 60): string {
  const trimmed = details.trim().replace(/\s+/g, " ");
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max)}...`;
}
