// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The moderators' property queue draws the saved-location map on its HISTORY rows too (the Opus review of the maps batch, L5, 23
// Nov 2026): the app's history row opens the advert's page, which draws the map (a rejected advert's included), and the site's
// history rows drew none. The queue's own rows already draw it (propertyQueueApi.test.ts); a history row carries the same pin,
// from the same core row (G13's, `propertyHistory` selects the row `propertyQueue` does, lat and lng with it).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// A token, so the map draws (the picture's address is built inside lib/maps.ts, which a mock of `mapsConfigured` would not reach).
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});
// The takedown is a client component with its own reads; this draws rows, and a published row's hide is a stub.
vi.mock("@/components/ModeratorTakedown", () => ({ ModeratorTakedown: function Takedown() { return null; } }));
// The data layer, with the database stood in: what core's history returns for a property, and the visitor it is read as.
const core = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/account", () => ({ asVisitor: async (fn: (tx: unknown) => Promise<unknown>) => ({ value: await fn("tx") }) }));
vi.mock("../../../../backend/core/src/property-write.ts", () => ({
  propertyHistory: async () => ({ items: core.items, nextCursor: null }),
}));

import { QueueHistory } from "@/components/admin/QueueHistory";
import { queueHistoryPostgres } from "@/lib/data/queueHistoryPostgres";
import { historyRow, type HistoryRow } from "@/lib/models/queueHistory";
import { pinMapsUrl } from "@/lib/models/savedLocation";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const SITE = (p: string) => readFileSync(join(__dirname, "..", "..", p), "utf8");

const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const PIN = { lat: 24.8075, lng: 46.6355 };
const MAPS = pinMapsUrl(PIN.lat, PIN.lng);
const rejected = (over: Record<string, unknown> = {}) => ({ id: ID, status: "rejected", reviewNote: "الصور غير واضحة", title: "فيلا", ...PIN, offerGroup: "sale", ...over });
const draw = (rows: HistoryRow[], kind: "property" | "listing" = "property") =>
  renderToStaticMarkup(createElement(QueueHistory, { kind, tab: "all", rows, next: null, paged: false }));

describe("a history row carries the advert's pin, as the queue's row does", () => {
  it("a pinned property: the pin, the link built from it, no title and a street's zoom", () => {
    expect(historyRow("property", rejected()).pin).toEqual({ ...PIN, title: null, zoom: 16, mapsUrl: MAPS });
  });

  it("a «مطلوب» is the district it looks in: «الموقع المطلوب» at 13", () => {
    expect(historyRow("property", rejected({ offerGroup: "wanted" })).pin).toEqual({ ...PIN, title: "الموقع المطلوب", zoom: 13, mapsUrl: MAPS });
  });

  it("no pin, half of one, or an offer the site does not know: no pin, or the street's", () => {
    for (const none of [{ lat: null, lng: null }, { lat: 24.8, lng: null }, { lat: undefined, lng: undefined }]) {
      expect(historyRow("property", rejected(none)).pin, JSON.stringify(none)).toBeNull();
    }
    expect(historyRow("property", rejected({ offerGroup: undefined })).pin).toMatchObject({ title: null, zoom: 16 });
  });

  it("only a property's row: another queue's carries none, whatever its core row held", () => {
    for (const kind of ["listing", "ad", "request"] as const) expect(historyRow(kind, rejected()).pin, kind).toBeNull();
  });

  it("END TO END: core's history row, read as the moderator, comes out with its pin", async () => {
    core.items = [rejected({ status: "approved", reviewNote: "" }), rejected({ id: "second", lat: null, lng: null })];
    const page = await queueHistoryPostgres("property", "all", null);
    expect(page?.rows.map((r) => r.pin)).toEqual([{ ...PIN, title: null, zoom: 16, mapsUrl: MAPS }, null]);
  });
});

describe("the history list draws it", () => {
  it("a rejected row (it has no public page to open) draws the picture of its pin, as the map's link, with the chip", () => {
    const html = draw([historyRow("property", rejected())]);
    expect(html).toContain("data-saved-location");
    expect(html).toContain(`href="${MAPS.replaceAll("&", "&amp;")}"`);
    expect(html).toContain("/46.6355,24.8075,16,0/");
    expect(html).toContain("عرض الخريطة");
    expect(html).toContain('alt="موقع فيلا على الخريطة"');
  });

  it("a published row draws it beside its «عرض» link and its hide", () => {
    const html = draw([historyRow("property", rejected({ status: "approved", reviewNote: "", dealStatus: "available", licenceLapsed: false }))]);
    expect(html).toContain("data-saved-location");
    expect(html).toContain(`href="/properties/${ID}"`);
    expect(html).toContain(">عرض</a>");
  });

  it("a «مطلوب» row draws its title on the picture", () => {
    const html = draw([historyRow("property", rejected({ offerGroup: "wanted" }))]);
    expect(html).toContain("data-saved-location-title");
    expect(html).toContain("الموقع المطلوب");
    expect(html).toContain("/46.6355,24.8075,13,0/");
  });

  it("a row with no pin, and another queue's row, draw no map", () => {
    expect(draw([historyRow("property", rejected({ lat: null, lng: null }))])).not.toContain("data-saved-location");
    expect(draw([historyRow("listing", rejected())], "listing")).not.toContain("data-saved-location");
  });

  it("one map per pinned row", () => {
    const html = draw([historyRow("property", rejected()), historyRow("property", rejected({ id: "b" })), historyRow("property", rejected({ id: "c", lat: null, lng: null }))]);
    expect(html.match(/data-saved-location(?![-\w])/g)).toHaveLength(2);
  });
});

describe("the lines that hold it, the site's and the app's", () => {
  it("the site: the list draws the one component from the row's own pin, and the row's pin comes from the one builder", () => {
    const list = SITE("components/admin/QueueHistory.tsx");
    expect(list).toContain('import { SavedLocationMap } from "@/components/map/SavedLocationMap";');
    expect(list).toContain("{r.pin && (");
    expect(list).toContain("lat={r.pin.lat}");
    expect(list).toContain("mapsUrl={r.pin.mapsUrl}");
    expect(SITE("lib/models/queueHistory.ts")).toContain('pin: kind === "property" ? savedPinOf(r.lat, r.lng, r.offerGroup) : null,');
    expect(SITE("lib/models/propertyQueueApi.ts")).toContain("pin: savedPinOf(p.lat, p.lng, group),");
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
