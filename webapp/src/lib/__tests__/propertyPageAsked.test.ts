// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The advert's «المواصفات» draws only what the form asks this type under this offer (property_facts.dart's `propertyFacts` over
// `askedFields`, which property_page.dart's `_facts` draws; the app's 1a511bdf and 76c05aa7c): an answer the advert still holds
// from an offer it no longer has, or under a «نعم» since turned «لا», is not drawn; the area stands first, in the type's own
// words, and every answer is said in words (pathwalk items 18 and 20). The page is called with its loader stood in, and the
// section it returns is walked unrendered, label by label.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));

import { detailFromCore } from "@/lib/models/propertyDetail";
import { RENT_FIELDS, typeSpec } from "@/lib/generated/propertySchema";
import { TYPE_AREA, WANTED_AREA } from "@/lib/models/propertyAsked";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_page.dart"), "utf8");
const APP_FACTS = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/property_facts.dart"), "utf8");

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  for (const v of Object.values(el.props)) all(v, pick, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};

/** The label the catalogue gives a question of a type, or of a rental: never retyped here. */
const label = (type: string, key: string): string => {
  const f = [...(typeSpec(type)?.fields ?? []), ...RENT_FIELDS].find((x) => x.key === key);
  if (!f) throw new Error(`${type} has no ${key}`);
  return f.label;
};

/** The rows of «المواصفات» the page draws for an advert of `type` under `offer` holding `specs`: label → value. */
async function drawnSpecs(
  type: string, offer: string, offerGroup: string, specs: Record<string, unknown>, over: Record<string, unknown> = {},
) {
  state.found = {
    kind: "page", similar: [],
    view: detailFromCore({
      id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-riyadh-7h3k9q", title: "فيلا", description: "",
      propertyType: type, offerType: offer, offerGroup, advertiserRole: "owner", cityId: 1, regionId: 1, districtId: null,
      districtRaw: "", nationalAddress: "", locationUrl: "", area: 400, price: 2500000, priceNegotiable: false,
      dealStatus: null, adLicenseNumber: "", adLicenseExpiry: "", falLicenseNumber: "", extraLicenseNumber: "",
      hasDisputes: false, rightsNotes: "", specs, images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "", views: 0,
      ...over,
    } as never, { city: "الرياض", district: null }, null),
  };
  const page = (await import("@/app/properties/[id]/page")).default;
  const tree = await page({ params: Promise.resolve({ id: "villa-riyadh-7h3k9q" }) } as never);
  const [section] = all(tree, (el) => el.props.title === "المواصفات");
  if (!section) return {};
  const dts = all(section, (el) => el.type === "dt").map(text);
  const dds = all(section, (el) => el.type === "dd").map(text);
  return Object.fromEntries(dts.map((d, i) => [d, dds[i]]));
}

/** The villa's area question, as the form asks it (the catalogue's, never retyped). */
const AREA = TYPE_AREA.villa!.label;

beforeEach(() => { state.found = null; });

describe("«المواصفات» on the advert's page", () => {
  it("is the app's: the rows replay askedFields, never every question of the type", () => {
    const answered = APP_FACTS.slice(
      APP_FACTS.indexOf("Iterable<PropertyFact> _specFacts("),
      APP_FACTS.indexOf("/// «4,722 ريال/م²» for a sale"),
    );
    expect(answered).toContain("for (final SpecField field in askedFields(spec, property.offerType, property.specs)) {");
    expect(answered).not.toContain("fieldsFor(");
    // The page draws what the builder says, a licence's number its moderators' alone.
    expect(APP_PAGE).toContain("List<PropertyFact> _facts() => propertyFacts(property, licenceNumbers: _moderating);");
  });

  it("a follow-up only after its parent's «نعم»: «مسبح مدفأ» under «مسبح: لا» is not drawn, under «نعم» it is", async () => {
    const no = await drawnSpecs("villa", "sale", "sale", { rooms: 5, pool: false, heatedPool: true, garden: true });
    expect(Object.keys(no)).toEqual([AREA, label("villa", "rooms"), label("villa", "garden")]);
    const yes = await drawnSpecs("villa", "sale", "sale", { rooms: 5, pool: true, heatedPool: true });
    expect(yes).toEqual({ [AREA]: "400 م²", [label("villa", "rooms")]: "5", [label("villa", "pool")]: "نعم", [label("villa", "heatedPool")]: "نعم" });
  });

  it("a question only under its offers: a sale holding «السكن مخصص لـ» or a minimum term draws neither", async () => {
    const occupants = label("villa", "allowedOccupants");
    const sale = await drawnSpecs("villa", "sale", "sale", { allowedOccupants: "عوائل", rooms: 4 });
    expect(Object.keys(sale)).toEqual([AREA, label("villa", "rooms")]);
    // Under a yearly rent the occupants are asked and the minimum term is not (a monthly rent's alone); under a monthly, both.
    const yearly = await drawnSpecs("villa", "yearlyRent", "rent", { allowedOccupants: "عوائل", minimumTermMonths: 6 });
    expect(yearly).toEqual({ [AREA]: "400 م²", [occupants]: "عوائل" });
    const monthly = await drawnSpecs("villa", "monthlyRent", "rent", { allowedOccupants: "عوائل", minimumTermMonths: 6 });
    expect(Object.keys(monthly)).toEqual([AREA, occupants, label("villa", "minimumTermMonths")]);
  });

  it("a «مطلوب» ad draws nothing a seeker is not asked: a building's income and occupancy", async () => {
    const specs = { floors: 4, annualIncome: 300000, occupancyRate: 90 };
    const sale = await drawnSpecs("residentialBuilding", "sale", "sale", specs);
    expect(Object.keys(sale)).toEqual([AREA, ...["floors", "annualIncome", "occupancyRate"].map((k) => label("residentialBuilding", k))]);
    const wanted = await drawnSpecs("residentialBuilding", "wantedBuy", "wanted", specs);
    // The seeker's area is «المساحة المطلوبة تقريبًا», not the building's land.
    expect(Object.keys(wanted)).toEqual([WANTED_AREA.label, label("residentialBuilding", "floors")]);
  });

  it("the area opens the card in the type's own words; the answers are in words, not as typed: «جديد», «الأرضي», «1,500,000 ريال»", async () => {
    const flat = await drawnSpecs("apartment", "sale", "sale", { ageYears: 0, floorNumber: 0, elevator: true });
    expect(Object.entries(flat)[0]).toEqual([TYPE_AREA.apartment!.label, "400 م²"]);
    expect(flat[label("apartment", "ageYears")]).toBe("جديد");
    expect(flat[label("apartment", "floorNumber")]).toBe("الأرضي");
    const used = await drawnSpecs("apartment", "sale", "sale", { condition: "مستعمل", ageYears: 0 });
    expect(used[label("apartment", "ageYears")]).toBe("أقل من سنة");
    const aged = await drawnSpecs("apartment", "sale", "sale", { ageYears: 2 });
    expect(aged[label("apartment", "ageYears")]).toBe("سنتان");
    const building = await drawnSpecs("residentialBuilding", "sale", "sale", { annualIncome: 1500000 });
    expect(building[label("residentialBuilding", "annualIncome")]).toBe("1,500,000 ريال");
  });

  it("a type that asks no area draws none, whatever an old advert holds; an older advert's national address is a row of its own", async () => {
    expect(await drawnSpecs("bedSpace", "monthlyRent", "rent", {})).toEqual({});
    const old = await drawnSpecs("villa", "sale", "sale", {}, { nationalAddress: "RRRD2929" });
    expect(old).toEqual({ [AREA]: "400 م²", "العنوان الوطني": "RRRD2929" });
  });
});
