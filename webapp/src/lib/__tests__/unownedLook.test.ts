// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The pages no area owns, in the 2026 look (worker V2): what the server draws for the boards' filter bar, the sign-in
// frame, the support and trades pages and a gallery tile, and the rules the look rests on.
import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => h("img", { src, alt, className }),
}));

import { Toolbar } from "@/components/layout/Toolbar";
import { AuthShell } from "@/components/auth/AuthShell";
import { IdeaTile } from "@/components/IdeaTile";
import SupportPage from "@/app/support/page";
import TradesPage from "@/app/trades/page";

type Node = { tag: string; cls: string[]; parent: Node | null };
const VOID = new Set(["img", "input", "br", "hr", "meta", "link", "source"]);
/** Every element of server markup with its classes and its parent (React's markup is well formed). */
function elements(html: string): Node[] {
  const all: Node[] = [];
  const stack: Node[] = [];
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
    const [, close, tag, attrs, self] = m;
    if (close) { stack.pop(); continue; }
    const node = { tag, cls: (/\bclass="([^"]*)"/.exec(attrs)?.[1] ?? "").split(/\s+/).filter(Boolean), parent: stack.at(-1) ?? null };
    all.push(node);
    if (!self && !VOID.has(tag)) stack.push(node);
  }
  return all;
}
const REVEALS = ["in-view", "in-view-scale", "in-view-late", "in-view-fade", "rise-in"];
const revealed = (n: Node) => n.cls.some((c) => REVEALS.includes(c)) || (n.parent?.cls.some((c) => c === "reveal-stagger" || c === "stagger-in") ?? false);
const moved = (n: Node) => n.cls.includes("lift") || n.cls.some((c) => /^(motion-safe:)?hover:-?translate/.test(c));

const authShell = () => renderToStaticMarkup(h(AuthShell, { title: "تسجيل الدخول", lede: "سطر", points: [{ t: "نقطة", d: "شرح" }], footer: h("p", null, "تذييل"), children: h("form", { id: "the-form" }) }));
const tile = () => renderToStaticMarkup(h("ul", null, h(IdeaTile, { photo: { href: "/ideas/a", imageUrl: "https://files.mokawlon.com/a.webp", title: "مطبخ", maker: "مقاول", verified: true }, index: 2 })));

describe("a reveal and a hover never move one element", () => {
  // A reveal holds its end transform (fill both), which pins any hover transform written on the same element: the
  // old support cards' lift never moved for that reason. So the reveal is on the wrapper and the pointer inside.
  it("on the support page, the trades index, a gallery tile and the sign-in frame", () => {
    for (const [name, html] of [["support", renderToStaticMarkup(h(SupportPage))], ["trades", renderToStaticMarkup(h(TradesPage))], ["tile", tile()], ["auth", authShell()]] as const) {
      const clash = elements(html).filter((n) => revealed(n) && moved(n)).map((n) => `${n.tag}.${n.cls.join(".")}`);
      expect(clash, name).toEqual([]);
    }
  });

  it("CONTROL: the walk sees the clash it guards against, on one element and on a wave's child", () => {
    expect(elements('<div class="in-view lift"></div>').filter((n) => revealed(n) && moved(n))).toHaveLength(1);
    expect(elements('<ul class="reveal-stagger"><li class="lift"><a></a></li></ul>').filter((n) => revealed(n) && moved(n))).toHaveLength(1);
  });

  it("a TiltCard (no class of its own on the server) always sits inside the item or wrapper that arrives", () => {
    for (const page of ["support/page.tsx", "trades/page.tsx"]) {
      const src = readFileSync(join(__dirname, "..", "..", "app", page), "utf8");
      const cards = src.match(/<TiltCard\b/g)?.length ?? 0;
      expect(cards, page).toBeGreaterThan(0);
      expect(src.match(/<(li|div)\b[^>]*>\s*<TiltCard\b/g)?.length ?? 0, page).toBe(cards);
    }
  });

  it("the waves are there to keep apart: the support topics, both trade grids, and the tile's own entrance", () => {
    const support = elements(renderToStaticMarkup(h(SupportPage)));
    expect(support.filter((n) => n.cls.includes("reveal-stagger")).map((w) => support.filter((c) => c.parent === w).length)).toEqual([4]);
    const trades = elements(renderToStaticMarkup(h(TradesPage)));
    expect(trades.filter((n) => n.cls.includes("reveal-stagger"))).toHaveLength(2);
    const t = elements(tile());
    expect(t.find((n) => n.tag === "li")?.cls).toContain("rise-in");
    expect(t.find((n) => n.tag === "a")?.cls).toContain("motion-safe:hover:-translate-y-1");
  });
});

describe("the boards' filter bar", () => {
  it("sticks under the header as a glass bar: the island hidden at rest, the hairline gone once it sticks", () => {
    const html = renderToStaticMarkup(h(Toolbar, { count: "24", children: h("span", null, "تصفية:") }));
    expect(html).toContain("sticky top-[var(--header-h)] z-30");
    expect(html).toMatch(/class="glass [^"]*scale-\[0\.985\] opacity-0"/);
    expect(html).toMatch(/class="relative border-b border-line\/70 [^"]*group-data-\[stuck\]\/bar:border-transparent/);
    expect(html.indexOf("تصفية:")).toBeLessThan(html.indexOf(">24<"));
  });

  it("sticky={false} is the same row with its hairline, nothing sticky and no glass", () => {
    const html = renderToStaticMarkup(h(Toolbar, { sticky: false, count: "24", children: h("span", null, "تصفية:") }));
    expect(html).not.toContain("sticky");
    expect(html).not.toContain("glass");
    expect(html).toMatch(/^<div class="border-b border-line\/70"><div class="flex flex-wrap/);
  });
});

describe("the sign-in frame", () => {
  it("holds the form in a glass card on the brand's light, and the brand panel on the deep mesh only from lg", () => {
    const all = elements(authShell());
    const form = all.find((n) => n.tag === "form")!;
    expect(form.parent?.cls).toEqual(expect.arrayContaining(["glass"]));
    const panel = all.find((n) => n.tag === "aside")!;
    expect(panel.cls).toEqual(expect.arrayContaining(["mesh-deep", "hidden", "lg:flex"]));
    // No blurred disc: the light is the mesh's, painted once.
    expect(all.flatMap((n) => n.cls).filter((c) => c.startsWith("blur-"))).toEqual([]);
  });
});

describe("a photograph's page", () => {
  it("draws its details on a lit card, never glass: a blur would make it the containing block of the menus", () => {
    const src = readFileSync(join(__dirname, "..", "..", "app", "ideas", "[id]", "page.tsx"), "utf8");
    const card = /<div className="([^"]*lg:sticky[^"]*)">/.exec(src)?.[1] ?? "";
    expect(card).toContain("bg-card");
    expect(card).not.toMatch(/\bglass|backdrop-/);
  });
});
