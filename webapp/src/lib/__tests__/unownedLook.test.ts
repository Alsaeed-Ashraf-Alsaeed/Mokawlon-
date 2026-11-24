// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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

// The complaints forms, the shelf's read and the session, as the pages reach them on the server.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/client", () => ({ auth: {}, db: {}, storage: {}, firebaseApp: {} }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: () => () => {}, getAuth: () => ({}) }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
const shelf = vi.hoisted(() => ({ rows: [] as Array<{ id: string; title: string; coverUrl: string | null; photos: number }> }));
vi.mock("@/lib/auth/account", () => ({ asVisitor: async () => ({ value: shelf.rows }) }));
// The /me rail (72feacfa) reads the account's role while it draws, an async component a sync render cannot wait for. It is
// the chrome, not the page under test, so it stands in as its children, as ideabookPages.test.ts and mySavedList.test.ts do.
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
}));

import { Toolbar } from "@/components/layout/Toolbar";
import { AuthShell } from "@/components/auth/AuthShell";
import { IdeaTile } from "@/components/IdeaTile";
import SupportPage from "@/app/support/page";
import TradesPage from "@/app/trades/page";
import ComplaintsPage from "@/app/complaints/page";
import TrackComplaintPage from "@/app/complaints/track/page";
import ComplaintsPolicyPage from "@/app/complaints/policy/page";
import TermsPage from "@/app/terms/page";
import PrivacyPage from "@/app/privacy/page";
import { COMPLAINT_PROCEDURE, COMPLAINT_SLA } from "@/lib/models/complaint";
import { MAX_IDEABOOK_ITEMS } from "@/lib/models/idea";
import NotFound from "@/app/not-found";
import RouteError from "@/app/error";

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

  it("on a phone the trailing side (a board's tabs, its sort) takes a line of its own; from sm it is back at the far end", () => {
    // V8, 19 Nov: squeezed beside /requests' four stacked selects it left them a 155px column at 390, the tabs floating
    // half-way down it. The filters come first in the reading order, the tabs under them.
    const html = renderToStaticMarkup(h(Toolbar, { count: "24", children: h("span", null, "تصفية:") }));
    expect(html).toContain('<div class="ms-auto shrink-0 basis-full text-sm text-ink-faint sm:basis-auto">24</div>');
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

// V3's pages (19 Nov 2026): the complaints pages, the idea-book shelf, the terms and the privacy policy.
const BOOK = (n: number) => `01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a${String(n).padStart(2, "0")}`;
async function shelfHtml(rows: typeof shelf.rows) {
  shelf.rows = rows;
  const { default: IdeabooksPage } = await import("@/app/me/ideabooks/page");
  return renderToStaticMarkup((await IdeabooksPage()) as never);
}
const v3Pages = () => ({
  complaints: renderToStaticMarkup(h(ComplaintsPage)),
  track: renderToStaticMarkup(h(TrackComplaintPage)),
  policy: renderToStaticMarkup(h(ComplaintsPolicyPage)),
  terms: renderToStaticMarkup(h(TermsPage)),
  privacy: renderToStaticMarkup(h(PrivacyPage)),
});
const BLUR = (c: string) => c === "glass" || c === "glass-deep" || c.startsWith("backdrop-blur");
const blurAbove = (n: Node) => { const out: string[] = []; for (let p = n.parent; p; p = p.parent) out.push(...p.cls.filter(BLUR)); return out; };

describe("the complaints pages, the legal pages and the idea-book shelf", () => {
  it("a reveal and a hover never move one element on any of them", async () => {
    const pages = { ...v3Pages(), shelf: await shelfHtml([{ id: BOOK(1), title: "المطبخ", coverUrl: "https://files.mokawlon.com/c.webp", photos: 3 }]) };
    for (const [name, html] of Object.entries(pages)) {
      const clash = elements(html).filter((n) => revealed(n) && moved(n)).map((n) => `${n.tag}.${n.cls.join(".")}`);
      expect(clash, name).toEqual([]);
    }
  });

  it("the commitments and the stages arrive as waves, and each stage's card rises inside the item that arrives", () => {
    const { complaints, policy } = v3Pages();
    const waves = (html: string) => { const all = elements(html); return all.filter((n) => n.cls.includes("reveal-stagger")).map((w) => [w.tag, all.filter((c) => c.parent === w).length]); };
    expect(waves(complaints)).toEqual([["dl", COMPLAINT_SLA.length], ["ol", COMPLAINT_PROCEDURE.length]]);
    expect(waves(policy)).toEqual([["dl", COMPLAINT_SLA.length]]);
    const all = elements(complaints);
    const items = all.filter((n) => n.tag === "li" && n.parent?.tag === "ol" && n.parent.cls.includes("reveal-stagger"));
    expect(items).toHaveLength(COMPLAINT_PROCEDURE.length);
    for (const li of items) expect(all.find((c) => c.parent === li)?.cls).toContain("lift");
  });

  it("no form sits under a blur: the complaint form and the lookup stand on the mesh, never glass", () => {
    const { complaints, track } = v3Pages();
    for (const [name, html] of [["complaints", complaints], ["track", track]] as const) {
      const forms = elements(html).filter((n) => n.tag === "form");
      expect(forms.length, name).toBeGreaterThan(0);
      for (const f of forms) expect(blurAbove(f), name).toEqual([]);
    }
    // CONTROL: the walk sees a blur above a form.
    expect(blurAbove(elements('<div class="glass"><section><form></form></section></div>').find((n) => n.tag === "form")!)).toEqual(["glass"]);
  });

  it("the reading-progress hairline is on the three documents only, hidden unless it can move with the scroll", () => {
    const pages = v3Pages();
    for (const [name, html] of Object.entries(pages)) {
      const bars = [...html.matchAll(/<div([^>]*\bclass="[^"]*\bscroll-progress\b[^"]*"[^>]*)>/g)].map((m) => m[1]);
      if (name === "complaints" || name === "track") { expect(bars, name).toEqual([]); continue; }
      expect(bars, name).toHaveLength(1);
      expect(bars[0], name).toContain('aria-hidden="true"');
      const cls = /class="([^"]*)"/.exec(bars[0])![1].split(" ");
      expect(cls, name).toEqual(expect.arrayContaining(["fixed", "hidden", "motion-safe:supports-[animation-timeline:scroll()]:block"]));
      expect(cls.filter((c) => /^(block|flex|grid|inline-block)$/.test(c)), name).toEqual([]);
    }
  });

  it("a book's bar is how full it is: its count over the most a book holds, never past full", async () => {
    const html = await shelfHtml([
      { id: BOOK(1), title: "المطبخ", coverUrl: null, photos: 3 },
      { id: BOOK(2), title: "", coverUrl: null, photos: 0 },
      { id: BOOK(3), title: "كل شيء", coverUrl: null, photos: MAX_IDEABOOK_ITEMS + 15 },
    ]);
    const scales = [...html.matchAll(/transform:scaleX\(([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(scales).toEqual([3 / MAX_IDEABOOK_ITEMS, 0, 1]);
    // ...beside the count it draws, which is the app's line (`'${book.count} صورة'`), not «N / 60» (the review's R2-L7).
    expect(html).toContain(">3 صورة<");
    expect(html).not.toContain(`/ ${MAX_IDEABOOK_ITEMS}`);
  });

  it("a book with nothing in it, which «دفتر جديد» makes, says «فارغ» as the app's card does, and not «0 / 60»", async () => {
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app", "lib", "ui", "pages", "ideabooks_page.dart"), "utf8");
    expect(app).toContain("book.isEmpty ? 'فارغ' : '${book.count} صورة',");
    const html = await shelfHtml([
      { id: BOOK(1), title: "المطبخ", coverUrl: null, photos: 3 },
      { id: BOOK(2), title: "أفكاري", coverUrl: null, photos: 0 },
    ]);
    expect(html).toContain(">فارغ<");
    expect(html).not.toContain(">0 / 60<");
    expect(html).not.toContain(">0 صورة<");
    expect(html.match(/>فارغ</g)).toHaveLength(1);
    expect(html).toContain(">3 صورة<");
  });
});

// The 404 and the route error (worker V4): the landing hero's light behind them, the copy arriving as one wave.
describe("the 404 and the error page", () => {
  const pages = () => ({
    notfound: renderToStaticMarkup(h(NotFound)),
    error: renderToStaticMarkup(h(RouteError, { error: Object.assign(new Error("x"), { digest: "d1" }), retry: () => {} })),
  });

  it("a wave and a float never share an element (each sets `animation`), and nothing the wave brings in moves on hover", () => {
    for (const [name, html] of Object.entries(pages())) {
      const els = elements(html);
      const clash = els.filter((n) => revealed(n) && (moved(n) || n.cls.some((c) => c.startsWith("animate-")))).map((n) => `${n.tag}.${n.cls.join(".")}`);
      expect(clash, name).toEqual([]);
      // CONTROL: the float is there, inside an item the wave brings in.
      const floats = els.filter((n) => n.cls.includes("animate-float-y"));
      expect(floats, name).toHaveLength(1);
      expect(revealed(floats[0].parent!), name).toBe(true);
    }
  });

  it("the light is painted behind the page and hidden from a reader: the aurora, a dot field, a grain", () => {
    for (const [name, html] of Object.entries(pages())) {
      const layer = /<div aria-hidden="true" class="absolute inset-0 -z-10">((?:<div class="[^"]*"><\/div>)+)<\/div>/.exec(html)?.[1] ?? "";
      for (const c of ["aurora", "dot-grid", "grain-layer"]) expect(layer, `${name} ${c}`).toMatch(new RegExp(`class="${c}[ "]`));
    }
  });
});
