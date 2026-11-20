// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «عقاراتي» on a phone, as it is pressed (worker C14's look pass, 20 Nov 2026). Measured at 390 through the harness, every
// control of the page answered a finger under 44px: «إضافة عقار» 40, the deal chips 34, «تعديل» 36, «إجراءات» 40×40, and
// out of the server's markup the menu's items 40, the tip's «حسنًا» 32, the FAL renewal 32, «عقارات أقدم» 36. Each now holds
// a 44px floor below 640px (the wide screen keeps its look), and the chips, «إجراءات» and «حسنًا» sink a little on a press —
// a move each transition names (Tailwind v4's `scale-*` writes `scale`, transitionMoves.test.ts). «إجراءات» is motion's
// element (its swap with the spinner and the ✓), and motion writes its `transform` every frame: a CSS transition naming
// `transform` there would drag each of motion's frames behind it, so its list names `scale` and never `transform`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return {
    AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});

import { MineDealChips } from "@/components/properties/MyPropertiesChrome";
import { MyPropertyActions } from "@/components/properties/MyPropertyActions";
import type { MyPropertyRow } from "@/components/properties/myPropertyEngine";
import { MINE_DEAL_CHIPS } from "@/lib/models/myProperty";

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const classes = (tag: string) => (tag.match(/class="([^"]*)"/)?.[1] ?? "").split(/\s+/);
/** What a class list's own transition names: the arbitrary list's properties, or the keyword utility. */
const transitionOf = (cls: string[]) => cls.flatMap((c) => c.match(/^transition-\[([^\]]+)\]$/)?.[1].split(",") ?? (c.startsWith("transition") ? [c] : []));

const row = (over: Partial<MyPropertyRow> = {}): MyPropertyRow => ({
  id: "p-1", status: "approved", isActive: true, dealStatus: "available", views: 3, runOver: false, falHidden: false, editLabel: "تعديل", ...over,
});

describe("«عقاراتي» on a phone: every control answers a 44px finger", () => {
  it("the deal chips: a 44px floor below 640px, and a press that sinks them, its move named in their transition", () => {
    const html = renderToStaticMarkup(createElement(MineDealChips, { deal: null }));
    const chips = [...html.matchAll(/<a [^>]*data-deal-chip="[^"]*"[^>]*>/g)].map((m) => classes(m[0]));
    expect(chips).toHaveLength(MINE_DEAL_CHIPS.length);
    for (const c of chips) {
      expect(c).toContain("max-sm:min-h-11");
      expect(c).toContain("active:scale-[0.97]");
      expect(transitionOf(c)).toContain("scale");
    }
  });

  it("«تعديل» and «إجراءات»: 44px below 640px, the button and the box it swaps in both; «إجراءات» sinks on a press", () => {
    const html = renderToStaticMarkup(createElement(MyPropertyActions, { property: row() }));
    const edit = classes(html.match(/<a href="\/me\/properties\/new\?edit=[^"]*"[^>]*>/)?.[0] ?? "");
    expect(edit).toContain("max-sm:min-h-11");
    const menu = html.match(/<button[^>]*aria-haspopup="menu"[^>]*>/)?.[0] ?? "";
    const button = classes(menu);
    expect(button).toEqual(expect.arrayContaining(["size-10", "max-sm:size-11", "active:scale-90"]));
    expect(transitionOf(button)).toContain("scale");
    // Motion's element: its transform is motion's, frame by frame.
    expect(transitionOf(button)).not.toContain("transform");
    expect(transitionOf(button)).not.toContain("transition");
    expect(transitionOf(button)).not.toContain("transition-transform");
    expect(transitionOf(button)).not.toContain("transition-all");
    // The box the spinner, the ✓ and the button take turns in.
    const box = html.slice(0, html.indexOf(menu)).match(/<span class="([^"]*)">$/)?.[1].split(/\s+/) ?? [];
    expect(box).toEqual(expect.arrayContaining(["size-10", "max-sm:size-11"]));
  });

  it("drawn only in the browser: the menu's items, the tip's «حسنًا» and the FAL renewal hold the floor too", () => {
    const actions = read("components/properties/MyPropertyActions.tsx");
    expect(actions.match(/const item = "([^"]*)";/)?.[1].split(/\s+/)).toContain("max-sm:min-h-11");
    const tip = read("components/properties/MyPropertiesChrome.tsx").match(/<button type="button" onClick=\{dismiss\} className="([^"]*)">/)?.[1].split(/\s+/) ?? [];
    expect(tip).toEqual(expect.arrayContaining(["max-sm:min-h-11", "active:scale-[0.97]"]));
    expect(transitionOf(tip)).toContain("scale");
    const renewal = read("components/properties/FalRenewal.tsx").match(/data-fal-renew=\{id\}[^/]*?className="([^"]*)"/)?.[1].split(/\s+/) ?? [];
    expect(renewal).toContain("max-sm:min-h-11");
  });

  it("the page's own links: «إضافة عقار» in the header and «عقارات أقدم» under the list", () => {
    const page = read("app/me/properties/page.tsx");
    const add = page.match(/<Link href="\/me\/properties\/new" className="(btn btn-primary px-5[^"]*)">/)?.[1].split(/\s+/) ?? [];
    expect(add).toContain("max-sm:min-h-11");
    const older = page.match(/<Link href=\{listHref\(deal, next\)\} className="([^"]*)">/)?.[1].split(/\s+/) ?? [];
    expect(older).toContain("max-sm:min-h-11");
  });
});
