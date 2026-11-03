// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { describe, expect, it, vi } from "vitest";

// rev11's PC-a (FEATURE REVIEW 11): the chip reads COMPLAINT_STATUS_MODERATOR_LABEL, and the file's timeline must ask
// the same map, as the app's moderatorWords does, never a list of the states it holds today. So a third state is given
// moderator's words here, and the timeline must say them. Red while moderatorWords named its two states.
vi.mock("@/lib/models/complaint", async (actual) => {
  const m = await actual<typeof import("@/lib/models/complaint")>();
  return { ...m, COMPLAINT_STATUS_MODERATOR_LABEL: { ...m.COMPLAINT_STATUS_MODERATOR_LABEL, appealed: "تظلّم مقدم الشكوى" } };
});

const { moderatorWords } = await import("@/lib/models/complaintQueueApi");

describe("a stage's status in a moderator's words is asked of the chip's map (PC-a)", () => {
  it("a state given moderator's words in the map reaches the timeline", () => {
    expect(moderatorWords("appealed", "قيد التظلم")).toBe("تظلّم مقدم الشكوى");
  });
  it("CONTROL: the two the map holds today, and a state it gives no words of its own", () => {
    expect(moderatorWords("awaitingComplainant", "بانتظار إيضاح منك")).toBe("بانتظار إيضاح من مقدم الشكوى");
    expect(moderatorWords("withdrawn", "مسحوبة بطلبك")).toBe("سحبها مقدم الشكوى");
    expect(moderatorWords("inReview", "قيد المعالجة من الخادم")).toBe("قيد المعالجة من الخادم");
  });
  it("a status the map does not hold keeps the server's words", () => {
    expect(moderatorWords("somethingNew", "كلمات الخادم")).toBe("كلمات الخادم");
    expect(moderatorWords("__proto__", "كلمات الخادم")).toBe("كلمات الخادم");
  });
});
