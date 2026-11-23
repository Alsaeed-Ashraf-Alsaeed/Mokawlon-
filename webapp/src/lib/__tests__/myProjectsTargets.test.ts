// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «مشاريعي» on a phone (G15's look pass at 390, its hit test): each card's «إجراءات» (36x36), its title (23px), «تعديل» and
// «تعديل وإعادة الإرسال» (36px), the page's search box (38px) and its three filters (32px) each answer a 44px finger. The
// small ones keep their look and carry a hit area past their edges; the hit areas never reach the control beside them, and
// the filters' row, which scrolls sideways and so clips and scrolls what leaves it, holds their bands inside itself.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
}));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("@/components/me/requestChoice", () => ({ loadRequestEngine: async () => ({}) }));

import { MyRequestActions } from "@/components/me/MyRequestActions";
import { MyProjectsFilter } from "@/components/me/MyProjectsFilter";
import { TAP_BAND } from "@/components/tapBand";
import type { AskedServiceStatus } from "@/lib/models/askedService";

/** A class attribute as written in the source: the server escapes its quotes (`content-[&#x27;&#x27;]`). */
const tokens = (cls: string) => cls.replace(/&#x27;/g, "'").split(/\s+/).filter(Boolean);
/** px of a spacing token's number (Tailwind's 0.25rem step: `2.5` = 10px), from the last `-` on. */
const px = (token: string) => Number(token.slice(token.lastIndexOf("-") + 1)) * 4;
const minHeights = (k: string[]) => k.filter((t) => /^(?:[a-z-]+:)*min-h-/.test(t));
const site = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

describe("a card's bottom row (MyRequestActions)", () => {
  const html = (status: AskedServiceStatus) =>
    renderToStaticMarkup(createElement(MyRequestActions, { phone: "", date: "p-1", status, applicationsCount: 2 }));

  it("«عدّل وأعد الإرسال» (a refused project's edit, 0511) stands 44px tall below sm, its words in the middle, 36px from sm up", () => {
    // Drawn for a refused project alone: an open one has none to measure (editOnceHired.test.ts holds that).
    expect(html("open")).not.toContain("/edit");
    const edit = new RegExp(`<a href="[^"]*/edit" class="([^"]*)">عدّل وأعد الإرسال</a>`).exec(html("rejected"))?.[1];
    expect(edit).toBeDefined();
    expect(tokens(edit!)).toEqual(expect.arrayContaining(["inline-flex", "items-center", "py-2"]));
    expect(minHeights(tokens(edit!))).toEqual(["max-sm:min-h-11"]);
  });

  it("«إجراءات» keeps its 36px circle and answers 44px, its hit area stopping at the edit's edge", () => {
    const drawn = html("rejected");
    const box = tokens(/^<div class="([^"]*)">/.exec(drawn)?.[1] ?? "");
    const more = tokens(/<button type="button" aria-haspopup="menu"[^>]* class="([^"]*)"/.exec(drawn)?.[1] ?? "");
    expect(more).toEqual(expect.arrayContaining(["relative", "size-9", "before:absolute", "before:content-['']"]));
    const reach = px(more.find((k) => k.startsWith("before:-inset-")) ?? "before:-inset-0");
    expect(36 + 2 * reach).toBeGreaterThanOrEqual(44);
    // The row's gap holds the reach: the band never lies over «تعديل», drawn first, which it would answer for.
    const gap = px(box.find((k) => /^gap-\d/.test(k)) ?? "gap-0");
    expect(gap).toBeGreaterThanOrEqual(reach);
    expect(box).toEqual(expect.arrayContaining(["flex", "items-center"]));
  });
});

// The lead (20 Nov 2026), G16's NEXT 2: the open «إجراءات» menu and the sheet that asks before a close or a delete are drawn
// only once pressed, so not in the renders above; they are read in their source. Each row and each button stood about 36px.
describe("the open «إجراءات» menu and its ask sheet", () => {
  const actions = site("components/me/MyRequestActions.tsx");
  /** Each `<button …>…</button>` in a stretch of source, and the class it is written with (a template's static start). */
  const buttons = (text: string) => text.split("<button").slice(1).map((b) => b.slice(0, b.indexOf("</button>")));
  const classIn = (b: string) => { const m = /className=(?:"([^"]*)"|\{`([^`$]*))/.exec(b); return tokens(m?.[1] ?? m?.[2] ?? ""); };
  const stretch = (from: string) => { const at = actions.indexOf(from); expect(at).toBeGreaterThan(0); return actions.slice(at, actions.indexOf("</motion.div>", at)); };

  it("the menu's own rows («إغلاق المشروع» or «إعادة فتح المشروع», «حذف») stand 44px tall below sm, as before from sm up", () => {
    const rows = buttons(stretch('role="menu"'));
    expect(rows.map((b) => b.includes('role="menuitem"'))).toEqual([true, true]);
    // A button lays its words in the middle of its height by itself.
    for (const b of rows) expect(minHeights(classIn(b))).toEqual(["max-sm:min-h-11"]);
  });

  it("the page's rows in it, links, stand 44px tall below sm with their words in the middle: a flex row, not a block", () => {
    const row = tokens(/const MENU_ROW = "([^"]*)"/.exec(site("app/me/requests/page.tsx"))?.[1] ?? "");
    expect(row).toEqual(expect.arrayContaining(["flex", "items-center", "rounded-lg", "px-3", "py-2"]));
    expect(minHeights(row)).toEqual(["max-sm:min-h-11"]);
    expect(row).not.toContain("block");
  });

  it("the ask sheet's two buttons («نعم» or the delete's, «لا» or «إلغاء») stand 44px tall below sm", () => {
    const asks = buttons(stretch('role="alertdialog"'));
    expect(asks).toHaveLength(2);
    for (const b of asks) {
      expect(classIn(b)).toEqual(expect.arrayContaining(["rounded-xl", "px-5", "py-2"]));
      expect(minHeights(classIn(b))).toEqual(["max-sm:min-h-11"]);
    }
  });
});

describe("the page's filters and search (MyProjectsFilter)", () => {
  const drawn = renderToStaticMarkup(createElement(MyProjectsFilter, null, createElement("ul")));

  it("each filter carries the 44px band, its 31.5px pill unchanged", () => {
    const radios = [...drawn.matchAll(/<button type="button" role="radio"[^>]* class="([^"]*)"/g)].map((m) => tokens(m[1]));
    expect(radios).toHaveLength(3);
    for (const radio of radios) {
      expect(radio).toEqual(expect.arrayContaining(TAP_BAND.split(" ")));
      expect(radio).toEqual(expect.arrayContaining(["rounded-full", "px-4", "py-1.5", "text-[13px]"]));
      expect(minHeights(radio)).toEqual([]);
    }
  });

  it("the row holds the bands inside itself and gives the room back, so it scrolls only sideways and the bar keeps its height", () => {
    const row = tokens(/<div role="radiogroup" aria-label="تصفية المشاريع" class="([^"]*)"/.exec(drawn)?.[1] ?? "");
    // CONTROL: the row is the scrolling box the bands would leave.
    expect(row).toContain("overflow-x-auto");
    const pad = row.find((k) => /^py-\d/.test(k));
    expect(pad).toBeDefined();
    // A pill is 6px + a 13px line at 1.5 + 6px = 31.5px; its band reaches (44 - 31.5) / 2 = 6.25px past each edge.
    expect(px(pad!)).toBeGreaterThanOrEqual((44 - (6 + 13 * 1.5 + 6)) / 2);
    expect(row).toContain(`-my-${pad!.slice(3)}`);
  });

  it("the search box stands 44px tall below sm, as before from sm up", () => {
    const input = tokens(/<input type="search"[^>]* class="([^"]*)"/.exec(drawn)?.[1] ?? "");
    expect(input).toEqual(expect.arrayContaining(["w-full", "py-2"]));
    expect(minHeights(input)).toEqual(["max-sm:min-h-11"]);
  });

  // The lead (20 Nov 2026), G16's NEXT 1: «مسح البحث» is drawn only once a query is typed, so not in the render above; it is
  // read in its source. It stood 24x24.
  it("«مسح البحث» keeps its 24px circle and answers 44px, its band laid out against the button's own placement", () => {
    const src = site("components/me/MyProjectsFilter.tsx");
    const at = src.indexOf("aria-label={SEARCH_CLEAR}");
    expect(at).toBeGreaterThan(0);
    const clear = tokens(/className="([^"]*)"/.exec(src.slice(at))?.[1] ?? "");
    expect(clear).toEqual(expect.arrayContaining(["absolute", "end-2", "size-6", "rounded-full", "before:absolute", "before:content-['']"]));
    // Placed already: `relative` beside `absolute` would win (Tailwind writes it after) and drop the button out of the box.
    expect(clear).not.toContain("relative");
    const reach = px(clear.find((k) => k.startsWith("before:-inset-")) ?? "before:-inset-0");
    expect(24 + 2 * reach).toBeGreaterThanOrEqual(44);
    // And no taller than the search box it stands in, 44px on a phone.
    expect(24 + 2 * reach).toBeLessThanOrEqual(44);
  });
});

describe("a card's title (me/requests/page.tsx)", () => {
  it("carries the 44px band, and truncates inside it: a link that clipped its own overflow would clip its band", () => {
    const page = site("app/me/requests/page.tsx");
    const title = /<Link href=\{own\} spinner=\{false\} className=\{`\$\{TAP_BAND\} ([^`]*)`\}>\s*<span className="([^"]*)">\{r\.card\.title\}<\/span>/.exec(page);
    expect(title).not.toBeNull();
    expect(tokens(title![1])).toEqual(expect.arrayContaining(["mt-1", "block", "text-[15px]", "font-extrabold"]));
    expect(tokens(title![1]).filter((k) => /^(?:truncate|overflow-|line-clamp)/.test(k))).toEqual([]);
    expect(tokens(title![2])).toEqual(["block", "truncate"]);
    expect(page).toContain('import { TAP_BAND } from "@/components/tapBand";');
  });
});
