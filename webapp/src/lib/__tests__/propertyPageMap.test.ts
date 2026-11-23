// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The advert's page draws its saved-location map (property_page.dart's `_mapPreview()`, which the app's page calls under the
// location row): a pinned advert inside the Kingdom, with a token, draws one `SavedLocationMap` in the «الموقع» section, a
// «مطلوب» advert as the district it looks in, and the maps link is the advertiser's published one, else the one built from the pin
// (`pinMapsUrl`, the one builder). The Opus review of the integrated maps head (23 Nov 2026, L-R5) found that `{false && pinShown && (`
// passed every test: no test held that the page draws it at all. The page is called with its loader stood in, and the tree it
// returns is walked unrendered.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown, configured: true }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
vi.mock("@/lib/maps", async (orig) => ({ ...(await orig<object>()), mapsConfigured: () => state.configured }));

import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import { detailFromCore } from "@/lib/models/propertyDetail";
import { pinMapsUrl } from "@/lib/models/savedLocation";

const ROOT = join(__dirname, "..", "..", "..", "..");
const PAGE = readFileSync(join(__dirname, "..", "..", "app/properties/[id]/page.tsx"), "utf8");
const APP_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_page.dart"), "utf8");
const APP_PICKER = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/location_picker.dart"), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  for (const v of Object.values(el.props)) all(v, pick, out);
  return out;
}

const PIN = { lat: 24.8075, lng: 46.6355 };

/** The page of a villa for sale (or what `over` says), as its tree. */
async function pageOf(over: Record<string, unknown> = {}) {
  state.found = {
    kind: "page", similar: [],
    view: detailFromCore({
      id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-riyadh-7h3k9q", title: "فيلا", description: "",
      propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "owner", cityId: 1, regionId: 1, districtId: null,
      districtRaw: "", nationalAddress: "", locationUrl: "", lat: PIN.lat, lng: PIN.lng, area: 400, price: 2500000,
      priceNegotiable: false, dealStatus: null, adLicenseNumber: "", adLicenseExpiry: "", falLicenseNumber: "",
      extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {}, images: [], postedAt: "2026-03-04T09:00:00.000Z",
      advertiserName: "", views: 0,
      ...over,
    } as never, { city: "الرياض", district: null }, null),
  };
  const page = (await import("@/app/properties/[id]/page")).default;
  return page({ params: Promise.resolve({ id: "villa-riyadh-7h3k9q" }) } as never);
}
const maps = (tree: unknown) => all(tree, (el) => el.type === SavedLocationMap);
/** The page's own «افتح في الخرائط» link, beside the title. */
const openInMaps = (tree: unknown) => all(tree, (el) => el.type === "a" && el.props.children === "افتح في الخرائط").map((el) => el.props.href);

beforeEach(() => {
  state.found = null;
  state.configured = true;
});

describe("the advert's page draws its saved-location map", () => {
  it("a pinned advert, with a token: ONE map, in «الموقع», with the pin, the link built from it, no title, a street's zoom", async () => {
    const tree = await pageOf();
    const drawn = maps(tree);
    expect(drawn, "the page's saved-location map").toHaveLength(1);
    expect(drawn[0].props).toMatchObject({ lat: PIN.lat, lng: PIN.lng, mapsUrl: pinMapsUrl(PIN.lat, PIN.lng), title: null, zoom: 16 });
    const [section] = all(tree, (el) => el.props.title === "الموقع");
    expect(section, "«الموقع»").toBeDefined();
    expect(maps(section), "the map stands in its section").toHaveLength(1);
  });

  it("a «مطلوب» advert draws it too, as the district it looks in: «الموقع المطلوب» at 13", async () => {
    const wanted = maps(await pageOf({ offerType: "wantedBuy", offerGroup: "wanted" }));
    expect(wanted).toHaveLength(1);
    expect(wanted[0].props).toMatchObject({ title: "الموقع المطلوب", zoom: 13 });
  });

  it("no pin, no map, and no «الموقع» section; a pin outside the Kingdom is no pin", async () => {
    for (const over of [{ lat: null, lng: null }, { lat: 24.8, lng: null }, { lat: 30.0444, lng: 31.2357 }]) {
      const tree = await pageOf(over);
      expect(maps(tree), JSON.stringify(over)).toHaveLength(0);
      expect(all(tree, (el) => el.props.title === "الموقع"), JSON.stringify(over)).toHaveLength(0);
    }
  });

  it("with no token the page is what it was: no map, and the «افتح في الخرائط» link, which needs no token, still stands", async () => {
    state.configured = false;
    const tree = await pageOf();
    expect(maps(tree)).toHaveLength(0);
    expect(openInMaps(tree)).toEqual([pinMapsUrl(PIN.lat, PIN.lng)]);
  });
});

describe("L6: one maps-link builder, the advertiser's published link first (the app's propertyMapsUrl)", () => {
  it("a published link on a maps host is the page's link, for the picture and for «افتح في الخرائط»", async () => {
    const tree = await pageOf({ locationUrl: "https://maps.app.goo.gl/abc123" });
    expect(maps(tree)[0].props.mapsUrl).toBe("https://maps.app.goo.gl/abc123");
    expect(openInMaps(tree)).toEqual(["https://maps.app.goo.gl/abc123"]);
  });

  it("a link that is not on a maps host (or not https) is not trusted: the pin's link stands", async () => {
    for (const locationUrl of ["javascript:alert(1)", "https://evil.example/maps", "http://maps.google.com/?q=1,2", "not a link"]) {
      const tree = await pageOf({ locationUrl });
      expect(maps(tree)[0].props.mapsUrl, locationUrl).toBe(pinMapsUrl(PIN.lat, PIN.lng));
      expect(openInMaps(tree), locationUrl).toEqual([pinMapsUrl(PIN.lat, PIN.lng)]);
    }
  });

  it("no pin and no link: no «افتح في الخرائط»", async () => {
    expect(openInMaps(await pageOf({ lat: null, lng: null }))).toEqual([]);
  });

  it("the page imports the builder and has none of its own", () => {
    expect(PAGE).toContain('import { pinMapsUrl, savedLocationOf } from "@/lib/models/savedLocation";');
    expect(PAGE).toContain("pinMapsUrl(p.lat, p.lng)");
    expect(PAGE).not.toContain("mapsHrefOf");
    expect(PAGE).not.toContain("google.com/maps");
  });

  it("the builder is the app's: pinned to the Dart's own line", () => {
    expect(APP_PICKER).toContain("return 'https://www.google.com/maps/search/?api=1&query=$lat%2C$lng';");
    expect(pinMapsUrl(24.8075, 46.6355)).toBe("https://www.google.com/maps/search/?api=1&query=24.8075%2C46.6355");
  });
});

describe("L-R5: the lines that make the page draw it, the site's and the app's", () => {
  it("the site: the guard is the token and a pin inside the Kingdom, and the section stands on it", () => {
    expect(PAGE).toContain("const pinShown = mapsConfigured() && insideKingdom(p.lat, p.lng);");
    expect(PAGE).toContain("{pinShown && (");
    expect(PAGE).not.toContain("{false && pinShown");
    // The section is the one component, handed the page's own link and the offer's words.
    expect(PAGE).toMatch(/\{pinShown && \(\s*<DetailSection title="الموقع">\s*\{\/\*[\s\S]*?\*\/\}\s*<SavedLocationMap/);
  });

  it("the app: the page calls `_mapPreview()` under the location row, and that method is the one `SavedLocationMap`", () => {
    expect(APP_PAGE).toContain("                _locationRow(),\n                _mapPreview(),\n");
    expect(APP_PAGE).toContain("  Widget _mapPreview() {");
    expect(APP_PAGE).toContain("    return SavedLocationMap(");
    expect(APP_PAGE).toContain("      mapsUrl: propertyMapsUrl(locationUrl: property.locationUrl, lat: property.lat, lng: property.lng),");
  });
});
