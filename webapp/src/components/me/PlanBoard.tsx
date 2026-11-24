// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePicker } from "@/components/ImagePicker";
import {
  canAcceptPlan,
  ratingCameTo,
  ratingToFile,
  PLAN_RATING_REFUSED,
  PLAN_RATING_FAILED,
  type RatingSent,
  canAnswerClose,
  canAskClosePlan,
  canClosePlan,
  canReject,
  closeAskStands,
  DATABLE_UNPAID,
  doneCount,
  dueRefusal,
  dueTotal,
  MAX_REFUSE_REASON,
  MAX_STAGE_PHOTOS,
  isOverdueAt,
  moveFor,
  paidTotal,
  planTotal,
  riyadhToday,
  STAGE_STATUS_LABEL,
  stagesForTrade,
  type ProjectPlan,
  type ProjectStage,
  type PlanRole,
  type StageStatus,
} from "@/lib/models/projectPlan";
import { keepDigits } from "@/lib/digits";
import { refresh } from "@/lib/api/auth";
import { photoRetry } from "@/lib/photoRetry";
import { loadPlanEngine } from "./planChoice";
import type { MoveStep, PlanEngine, PlanStep, StageDraft } from "./planEngine";
import { toast } from "@/components/ui/toastStore";
import type { ReviewCriteria } from "@/lib/models/reviewCompose";
import { PLAN_RATED_TOAST, PlanCompletionCard } from "./PlanCompletionCard";
import { StageStepForm } from "./StageStepForm";

/** The app's question before a payment is confirmed (project_plan_page.dart's «تأكيد السداد»): the one move that cannot
 *  be walked back, so the one that asks first. */
export function paidQuestion(stage: Pick<ProjectStage, "title" | "amount">): string {
  return `تأكيد السداد — هل أكملت سداد ${Math.round(stage.amount).toLocaleString("en-US")} ريال عن مرحلة "${stage.title}"؟ سيظهر ذلك للمقاول ولا يمكن التراجع عنه.`;
}

/** E6: the question before the customer deletes the schedule — the app's dialog, «حذف الخطة» over its sentence. */
export const CLOSE_QUESTION = "حذف الخطة — هل تريد حذف خطة الدفعات؟ سيُبلَّغ المقاول بذلك.";

/** E7: the question before the customer asks to delete a schedule the contractor agreed to — the app's dialog,
 *  «طلب حذف الخطة» over its sentence. */
export const ASK_CLOSE_QUESTION = "طلب حذف الخطة — وافق المقاول على هذه الخطة، فلا تُحذف إلا بموافقته. سيصله طلبك ليوافق عليه أو يرفضه.";
/** E7: the customer's line while that ask stands, and the way to take it back. */
export const CLOSE_ASKED_LINE = "طلبت حذف الخطة، بانتظار موافقة المقاول";
export const WITHDRAW_CLOSE_LABEL = "سحب طلب الحذف";
/** E7, the contractor's half (project_plan_page.dart): the customer's ask as the contractor reads it, their two answers,
 *  and the question before the one that cannot be undone — «الموافقة على الحذف» over its sentence. */
export const CLOSE_ASKED_TO_CONTRACTOR = "طلب العميل حذف خطة الدفعات";
export const AGREE_CLOSE_LABEL = "الموافقة على الحذف";
export const AGREE_CLOSE_QUESTION = "الموافقة على الحذف — ستُحذف خطة الدفعات بمراحلها، ولا يمكن التراجع عن ذلك.";
export const REFUSE_CLOSE_LABEL = "رفض الحذف";
/** E7's refusal says why (the owner, 8 Nov: "fix them all the best way"; 0386): «رفض الحذف» asks for a reason first,
 *  optional, which the customer's notice carries. */
export const REFUSE_REASON_TITLE = "سبب الرفض";
export const REFUSE_REASON_LEDE = "اكتب للعميل سبب رفضك حذف الخطة، ويصله مع الإشعار.";
export const REFUSE_REASON_HINT = "اختياري";
/** E3, the contractor's (plan_widgets.dart, PlanAcceptanceBanner): what they are asked, and the button that answers it. */
export const ACCEPT_PROMPT = "راجع المراحل والمبالغ، ثم أكّد موافقتك عليها";
export const ACCEPT_LABEL = "أوافق على الخطة";
/** With no schedule yet, the contractor's two sentences (project_plan_page.dart's empty view). */
export const NO_PLAN_FOR_CONTRACTOR = "لم يضع العميل خطة دفعات بعد";
export const NO_PLAN_FOR_CONTRACTOR_LEDE = "عندما يضع العميل مراحل المشروع ومبالغها ستظهر هنا، ويمكنك الموافقة عليها ومتابعة تنفيذها.";

/** The schedule's summary in the app's words (plan_widgets.dart's PlanSummaryCard): the total, how many milestones are
 *  approved under the bar that shows it, what is paid and what is owed to the contractor now. */
export const PLAN_TOTAL_CAPTION = "إجمالي قيمة المشروع";
export const PAID_METRIC = "مسدّد";
export const DUE_METRIC = "مستحق للمقاول";
export const approvedLine = (approved: number, of: number) => `تم اعتماد ${approved} من ${of} مراحل`;
/** The milestones' section title, and what an onlooker is told (project_plan_page.dart). */
export const STAGES_TITLE = "المراحل";
export const OBSERVER_LINE = "أنت تشاهد الخطة للاطلاع فقط.";

/** The app's money (plan_widgets.dart's formatRiyals): whole riyals grouped in thousands, then «ريال». */
export const riyals = (amount: number) => `${Math.round(amount).toLocaleString("en-US")} ريال`;

/** Each status's chip, the app's inks (plan_widgets.dart's stageForeground over stageBackground). */
export const STAGE_CHIP: Readonly<Record<StageStatus, string>> = {
  pending: "bg-[#EFF1F0] text-[#5B6B60]",
  inProgress: "bg-[#E4EEF7] text-[#2E6FA8]",
  submitted: "bg-[#FBF0D6] text-[#B07A05]",
  approved: "bg-tint text-accent",
  paid: "bg-accent text-white",
};

/** Each status's mark, by the app's Material icon (stageIcon). */
export const STAGE_ICON: Readonly<Record<StageStatus, string>> = {
  pending: "radio_button_unchecked",
  inProgress: "trending_up",
  submitted: "hourglass_top",
  approved: "verified_outlined",
  paid: "payments_outlined",
};

const ICON_PATHS: Readonly<Record<string, React.ReactNode>> = {
  radio_button_unchecked: <circle cx="12" cy="12" r="8" />,
  trending_up: <><path d="M3 17l6-6 4 4 8-8" /><path d="M14 7h7v7" /></>,
  hourglass_top: <><path d="M6 3h12M6 21h12" /><path d="M8 3v3.5L12 12l-4 5.5V21M16 3v3.5L12 12l4 5.5V21" /><path d="M9.5 7h5" /></>,
  verified_outlined: <><path d="M12 3l2.4 1.8 3-.2.9 2.9 2.4 1.8-1 2.7 1 2.7-2.4 1.8-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.4-1.8 1-2.7-1-2.7 2.4-1.8.9-2.9 3 .2z" /><path d="M8.8 12.2l2.2 2.2 4.2-4.2" /></>,
  payments_outlined: <><rect x="2.5" y="6" width="15.5" height="10.5" rx="2" /><circle cx="10.25" cy="11.25" r="2.4" /><path d="M21.5 9.5v9.5h-15" /></>,
  event_outlined: <><rect x="4" y="5" width="16" height="15.5" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
  event_busy_outlined: <><rect x="4" y="5" width="16" height="15.5" rx="2" /><path d="M8 3v4M16 3v4M4 10h16M10 13.5l4 4M14 13.5l-4 4" /></>,
  sticky_note_2_outlined: <><path d="M5 4h14v10l-6 6H5z" /><path d="M13 20v-6h6" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  info_outline: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  delete_outline: <><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13" /><path d="M10.5 11v5.5M13.5 11v5.5" /></>,
};

/** One of the app's outline marks, by its Material name: one stroke in the colour of the words beside it, never read out. */
function Mark({ name, className = "size-4" }: { name: string; className?: string }) {
  return (
    <svg data-icon={name} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
      strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
      {ICON_PATHS[name]}
    </svg>
  );
}

/** A milestone's chip pops in where it lands (and again when a move redraws it), the app's 20-radius pill. */
const CHIP_ENTER = "transition-[opacity,scale] duration-[var(--duration-medium)] ease-[var(--ease-pop)] starting:scale-75 starting:opacity-0";
/** A band's mark settles in after the band: a small pop, as the milestones page's empty mark does. */
const MARK_ENTER = "transition-[opacity,scale] delay-[var(--duration-fast)] duration-[var(--duration-deliberate)] ease-[var(--ease-pop)] starting:scale-50 starting:opacity-0 motion-reduce:delay-0";
/** The red band of an ask to delete the schedule (the app's red.shade50 panel, in the milestones page's closing band). */
const CLOSE_BAND = "rounded-[22px] border border-[#c62828]/25 bg-[#fff5f5] p-4 text-sm shadow-[0_8px_28px_rgba(198,40,40,0.08)] sm:p-5";
const CLOSE_TILE = `grid size-10 shrink-0 place-items-center rounded-2xl bg-[#c62828]/10 text-[#c62828] ${MARK_ENTER}`;

/** Where to ask once more for a stage photograph that failed to load (`@/lib/photoRetry`, shared with the chat room). */
export { photoRetry };

/**
 * One stage photograph. An API one (E5) rides on `mk_at`, which lapses at fifteen minutes while the page stays open,
 * and a lazy picture is asked for only once it is scrolled to: one that fails to load is asked once more after one
 * refresh, as a request through the door is (`apiRequest`), at an address the browser has not seen fail (the route
 * reads no query). A Firebase address carries its own token, and is drawn as it was.
 */
function StagePhoto({ url }: { url: string }) {
  const [src, setSrc] = useState(url);
  const retry = () => {
    const again = photoRetry(url, src);
    if (again) void refresh().then((r) => { if (r.ok) setSrc(again); });
  };
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="صورة إنجاز المرحلة" loading="lazy" className="size-20 rounded-lg object-cover" onError={retry} />;
}

/**
 * The staged payment plan, shared by the customer and the approved contractor.
 *
 * On Firebase, one document per project at the fixed id `agreement` — the rules require exactly that id — and both
 * parties read and write the same one; on the new backend (W-2p), the project's schedule (E1–E4), every rule its
 * doors'. Either way the whole protection is the same: no money moves through the product, so what makes a claim mean
 * anything is that the other party can see it the moment it is made. The writes are the build's engine's
 * (planChoice.ts), and after each one the page reads the plan again: the board draws what the page read, never a copy of
 * its own — a copy kept in state ignored the page's next read, so a move showed its old state until a reload, and a
 * plan created on the new backend did not show at all.
 *
 * Advancement is one step forward, with a single exception: `submitted` may
 * drop back to `inProgress`. That is the customer saying "not yet", and it is
 * the only backwards move the workflow has.
 */
export function PlanBoard({
  customerPhone,
  serviceDate,
  initial,
  viewer,
  seed,
  editable = true,
  additions = false,
  dueWhile = DATABLE_UNPAID,
  side = "customer",
  evidence = true,
  uploads = false,
  customerName = "",
  projectLabel = "",
}: {
  customerPhone: string;
  /** Where the plan is addressed: the project's date on Firebase, its id on the new backend. */
  serviceDate: string;
  initial: ProjectPlan | null;
  viewer: string;
  /** The winning offer's schedule — and who filed it — when there is no plan
   *  yet. See [SeedStage]. */
  seed?: {
    stages: SeedStage[];
    trade: string;
    total: number;
    contractorPhone: string;
    contractorName: string;
  } | null;
  /** Whether a plan may be drafted or redrafted here — always on Firebase; on the new backend only while the project is
   *  in progress, where E2 refuses every draft otherwise (`no_hire`, `finished`), as the app's `editsFinished` says. */
  editable?: boolean;
  /** G6 (0381), the new backend alone: the project was handed over, and the customer may add work after it — new
   *  milestones after the handed-over ones, which E2 keeps exactly as they were (`handover_kept`). */
  additions?: boolean;
  /** The milestones whose due date the customer may set: every unpaid one on Firebase, a pending one on the new
   *  backend, where E2 refuses a date on a started milestone. */
  dueWhile?: readonly StageStatus[];
  /** Whose page this is, as the app's `viewerSide` says it: what the board says while there is no schedule to name the
   *  reader's side. The customer's own project page, or the hired contractor's (/me/offers/[id]/plan). */
  side?: "customer" | "contractor";
  /** Whether the contractor may attach photographs here: on Firebase; not yet on the new backend, whose E5 takes checked
   *  uploads this board does not send yet — a picker there would be refused on every change. */
  evidence?: boolean;
  /** Whether a submission attaches its photographs as it is filed (the new backend's E5: checked `stage_evidence`
   *  uploads, as the app's evidence dialog does) — the contractor's page there. */
  uploads?: boolean;
  /** The customer's name and the project's one-line label, as the page that holds the project has them, for the rating box the completion
   *  card opens (the app's `ProjectPlanPage.customerName` and `projectLabel`): the contractor's box says «قيّم <name>» and carries the chip,
   *  the customer's box the chip too. Empty where the page was opened with neither: «قيّم العميل», and no chip. The board reads nothing for them: the customer's plan page hands the label of the project it read, the contractor's (/me/offers/[id]/plan) both, read from D2 once the box can open. */
  customerName?: string;
  projectLabel?: string;
}) {
  const router = useRouter();
  const plan = initial;
  const [total, setTotal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The due dates being typed, by milestone, until the customer commits one; what the page read otherwise.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // The move being asked about — the contractor's «تم إنجاز المرحلة» or the customer's «لم تكتمل بعد» — whose note
  // (and a submission's photographs) the app asks for before it is made; null while none is.
  const [stepping, setStepping] = useState<{ stageId: string; next: StageStatus } | null>(null);
  // The reader's rating landed (F4): the card thanks them at once, as the app flags its plan in memory, before the page
  // has been read again to say so.
  const [rated, setRated] = useState(false);
  // E7: the contractor's refusal being written — its reason asked before it is sent.
  const [refusing, setRefusing] = useState(false);

  // Each side confirms only its own half — that is what makes the plan a record
  // of two parties agreeing rather than one party asserting. The side the plan
  // names (the new backend's `myRole`: no phone is on it to compare), else — on
  // Firebase — the phones. With no plan yet the board draws no move at all.
  const digits = (p: string) => p.replace(/\D/g, "");
  const role: PlanRole =
    plan?.myRole ??
    (digits(viewer) === digits(customerPhone)
      ? "customer"
      : plan && digits(viewer) === digits(plan.contractorPhone)
        ? "contractor"
        : "observer");

  const project = { customerPhone, id: serviceDate };

  /// Runs one step on the build's engine, and says whether it landed — callers
  /// hang nothing on a refusal, and the page is read again after a success.
  async function run(step: (engine: PlanEngine) => Promise<PlanStep>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const done = await step(await loadPlanEngine());
      if (!done.ok) {
        setError(done.message);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("تعذر الحفظ، برجاء المحاولة مرة أخرى");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    const value = Number(keepDigits(total));
    // In order of how much the customer already agreed to: the milestones the
    // winning offer proposed, then the schedule customary for its trade, then
    // the generic villa default. Each step down is a step further from
    // something both sides have actually seen.
    const stages: StageDraft[] =
      seed && seed.stages.length > 0
        ? seed.stages.map((st) => ({ id: st.id, title: st.title, amount: st.amount, dueAt: "" }))
        : stagesForTrade(seed?.trade ?? "", value > 0 ? value : (seed?.total ?? 0)).map((st) => ({
            id: st.id,
            title: st.title,
            amount: st.amount,
            dueAt: st.dueAt,
          }));
    // The app's editor refuses a plan that totals nothing (project_plan_editor_page.dart): with no total typed, no
    // proposed milestones and no price to seed from, every stage would be 0 ريال.
    if (stages.reduce((n, st) => n + st.amount, 0) <= 0) {
      setError("إجمالي الخطة لا يمكن أن يكون صفرًا");
      return;
    }
    // The approved contractor, carried in from the offer the page already read:
    // on Firebase the plan is stamped with them — `role` resolves "contractor"
    // by matching it, and the «خطة دفعات جديدة» notice is addressed to it. The
    // new backend knows the hire itself.
    await run((engine) =>
      engine.save(project, stages, {
        contractorPhone: seed?.contractorPhone ?? "",
        contractorName: seed?.contractorName ?? "",
      }),
    );
  }

  /// The two moves that make a claim the other side may dispute get a note first — the app's rule — and a submission its
  /// photographs: asked in the stage's own form, which then makes the move with them.
  const asksFirst = (stage: ProjectStage, next: StageStatus) =>
    next === "submitted" || (next === "inProgress" && stage.status === "submitted");

  async function move(stage: ProjectStage, next: StageStatus, step?: MoveStep): Promise<boolean> {
    // Re-checked here, not only in the render: the buttons are drawn from the
    // same matrix, but a state that changed under an open page must not let a
    // stale button through. The server re-checks all of it; this is not what
    // decides.
    const allowed =
      moveFor(role, stage.status)?.next === next ||
      (canReject(role, stage.status) && next === "inProgress");
    if (!plan || !allowed) return false;
    // E7: the contractor's moves wait on their answer to the customer's ask, as the render draws them.
    if (role === "contractor" && closeAskStands(plan)) return false;
    if (asksFirst(stage, next) && !step) {
      setStepping({ stageId: stage.id, next });
      return false;
    }
    if (next === "paid" && !window.confirm(paidQuestion(stage))) return false;
    const done = await run((engine) => engine.move(project, plan, stage, next, step ?? { note: "" }));
    if (done) setStepping(null);
    return done;
  }

  /// The customer setting a deadline on a stage, through the structural save,
  /// which keeps every stage's status, note and photographs by its key and
  /// changes only what the customer may change. Drawn only where a plan may be
  /// drafted. Sent when the customer commits it («حفظ الموعد» or Enter), never
  /// on each change: a date typed by keyboard reads as a whole one the moment
  /// the year's first digit lands, and a save on change sent year 0002 — and on
  /// the new backend every save also clears the contractor's acceptance and
  /// tells them (the W-2p review's F1).
  async function setDue(stage: ProjectStage) {
    const dueAt = drafts[stage.id];
    if (!plan || role !== "customer" || dueAt === undefined) return;
    const refusal = dueRefusal(dueAt, riyadhToday());
    if (refusal) {
      setError(refusal);
      return;
    }
    await run((engine) =>
      engine.save(
        project,
        plan.stages.map((s) => ({
          id: s.id,
          title: s.title,
          amount: s.amount,
          dueAt: s.id === stage.id ? dueAt : s.dueAt,
        })),
        null,
      ),
    );
  }

  /// The contractor attaching evidence to a stage they are submitting.
  async function setPhotos(stage: ProjectStage, photos: string[]) {
    if (!plan || role !== "contractor") return;
    await run((engine) => engine.setPhotos(project, stage, photos));
  }

  /// G6: the customer's work after the handover — every milestone sent back exactly as it was, the new one after them.
  /// On a project with no schedule yet, the addition is its first milestone (E2 opens a schedule of additions alone).
  const kept = (): StageDraft[] =>
    (plan?.stages ?? []).map((s) => ({ id: s.id, title: s.title, amount: s.amount, dueAt: s.dueAt }));

  async function addWork(work: StageDraft): Promise<boolean> {
    if (!additions) return false;
    return run((engine) => engine.save(project, [...kept(), work], null));
  }

  /// G6: an addition not yet started, taken off the schedule again — the ordinary redraft, which E2 refuses for a
  /// milestone of the handover (`handover_kept`) or one already started (`stage_started_kept`).
  async function removeWork(stage: ProjectStage) {
    if (!plan || role !== "customer" || !additions || !stage.afterHandover) return;
    await run((engine) => engine.save(project, kept().filter((s) => s.id !== stage.id), null));
  }

  /// E6: the customer deletes the schedule, asked first; the page reads again and draws «لا توجد خطة دفعات بعد». Re-checked
  /// here as move() re-checks, and plan_close decides (`accepted`, `stage_started`). A refusal is news about the plan —
  /// the contractor accepted it, or a milestone started, since this page read it — so the page reads it again then too,
  /// with the refusal kept on screen: the button and «بانتظار موافقة» it drew are no longer true (phone's walk, 8 Nov:
  /// the app kept both beside an accepted plan until it did the same).
  ///
  /// E7 (owner, 8 Nov: "the contractor should accept it otherwise it should be the same"): on a schedule the contractor
  /// agreed to, the same «حذف الخطة» ASKS instead (plan_close_ask) — its own question first — and the contractor answers;
  /// the page reads again and draws the standing ask. The two never both hold: one is never-accepted, the other accepted.
  async function close() {
    if (!plan) return;
    const alone = canClosePlan(role, plan);
    if (!alone && !canAskClosePlan(role, plan)) return;
    if (!window.confirm(alone ? CLOSE_QUESTION : ASK_CLOSE_QUESTION)) return;
    if (!(await run((engine) => (alone ? engine.close(project) : engine.askClose(project))))) router.refresh();
  }

  /// E7: the customer takes the ask back — nothing to confirm: nothing is lost, and the contractor is told.
  async function withdrawClose() {
    if (!plan || role !== "customer" || !closeAskStands(plan)) return;
    if (!(await run((engine) => engine.withdrawClose(project)))) router.refresh();
  }

  /// E3: the contractor accepts the schedule at the version this page drew; the customer is told, and the banner then says
  /// it was agreed. A refusal is news about the plan — redrafted since (`changed`) — so the page reads it again, the
  /// refusal kept on screen, and the next «أوافق على الخطة» names the version now drawn.
  async function accept() {
    if (!plan || !canAcceptPlan(role, plan)) return;
    if (!(await run((engine) => engine.accept(project, plan)))) router.refresh();
  }

  /// E7, the contractor's answer to the customer's ask. Agreeing deletes the schedule for good, so it is asked first;
  /// refusing loses nothing, and asks only its optional reason (the form below, 0386), which goes to the customer with
  /// it. Either way the customer is told, and the page reads again: «لم يضع العميل خطة دفعات بعد», or the schedule as it
  /// was. A refusal — the customer took the ask back meanwhile (`not_asked`) — reads again too, so the answer it no
  /// longer has goes with it.
  async function answerClose(agree: boolean, reason = "") {
    if (!plan || !canAnswerClose(role, plan)) return;
    if (agree && !window.confirm(AGREE_CLOSE_QUESTION)) return;
    const answered = await run((engine) => engine.answerClose(project, agree, agree ? "" : reason));
    setRefusing(false);
    if (!answered) router.refresh();
  }

  /// F4 (the app's PlanCompletionCard and `ProjectPlanCubit.sendRating`, project_plan_page.dart's `_rate`): on a finished schedule, the
  /// reader rates the other party from the one rating box the card opens — the stars they chose, what they wrote and the rated side's
  /// four detailed scores, sent by «أرسل التقييم». The role is the plan's and re-checked here (`ratingToFile`), so the board never files
  /// a rating in the other party's name or on a job still open; the other side's scores are dropped and a score outside one to five
  /// refuses, as the cubit does, said as «سبق أن قيّمت هذا المشروع» for a rating already on record and «تعذر إضافة هذا التقييم» for any
  /// other. What it came to goes back to the card, which closes the box on it (on record, refused for good) or keeps it open to say a
  /// failure worth another try itself; and the page says each of them ONCE (the card's `onRated`, `onNotTaken`): a rating's failure
  /// never goes through the board's own alert, which would say it a second time beside the box's line. On record, the card thanks them
  /// and the page reads again; so it does when the server says the rating was ALREADY on record (409 `already_reviewed`: the box closes,
  /// the page says «سبق أن قيّمت هذا المشروع» once and does not thank, and the side is marked rated so the prompt stops).
  async function rate(stars: number, body: string, criteria: ReviewCriteria): Promise<RatingSent> {
    const filing = plan ? ratingToFile(role, plan, rated, stars, body, criteria) : { ok: false as const, say: PLAN_RATING_REFUSED };
    if (!filing.ok) return { kind: "refused", say: filing.say };
    setBusy(true);
    setError(null);
    try {
      const came = ratingCameTo(await (await loadPlanEngine()).rate(project, stars, body, filing.criteria));
      if (came.rated) {
        setRated(true);
        router.refresh();
      }
      return came.sent;
    } catch {
      return { kind: "retry", say: PLAN_RATING_FAILED };
    } finally {
      setBusy(false);
    }
  }

  if (!plan) {
    return (
      <div className="card mt-6 p-6">
        {side === "contractor" ? (
          <>
            <h2 className="text-h3 font-bold">{NO_PLAN_FOR_CONTRACTOR}</h2>
            <p className="mt-1 text-sm text-ink-muted">{NO_PLAN_FOR_CONTRACTOR_LEDE}</p>
          </>
        ) : (
          <h2 className="text-h3 font-bold">لا توجد خطة دفعات بعد</h2>
        )}
        {side === "customer" && editable && (
          <>
            <p className="mt-1 text-sm text-ink-muted">
              أنشئ خطة مقسّمة على خمس مراحل، ووزّع قيمة العقد عليها.
            </p>
            <label className="mt-4 block">
              <span className="mb-1.5 block font-medium">قيمة العقد (اختياري)</span>
              <input
                value={total}
                onChange={(e) => setTotal(keepDigits(e.target.value))}
                inputMode="numeric"
                dir="ltr"
                placeholder="200000"
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent tabular-nums"
              />
            </label>
            {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
            <button
              type="button"
              onClick={create}
              disabled={busy}
              className="btn btn-primary mt-4 disabled:opacity-60"
            >
              {busy ? "..." : "إنشاء الخطة"}
            </button>
          </>
        )}
        {side === "customer" && !editable && additions && (
          <AddWork busy={busy} error={error} onAdd={addWork} />
        )}
      </div>
    );
  }

  const sum = planTotal(plan);
  const paid = paidTotal(plan);
  const approved = doneCount(plan);
  // The app's bar: the share of milestones approved (ProjectPlan.progress), drawn as a scale of a full-width fill — a
  // transform, never a width — that grows from the start (the right, in Arabic) on first paint and to each new share.
  const progress = plan.stages.length > 0 ? approved / plan.stages.length : 0;
  const savedDay = (s: ProjectStage) => (s.dueAt ? s.dueAt.split(" ")[0].slice(0, 10) : "");

  return (
    <div className="flex flex-col gap-4">
      <section data-summary="" className="card p-5 sm:p-6">
        <span className="text-sm text-ink-muted">{PLAN_TOTAL_CAPTION}</span>
        <div className="mt-1 text-[1.75rem] font-extrabold leading-tight tabular-nums text-ink">{riyals(sum)}</div>
        <div
          className="mt-4 h-2 overflow-hidden rounded-full bg-[#EFF1F0]"
          role="progressbar"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={approvedLine(approved, plan.stages.length)}
        >
          <div
            data-bar=""
            className="h-full w-full origin-right rounded-full bg-[linear-gradient(90deg,var(--color-brand-splash),var(--color-accent))] scale-x-[var(--progress)] transition-[scale] duration-[var(--duration-deliberate)] ease-[var(--ease-emphasized)] starting:scale-x-0"
            style={{ "--progress": progress } as React.CSSProperties}
          />
        </div>
        <p className="mt-2 text-sm text-ink-muted">{approvedLine(approved, plan.stages.length)}</p>
        <dl className="mt-4 grid grid-cols-2 divide-x divide-line border-t border-line/70 pt-4 text-center">
          <div>
            <dt className="text-sm text-ink-muted">{PAID_METRIC}</dt>
            <dd className="mt-1 font-bold tabular-nums text-accent">{riyals(paid)}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-muted">{DUE_METRIC}</dt>
            <dd className="mt-1 font-bold tabular-nums text-[#B07A05]">{riyals(dueTotal(plan))}</dd>
          </div>
        </dl>
      </section>

      <PlanCompletionCard
        role={role}
        plan={rated ? { ...plan, canReview: false } : plan}
        requestId={project.id}
        customerName={customerName}
        projectLabel={projectLabel}
        busy={busy}
        onRate={rate}
        onRated={() => toast(PLAN_RATED_TOAST)}
        onNotTaken={(say) => toast(say, { tone: "error" })}
      />

      {(role === "customer" || role === "contractor") && plan.acceptedByContractor !== undefined && (
        // The app's banner (plan_widgets.dart, PlanAcceptanceBanner), in its three sentences — the agreement, the
        // contractor's ask with «أوافق على الخطة» (E3), the customer's wait. Drawn where the plan says (the new backend's
        // acceptance): there a redraft clears it, and both parties should see that.
        // Softer than the card it was: the brand's light wash once agreed, a tick drawing itself in (the app's handshake is
        // a squiggle at this size); the app's amber with its info mark while it waits.
        <div
          role="status"
          data-banner={plan.acceptedByContractor ? "accepted" : "waiting"}
          className={`flex flex-col gap-3 rounded-[var(--radius-card)] border p-4 text-sm ${plan.acceptedByContractor ? "border-accent/15 bg-accent-soft" : "border-[#B07A05]/20 bg-[#FBF0D6]/70"}`}
        >
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={`grid size-9 shrink-0 place-items-center rounded-full bg-surface shadow-[var(--shadow-ring)] ${plan.acceptedByContractor ? "text-accent" : "text-[#B07A05]"} ${MARK_ENTER}`}
            >
              <Mark
                name={plan.acceptedByContractor ? "check" : "info_outline"}
                className={plan.acceptedByContractor ? "check-draw size-[18px]" : "size-[18px]"}
              />
            </span>
            <span className="leading-relaxed text-ink">
              {plan.acceptedByContractor
                ? `وافق ${plan.contractorName} على هذه الخطة`
                : role === "contractor"
                  ? ACCEPT_PROMPT
                  : `بانتظار موافقة ${plan.contractorName} على الخطة`}
            </span>
          </div>
          {canAcceptPlan(role, plan) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void accept()}
              className="btn btn-primary self-start px-5 py-2 text-sm disabled:opacity-60"
            >
              {busy ? "..." : ACCEPT_LABEL}
            </button>
          )}
        </div>
      )}

      {role === "customer" && closeAskStands(plan) && (
        // E7: the customer's ask to delete the schedule stands until the contractor answers it, or the customer takes it
        // back here. No milestone moves meanwhile (0385).
        <div role="status" data-band="close" className={`flex flex-wrap items-center justify-between gap-3 ${CLOSE_BAND}`}>
          <span className="flex items-center gap-3 leading-relaxed text-ink">
            <span aria-hidden="true" className={CLOSE_TILE}><Mark name="delete_outline" className="size-5" /></span>
            {CLOSE_ASKED_LINE}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void withdrawClose()}
            className="rounded-pill border border-line px-4 py-2 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent disabled:opacity-60"
          >
            {WITHDRAW_CLOSE_LABEL}
          </button>
        </div>
      )}

      {canAnswerClose(role, plan) && (
        // E7, the contractor's half: the customer's ask, answered here. Until it is, the contractor starts nothing (0385
        // refuses every move while it stands), so no «بدء التنفيذ» is drawn below.
        <div role="status" data-band="close" className={`flex flex-col gap-3 ${CLOSE_BAND}`}>
          <span className="flex items-center gap-3 font-semibold leading-relaxed text-ink">
            <span aria-hidden="true" className={CLOSE_TILE}><Mark name="delete_outline" className="size-5" /></span>
            {CLOSE_ASKED_TO_CONTRACTOR}
          </span>
          {refusing ? (
            <RefuseCloseForm busy={busy} onCancel={() => setRefusing(false)} onRefuse={(reason) => void answerClose(false, reason)} />
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void answerClose(true)}
                className="rounded-pill bg-red-700 px-4 py-2 text-sm font-semibold text-white transition-colors duration-fast hover:bg-red-800 disabled:opacity-60"
              >
                {AGREE_CLOSE_LABEL}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRefusing(true)}
                className="rounded-pill border border-line px-4 py-2 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent disabled:opacity-60"
              >
                {REFUSE_CLOSE_LABEL}
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {/* The milestones under the app's section title, its accent mark before the word (a dot: a stroke beside Arabic reads as an alif). */}
      <h2 className="mt-2 flex items-center gap-2 text-h3 font-bold">
        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent shadow-[0_0_0_4px_rgba(48,101,67,0.14)]" />
        {STAGES_TITLE}
      </h2>

      {/* G6: the handed-over milestones, then the work after the handover under its own heading — the order E2 keeps. */}
      {[plan.stages.filter((s) => !s.afterHandover), plan.stages.filter((s) => s.afterHandover)].map((group, g) =>
        group.length === 0 ? null : (
      <section key={g} className="flex flex-col gap-2" aria-label={g === 1 ? "أعمال إضافية بعد التسليم" : undefined}>
      {g === 1 && (
        <h2 className="mt-2 flex items-center gap-2 text-h3 font-bold">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent shadow-[0_0_0_4px_rgba(48,101,67,0.14)]" />
          أعمال إضافية بعد التسليم
        </h2>
      )}
      <ul className="flex flex-col gap-3">
        {group.map((s, i) => {
          // E7: while the customer's ask stands the contractor answers it first — the app's `isContractor && !closeAsked`.
          const forward = role === "contractor" && closeAskStands(plan) ? null : moveFor(role, s.status);
          const reject = canReject(role, s.status);
          const late = isOverdueAt(s, new Date());
          return (
            // A submitted milestone waits on the customer: the app's amber edge (#E0A612, 1.4px), with a faint glow.
            <li
              key={s.id}
              data-stage={s.status}
              className={`rise-in card p-5 sm:p-6 ${s.status === "submitted" ? "border-[1.4px] border-[#E0A612] shadow-[0_0_0_4px_rgba(224,166,18,0.10),var(--shadow-soft)]" : ""}`}
              style={{ "--i": i } as React.CSSProperties}
            >
              <div className="flex items-start gap-3">
                {/* The milestone's number in its group, the app's tint square. */}
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-tint/70 text-[0.8rem] font-extrabold tabular-nums text-accent">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-snug text-ink">{s.title}</div>
                  <div className="mt-1 text-sm font-bold tabular-nums text-ink-muted">{riyals(s.amount)}</div>
                </div>
                <span data-stage-chip={s.status} className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[0.75rem] font-bold leading-none ${STAGE_CHIP[s.status]} ${CHIP_ENTER}`}>
                  <Mark name={STAGE_ICON[s.status]} className="size-3.5" />
                  {STAGE_STATUS_LABEL[s.status]}
                </span>
              </div>

              {s.dueAt && (
                <p className={`mt-2 flex items-center gap-1.5 text-sm ${late ? "text-[#B3261E]" : "text-ink-faint"}`}>
                  <Mark name={late ? "event_busy_outlined" : "event_outlined"} className="size-3.5" />
                  {late ? "تأخرت عن " : "الموعد "}
                  {s.dueAt.split(" ")[0]}
                </p>
              )}
              {s.note && (
                // What was said on the last move, in the app's tint box with its note mark.
                <div className="mt-3 flex items-start gap-2 rounded-xl bg-tint/35 px-3 py-2 text-sm leading-relaxed text-ink">
                  <Mark name="sticky_note_2_outlined" className="mt-0.5 size-3.5 text-accent" />
                  <span className="min-w-0">{s.note}</span>
                </div>
              )}
              {s.photos.length > 0 && (
                // Kept after approval on purpose: a stage approved on the
                // strength of three photographs should still be able to show
                // them when somebody asks in three months.
                <ul className="mt-2 flex flex-wrap gap-2">
                  {s.photos.map((url) => (
                    <li key={url}>
                      <StagePhoto url={url} />
                    </li>
                  ))}
                </ul>
              )}

              {role === "customer" && (editable || (additions && s.afterHandover)) && dueWhile.includes(s.status) && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                  <label className="flex items-center gap-2">
                    <span className="shrink-0">الموعد</span>
                    <input
                      type="date"
                      dir="ltr"
                      disabled={busy}
                      value={drafts[s.id] ?? savedDay(s)}
                      onChange={(e) => {
                        const day = e.target.value;
                        setDrafts((d) => ({ ...d, [s.id]: day }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        void setDue(s);
                      }}
                      className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm outline-none focus:border-accent"
                    />
                  </label>
                  {drafts[s.id] !== undefined && drafts[s.id] !== savedDay(s) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void setDue(s)}
                      className="rounded-pill border border-accent px-3 py-1.5 text-sm text-accent transition-colors duration-fast hover:bg-tint disabled:opacity-60"
                    >
                      حفظ الموعد
                    </button>
                  )}
                </div>
              )}

              {role === "contractor" && evidence &&
                (s.status === "inProgress" || s.status === "submitted") && (
                  <div className="mt-3">
                    <span className="mb-1 block text-sm text-ink-muted">
                      صور الإنجاز — اختياري، وتبقى مرفقة بعد الاعتماد
                    </span>
                    <ImagePicker
                      value={s.photos}
                      onChange={(next) => void setPhotos(s, next)}
                      max={MAX_STAGE_PHOTOS}
                      disabled={busy}
                    />
                  </div>
                )}

              {stepping?.stageId === s.id && (
                <StageStepForm
                  submitting={stepping.next === "submitted"}
                  uploads={uploads}
                  busy={busy}
                  onCancel={() => setStepping(null)}
                  onConfirm={(step) => void move(s, stepping.next, step)}
                />
              )}

              {(forward || reject) && stepping?.stageId !== s.id && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {forward && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => move(s, forward.next)}
                      className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60"
                    >
                      {forward.label}
                    </button>
                  )}
                  {reject && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => move(s, "inProgress")}
                      className="rounded-pill border border-line px-3 py-1.5 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent disabled:opacity-60"
                    >
                      لم تكتمل بعد
                    </button>
                  )}
                </div>
              )}

              {role === "customer" && additions && s.afterHandover && s.status === "pending" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeWork(s)}
                  className="mt-3 rounded-pill border border-line px-3 py-1.5 text-sm text-ink-muted transition-colors duration-fast hover:border-red-600 hover:text-red-700 disabled:opacity-60"
                >
                  حذف
                </button>
              )}
            </li>
          );
        })}
      </ul>
      </section>
        ),
      )}

      {role === "customer" && additions && <AddWork busy={busy} error={null} onAdd={addWork} />}

      {(canClosePlan(role, plan) || canAskClosePlan(role, plan)) && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void close()}
          className="self-start rounded-pill border border-line px-4 py-2 text-sm text-ink-muted transition-colors duration-fast hover:border-red-600 hover:text-red-700 disabled:opacity-60"
        >
          حذف الخطة
        </button>
      )}

      {/* An onlooker is told they only read it; the two parties are told nothing more (project_plan_page.dart). */}
      {role === "observer" && <p className="text-center text-sm text-ink-muted">{OBSERVER_LINE}</p>}
    </div>
  );
}

/** One milestone carried from the winning offer into a new plan. */
export interface SeedStage {
  id: string;
  title: string;
  amount: number;
  note: string;
}

/**
 * G6 (0381): the customer's work after the handover, one milestone at a time — «إضافة أعمال إضافية». Its name and its
 * amount in the app editor's words (project_plan_editor_page.dart): a name required, an amount a whole number of riyals,
 * the one-milestone cap said before anything is sent (the engine's). The board's own error line says a refusal.
 */
/** E7's refusal, written before it is sent: its optional reason, which the customer's notice carries (0386). An empty
 *  one is a refusal too — «رفض الحذف» sends it — and only «إلغاء» goes back to the two answers. */
export function RefuseCloseForm({
  busy,
  onCancel,
  onRefuse,
}: {
  busy: boolean;
  onCancel: () => void;
  onRefuse: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        onRefuse(reason.trim());
      }}
    >
      <span className="font-bold">{REFUSE_REASON_TITLE}</span>
      <span className="text-ink-muted">{REFUSE_REASON_LEDE}</span>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={3}
        maxLength={MAX_REFUSE_REASON}
        placeholder={REFUSE_REASON_HINT}
        aria-label={REFUSE_REASON_TITLE}
        disabled={busy}
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-pill border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors duration-fast hover:border-accent hover:text-accent disabled:opacity-60"
        >
          {busy ? "..." : REFUSE_CLOSE_LABEL}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-pill border border-line px-3 py-1.5 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent disabled:opacity-60"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}

export function AddWork({
  busy,
  error,
  onAdd,
}: {
  busy: boolean;
  /** The board's refusal, drawn here only where the board draws none of its own (no schedule yet). */
  error: string | null;
  onAdd: (work: StageDraft) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [invalid, setInvalid] = useState<string | null>(null);

  async function submit() {
    if (!title.trim()) return setInvalid("اكتب اسمًا لكل مرحلة");
    if (!/^\d+$/.test(amount)) return setInvalid("اكتب مبلغًا صحيحًا لكل مرحلة");
    setInvalid(null);
    // A key of its own, as the app editor mints one: what E2 matches the milestone by on every later redraft.
    const done = await onAdd({ id: `s${Date.now()}`, title: title.trim(), amount: Number(amount), dueAt: "" });
    if (done) {
      setOpen(false);
      setTitle("");
      setAmount("");
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} disabled={busy} className="btn btn-primary mt-4 self-start disabled:opacity-60">
        إضافة أعمال إضافية
      </button>
    );
  }
  return (
    <form
      className="card mt-4 flex flex-col gap-3 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h3 className="font-bold">إضافة أعمال إضافية</h3>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="اسم المرحلة"
        aria-label="اسم المرحلة"
        maxLength={80}
        className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
      />
      <label className="flex items-center gap-2">
        <input
          value={amount}
          onChange={(e) => setAmount(keepDigits(e.target.value))}
          inputMode="numeric"
          dir="ltr"
          placeholder="0"
          aria-label="المبلغ"
          maxLength={9}
          className="w-full rounded-xl border border-line bg-surface px-3.5 py-3 outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent tabular-nums"
        />
        <span className="shrink-0 text-ink-muted">ريال</span>
      </label>
      {(invalid ?? error) && <p role="alert" className="text-sm text-red-600">{invalid ?? error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="btn btn-primary disabled:opacity-60">
          {busy ? "..." : "حفظ"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setOpen(false)}
          className="rounded-pill border border-line px-3 py-1.5 text-sm text-ink-muted transition-colors duration-fast hover:border-accent hover:text-accent disabled:opacity-60"
        >
          إلغاء
        </button>
      </div>
    </form>
  );
}
