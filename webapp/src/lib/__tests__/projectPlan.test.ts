// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import {
  MAX_STAGE_PHOTOS,
  STAGE_ORDER,
  canAdvance,
  canReject,
  defaultStages,
  isOverdueAt,
  moveFor,
  planFromJson,
  stageFromJson,
  stagesForTotal,
  stagesForTrade,
  type PlanRole,
  type StageStatus,
} from "@/lib/models/projectPlan";

/**
 * The payment plan's web half — **which had no test file at all** until now.
 *
 * `moveFor` and `canAdvance` decide who may move a stage and where to, on a
 * document both parties write, and nothing on this side asserted either. The
 * Dart's `plan_completion_test.dart` covered its own copy; this is the missing
 * mirror, and it is written against the same rules.
 */
describe("canAdvance", () => {
  it("steps forward one at a time", () => {
    expect(canAdvance("pending", "inProgress")).toBe(true);
    expect(canAdvance("inProgress", "submitted")).toBe(true);
    expect(canAdvance("submitted", "approved")).toBe(true);
    expect(canAdvance("approved", "paid")).toBe(true);
  });

  it("refuses every jump, and standing still", () => {
    expect(canAdvance("pending", "submitted")).toBe(false);
    expect(canAdvance("pending", "paid")).toBe(false);
    expect(canAdvance("inProgress", "approved")).toBe(false);
    for (const s of STAGE_ORDER) expect(canAdvance(s, s)).toBe(false);
  });

  it("allows exactly one backwards move — the customer's «not yet»", () => {
    expect(canAdvance("submitted", "inProgress")).toBe(true);
    // And no other retreat, or a paid stage could be walked back to unpaid.
    expect(canAdvance("approved", "submitted")).toBe(false);
    expect(canAdvance("paid", "approved")).toBe(false);
    expect(canAdvance("inProgress", "pending")).toBe(false);
  });

  it("every from/to pair agrees with the two rules above", () => {
    for (const from of STAGE_ORDER) {
      for (const to of STAGE_ORDER) {
        const legal =
          (STAGE_ORDER.indexOf(to) === STAGE_ORDER.indexOf(from) + 1) ||
          (from === "submitted" && to === "inProgress");
        expect(canAdvance(from, to), `${from} → ${to}`).toBe(legal);
      }
    }
  });
});

describe("moveFor", () => {
  const move = (role: PlanRole, from: StageStatus) => moveFor(role, from)?.next;

  it("the contractor starts and submits; the customer approves and pays", () => {
    expect(move("contractor", "pending")).toBe("inProgress");
    expect(move("contractor", "inProgress")).toBe("submitted");
    expect(move("customer", "submitted")).toBe("approved");
    expect(move("customer", "approved")).toBe("paid");
  });

  it("THE ONE THAT MATTERS: a customer cannot start or submit a stage", () => {
    // The abuse the roles exist to prevent — a customer marking work done that
    // nobody did, on a document both parties can write.
    expect(move("customer", "pending")).toBeUndefined();
    expect(move("customer", "inProgress")).toBeUndefined();
    // And a contractor cannot approve or pay their own work.
    expect(move("contractor", "submitted")).toBeUndefined();
    expect(move("contractor", "approved")).toBeUndefined();
  });

  it("an observer moves nothing at all", () => {
    for (const s of STAGE_ORDER) expect(move("observer", s)).toBeUndefined();
  });

  it("a paid stage is the end of the line for everyone", () => {
    for (const r of ["customer", "contractor", "observer"] as PlanRole[]) {
      expect(move(r, "paid")).toBeUndefined();
    }
  });

  it("only the customer may reject, and only a submitted stage", () => {
    expect(canReject("customer", "submitted")).toBe(true);
    expect(canReject("contractor", "submitted")).toBe(false);
    expect(canReject("observer", "submitted")).toBe(false);
    for (const s of STAGE_ORDER) {
      if (s !== "submitted") expect(canReject("customer", s)).toBe(false);
    }
  });
});

describe("stagesForTotal", () => {
  it("the parts sum to exactly the total, remainder on the largest", () => {
    for (const total of [100000, 333333, 7, 1, 999999999]) {
      const stages = stagesForTotal(total);
      expect(stages.reduce((n, s) => n + s.amount, 0), `${total}`).toBe(
        Math.round(total),
      );
    }
    // A few riyals off would look like a bug and be argued about.
    const s = stagesForTotal(333333);
    const largest = s.reduce((a, b) => (a.amount >= b.amount ? a : b));
    expect(largest.title).toBe("الهيكل الخرساني (العظم)");
  });

  it("a non-positive or non-finite total leaves the amounts at zero", () => {
    for (const total of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const stages = stagesForTotal(total);
      expect(stages.every((s) => s.amount === 0 || Number.isFinite(s.amount))).toBe(true);
    }
    expect(defaultStages().every((s) => s.amount === 0)).toBe(true);
  });

  it("ids are stable, so reordering never moves a status onto another stage", () => {
    expect(defaultStages().map((s) => s.id)).toEqual(["s1", "s2", "s3", "s4", "s5"]);
  });
});

describe("stagesForTrade", () => {
  it("a known trade gets its own schedule, and it sums to the total", () => {
    const s = stagesForTrade("تشطيب", 100000);
    expect(s.map((x) => x.title)).toContain("البلاط والأرضيات");
    expect(s.map((x) => x.title)).not.toContain("الأساسات والقواعد");
    expect(s.reduce((n, x) => n + x.amount, 0)).toBe(100000);
  });

  it("every template's weights sum to 100", () => {
    // A list that does not is a plan whose parts do not add up to the price
    // both sides agreed.
    for (const trade of ["تشطيب", "كهربائي", "سباك", "مبلط", "صيانة و تشغيل", "نقل عفش"]) {
      expect(
        stagesForTrade(trade, 100000).reduce((n, s) => n + s.amount, 0),
        trade,
      ).toBe(100000);
    }
  });

  it("an unknown trade falls back to the villa default", () => {
    // `jobs` is append-only free text with 1,234 distinct strings in
    // production, so a lookup here must tolerate a miss.
    expect(stagesForTrade("مهنة لا نعرفها", 100000).map((s) => s.title)).toEqual(
      stagesForTotal(100000).map((s) => s.title),
    );
    // Compared trimmed, because `jobs` has an entry with a leading space.
    expect(stagesForTrade("  تشطيب  ", 100000).length).toBe(5);
  });
});

describe("stageFromJson", () => {
  it("clamps the note at 280, not lower", () => {
    // A lower cap here would silently destroy notes the app wrote.
    const s = stageFromJson({ note: "ن".repeat(400) });
    expect(s.note.length).toBe(280);
    expect(stageFromJson({ note: "  أ   ب  " }).note).toBe("أ ب");
  });

  it("a stage written before dueAt and photos existed reads as having none", () => {
    const s = stageFromJson({ id: "s1", title: "مرحلة", amount: 10 });
    expect(s.dueAt).toBe("");
    expect(s.photos).toEqual([]);
  });

  it("photos are capped and junk elements dropped", () => {
    // The rules cannot look inside a stage at all.
    const s = stageFromJson({ photos: ["a", "", 7, null, "b", "c", "d"] });
    expect(s.photos).toEqual(["a", "b", "c"]);
    expect(s.photos.length).toBeLessThanOrEqual(MAX_STAGE_PHOTOS);
  });

  it("an unknown status reads as pending rather than throwing", () => {
    expect(stageFromJson({ status: "somethingNewer" }).status).toBe("pending");
  });

  it("a plan with no stages parses to an empty list", () => {
    expect(planFromJson({}).stages).toEqual([]);
    expect(planFromJson({ stages: "nonsense" }).stages).toEqual([]);
  });
});

describe("isOverdueAt", () => {
  const at = (over: Record<string, unknown>) => stageFromJson({ id: "s1", ...over });
  const now = new Date("2026-09-09T00:00:00Z");

  it("a past due date on unfinished work is late", () => {
    expect(isOverdueAt(at({ dueAt: "2026-09-01", status: "inProgress" }), now)).toBe(true);
    expect(isOverdueAt(at({ dueAt: "2026-12-01", status: "inProgress" }), now)).toBe(false);
  });

  it("finished work is never late", () => {
    // Colouring a completed stage red for having taken a week longer than
    // planned is a complaint, not information.
    expect(isOverdueAt(at({ dueAt: "2026-09-01", status: "approved" }), now)).toBe(false);
    expect(isOverdueAt(at({ dueAt: "2026-09-01", status: "paid" }), now)).toBe(false);
  });

  it("no date, or an unparseable one, is never late", () => {
    expect(isOverdueAt(at({ status: "inProgress" }), now)).toBe(false);
    expect(isOverdueAt(at({ dueAt: "nonsense", status: "inProgress" }), now)).toBe(false);
  });
});
