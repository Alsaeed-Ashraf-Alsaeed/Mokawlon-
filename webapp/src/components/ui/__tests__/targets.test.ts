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
import { ChatsTabs } from "@/components/chat/ChatsTabs";
import { MilestoneButton } from "@/components/milestones/MilestoneButton";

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

// The finished areas' small targets, closed by V on the lead's list (worker V15, 20 Nov 2026), each measured at 390 in Chrome
// with sV14-audit.mjs's hit test before and after (V-shots/harness/sV15-hit.mjs over the pages' shots).
describe("44px on a phone, in the areas that finished", () => {
  const classes = (html: string, open: RegExp) => [...html.matchAll(open)].map((m) => /class="([^"]*)"/.exec(m[0])![1].replace(/&#x27;/g, "'"));

  it("the chats page: its three tabs are 44px tall below sm; its chips keep their 34px look with the band, in rows 12px apart", () => {
    // Before: the tabs 39px, the chips 34px, none passing; after: 3 of 3 and 5 of 5. 34 + 2 x 5 = 44, and two rows' bands
    // (5px each) fit the 12px gap between them without meeting.
    const html = renderToStaticMarkup(createElement(ChatsTabs, { tab: { state: "open", kind: "all" }, counts: null }));
    const [tabs, chips] = html.split('</nav>').slice(0, 2);
    const tabCls = classes(tabs, /<a [^>]*>/g);
    expect(tabCls).toHaveLength(3);
    for (const c of tabCls) expect(c.split(" ")).toEqual(expect.arrayContaining(["flex", "items-center", "max-sm:min-h-11"]));
    const chipCls = classes(chips, /<a [^>]*>/g);
    expect(chipCls.length).toBeGreaterThanOrEqual(4);
    for (const c of chipCls) {
      expect(c.match(BAND)).toHaveLength(1);
      expect(c.split(" ")).toContain("relative");
      expect(c).not.toMatch(/min-h-/);
    }
    expect(chips).toMatch(/<nav [^>]*class="mt-1 flex flex-wrap gap-x-1\.5 gap-y-3 pt-3"/);
  });

  it("a milestone step's button is 44px tall below sm and 40px from sm, as drawn; the large one 48px", () => {
    // Before: 40px on every page that draws one (the milestones page, its closing card, the room's cards, RateInChat's);
    // after: 44px, each passing; RateInChat's card 304x194 -> 304x198, its button still 270px wide, its words cut as before.
    const md = /class="([^"]*)"/.exec(renderToStaticMarkup(createElement(MilestoneButton, { label: "قبول", tone: "filled" })))![1].split(" ");
    expect(md).toEqual(expect.arrayContaining(["min-h-11", "sm:min-h-10"]));
    expect(md).not.toContain("min-h-10");
    const lg = /class="([^"]*)"/.exec(renderToStaticMarkup(createElement(MilestoneButton, { label: "قبول", tone: "filled", size: "lg" })))![1].split(" ");
    expect(lg).toContain("min-h-12");
    expect(lg.filter((c) => /min-h-/.test(c))).toEqual(["min-h-12"]);
  });

  it("the forms' trade chips (sign-up, the ad) are 38px with the band below sm, 32px from sm", () => {
    // The band alone could not do it: 32px chips in rows 8px apart stand 40px apart, so two rows' 44px bands overlap and the
    // lower one takes the press (measured at 390: 11 of 83 passed). At 38px, V's Chip's height, they stand 46px apart, the
    // band reaches 3px past each chip, and no two meet. Measured at 390 (sV15-hit.mjs): sign-up 0/83 -> 83/83 (page 3928 ->
    // 4144px), the ad form 0/83 -> 83/83 (4915 -> 5131px), the materials 0/3 -> 3/3; at 1440 each as drawn (32px, same pages).
    // The default bid's materials chips left with the row itself (the app's 945127ae0), and with them their entry here.
    // Not V's Chip: its ✓ slot widens each chip, and A13 measured that at +1228px on «ملفي»'s 83 trades at 390.
    for (const file of ["components/auth/SignupForm.tsx", "components/me/AdForm.tsx"]) {
      const src = read(file);
      const chips = [...src.matchAll(/className=\{`([^`$]*rounded-pill px-3 py-1\.5[^`$]*)\$\{/g)].map((m) => m[1]);
      expect(chips, file).toHaveLength(1);
      expect(chips[0].match(BAND), file).toHaveLength(1);
      expect(chips[0].split(" "), file).toEqual(expect.arrayContaining(["relative", "max-sm:py-[9px]", "max-sm:min-w-11"]));
      expect(chips[0], file).not.toMatch(/min-h-/);
      const row = src.lastIndexOf('<div className="', src.indexOf(chips[0]));
      expect(src.slice(row, src.indexOf('">', row) + 2), file).toMatch(/[" ]flex flex-wrap gap-2">$/);
    }
  });

  // The lead (20 Nov 2026), from V15's measure at 390: «الإعدادات»'s notification switches stood 44x24 and «مسح الافتراضيات»
  // 98x20; «إنشاء حساب»'s company and terms rows 24px and 20px. Read in their source (the panel and the form draw on a session).
  it("«الإعدادات»: each notification switch keeps its 44x24 look and carries the band; «مسح الافتراضيات» the band, 8px wider", () => {
    const src = read("components/me/SettingsPanel.tsx");
    const at = src.indexOf('role="switch"');
    expect(at).toBeGreaterThan(0);
    const sw = /className=\{`([^`$]*)\$\{/.exec(src.slice(at))![1];
    expect(sw.split(" ")).toEqual(expect.arrayContaining(["relative", "h-6", "w-11"]));
    expect(sw.match(BAND)).toHaveLength(1);
    expect(sw).toContain("before:inset-x-0");
    expect(sw).not.toMatch(/min-h-/);
    const clear = src.slice(0, src.indexOf("مسح الافتراضيات"));
    const cls = /className="([^"]*)"[^<]*$/.exec(clear.slice(clear.lastIndexOf("<button")))![1];
    expect(cls.split(" ")).toEqual(expect.arrayContaining(["relative", "text-sm"]));
    expect(cls.match(BAND)).toHaveLength(1);
    // 8px past each side, inside the row's 12px gap: it never reaches «حفظ» beside it.
    expect(cls).toContain("before:-inset-x-2");
    const row = clear.slice(clear.lastIndexOf('<div className="'));
    expect(row).toMatch(/^<div className="[^"]*\bgap-3\b/);
  });

  it("«إنشاء حساب»: the company row and the terms row are 44px tall below sm, a floor and not a band, which would take the terms' links", () => {
    const src = read("components/auth/SignupForm.tsx");
    const company = src.slice(0, src.indexOf("حساب منشأة (لديها سجل تجاري)"));
    const terms = src.slice(0, src.indexOf("checked={terms}"));
    for (const [name, before] of [["company", company], ["terms", terms]] as const) {
      const label = /^<label className="([^"]*)"/.exec(before.slice(before.lastIndexOf("<label")))![1].split(" ");
      expect(label, name).toEqual(expect.arrayContaining(["flex", "max-sm:min-h-11"]));
      expect(label.join(" "), name).not.toMatch(/before:/);
    }
    // The terms row holds the two links the band would have lain over.
    expect(src.slice(src.indexOf("checked={terms}"), src.indexOf("</label>", src.indexOf("checked={terms}")))).toMatch(/<a href="\/terms"[\s\S]*<a href="\/privacy"/);
  });

  // The lead (20 Nov 2026), from V15's measure: RateInChat's own ✕ (D's), a 36px circle. D12 gave it a 44px band; it is round,
  // as the Sheet's ✕'s band above is.
  it("the chat rating box's own ✕ keeps its 36px circle and answers a 44px round press: a round band 4px past it", () => {
    const src = read("components/chat/RateInChat.tsx");
    const button = src.slice(src.indexOf("function CloseButton("), src.indexOf("/** What the box holds"));
    const cls = (/className="([^"]*)"/.exec(button)?.[1] ?? "").split(" ");
    expect(cls).toEqual(expect.arrayContaining(["relative", "size-9", "rounded-full", "before:absolute", "before:-inset-1", "before:rounded-full", "before:content-['']"]));
    // 36 + 2 x 4 = 44, and only one band.
    expect(cls.filter((c) => /^before:-?inset/.test(c))).toEqual(["before:-inset-1"]);
  });
});
