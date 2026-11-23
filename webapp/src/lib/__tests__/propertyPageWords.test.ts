// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The advert's page says more of what its publisher gave (the app's 76c05aa7c and 4a785ea5e; pathwalk F28, items 18 to 20; the
// owner, 23 Nov 2026: «anything the user adds to the property has to be displayed — things that have to be seen by the
// customers»): the disclosure of disputes either way, the openings counted the Arabic way, a «مطلوب» ad's amount called
// «الميزانية». «المواصفات» and the price by the metre are propertyPageAsked.test.ts's and propertyArea.test.ts's.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));

import { detailFromCore } from "@/lib/models/propertyDetail";

const ROOT = join(__dirname, "..", "..", "..", "..");
const APP_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_page.dart"), "utf8");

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

const DISPUTES = "نزاع أو حقوق على العقار";
const NONE = "لا يوجد — بإفصاح المعلن";

/** The page's tree of an advert (core's G5 row, written out), with `over` on it. */
async function pageOf(over: Record<string, unknown> = {}) {
  state.found = {
    kind: "page", similar: [],
    view: detailFromCore({
      id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-riyadh-7h3k9q", title: "فيلا", description: "وصف",
      propertyType: "villa", offerType: "sale", offerGroup: "sale", advertiserRole: "owner", cityId: 1, regionId: 1, districtId: null,
      districtRaw: "", nationalAddress: "", locationUrl: "", area: 400, price: 2500000, priceNegotiable: false, dealStatus: null,
      adLicenseNumber: "", adLicenseExpiry: "", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "",
      specs: {}, images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "", views: 7, ...over,
    } as never, { city: "الرياض", district: null }, null),
  };
  return (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "villa-riyadh-7h3k9q" }) } as never);
}
/** The disclosure's row in the licence strip («لا يوجد»), and the declared note (the red box), as the page draws them. */
const strip = (tree: unknown) => all(tree, (el) => el.props.label === DISPUTES).map((el) => text(el.props.children));
const declared = (tree: unknown) =>
  all(tree, (el) => el.type === "div" && String(el.props.className).includes("bg-red-50")).map((el) => text(el.props.children));

beforeEach(() => { state.found = null; });

describe("the disclosure of disputes, said either way", () => {
  it("is the app's: the words, and not for a «مطلوب» ad", () => {
    expect(APP_PAGE).toContain("if (!wanted && !property.isCard && !property.hasDisputes) ...<Widget>[");
    expect(APP_PAGE).toContain(`_disclosureRow(Icons.gavel_outlined, '${DISPUTES}', '${NONE}'),`);
    expect(APP_PAGE).toContain("'أفصح المعلن عن وجود نزاع أو حقوق مرتبطة بهذا العقار.'");
    expect(APP_PAGE).toContain(`'${DISPUTES}: \${property.rightsNotes}'`);
  });

  it("none declared: «لا يوجد — بإفصاح المعلن» under «نزاع أو حقوق على العقار», in the licence strip", async () => {
    const tree = await pageOf();
    expect(strip(tree)).toEqual([NONE]);
    expect(declared(tree)).toEqual([]);
  });

  it("declared: the note names what, and the «لا يوجد» line is not drawn", async () => {
    const tree = await pageOf({ hasDisputes: true, rightsNotes: "رهن لدى البنك" });
    expect(declared(tree)).toEqual([`${DISPUTES}: رهن لدى البنك`]);
    expect(strip(tree)).toEqual([]);
  });

  it("declared with no words, or only blanks: the plain statement", async () => {
    for (const rightsNotes of ["", "   "]) {
      expect(declared(await pageOf({ hasDisputes: true, rightsNotes })), JSON.stringify(rightsNotes))
        .toEqual(["أفصح المعلن عن وجود نزاع أو حقوق مرتبطة بهذا العقار."]);
    }
  });

  it("a «مطلوب» ad has no property to have disputes: nothing said either way", async () => {
    const tree = await pageOf({ offerType: "wantedBuy", offerGroup: "wanted" });
    expect(strip(tree)).toEqual([]);
    expect(declared(tree)).toEqual([]);
  });
});

describe("the openings, counted the Arabic way and grouped", () => {
  it("is the app's `viewsWords`, on the footer line", async () => {
    expect(APP_PAGE).toContain("viewsWords(property.views),");
    for (const [views, said] of [[0, "0 مشاهدة"], [1, "مشاهدة واحدة"], [2, "مشاهدتان"], [3, "3 مشاهدات"], [11, "11 مشاهدة"], [1200, "1,200 مشاهدة"]] as const) {
      const spans = all(await pageOf({ views }), (el) => el.type === "span" && String(el.props.className) === "tabular-nums");
      expect(spans.map((s) => text(s.props.children)), String(views)).toEqual([said]);
    }
  });

  it("none for an advert whose count is not known", async () => {
    const spans = all(await pageOf({ views: null }), (el) => el.type === "span" && String(el.props.className) === "tabular-nums");
    expect(spans).toEqual([]);
  });
});
