// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// A contractor's page and «ملفي» answer a finger at 390 (V14's site-wide audit measured them under 44px; A16, 20 Nov 2026, measured
// again with harness sA15-hit.mjs). The trade chips under a contractor's name stood 34px and «ملفي»'s trade chips 32px: each has a
// 44px floor below `sm`, its words centred. «عرض كل التقييمات» stood 20px: its line keeps its look, and its hit area is a 44px band
// centred on it, as SeeAll's «عرض كل الأعمال (N)» has. The page runs as a function (contractorPagesLook.test.ts's way), the editor
// is drawn with react-dom/server. Expectations are written out.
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
  it("each trade chip a contractor picks from: a 44px floor below sm", () => {
    const html = renderToStaticMarkup(createElement(ProfileEditor, {
      initial: { phone: "+9665XXXXXXXX", name: "حساب تجربة", location: "", wasCustomer: false, services: ["سباك"] },
    }));
    const chips = [...html.matchAll(/<button\b([^>]*\baria-pressed="(?:true|false)"[^>]*)>/g)].map((m) => /class="([^"]*)"/.exec(m[1])?.[1] ?? "");
    expect(chips.length).toBeGreaterThan(10);
    for (const c of chips) expect(c.split(/\s+/)).toContain("max-sm:min-h-11");
  });
});
