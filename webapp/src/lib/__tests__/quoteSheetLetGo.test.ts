// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — the offer sheet lets go of typing before a day's picker opens (the app's 1e18f6ba2, the offer walk's F2:
// `_pickDay` unfocuses the field typed in last before `showDatePicker`, for the start, the end and a milestone's end). The
// calendar hands the focus back to its own trigger on a pick, so on the site the typed field never takes it back — but a phone's
// browser that does not focus a pressed button (iOS Safari) keeps the keyboard of the amount up until the month's first day takes
// the focus. The press on a day lets the field go first, as the milestone sheet's two days do (letGoOfTyping, shared).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { letGoOfTyping } from "@/lib/letGoOfTyping";
import { letGoOfTyping as fromMilestoneSheet } from "@/components/milestones/MilestoneSheet";

const SRC = join(__dirname, "..", "..");
const sheet = readFileSync(join(SRC, "components/quote/QuoteSheet.tsx"), "utf8");
const dart = readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/widgets/quotes/quote_form.dart"), "utf8");

const field = (tag: string) => {
  const el = { blurred: 0, blur() { el.blurred++; }, matches: (sel: string) => sel.split(",").map((x) => x.trim()).includes(tag) };
  return el as unknown as Element & { blurred: number };
};

describe("a day in the offer sheet lets the typed field go first", () => {
  it("the app unfocuses before its one picker opens, which the start, the end and a milestone's end all use", () => {
    const at = dart.indexOf("FocusManager.instance.primaryFocus?.unfocus();");
    expect(at).toBeGreaterThan(dart.indexOf("Future<String?> _pickDay("));
    expect(at).toBeLessThan(dart.indexOf("showDatePicker("));
    expect(dart.match(/_pickDay\(/g)!.length).toBeGreaterThanOrEqual(4);
  });

  it("an amount and a text field let go; a button, a day, or nothing does not", () => {
    const [amount, details, button] = [field("input"), field("textarea"), field("button")];
    for (const held of [amount, details, button]) letGoOfTyping(held);
    letGoOfTyping(null);
    expect([amount.blurred, details.blurred, button.blurred]).toEqual([1, 1, 0]);
    // The milestone sheet's own export is this function, not a copy that can drift.
    expect(fromMilestoneSheet).toBe(letGoOfTyping);
  });

  it("the period's two days sit in one row that catches the press before the day's own", () => {
    const row = sheet.indexOf('className="grid grid-cols-2 gap-2" onClickCapture={() => letGoOfTyping(document.activeElement)}');
    expect(row).toBeGreaterThan(-1);
    const end = sheet.indexOf("</div>", row);
    expect(sheet.slice(row, end).match(/<CalendarPopover/g)).toHaveLength(2);
  });

  it("a milestone's end is caught around the day alone: a press on the amount beside it is typing and keeps its focus", () => {
    const at = sheet.indexOf("<div onClickCapture={() => letGoOfTyping(document.activeElement)}>");
    expect(at).toBeGreaterThan(-1);
    const wrapped = sheet.slice(at, sheet.indexOf("</div>", at));
    expect(wrapped.match(/<CalendarPopover/g)).toHaveLength(1);
    expect(wrapped).not.toContain("AmountBox");
    // And no row that holds an amount catches presses: the two handlers are the period's and this one.
    expect(sheet.match(/onClickCapture=/g)).toHaveLength(2);
  });
});
