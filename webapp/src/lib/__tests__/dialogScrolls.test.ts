// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// منصة مقاولون — a dialog whose text is taller than the screen leaves room for scrolls that text inside the panel, the title and the
// answers where they are (the app's df21c3a70: the hire's question at the largest text size in a small window). The Dialog
// draws nothing on the server, so its layout is read where it is written: a panel at most the viewport less the scrim's padding
// and a flex column; its row and its text column allowed to shrink, the text column filling the row; the description the part that
// scrolls first, the answers kept whole, and a body taller than what is left shrinking and scrolling too (L4 of push #6). The layout itself was measured in Chrome (a file: page, no network) at
// 390 x 500 with a long text: the text scrolled, and «قبول» / «إلغاء» stayed inside the panel, which stayed inside the screen.
// Without `self-stretch` on the column the text did not scroll at all: it ran on past the panel.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const dialog = readFileSync(join(__dirname, "..", "..", "components/ui/Dialog.tsx"), "utf8");
/** The classes of the className string that holds `marker`. */
const classes = (marker: string): string[] => {
  const at = dialog.indexOf(marker);
  expect(at, marker).toBeGreaterThan(-1);
  const start = dialog.lastIndexOf('"', at) + 1;
  return dialog.slice(start, dialog.indexOf('"', at)).split(" ");
};

describe("the Dialog scrolls a long text inside its panel", () => {
  it("the panel is a flex column no taller than the screen less the scrim's padding (p-4 each side)", () => {
    expect(classes("flex max-h-[calc(100dvh-2rem)]")).toEqual(expect.arrayContaining(["flex", "flex-col", "max-h-[calc(100dvh-2rem)]", "w-full", "max-w-md"]));
    expect(dialog).toContain('className="fixed inset-0 z-[80] grid place-items-end overflow-y-auto p-4 sm:place-items-center"');
  });

  it("the row and the text column may shrink, and the column fills the row (`self-stretch` over the row's `items-start`)", () => {
    expect(classes("flex min-h-0 items-start gap-3")).toEqual(expect.arrayContaining(["flex", "min-h-0", "items-start"]));
    expect(classes("flex min-h-0 min-w-0 flex-1 flex-col")).toEqual(
      expect.arrayContaining(["flex", "min-h-0", "min-w-0", "flex-1", "flex-col", "self-stretch"]));
  });

  it("the description scrolls first: the title and the answers keep their size", () => {
    expect(classes("shrink-0 text-h3 font-bold")).toContain("shrink-0");
    expect(classes("focus-ring mt-2 min-h-0")).toEqual(expect.arrayContaining(["min-h-0", "overflow-y-auto", "overscroll-contain"]));
    expect(classes("mt-7 flex shrink-0")).toContain("shrink-0");
  });

  // A body (`children`: DealStrip's ad picker, NafathSheet in a short, wide window) taller than the room the title and the answers
  // leave used to be `shrink-0` and ran on past the white panel onto the scrim, the answers with it (the review of push #6, L4).
  // It shrinks now and scrolls inside the panel, the answers staying where they are.
  it("a tall body shrinks and scrolls inside the panel: it may shrink (no `shrink-0`), `min-h-0` and `overflow-y-auto`", () => {
    const body = classes("-mx-1.5");
    expect(body).toEqual(expect.arrayContaining(["min-h-0", "overflow-y-auto", "overscroll-contain"]));
    expect(body).not.toContain("shrink-0");
    expect(body.filter((c) => /^(?:flex-none|flex-shrink-0|shrink-0|overflow-visible)$/.test(c))).toEqual([]);
  });

  it("the body's scroll box leaves the room a focus ring needs: 6px each side, taken back from its margins, so the gaps stay what they were", () => {
    // The panel clips what a scroll box's content draws outside it, and a full-width control's ring (`focus-ring`'s shadow, the
    // global outline) lies outside the control. The box's 6px padding holds the ring and its -6px margins give the room back:
    // 14 + 6 above the body (was mt-5), 6 - 6 below it, 6 - 6 on each side.
    expect(classes("-mx-1.5")).toEqual(expect.arrayContaining(["-mx-1.5", "px-1.5", "mt-3.5", "py-1.5", "-mb-1.5"]));
  });

  it("a text that scrolls is a tab stop, one that fits is not", () => {
    expect(dialog).toContain("tabIndex={scrolls ? 0 : undefined}");
    expect(dialog).toContain("setScrolls(el.scrollHeight > el.clientHeight)");
    // Kept up to date as the box is resized and as the words change.
    expect(dialog).toContain("new ResizeObserver(look)");
    expect(dialog).toContain("}, [children]);");
  });

  it("the hire's question is the Dialog's description, with no box of its own in the list", () => {
    const list = readFileSync(join(__dirname, "..", "..", "components/me/OffersList.tsx"), "utf8");
    expect(list).toContain('description={asking?.step === "hire" ? asking.body : undefined}');
    for (const gone of ["data-hire-question", "overflow-y-auto", "100dvh-17.5rem"]) expect(list, gone).not.toContain(gone);
  });
});
