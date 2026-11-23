// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The moderators' property queue (admin/properties, PropertyQueueApi), as it looks (worker C13's look pass, 19 Nov 2026):
// each card rises in after the one before it, capped so a long queue does not wait; and an empty queue is the app's empty
// state — its fact-check mark over the sentence (property_queue_api_page.dart's PropertiesEmptyState) — on V's EmptyState
// plate, not one grey line in an empty page.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }), usePathname: () => "/admin/properties" }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});

import { PropertyQueueApi } from "@/components/admin/PropertyQueueApi";
import { PROPERTY_QUEUE_COPY as COPY, type PropertyRowApi } from "@/lib/models/propertyQueueApi";

const ROOT = join(__dirname, "..", "..", "..", "..");
const DART = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_queue_api_page.dart"), "utf8");

const row = (i: number): PropertyRowApi => ({
  id: `01890a5d-ac96-774b-bcce-b302099d00${String(i).padStart(2, "0")}`, title: `فيلا ${i}`, description: "", photos: [],
  typeLabel: "فيلا", offerLabel: "للبيع", city: "الرياض", district: null, price: "1,800,000", meta: "", advertiser: "مكتب",
  contactPhone: null, pin: null, licence: null, fal: null, falVerified: false, dispute: null, checks: [],
});
const draw = (rows: PropertyRowApi[]) => renderToStaticMarkup(h(PropertyQueueApi, { initial: rows }));

describe("the moderators' property queue, as it looks", () => {
  it("each card rises in after the one before it, the stagger capped at the ninth", () => {
    const html = draw(Array.from({ length: 11 }, (_, i) => row(i)));
    const cards = [...html.matchAll(/<li class="rise-in card p-6" style="--i:(\d+)">/g)].map((m) => Number(m[1]));
    expect(cards).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8]);
  });

  it("an empty queue: the sentence on the EmptyState plate, under a drawn mark, as the app's empty state has its icon", () => {
    const html = draw([]);
    const plate = html.slice(html.indexOf("data-queue-empty"));
    expect(plate).toMatch(/^data-queue-empty="true"><div class="in-view-scale [^"]*rounded-panel/);
    expect(plate).toContain(`<p class="mt-5 text-h3 font-bold">${COPY.empty}</p>`);
    expect(plate.indexOf("<svg")).toBeGreaterThan(-1);
    expect(plate.indexOf("<svg")).toBeLessThan(plate.indexOf(COPY.empty));
    // No bare grey line left beside it.
    expect(html).not.toContain('class="mt-10 text-center text-ink-faint"');
    // The app's: an icon over the same sentence.
    expect(DART).toContain(`const PropertiesEmptyState(\n                                  icon: Icons.fact_check_outlined, message: '${COPY.empty}')`);
  });

  it("a row with a pin draws its saved location (the picture of it, opening the map) and one without draws none; a «مطلوب» is titled «الموقع المطلوب»", () => {
    const pinned = (i: number, over: Partial<NonNullable<PropertyRowApi["pin"]>> = {}): PropertyRowApi => ({
      ...row(i), pin: { lat: 24.8075, lng: 46.6355, title: null, zoom: 16, mapsUrl: "https://www.google.com/maps/search/?api=1&query=24.8075%2C46.6355", ...over },
    });
    const html = draw([pinned(0), row(1), pinned(2, { title: "الموقع المطلوب", zoom: 13 })]);
    expect(html.match(/data-saved-location(?!-title)/g)).toHaveLength(2);
    expect(html).toContain("/46.6355,24.8075,16,0/");
    expect(html).toContain("/46.6355,24.8075,13,0/");
    expect(html.match(/data-saved-location-title/g)).toHaveLength(1);
    expect(html).toContain("الموقع المطلوب");
    // The picture is lazy and opens the map on a press; the first paint carries no Mapbox GL and no map container.
    expect(html).toContain('loading="lazy"');
    expect(html).not.toContain("canvas");
    expect(draw([row(1)])).not.toContain("data-saved-location");
    // The app's queue opens the advert's page for a tap, whose saved-location map is what a moderator sees there.
    expect(DART).toContain("openPropertyPage(context, ");
  });
});
