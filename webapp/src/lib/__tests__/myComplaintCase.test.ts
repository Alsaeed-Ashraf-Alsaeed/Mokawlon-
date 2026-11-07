// منصة مقاولون — TAP GAP part 2: the case page a complaint's notice opens draws what core's door returns and nothing
// else (owner, 7 Nov: the respondent sees "The case's status only").
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MY_COMPLAINT_COPY, caseFacts } from "@/lib/models/myComplaintCase";

const CASE = { caseNumber: "MK-2026-000004-JN5B", status: "awaitingComplainant", statusLabel: "بانتظار إيضاح من مقدم الشكوى",
  registeredAt: "2026-11-07T09:48:00.000Z", dueAt: "2026-11-14T09:48:00.000Z", closedAt: null } as const;

describe("a complaint's case, as its notice opens it", () => {
  it("draws the number, the status in the reader's words, the registration in Riyadh, and the deadline while open", () => {
    expect(caseFacts({ ...CASE, role: "respondent" })).toEqual([
      { label: "رقم القيد", value: "MK-2026-000004-JN5B" },
      { label: "الحالة", value: "بانتظار إيضاح من مقدم الشكوى" },
      { label: "تاريخ القيد", value: "2026-11-07 12:48" },
      { label: "الموعد الملتزم به", value: "2026-11-14" },
    ]);
  });

  it("a closed case shows its closing, not its deadline", () => {
    expect(caseFacts({ ...CASE, role: "complainant", status: "resolved", statusLabel: "تمت المعالجة", closedAt: "2026-11-08T21:30:00.000Z" }).at(-1))
      .toEqual({ label: "تاريخ الإغلاق", value: "2026-11-09 00:30" });
  });

  it("the page reads the case through the door as the visitor, says each party's line, and links tracking only for the complainant", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app", "me", "complaints", "[id]", "page.tsx"), "utf8");
    expect(page).toContain("await asVisitor((tx) => myComplaintCase(tx, id))");
    expect(page).toContain('c.role === "complainant" ? MY_COMPLAINT_COPY.complainant : MY_COMPLAINT_COPY.respondent');
    expect(page).toMatch(/c\.role === "complainant" && \(\s*<div className="mt-4">\s*<Link href="\/complaints\/track"/);
    // Nothing else of the case reaches the page: it draws caseFacts and the role, and caseFacts reads no other field.
    expect([...page.matchAll(/\bc\.([a-zA-Z]+)/g)].map((m) => m[1]).filter((f) => f !== "role")).toEqual([]);
    expect(page).toContain('{f.label === MY_COMPLAINT_COPY.status ? f.value : <bdi dir="ltr">{f.value}</bdi>}');
    expect(MY_COMPLAINT_COPY.respondent).toBe("قُدّمت هذه الشكوى بحقك. تُعرض لك حالتها وتواريخها فقط.");
  });
});
