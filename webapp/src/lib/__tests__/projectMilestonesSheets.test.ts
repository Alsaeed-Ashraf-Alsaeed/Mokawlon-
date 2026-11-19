// منصة مقاولون — the milestones' sheets on the site (the app's milestone_sheets.dart): the add and edit sheet in its three modes,
// the reason sheet a «no» is sent from, and the questions asked before a step — drawn as a browser gets them (react-dom/server),
// and what the sheet does with what was typed and with the server's refusal. Every word expected is written out here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { MilestoneSheet, MilestoneSheetForm } from "@/components/milestones/MilestoneSheet";
import { ReasonSheetForm } from "@/components/milestones/ReasonSheet";
import { ConfirmStepBody } from "@/components/milestones/ConfirmStep";
import { MilestoneButton } from "@/components/milestones/MilestoneButton";
import {
  confirmCloseWords, confirmDoneWords, milestonesPage, sheetRefusal, sheetVerdict, type MilestoneSheetMode, type MilestoneValues,
} from "@/lib/models/projectMilestones";

const NAME = "مؤسسة فوز";
const TODAY = "2026-12-15";
const WAS: MilestoneValues = { title: "التبليط", details: "بلاط الدور الأرضي", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 4500.5 };
const never = async () => null;

const sheet = (mode: MilestoneSheetMode, initial: MilestoneValues | null = null) => renderToStaticMarkup(createElement(MilestoneSheetForm, {
  mode, otherName: NAME, initial, today: TODAY, onSubmit: never, onClose: () => {}, headingId: "h",
}));
/** The visible text of `html`, tags dropped. */
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const attr = (html: string, tag: string, name: string) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*\\b${name}="([^"]*)"`, "g"))].map((m) => m[1]);

describe("THE ADD AND EDIT SHEET, as drawn", () => {
  it("«مرحلة جديدة»: its note by name, every input with its label and hint, both days unpicked, the send", () => {
    const html = sheet("add");
    expect(text(html)).toBe(
      `مرحلة جديدة لا تُسجّل المرحلة إلا بموافقة ${NAME}. عنوان المرحلة التفاصيل (اختياري) من اختر اليوم إلى اختر اليوم المبلغ (ريال) إرسال الطلب`,
    );
    expect(attr(html, "input", "placeholder")).toEqual(["مثال: التبليط", "0"]);
    expect(attr(html, "textarea", "placeholder")).toEqual(["ما يشمله العمل في هذه المرحلة"]);
    // The days: two buttons (V11's CalendarPopover), each opening a month named by the app's picker heading. A button's
    // Enter is its own press, and `type="button"` sends no form: only «إرسال الطلب» submits. The days a month offers, and
    // where it opens, are the props the sheet hands it (milestonesPageMoves.test.ts); closed, no month is drawn.
    expect(html).not.toContain('type="date"');
    expect([...html.matchAll(/<button type="button"[^>]*aria-haspopup="dialog" aria-expanded="false"/g)]).toHaveLength(2);
    expect(attr(html, "div", "aria-label")).toEqual(["تاريخ البداية", "تاريخ النهاية"]);
    expect([...html.matchAll(/<div[^>]*popover="manual" role="dialog"/g)]).toHaveLength(2);
    expect(attr(html, "button", "type").filter((t) => t === "submit")).toHaveLength(1);
    expect(attr(html, "input", "aria-label")).toEqual([]);
    // The amount is typed left to right, with the decimal keyboard.
    expect(html).toMatch(/<input[^>]*inputMode="decimal"[^>]*dir="ltr"|<input[^>]*dir="ltr"[^>]*inputMode="decimal"/);
    // The way out is «تراجع», never «إلغاء».
    expect(attr(html, "button", "aria-label")).toEqual(["تراجع"]);
    expect(html).not.toContain("إلغاء");
  });

  it("an edit starts from the milestone's own values; «تعديل المرحلة» for an agreed one, «تعديل المرحلة المقترحة» for my proposal", () => {
    const change = sheet("change", WAS);
    expect(text(change)).toContain(`تعديل المرحلة يبقى الحالي ساريًا حتى موافقة ${NAME} على التعديل.`);
    expect(text(change)).toContain("من 10 ديسمبر 2026 إلى 20 ديسمبر 2026");
    expect(text(change)).toMatch(/إرسال طلب التعديل$/);
    // The days are said on their buttons; the inputs are the title and the amount.
    expect(attr(change, "input", "value")).toEqual(["التبليط", "4500.5"]);
    expect(change).toContain(">بلاط الدور الأرضي</textarea>");
    const revise = sheet("revise", WAS);
    expect(text(revise)).toContain(`تعديل المرحلة المقترحة تبقى المرحلة بانتظار موافقة ${NAME}.`);
    expect(text(revise)).toMatch(/حفظ التعديل$/);
  });

  it("a sheet draws nothing on the server: it opens on a visitor's tap, in the browser", () => {
    expect(renderToStaticMarkup(createElement(MilestoneSheet, {
      open: true, mode: "add", otherName: NAME, today: TODAY, onSubmit: never, onClose: () => {},
    }))).toBe("");
  });
});

describe("what the sheet does with what was typed, and with the server's refusal", () => {
  const draft = { title: "السباكة", details: "", startsOn: "2026-12-16", endsOn: "2026-12-20", amount: "4500" };

  it("each input's refusal; an edit that changes nothing said at the foot, never sent; else the values", () => {
    expect(sheetVerdict({ ...draft, title: " ", amount: "" }, null, TODAY)).toEqual({
      errors: { title: "اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر", amount: "اكتب مبلغًا من 0 إلى 100,000,000 ريال" },
    });
    expect(sheetVerdict({ title: "التبليط", details: "بلاط الدور الأرضي", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: "4500.50" }, WAS, TODAY))
      .toEqual({ failure: "لم تغيّر شيئًا في المرحلة" });
    expect(sheetVerdict(draft, null, TODAY)).toEqual({
      send: { title: "السباكة", details: "", startsOn: "2026-12-16", endsOn: "2026-12-20", amount: 4500 },
    });
    // A refused input is checked before «nothing changed».
    expect(sheetVerdict({ ...draft, title: "" }, WAS, TODAY)).toHaveProperty("errors");
  });

  it("a refused field is said under its input (the end day under the days), anything else at the foot", () => {
    expect(sheetRefusal({ code: "validation_failed", reason: "dates_reversed", field: "endsOn" }))
      .toEqual({ errors: { dates: "تاريخ النهاية قبل تاريخ البداية" } });
    expect(sheetRefusal({ code: "validation_failed", reason: "bad_amount", field: "amount" }))
      .toEqual({ errors: { amount: "اكتب مبلغًا من 0 إلى 100,000,000 ريال" } });
    expect(sheetRefusal({ code: "conflict", reason: "closing" }))
      .toEqual({ failure: "طُلب إغلاق المشروع، فلا تُضاف مراحل ولا تُعدّل حتى يُرد على الطلب" });
    expect(sheetRefusal({ code: "rate_limited" })).toEqual({ failure: "أرسلت طلبات كثيرة خلال وقت قصير، حاول لاحقًا" });
    // A field the door did not name by one of its reasons is not put under an input.
    expect(sheetRefusal({ code: "validation_failed", reason: "x", field: "title" })).toHaveProperty("failure");
  });
});

describe("THE REASON SHEET and THE QUESTIONS, as drawn", () => {
  it("a «no»: what is refused, whom the reason reaches, its hint, the red send", () => {
    const html = renderToStaticMarkup(createElement(ReasonSheetForm, {
      heading: "رفض التعديل", otherName: NAME, onSubmit: never, onClose: () => {}, headingId: "h",
    }));
    expect(text(html)).toBe(`رفض التعديل يصل السبب إلى ${NAME} مع الرفض. إرسال الرفض`);
    expect(attr(html, "textarea", "placeholder")).toEqual(["اكتب السبب"]);
    expect(html).toMatch(/<button type="submit"[^>]*bg-\[#c62828\]/);
  });

  it("«تم الإنجاز» asked first; the close's acceptance asked a second time, in red; «تراجع» beside each yes", () => {
    const done = renderToStaticMarkup(createElement(ConfirmStepBody, { words: confirmDoneWords("التبليط", NAME), onAnswer: () => {}, headingId: "h" }));
    expect(text(done)).toBe(`هل اكتملت مرحلة «التبليط»؟ نرسل إلى ${NAME} طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة ${NAME}. تراجع إرسال الطلب`);
    expect(done).not.toContain("#c62828");
    // The page as read just now, «التبليط» not done (C-a): the question names it.
    const shown = milestonesPage({
      requestId: "r", role: "customer", hire: "hired",
      milestones: [{ id: "m1", title: "التبليط", details: "", startsOn: "2026-12-10", endsOn: "2026-12-20", amount: 1, state: "active", mine: false }],
    })!;
    const close = renderToStaticMarkup(createElement(ConfirmStepBody, { words: confirmCloseWords(shown), onAnswer: () => {}, headingId: "h" }));
    expect(text(close)).toBe("تأكيد الإغلاق إغلاق المشروع نهائي ولا يمكن التراجع عنه. ما زالت مرحلة «التبليط» لم تكتمل. تراجع إغلاق المشروع");
    expect(close).toMatch(/<button[^>]*bg-\[#c62828\][^>]*>[\s\S]*إغلاق المشروع/);
  });

  it("a button keeps its words under its spinner and its ✓, and waits while its step is out", () => {
    const busy = renderToStaticMarkup(createElement(MilestoneButton, { label: "قبول", tone: "filled", phase: "busy" }));
    expect(busy).toContain('aria-busy="true"');
    expect(busy).toMatch(/\sdisabled=""/);
    expect(text(busy)).toBe("قبول");
    const idle = renderToStaticMarkup(createElement(MilestoneButton, { label: "قبول", tone: "filled" }));
    expect(idle).not.toMatch(/\sdisabled=""/);
    expect(idle).not.toContain("aria-busy");
  });

  it("a long label stays on one line, cut at its end where the pill cannot hold it, and whole in the title (V13's audit)", () => {
    // RateInChat's 270px card: a long «قيّم …» with a company's full name wrapped inside the pill at both widths.
    const label = "قيّم مؤسسة السباكة الحديثة للمقاولات العامة";
    const html = renderToStaticMarkup(createElement(MilestoneButton, { label, tone: "filled" }));
    // The pill may not grow past its container, nor the words' line past the pill; the words shrink and are cut.
    expect(html).toMatch(/^<button [^>]*class="[^"]*(?<![\w-])max-w-full(?![\w-])[^"]*"[^>]*title="قيّم مؤسسة السباكة الحديثة للمقاولات العامة"/);
    expect(html).toMatch(/<span class="inline-flex max-w-full items-center[^"]*">/);
    expect(html).toContain(`<span class="min-w-0 truncate">${label}</span>`);
    // A caller's own title wins.
    expect(renderToStaticMarkup(createElement(MilestoneButton, { label, tone: "filled", title: "x" }))).toMatch(/title="x"/);
  });
});

describe("the sheets' own words are the app's", () => {
  it("every Arabic word the milestones' components and page say is in the app's sheets or page", () => {
    const SRC = join(__dirname, "..", "..");
    const APP = join(SRC, "..", "..", "mobile-app", "lib");
    const app = ["ui/widgets/milestones/milestone_sheets.dart", "ui/pages/project_milestones_page.dart"]
      .map((p) => readFileSync(join(APP, p), "utf8")).join("\n");
    const said: string[] = [];
    const files = [
      ...["MilestoneDialog", "MilestoneButton", "MilestoneSheet", "ReasonSheet", "ConfirmStep", "MilestonesTimeline", "MilestonesBoard",
        "MilestonesPageView", "MilestonesSkeleton"].map((f) => `components/milestones/${f}.tsx`),
      "components/milestones/MilestonesPageEngine.ts", "app/me/chats/[id]/milestones/page.tsx",
    ];
    for (const f of files) {
      const file = ts.createSourceFile(f, readFileSync(join(SRC, f), "utf8"), ts.ScriptTarget.Latest, true);
      const walk = (n: ts.Node): void => {
        if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n)) && /[ء-ي]/.test(n.text)) said.push(n.text.trim());
        ts.forEachChild(n, walk);
      };
      walk(file);
    }
    // The components draw the model's words; any word of their own must be the app's.
    expect(said.filter((w) => !app.includes(`'${w}'`))).toEqual([]);
  });
});
