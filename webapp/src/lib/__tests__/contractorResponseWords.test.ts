// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «يرد عادةً خلال 47 يومًا», not the bare «يرد خلال 47 يومًا» (the app's f032c38bf, response_badge.dart's `responseBadgeWords`;
// pathwalk F04, item 15; the owner, 23 Nov 2026: «fix it»). The number is the average time a contractor takes to send his first
// offer on a published project, so the sentence says what it is: «عادةً», usually, because it is an average and no promise. One
// sentence on the directory's card and on the profile page, so the same contractor reads the same in both.
import { describe, expect, it, vi } from "vitest";
import { isValidElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => state.found, relatedContractors: async () => [] }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

import { contractorDetailFromCore } from "@/lib/models/contractorDetail";
import { responseBadgeWords, responseWords } from "@/lib/models/user";

const ROOT = join(__dirname, "..", "..", "..", "..");
const BADGE = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/request/response_badge.dart"), "utf8");
const SITE = (f: string) => readFileSync(join(__dirname, "..", "..", f), "utf8");

/** Every string the unrendered tree carries, in children and props. */
function words(n: unknown, out: string[] = []): string[] {
  if (Array.isArray(n)) { for (const c of n) words(c, out); return out; }
  if (typeof n === "string") { out.push(n); return out; }
  if (!isValidElement(n)) return out;
  for (const v of Object.values(n.props as Record<string, unknown>)) {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v) || isValidElement(v)) words(v, out);
  }
  return out;
}

describe("the app's sentence", () => {
  it("is «يرد عادةً» before the label, on the card (compact) and on the profile alike", () => {
    expect(BADGE).toContain("String responseBadgeWords(String label) => 'يرد عادةً $label';");
    expect(BADGE).toContain("responseBadgeWords(label),");
    expect(BADGE).not.toContain("compact ? label :");
  });

  it("says it: «يرد عادةً خلال 47 يومًا» — the app's own example — over the minutes the server averages", () => {
    expect(responseBadgeWords(responseWords(47 * 24 * 60))).toBe("يرد عادةً خلال 47 يومًا");
    expect(responseBadgeWords(responseWords(30))).toBe("يرد عادةً خلال ساعة");
    expect(responseBadgeWords(responseWords(5 * 60))).toBe("يرد عادةً خلال 5 ساعات");
    expect(responseBadgeWords("خلال يومين")).toBe("يرد عادةً خلال يومين");
  });
});

describe("the site draws that sentence", () => {
  it("on the directory's card and on the profile page, from the one function, never a «يرد» of its own", () => {
    for (const file of ["components/ContractorCard.tsx", "app/contractor/[address]/page.tsx"]) {
      const src = SITE(file);
      expect(src, file).toContain("responseBadgeWords(response)");
      expect(src, file).not.toMatch(/يرد \{response\}/);
    }
  });

  it("the profile page says «يرد عادةً خلال 3 أيام» of a contractor who answers in three days, and nothing of one with no figure", async () => {
    const core = (avgResponseMinutes: number | null) => ({
      id: "01890a5d-ac96-774b-bcce-b302099e0001", slug: "moassasat-albinaa-7h3k", matchedBy: "slug", name: "مؤسسة البناء", imageUrl: "",
      aboutMe: "", cityId: 1, regionId: 1, verified: false, nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true,
      ratingCount: 0, ratingAvg: null, avgResponseMinutes, hourlyRateMinor: null, hourlyRateText: "",
      trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
      portfolio: [], portfolioTotal: 0, jobsDoneCount: 0,
    });
    const page = async (minutes: number | null) => {
      state.found = { kind: "page", similar: [], view: contractorDetailFromCore(core(minutes) as never, { trades: ["سباك"], city: "الرياض" }) };
      const tree = await (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "moassasat-albinaa-7h3k" }) } as never);
      return words(tree);
    };
    expect(await page(3 * 24 * 60)).toContain("يرد عادةً خلال 3 أيام");
    expect((await page(3 * 24 * 60)).filter((w) => w.startsWith("يرد ") && !w.startsWith("يرد عادةً"))).toEqual([]);
    expect((await page(null)).filter((w) => w.startsWith("يرد"))).toEqual([]);
  });
});
