// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// A property card's photo flies to the same photo on the advert's page, and back (V12's `Morph`, worker C13, 19 Nov
// 2026): the card names its cover by its href, the page names its first photo alone by its canonical path, and the two are
// one address on both backends, so the pair forms. Held here: the addresses agree (Postgres by slug and by id, Firebase);
// the real card names its cover and nothing without a photo; the real gallery names its first photo alone, by the address
// it is handed, and nothing without one. The page's call and the island's own drawing are pinned in propertyLive.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return {
    CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
      react.createElement("a", { href, className }, children),
  };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => react.createElement("img", { src, alt, className }) };
});

const PHOTOS = ["https://fixture.firebasestorage.app/a.webp", "https://fixture.firebasestorage.app/b.webp",
  "https://fixture.firebasestorage.app/c.webp", "https://fixture.firebasestorage.app/d.webp", "https://fixture.firebasestorage.app/e.webp"];

afterEach(() => {
  vi.doUnmock("react");
  vi.resetModules();
});

/** React with a ViewTransition that records each one drawn: its props, and its children drawn as they are. */
async function withViewTransition() {
  vi.resetModules();
  const drawn: Array<Record<string, unknown>> = [];
  const Stub = (p: Record<string, unknown> & { children?: unknown }) => (drawn.push(p), p.children);
  vi.doMock("react", async (original) => ({ ...(await original<object>()), ViewTransition: Stub }));
  return { drawn };
}

const card = (over: Record<string, unknown> = {}) => ({
  href: "/properties/villa-riyadh-7h3k", title: "فيلا للبيع", coverImage: PHOTOS[0], propertyType: "villa", offerType: "sale",
  offerGroup: "sale", dealStatus: "available", city: "الرياض", district: null, price: 2500000, rooms: null, bedrooms: null,
  bathrooms: null, floors: null, area: null, adLicenseNumber: null, ...over,
});

describe("a property's two ends carry one address", () => {
  it("a card links where its page says it lives: Postgres by slug and by id, and Firebase", async () => {
    const { cardFromCore, cardFromProperty } = await import("@/lib/models/propertyCard");
    const { detailFromCore, detailFromProperty } = await import("@/lib/models/propertyDetail");
    const { propertyFromJson } = await import("@/lib/models/property");
    const place = { city: "الرياض", district: null };
    for (const slug of ["فيلا-للبيع-الرياض-7h3k", null]) {
      const row = {
        id: "01890a5d-ac96-774b-bcce-b302099a9001", slug, title: "فيلا", description: "", propertyType: "villa", offerType: "sale",
        offerGroup: "sale", area: 400, price: 1, dealStatus: "available", specs: {}, images: PHOTOS, coverImage: PHOTOS[0],
        postedAt: "2026-11-18T09:00:00Z", adLicenseNumber: "", adLicenseExpiry: null,
      };
      const href = cardFromCore(row as never, place).href;
      expect(href, String(slug)).toBe(detailFromCore(row as never, place, null).canonicalPath);
      expect(href, String(slug)).toBe(`/properties/${encodeURIComponent(slug ?? row.id)}`);
    }
    const p = propertyFromJson({ title: "فيلا", images: PHOTOS, city: "الرياض", propertyType: "villa", offerType: "sale" }, "Fs Doc/ع 1");
    expect(cardFromProperty(p).href).toBe(detailFromProperty(p).canonicalPath);
  });
});

describe("the photo is named on both ends, and nothing else is", () => {
  it("the card names its cover by its href, and nothing when it has no photo", async () => {
    const { drawn } = await withViewTransition();
    const { morphName } = await import("@/components/motion/Morph");
    const { PropertyCard } = await import("@/components/PropertyCard");
    const html = renderToStaticMarkup(h("ul", null, h(PropertyCard, { property: card() as never })));
    expect(drawn.map((p) => p.name)).toEqual([morphName("/properties/villa-riyadh-7h3k")]);
    expect(drawn.map((p) => [p.share, p.default])).toEqual([["morph", "none"]]);
    // The named thing is the photo itself, nothing around it.
    expect(renderToStaticMarkup(drawn[0].children as never)).toMatch(/^(<link [^>]*>)*<img [^>]*src="https:\/\/fixture\.firebasestorage\.app\/a\.webp"/);
    expect(html).toContain('src="https://fixture.firebasestorage.app/a.webp"');
    // A card with no photo names nothing: its drawn stand-in is not the page's photo.
    drawn.length = 0;
    renderToStaticMarkup(h("ul", null, h(PropertyCard, { property: card({ coverImage: null }) as never })));
    expect(drawn).toEqual([]);
  });

  it("the gallery names its first photo alone, by the address it is handed; without one, nothing", async () => {
    const { drawn } = await withViewTransition();
    const { morphName } = await import("@/components/motion/Morph");
    const { drawGallery } = await import("@/components/properties/PropertyLiveParts");
    for (const n of [1, 2, 4, 5]) {
      drawn.length = 0;
      const html = renderToStaticMarkup(h("div", null, drawGallery(PHOTOS.slice(0, n), "فيلا", "/properties/villa-riyadh-7h3k")));
      expect(drawn.map((p) => p.name), `${n} photos`).toEqual([morphName("/properties/villa-riyadh-7h3k")]);
      expect(renderToStaticMarkup(drawn[0].children as never), `${n} photos`).toMatch(/^(<link [^>]*>)*<img [^>]*src="https:\/\/fixture\.firebasestorage\.app\/a\.webp"/);
      // CONTROL: every photo is drawn, the others unnamed.
      expect(PHOTOS.slice(0, n).every((src) => html.includes(`src="${src}"`)), `${n} photos`).toBe(true);
    }
    drawn.length = 0;
    const plain = renderToStaticMarkup(h("div", null, drawGallery(PHOTOS, "فيلا")));
    expect(drawn).toEqual([]);
    expect(PHOTOS.every((src) => plain.includes(`src="${src}"`))).toBe(true);
    // And the card's address and the page's name the same photo.
    expect(morphName(card().href)).toBe(morphName(encodeURI(card().href)));
  });

  it("without React's ViewTransition (this React) the gallery is drawn exactly as without an address", async () => {
    const { drawGallery } = await import("@/components/properties/PropertyLiveParts");
    const draw = (address?: string) => renderToStaticMarkup(h("div", null, drawGallery(PHOTOS, "فيلا", address)));
    expect(draw("/properties/villa-riyadh-7h3k")).toBe(draw());
  });
});
