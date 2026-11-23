// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The staged payment plan, ported from
 * `mobile-app/lib/data/models/project_plan_model.dart`.
 *
 * No money moves through the product. This is a **shared record**, and its whole
 * protection is that both parties read the same document, so neither can change
 * it without the other seeing. The rules cannot tell the customer from the
 * contractor from a stranger — there is one `plan/agreement` document per
 * project and `allow create, update: if sizeOk() && planId == 'agreement' && …`
 * — so the shape is bounded and the honesty comes from visibility.
 */
import { asNum, asString } from "./parse";
import { CONTRACTOR_CRITERIA, CUSTOMER_CRITERIA, type ReviewCriteria } from "./reviewCompose";

export type StageStatus = "pending" | "inProgress" | "submitted" | "approved" | "paid";

/** Order matters: advancement is index-based, not name-based. */
export const STAGE_ORDER: StageStatus[] = [
  "pending",
  "inProgress",
  "submitted",
  "approved",
  "paid",
];

export const STAGE_STATUS_LABEL: Record<StageStatus, string> = {
  pending: "لم تبدأ",
  inProgress: "قيد التنفيذ",
  submitted: "بانتظار اعتماد العميل",
  approved: "معتمدة",
  paid: "تم السداد",
};

/**
 * `ProjectStage.maxNoteLength`. **280, not 200** — the app truncates on read as
 * well as on write, so a lower cap here silently shortens notes the app wrote
 * and stored in full, and the shortened copy is what gets written back on the
 * next stage move. Reading a document must never quietly destroy part of it.
 */
/** A milestone's note at most (ProjectStage.maxNoteLength): what a move's note is cut to, and the field's own cap. */
export const MAX_NOTE = 280;
/** What a finished schedule's rating may say (F4's `body`, the app's kMaxReviewBodyChars), and a refusal of the
 *  customer's ask to delete an agreed schedule (E7's `reason`, 0386). */
export const MAX_RATING_BODY = 400;
export const MAX_REFUSE_REASON = 300;
const clampNote = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, MAX_NOTE);

export interface ProjectStage {
  /** The milestone's key — what a redraft matches it by. */
  id: string;
  /** On the new backend, the milestone's own id, which a move is addressed to (E4); absent on Firebase (W-2p). */
  apiId?: string;
  /** On the new backend, a milestone added after the project was handed over (G6, 0381: «أعمال إضافية بعد التسليم»);
   *  the API says which, and only its own save sets it. Absent on Firebase. */
  afterHandover?: boolean;
  title: string;
  amount: number;
  status: StageStatus;
  updatedAt: string;
  note: string;
  /** ISO-8601, or "" when unset. Display and ordering only — nothing queries
   *  it, and there is deliberately no scheduled job watching for late stages:
   *  that would be an unbounded daily scan for a badge this page computes for
   *  free. */
  dueAt: string;
  /** Up to `MAX_STAGE_PHOTOS` photographs of the finished work. Attached when
   *  the stage is submitted and then carried forward unchanged — unlike `note`,
   *  which each move overwrites. If they followed the note, the customer's
   *  approval would delete the contractor's evidence at the moment it starts to
   *  matter. */
  photos: string[];
}

/** Three, not six. A stage is one piece of work, and the point is a check
 *  rather than a gallery. KEEP IN SYNC with `ProjectStage.maxStagePhotos`. */
export const MAX_STAGE_PHOTOS = 3;

export interface ProjectPlan {
  contractorPhone: string;
  contractorName: string;
  stages: ProjectStage[];
  createdAt: string;
  /** On the new backend (W-2p): which party the reader is, as the API says it (E1's myRole) — the plan carries no
   *  phone there to compare — and whether the contractor has accepted it at its present version. */
  myRole?: "customer" | "contractor";
  acceptedByContractor?: boolean;
  /** On the new backend: whether the contractor has EVER accepted it (E1's acceptedTotal, which a redraft keeps while it
   *  clears the acceptance) — plan_close's own line (E6). Absent on Firebase. */
  everAccepted?: boolean;
  /** E7 (0385), on the new backend: when the customer asked to delete this agreed schedule (E1's closeAskedAt), null when
   *  nobody asks. Absent on Firebase. */
  closeAskedAt?: string | null;
  /** E3, on the new backend: the version of the milestones the reader was shown (E1's structureVersion) — what the
   *  contractor's acceptance names, so a schedule redrafted meanwhile is refused (`changed`), never agreed to unseen.
   *  Absent on Firebase. */
  structureVersion?: string;
  /** On the new backend: when the database completed this schedule (E1's completedAt) — every milestone paid AND agreed,
   *  or paying at least what the contractor last agreed to (0306's plan_recount) — null while it is open. The server's
   *  word, never predicted here (the app's `jobRecorded`). Absent on Firebase. */
  completedAt?: string | null;
  /** On the new backend: whether the reader may review the other party for this project now (E1's canReview, 0070's
   *  can_review: a hire that stands, nothing written yet). False once their review is on record. Absent on Firebase. */
  canReview?: boolean;
}

const statusFrom = (v: unknown): StageStatus => {
  const s = asString(v).trim() as StageStatus;
  return STAGE_ORDER.includes(s) ? s : "pending";
};

export function stageFromJson(e: Record<string, unknown>): ProjectStage {
  const title = asString(e.title) || "مرحلة";
  return {
    id: asString(e.id) || title,
    title,
    amount: asNum(e.amount),
    status: statusFrom(e.status),
    updatedAt: asString(e.updatedAt),
    note: clampNote(asString(e.note)),
    dueAt: asString(e.dueAt),
    // Capped and type-filtered here because the rules cannot look inside a
    // stage at all — they can only bound the `stages` list itself.
    photos: (Array.isArray(e.photos) ? e.photos : [])
      .filter((x): x is string => typeof x === "string" && x.trim() !== "")
      .map((x) => x.trim())
      .slice(0, MAX_STAGE_PHOTOS),
  };
}

export function planFromJson(e: Record<string, unknown>): ProjectPlan {
  const raw = Array.isArray(e.stages) ? e.stages : [];
  return {
    contractorPhone: asString(e.contractorPhone),
    contractorName: asString(e.contractorName),
    createdAt: asString(e.createdAt),
    stages: raw
      .filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null)
      .map(stageFromJson),
  };
}

/**
 * Whether a stage may move to `next`.
 *
 * Forward one step at a time, with a single exception: `submitted` may fall
 * back to `inProgress`. That is the customer saying "not yet" — the one
 * backwards move the workflow needs, and the reason the check is not simply
 * "index + 1".
 */
export function canAdvance(from: StageStatus, next: StageStatus): boolean {
  if (next === from) return false;
  if (from === "submitted" && next === "inProgress") return true;
  return STAGE_ORDER.indexOf(next) === STAGE_ORDER.indexOf(from) + 1;
}

export type PlanRole = "customer" | "contractor" | "observer";

/**
 * The move this role may make from this state, or null.
 *
 * Ported from `plan_widgets.dart:340-366`, and the split is the whole point of
 * the feature: each side confirms only its own half, so the record is two
 * parties agreeing rather than one party asserting.
 *
 *   pending    -> inProgress   contractor  "بدء التنفيذ"
 *   inProgress -> submitted    contractor  "تم إنجاز المرحلة"
 *   submitted  -> approved     customer    "اعتماد الإنجاز"
 *   submitted  -> inProgress   customer    the rejection, "not yet"
 *   approved   -> paid         customer    "تأكيد سداد الدفعة"
 *
 * Without this gate a customer could mark the contractor's work started and
 * finished, then approve and pay it — the whole schedule, alone, which is
 * exactly what the two-sided record exists to prevent.
 */
export function moveFor(
  role: PlanRole,
  from: StageStatus,
): { next: StageStatus; label: string } | null {
  if (role === "contractor") {
    if (from === "pending") return { next: "inProgress", label: "بدء التنفيذ" };
    if (from === "inProgress") return { next: "submitted", label: "تم إنجاز المرحلة" };
    return null;
  }
  if (role === "customer") {
    if (from === "submitted") return { next: "approved", label: "اعتماد الإنجاز" };
    if (from === "approved") return { next: "paid", label: "تأكيد سداد الدفعة" };
    return null;
  }
  return null;
}

/** The customer's "not yet" on a submitted stage — the one backwards move. */
export const canReject = (role: PlanRole, from: StageStatus): boolean =>
  role === "customer" && from === "submitted";

/**
 * E6 (owner, 8 Nov, first-hand: "Add «حذف الخطة»"): whether the customer may delete the schedule — plan_close's own rule
 * (0376): the customer's, on a schedule the contractor has NEVER accepted (`accepted_total` null), and while every
 * milestone is pending. Not the present acceptance: a redraft after the contractor accepted clears that and keeps the
 * total, and plan_close refuses such a schedule as `accepted` every time — the button was drawn and always refused
 * (phone's walk, 8 Nov). Only where the plan says, the new backend: a Firebase plan has no acceptance (`everAccepted` absent).
 */
export const canClosePlan = (role: PlanRole, plan: Pick<ProjectPlan, "everAccepted" | "stages">): boolean =>
  role === "customer" && plan.everAccepted === false && plan.stages.every((s) => s.status === "pending");

/**
 * E7 (owner, 8 Nov, first-hand: "the contractor should accept it otherwise it should be the same"): whether the customer
 * may ASK to delete the schedule — plan_close_ask's rule (0385): the customer's, on a schedule the contractor has
 * accepted (`accepted_total` set, a redraft since included), every milestone pending, and no ask standing. The
 * contractor answers it; refused, the schedule stays as it is. Only where the plan says, the new backend.
 */
export const canAskClosePlan = (role: PlanRole, plan: Pick<ProjectPlan, "everAccepted" | "closeAskedAt" | "stages">): boolean =>
  role === "customer" && plan.everAccepted === true && plan.closeAskedAt === null && plan.stages.every((s) => s.status === "pending");

/** E7: whether an ask to delete the schedule stands — the customer may take it back, and no milestone moves (0385). */
export const closeAskStands = (plan: Pick<ProjectPlan, "closeAskedAt">): boolean => typeof plan.closeAskedAt === "string";

/** E3: whether the contractor may accept the schedule — theirs, on a schedule not accepted at its present version (a
 *  redraft clears the acceptance). Only where the plan says, the new backend: a Firebase plan has no acceptance. */
export const canAcceptPlan = (role: PlanRole, plan: Pick<ProjectPlan, "acceptedByContractor">): boolean =>
  role === "contractor" && plan.acceptedByContractor === false;

/** E7: whether the contractor answers the customer's ask to delete the schedule — theirs, while it stands. */
export const canAnswerClose = (role: PlanRole, plan: Pick<ProjectPlan, "closeAskedAt">): boolean =>
  role === "contractor" && closeAskStands(plan);

/** Every milestone paid, and there is one (ProjectPlan.allPaid): an empty schedule is not a paid-up one. */
export const allPaid = (plan: Pick<ProjectPlan, "stages">): boolean =>
  plan.stages.length > 0 && plan.stages.every((s) => s.status === "paid");

/**
 * Whether the job is over (ProjectPlan.isComplete): on the new backend the database's word, E1's completedAt, and never
 * predicted here. A schedule redrafted below what the contractor agreed is completed only once they accept it, so "all
 * paid" there is not "complete" (the app's finder, E-1 M1). On Firebase, every milestone paid.
 */
export const isPlanComplete = (plan: Pick<ProjectPlan, "completedAt" | "stages">): boolean =>
  plan.completedAt === undefined ? allPaid(plan) : plan.completedAt !== null;

/**
 * Whether this reader still owes the other party a rating (shouldRequestRatingFrom): a party, on a finished job, whom E1
 * still lets review. Each side is asked on its own — one having rated never silences the other. Firebase's schedule says
 * nothing of reviews, and is asked for none here.
 */
export const owesRating = (role: PlanRole, plan: Pick<ProjectPlan, "completedAt" | "stages" | "canReview">): boolean =>
  (role === "customer" || role === "contractor") && isPlanComplete(plan) && plan.canReview === true;

/**
 * The detailed scores a rating from this side carries to F4 (the app cubit's `_submitRating`, fixH 1/2; 0505): the RATED side's own
 * four — a customer scores the contractor's (جودة التنفيذ، الالتزام بالمواعيد، نظافة الموقع، مطابقة السعر للعرض), a contractor the
 * customer's (وضوح المتطلبات، الالتزام بالدفعات، سرعة التجاوب، الالتزام بالاتفاق) — so a score of the other side's is dropped here
 * rather than sent to be refused (the server's 400 `validation_failed`). Null when a kept score is outside one to five, or is no
 * number: a UI bug, refused as an out-of-range star is, and nothing is sent. None scored is `{}`, and the stars alone are a rating.
 */
export function ratingCriteriaFor(role: PlanRole, scores: ReviewCriteria): ReviewCriteria | null {
  if (role !== "customer" && role !== "contractor") return null;
  const ofSide: readonly string[] = (role === "customer" ? CONTRACTOR_CRITERIA : CUSTOMER_CRITERIA).map((c) => c.key);
  const kept: ReviewCriteria = {};
  for (const [key, score] of Object.entries(scores)) {
    if (ofSide.includes(key) && score !== undefined) kept[key as keyof ReviewCriteria] = score;
  }
  return Object.values(kept).every((v) => Number.isFinite(v) && v >= 1 && v <= 5) ? kept : null;
}

/** The rating's own refusals (project_plan_cubit.dart's `kPlanRatingAlready` and `kPlanRatingRefused`), said once on the page when the
 *  box closes on them. «سبق أن قيّمت هذا المشروع» is `kApiMessages`' `already_reviewed`; the second is a rating this schedule no longer
 *  asks for (another side, not completed any more, nothing loaded). */
export const PLAN_RATING_ALREADY = "سبق أن قيّمت هذا المشروع";
export const PLAN_RATING_REFUSED = "تعذر إضافة هذا التقييم";
/** What a send that threw, and said nothing of its own, comes to (the cubit's `_describeError` for anything but a refusal): worth another try. */
export const PLAN_RATING_FAILED = "تعذر إتمام العملية، حاول مرة أخرى";

/** What one rating's send came to, for the card that opened the box to act on (the cubit's `RatingSend`): on record, which closes the
 *  box; refused for good (the store refused it by name, or the schedule no longer owes it), which closes it too and the page says;
 *  or worth another try (no answer, the server's own fault, a meter), which the box says itself while it stays open with everything
 *  written in it. */
export type RatingSent = { kind: "taken" } | { kind: "refused"; say: string } | { kind: "retry"; say: string };

/** What a rating's send came to at the engine (the app's ApiPlanStore.rate): on record, or not, in the plan's words, and whether it is
 *  worth another try (no answer, the server's own fault, a meter: `again`) or a refusal by name, which would say the same again.
 *  `already` is the server's 409 `already_reviewed`: the side's rating IS on record, written elsewhere (the profile's box, another tab). */
export type RatingStep = { ok: true } | { ok: false; message: string; again: boolean; already?: boolean };

/** What the board does with the engine's answer (G1, the owner's «projetc rating anywhere should be the same»): on record is taken, and
 *  the side is rated; worth another try is the box's to say; a refusal by name closes the box and the page says it, once. A rating the
 *  server says is ALREADY on record is that refusal — «سبق أن قيّمت هذا المشروع», said once, the box closed, NO thanks (nothing was
 *  taken by this send) — and the side is still rated, so the card turns to its thanks line and the prompt stops. */
export function ratingCameTo(step: RatingStep): { sent: RatingSent; rated: boolean } {
  if (step.ok) return { sent: { kind: "taken" }, rated: true };
  if (step.already === true) return { sent: { kind: "refused", say: step.message }, rated: true };
  return { sent: { kind: step.again ? "retry" : "refused", say: step.message }, rated: false };
}

/**
 * What the board may file when «أرسل التقييم» is pressed in the finished plan's box (the app cubit's `_submitRating`), or the sentence
 * it refuses with before a byte: the reader's own role re-checked against the plan (a party, on a finished job E1 still lets them
 * review, and not already thanked here), the stars a whole number from one to five, the words within their cap in code points, and the
 * detailed scores of the rated side's box (`ratingCriteriaFor`). A party whose rating is already on record, on a finished schedule,
 * is told so («سبق أن قيّمت هذا المشروع», as the store would say it, and never sent); any other refusal says «تعذر إضافة هذا
 * التقييم». The board never files a rating in the other party's name or on a job still open, whatever the page handed it.
 */
export function ratingToFile(
  role: PlanRole,
  plan: Pick<ProjectPlan, "completedAt" | "stages" | "canReview">,
  rated: boolean,
  stars: number,
  body: string,
  scores: ReviewCriteria,
): { ok: true; criteria: ReviewCriteria } | { ok: false; say: string } {
  const no = { ok: false as const, say: PLAN_RATING_REFUSED };
  if (role !== "customer" && role !== "contractor") return no;
  if (rated || !owesRating(role, plan)) return isPlanComplete(plan) ? { ok: false, say: PLAN_RATING_ALREADY } : no;
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return no;
  // F4 caps the words at 400 CODE POINTS (the cubit's codePointCount over the trimmed words).
  if (Array.from(body.trim()).length > MAX_RATING_BODY) return no;
  const criteria = ratingCriteriaFor(role, scores);
  return criteria === null ? no : { ok: true, criteria };
}

const DEFAULT_TITLES = [
  "تجهيز الموقع والحفر",
  "الأساسات والقواعد",
  "الهيكل الخرساني (العظم)",
  "التشطيبات الداخلية",
  "التسليم النهائي",
];

/** Share of the contract value conventionally attached to each stage. */
const DEFAULT_WEIGHTS = [5, 15, 40, 30, 10];

export function defaultStages(): ProjectStage[] {
  return DEFAULT_TITLES.map((title, i) => ({
    id: `s${i + 1}`,
    title,
    amount: 0,
    status: "pending" as StageStatus,
    updatedAt: "",
    note: "",
    dueAt: "",
    photos: [],
  }));
}

/**
 * Stage schedules by trade. KEEP IN SYNC with `_tradeTitles` / `_tradeWeights`
 * in `mobile-app/lib/data/models/project_plan_model.dart`.
 *
 * The default below is the Saudi residential shell-to-handover schedule, and
 * seeding a تشطيب or a صيانة job with «الأساسات والقواعد» is how a plan stops
 * being a record of anything.
 */
const TRADE_TITLES: Record<string, string[]> = {
  "تشطيب": ["التمديدات والمليس", "البلاط والأرضيات", "الدهانات والجبس", "الأبواب والتركيبات", "التسليم النهائي"],
  "كهربائي": ["التمديدات", "التأسيس والعلب", "التركيب والتشغيل", "الاختبار والتسليم"],
  "سباك": ["التمديدات", "الاختبار والضغط", "تركيب الأطقم", "التسليم النهائي"],
  "مبلط": ["التجهيز والتسوية", "التبليط", "اللحام والتنظيف والتسليم"],
  "صيانة و تشغيل": ["المعاينة والتشخيص", "الإصلاح", "التشغيل والتسليم"],
  "نقل عفش": ["الفك والتغليف", "النقل", "التركيب والتسليم"],
};

const TRADE_WEIGHTS: Record<string, number[]> = {
  "تشطيب": [20, 25, 25, 20, 10],
  "كهربائي": [30, 25, 30, 15],
  "سباك": [30, 20, 35, 15],
  "مبلط": [20, 55, 25],
  "صيانة و تشغيل": [20, 55, 25],
  "نقل عفش": [30, 40, 30],
};

/**
 * The schedule to open on for `trade`, with `total` distributed across it.
 *
 * Every unknown trade falls back to the villa default, and that is not a gap:
 * `jobs` is append-only free text with 1,234 distinct strings in production, so
 * a lookup here must tolerate a miss. Compared trimmed, because that list has an
 * entry with a leading space.
 */
export function stagesForTrade(trade: string, total: number): ProjectStage[] {
  const key = trade.trim();
  const titles = TRADE_TITLES[key];
  const weights = TRADE_WEIGHTS[key];
  if (!titles || !weights) return stagesForTotal(total);
  return distribute(titles, weights, total);
}

function distribute(titles: string[], weights: number[], total: number): ProjectStage[] {
  const stages: ProjectStage[] = titles.map((title, i) => ({
    id: `s${i + 1}`,
    title,
    amount: 0,
    status: "pending" as StageStatus,
    updatedAt: "",
    note: "",
    dueAt: "",
    photos: [],
  }));
  if (!Number.isFinite(total) || total <= 0) return stages;

  let assigned = 0;
  stages.forEach((s, i) => {
    s.amount = Math.round((total * weights[i]) / 100);
    assigned += s.amount;
  });
  const remainder = Math.round(total) - assigned;
  if (remainder !== 0) {
    let largest = 0;
    stages.forEach((s, i) => {
      if (s.amount > stages[largest].amount) largest = i;
    });
    stages[largest].amount += remainder;
  }
  return stages;
}

/** Whether a stage is late at `now`. An approved or paid stage is never late:
 *  the work is done, and colouring it red for having taken longer than planned
 *  is a complaint, not information. */
export function isOverdueAt(s: ProjectStage, now: Date): boolean {
  if (!s.dueAt.trim()) return false;
  if (s.status === "approved" || s.status === "paid") return false;
  const due = new Date(s.dueAt);
  return !Number.isNaN(due.getTime()) && now > due;
}

/** Every stage not yet paid: where Firebase's board lets the customer set a due date, savePlanStages storing any. */
export const DATABLE_UNPAID: readonly StageStatus[] = ["pending", "inProgress", "submitted", "approved"];
/** A stage not yet started: the one state the new backend's E2 lets a due date change in (`stage_started_frozen`). */
export const DATABLE_PENDING: readonly StageStatus[] = ["pending"];

export const DUE_BEFORE_TODAY = "لا يمكن أن يكون موعد المرحلة قبل اليوم";
export const DUE_MALFORMED = "اختر تاريخًا صحيحًا";

/** Today's day in Riyadh, `YYYY-MM-DD` — the day a due date is held to, wherever the browser is. */
export function riyadhToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Why a due date the customer committed is not sent, or null to send it. Blank clears the date. A day before today
 *  is refused: a date typed by keyboard reads as a whole one the moment the year's first digit lands (year 0002), and
 *  neither E2 nor savePlanStages refuses one in the past. A year of five or six digits, which a date input accepts, is
 *  not a date anybody means. */
export function dueRefusal(day: string, today: string): string | null {
  if (day === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return DUE_MALFORMED;
  return day < today ? DUE_BEFORE_TODAY : null;
}

/**
 * The default schedule with `total` distributed across the stages.
 *
 * The rounding remainder is given to the **largest** stage rather than the
 * last, so the parts always sum to the total and the correction lands where it
 * is proportionally smallest.
 */
export function stagesForTotal(total: number): ProjectStage[] {
  const stages = defaultStages();
  // Guarded, as the Dart's `_distribute` is. Without this a NaN total — which
  // `asNum` can hand back from a corrupt stored price — produced five stages
  // whose amounts were all NaN, and a NaN in this document is a plan total the
  // customer reads as blank and a `planTotal` that poisons every sum built on
  // it. A corrupt price may cost the pre-fill; it may not cost the plan.
  if (!Number.isFinite(total) || total <= 0) return stages;
  let assigned = 0;
  stages.forEach((s, i) => {
    s.amount = Math.round((total * DEFAULT_WEIGHTS[i]) / 100);
    assigned += s.amount;
  });

  const remainder = Math.round(total) - assigned;
  if (remainder !== 0) {
    let largest = 0;
    stages.forEach((s, i) => {
      if (s.amount > stages[largest].amount) largest = i;
    });
    stages[largest].amount += remainder;
  }
  return stages;
}

export const planTotal = (p: ProjectPlan): number =>
  p.stages.reduce((n, s) => n + s.amount, 0);

export const paidTotal = (p: ProjectPlan): number =>
  p.stages.filter((s) => s.status === "paid").reduce((n, s) => n + s.amount, 0);

/** What the customer owes the contractor now: the approved milestones not yet paid (project_plan_model.dart's dueAmount). */
export const dueTotal = (p: ProjectPlan): number =>
  p.stages.filter((s) => s.status === "approved").reduce((n, s) => n + s.amount, 0);

/** Stages a contractor has finished, whether or not they have been paid for. */
export const doneCount = (p: ProjectPlan): number =>
  p.stages.filter((s) => s.status === "approved" || s.status === "paid").length;
