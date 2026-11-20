// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The calendar popover (components/ui, worker V11, 19 Nov 2026): the site's twin of the app's date picker behind the milestone
// sheet's «من» and «إلى» (milestone_sheets.dart `_pick`). Each decision as a function (calendar.ts), the app's words and
// bounds read from the Dart, and the markup the server draws, as the other ui primitives are held (primitives.test.ts).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FIRST_WEEKDAY, MONTH_TRAVEL, addDays, addMonths, calendarDay, canStep, clampDay, dayLabel, dayWords, daysInMonth, escapeCloses,
  gridKey, inRange, monthGrid, monthLabel, monthSlide, monthStep, opensOn, outside, placePopover, popoverMotion, weekHeader, weekdayOf,
} from "../calendar";
import { CALENDAR_WORDS, Calendar, CalendarPopover } from "../CalendarPopover";
import { EASE, FAST, MEDIUM, SPRING, seconds } from "@/lib/motion";
import { dayButtonWords, SHEET_LABELS } from "@/lib/models/projectMilestones";

const SHEETS = readFileSync(join(__dirname, "..", "..", "..", "..", "..", "mobile-app/lib/ui/widgets/milestones/milestone_sheets.dart"), "utf8");
const DAYS_AWAY = readFileSync(join(__dirname, "..", "..", "..", "..", "..", "mobile-app/lib/data/models/project_milestones.dart"), "utf8");

describe("the app's picker, read from the Dart", () => {
  it("both pickers offer today ∓ (kMilestoneDaysAway − 10), open on the day picked, else the start (for «إلى»), else today, clamped", () => {
    expect(SHEETS).toContain("final DateTime first = today.subtract(const Duration(days: kMilestoneDaysAway - 10));");
    expect(SHEETS).toContain("final DateTime last = today.add(const Duration(days: kMilestoneDaysAway - 10));");
    expect(SHEETS).toContain("DateTime initial = (start ? _starts : _ends) ?? (start ? null : _starts) ?? today;");
    expect(SHEETS).toMatch(/if \(initial\.isBefore\(first\)\) initial = first;\s*if \(initial\.isAfter\(last\)\) initial = last;/);
    // The end's picker starts where the start's does: an end before the start is refused by `_check` on send, not here.
    expect(SHEETS).toMatch(/firstDate: first,\s*lastDate: last,/);
    expect(SHEETS).toMatch(/\} else if \(ends\.isBefore\(starts\)\) \{\s*errors\['dates'\] = kMilestoneFieldMessages\['dates_reversed'\]!;/);
    expect(DAYS_AWAY).toContain("const int kMilestoneDaysAway = 3660;");
  });

  it("its words: the headings are the sheet's date names, and an empty picker says «اختر اليوم»", () => {
    expect(SHEETS).toContain("helpText: start ? 'تاريخ البداية' : 'تاريخ النهاية',");
    expect(SHEETS).toContain("day == null ? 'اختر اليوم' :");
    expect([SHEET_LABELS.fromName, SHEET_LABELS.toName, SHEET_LABELS.noDay]).toEqual(["تاريخ البداية", "تاريخ النهاية", "اختر اليوم"]);
    expect(CALENDAR_WORDS.placeholder).toBe(SHEET_LABELS.noDay);
    // The trigger says a day as the sheet's day buttons do.
    for (const d of ["2026-12-12", "2027-01-01", "2028-02-29"]) expect(dayWords(d)).toBe(dayButtonWords(d));
    expect(dayWords("2026-12-12")).toBe("12 ديسمبر 2026");
  });
});

describe("days on UTC midnights", () => {
  it("a calendar day or nothing; days and months move, a date held to the shorter month's end, leap years kept", () => {
    expect(calendarDay("2028-02-29")).toBe("2028-02-29");
    for (const bad of ["2026-02-29", "2026-04-31", "2026-13-01", "26-1-1", "", null, 20261112]) expect(calendarDay(bad)).toBeNull();
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-11-19", -12)).toBe("2025-11-19");
    expect(weekdayOf("2026-11-19")).toBe(4); // a Thursday
    expect(monthStep("2026-11-30", "2026-12-01")).toBe(1);
    expect(monthStep("2026-11-01", "2026-10-31")).toBe(-1);
    expect(monthStep("2026-11-01", "2026-11-30")).toBe(0);
  });

  it("a range holds a day, either end open", () => {
    expect(inRange("2026-11-19", "2026-11-19", "2026-11-19")).toBe(true);
    expect(inRange("2026-11-18", "2026-11-19")).toBe(false);
    expect(inRange("2026-11-20", undefined, "2026-11-19")).toBe(false);
    expect(clampDay("2026-11-18", "2026-11-19", "2026-12-01")).toBe("2026-11-19");
    expect(clampDay("2026-12-02", "2026-11-19", "2026-12-01")).toBe("2026-12-01");
    expect(clampDay("2026-11-25", "2026-11-19", "2026-12-01")).toBe("2026-11-25");
  });
});

describe("the month: six weeks from Saturday", () => {
  const check = (month: string, lead: number) => {
    const grid = monthGrid(month);
    expect(grid).toHaveLength(6);
    for (const week of grid) {
      expect(week).toHaveLength(7);
      expect(weekdayOf(week[0])).toBe(6); // every row starts on a Saturday
    }
    const flat = grid.flat();
    for (let i = 1; i < flat.length; i++) expect(flat[i]).toBe(addDays(flat[i - 1], 1));
    expect(flat.indexOf(`${month.slice(0, 8)}01`)).toBe(lead);
    return flat;
  };

  it("the week starts on Saturday, as the app's picker in Arabic; its letters are intl's for ar, the names the app's", () => {
    expect(FIRST_WEEKDAY).toBe(6);
    expect(weekHeader().map((h) => h.letter).join(" ")).toBe("س ح ن ث ر خ ج");
    expect(weekHeader().map((h) => h.name)).toEqual(["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"]);
  });

  it("a month starting on Sunday, on Saturday (no lead) and on Friday (a whole row of lead); February 2028 with its 29th", () => {
    expect(check("2026-11-19", 1)[0]).toBe("2026-10-31");
    expect(check("2026-08-10", 0)[0]).toBe("2026-08-01");
    expect(check("2026-05-20", 6)[0]).toBe("2026-04-25");
    const feb = check("2028-02-05", 3);
    expect(feb).toContain("2028-02-29");
    expect(feb[0]).toBe("2028-01-29");
  });

  it("the month's name and a day's: «نوفمبر 2026», «الخميس 19 نوفمبر 2026»", () => {
    expect(monthLabel("2026-11-19")).toBe("نوفمبر 2026");
    expect(dayLabel("2026-11-19")).toBe("الخميس 19 نوفمبر 2026");
  });
});

describe("where a picker opens, and which months it reaches", () => {
  const today = "2026-11-19", min = addDays(today, -3650), max = addDays(today, 3650);

  it("the day picked, else the fallback (the start, for «إلى»), else today — held inside the days offered", () => {
    expect(opensOn({ value: "2026-12-05", fallback: "2026-12-01", today, min, max })).toBe("2026-12-05");
    expect(opensOn({ value: "", fallback: "2026-12-01", today, min, max })).toBe("2026-12-01");
    expect(opensOn({ value: "", fallback: "", today, min, max })).toBe(today);
    expect(opensOn({ value: "2026-02-30", fallback: undefined, today, min, max })).toBe(today);
    expect(opensOn({ value: "2040-01-01", today, min, max })).toBe(max);
    expect(opensOn({ value: "", fallback: "2001-01-01", today, min, max })).toBe(min);
  });

  it("an arrow may be pressed while its month holds a day in range", () => {
    expect(canStep("2026-11-01", -1, "2026-10-31", "2026-12-01")).toBe(true);
    expect(canStep("2026-11-01", -1, "2026-11-01", "2026-12-01")).toBe(false);
    expect(canStep("2026-11-01", 1, "2026-10-31", "2026-12-01")).toBe(true);
    expect(canStep("2026-11-01", 1, "2026-10-31", "2026-11-30")).toBe(false);
    expect(canStep("2026-11-01", 1)).toBe(true);
  });
});

describe("the keyboard in the grid, right to left", () => {
  const at = "2026-11-19"; // a Thursday, the sixth column from Saturday
  const key = (k: string, shiftKey = false, o: { min?: string; max?: string; rtl?: boolean } = {}) => gridKey(at, { key: k, shiftKey }, o);

  it("ArrowLeft is the next day (the arrow points where reading goes), ArrowRight the day before; Up and Down a week", () => {
    expect(key("ArrowLeft")).toEqual({ move: "2026-11-20" });
    expect(key("ArrowRight")).toEqual({ move: "2026-11-18" });
    expect(key("ArrowDown")).toEqual({ move: "2026-11-26" });
    expect(key("ArrowUp")).toEqual({ move: "2026-11-12" });
    // Left to right, the arrows swap.
    expect(key("ArrowLeft", false, { rtl: false })).toEqual({ move: "2026-11-18" });
    expect(key("ArrowRight", false, { rtl: false })).toEqual({ move: "2026-11-20" });
  });

  it("Home and End are the row's Saturday and Friday; PageUp and PageDown a month, a year with Shift", () => {
    expect(key("Home")).toEqual({ move: "2026-11-14" });
    expect(key("End")).toEqual({ move: "2026-11-20" });
    expect(gridKey("2026-11-14", { key: "Home" })).toEqual({ move: "2026-11-14" });
    expect(key("PageUp")).toEqual({ move: "2026-10-19" });
    expect(key("PageDown")).toEqual({ move: "2026-12-19" });
    expect(key("PageUp", true)).toEqual({ move: "2025-11-19" });
    expect(key("PageDown", true)).toEqual({ move: "2027-11-19" });
    expect(gridKey("2026-03-31", { key: "PageUp" })).toEqual({ move: "2026-02-28" });
  });

  it("the focus never leaves the days offered; Enter and Space pick only inside them; Escape closes; other keys are not ours", () => {
    expect(key("ArrowLeft", false, { max: at })).toEqual({ move: at });
    expect(key("ArrowRight", false, { min: at })).toEqual({ move: at });
    expect(key("PageDown", true, { max: "2027-01-01" })).toEqual({ move: "2027-01-01" });
    expect(key("ArrowUp", false, { min: "2026-11-15" })).toEqual({ move: "2026-11-15" });
    expect(key("Enter")).toEqual({ choose: true });
    expect(key(" ")).toEqual({ choose: true });
    expect(key("Enter", false, { min: "2026-11-20" })).toBeNull();
    expect(key("Escape")).toEqual({ close: true });
    for (const k of ["Tab", "a", "ArrowLeftX", "Shift"]) expect(key(k)).toBeNull();
  });

  it("Escape in the open popover is stopped where it is (a sheet around it stays open) and closes it; other keys pass", () => {
    const e = (k: string) => ({ key: k, preventDefault: vi.fn(), stopPropagation: vi.fn() });
    const close = vi.fn();
    const esc = e("Escape");
    expect(escapeCloses(esc, close)).toBe(true);
    expect(esc.stopPropagation).toHaveBeenCalledTimes(1);
    expect(esc.preventDefault).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    const arrow = e("ArrowLeft");
    expect(escapeCloses(arrow, close)).toBe(false);
    expect(arrow.stopPropagation).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("a press or a focus closes the popover only from outside both the month and its trigger", () => {
    const part = (mine: unknown[]) => ({ contains: (n: unknown) => mine.includes(n) });
    const panel = part(["day"]), trigger = part(["trigger"]);
    expect(outside("elsewhere", [panel, trigger])).toBe(true);
    expect(outside("day", [panel, trigger])).toBe(false);
    expect(outside("trigger", [panel, trigger])).toBe(false);
    expect(outside(null, [panel, trigger])).toBe(false);
    expect(outside("elsewhere", [null, trigger])).toBe(true);
  });
});

describe("where the popover stands", () => {
  const vp = { width: 390, height: 844 };
  const panel = { width: 312, height: 380 };

  it("under its trigger, its right edge on the trigger's (right to left), held 16px inside the window", () => {
    expect(placePopover({ left: 200, top: 100, width: 170, height: 56 }, panel, vp)).toEqual({ top: 164, left: 58, side: "below" });
    // A trigger on the left half: the panel would leave the window; it is held at the gutter.
    expect(placePopover({ left: 16, top: 100, width: 170, height: 56 }, panel, vp)).toEqual({ top: 164, left: 16, side: "below" });
    // Left to right: its left edge on the trigger's, and held at the far gutter.
    expect(placePopover({ left: 200, top: 100, width: 170, height: 56 }, panel, vp, { rtl: false })).toEqual({ top: 164, left: 62, side: "below" });
  });

  it("above when it does not fit below and does above; else on the roomier side, inside the window", () => {
    expect(placePopover({ left: 200, top: 600, width: 170, height: 56 }, panel, vp)).toEqual({ top: 212, left: 58, side: "above" });
    // Fits exactly below: stays below.
    expect(placePopover({ left: 200, top: 384, width: 170, height: 56 }, panel, vp).side).toBe("below");
    // A short window: neither fits; the roomier side, held inside.
    const short = { width: 390, height: 500 };
    expect(placePopover({ left: 200, top: 120, width: 170, height: 56 }, panel, short)).toEqual({ top: 104, left: 58, side: "below" });
    expect(placePopover({ left: 200, top: 330, width: 170, height: 56 }, panel, short)).toEqual({ top: 16, left: 58, side: "above" });
  });
});

describe("motion: a soft arrival, a month sliding along the reading direction; reduced motion only fades", () => {
  it("the popover grows from a touch smaller and drifts from its trigger on the soft spring", () => {
    const below = popoverMotion(false, "below");
    expect(below.initial).toEqual({ opacity: 0, scale: 0.96, y: -6 });
    expect(below.animate).toEqual({ opacity: 1, scale: 1, y: 0 });
    expect(below.transition).toBe(SPRING.soft);
    expect(popoverMotion(false, "above").initial).toEqual({ opacity: 0, scale: 0.96, y: 6 });
  });

  it("reduced motion: the popover fades, nothing scales or travels", () => {
    const m = popoverMotion(true, "below");
    expect(m).toEqual({ initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: seconds(FAST) } });
  });

  it("a later month enters from the left (where reading goes) and the one it replaces leaves right; an earlier one the other way", () => {
    const s = monthSlide(false);
    expect(s.enter(1)).toEqual({ opacity: 0, x: -MONTH_TRAVEL });
    expect(s.exit(1)).toMatchObject({ opacity: 0, x: MONTH_TRAVEL });
    expect(s.enter(-1)).toEqual({ opacity: 0, x: MONTH_TRAVEL });
    expect(s.exit(-1)).toMatchObject({ opacity: 0, x: -MONTH_TRAVEL });
    expect(s.center).toEqual({ opacity: 1, x: 0, transition: { duration: seconds(MEDIUM), ease: EASE.emphasized } });
    const r = monthSlide(true);
    for (const v of [r.enter(1), r.exit(1), r.enter(-1)]) expect(v).not.toHaveProperty("x");
  });
});

describe("markup the server draws", () => {
  const attrs = (html: string, tag: string, mark: string) => new RegExp(`<${tag}[^>]*${mark}[^>]*>`).exec(html)?.[0] ?? "";

  it("closed: a trigger that says it opens a dialog it controls, the label and «اختر اليوم», and an empty manual popover", () => {
    const html = renderToStaticMarkup(createElement(CalendarPopover, { value: "", onChange: () => {}, today: "2026-11-19", heading: "تاريخ النهاية", label: "إلى", name: "endsOn" }));
    const trigger = attrs(html, "button", 'aria-haspopup="dialog"');
    expect(trigger).toContain('aria-expanded="false"');
    const controls = /aria-controls="([^"]+)"/.exec(trigger)![1];
    const panel = attrs(html, "div", 'popover="manual"');
    expect(panel).toContain(`id="${controls}"`);
    expect(panel).toContain('role="dialog"');
    expect(panel).toContain('aria-label="تاريخ النهاية"');
    expect(html).not.toContain('role="grid"');
    expect(html.replace(/<[^>]+>/g, "")).toBe("إلىاختر اليوم");
    expect(html).toContain('<input type="hidden" name="endsOn" value=""/>');
    expect(trigger).not.toContain("aria-invalid");
  });

  it("a day picked is said on the trigger; a refusal turns it red and names its sentence", () => {
    const html = renderToStaticMarkup(createElement(CalendarPopover, {
      value: "2026-12-12", onChange: () => {}, today: "2026-11-19", heading: "تاريخ البداية", label: "من", invalid: true, describedBy: "dates-error",
    }));
    const trigger = attrs(html, "button", 'aria-haspopup="dialog"');
    expect(trigger).toContain('aria-invalid="true"');
    expect(trigger).toContain('aria-describedby="dates-error"');
    expect(trigger).toContain("border-danger");
    expect(html).toContain(">12 ديسمبر 2026<");
    expect(html).not.toContain("<input");
  });

  it("the month: a grid named by its live heading, the week from Saturday, one day in the Tab order, the picked, today, the days offered", () => {
    const html = renderToStaticMarkup(createElement(Calendar, {
      value: "2026-11-25", today: "2026-11-19", initial: "2026-11-25", min: "2026-11-10", max: "2026-12-05", onChoose: () => {}, heading: "تاريخ النهاية",
    }));
    const grid = attrs(html, "div", 'role="grid"');
    const titleId = /aria-labelledby="([^"]+)"/.exec(grid)![1];
    expect(html).toMatch(new RegExp(`<p id="${titleId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" aria-live="polite"[^>]*>نوفمبر 2026</p>`));
    expect([...html.matchAll(/role="columnheader" aria-label="([^"]+)"/g)].map((m) => m[1])).toEqual(["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"]);
    expect(html.match(/role="row"/g)).toHaveLength(7);
    expect(html.match(/role="gridcell"/g)).toHaveLength(42);
    expect(html.match(/data-day="/g)).toHaveLength(30); // November's days only; the others' cells are empty
    expect(html.match(/tabindex="0"/gi)).toHaveLength(1);
    expect(attrs(html, "button", 'tabindex="0"')).toContain('data-day="2026-11-25"');
    expect(html).toMatch(/<div role="gridcell" aria-selected="true"[^>]*><button[^>]*data-day="2026-11-25"/);
    expect(html.match(/aria-selected/g)).toHaveLength(1);
    expect(attrs(html, "button", 'aria-current="date"')).toContain('data-day="2026-11-19"');
    expect(attrs(html, "button", 'data-day="2026-11-09"')).toContain(' disabled=""');
    expect(attrs(html, "button", 'data-day="2026-11-10"')).not.toContain(' disabled=""');
    expect(html.match(/<button[^>]*data-day="[^"]+"[^>]* disabled=""/g)).toHaveLength(9);
    expect(attrs(html, "button", 'data-day="2026-11-19"')).toContain('aria-label="الخميس 19 نوفمبر 2026"');
    // The earlier month is out of range; the later one holds days.
    expect(attrs(html, "button", `aria-label="${CALENDAR_WORDS.previous}"`)).toContain(' disabled=""');
    expect(attrs(html, "button", `aria-label="${CALENDAR_WORDS.next}"`)).not.toContain(' disabled=""');
    expect(html).toContain(">تاريخ النهاية</p>");
  });
});

describe("the calendar's type is the site's ramp (worker V13, 19 Nov 2026)", () => {
  it("no rem-sized text of its own: weekday heads and the field's label text-xs, the month text-[15px], the days and the value text-sm", () => {
    const src = readFileSync(join(__dirname, "..", "CalendarPopover.tsx"), "utf8");
    expect(src.match(/text-\[[\d.]+rem\]/g)).toBeNull();
    const sizes = (src.match(/\btext-(?:xs|sm|base|lg|\[\d+px\])(?=[\s"`])/g) ?? []).sort();
    expect(sizes).toEqual(["text-[15px]", "text-sm", "text-sm", "text-xs", "text-xs", "text-xs"]);
  });
});

describe("a finger on a phone (worker V15, 20 Nov 2026; the lead's call: take the 44px floor)", () => {
  it("below sm the days and the arrows are 44px in a 21rem card with 44px weeks; from sm 40px and 36px in 19.5rem, as drawn", () => {
    const html = renderToStaticMarkup(createElement(Calendar, { value: "", today: "2026-11-19", initial: "2026-11-19", onChoose: () => {} }));
    const days = [...html.matchAll(/<button[^>]*data-day="[^"]+"[^>]*>/g)].map((m) => /class="([^"]*)"/.exec(m[0])![1].split(" "));
    expect(days).toHaveLength(30);
    for (const cls of days) {
      expect(cls).toEqual(expect.arrayContaining(["size-11", "sm:size-10"]));
      expect(cls).not.toContain("size-10");
    }
    const arrows = [CALENDAR_WORDS.previous, CALENDAR_WORDS.next].map((w) => /class="([^"]*)"/.exec(new RegExp(`<button[^>]*aria-label="${w}"[^>]*>`).exec(html)![0])![1].split(" "));
    for (const cls of arrows) expect(cls).toEqual(expect.arrayContaining(["size-11", "sm:size-9"]));
    // Six weeks of 44px rows: h-66 (66 x 4px = 264px); 40px rows from sm, h-60.
    expect(html).toContain('<div class="relative h-66 overflow-hidden sm:h-60">');
    // The card holds seven 44px columns inside its padding: 21rem - 2 x 0.875rem (p-3.5) = 19.25rem = 308px = 7 x 44px,
    // and 336px leaves 27px each side at 390; from sm 19.5rem as it was. Drawn only open, so read in its source.
    const src = readFileSync(join(__dirname, "..", "CalendarPopover.tsx"), "utf8");
    expect(src).toContain('className="w-[21rem] max-w-[calc(100vw-2rem)] rounded-[22px] sm:w-[19.5rem] bg-surface p-3.5');
    expect((21 - 2 * 0.875) * 16).toBe(7 * 44);
    expect(66 * 4).toBe(6 * 44);
  });
});
