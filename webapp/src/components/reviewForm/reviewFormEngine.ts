// منصة مقاولون — what the review form on a contractor's page asks of the sign-in the build runs (W-6a): which of the
// visitor's jobs with this contractor may be reviewed now, and filing one. Firebase's engine makes the form's own
// reads and write; the new backend's asks B7 and F1. Chosen by reviewFormChoice.ts.
import type { ReviewCriteria } from "@/lib/models/reviewCompose";

/** Who is reviewed, as the build's engine addresses them: Firestore's phone, or the new backend's account id. */
export type ReviewSubject = { from: "firestore"; phone: string } | { from: "api"; account: string };

/** A job the visitor may review: the engine's own address for it, and how the form names it. */
export interface ReviewProject { id: string; label: string }

/** What filing came to. A refusal says, where its engine knows: `already` for a review already on record for that job, `again` for a
 *  failure worth another try (no answer, the server's own failure, the meter: the app's sendMayBeTriedAgain), which the form says
 *  and keeps everything written for; any other is a refusal by name, which an opener may say instead (the app's RatingBoxOutcome). */
export type ReviewFiled = { ok: true } | { ok: false; message: string; already?: boolean; again?: boolean };

/** The door an opener files by when it has one of its own (the finished payment plan's: F4, by the project, through the plan's engine,
 *  which reads the contractor off the caller's own hire): the stars, the words and the contractor's four, as the box composed them.
 *  A failure is `again` — said inside the box, which stays open with everything written. */
export type ReviewFile = (rate: number, body: string, criteria: ReviewCriteria) => Promise<ReviewFiled>;

export interface ReviewFormEngine {
  /** The jobs that may be reviewed now, at most MAX_PROJECTS; none for nobody, for one's own profile, or when a read
   *  fails — the form is then not drawn, the safe direction. */
  open(subject: ReviewSubject): Promise<ReviewProject[]>;
  /** Files the review of `project`: the stars, the text cut to MAX_BODY, and the criteria scored (none sent when none
   *  is, as the app sends them). */
  file(subject: ReviewSubject, project: string, rate: number, body: string, criteria: ReviewCriteria): Promise<ReviewFiled>;
}

/** `firestore.rules`' `isString('body', 400)`, and F1's maxLength. */
export const MAX_BODY = 400;

/** How many jobs one pair can have open for review at once. A hire record holding more than this is a pair who have
 *  worked together a lot; the oldest are reachable from the app. Bounds the reads Firebase's engine makes. */
export const MAX_PROJECTS = 10;
