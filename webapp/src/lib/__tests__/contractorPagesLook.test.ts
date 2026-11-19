// منصة مقاولون — the contractor's pages at a phone's width and at 1440 (V8's lines): on a contractor's page the contact rail is
// first in the DOM, so «مراسلة» comes before the about, the services and the works where the page is one column, and sits in the
// second column of the first row at lg, as the advert's page (0bdfcf28); the directory's filter bar has room for its six controls.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => state.found, relatedContractors: async () => [] }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
import { contractorDetailFromCore } from "@/lib/models/contractorDetail";
import { Container } from "@/components/layout/Container";
import { StartChatApi } from "@/components/chat/StartChatApi";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";

const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0102", slug: "contractor-look-a9", matchedBy: "slug",
  name: "مقاول الاختبار", imageUrl: "", aboutMe: "نبني ونرمم منذ عشر سنوات", cityId: null, regionId: null, verified: false,
  nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true, ratingCount: 0,
  ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
  trades: [], serviceAreas: [], portfolio: [], portfolioTotal: 0, jobsDoneCount: 0, overall: { count: 0, avg: null }, ...over,
});

type El = { type: unknown; props: Record<string, unknown> };
const isEl = (n: unknown): n is El => !!n && typeof n === "object" && "props" in n && "type" in n;
/** Every element in tree order, depth first, as the DOM will hold them. */
function walk(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) walk(n, out); return out; }
  if (!isEl(node)) return out;
  out.push(node);
  for (const v of Object.values(node.props)) walk(v, out);
  return out;
}
const cls = (e: El) => String(e.props.className ?? "").split(/\s+/);
const page = async () =>
  (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "x" }) } as never);

describe("a contractor's page puts the way to reach them first", () => {
  it("the rail first in the DOM, before the about; at lg the rail in the second column of the first row, the content the first", async () => {
    state.found = { kind: "page", view: contractorDetailFromCore(core(), [], { trades: ["سباكة"], city: "الرياض" }) };
    const all = walk(await page());
    const body = all.find((e) => e.type === Container && cls(e).includes("lg:grid-cols-[minmax(0,1fr)_21rem]"))!;
    const kids = [body.props.children].flat().filter(isEl);
    const [rail, content, ...rest] = kids;
    expect(rest).toEqual([]);
    expect(rail.type).toBe("aside");
    expect(cls(rail)).toEqual(expect.arrayContaining(["lg:col-start-2", "lg:row-start-1", "lg:sticky"]));
    expect(cls(content)).toEqual(expect.arrayContaining(["lg:col-start-1", "lg:row-start-1"]));
    // DOM order is reading order where the grid is one column: «مراسلة» before the about, the services and the works.
    const at = (pick: (e: El) => boolean) => all.findIndex(pick);
    const chat = at((e) => e.type === StartChatApi);
    expect(chat, "CONTROL: «مراسلة» is drawn").toBeGreaterThan(-1);
    for (const title of ["نبذة", "الخدمات"]) {
      expect(at((e) => e.props.title === title), title).toBeGreaterThan(chat);
    }
    expect(at((e) => String(e.props.title ?? "").startsWith("الأعمال")), "the works").toBeGreaterThan(chat);
  });
});

describe("the directory's filter bar", () => {
  it("has room for its six controls at 1440 (sm:max-w-4xl, not 576px)", () => {
    const board = readFileSync(join(__dirname, "../../app/contractors/(board)/page.tsx"), "utf8");
    expect(board).toMatch(/<div className="min-w-0 flex-1 sm:max-w-4xl">\s*<ContractorFilters/);
    expect(board).not.toContain("sm:max-w-xl");
  });
});
