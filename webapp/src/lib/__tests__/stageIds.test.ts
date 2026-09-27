// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it } from "vitest";
import { nextStageId, withStageIds } from "@/lib/stageIds";

const ids = (...xs: string[]) => xs.map((id) => ({ id }));

describe("a milestone's id is one no milestone on the list carries", () => {
  it("after the largest p<n>, never the list's length — «p2» removed from p1, p2, p3 does not mint «p3» again", () => {
    expect(nextStageId(ids("p1", "p3"))).toBe("p4");
    expect(nextStageId([])).toBe("p1");
    expect(nextStageId(ids("p1", "p2", "p3"))).toBe("p4");
    // An id of another shape is not a number to count past, and cannot be the next one.
    expect(nextStageId(ids("foundation", "p2"))).toBe("p3");
  });

  it("a milestone without an id, or with one another milestone already carries, takes the next free one — never one counted from its position", () => {
    expect(withStageIds(ids("p1", "", "p2")).map((s) => s.id)).toEqual(["p1", "p3", "p2"]);
    expect(withStageIds(ids("p2", "p2")).map((s) => s.id)).toEqual(["p2", "p3"]);
    const kept = ids("p1", "p5");
    expect(withStageIds(kept)).toEqual(kept);
  });
});
