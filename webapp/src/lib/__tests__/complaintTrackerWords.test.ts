// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMPLAINT_STATUSES, complainantActionDone, noActionLeft, standingRefusal } from "@/lib/models/complaint";

// rev22's O-2 on the app's COMPLAINTS-INTAKE, the site's half: the tracker's two sentences in the app's words (the phone
// lane's INTAKE-b sends the same). A reply restarts the clock only on a case that was waiting on the complainant, and a
// withdrawn case says it was withdrawn, not that its appeal window ran out.
describe("the tracker's words after an action, and with none left", () => {
  it("a reply says the clock restarted only when the case was waiting on the complainant", () => {
    expect(complainantActionDone("respond", true)).toBe("وصلنا ردك وسُجل في سجل الشكوى، واستؤنفت مدة المعالجة.");
    expect(complainantActionDone("respond", false)).toBe("وصلنا ردك وسُجل في سجل الشكوى.");
    expect(complainantActionDone("appeal", false)).toBe("سُجل تظلمك وأُعيد فتح الشكوى للدراسة.");
    expect(complainantActionDone("withdraw", true)).toBe("سُحبت شكواك وأُغلقت بناءً على طلبك.");
  });

  it("a withdrawn case says so; every other state with no action left, that its appeal window is out", () => {
    const withdrawn = "سُحبت هذه الشكوى بطلبك وأُغلقت. يمكنك تقديم شكوى جديدة، أو التقدم مباشرة إلى الهيئة العامة للعقار على الرقم الموحد ١٩٩١١.";
    const closed = "هذه الشكوى مغلقة وانتهت مهلة التظلم عليها. يمكنك تقديم شكوى جديدة، أو التقدم مباشرة إلى الهيئة العامة للعقار على الرقم الموحد ١٩٩١١.";
    for (const s of COMPLAINT_STATUSES) expect(noActionLeft(s), s).toBe(s === "withdrawn" ? withdrawn : closed);
  });

  it("the tracker draws both through these, and reads whether the case was waiting before the answer redraws it", () => {
    const src = readFileSync(join(__dirname, "..", "..", "components", "complaints", "ComplaintTracker.tsx"), "utf8");
    expect(src).toContain("setDone(complainantActionDone(open, wasAwaiting));");
    expect(src).toContain("{noActionLeft(c.status)}");
    const run = src.slice(src.indexOf("async function run()"));
    expect(run.indexOf('const wasAwaiting = c.status === "awaitingComplainant";')).toBeLessThan(run.indexOf("await loadComplaintEngine()"));
    expect(src).not.toContain("وصلنا ردك");
  });

  // rev11, the post-push of FR13, F: a refusal re-asks the register, a case it redraws closed draws no uploader, and the
  // refusal's sentence left with the uploader (measured: the 409's alert empty after the re-track).
  it("an uploader's refusal stays where the uploader stood when the case it redraws takes no documents", () => {
    const closed = "هذه الشكوى مغلقة. يمكنك التظلم من نتيجتها أو تقديم شكوى جديدة.";
    expect(standingRefusal(false, closed)).toBe(closed);
    expect(standingRefusal(true, closed)).toBeNull();
    expect(standingRefusal(false, null)).toBeNull();
    const read = (f: string) => readFileSync(join(__dirname, "..", "..", "components", "complaints", f), "utf8");
    const up = read("EvidenceUploader.tsx");
    const branch = up.slice(up.indexOf("if (out.refused) {"), up.indexOf("} else if (!out.answered)"));
    expect(branch).toContain("setError(out.refused);");
    expect(branch).toContain("onRefused?.(out.refused);");
    const tr = read("ComplaintTracker.tsx");
    expect(tr).toContain("onRefused={setRefused}");
    expect(tr).toContain("{standingRefusal(canAttach, refused) && (");
    expect(tr.slice(tr.indexOf("{standingRefusal(canAttach, refused) && ("), tr.indexOf("{!c.canRespond && !c.canAppeal"))).toContain('role="alert"');
    // Another action starts afresh: the sentence goes before it runs.
    const run = tr.slice(tr.indexOf("async function run()"));
    expect(run.indexOf("setRefused(null);")).toBeGreaterThan(-1);
    expect(run.indexOf("setRefused(null);")).toBeLessThan(run.indexOf("await loadComplaintEngine()"));
  });
});
