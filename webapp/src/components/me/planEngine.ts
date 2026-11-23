// منصة مقاولون — what a project's payment plan asks of the sign-in the build runs (W-2p): the customer's first draft and
// a milestone's due date (one draft of the milestones, each by its key), a move of one milestone, and the contractor's
// photographs on one. Firebase's engine makes the board's own writes; the new backend's asks the API. Chosen by
// planChoice.ts.
import type { ProjectPlan, ProjectStage, StageStatus } from "@/lib/models/projectPlan";
import type { ReviewCriteria } from "@/lib/models/reviewCompose";

/** The project the plan is on: Firebase addresses it by the customer's number and its date, the new backend by its id. */
export interface PlanProject {
  customerPhone: string;
  /** Firebase's document id (the project's date), or the new backend's project id. */
  id: string;
}

/** One milestone as a draft carries it: its key, its title, its amount, and its due date when it has one. */
export interface StageDraft {
  id: string;
  title: string;
  amount: number;
  dueAt: string;
}

export type PlanStep = { ok: true } | { ok: false; message: string };

/** What a rating's send came to at the engine (the app's ApiPlanStore.rate): on record, or not, in the plan's words, and whether it is
 *  worth another try (no answer, the server's own fault, a meter: `again`) or a refusal by name, which would say the same again. */
export type RatingStep = { ok: true } | { ok: false; message: string; again: boolean };

/** What a move carries besides its status: the note, and a submission's evidence as E5's upload ids. */
export interface MoveStep {
  note: string;
  uploads?: string[];
}

export interface PlanEngine {
  /**
   * The plan drafted, or redrafted with its milestones as given (each matched by its key). `first` is the plan the board
   * creates, with the contractor it is stamped with on Firebase (the new backend knows the hire).
   */
  save(project: PlanProject, stages: StageDraft[], first: { contractorPhone: string; contractorName: string } | null): Promise<PlanStep>;
  /** One milestone moved to `next`, by the reader, with the note the move carries (the app asks for one on a submission
   *  and on a send-back; '' otherwise) and, on the new backend, the photographs a submission attaches first (E5 upload
   *  ids, the whole set); the other party is told. */
  move(project: PlanProject, plan: ProjectPlan, stage: ProjectStage, next: StageStatus, step?: MoveStep): Promise<PlanStep>;
  /** The contractor's photographs on a milestone they are submitting. */
  setPhotos(project: PlanProject, stage: ProjectStage, photos: string[]): Promise<PlanStep>;
  /** E6 (owner, 8 Nov: "Add «حذف الخطة»"): the customer's schedule deleted, before the contractor accepts it and while
   *  every milestone is pending; the contractor is told. The new backend's alone. */
  close(project: PlanProject): Promise<PlanStep>;
  /** E7 (owner, 8 Nov: "the contractor should accept it otherwise it should be the same"): the customer asks to delete a
   *  schedule the contractor agreed to; the contractor is told and answers. The new backend's alone. */
  askClose(project: PlanProject): Promise<PlanStep>;
  /** E7: the customer takes that ask back; the contractor is told. */
  withdrawClose(project: PlanProject): Promise<PlanStep>;
  /** E3: the contractor accepts the schedule at the version the board drew; the customer is told. The new backend's
   *  alone. */
  accept(project: PlanProject, plan: ProjectPlan): Promise<PlanStep>;
  /** E7: the contractor answers the customer's ask — `agree` deletes the schedule, a refusal leaves it as it is; the
   *  customer is told either way. The new backend's alone. */
  answerClose(project: PlanProject, agree: boolean, reason?: string): Promise<PlanStep>;
  /** F4: on a finished schedule, the reader rates the other party, one to five stars, what they wrote, if anything, and
   *  the detailed scores of the rated side's box (the caller keeps only that side's four: `ratingCriteriaFor`); the door
   *  tells them. A rating already on record (written through the profile's composer, or from a page left open) is a
   *  success: the say is on record. The new backend's alone. */
  rate(project: PlanProject, stars: number, body?: string, criteria?: ReviewCriteria): Promise<RatingStep>;
}

/** The plan's cap on milestones (ProjectPlan.maxStages, E2's maxItems) and on one milestone's amount (ProjectStage's). */
export const MAX_PLAN_STAGES = 30;
export const MAX_STAGE_AMOUNT = 100000000;
