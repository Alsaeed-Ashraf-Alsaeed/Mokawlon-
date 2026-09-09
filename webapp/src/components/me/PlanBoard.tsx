// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { getFunctions, httpsCallable } from "firebase/functions";
import { firebaseApp } from "@/lib/firebase/client";
import { db } from "@/lib/firebase/client";
import { ImagePicker } from "@/components/ImagePicker";
import {
  canReject,
  MAX_STAGE_PHOTOS,
  isOverdueAt,
  moveFor,
  paidTotal,
  planTotal,
  STAGE_STATUS_LABEL,
  stagesForTrade,
  type ProjectPlan,
  type ProjectStage,
  type PlanRole,
  type StageStatus,
} from "@/lib/models/projectPlan";
import { riyadhStamp } from "@/lib/models/askedService";
import { keepDigits } from "@/lib/digits";
import {
  planProposed,
  stageApproved,
  stagePaid,
  stageSubmitted,
} from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";

/**
 * The staged payment plan, shared by the customer and the approved contractor.
 *
 * One document per project at the fixed id `agreement` — the rules require
 * exactly that id — and both parties read and write the same one. That is the
 * whole protection: no money moves through the product, so what makes a claim
 * mean anything is that the other party can see it the moment it is made.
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
}: {
  customerPhone: string;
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
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<ProjectPlan | null>(initial);
  const [total, setTotal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each side confirms only its own half — that is what makes the plan a record
  // of two parties agreeing rather than one party asserting.
  const digits = (p: string) => p.replace(/\D/g, "");
  const role: PlanRole =
    digits(viewer) === digits(customerPhone)
      ? "customer"
      : plan && digits(viewer) === digits(plan.contractorPhone)
        ? "contractor"
        : "observer";

  /// The three server entry points that own `stages`.
  ///
  /// A rule cannot look inside a list, so the transition matrix could only ever
  /// be advisory here — `moveFor` decides which button to draw, and until now
  /// nothing decided whether the write was allowed to happen. These do, and
  /// they also end the whole-array rewrite this board used to perform from its
  /// own stale copy, which silently reverted whatever the other party had
  /// advanced while the page sat open.
  const fns = () => getFunctions(firebaseApp, "us-central1");
  const callSave = httpsCallable<
    { customerPhone: string; serviceDate: string; stages: unknown[] },
    { ok: boolean }
  >(fns(), "savePlanStages");
  const callMove = httpsCallable<
    {
      customerPhone: string;
      serviceDate: string;
      stageId: string;
      next: StageStatus;
    },
    { status: StageStatus }
  >(fns(), "moveProjectStage");
  const callPhotos = httpsCallable<
    {
      customerPhone: string;
      serviceDate: string;
      stageId: string;
      photos: string[];
    },
    { ok: boolean }
  >(fns(), "attachStagePhotos");

  /// Runs one of the three, and says whether it landed. Same contract as the
  /// old `write` — callers hang their notifications on the boolean, so a
  /// refused move must never announce itself.
  async function server(run: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await run();
      router.refresh();
      return true;
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(
        code === "functions/permission-denied"
          ? "لا تملك صلاحية هذا الإجراء"
          : "تعذر الحفظ، برجاء المحاولة مرة أخرى",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  /// Saves the plan, and says whether it landed.
  ///
  /// The boolean is what the notifications below hang on: this swallows its
  /// own error to show a message, so a caller that assumed success would
  /// announce a stage approval that was refused.
  async function write(next: ProjectPlan): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      // `merge: true`, and it is not optional. The app's `ProjectPlan.toJson`
      // carries six fields this form never shows — `acceptedByContractor`,
      // `ratedByCustomer`, `ratedByContractor`, `jobRecorded`, `acceptedAt`,
      // `updatedAt` — and a plain `set` deletes every one of them. A customer
      // opening the plan on the website would erase the contractor's acceptance
      // and both parties' "already rated" flags, letting the same project be
      // rated twice.
      await setDoc(
        doc(db, "users", customerPhone, "askedServices", serviceDate, "plan", "agreement"),
        {
          contractorPhone: next.contractorPhone,
          contractorName: next.contractorName,
          createdAt: next.createdAt,
          updatedAt: riyadhStamp(new Date()),
          // NO `stages`. They are server-owned, written only by
          // `savePlanStages`, `moveProjectStage` and `attachStagePhotos`, and
          // `firestore.rules` now refuses any client write that carries them —
          // absent on create, unchanged on update. Sending them from here does
          // not merely get ignored: it makes the whole write permission-denied,
          // which would take plan creation on this site down with it.
          //
          // It also means the whitelist this map used to be is gone, and with
          // it the bug it caused: every field omitted from it was deleted on
          // every move, which is how a stage's note and the contractor's
          // evidence photographs kept disappearing.
        },
        { merge: true },
      );
      setPlan(next);
      return true;
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      setError(
        code === "permission-denied"
          ? "تعذر الحفظ: تأكد من أنك مسجل الدخول"
          : "تعذر الحفظ، برجاء المحاولة مرة أخرى",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    const value = Number(keepDigits(total));
    // The approved contractor, carried in from the offer the page already read.
    //
    // It used to be written blank, and that was not only a missing name: `role`
    // above resolves "contractor" by matching the viewer against this field, so
    // a plan created on the site made the contractor an OBSERVER of their own
    // project in the app — no start, no submit, nothing. It is also the address
    // the notification below needs; there is no second read for either.
    // Two writes, and the split is the point: the contractor's identity is the
    // customer's to assert and the rules check it, while `stages` is server-
    // owned and goes through the callable.
    const identity = await write({
      contractorPhone: seed?.contractorPhone ?? "",
      contractorName: seed?.contractorName ?? "",
      createdAt: riyadhStamp(),
      // In order of how much the customer already agreed to: the milestones
      // the winning offer proposed, then the schedule customary for its trade,
      // then the generic villa default. Each step down is a step further from
      // something both sides have actually seen.
      stages:
        seed && seed.stages.length > 0
          ? seed.stages.map((st) => ({
              id: st.id,
              title: st.title,
              amount: st.amount,
              status: "pending" as const,
              updatedAt: "",
              note: st.note,
              dueAt: "",
              photos: [],
            }))
          : stagesForTrade(seed?.trade ?? "", value > 0 ? value : (seed?.total ?? 0)),
    });
    if (!identity) return;
    const saved = await server(() =>
      callSave({
        customerPhone,
        serviceDate,
        stages: (seed && seed.stages.length > 0
          ? seed.stages.map((st) => ({
              id: st.id,
              title: st.title,
              amount: st.amount,
              dueAt: "",
            }))
          : stagesForTrade(
              seed?.trade ?? "",
              value > 0 ? value : (seed?.total ?? 0),
            ).map((st) => ({
              id: st.id,
              title: st.title,
              amount: st.amount,
              dueAt: st.dueAt,
            }))),
      }),
    );

    // A plan is a question — «هذه المراحل والدفعات، توافق؟» — and one the
    // contractor cannot answer until they know it exists. `isFirstDraft` is
    // true here by construction: this branch only runs when there is no plan.
    if (!saved) return;
    void notify(
      seed?.contractorPhone,
      planProposed({ isFirstDraft: true, customerPhone, serviceDate }),
    );
  }

  async function move(stage: ProjectStage, next: StageStatus) {
    // Re-checked here, not only in the render: the buttons are drawn from the
    // same matrix, but a state that changed under an open page must not let a
    // stale button through.
    const allowed =
      moveFor(role, stage.status)?.next === next ||
      (canReject(role, stage.status) && next === "inProgress");
    if (!plan || !allowed) return;
    // The server re-checks all of this. The matrix above still runs so a stale
    // button cannot fire, but it is no longer what decides.
    const saved = await server(() =>
      callMove({ customerPhone, serviceDate, stageId: stage.id, next }),
    );

    // Every move on this board is news for the other party, and it is the news
    // this product is least able to leave to chance: a stage waiting on an
    // approval, and a payment confirmed, are both money. Same events, same
    // copy, as `project_plan_cubit.dart`.
    //
    // `inProgress` — a contractor starting work, or a customer sending a stage
    // back — is deliberately silent, exactly as it is in the app: the first is
    // not a decision anybody waits on, and the second is followed by a
    // conversation rather than a notification.
    if (!saved) return;
    if (next === "submitted") {
      void notify(
        customerPhone,
        stageSubmitted({
          stageTitle: stage.title,
          contractorPhone: plan.contractorPhone,
          customerPhone,
          serviceDate,
        }),
      );
    } else if (next === "approved") {
      void notify(
        plan.contractorPhone,
        stageApproved({ stageTitle: stage.title, customerPhone, serviceDate }),
      );
    } else if (next === "paid") {
      void notify(
        plan.contractorPhone,
        stagePaid({ stageTitle: stage.title, customerPhone, serviceDate }),
      );
    }
  }

  /// The customer setting a deadline on a stage.
  ///
  /// A due date is part of what was agreed, so moving one after the contractor
  /// accepted has to re-ask — `savePlan` in the app clears the acceptance for
  /// exactly this. Here the plan document carries no acceptance flag the board
  /// reads, so the honest thing is to say so before writing.
  async function setDue(stage: ProjectStage, dueAt: string) {
    if (!plan || role !== "customer") return;
    // Through the structural save, which keeps every stage's status, note and
    // photographs by id and changes only what the customer may change.
    await server(() =>
      callSave({
        customerPhone,
        serviceDate,
        stages: plan.stages.map((s) => ({
          id: s.id,
          title: s.title,
          amount: s.amount,
          dueAt: s.id === stage.id ? dueAt : s.dueAt,
        })),
      }),
    );
  }

  /// The contractor attaching evidence to a stage they are submitting.
  ///
  /// Written straight onto the stage rather than bundled into the move, because
  /// the upload finishes before the button is pressed and a photograph that
  /// uploaded but never attached is worse than no photograph.
  async function setPhotos(stage: ProjectStage, photos: string[]) {
    if (!plan || role !== "contractor") return;
    await server(() =>
      callPhotos({
        customerPhone,
        serviceDate,
        stageId: stage.id,
        photos: photos.slice(0, MAX_STAGE_PHOTOS),
      }),
    );
  }

  if (!plan) {
    return (
      <div className="card mt-6 p-6">
        <h2 className="text-h3 font-bold">لا توجد خطة دفعات بعد</h2>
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
      </div>
    );
  }

  const sum = planTotal(plan);
  const paid = paidTotal(plan);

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
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={url}
                        alt="صورة إنجاز المرحلة"
                        loading="lazy"
                        className="size-20 rounded-lg object-cover"
                      />
                    </li>
                  ))}
                </ul>
              )}

              {role === "customer" && s.status !== "paid" && (
                <label className="mt-3 flex items-center gap-2 text-sm text-ink-muted">
                  <span className="shrink-0">الموعد</span>
                  <input
                    type="date"
                    dir="ltr"
                    disabled={busy}
                    value={s.dueAt ? s.dueAt.split(" ")[0].slice(0, 10) : ""}
                    onChange={(e) => setDue(s, e.target.value)}
                    className="rounded-xl border border-line bg-surface px-3 py-1.5 text-sm outline-none focus:border-accent"
                  />
                </label>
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
