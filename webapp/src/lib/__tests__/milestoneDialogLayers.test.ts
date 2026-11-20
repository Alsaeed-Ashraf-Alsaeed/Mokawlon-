// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The milestones' modal surface with a month over it, as a real browser showed it (D's 5c, 20 Nov: system Chrome at 1440 and
// 390, every request not file: or data: aborted). Two defects nothing static could show: the page keys its sheet by the opening,
// so each opening mounts a dialog already open, and its focus never moved in (Escape and the Tab loop live on the panel, so a
// keyboard reached neither); and a press on the ground while «من» or «إلى» had its month open closed the month AND the sheet,
// with what was typed. Now the focus waits for the panel, and that press closes only the month and gives focus back to the
// trigger that opened it. The sheets' close and the contract dialog's box and button answer a 44px finger.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OPEN_POPOVER, popoverOwner, type PanelLike } from "@/components/milestones/MilestoneDialog";
import { MilestoneSheetForm } from "@/components/milestones/MilestoneSheet";
import { ReasonSheetForm } from "@/components/milestones/ReasonSheet";
import { ChatsContractDialog } from "@/components/chat/ChatsContract";
import { BACK_LABEL } from "@/lib/models/projectMilestones";

// The contract dialog draws nothing on the server (its surface mounts in the browser): its body is drawn here through a surface
// that is only its children, everything else of the module kept.
vi.mock("@/components/milestones/MilestoneDialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/milestones/MilestoneDialog")>()),
  MilestoneDialog: (p: { children?: unknown }) => p.children ?? null,
}));

const SRC = join(__dirname, "..", "..");
const source = (f: string) => readFileSync(join(SRC, f), "utf8");
const classesOf = (html: string, re: RegExp) => (html.match(re)?.[1] ?? "").replace(/&#x27;/g, "'").split(/\s+/);

/** A panel as `popoverOwner` reads it: the popover answering OPEN_POPOVER (none while every month is shut), and its controls. */
function panel(open: { id: string } | null, controls: string[]) {
  const owners = controls.map((c) => ({ c, getAttribute: (n: string) => (n === "aria-controls" ? c : null) }));
  const asked: string[] = [];
  const p: PanelLike & { owners: typeof owners; asked: string[] } = {
    owners,
    asked,
    querySelector: (s) => { asked.push(s); return s === OPEN_POPOVER ? open : null; },
    querySelectorAll: (s) => (s === "[aria-controls]" ? owners : []),
  };
  return p;
}

describe("a press on the ground while a month is open over the sheet", () => {
  it("is the month's: focus goes back to the trigger naming the open month (aria-controls), and the sheet stays", () => {
    const p = panel({ id: "_r_1b_" }, ["_r_1a_", "_r_1b_"]);
    expect(popoverOwner(p)).toBe(p.owners[1]);
    // Only an OPEN popover counts: a shut month stays in the document.
    expect(p.asked).toEqual(["[popover]:popover-open"]);
  });

  it("is the month's even when no trigger names it: focus goes to the panel", () => {
    const p = panel({ id: "_r_9_" }, ["_r_1a_"]);
    expect(popoverOwner(p)).toBe(p);
    // An unnamed popover is never matched to a control whose aria-controls is empty.
    const q = panel({ id: "" }, ["", "_r_1a_"]);
    expect(popoverOwner(q)).toBe(q);
  });

  it("closes the dialog when no month is open, or before the panel is drawn", () => {
    expect(popoverOwner(panel(null, ["_r_1a_"]))).toBeNull();
    expect(popoverOwner(null)).toBeNull();
  });

  it("the ground asks as the press starts (the month is still in the top layer) and acts at the click", () => {
    const src = source("components/milestones/MilestoneDialog.tsx");
    const ground = src.indexOf("bg-[rgba(16,40,27,0.42)]");
    const press = src.indexOf("onPointerDown={() => { keptBy.current = popoverOwner(panel.current) as HTMLElement | null; }}");
    const click = src.search(/onClick=\{\(\) => \{\s*const back = keptBy\.current;\s*keptBy\.current = null;\s*if \(back\) back\.focus\(\{ preventScroll: true \}\);\s*else close\.current\(\);\s*\}\}/);
    expect([ground > 0, press > ground, click > press, src.indexOf("ref={panel}") > click]).toEqual([true, true, true, true]);
    // What the owner is found by: CalendarPopover's trigger names its month (V's file, read here, never edited).
    const pop = source("components/ui/CalendarPopover.tsx");
    expect(pop).toContain("aria-controls={panelId}");
    expect(pop).toMatch(/id=\{panelId\}\s*popover="manual"/);
  });
});

describe("the focus moves into a dialog mounted already open", () => {
  it("each opening of the page's sheet mounts one (its key), so the focus waits for `mounted` as well as `open`", () => {
    expect(source("components/milestones/MilestonesPageView.tsx")).toMatch(/key=\{`sheet-\$\{[^`]*sheet\?\.n \?\? 0\}`\}/);
    const src = source("components/milestones/MilestoneDialog.tsx");
    const start = src.indexOf("  useEffect(() => {\n    if (!open || !mounted) return;\n    opener.current = document.activeElement");
    const end = src.indexOf("  }, [open, mounted]);");
    expect([start > 0, end > start]).toEqual([true, true]);
    expect(src.slice(start, end)).toContain("first?.focus({ preventScroll: true });");
  });
});

describe("the sheets' close and the contract dialog's box and button answer a 44px finger", () => {
  const closeClasses = (html: string) => classesOf(html, new RegExp(`<button type="button" aria-label="${BACK_LABEL}" class="([^"]*)"`));
  it("the add/edit sheet's, the reason sheet's and the chat's rating box's ✕ keep their 36px circle, and their hit area runs 4px past it on every side", () => {
    const sheet = renderToStaticMarkup(createElement(MilestoneSheetForm, {
      mode: "add", otherName: "سعد", initial: null, today: "2026-12-15", onSubmit: async () => null, onClose: () => {}, headingId: "h",
    }));
    const reason = renderToStaticMarkup(createElement(ReasonSheetForm, {
      heading: "رفض التعديل", otherName: "سعد", onSubmit: async () => null, onClose: () => {}, headingId: "h",
    }));
    for (const html of [sheet, reason]) {
      const c = closeClasses(html);
      for (const k of ["size-9", "relative", "before:absolute", "before:-inset-1", "before:content-['']"]) expect(c, k).toContain(k);
    }
    // The chat's rating box closes with its own ✕ (RateInChat's CloseButton), drawn only inside the box: read from its source.
    const room = source("components/chat/RateInChat.tsx");
    const button = room.slice(room.indexOf("function CloseButton("), room.indexOf("/** What the box holds"));
    const c = (button.match(/className="([^"]*)"/)?.[1] ?? "").split(/\s+/);
    for (const k of ["size-9", "relative", "before:absolute", "before:-inset-1", "before:content-['']"]) expect(c, `RateInChat ${k}`).toContain(k);
  });

  it("the contract dialog's «لا تظهر مرة أخرى» row and «فهمت» stand at least 44px tall", () => {
    const html = renderToStaticMarkup(createElement(ChatsContractDialog, { account: "acc" }));
    expect(classesOf(html, /<label class="([^"]*)"/)).toContain("min-h-11");
    expect(classesOf(html, /<button type="button" class="([^"]*)"/)).toContain("min-h-11");
    expect(html).toContain("لا تظهر مرة أخرى");
    expect(html).toContain("فهمت");
  });
});
