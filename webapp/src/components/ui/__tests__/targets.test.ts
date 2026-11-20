// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A finger on a phone (worker V14, 20 Nov 2026): what V draws answers a 44px press below sm. Buttons and pills grow to 44px
// (a min-height their call sites' padding cannot undo); a chip and the chrome's text links keep their look and carry a 44px
// press band centred on them (a `before:` 44px tall), so no row moves. Measured in Chrome at 390 (site-phase2/V-shots/harness,
// sV14-audit.mjs and sV14-chipprobe.mjs): the chip's box stays 38px, its band reaches 3px past it, and the middle of the 8px
// gap between two chip rows belongs to neither.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Chip } from "@/components/ui/Chip";
import { Tabs } from "@/components/ui/Tabs";
import { CloseButton } from "@/components/ui/Sheet";

const SRC = join(__dirname, "..", "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
/** The 44px band, centred whatever the element's own height (a 13px line is 19.5px: a fixed inset fell short of 44), and with
 *  no translate, so transitionMoves.test.ts reads no move in it. */
const BAND = /before:absolute (?:before:-inset-x-2 |before:inset-x-0 )?before:inset-y-\[calc\(50%-1\.375rem\)\] before:content-\[''\]/g;

describe("44px on a phone", () => {
  it("every .btn and .pill below sm is 44px tall at least, in the layer that draws them", () => {
    const css = read("app/globals.css");
    const floor = css.indexOf("@media (width < 40rem) {\n    .btn,\n    .pill {\n      min-height: 2.75rem;");
    expect(floor).toBeGreaterThan(css.indexOf("  .pill {"));
    expect(floor).toBeGreaterThan(css.indexOf("  .btn {"));
  });

  it("a chip keeps its 38px look and carries the band; it takes no floor that would move its rows", () => {
    const html = renderToStaticMarkup(createElement(Chip, { pressed: false, onPressedChange: () => {}, children: "فيلا" }));
    const cls = /class="([^"]*)"/.exec(html)![1].replace(/&#x27;/g, "'");
    expect(cls).toMatch(/(^| )relative( |$)/);
    expect(cls.match(BAND)).toHaveLength(1);
    expect(cls).toContain("px-3.5 py-2 text-sm");
    expect(cls).not.toMatch(/min-h-/);
  });

  it("the chrome's small links carry the band: the footer's four legal links and its phone, the breadcrumbs, a section's «عرض الكل», the home's support line", () => {
    expect(read("components/SiteFooter.tsx").match(BAND)).toHaveLength(5);
    expect(read("components/layout/Breadcrumbs.tsx").match(BAND)).toHaveLength(1);
    expect(read("components/layout/Section.tsx").match(BAND)).toHaveLength(1);
    expect(read("app/page.tsx").match(BAND)).toHaveLength(1);
    // The legal row's wrapped lines sit 24px apart on a phone, so two lines' bands meet and never overlap.
    expect(read("components/SiteFooter.tsx")).toContain('className="flex flex-wrap gap-x-6 gap-y-2 max-sm:gap-y-6"');
  });

  it("the footer's folded links are 44px rows, its WhatsApp pill and the home's quick links and region chips 44px tall; the header's logo is 44px of press in the same row", () => {
    const footer = read("components/SiteFooter.tsx");
    expect(footer).toContain('className="inline-block py-3 text-white/65');
    expect(footer).toContain("px-4 py-2 text-sm max-sm:min-h-11");
    expect(footer).toContain("px-2.5 py-1 text-[13px] max-sm:py-[11px]");
    expect(read("app/page.tsx").match(/px-4 py-2\.5 text-sm font-(?:semibold|medium)[^"`]*max-sm:min-h-11/g)).toHaveLength(2);
    expect(read("components/SiteHeader.tsx")).toContain('className="-my-1.5 flex shrink-0 items-center gap-2.5 py-1.5"');
  });

  it("each tab of V's Tabs, a button or a link, is 44px tall on a phone, its label in the middle of its own flex box (worker V15)", () => {
    // Measured at 390 in Chrome (V-shots/harness/sV15-cal-probe.mjs): 36px pills and links and the 40px underline before, 44px
    // after, each label within 1px of the middle (the underline's own pb-3 keeps it 2px high, as drawn from sm).
    const buttons = renderToStaticMarkup(createElement(Tabs, { label: "نوع العرض", value: "a", onChange: () => {}, items: [{ key: "a", label: "أ" }, { key: "b", label: "ب" }] }));
    const links = renderToStaticMarkup(createElement(Tabs, { label: "العرض", value: "a", items: [{ key: "a", label: "أ", href: "/x?o=a" }, { key: "b", label: "ب", href: "/x?o=b" }] }));
    const line = renderToStaticMarkup(createElement(Tabs, { variant: "underline", label: "القسم", value: "a", onChange: () => {}, items: [{ key: "a", label: "أ" }, { key: "b", label: "ب" }] }));
    for (const [kind, html, tag] of [["buttons", buttons, "button"], ["links", links, "a"], ["underline", line, "button"]] as const) {
      const tabs = [...html.matchAll(new RegExp(`<${tag} [^>]*class="([^"]*)"`, "g"))].map((m) => m[1].split(" "));
      expect(tabs, kind).toHaveLength(2);
      for (const cls of tabs) expect(cls, kind).toEqual(expect.arrayContaining(["max-sm:min-h-11", "inline-flex", "items-center"]));
    }
  });
  it("the × of a Sheet and a Dialog stays 40px drawn and answers a 44px press: a round band 2px past it (worker V15, A16's measure)", () => {
    // Measured at 390 in Chrome (sV15-cal-probe.mjs, the Sheet and the Dialog open): 40x40 and no 44px press before; after, a
    // press 21.5px off its middle each way lands on it, and its 40px box and the header it sits in did not move.
    const html = renderToStaticMarkup(createElement(CloseButton, { onClick: () => {} }));
    const cls = /class="([^"]*)"/.exec(html)![1].replace(/&#x27;/g, "'").split(" ");
    expect(cls).toEqual(expect.arrayContaining(["relative", "size-10", "before:absolute", "before:-inset-0.5", "before:rounded-full", "before:content-['']"]));
    expect(cls.filter((c) => /^(?:max-sm:)?(?:min-)?(?:size|h|w)-/.test(c))).toEqual(["size-10"]);
  });
});
