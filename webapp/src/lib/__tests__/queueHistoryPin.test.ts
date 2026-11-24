// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderators' property queue shows where an advert is on the advert a history tile opens (the Opus review of the maps batch, L5, 23
// Nov 2026; round 18, batch T). The app's history row opens the advert's page, which draws the saved-location map (a rejected advert's
// included), and its list tile draws no map. Before round 18 the site's compact row drew the picture of the pin itself; the row is the
// queue's own tile now (the board's card, which has no map, as the app's has none), and the map is in the advert's view, from the same
// core row (G13's: `propertyHistory` selects the row `propertyQueue` does, lat and lng with it).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// A token, so the map draws (the picture's address is built inside lib/maps.ts, which a mock of `mapsConfigured` would not reach).
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});
// The takedown and the reads-again island are client components with their own reads; this draws, and they are stubs.
vi.mock("@/components/ModeratorTakedown", () => ({ ModeratorTakedown: function Takedown() { return null; } }));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function Island() { return null; } }));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt }: { src: string; alt: string }) => react.createElement("img", { src, alt }) };
});
vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return { CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
// The data layer, with the database stood in: what core's history returns for a property, and the visitor it is read as.
const core = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({ asVisitor: async (fn: (tx: unknown) => Promise<unknown>) => ({ value: await fn("tx") }) }));
vi.mock("../../../../backend/core/src/property-write.ts", () => ({
  propertyHistory: async () => ({ items: core.items, nextCursor: null }),
}));
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => ({ cardPlaceNames: async () => ({ city: "الرياض", district: "النرجس" }) }),
}));
vi.mock("@/lib/data/tradeCatalogue", () => ({ trades: () => ({ tradeNames: async () => [] }) }));

import { QueueAdvertView } from "@/components/admin/QueueAdvertView";
import { QueueHistory } from "@/components/admin/QueueHistory";
import { queueHistoryPostgres } from "@/lib/data/queueHistoryPostgres";
import { advertSheet, historyRow } from "@/lib/models/queueHistory";
import { pinMapsUrl } from "@/lib/models/savedLocation";
import { NAMES, PID, queuedListing, queuedProperty } from "./queueRows";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const SITE = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

const PIN = { lat: 24.8075, lng: 46.6355 };
const MAPS = pinMapsUrl(PIN.lat, PIN.lng);
const rejected = (over: Parameters<typeof queuedProperty>[0] = {}) => queuedProperty({ status: "rejected", reviewNote: "الصور غير واضحة", ...PIN, ...over });
const view = (r = rejected()) => renderToStaticMarkup(createElement(QueueAdvertView, { kind: "property", sheet: advertSheet("property", r, NAMES), back: "/admin/properties?tab=all" }));
const list = (kind: "property" | "listing", rows: ReturnType<typeof historyRow>[]) =>
  renderToStaticMarkup(createElement(QueueHistory, { kind, tab: "all", rows, next: null, paged: false }));

describe("the advert's sheet carries the advert's pin, as the queue's row does", () => {
  const pinOf = (r: ReturnType<typeof rejected>) => {
    const body = advertSheet("property", r, NAMES).body;
    return body.kind === "property" ? body.row.pin : "not a property";
  };
  it("a pinned property: the pin, the link built from it, no title and a street's zoom", () => {
    expect(pinOf(rejected())).toEqual({ ...PIN, title: null, zoom: 16, mapsUrl: MAPS });
  });

  it("a «مطلوب» is the district it looks in: «الموقع المطلوب» at 13", () => {
    expect(pinOf(rejected({ offerGroup: "wanted" }))).toEqual({ ...PIN, title: "الموقع المطلوب", zoom: 13, mapsUrl: MAPS });
  });

  it("no pin, or half of one: no pin", () => {
    for (const none of [{ lat: null, lng: null }, { lat: 24.8, lng: null }]) expect(pinOf(rejected(none)), JSON.stringify(none)).toBeNull();
  });

  it("END TO END: core's history row, read as the moderator and asked to open, comes out with its pin on the sheet and none on the tile", async () => {
    core.items = [rejected({ status: "approved", reviewNote: "" }), rejected({ id: "second", lat: null, lng: null })];
    const page = await queueHistoryPostgres("property", "all", null, PID);
    expect(page?.sheet?.body).toMatchObject({ kind: "property", row: { pin: { ...PIN, title: null, zoom: 16, mapsUrl: MAPS } } });
    expect(JSON.stringify(page?.rows.map((r) => r.tile))).not.toContain(MAPS);
    // Not asked to open: no sheet, and the same one read.
    expect((await queueHistoryPostgres("property", "all", null))?.sheet).toBeNull();
  });
});

describe("the advert's view draws it", () => {
  it("a rejected advert (it has no public page to open) draws the picture of its pin, as the map's link, with the chip", () => {
    const html = view();
    expect(html).toContain("data-saved-location");
    expect(html).toContain(`href="${MAPS.replaceAll("&", "&amp;")}"`);
    expect(html).toContain("/46.6355,24.8075,16,0/");
    expect(html).toContain("عرض الخريطة");
    expect(html).toContain('alt="موقع فيلا واسعة في حي النرجس على الخريطة"');
  });

  it("a «مطلوب» draws its title on the picture", () => {
    const html = view(rejected({ offerGroup: "wanted" }));
    expect(html).toContain("data-saved-location-title");
    expect(html).toContain("الموقع المطلوب");
    expect(html).toContain("/46.6355,24.8075,13,0/");
  });

  it("an advert with no pin draws no map", () => {
    expect(view(rejected({ lat: null, lng: null }))).not.toContain("data-saved-location");
  });

  it("the LIST draws no map: its tiles are the board's cards, as the app's list tiles are", () => {
    const html = list("property", [historyRow("property", rejected(), NAMES), historyRow("property", rejected({ id: "b" }), NAMES)]);
    expect(html).not.toContain("data-saved-location");
    expect(list("listing", [historyRow("listing", queuedListing(), NAMES)])).not.toContain("data-saved-location");
  });
});

describe("the lines that hold it, the site's and the app's", () => {
  it("the site: the view draws the one component from the sheet's own pin, and the pin comes from the one builder", () => {
    const sheet = SITE("components/admin/QueueAdvertView.tsx");
    expect(sheet).toContain('import { SavedLocationMap } from "@/components/map/SavedLocationMap";');
    expect(sheet).toContain("{p.pin && (");
    expect(sheet).toContain("lat={p.pin.lat} lng={p.pin.lng} mapsUrl={p.pin.mapsUrl}");
    expect(SITE("lib/models/propertyQueueApi.ts")).toContain("pin: savedPinOf(p.lat, p.lng, group),");
    expect(SITE("components/admin/QueueHistory.tsx")).not.toContain("SavedLocationMap");
  });

  it("the app: a history row opens the advert's page (which draws the map), the same page the queue's row opens", () => {
    const page = APP("ui/pages/property_queue_api_page.dart");
    expect(page).toContain("PropertyListTile(property: p, onTap: () => openPropertyPage(context, p), trailing: footer),");
    expect(page).toContain("open: (Property p) => openPropertyPage(context, p),");
    expect(page).toContain("read: (QueueTab tab, String? cursor) => _queue.byTab(tab, cursor: cursor),");
    expect(page).toContain("Widget _history() => QueueHistoryList<Property>(");
    expect(APP("ui/pages/property_page.dart")).toContain("                _mapPreview(),\n");
  });
});
