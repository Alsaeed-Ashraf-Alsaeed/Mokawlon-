// منصة مقاولون — «الأفضل تقييماً» has the directory's filters (the owner, 14 Nov 2026, first-hand: «in the all contractors best rated
// ones the page does not have any filtering add all the filters available»; the app's 30f1c215, rated_filter.dart, in the site's own
// words): the trade, the place, a rating floor and «الحسابات الموثّقة فقط», each asked of C1 with the rating order; the joined-since
// window is not one of them. Expectations are written out; the Dart and the read are read only to hold words and arguments.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("@/components/properties/PlaceCascade", () => ({
  PlaceCascade: (p: { disabled?: boolean }) => createElement("x-place", { "data-disabled": String(Boolean(p.disabled)) }),
}));

import { ContractorFilters } from "@/components/ContractorFilters";

const ROOT = join(__dirname, "../../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const dart = read("mobile-app/lib/logic/users_cubit/rated_filter.dart");
const site = read("webapp/src/components/ContractorFilters.tsx");

const draw = (over: Record<string, string | undefined>) =>
  renderToStaticMarkup(createElement(ContractorFilters, { ratingOffered: true, ...over }));
/** How many of the bar's controls are off. */
const offCount = (h: string) =>
  [...h.matchAll(/<(select|input|x-place)\b([^>]*)>/g)].filter((m) => /\sdisabled=""/.test(m[2]) || /data-disabled="true"/.test(m[2])).length;

describe("the app's «الأفضل تقييماً» filters are the site's, word for word", () => {
  it("the floors, highest first, and the trade, place, rating and verified words", () => {
    for (const [floor, words] of [["4.5", "٤٫٥ نجوم فأعلى"], ["4", "٤ نجوم فأعلى"], ["3", "٣ نجوم فأعلى"]]) {
      expect(dart).toContain(`(${floor}, '${words}'),`);
      expect(site).toContain(`{ value: "${floor}", label: "${words}" },`);
    }
    for (const [name, words] of [["anyTrade", "كل التخصصات"], ["anyPlace", "كل المناطق"], ["anyRating", "أي تقييم"], ["verifiedLabel", "الحسابات الموثّقة فقط"]]) {
      expect(dart).toContain(`static const String ${name} = '${words}';`);
      expect(site).toContain(words);
    }
    expect(dart).toContain("The joined-since window is not one of them: the site leaves it out with the rating");
    expect(dart).toContain("order too («غير متاح مع تصفية التقييم — الترتيب بالتقييم»).");
  });
});

describe("the bar under each order", () => {
  const joinedOff = (h: string) => /<select[^>]*disabled=""[^>]*title="غير متاح مع تصفية التقييم — الترتيب بالتقييم"[^>]*><option value="" selected="">انضم في أي وقت<\/option>/.test(h);
  const joinedOn = (h: string) => /<select(?![^>]*disabled="")[^>]*><option value="" selected="">انضم في أي وقت<\/option>/.test(h);

  it("«الأعلى تقييماً» alone: the trade, the place, the floor and the verified box all on; the joined-since window off, saying why", () => {
    const h = draw({ sort: "rating" });
    expect(h).toContain('<option value="" selected="">كل التخصصات</option>');
    expect(h).toContain('<x-place data-disabled="false">');
    expect(h).toContain('<option value="" selected="">أي تقييم</option>');
    expect(h).toMatch(/<input type="checkbox"(?![^>]*disabled="")[^>]*>/);
    expect(offCount(h)).toBe(1);
    expect(joinedOff(h)).toBe(true);
  });
  it("a rating floor: the same", () => {
    const h = draw({ rating: "4" });
    expect(joinedOff(h)).toBe(true);
    expect(offCount(h)).toBe(1);
  });
  it("the newest first: the joined-since window is offered", () => {
    const h = draw({});
    expect(joinedOn(h)).toBe(true);
    expect(offCount(h)).toBe(0);
  });
});

describe("what the rating order asks of C1", () => {
  it("the trade, the place, «موثق فقط» and the floor ride with sort=rating; the joined-since window does not", () => {
    const pg = read("webapp/src/lib/data/contractorCardsPostgres.ts");
    expect(pg).toContain("const byRating = opts.byRating === true || (opts.minRating ?? null) !== null;");
    expect(pg).toContain("...trade,");
    expect(pg).toContain("...(opts.verifiedOnly === true ? { verified: true } : {}),");
    expect(pg).toContain("...(opts.minRating !== null && opts.minRating !== undefined ? { minRating: opts.minRating } : {}),");
    expect(pg).toContain("...(!byRating && opts.joinedAfter ? { joinedAfter: `${opts.joinedAfter}T00:00:00+03:00` } : {}),");
    expect(pg).toContain('sort: byRating ? "rating" : "newest",');
    const page = read("webapp/src/app/contractors/(board)/page.tsx");
    expect(page).toContain("const joinedAfter = byRating ? null : joinedAfterFrom(joined);");
    expect(page).toContain('sort={byRating && minRating === null ? "rating" : undefined}');
    // The app asks the same of C1 (contractors_api.dart): the rating order with each filter.
    const api = read("mobile-app/lib/data/api/contractors_api.dart");
    expect(api).toMatch(/minRating/);
    expect(api).toMatch(/verified/);
  });
});
