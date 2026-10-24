// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePicker } from "@/components/ImagePicker";
import {
  canReject,
  DATABLE_UNPAID,
  dueRefusal,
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
import { loadPlanEngine } from "./planChoice";
import type { PlanEngine, PlanStep, StageDraft } from "./planEngine";

/** The app's question before a payment is confirmed (project_plan_page.dart's «تأكيد السداد»): the one move that cannot
 *  be walked back, so the one that asks first. */
export function paidQuestion(stage: Pick<ProjectStage, "title" | "amount">): string {
  return `تأكيد السداد — هل أكملت سداد ${Math.round(stage.amount).toLocaleString("en-US")} ريال عن مرحلة "${stage.title}"؟ سيظهر ذلك للمقاول ولا يمكن التراجع عنه.`;
}

/** Where to ask once more for a stage photograph that failed to load: an API one not yet asked again; none otherwise. */
export function photoRetry(url: string, src: string): string | null {
  return src === url && url.startsWith("/api/v1/") ? `${url}?again=1` : null;
}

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
  dueWhile = DATABLE_UNPAID,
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
  /** The milestones whose due date the customer may set: every unpaid one on Firebase, a pending one on the new
   *  backend, where E2 refuses a date on a started milestone. */
  dueWhile?: readonly StageStatus[];
}) {
  const router = useRouter();
  const plan = initial;
  const [total, setTotal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The due dates being typed, by milestone, until the customer commits one; what the page read otherwise.
  const [drafts, setDrafts] = useState<Record<string, string>>({});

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

  async function move(stage: ProjectStage, next: StageStatus) {
    // Re-checked here, not only in the render: the buttons are drawn from the
    // same matrix, but a state that changed under an open page must not let a
    // stale button through. The server re-checks all of it; this is not what
    // decides.
    const allowed =
      moveFor(role, stage.status)?.next === next ||
      (canReject(role, stage.status) && next === "inProgress");
    if (!plan || !allowed) return;
    if (next === "paid" && !window.confirm(paidQuestion(stage))) return;
    await run((engine) => engine.move(project, plan, stage, next));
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

  if (!plan) {
    return (
      <div className="card mt-6 p-6">
        <h2 className="text-h3 font-bold">لا توجد خطة دفعات بعد</h2>
        {editable && (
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
      </div>
    );
  }

  const sum = planTotal(plan);
  const paid = paidTotal(plan);
  const savedDay = (s: ProjectStage) => (s.dueAt ? s.dueAt.split(" ")[0].slice(0, 10) : "");

  return (
    <div className="flex flex-col gap-4">
      <section className="card p-6">
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">المدفوع</span>
          <span className="tabular-nums text-ink-muted">
            <span className="text-xl font-extrabold text-accent">
              {paid.toLocaleString("en-US")}
            </span>{" "}
            / {sum.toLocaleString("en-US")} ريال
          </span>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-tint"
          role="progressbar"
          aria-valuenow={sum > 0 ? Math.round((paid / sum) * 100) : 0}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="نسبة المدفوع"
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-slow"
            style={{ width: `${sum > 0 ? (paid / sum) * 100 : 0}%` }}
          />
        </div>
      </section>

      {role === "customer" && plan.acceptedByContractor !== undefined && (
        // The app's banner (plan_widgets.dart, PlanAcceptanceBanner), in the customer's two sentences. Drawn where the
        // plan says (the new backend's acceptance): there a redraft clears it, and the customer should see that.
        <p
          role="status"
          className={`card p-4 text-sm ${plan.acceptedByContractor ? "bg-tint" : "bg-amber-50"}`}
        >
          {plan.acceptedByContractor
            ? `وافق ${plan.contractorName} على هذه الخطة`
            : `بانتظار موافقة ${plan.contractorName} على الخطة`}
        </p>
      )}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <ul className="flex flex-col gap-2">
        {plan.stages.map((s, i) => {
          const forward = moveFor(role, s.status);
          const reject = canReject(role, s.status);
          return (
            <li key={s.id} className="rise-in card p-6" style={{ "--i": i } as React.CSSProperties}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{s.title}</p>
                  <p className="mt-0.5 text-sm text-ink-faint">
                    {STAGE_STATUS_LABEL[s.status]}
                  </p>
                </div>
                <span className="shrink-0 tabular-nums font-semibold text-accent">
                  {s.amount.toLocaleString("en-US")}
                </span>
              </div>

              {s.dueAt && (
                <p
                  className={`mt-1 text-sm ${
                    isOverdueAt(s, new Date()) ? "text-red-700" : "text-ink-faint"
                  }`}
                >
                  {isOverdueAt(s, new Date()) ? "تأخرت عن " : "الموعد "}
                  {s.dueAt.split(" ")[0]}
                </p>
              )}
              {s.note && <p className="mt-2 text-sm text-ink-muted">{s.note}</p>}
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

              {role === "customer" && editable && dueWhile.includes(s.status) && (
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

              {role === "contractor" &&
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

              {(forward || reject) && (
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
            </li>
          );
        })}
      </ul>

      <p className="text-center text-xs text-ink-faint">
        {role === "customer"
          ? "الاعتماد وتأكيد السداد من صلاحيتك كصاحب المشروع، وبدء المراحل وإنجازها من صلاحية المقاول."
          : role === "contractor"
            ? "بدء المراحل وإنجازها من صلاحيتك، والاعتماد وتأكيد السداد من صاحب المشروع."
            : "أنت تطّلع على هذه الخطة فقط."}{" "}
        لا تمر أي مبالغ عبر المنصة.
      </p>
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
