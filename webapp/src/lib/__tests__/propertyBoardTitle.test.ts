// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The property board's heading names what is on the board, as its tab's own title does: «عقارات للبيع في السعودية»,
// never «للبيع في السعودية» (the offer's label with no noun, V6/V8, 19 Nov 2026). The heading the visitor reads and the
// title a search engine shows are one sentence per offer, so the test holds the drawn <h1> to `generateMetadata`.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/properties",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/navProgress", () => ({ beginNav: () => {}, endNav: () => {} }));
vi.mock("@/lib/data/propertyCards", () => ({ listPropertyCards: async () => ({ cards: [], nextCursor: null }) }));
vi.mock("@/lib/data/propertyPlaces", () => ({ MIN_FOR_PAGE: 3, propertyPlaceIndex: async () => ({ cities: [] }) }));

import PropertiesPage, { generateMetadata } from "@/app/properties/(board)/page";
import { OFFER_GROUP_LABEL } from "@/lib/generated/propertySchema";
import { OFFER_GROUPS } from "@/lib/models/boardFilters";

const h1 = (html: string) => (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();

describe("the property board's heading is its offer's title", () => {
  for (const offer of OFFER_GROUPS) {
    it(`?offer=${offer}: the <h1> is the page's title, a noun and its offer`, async () => {
      const searchParams = Promise.resolve({ offer });
      const meta = await generateMetadata({ searchParams });
      const html = renderToStaticMarkup(await PropertiesPage({ searchParams }));
      expect(h1(html)).toBe(meta.title);
      expect(h1(html)).not.toBe(`${OFFER_GROUP_LABEL[offer]} في السعودية`);
    });
  }

  it("the four headings are the four searches the tabs name", async () => {
    const titles = await Promise.all(
      OFFER_GROUPS.map(async (offer) => h1(renderToStaticMarkup(await PropertiesPage({ searchParams: Promise.resolve({ offer }) })))),
    );
    expect(titles).toEqual([
      "عقارات للبيع في السعودية",
      "عقارات للإيجار في السعودية",
      "مطلوب عقارات — طلبات شراء وإيجار",
      "عروض عقارية أخرى",
    ]);
  });
});
