// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The finished plan's rating carries the four detailed scores to F4 (fixH 1/2, the app's 265fc7574; the owner, 23 Nov 2026, first-hand:
// «projetc rating anywhere should be the same with the four criteria»). What the board files is the app cubit's rule, word for word:
// the RATED side's own four only (a customer scores the contractor's, a contractor the customer's: 0505), a score of the other
// side's dropped rather than sent to be refused, and a score outside one to five refused before a byte, as an out-of-range star is.
// What it refuses with is the cubit's too (the review's F1 and F6): «سبق أن قيّمت هذا المشروع» for a rating already on record on a
// finished schedule, «تعذر إضافة هذا التقييم» for any other.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  PLAN_RATING_ALREADY, PLAN_RATING_FAILED, PLAN_RATING_REFUSED, ratingCameTo, ratingCriteriaFor, ratingToFile, type ProjectPlan,
} from "@/lib/models/projectPlan";
import { CONTRACTOR_CRITERIA, CUSTOMER_CRITERIA } from "@/lib/models/reviewCompose";

const ROOT = join(__dirname, "..", "..", "..", "..");
const repo = (p: string) => readFileSync(join(ROOT, p), "utf8");

const DONE = "2026-11-08T12:00:00.000Z";
const PLAN = (extra: Partial<ProjectPlan> = {}): ProjectPlan => ({
  contractorPhone: "", contractorName: "مؤسسة السباكة", createdAt: "", completedAt: DONE, canReview: true,
  stages: [{ id: "s1", title: "الهدم", amount: 5000, status: "paid", updatedAt: "", note: "", dueAt: "", photos: [] }], ...extra,
});

describe("what the board files: the rated side's four, and a score out of range refuses", () => {
  const all8 = {
    workmanship: 1, punctuality: 2, cleanliness: 3, priceAccuracy: 4,
    requirementsClarity: 5, paymentCommitment: 4, responsiveness: 3, agreementCommitment: 2,
  };

  it("a customer's rating carries the contractor's four, a contractor's the customer's four, and a score of the other side's is dropped", () => {
    expect(ratingCriteriaFor("customer", all8)).toEqual({ workmanship: 1, punctuality: 2, cleanliness: 3, priceAccuracy: 4 });
    expect(ratingCriteriaFor("contractor", all8)).toEqual({ requirementsClarity: 5, paymentCommitment: 4, responsiveness: 3, agreementCommitment: 2 });
    expect(Object.keys(ratingCriteriaFor("customer", all8)!)).toEqual(CONTRACTOR_CRITERIA.map((c) => c.key));
    expect(Object.keys(ratingCriteriaFor("contractor", all8)!)).toEqual(CUSTOMER_CRITERIA.map((c) => c.key));
  });

  it("none scored is none sent: the stars alone are a rating; an onlooker has no side", () => {
    expect(ratingCriteriaFor("customer", {})).toEqual({});
    expect(ratingCriteriaFor("contractor", { workmanship: 3 })).toEqual({});
    expect(ratingCriteriaFor("observer", { workmanship: 3 })).toBeNull();
  });

  it("a kept score outside one to five, or no number, refuses the whole rating; one of the other side's does not", () => {
    for (const bad of [0, 0.5, 0.9, 5.01, 5.5, 6, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(ratingCriteriaFor("customer", { workmanship: bad }), String(bad)).toBeNull();
    }
    for (const edge of [1, 5]) expect(ratingCriteriaFor("customer", { workmanship: edge })).toEqual({ workmanship: edge });
    expect(ratingCriteriaFor("customer", { workmanship: 4, requirementsClarity: 9 })).toEqual({ workmanship: 4 });
    expect(ratingCriteriaFor("contractor", { requirementsClarity: 9 })).toBeNull();
  });

  it("the Dart cubit's own rule, word for word: the side re-derived from the role, then the range", () => {
    const cubit = repo("mobile-app/lib/logic/project_plan_cubit/project_plan_cubit.dart");
    expect(cubit).toContain("final List<ReviewCriterion> ofSide = asCustomer ? ReviewCriterion.ofContractor : ReviewCriterion.ofCustomer;");
    expect(cubit).toContain("if (ofSide.contains(e.key)) e.key: e.value,");
    expect(cubit).toContain("if (scores.values.any((double v) => !v.isFinite || v < 1 || v > 5)) return no;");
    // The two fours are the Dart's, key for key and in its order (the names F4 takes).
    const model = repo("mobile-app/lib/data/models/rate__model.dart");
    const list = (side: string, keys: readonly string[]) => new RegExp(`${side} = <ReviewCriterion>\\[\\s*${keys.join(",\\s*")},?\\s*\\]`);
    expect(model).toMatch(list("ofContractor", CONTRACTOR_CRITERIA.map((c) => c.key)));
    expect(model).toMatch(list("ofCustomer", CUSTOMER_CRITERIA.map((c) => c.key)));
  });

  it("the board files what a party may: the rated side's four with a whole star one to five, and nothing for anyone else", () => {
    const plan = PLAN();
    expect(ratingToFile("customer", plan, false, 4, "", { workmanship: 5, requirementsClarity: 2 })).toEqual({ ok: true, criteria: { workmanship: 5 } });
    expect(ratingToFile("contractor", plan, false, 1, "ملتزم", {})).toEqual({ ok: true, criteria: {} });
    expect(ratingToFile("contractor", plan, false, 5, "", { responsiveness: 3 })).toEqual({ ok: true, criteria: { responsiveness: 3 } });
  });

  it("a party whose rating is on record is told «سبق أن قيّمت هذا المشروع»: thanked here, or E1 no longer lets them review, on a finished schedule", () => {
    const already = { ok: false, say: PLAN_RATING_ALREADY };
    expect(ratingToFile("customer", PLAN(), true, 4, "", {})).toEqual(already);
    expect(ratingToFile("contractor", PLAN({ canReview: false }), false, 4, "", {})).toEqual(already);
    // The role comes first, and an unfinished schedule is not «already».
    expect(ratingToFile("customer", PLAN({ completedAt: null }), true, 4, "", {})).toEqual({ ok: false, say: PLAN_RATING_REFUSED });
    expect(ratingToFile("observer", PLAN({ canReview: false }), false, 4, "", {})).toEqual({ ok: false, say: PLAN_RATING_REFUSED });
  });

  it("every other refusal is «تعذر إضافة هذا التقييم»: a job still open, an onlooker, a star that is not a whole one to five, words over the cap, a bad score", () => {
    const no = { ok: false, say: PLAN_RATING_REFUSED };
    const plan = PLAN();
    expect(ratingToFile("customer", PLAN({ completedAt: null }), false, 4, "", {})).toEqual(no);
    expect(ratingToFile("observer", plan, false, 4, "", {})).toEqual(no);
    for (const stars of [0, 6, 4.5, -1, Number.NaN]) expect(ratingToFile("customer", plan, false, stars, "", {}), String(stars)).toEqual(no);
    // 400 code points are the cap, an emoji is one, and the words are trimmed first.
    expect(ratingToFile("customer", plan, false, 4, `  ${"ب".repeat(400)}  `, {}).ok).toBe(true);
    expect(ratingToFile("customer", plan, false, 4, "😀".repeat(400), {}).ok).toBe(true);
    expect(ratingToFile("customer", plan, false, 4, "ب".repeat(401), {})).toEqual(no);
    expect(ratingToFile("customer", plan, false, 4, "😀".repeat(401), {})).toEqual(no);
    // A bad score of the rated side's refuses; the stars are checked first.
    expect(ratingToFile("customer", plan, false, 4, "", { punctuality: 7 })).toEqual(no);
  });

  it("the sentences and the order of the refusals are the Dart cubit's, word for word", () => {
    const cubit = repo("mobile-app/lib/logic/project_plan_cubit/project_plan_cubit.dart");
    expect(cubit).toContain(`const String kPlanRatingAlready = '${PLAN_RATING_ALREADY}';`);
    expect(cubit).toContain(`const String kPlanRatingRefused = '${PLAN_RATING_REFUSED}';`);
    expect(cubit).toContain("if (!plan.shouldRequestRatingFrom(asCustomer: asCustomer)) return plan.isComplete ? const RatingSend.refused(kPlanRatingAlready) : no;");
    expect(cubit).toContain("if (asCustomer ? !isCustomer : !isContractor) return no;");
    expect(cubit).toContain("if (!rate.isFinite || rate <= 0 || rate > 5) return no;");
    expect(cubit).toContain("if (codePointCount(words) > kMaxReviewBodyChars) return no;");
    expect(cubit).toContain("return Future<RatingSend>.value(const RatingSend.refused(kPlanRatingRefused));");
    // «سبق أن قيّمت هذا المشروع» is also the API table's for `already_reviewed`; a send that threw says nothing of its own and is worth another try.
    expect(cubit).toContain(`if (error is StateError) return error.message;\n    return '${PLAN_RATING_FAILED}';`);
    expect(cubit).toContain("return RatingSend.retry(_describeError(e));");
    expect(cubit).toContain("return RatingSend.refused(e.say);");
    // G1 (the app's a34a521c3): the server's 409 is the side's say on record but NOT these words: the side is marked rated as before (so the
    // prompt stops) and the answer is `already`, refused with kPlanRatingAlready — not `taken`, which the page thanks. The marking comes
    // before the answer is returned, and the bool doors mean «on record».
    expect(cubit).toContain("bool already = false;");
    expect(cubit).toContain("} on AlreadyReviewedException {");
    expect(cubit).toMatch(/\} on AlreadyReviewedException \{[^}]*\n\s+already = true;\n\s+\}/);
    expect(cubit).toContain("final RatingSend done = already ? const RatingSend.already(kPlanRatingAlready) : const RatingSend.taken();");
    expect(cubit).toContain("if (isClosed) return done;");
    expect(cubit.indexOf("plan.ratedByCustomer = true;")).toBeLessThan(cubit.indexOf("      return done;"));
    expect(cubit.indexOf("plan.ratedByContractor = true;")).toBeLessThan(cubit.indexOf("      return done;"));
    expect(cubit.match(/\)\.onRecord;/g)).toHaveLength(3);
    // The marked plan is what the cubit emits before it answers: the card turns to its thanks line (the page reads `shouldRequestRating`).
    const marked = cubit.slice(cubit.indexOf("      if (asCustomer) {\n        plan.ratedByCustomer = true;"), cubit.indexOf("      return done;"));
    expect(marked).toContain("plan.ratedByContractor = true;");
    expect(marked).toContain("emit(ProjectPlanReady(plan: plan));");
  });
});

describe("what the board does with the engine's answer (G1): a rating the server says is already on record is said once, closes the box, thanks nobody, and marks the side rated", () => {
  it("on record is taken, and the side is rated", () => {
    expect(ratingCameTo({ ok: true })).toEqual({ sent: { kind: "taken" }, rated: true });
  });

  it("409 already_reviewed: refused with «سبق أن قيّمت هذا المشروع» (the box closes, the page says it once, NO thanks), and the side IS rated, so the prompt stops", () => {
    const came = ratingCameTo({ ok: false, message: PLAN_RATING_ALREADY, again: false, already: true });
    expect(came).toEqual({ sent: { kind: "refused", say: PLAN_RATING_ALREADY }, rated: true });
    // Not «taken»: the page thanks on taken alone (PlanCompletionCard's onRated).
    expect(came.sent.kind).not.toBe("taken");
  });

  it("worth another try is the box's, and the side is not rated; a refusal by name closes the box, and the side is not rated either", () => {
    expect(ratingCameTo({ ok: false, message: "x", again: true })).toEqual({ sent: { kind: "retry", say: "x" }, rated: false });
    expect(ratingCameTo({ ok: false, message: "لا تملك صلاحية هذا الإجراء", again: false })).toEqual({ sent: { kind: "refused", say: "لا تملك صلاحية هذا الإجراء" }, rated: false });
    // `already: false` is no «already».
    expect(ratingCameTo({ ok: false, message: "y", again: false, already: false })).toEqual({ sent: { kind: "refused", say: "y" }, rated: false });
  });
});
