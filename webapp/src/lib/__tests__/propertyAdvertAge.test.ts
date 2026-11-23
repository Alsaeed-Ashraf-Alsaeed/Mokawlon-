// منصة مقاولون — an advert's page says how old it is in the app's words (property_page.dart's `_footerLine`, advert_age.dart:
// «نُشر منذ …» only of an approved advert, «بانتظار المراجعة — أُرسل منذ …» while it waits, «أُرسل منذ …» once refused,
// «إعلان عقاري» with no date), beside its views, and «إعلانك» to its publisher first on the page (OwnContentBanner.advert()),
// where the site drew agoLabel's «منذ 3 أيام» among the chips and nothing of whose it is.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown, signIn: "api" }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => state.signIn }));

import { detailFromCore, type PropertyDetailView } from "@/lib/models/propertyDetail";
import { OwnAdvertBanner } from "@/components/marketplace/OwnAdvertBanner";
import { LiveGallery } from "@/components/properties/PropertyLive";
import type { PropertyDetail } from "../../../../backend/core/src/property-detail.ts";

const ROOT = join(__dirname, "..", "..", "..", "..");
const NONE = { count: 0, avg: null };
const core = (over: Partial<PropertyDetail> = {}): PropertyDetail => ({
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-c9", title: "فيلا", description: "", propertyType: "villa",
  offerType: "sale", offerGroup: "sale", advertiserRole: "owner", cityId: 1, regionId: 1, districtId: null, districtRaw: null,
  nationalAddress: "", locationUrl: "", lat: null, lng: null, area: 300, price: 900000, priceNegotiable: false, dealStatus: "available",
  adLicenseNumber: "7200012345", adLicenseExpiry: "2099-01-01", falLicenseNumber: "", extraLicenseNumber: "",
  adLicenceChecked: true, falVerified: false, extraLicensed: false, hasDisputes: false, rightsNotes: "", specs: {},
  images: ["https://files.invalid/1.jpg"], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "مالك", advertiserImageUrl: null,
  views: 12, advertiserRatings: { overall: NONE, project: NONE, property: NONE, good: NONE }, ...over,
});
const view = (over: Partial<PropertyDetailView> = {}, row: Partial<PropertyDetail> = {}): PropertyDetailView =>
  ({ ...detailFromCore(core(row), { city: "الرياض", district: null }, null), ...over });
const page = async (v: PropertyDetailView) => {
  state.found = { kind: "page", view: v, similar: [] };
  return (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "c9-own" }) } as never);
};

type El = { type: unknown; props: Record<string, unknown> };
const isEl = (n: unknown): n is El => !!n && typeof n === "object" && "props" in n && "type" in n;
/** Every element `pick` takes, in document order, without calling a component. */
function elements(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) elements(n, pick, out); return out; }
  if (!isEl(node)) return out;
  if (pick(node)) out.push(node);
  for (const v of Object.values(node.props)) elements(v, pick, out);
  return out;
}
const text = (node: unknown): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return isEl(node) ? text(node.props.children) : "";
};
/** The age line's words, found inside the price rail. */
const ageIn = (tree: unknown) => {
  const [aside] = elements(tree, (e) => e.type === "aside");
  const lines = elements(aside, (e) => e.props["data-advert-age"] !== undefined);
  expect(lines).toHaveLength(1);
  return text(lines[0]);
};

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-03-07T10:00:00.000Z")); state.signIn = "api"; });
afterEach(() => { vi.useRealTimers(); });

describe("«نُشر منذ …», the app's age line", () => {
  it("the page's fallback is property_page.dart's own call's", () => {
    const dart = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_page.dart"), "utf8");
    const call = dart.slice(dart.indexOf("advertAgeLine("), dart.indexOf("advertAgeLine(") + 400);
    expect(call).toContain("approved: property.status == PropertyStatus.approved,");
    expect(call).toContain("pending: property.isAwaitingReview,");
    expect(call).toContain("fallback: 'إعلان عقاري',");
    expect(readFileSync(join(ROOT, "webapp/src/app/properties/[id]/page.tsx"), "utf8")).toContain('fallback: "إعلان عقاري",');
  });

  it("an advert on the board: «نُشر منذ 3 أيام», beside its views, and no other age among the chips", async () => {
    const tree = await page(view());
    expect(ageIn(tree)).toBe("نُشر منذ 3 أيام");
    const [aside] = elements(tree, (e) => e.type === "aside");
    expect(text(aside)).toContain("12 مشاهدة");
    const [header] = elements(tree, (e) => e.type === "header");
    expect(text(header)).not.toMatch(/منذ|اليوم|أمس/);
  });

  it("the owner's own advert waiting for review, refused, and sold off the board", async () => {
    const own = { saveKey: null, writeId: null };
    expect(ageIn(await page(view({ ...own, hidden: { status: "pending", reviewNote: "" } })))).toBe("بانتظار المراجعة — أُرسل منذ 3 أيام");
    expect(ageIn(await page(view({ ...own, hidden: { status: "rejected", reviewNote: "صور" } })))).toBe("أُرسل منذ 3 أيام");
    expect(ageIn(await page(view({ ...own, hidden: { status: "closed", reviewNote: "" } })))).toBe("نُشر منذ 3 أيام");
  });

  it("no date: «إعلان عقاري» on the board, «بانتظار المراجعة» while it waits", async () => {
    expect(ageIn(await page(view({ postedAt: null })))).toBe("إعلان عقاري");
    expect(ageIn(await page(view({ postedAt: null, saveKey: null, hidden: { status: "pending", reviewNote: "" } })))).toBe("بانتظار المراجعة");
  });
});

describe("«إعلانك», to its publisher, first on the page", () => {
  it("asked by the advert's id on the board, by its address on the owner's own page, before the photos", async () => {
    const live = await page(view());
    const [banner] = elements(live, (e) => e.type === OwnAdvertBanner);
    expect(banner.props.owned).toEqual({ propertyId: view().saveKey });
    expect(view().saveKey).toBeTruthy();
    const order = elements(live, (e) => e.type === OwnAdvertBanner || e.type === LiveGallery).map((e) => e.type);
    expect(order).toEqual([OwnAdvertBanner, LiveGallery]);
    const own = await page(view({ saveKey: null, writeId: null, hidden: { status: "pending", reviewNote: "" } }));
    expect(elements(own, (e) => e.type === OwnAdvertBanner)[0].props.owned).toEqual({ propertyId: "c9-own" });
  });

  it("nothing to ask on a Firebase build", async () => {
    state.signIn = "firebase";
    const [banner] = elements(await page(view()), (e) => e.type === OwnAdvertBanner);
    expect(banner.props.owned).toBeNull();
  });
});
