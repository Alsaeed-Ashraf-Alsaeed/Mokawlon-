// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
const MAX_NOTE = 280;
const clampNote = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, MAX_NOTE);

export interface ProjectStage {
  id: string;
  title: string;
  amount: number;
  status: StageStatus;
  updatedAt: string;
  note: string;
}

export interface ProjectPlan {
  contractorPhone: string;
  contractorName: string;
  stages: ProjectStage[];
  createdAt: string;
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
  }));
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

/** Stages a contractor has finished, whether or not they have been paid for. */
export const doneCount = (p: ProjectPlan): number =>
  p.stages.filter((s) => s.status === "approved" || s.status === "paid").length;
