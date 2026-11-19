// منصة مقاولون — what a viewer reads of an advert's licences (the owner, 12 and 13 Nov 2026: «any licence don't show the
// number just show a badge as nafath licensed fal licensed and so on»; 18 Nov 2026: the ad licence's number IS shown, as
// REGA says). The words are held to the Dart (property_card.dart, property_schema.dart), the rules to the app's page
// (property_page.dart's disclosure strip), and the page itself is called with its loader stood in and walked: every string
// it carries, in a prop or as text.
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));

import {
  EXTRA_LICENCE_BADGE, extraLicenceBadge, FAL_LICENSED, LICENCE_SPEC_BADGES, LICENSED, licenceNumberGiven, VERIFIED_AD,
} from "@/lib/models/licenceBadges";
import { adLicenceLive, detailFromCore, licenceBadgesOf, licenceSpecsOf } from "@/lib/models/propertyDetail";
import type { PropertyDetail } from "../../../../backend/core/src/property-detail.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");

describe("the words are the app's", () => {
  const card = dart("ui/widgets/properties/property_card.dart");
  const schema = dart("data/properties/property_schema.dart");

  it("«إعلان موثّق», «مرخّص من فال», «مرخّص»", () => {
    expect(card).toContain(`const String kVerifiedAd = '${VERIFIED_AD}';`);
    expect(card).toContain(`const String kFalLicensed = '${FAL_LICENSED}';`);
    expect(card).toContain(`const String kLicensed = '${LICENSED}';`);
  });

  it("each extra licence's issuer, as extraLicenceBadge names it", () => {
    const getter = schema.slice(schema.indexOf("String? get extraLicenceBadge"));
    const body = getter.slice(0, getter.indexOf("default:"));
    const cases = [...body.matchAll(/case PropertyOfferType\.(\w+):\s*return '([^']+)';/g)].map((m) => [m[1], m[2]]);
    expect(cases.length).toBeGreaterThan(0);
    expect(Object.entries(EXTRA_LICENCE_BADGE)).toEqual(cases);
  });

  it("kLicenceSpecBadges, every entry, in the Dart's order", () => {
    const map = schema.slice(schema.indexOf("const Map<String, String> kLicenceSpecBadges"));
    const body = map.slice(0, map.indexOf("};"));
    const entries = [...body.matchAll(/'(\w+)': '([^']+)'/g)].map((m) => [m[1], m[2]]);
    expect(entries).toHaveLength(7);
    expect(Object.entries(LICENCE_SPEC_BADGES)).toEqual(entries);
  });
});

describe("the rules", () => {
  it("a licence answer holds a number when it has a digit, Western or Arabic-Indic, or is a number other than 0", () => {
    for (const yes of ["12345", "١٢٣٤٥", "۱۲۳", "رخصة 7", 5]) expect(licenceNumberGiven(yes), String(yes)).toBe(true);
    for (const no of ["لا يوجد", "قيد الإصدار", "", 0, null, undefined, true]) expect(licenceNumberGiven(no), String(no)).toBe(false);
  });

  it("an offer naming no issuer reads «مرخّص»; a prototype key is no offer", () => {
    expect(extraLicenceBadge("dailyRent")).toBe("مرخّص من وزارة السياحة");
    expect(extraLicenceBadge("sale")).toBe(LICENSED);
    expect(extraLicenceBadge("constructor")).toBe(LICENSED);
    expect(extraLicenceBadge(null)).toBe(LICENSED);
  });

  it("the ad licence is live until the start of its day in Riyadh; none, or a wanted ad, is not live", () => {
    const day = Date.parse("2027-01-01T00:00:00+03:00");
    expect(adLicenceLive({ offerGroup: "sale", adLicenseExpiry: "2027-01-01" }, day - 1)).toBe(true);
    expect(adLicenceLive({ offerGroup: "sale", adLicenseExpiry: "2027-01-01" }, day)).toBe(false);
    expect(adLicenceLive({ offerGroup: "sale", adLicenseExpiry: "" }, day - 1)).toBe(false);
    expect(adLicenceLive({ offerGroup: "wanted", adLicenseExpiry: "2027-01-01" }, day - 1)).toBe(false);
  });

  it("a licence answered with a number leaves the specs and reads as its badge; one answered with none stays", () => {
    expect(licenceSpecsOf("villa", "sale", { buildingPermit: "١٢٣٤٥", bathrooms: 4 }))
      .toEqual({ specs: { bathrooms: 4 }, specLicences: ["buildingPermit"] });
    expect(licenceSpecsOf("villa", "sale", { buildingPermit: "لا يوجد" }))
      .toEqual({ specs: { buildingPermit: "لا يوجد" }, specLicences: [] });
    // An unknown type draws no table and no badge, and its numbers are still taken out.
    expect(licenceSpecsOf("castle", "sale", { buildingPermit: "77" })).toEqual({ specs: {}, specLicences: [] });
  });
});

const NONE = { count: 0, avg: null };
const core = (over: Partial<PropertyDetail> = {}): PropertyDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "hotel-apartment-c2", title: "شقة فندقية",
  description: "", propertyType: "hotelApartment", offerType: "dailyRent", offerGroup: "rent", advertiserRole: "broker",
  cityId: 1, regionId: 1, districtId: null, districtRaw: null, nationalAddress: "", locationUrl: "", area: 120,
  price: 400, priceNegotiable: false, dealStatus: "available", adLicenseNumber: "7200012345",
  adLicenseExpiry: "2099-01-01", falLicenseNumber: "", extraLicenseNumber: "", adLicenceChecked: true,
  falVerified: true, extraLicensed: true, hasDisputes: false, rightsNotes: "",
  specs: { tourismLicense: "TOURISM-NUMBER-SENTINEL-77" }, images: [], postedAt: "2026-03-04T09:00:00.000Z",
  advertiserName: "مؤسسة", advertiserImageUrl: null, views: 1,
  advertiserRatings: { overall: NONE, project: NONE, property: NONE, good: NONE },
  ...over,
});
const PLACE = { city: "الرياض", district: null };

describe("the badges, in the app's order", () => {
  it("«إعلان موثّق», «مرخّص من فال», the extra licence's issuer — and the tourism licence once, not twice", () => {
    const view = detailFromCore(core(), PLACE, null);
    expect(licenceBadgesOf(view).map((b) => b.label)).toEqual([VERIFIED_AD, FAL_LICENSED, "مرخّص من وزارة السياحة"]);
  });

  it("a spec licence after the extra one, when the two differ", () => {
    const view = detailFromCore(core({ propertyType: "villa", offerType: "sale", offerGroup: "sale", extraLicensed: false,
      specs: { buildingPermit: "55" } }), PLACE, null);
    expect(licenceBadgesOf(view).map((b) => b.key)).toEqual(["verifiedAd", "fal", "spec-buildingPermit"]);
  });

  it("no mark, no badge; a lapsed licence is no «إعلان موثّق»", () => {
    const view = detailFromCore(core({ falVerified: false, extraLicensed: false, specs: {} }), PLACE, null);
    expect(licenceBadgesOf(view, Date.parse("2099-01-01T00:00:00+03:00")).map((b) => b.key)).toEqual([]);
  });
});

/** Every string the tree carries, in a prop or as a child, without calling a component. */
function strings(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const n of node) strings(n, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  for (const v of Object.values((node as { props: Record<string, unknown> }).props)) strings(v, out);
  return out;
}
const page = async () => (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "x" }) } as never);

describe("the advert's page", () => {
  it("the ad licence's number while it is live, the badges, and no other licence's number or the expiry", async () => {
    state.found = { kind: "page", view: detailFromCore(core(), PLACE, null), similar: [] };
    const text = strings(await page());
    expect(text).toContain("رقم ترخيص الإعلان");
    expect(text).toContain("7200012345");
    for (const badge of [VERIFIED_AD, FAL_LICENSED, "مرخّص من وزارة السياحة"]) expect(text).toContain(badge);
    expect(text.filter((s) => s === "مرخّص من وزارة السياحة")).toHaveLength(1);
    const all = text.join("\n");
    for (const gone of ["TOURISM-NUMBER-SENTINEL-77", "رخصة فال", "ترخيص النشاط", "ينتهي في", "2099-01-01"]) {
      expect(all, gone).not.toContain(gone);
    }
  });

  it("a lapsed licence: neither its number nor «إعلان موثّق»", async () => {
    const view = { ...detailFromCore(core(), PLACE, null), adLicenseExpiry: "2020-01-01" };
    state.found = { kind: "page", view, similar: [] };
    const text = strings(await page());
    expect(text).not.toContain("7200012345");
    expect(text).not.toContain(VERIFIED_AD);
    expect(text).toContain(FAL_LICENSED);
  });

  it("an ad still waiting is not said to have been reviewed", async () => {
    const view = { ...detailFromCore(core(), PLACE, null), hidden: { status: "pending" as const, reviewNote: "" } };
    state.found = { kind: "page", view, similar: [] };
    const text = strings(await page());
    expect(text).toContain("المحتوى من نشر المعلن وعلى مسؤوليته.");
    expect(text).not.toContain("المحتوى من نشر المعلن وعلى مسؤوليته، وتمت مراجعته قبل النشر.");
  });
});
