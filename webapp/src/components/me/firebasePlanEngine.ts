// منصة مقاولون — a project's payment plan on Firebase (W-2p): the board's own writes, moved word for word. The plan is one
// document at users/{customer}/askedServices/{date}/plan/agreement, and its milestones are server-owned: written only by
// the three callables, which also decide whether a move is allowed (firestore.rules refuses any client write carrying
// `stages`). What the client still writes is the plan's identity — the contractor it is with — on the customer's first
// draft. The notices the app writes from the phone are written here, after the record and never before.
import { doc, setDoc } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { db, firebaseApp } from "@/lib/firebase/client";
import { MAX_STAGE_PHOTOS, type StageStatus } from "@/lib/models/projectPlan";
import { riyadhStamp } from "@/lib/models/askedService";
import { planProposed, stageApproved, stagePaid, stageSubmitted } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";
import type { PlanEngine, PlanStep } from "./planEngine";

const fns = () => getFunctions(firebaseApp, "us-central1");

/// Runs one of the three callables, and says whether it landed — the board hangs its notices on that, so a refused move
/// must never announce itself.
async function callable(run: () => Promise<unknown>): Promise<PlanStep> {
  try {
    await run();
    return { ok: true };
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    return {
      ok: false,
      message: code === "functions/permission-denied" ? "لا تملك صلاحية هذا الإجراء" : "تعذر الحفظ، برجاء المحاولة مرة أخرى",
    };
  }
}

export const firebasePlanEngine: PlanEngine = {
  // Two writes on a first draft, and the split is the point: the contractor's identity is the customer's to assert and
  // the rules check it, while `stages` is server-owned and goes through the callable.
  async save(project, stages, first) {
    if (first) {
      try {
        // `merge: true`, and it is not optional. The app's `ProjectPlan.toJson` carries six fields this form never
        // shows — `acceptedByContractor`, `ratedByCustomer`, `ratedByContractor`, `jobRecorded`, `acceptedAt`,
        // `updatedAt` — and a plain `set` deletes every one of them. NO `stages`: they are server-owned, and the rules
        // refuse any client write that carries them.
        await setDoc(
          doc(db, "users", project.customerPhone, "askedServices", project.id, "plan", "agreement"),
          {
            contractorPhone: first.contractorPhone,
            contractorName: first.contractorName,
            createdAt: riyadhStamp(),
            updatedAt: riyadhStamp(new Date()),
          },
          { merge: true },
        );
      } catch (e) {
        const code = (e as { code?: string }).code ?? "";
        return {
          ok: false,
          message: code === "permission-denied" ? "تعذر الحفظ: تأكد من أنك مسجل الدخول" : "تعذر الحفظ، برجاء المحاولة مرة أخرى",
        };
      }
    }
    const call = httpsCallable<{ customerPhone: string; serviceDate: string; stages: unknown[] }, { ok: boolean }>(
      fns(), "savePlanStages",
    );
    const saved = await callable(() => call({ customerPhone: project.customerPhone, serviceDate: project.id, stages }));
    // A plan is a question — «هذه المراحل والدفعات، توافق؟» — and one the contractor cannot answer until they know it
    // exists. Only the first draft tells them, as the board always did.
    if (saved.ok && first) {
      void notify(
        first.contractorPhone,
        planProposed({ isFirstDraft: true, customerPhone: project.customerPhone, serviceDate: project.id }),
      );
    }
    return saved;
  },

  // The callable re-checks the move on the server's copy; the board's matrix only decides which button to draw.
  // The note goes as the app's Firestore store sent it, empty or not (moveProjectStage takes `note`).
  async move(project, plan, stage, next, step) {
    const call = httpsCallable<
      { customerPhone: string; serviceDate: string; stageId: string; next: StageStatus; note: string },
      { status: StageStatus }
    >(fns(), "moveProjectStage");
    const moved = await callable(() =>
      call({ customerPhone: project.customerPhone, serviceDate: project.id, stageId: stage.id, next, note: step?.note ?? "" }),
    );
    if (!moved.ok) return moved;
    // Every move here is news for the other party — same events, same copy, as `project_plan_cubit.dart`. `inProgress`
    // (a contractor starting, or a customer sending a stage back) is deliberately silent, as it is in the app.
    const at = { customerPhone: project.customerPhone, serviceDate: project.id };
    if (next === "submitted") {
      void notify(project.customerPhone, stageSubmitted({ stageTitle: stage.title, contractorPhone: plan.contractorPhone, ...at }));
    } else if (next === "approved") {
      void notify(plan.contractorPhone, stageApproved({ stageTitle: stage.title, ...at }));
    } else if (next === "paid") {
      void notify(plan.contractorPhone, stagePaid({ stageTitle: stage.title, ...at }));
    }
    return moved;
  },

  // Written straight onto the stage rather than bundled into the move, because the upload finishes before the button is
  // pressed and a photograph that uploaded but never attached is worse than no photograph.
  async setPhotos(project, stage, photos) {
    const call = httpsCallable<
      { customerPhone: string; serviceDate: string; stageId: string; photos: string[] },
      { ok: boolean }
    >(fns(), "attachStagePhotos");
    return callable(() =>
      call({
        customerPhone: project.customerPhone,
        serviceDate: project.id,
        stageId: stage.id,
        photos: photos.slice(0, MAX_STAGE_PHOTOS),
      }),
    );
  },

  // E6 is the new backend's: Firebase's schedule has no acceptance to wait for, and the board draws no «حذف الخطة» there.
  async close() {
    return { ok: false, message: "لا تملك صلاحية هذا الإجراء" };
  },

  // E7 likewise: no acceptance on Firebase, so no ask to answer.
  async askClose() {
    return { ok: false, message: "لا تملك صلاحية هذا الإجراء" };
  },
  async withdrawClose() {
    return { ok: false, message: "لا تملك صلاحية هذا الإجراء" };
  },
  // E3 and E7's answer likewise: Firebase's schedule records no acceptance, and the board draws neither there.
  async accept() {
    return { ok: false, message: "لا تملك صلاحية هذا الإجراء" };
  },
  async answerClose() {
    return { ok: false, message: "لا تملك صلاحية هذا الإجراء" };
  },
  // F4 likewise: Firebase's schedule says nothing of reviews, and the board asks for no stars there.
  async rate() {
    return { ok: false, message: "لا تملك صلاحية هذا الإجراء", again: false };
  },
};
