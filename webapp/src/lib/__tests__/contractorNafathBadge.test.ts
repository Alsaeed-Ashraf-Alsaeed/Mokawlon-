// منصة مقاولون — a contractor's page: «نفاذ» under the name for a contractor verified through النفاذ الوطني, none without
// (the owner, 19 Nov 2026; each_worker_page.dart at a6d676a3, contractor_profile_review_screens_test's «workerNafath»). Both
// databases carry the mark into the view, and the page, called with its loader stood in, is walked for the badge.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => state.found, relatedContractors: async () => [] }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
import { contractorDetailFromCore, detailFromUser } from "@/lib/models/contractorDetail";
import { userFromJson } from "@/lib/models/user";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import type { ContractorDetail as CoreDetail } from "../../../../backend/core/src/contractor-detail.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const WORKER = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/each_worker_page.dart"), "utf8");
const core = (over: Partial<CoreDetail> = {}): CoreDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099d0101", slug: "contractor-nafath-c5", matchedBy: "slug",
  name: "مقاول الاختبار", imageUrl: "", aboutMe: "", cityId: null, regionId: null, verified: false,
  nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true, ratingCount: 0,
  ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
  trades: [], serviceAreas: [], portfolio: [], portfolioTotal: 0, jobsDoneCount: 0, overall: { count: 0, avg: null }, ...over,
});
const names = { trades: [] as string[], city: null };

type El = { type: unknown; props: Record<string, unknown> };
const isEl = (n: unknown): n is El => !!n && typeof n === "object" && "props" in n && "type" in n;
function badges(node: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) badges(n, out); return out; }
  if (!isEl(node)) return out;
  if (node.type === OfficialBadge) out.push(node);
  for (const v of Object.values(node.props)) badges(v, out);
  return out;
}
const page = async () =>
  (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "x" }) } as never);

describe("«نفاذ» under a contractor's name", () => {
  it("the app draws it under the name, from the contractor's own mark", () => {
    expect(WORKER).toContain("if (eachWorker!.nafathVerified) ...[");
    expect(WORKER).toContain("const OfficialBadge(OfficialMark.nafath, key: ValueKey<String>('workerNafath'))");
  });

  it("both databases carry the mark into the view", () => {
    expect(contractorDetailFromCore(core({ nafathVerified: true }), [], names).nafathVerified).toBe(true);
    expect(contractorDetailFromCore(core(), [], names).nafathVerified).toBe(false);
    expect(detailFromUser(userFromJson({ name: "م", nafathVerified: true }, "+966552170006"), []).nafathVerified).toBe(true);
    expect(detailFromUser(userFromJson({ name: "م" }, "+966552170006"), []).nafathVerified).toBe(false);
  });

  it("the page draws the badge, at the Dart's default side and labelled, only for a verified contractor", async () => {
    state.found = { kind: "page", view: contractorDetailFromCore(core({ nafathVerified: true }), [], names) };
    expect(badges(await page()).map((b) => [b.props.mark, b.props.size ?? 20, b.props.labelled ?? true])).toEqual([["nafath", 20, true]]);
    // A contractor verified by the platform («موثّق») but not through Nafath: the page's own chip, and no «نفاذ».
    state.found = { kind: "page", view: contractorDetailFromCore(core({ verified: true }), [], names) };
    expect(badges(await page())).toEqual([]);
    state.found = { kind: "page", view: contractorDetailFromCore(core(), [], names) };
    const tree = await page();
    expect(badges(tree)).toEqual([]);
    expect(JSON.stringify(tree), "CONTROL: the page is drawn").toContain("مقاول الاختبار");
  });
});
