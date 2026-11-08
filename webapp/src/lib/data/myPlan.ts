// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { stageFromJson, type ProjectPlan } from "@/lib/models/projectPlan";
import type { PlanView } from "../../../../backend/core/src/plan.ts";

/**
 * A project's payment schedule as its party reads it on the new backend (core's planFor, E1 — what the API's GET
 * /requests/:id/plan answers), as the app's API build reads it (plans_api.dart's planFromApi), into the site's plan
 * (W-2p): the reader's role as the API says it, the contractor by name (no phone: the new backend sends none), whether
 * the contractor accepted it, and each milestone by its key with its own id beside it — what a move is addressed to —
 * its photographs by the address the API serves each at: a legacy picture's own, an attached one's private address
 * (the API's withPhotoAddresses), which answers a party with a signed GET.
 *
 * WHAT IT LEAVES BEHIND: the contractor's account id core's row carries (contractorId), which the page has no use for.
 */
export function planFromView(v: PlanView): ProjectPlan {
  return {
    contractorPhone: "",
    contractorName: v.contractorName || "المقاول",
    createdAt: v.createdAt,
    myRole: v.myRole,
    acceptedByContractor: v.acceptedAt !== null,
    // E6: accepted once, whatever has been redrafted since — plan_close's line (canClosePlan).
    everAccepted: v.acceptedTotal !== null,
    // E7: the customer's standing ask to delete it, which the contractor answers (canAskClosePlan, closeAskStands).
    closeAskedAt: v.closeAskedAt,
    // E3: the version the contractor's acceptance names.
    structureVersion: v.structureVersion,
    // The database's completion, and whether the reader may still review the other party: the completion card's two facts.
    completedAt: v.completedAt,
    canReview: v.canReview,
    stages: v.stages.map((s) => ({
      ...stageFromJson({
        id: s.key || s.id, title: s.title, amount: s.amount, status: s.status, updatedAt: s.updatedAt, note: s.note,
        dueAt: s.dueAt ?? "",
      }),
      apiId: s.id,
      afterHandover: s.afterHandover,
      // Every photograph the milestone holds — E5 takes six — not the three Firebase's model keeps, as the app reads
      // them: evidence another client attached is still shown.
      photos: s.photos.map((ph) => ph.url ?? `/api/v1/requests/${v.requestId}/plan/stages/${s.id}/photos/${ph.ordinal}`),
    })),
  };
}
