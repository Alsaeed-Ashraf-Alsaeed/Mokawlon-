// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A city's property page lists its cards as the board does: each PropertyCard is its own <li class="rise-in">, so the
// page holds them in a <ul> (in a <div> each drew its list marker beside the card: the 1440 and 390 shots, 19 Nov 2026),
// and passes each its place so they rise in one after another rather than all at once.
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return { AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
    react.createElement("a", { href, className }, children) };
});
vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return { CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) =>
    react.createElement("a", { href, className }, children) };
});
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
vi.mock("@/lib/data/propertyPlaces", () => ({
  MIN_FOR_PAGE: 3,
  placeCount: async (city: string) => ({ city, count: 42, byOffer: { sale: 30, rent: 10, wanted: 2, other: 0 } }),
}));
vi.mock("@/lib/data/propertyCards", async () => {
  const { FIXTURES, fixtureProperty } = await import("./property-card-oracle");
  const { cardFromProperty } = await import("@/lib/models/propertyCard");
  return { listPropertyCards: async () => ({ cards: FIXTURES.slice(0, 4).map((f) => cardFromProperty(fixtureProperty(f))), nextCursor: null }) };
});

import CityPage from "@/app/properties/city/[city]/page";

const draw = async () => renderToStaticMarkup(
  (await CityPage({ params: Promise.resolve({ city: "الرياض" }), searchParams: Promise.resolve({}) } as never)) as never,
);

describe("a city's property page", () => {
  it("holds its cards in a list, each card its own item, staggered from the first", async () => {
    const html = await draw();
    const list = /<ul class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">([\s\S]*?)<\/ul>/.exec(html);
    expect(list).not.toBeNull();
    const items = [...list![1].matchAll(/<li class="rise-in" style="--i:(\d+)">/g)].map((m) => Number(m[1]));
    expect(items).toEqual([0, 1, 2, 3]);
    // No card stands outside a list.
    expect(html.match(/<li class="rise-in"/g)).toHaveLength(4);
    expect(html).not.toMatch(/<div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"><li/);
  });

  it("its four offer tabs answer a 44px finger on a phone, the label centred in them (V14's audit, 20 Nov 2026: 34px)", async () => {
    const nav = /<nav aria-label="نوع العرض"[^>]*>([\s\S]*?)<\/nav>/.exec(await draw());
    const tabs = [...(nav?.[1] ?? "").matchAll(/<a href="[^"]*" class="([^"]*)"/g)].map((m) => m[1].split(/\s+/));
    expect(tabs).toHaveLength(4);
    for (const cls of tabs) for (const c of ["max-sm:min-h-11", "inline-flex", "items-center"]) expect(cls, c).toContain(c);
  });
});
