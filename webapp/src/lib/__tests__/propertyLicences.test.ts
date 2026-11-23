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
  EXTRA_LICENCE_BADGE, extraLicenceBadge, FAL_LICENSED, LICENCE_SPEC_BADGES, LICENSED, licenceNumberGiven, PUBLISHER_VERIFIED,
  VERIFIED_AD,
} from "@/lib/models/licenceBadges";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { VERIFIED_BY_REGA } from "@/components/properties/PropertyLiveParts";
import { cardOfferLabel } from "@/lib/models/property";
import { adLicenceLive, detailFromCore, licenceBadgesOf, licenceSpecsOf } from "@/lib/models/propertyDetail";
import type { PropertyDetail } from "../../../../backend/core/src/property-detail.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (path: string) => readFileSync(join(ROOT, "mobile-app/lib", path), "utf8");

describe("the words are the app's", () => {
  const card = dart("ui/widgets/properties/property_card.dart");
  const schema = dart("data/properties/property_schema.dart");

  it("«إعلان موثّق», «مرخّص من فال», «مرخّص», «موثّق من الهيئة العامة للعقار»", () => {
    expect(card).toContain(`const String kVerifiedAd = '${VERIFIED_AD}';`);
    expect(card).toContain(`const String kVerifiedByRega = '${VERIFIED_BY_REGA}';`);
    expect(card).toContain(`const String kFalLicensed = '${FAL_LICENSED}';`);
    expect(card).toContain(`const String kLicensed = '${LICENSED}';`);
  });
  it("«حساب موثق», the publisher's chip, is kPublicVerified", () => {
    expect(dart("ui/pages/public_profile_page.dart")).toContain(`const String kPublicVerified = '${PUBLISHER_VERIFIED}';`);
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

  it("the badges walk what the advert is asked, as the app's _specLicenceBadges walks askedFields; the number leaves either way", () => {
    expect(dart("ui/pages/property_page.dart"))
      .toContain("for (final SpecField field in askedFields(spec, property.offerType, property.specs))");
    // «رقم رخصة البئر» is asked once «بئر» is answered yes.
    expect(licenceSpecsOf("farm", "sale", { well: true, wellLicense: "4455" }))
      .toEqual({ specs: { well: true }, specLicences: ["wellLicense"] });
    expect(licenceSpecsOf("farm", "sale", { well: false, wellLicense: "4455" })).toEqual({ specs: { well: false }, specLicences: [] });
    expect(licenceSpecsOf("farm", "sale", { wellLicense: "4455" })).toEqual({ specs: {}, specLicences: [] });
    // A hotel apartment's tourism licence is asked for a monthly rent, not a daily one.
    expect(licenceSpecsOf("hotelApartment", "monthlyRent", { tourismLicense: "7788" }))
      .toEqual({ specs: {}, specLicences: ["tourismLicense"] });
    expect(licenceSpecsOf("hotelApartment", "dailyRent", { tourismLicense: "7788" })).toEqual({ specs: {}, specLicences: [] });
  });
});

const NONE = { count: 0, avg: null };
const core = (over: Partial<PropertyDetail> = {}): PropertyDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "hotel-apartment-c2", title: "شقة فندقية",
  description: "", propertyType: "hotelApartment", offerType: "dailyRent", offerGroup: "rent", advertiserRole: "broker",
  cityId: 1, regionId: 1, districtId: null, districtRaw: null, nationalAddress: "", locationUrl: "", lat: null, lng: null, area: 120,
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
  it("«إعلان موثّق», the extra licence's issuer — and the tourism licence once, not twice; the FAL is no chip since a6d676a3", () => {
    const view = detailFromCore(core(), PLACE, null);
    expect(view.falVerified).toBe(true);
    expect(licenceBadgesOf(view).map((b) => b.label)).toEqual([VERIFIED_AD, "مرخّص من وزارة السياحة"]);
  });

  it("the publisher's «حساب موثق» last, from their profile; their Nafath is no chip", () => {
    const view = detailFromCore(core(), PLACE, null, { nafathVerified: true, verified: true });
    expect(licenceBadgesOf(view).map((b) => b.key)).toEqual(["verifiedAd", "extra", "publisherVerified"]);
    expect(licenceBadgesOf(view).at(-1)?.label).toBe(PUBLISHER_VERIFIED);
    expect(licenceBadgesOf(detailFromCore(core(), PLACE, null, { nafathVerified: true, verified: false })).map((b) => b.key))
      .toEqual(["verifiedAd", "extra"]);
  });

  it("a spec licence after the extra one, when the two differ", () => {
    const view = detailFromCore(core({ propertyType: "villa", offerType: "sale", offerGroup: "sale", extraLicensed: false,
      specs: { buildingPermit: "55" } }), PLACE, null);
    expect(licenceBadgesOf(view).map((b) => b.key)).toEqual(["verifiedAd", "spec-buildingPermit"]);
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

type El = { type: unknown; props: Record<string, unknown> };
const isEl = (n: unknown): n is El => !!n && typeof n === "object" && "props" in n && "type" in n;
/** Every element of the tree `pick` takes, without calling a component. */
function elements(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) elements(n, pick, out); return out; }
  if (!isEl(node)) return out;
  if (pick(node)) out.push(node);
  for (const v of Object.values(node.props)) elements(v, pick, out);
  return out;
}
/** The official badges inside the page's fact labelled `label` («المعلن», «رقم ترخيص الإعلان»), as [mark, size, labelled]. */
const marksIn = (tree: unknown, label: string) =>
  elements(tree, (e) => (e.type as { name?: string }).name === "Fact" && e.props.label === label)
    .flatMap((fact) => elements(fact.props.children, (e) => e.type === OfficialBadge))
    .map((b) => [b.props.mark, b.props.size, b.props.labelled ?? true]);
const allMarks = (tree: unknown) => elements(tree, (e) => e.type === OfficialBadge).map((b) => b.props.mark);

describe("the advert's page", () => {
  it("the ad licence's number while it is live, the badges, and no other licence's number or the expiry", async () => {
    state.found = { kind: "page", view: detailFromCore(core(), PLACE, null), similar: [] };
    const text = strings(await page());
    expect(text).toContain("رقم ترخيص الإعلان");
    expect(text).toContain("7200012345");
    for (const badge of [VERIFIED_AD, "مرخّص من وزارة السياحة"]) expect(text).toContain(badge);
    expect(text).not.toContain(FAL_LICENSED);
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
  });

  it("the official marks (a6d676a3): «نفاذ» and «فال» beside «المعلن» at 16, REGA's seal alone beside the number at 18", async () => {
    state.found = { kind: "page", view: detailFromCore(core(), PLACE, null, { nafathVerified: true, verified: false }), similar: [] };
    const tree = await page();
    expect(marksIn(tree, "المعلن")).toEqual([["nafath", 16, true], ["fal", 16, true]]);
    expect(marksIn(tree, "رقم ترخيص الإعلان")).toEqual([["rega", 18, false]]);
    // REGA's mark beside the offer's word first, in the header (a717ef3c), then the three of «بيانات المعلن والترخيص».
    expect(allMarks(tree)).toEqual(["rega", "nafath", "fal", "rega"]);
  });

  /** The header's row of chips, in the order drawn: the offer's word, REGA's mark beside it, the type, the deal's chips. */
  const headerRow = (tree: unknown) => {
    const [row] = elements(tree, (e) => e.type === "header")
      .flatMap((h) => elements(h.props.children, (e) => e.type === "div" && String(e.props.className).startsWith("flex flex-wrap items-center gap-2")));
    return (row.props.children as unknown[]).filter(isEl);
  };

  it("REGA beside «للبيع» (a717ef3c): the word, the mark to its left, «موثّق من الهيئة العامة للعقار» to the mark's left", async () => {
    // The app's rule and place: an offer whose ad licence is live, to every viewer, a moderator and the review queue's page
    // included (040b565c2; the owner, 21 Nov 2026: «every one who sees the listing should see the badges»); right after the
    // offer's chip.
    const app = dart("ui/pages/property_page.dart");
    expect(app).toMatch(/bool get _adLicenceLive =>\s+property\.offerGroup != PropertyOfferGroup\.wanted &&\s+property\.adLicenseNumber\.trim\(\)\.isNotEmpty &&\s+!property\.isLicenceExpired;/);
    expect(app).toMatch(/PropertyOfferChip\(offerType: property\.offerType\),\s+(?:\/\/[^\n]*\n\s+)*if \(_adLicenceLive\)\s+OfficialBadge\(OfficialMark\.rega,\s+key: const ValueKey<String>\('propertyOfferRega'\), size: 20\.r, text: kVerifiedByRega\),/);
    const view = detailFromCore(core(), PLACE, null);
    state.found = { kind: "page", view, similar: [] };
    const row = headerRow(await page());
    // In a right-to-left row the first drawn is the rightmost: the word, then the mark (its seal before its words).
    const [word, rega] = row;
    expect([word.type, word.props.children]).toEqual(["span", cardOfferLabel(view)]);
    expect((rega.type as { name?: string }).name).toBe("LiveOfferRega");
    const [badge] = elements(rega.props.children, (e) => e.type === OfficialBadge);
    expect([badge.props.mark, badge.props.text, badge.props.size ?? 20, badge.props.labelled ?? true]).toEqual(["rega", VERIFIED_BY_REGA, 20, true]);
    expect(strings(rega).join("\n")).not.toMatch(/\d/);
  });

  it("no REGA beside the word on a lapsed licence, on a wanted ad, or with no number", async () => {
    for (const [why, over] of [
      ["lapsed", { adLicenseExpiry: "2020-01-01" }],
      ["wanted", { offerGroup: "wanted", offerType: "wantedBuy" }],
      ["no number", { adLicenseNumber: "" }],
      ["CONTROL: live", {}],
    ] as const) {
      state.found = { kind: "page", view: detailFromCore(core(over), PLACE, null), similar: [] };
      const [rega] = headerRow(await page()).filter((e) => (e.type as { name?: string }).name === "LiveOfferRega");
      expect(rega.props.children === null, why).toBe(why !== "CONTROL: live");
    }
  });

  // The owner, 20 Nov 2026: «for the fal badge it does not appear for other user» (7ce9abb88); 21 Nov: «why the verification
  // badge beside the title in the other user not the publisher is not displayed» (ad011fe1f), then «every one who sees the
  // listing should see the badges» (040b565c2). The app's page drew a moderator the numbers in the badges' place; now every
  // badge stands for every viewer, and a moderator reads the numbers beside them (the site's moderators: in their queue).
  it("every badge to every viewer, a moderator too (7ce9abb88, ad011fe1f, 040b565c2): the public detail's shape, FAL and extra numbers '' and their marks set, reads «فال», the extra licence's badge, REGA beside the offer and «إعلان موثّق»", async () => {
    const app = dart("ui/pages/property_page.dart");
    // The app guards no badge on who views: not the ad licence's two, not the extra one, not the specs', not «فال».
    const live = app.slice(app.indexOf("bool get _adLicenceLive =>"), app.indexOf("Widget _headline()"));
    expect(live).toContain("property.adLicenseNumber.trim().isNotEmpty");
    expect(live).not.toMatch(/_moderating|reviewBar/);
    expect(app).toMatch(/if \(extraBadge != null\)\s+AppChip\(\s+key: const ValueKey<String>\('propertyExtraLicensed'\)/);
    expect(app).toMatch(/\),\s+for \(final MapEntry<String, String> licence in _specLicenceBadges\(shown: extraBadge\)\)\s+AppChip\(/);
    expect(app).toMatch(/if \(property\.falVerified\)\s+OfficialBadge\(OfficialMark\.fal, key: const ValueKey<String>\('propertyFalLicensed'\)/);
    for (const gone of ["_falNumberDrawn", "_extraNumberDrawn", "if (!moderating)"]) expect(app, gone).not.toContain(gone);
    // The site's page asks nothing of who views it before it draws them, so a moderator reads what every viewer reads.
    const src = readFileSync(join(ROOT, "webapp/src/app/properties/[id]/page.tsx"), "utf8");
    for (const ask of ["adminGate", "isModerator", "currentMe", "asVisitor"]) expect(src, ask).not.toContain(ask);
    const c = core();
    expect([c.falLicenseNumber, c.extraLicenseNumber, c.falVerified, c.extraLicensed], "the public detail's shape").toEqual(["", "", true, true]);
    state.found = { kind: "page", view: detailFromCore(c, PLACE, null), similar: [] };
    const tree = await page();
    expect(marksIn(tree, "المعلن")).toEqual([["fal", 16, true]]);
    const text = strings(tree);
    for (const badge of [VERIFIED_AD, "مرخّص من وزارة السياحة"]) expect(text, badge).toContain(badge);
    const [rega] = headerRow(tree).filter((e) => (e.type as { name?: string }).name === "LiveOfferRega");
    expect(rega.props.children, "REGA beside the offer").not.toBeNull();
    expect(text.join("\n"), "no FAL row with nothing in it").not.toContain("رخصة فال");
    // CONTROL: the marks unset, no badge: the badge is the server's mark, never the viewer's standing.
    state.found = { kind: "page", view: detailFromCore(core({ falVerified: false, extraLicensed: false, specs: {} }), PLACE, null), similar: [] };
    const bare = await page();
    expect(marksIn(bare, "المعلن")).toEqual([]);
    expect(strings(bare)).not.toContain("مرخّص من وزارة السياحة");
    expect(strings(bare), "CONTROL: the strip is drawn").toContain(VERIFIED_AD);
  });

  it("each mark from its own state: no Nafath without the profile's, no «فال» without the server's mark", async () => {
    state.found = { kind: "page", view: detailFromCore(core({ falVerified: false }), PLACE, null, { nafathVerified: true, verified: true }), similar: [] };
    expect(marksIn(await page(), "المعلن")).toEqual([["nafath", 16, true]]);
    state.found = { kind: "page", view: detailFromCore(core(), PLACE, null, { nafathVerified: false, verified: true }), similar: [] };
    expect(marksIn(await page(), "المعلن")).toEqual([["fal", 16, true]]);
    state.found = { kind: "page", view: detailFromCore(core(), PLACE, null, null), similar: [] };
    const tree = await page();
    expect(marksIn(tree, "المعلن")).toEqual([["fal", 16, true]]);
    expect(strings(tree), "CONTROL: the row is drawn").toContain("المعلن");
  });

  it("no REGA seal on a lapsed licence, on a wanted ad, or with no number: the number's row is not drawn", async () => {
    for (const [why, over] of [
      ["lapsed", { adLicenseExpiry: "2020-01-01" }],
      ["wanted", { offerGroup: "wanted", offerType: "wanted" }],
      ["no number", { adLicenseNumber: "" }],
    ] as const) {
      state.found = { kind: "page", view: detailFromCore(core(over), PLACE, null, { nafathVerified: true, verified: false }), similar: [] };
      const tree = await page();
      expect(allMarks(tree), why).toEqual(["nafath", "fal"]);
      expect(marksIn(tree, "رقم ترخيص الإعلان"), why).toEqual([]);
    }
  });

  it("an ad still waiting is not said to have been reviewed", async () => {
    const view = { ...detailFromCore(core(), PLACE, null), hidden: { status: "pending" as const, reviewNote: "" } };
    state.found = { kind: "page", view, similar: [] };
    const text = strings(await page());
    expect(text).toContain("المحتوى من نشر المعلن وعلى مسؤوليته.");
    expect(text).not.toContain("المحتوى من نشر المعلن وعلى مسؤوليته، وتمت مراجعته قبل النشر.");
  });
});
