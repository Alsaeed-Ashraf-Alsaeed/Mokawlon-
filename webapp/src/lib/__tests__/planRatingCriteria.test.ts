// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The finished plan's rating carries the four detailed scores to F4 (fixH 1/2, the app's 265fc7574; the owner, 23 Nov 2026, first-hand:
// «projetc rating anywhere should be the same with the four criteria»). What the board files is the app cubit's rule, word for word:
// the RATED side's own four only (a customer scores the contractor's, a contractor the customer's: 0505), a score of the other
// side's dropped rather than sent to be refused, and a score outside one to five refused before a byte, as an out-of-range star is.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { criteriaToFile, ratingCriteriaFor, type ProjectPlan } from "@/lib/models/projectPlan";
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
    for (const bad of [0, 0.5, 6, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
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
    expect(cubit).toContain("if (scores.values.any((double v) => !v.isFinite || v < 1 || v > 5)) return false;");
    // The two fours are the Dart's, key for key and in its order (the names F4 takes).
    const model = repo("mobile-app/lib/data/models/rate__model.dart");
    const list = (side: string, keys: readonly string[]) => new RegExp(`${side} = <ReviewCriterion>\\[\\s*${keys.join(",\\s*")},?\\s*\\]`);
    expect(model).toMatch(list("ofContractor", CONTRACTOR_CRITERIA.map((c) => c.key)));
    expect(model).toMatch(list("ofCustomer", CUSTOMER_CRITERIA.map((c) => c.key)));
  });

  it("the board files nothing for a party who has rated, a job still open, an onlooker, or a star that is not a whole one to five", () => {
    const plan = PLAN();
    expect(criteriaToFile("customer", plan, false, 4, { workmanship: 5 })).toEqual({ workmanship: 5 });
    expect(criteriaToFile("contractor", plan, false, 1, {})).toEqual({});
    expect(criteriaToFile("customer", plan, true, 4, {})).toBeNull();
    expect(criteriaToFile("customer", PLAN({ canReview: false }), false, 4, {})).toBeNull();
    expect(criteriaToFile("customer", PLAN({ completedAt: null }), false, 4, {})).toBeNull();
    expect(criteriaToFile("observer", plan, false, 4, {})).toBeNull();
    for (const stars of [0, 6, 4.5, -1, Number.NaN]) expect(criteriaToFile("customer", plan, false, stars, {}), String(stars)).toBeNull();
    // A bad score of the rated side's refuses; the stars are still checked first.
    expect(criteriaToFile("customer", plan, false, 4, { punctuality: 7 })).toBeNull();
  });
});

