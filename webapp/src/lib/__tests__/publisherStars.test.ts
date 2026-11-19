// منصة مقاولون — the publisher's stars on an ad's own page (the owner, 14 Nov 2026: «Show the publisher's stars on the property page and
// the goods page … that is where the buyer decides whether to trust them»; profile_rating_card.dart's PublisherRatingLine): the overall
// of their profile's card, its stars, the number and «(12 تقييمًا)», or «لا توجد تقييمات بعد»; under the advertiser's name, from the
// ad's own read, and nothing when none came with it. Expectations are written out; the Dart is read only to hold words and guards.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublisherRatingLine } from "@/components/ratings/PublisherRatingLine";
import type { RatingSummary } from "@/lib/models/ratings";

const ROOT = join(__dirname, "../../../..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const text = (h: string) => h.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const line = (summary: RatingSummary) => renderToStaticMarkup(createElement(PublisherRatingLine, { summary }));

const NONE = { count: 0, avg: null };
const RATED: RatingSummary = { overall: { count: 12, avg: 4.84 }, project: { count: 12, avg: 4.84 }, property: NONE, good: NONE };
const NEVER: RatingSummary = { overall: NONE, project: NONE, property: NONE, good: NONE };

describe("the line's words and guards are the app's", () => {
  const card = dart("ui/widgets/profile/profile_rating_card.dart");
  it("rated: its stars, the number, how many in brackets; never rated: an empty star and «لا توجد تقييمات بعد»", () => {
    const body = card.slice(card.indexOf("class PublisherRatingLine"));
    expect(body).toContain("if (all.count == 0 || avg == null) {");
    expect(body).toContain("Icon(Icons.star_border_rounded, size: 14.r, color: AppTheme.textFaint),");
    expect(body).toContain("Text(kRatingCardNone, style:");
    expect(body).toContain("ReviewStars(rating: avg, size: 14.r),");
    expect(body).toContain("Text(avg.toStringAsFixed(1),");
    expect(body).toContain("Text(kPublisherRatingCount(all.count), style:");
  });
  it("the property's page draws it from the detail's copy of the profile's card, under «المعلن»", () => {
    const page = dart("ui/pages/property_page.dart");
    expect(page).toContain("if (property.ownerRatings ?? _publisherProfile?.ratings case final RatingsSummary stars)");
    expect(page.indexOf("'المعلن',")).toBeLessThan(page.indexOf("PublisherRatingLine(key: const ValueKey<String>('propertyPublisherStars')"));
  });
});

describe("the line as drawn", () => {
  it("rated: the stars filling in, «4.8» and «(12 تقييمًا)»", () => {
    const h = line(RATED);
    expect(h).toContain('data-publisher-stars="rated"');
    expect(h).toContain('aria-label="التقييم 4.8 من 5"');
    expect(h).toContain("mk-star-window");
    expect(text(h)).toBe("4.8 (12 تقييمًا)");
  });
  it("the count as Arabic counts it", () => {
    expect(text(line({ ...RATED, overall: { count: 1, avg: 5 } }))).toBe("5.0 (تقييم واحد)");
    expect(text(line({ ...RATED, overall: { count: 2, avg: 4 } }))).toBe("4.0 (تقييمان)");
    expect(text(line({ ...RATED, overall: { count: 7, avg: 4 } }))).toBe("4.0 (7 تقييمات)");
  });
  it("never rated, or counted with no average to draw: «لا توجد تقييمات بعد», no stars", () => {
    for (const s of [NEVER, { ...RATED, overall: { count: 3, avg: null } }]) {
      const h = line(s);
      expect(h).toContain('data-publisher-stars="none"');
      expect(h).not.toContain('role="img"');
      expect(text(h)).toBe("لا توجد تقييمات بعد");
    }
  });
});

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
const isFact = (label: string) => (e: El) => typeof e.type === "function" && (e.type as { name: string }).name === "Fact" && e.props.label === label;
// By name: each test imports the page afresh (resetModules), and with it a fresh PublisherRatingLine.
const lines = (tree: unknown) =>
  all(tree, (e) => typeof e.type === "function" && (e.type as { name: string }).name === "PublisherRatingLine").map((e) => e.props.summary);

describe("the pages draw it under the advertiser's name", () => {
  const page = { found: null as unknown };
  const MOCKED = ["@/lib/auth/signInMode", "@/lib/data/propertyPage", "@/lib/data/listingPage", "@/lib/auth/server"];
  beforeEach(() => {
    vi.doMock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
    vi.doMock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => page.found }));
    vi.doMock("@/lib/data/listingPage", () => ({ loadListingPage: async () => page.found }));
    vi.doMock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
  });
  afterEach(() => { for (const m of MOCKED) vi.doUnmock(m); vi.resetModules(); });
  const params = { params: Promise.resolve({ slug: "x", id: "x" }) } as never;
  const ID = "01890a5d-ac96-774b-bcce-b302099e0001";

  const property = async (advertiserRatings: unknown) => (await import("@/lib/models/propertyDetail")).detailFromCore({
    id: ID, slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع", description: "وصف", propertyType: "villa", offerType: "sale",
    offerGroup: "sale", advertiserRole: "broker", contactPhone: "", cityId: 1, regionId: 1, districtId: null, districtRaw: "",
    nationalAddress: "", locationUrl: "", area: 400, price: 2500000, priceNegotiable: false, dealStatus: null, adLicenseNumber: "",
    adLicenseExpiry: null, falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {},
    images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "مؤسسة العقار", views: 0, advertiserRatings,
  } as never, { city: "الرياض", district: null }, null);
  const propertyTree = async (view: unknown) => {
    page.found = { kind: "page", view, similar: [] };
    return (await import("@/app/properties/[id]/page")).default(params);
  };

  it("the property's page: inside «المعلن», the advertiser's summary as the read served it", async () => {
    const tree = await propertyTree(await property(RATED));
    const [fact] = all(tree, isFact("المعلن"));
    expect(fact).toBeDefined();
    expect(lines(fact)).toEqual([RATED]);
    expect(lines(tree)).toHaveLength(1);
  });
  it("a person never rated still gets the line, «لا توجد تقييمات بعد»", async () => {
    expect(lines(all(await propertyTree(await property(NEVER)), isFact("المعلن"))[0])).toEqual([NEVER]);
  });
  it("no stars came with the read (the Firestore page, the owner's own): no line, as the app draws nothing until one is in hand", async () => {
    const view = await property(undefined);
    expect((view as { advertiserRatings: unknown }).advertiserRatings).toBeNull();
    expect(lines(await propertyTree(view))).toEqual([]);
    const { detailFromProperty } = await import("@/lib/models/propertyDetail");
    const { propertyFromJson } = await import("@/lib/models/property");
    expect(detailFromProperty(propertyFromJson({ title: "فيلا" }, "prop-1")).advertiserRatings).toBeNull();
  });
});
