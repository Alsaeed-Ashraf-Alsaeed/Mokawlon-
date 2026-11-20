// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// A contractor's page and «ملفي» answer a finger at 390 (V14's site-wide audit measured them under 44px; A16, 20 Nov 2026, measured
// again with harness sA15-hit.mjs). The trade chips under a contractor's name stood 34px and «ملفي»'s trade chips 32px: each has a
// 44px floor below `sm`, its words centred. «عرض كل التقييمات» stood 20px: its line keeps its look, and its hit area is a 44px band
// centred on it, as SeeAll's «عرض كل الأعمال (N)» has. «ملفي»'s photo controls, place selects and availability row too (A17, below).
// The page runs as a function (contractorPagesLook.test.ts's way), the editor is drawn with react-dom/server. Expectations are
// written out.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => state.found, relatedContractors: async () => [] }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, prefetch() {} }),
  usePathname: () => "/me/profile",
}));

import { contractorDetailFromCore } from "@/lib/models/contractorDetail";
import { SEE_ALL_HIT, SeeAll } from "@/components/SeeAll";
import { OwnRatingsLink } from "@/components/ratings/OwnRatingsLink";
import { ProfileEditor } from "@/components/me/ProfileEditor";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";

const BAND = "relative before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-['']";

type El = { type: unknown; props: Record<string, unknown> };
const isEl = (n: unknown): n is El => !!n && typeof n === "object" && "props" in n && "type" in n;
function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) walk(n, out); return out; }
  if (!isEl(node)) return out;
  out.push(node);
  for (const v of Object.values(node.props)) walk(v, out);
  return out;
}
const cls = (e: El) => String(e.props.className ?? "").split(/\s+/);

const core = (): CoreDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0102", slug: "contractor-taps-a16", matchedBy: "slug",
  name: "مقاول الاختبار", imageUrl: "", aboutMe: "نبني ونرمم", cityId: null, regionId: null, verified: false,
  nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true, ratingCount: 3, ratingAvg: 4.5, avgResponseMinutes: null,
  hourlyRateMinor: null, hourlyRateText: "", trades: [], serviceAreas: [], portfolio: [], portfolioTotal: 0, jobsDoneCount: 0,
  overall: { count: 3, avg: 4.5 },
});

describe("a contractor's page answers a finger at 390", () => {
  const page = async () => {
    state.found = { kind: "page", view: contractorDetailFromCore(core(), { trades: ["سباك", "مبلط"], city: "الرياض" }) };
    return walk(await (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "x" }) } as never));
  };

  it("each trade chip under the name: a 44px floor below sm, its words centred", async () => {
    const chips = (await page()).filter((e) => typeof e.props.href === "string" && e.props.href.startsWith("/trades/"));
    expect(chips.map((e) => e.props.href)).toEqual([`/trades/${encodeURIComponent("سباك")}`, `/trades/${encodeURIComponent("مبلط")}`]);
    for (const chip of chips) expect(cls(chip)).toEqual(expect.arrayContaining(["inline-flex", "items-center", "max-sm:min-h-11"]));
  });

  it("«عرض كل التقييمات» keeps its 20px line, its hit area a 44px band centred on it; SeeAll's link the same", async () => {
    expect(SEE_ALL_HIT).toBe(BAND);
    const open = (await page()).filter((e) => e.type === OwnRatingsLink);
    expect(open).toHaveLength(1);
    expect(cls(open[0])).toEqual(expect.arrayContaining(["flex", "text-sm", ...BAND.split(" ")]));
    expect(cls(SeeAll({ href: "/contractor/x/works", label: "عرض كل الأعمال (13)" }) as unknown as El)).toEqual(
      expect.arrayContaining(["inline-flex", "text-sm", ...BAND.split(" ")]),
    );
  });
});

describe("«ملفي» answers a finger at 390", () => {
  const draw = (more: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(ProfileEditor, {
    initial: { phone: "+9665XXXXXXXX", name: "حساب تجربة", location: "", wasCustomer: false, services: ["سباك"], ...more },
  }));
  // Server markup escapes a class's `&` and `'`; the class an author wrote is the unescaped one.
  const unescape = (s: string) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const classOf = (tag: string) => unescape(/class="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/);

  it("each trade chip a contractor picks from: a 44px floor below sm", () => {
    const html = draw();
    const chips = [...html.matchAll(/<button\b([^>]*\baria-pressed="(?:true|false)"[^>]*)>/g)].map((m) => /class="([^"]*)"/.exec(m[1])?.[1] ?? "");
    expect(chips.length).toBeGreaterThan(10);
    for (const c of chips) expect(c.split(/\s+/)).toContain("max-sm:min-h-11");
  });

  // The lead (20 Nov 2026), after A17: the floor made each chip 44px tall, but a short trade stayed narrower than a finger:
  // «بناء» drew 42px wide at 390. Each chip has a 44px least width below sm too, so every trade answers 44x44.
  it("each trade chip a contractor picks from: 44px wide at least below sm, so a short trade like «بناء» answers 44x44", () => {
    const html = draw();
    const chips = [...html.matchAll(/<button\b([^>]*\baria-pressed="(?:true|false)"[^>]*)>([^<]*)<\/button>/g)]
      .map((m) => ({ label: m[2], classes: classOf(m[1]) }));
    expect(chips.length).toBeGreaterThan(10);
    expect(chips.map((c) => c.label)).toContain("بناء");
    for (const c of chips) expect(c.classes).toEqual(expect.arrayContaining(["max-sm:min-h-11", "max-sm:min-w-11"]));
    // A floor of its own, below sm only: from sm up the chips keep their look.
    for (const c of chips) expect(c.classes.filter((k) => /(^|:)min-w-/.test(k))).toEqual(["max-sm:min-w-11"]);
  });

  // A17 (20 Nov 2026), A16's NEXT 32, measured with harness sA15-hit.mjs at 390: the photo row's «اختر صورة» and «إزالة» stood
  // 38px, the two place selects 41px, and «متاح لاستقبال أعمال جديدة» 24px.
  it("«اختر صورة» and «إزالة»: a 44px floor below sm, their words centred", () => {
    const html = draw({ imageUrl: "https://img.invalid/me.webp" });
    const pick = /<label\b[^>]*>(?=اختر صورة<input type="file")/.exec(html);
    const remove = /<button\b[^>]*>(?=إزالة<\/button>)/.exec(html);
    for (const tag of [pick?.[0], remove?.[0]]) {
      expect(tag).toBeDefined();
      expect(classOf(tag!)).toEqual(expect.arrayContaining(["inline-flex", "items-center", "max-sm:min-h-11"]));
    }
  });

  it("each place select: a 44px floor below sm, set on the cascade's wrapper, so the select keeps the cascade's own look", async () => {
    // The elements open around each <select> (void tags close themselves).
    const open: string[][] = [];
    const around: string[][][] = [];
    for (const [, close, tag, attrs] of draw().matchAll(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/g)) {
      if (close) { open.pop(); continue; }
      if (tag === "select") around.push([...open]);
      if (!attrs.endsWith("/")) open.push(classOf(attrs));
    }
    expect(around).toHaveLength(2); // المنطقة and المدينة: an account stores a city, no حي
    for (const classes of around) expect(classes.some((c) => c.includes("max-sm:[&_select]:min-h-11"))).toBe(true);
    // And the build makes it a rule: below sm, a select under the wrapper is at least 44px tall.
    const { compile } = await import("tailwindcss");
    const src = join(__dirname, "..", "..");
    const tailwind = join(src, "..", "node_modules", "tailwindcss", "index.css");
    const compiler = await compile(readFileSync(join(src, "app/globals.css"), "utf8"), {
      base: join(src, "app"),
      loadStylesheet: async (id: string, base: string) => {
        const path = id === "tailwindcss" ? tailwind : join(base, id);
        return { path, base: join(path, ".."), content: readFileSync(path, "utf8") };
      },
    });
    expect(compiler.build(["max-sm:[&_select]:min-h-11"]).replace(/\s+/g, " ")).toContain(
      "@media (width < 40rem) { .max-sm\\:\\[\\&_select\\]\\:min-h-11 select { min-height: calc(var(--spacing) * 11); } }",
    );
  });

  it("«متاح لاستقبال أعمال جديدة» keeps its 24px row, its hit area a 44px band centred on it", () => {
    const row = /<label\b[^>]*>(?=<input type="checkbox")/.exec(draw());
    expect(row).not.toBeNull();
    expect(draw().slice(row!.index).split("</label>")[0]).toContain("متاح لاستقبال أعمال جديدة");
    expect(classOf(row![0])).toEqual(expect.arrayContaining(["inline-flex", "items-center", ...BAND.split(" ")]));
  });
});
