// منصة مقاولون — «إلغاء المشروع» asked in TWO steps, as closing is (the owner, 18 Nov 2026; the app's 55877fb5,
// applications_section.dart's confirmCancelProject): a warning in red naming the contractor whose offer was accepted, the note
// that both may rate, «متابعة الإلغاء» / «تراجع»; then «إلغاء المشروع نهائيًا؟» / «لا يمكن التراجع عن هذا.» / «نعم، ألغِ المشروع» /
// «تراجع». Only the second yes sends; «تراجع» at either sends nothing. The words held to the Dart.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const DART = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/applications_section.dart"), "utf8");

describe("the two steps, in the app's words", () => {
  it("every word is the app's const, word for word", async () => {
    const m = await import("@/components/me/CancelProject");
    const consts: [string, string][] = [
      ["kCancelProjectButton", m.CANCEL_PROJECT_BUTTON], ["kCancelProjectTitle", m.CANCEL_PROJECT_TITLE],
      ["kCancelProjectRateNote", m.CANCEL_PROJECT_RATE_NOTE], ["kCancelProjectContinue", m.CANCEL_PROJECT_CONTINUE],
      ["kCancelProjectFinalTitle", m.CANCEL_PROJECT_FINAL_TITLE], ["kCancelProjectFinalBody", m.CANCEL_PROJECT_FINAL_BODY],
      ["kCancelProjectConfirm", m.CANCEL_PROJECT_CONFIRM], ["kCancelProjectBack", m.CANCEL_PROJECT_BACK],
      ["kCancelProjectDone", m.CANCEL_PROJECT_DONE],
    ];
    for (const [name, words] of consts) expect(DART, name).toContain(`const String ${name} = '${words}';`);
    expect(DART).toContain(`const String kCancelProjectFailed = '${m.CANCEL_FAILED}';`);
  });

  it("the warning names the hired contractor, «المقاول» for nobody, in the Dart's two literals joined", async () => {
    const { cancelProjectWarning } = await import("@/components/me/CancelProject");
    const literals = DART.match(/return 'انتبه: قبلت عرض \$who\. ([^']*)'\s*\n\s*'([^']*)';/);
    expect(literals).not.toBeNull();
    const [, first, second] = literals!;
    expect(cancelProjectWarning(" مؤسسة ضحى ")).toBe(`انتبه: قبلت عرض مؤسسة ضحى. ${first}${second}`);
    expect(cancelProjectWarning("  ")).toBe(`انتبه: قبلت عرض المقاول. ${first}${second}`);
    expect(DART).toContain("final String who = contractorName.trim().isEmpty ? 'المقاول' : contractorName.trim();");
  });

  it("step one is the warning with its note and «متابعة الإلغاء»; step two the last word and «نعم، ألغِ المشروع»", async () => {
    const m = await import("@/components/me/CancelProject");
    const [one, two] = m.cancelSteps("أبو فهد");
    expect(one).toEqual({ step: 1, title: "إلغاء المشروع؟", body: m.cancelProjectWarning("أبو فهد"), note: m.CANCEL_PROJECT_RATE_NOTE, yes: "متابعة الإلغاء" });
    expect(two).toEqual({ step: 2, title: "إلغاء المشروع نهائيًا؟", body: "لا يمكن التراجع عن هذا.", note: "", yes: "نعم، ألغِ المشروع" });
    // The app's: the first step's words in red, the note under it; the second step's title in the page's ink.
    expect(DART).toContain("title: Text(title, style: MyStyles.textMedium.copyWith(color: step == 1 ? red : MyStyles.c2, fontSize: 16.r)),");
    expect(DART).toContain("color: step == 1 ? red : Colors.black87,");
  });
});

describe("only the second yes sends", () => {
  it("yes at the first goes on and sends nothing; yes at the second sends; «تراجع» at either closes and sends nothing", async () => {
    const { cancelAnswer } = await import("@/components/me/CancelProject");
    expect(cancelAnswer(1, true)).toEqual({ next: 2, send: false });
    expect(cancelAnswer(2, true)).toEqual({ next: 2, send: true });
    expect(cancelAnswer(1, false)).toEqual({ next: 0, send: false });
    expect(cancelAnswer(2, false)).toEqual({ next: 0, send: false });
    // The app's: «تراجع» at either step is false, and the second is asked only after a yes to the first.
    expect(DART).toContain("if (!goOn || !context.mounted) return false;");
  });

  it("the page draws the button only; the steps open on the visitor's tap", async () => {
    const { CancelProject } = await import("@/components/me/CancelProject");
    const html = renderToStaticMarkup(createElement(CancelProject, { projectId: "p", contractorName: "أبو فهد" }));
    expect(html).toContain(">إلغاء المشروع</button>");
    expect(html).not.toContain("متابعة الإلغاء");
    expect(html).not.toContain("انتبه");
    const src = readFileSync(join(__dirname, "..", "..", "components", "me", "CancelProject.tsx"), "utf8");
    expect(src).toContain("if (!answer.send || phase !== \"idle\") return;");
    expect(src).toContain("const done = await sendCancel(projectId);");
    expect(src.match(/sendCancel\(projectId\)/g)).toHaveLength(1);
  });
});
