// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The landing page's rated contractors carry the app's heading for the same section, word for word (worker V12, 19 Nov
// 2026; the coverage audit): rated_workers_carousel.dart's RatedWorkersSection, the app home's «الأفضل تَقْيِيمَا» shelf.
// The words are read from the Dart, never retyped. While nobody is rated the app hides the section whole; the site shows
// the newest contractors under its own heading instead, so the app's words must not appear there.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const data = vi.hoisted(() => ({ rated: true, reads: [] as string[] }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/data/siteStats", () => ({ stripStats: async () => ({ contractors: 1240, cities: 186 }) }));
vi.mock("@/lib/data/contractorCards", async () => {
  const { contractorCardFromCore } = await import("@/lib/models/contractorCard");
  const cards = ["شركة البناء الحديث", "ورشة الإتقان للسباكة"].map((name, i) => contractorCardFromCore({
    id: `01890a5d-ac96-774b-bcce-b302099d000${i}`, slug: `c-${i}`, name, imageUrl: "", aboutMe: "", cityId: 1, regionId: 1, verified: false,
    isAvailable: true, ratingCount: 4, ratingAvg: 4.5, overall: { count: 4, avg: 4.5 }, trades: [7], portfolioCount: i, responseMinutes: null,
    joinedAt: "2025-01-02",
  }, { trades: ["سباك"], city: "الرياض" }));
  return {
    directoryHasRatings: async () => data.rated,
    listContractorCards: async (o: unknown) => (data.reads.push(JSON.stringify(o)), { cards }),
  };
});
vi.mock("@/lib/data/listingSurfaces", () => ({ marketplaceListingCount: async () => 320 }));
vi.mock("@/lib/data/adSurfaces", () => ({ adStripCards: async () => [] }));
vi.mock("@/lib/data/propertyCards", () => ({ livePropertyCards: async () => [] }));

import Home from "@/app/page";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/home/rated_workers_carousel.dart"), "utf8");
/** The app's heading for the section: the SectionHeaders RatedWorkersSection draws (one, held below). */
const headers = [...dart.matchAll(/SectionHeader\(\s*title: '([^']+)',\s*subtitle: '([^']+)'/g)];
const header = { title: headers[0]?.[1] ?? "", subtitle: headers[0]?.[2] ?? "" };

/** The contractors' section as the server draws it: the section a contractor's card sits in, whole. */
async function contractorsSection(rated: boolean) {
  data.rated = rated;
  data.reads = [];
  const html = renderToStaticMarkup(await Home());
  const card = html.indexOf("شركة البناء الحديث");
  expect(card, "a contractor's card on the page").toBeGreaterThan(-1);
  const start = html.lastIndexOf("<section", card);
  const section = html.slice(start, html.indexOf("</section>", card));
  const h2 = /<h2 class="[^"]*">([^<]*)<\/h2>/.exec(section)?.[1];
  const sub = /<\/h2><p class="mt-2\.5[^"]*">([^<]*)<\/p>/.exec(section)?.[1];
  return { html, section, h2, sub };
}

describe("the rated contractors on the landing page", () => {
  it("are headed with the app's title and subtitle, read from the Dart", async () => {
    // CONTROL: one header in the Dart, and it is the one the coverage audit found, so the regex read the right words.
    expect(headers, "rated_workers_carousel.dart draws one SectionHeader").toHaveLength(1);
    expect(header.title).toBe("الأفضل تَقْيِيمَا");
    const { section, h2, sub } = await contractorsSection(true);
    expect(data.reads).toEqual(['{"byRating":true,"limit":6}']);
    expect(section).toContain('href="/contractors?sort=rating"');
    expect(h2).toBe(header.title);
    expect(sub).toBe(header.subtitle);
  });

  it("the site's own heading while nobody is rated, and none of the app's words there", async () => {
    const { html, h2, sub } = await contractorsSection(false);
    expect(data.reads).toEqual(['{"limit":6}']);
    expect(h2).toBe("أحدث المقاولين المسجّلين");
    expect(sub).toBe("اطّلع على الأعمال السابقة والتقييمات، وتواصل مباشرة — دون وسيط ودون رسوم.");
    expect(html).not.toContain(header.title);
    expect(html).not.toContain(header.subtitle);
  });
});
