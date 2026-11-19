// منصة مقاولون — the publisher's stars on an ad's own page (the owner, 14 Nov 2026: «Show the publisher's stars on the property page and
// the goods page … that is where the buyer decides whether to trust them»; profile_rating_card.dart's PublisherRatingLine): the overall
// of their profile's card, its stars, the number and «(12 تقييمًا)», or «لا توجد تقييمات بعد»; under the advertiser's name, from the
// ad's own read, and nothing when none came with it. And the row they sit in (A-NEXT 9): the publisher's photo, the ad's own copy of
// it, and the row a way to their public profile THROUGH the ad while it is live (listing_page.dart's _sellerLine, `by-listing`;
// property_page.dart's «المعلن» row, `by-property`). Expectations are written out; the Dart is read only to hold words and guards.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublisherRatingLine } from "@/components/ratings/PublisherRatingLine";
import { PublisherLine } from "@/components/ratings/PublisherLine";
import { adPublisherHref } from "@/lib/models/publicProfile";
import type { RatingSummary } from "@/lib/models/ratings";

// A plain anchor for the row's static render (the pages' trees are walked, never rendered).
vi.mock("@/components/nav/AppLink", async () => {
  const { createElement: h } = await import("react");
  return {
    AppLink: ({ href, className, children, ...rest }: { href: string; className?: string; children?: React.ReactNode }) =>
      h("a", { href, className, "data-publisher-line": (rest as Record<string, unknown>)["data-publisher-line"] }, children),
  };
});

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
// By name: each test imports the page afresh (resetModules), and with it a fresh PublisherRatingLine and PublisherLine.
const named = (name: string) => (e: El) => typeof e.type === "function" && (e.type as { name: string }).name === name;
/** The summaries a tree draws: a PublisherRatingLine's, or the publisher's row's own (PublisherLine draws its stars under the name). */
const lines = (tree: unknown) => [
  ...all(tree, named("PublisherRatingLine")).map((e) => e.props.summary),
  ...all(tree, named("PublisherLine")).filter((e) => e.props.stars).map((e) => e.props.stars),
];
/** The publisher's rows a tree draws, as their props. */
const rows = (tree: unknown) => all(tree, named("PublisherLine")).map((e) => e.props);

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

  const property = async (advertiserRatings: unknown, over: Record<string, unknown> = {}) => (await import("@/lib/models/propertyDetail")).detailFromCore({
    id: ID, slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع", description: "وصف", propertyType: "villa", offerType: "sale",
    offerGroup: "sale", advertiserRole: "broker", contactPhone: "", cityId: 1, regionId: 1, districtId: null, districtRaw: "",
    nationalAddress: "", locationUrl: "", area: 400, price: 2500000, priceNegotiable: false, dealStatus: null, adLicenseNumber: "",
    adLicenseExpiry: null, falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {},
    images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "مؤسسة العقار", views: 0, advertiserRatings, ...over,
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

  const listing = async (sellerName: string, sellerRatings: unknown, over: Record<string, unknown> = {}) => (await import("@/lib/models/listingDetail")).listingDetailFromCore({
    id: ID, slug: "asmant-riyadh-7h3k9q", title: "أسمنت مقاوم", description: "وصف", categoryKey: "cement", offerType: "sale",
    offerGroup: "sale", condition: "used", brand: "", model: "", quantity: 50, minOrder: 5, unitKey: "طن", unitRaw: null, price: 22,
    priceText: "", priceUnit: "perUnit", priceNegotiable: false, vatIncluded: false, cityId: 1, regionId: 1, districtId: null,
    districtRaw: "", deliveryScope: "city", deliveryAvailable: true, dealStatus: "available", contactPhone: "", locationUrl: "",
    specs: {}, images: [], postedAt: "2026-03-04T09:00:00.000Z", views: 0, sellerName, sellerImageUrl: null, sellerRatings, ...over,
  } as never, { city: "الرياض", district: null });
  const listingTree = async (view: unknown) => {
    page.found = { kind: "page", view, similar: [] };
    return (await import("@/app/marketplace/[slug]/page")).default(params);
  };
  /** The «المعلن» row: its words, and the summary it draws under them (PublisherLine's stars). */
  const sellerBlock = (tree: unknown) => {
    const [row] = all(tree, (e) => named("PublisherLine")(e) && [e.props.children].flat().includes("المعلن: "));
    if (!row) return null;
    return { name: JSON.stringify(row.props.children), next: row.props.stars ? [row.props.stars] : [], props: row.props };
  };

  it("the goods page: «المعلن: {name}» from core's sellerName, the seller's stars right under it", async () => {
    const block = sellerBlock(await listingTree(await listing("مؤسسة البناء", RATED)));
    expect(block?.name).toContain("مؤسسة البناء");
    expect(block?.next).toEqual([RATED]);
  });
  it("a seller never rated: the line says so; a seller with no name: neither line, as the app's _sellerLine draws nothing", async () => {
    expect(sellerBlock(await listingTree(await listing("مؤسسة البناء", NEVER)))?.next).toEqual([NEVER]);
    const nameless = await listingTree(await listing("", RATED));
    expect(sellerBlock(nameless)).toBeNull();
    expect(lines(nameless)).toEqual([]);
  });
  it("the goods page's row: the seller's photo, the shop's mark for none, and the way to them through this listing", async () => {
    const block = sellerBlock(await listingTree(await listing("مؤسسة البناء", RATED, { sellerImageUrl: " https://img.example/seller.webp " })));
    expect(block?.props).toMatchObject({ href: `/people/by-listing/${ID}`, imageUrl: "https://img.example/seller.webp", mark: "shop" });
    const plain = sellerBlock(await listingTree(await listing("مؤسسة البناء", RATED)));
    expect(plain?.props).toMatchObject({ href: `/people/by-listing/${ID}`, imageUrl: "", mark: "shop" });
  });
  it("the goods page's row leads nowhere off the new backend, or for a listing the board does not show", async () => {
    const fs = (await import("@/lib/models/listingDetail")).detailFromListing(
      (await import("@/lib/models/listing")).listingFromJson({ title: "أسمنت", ownerName: "مؤسسة البناء", status: "approved", isActive: true }, "FsDoc1"));
    expect(sellerBlock(await listingTree(fs))?.props.href).toBeNull();
    const own = { ...(await listing("مؤسسة البناء", RATED)), hidden: { status: "paused", reviewNote: "" } };
    expect(sellerBlock(await listingTree(own))?.props.href).toBeNull();
  });
  it("the property's row: the advertiser's photo at its start, the way to them through this ad, the marks beside the name", async () => {
    const tree = await propertyTree(await property(RATED, { advertiserImageUrl: "https://img.example/advertiser.webp", falVerified: true }));
    const [row] = rows(all(tree, isFact("المعلن"))[0]);
    expect(row).toMatchObject({ href: `/people/by-property/${ID}`, imageUrl: "https://img.example/advertiser.webp", mark: "person", stars: RATED });
    expect(JSON.stringify(row.children)).toContain("مؤسسة العقار");
    expect(rows(tree)).toHaveLength(1);
  });
  it("the property's row leads nowhere while the ad is not live (its owner's own page) or off the new backend", async () => {
    const live = await property(RATED);
    const waiting = { ...live, hidden: { status: "pending", reviewNote: "" } };
    expect(rows(all(await propertyTree(waiting), isFact("المعلن"))[0])[0].href).toBeNull();
    const fs = { ...live, saveKey: null };
    expect(rows(all(await propertyTree(fs), isFact("المعلن"))[0])[0].href).toBeNull();
  });
  it("the goods page draws the app's line: under the seller's name, from the listing's own copy", () => {
    const app = dart("ui/pages/listing_page.dart");
    expect(app).toContain("if (listing.ownerRatings case final RatingsSummary stars)");
    expect(app.indexOf("'المعلن: ${listing.ownerName}',")).toBeLessThan(app.indexOf("PublisherRatingLine(key: const ValueKey<String>('listingPublisherStars')"));
  });
});

describe("the publisher's row (PublisherLine) and its way through the ad (adPublisherHref)", () => {
  it("held to the Dart: the seller's and the advertiser's profile through the ad; the tap only where the door can answer", () => {
    const goods = dart("ui/pages/listing_page.dart");
    expect(goods).toContain("onTap: listing.id.isEmpty ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PublicProfilePage(door: ProfileDoor.listing, thing: listing.id))),");
    expect(goods).toContain("if (picture.isEmpty)\n            Icon(Icons.storefront_outlined,");
    expect(goods).toContain("key: const ValueKey<String>('listingPublisherAvatar'),");
    const home = dart("ui/pages/property_page.dart");
    expect(home).toContain("onTap: property.id.isEmpty || (mine && _publisherProfile == null)");
    expect(home).toContain("builder: (_) => PublicProfilePage(door: ProfileDoor.property, thing: property.id, initial: _publisherProfile, store: _profiles))),");
    expect(home).toContain("but the door resolves LIVE ads only");
    expect(home).toContain("url: _publisherProfile?.imageUrl ?? (bodyPicture.isNotEmpty ? bodyPicture : null) ?? me?.imageUrl ?? '',");
    expect(dart("data/api/public_profile_api.dart")).toContain("String get segment => 'by-$name';");
  });

  it("the way through: the ad's own door and id, only while it is live; none without an id", () => {
    expect(adPublisherHref("listing", "01890a5d-0001", true)).toBe("/people/by-listing/01890a5d-0001");
    expect(adPublisherHref("property", " p 1 ", true)).toBe("/people/by-property/p%201");
    expect(adPublisherHref("property", "p1", false)).toBeNull();
    expect(adPublisherHref("listing", null, true)).toBeNull();
    expect(adPublisherHref("listing", "  ", true)).toBeNull();
  });

  const row = (over: Partial<Parameters<typeof PublisherLine>[0]> = {}) => renderToStaticMarkup(createElement(PublisherLine, {
    href: "/people/by-property/p1", imageUrl: "https://img.example/a.webp", size: 36, mark: "person", stars: RATED,
    children: "مؤسسة العقار", ...over,
  }));

  it("with a way through: one link holding the photo, the name and the stars under it", () => {
    const html = row();
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('<a href="/people/by-property/p1"');
    expect(html.indexOf("<a ")).toBeLessThan(html.indexOf("data-publisher-photo"));
    expect(html.indexOf("data-publisher-stars")).toBeLessThan(html.indexOf("</a>"));
    expect(html).toContain("data-publisher-photo");
    expect(html).not.toContain("data-publisher-mark");
    expect(text(html)).toContain("مؤسسة العقار");
    expect(html).toContain('data-publisher-stars="rated"');
    expect(html.indexOf("data-publisher-name")).toBeLessThan(html.indexOf("data-publisher-stars"));
  });

  it("without one: the same row, no link; no photo: the row's own mark; no stars: none drawn; `after` beside the name", () => {
    const still = row({ href: null, imageUrl: "", mark: "shop", stars: null, after: createElement("i", { "data-after": "" }) });
    expect(still).not.toContain("<a ");
    expect(still).toContain('data-publisher-line="still"');
    expect(still).toContain('data-publisher-mark="shop"');
    expect(still).not.toContain("data-publisher-photo");
    expect(still).not.toContain("data-publisher-stars");
    expect(still.indexOf("data-publisher-name")).toBeLessThan(still.indexOf("data-after"));
    expect(row({ imageUrl: "  " })).toContain('data-publisher-mark="person"');
    // Each mark draws its own shape: the shop's front (listing_page.dart's storefront icon), the person (RemoteAvatar's Icons.person).
    const person = row({ imageUrl: "" });
    expect(still).toContain('d="M4 10v9');
    expect(still).not.toContain('d="M12 12a4.5');
    expect(person).toContain('d="M12 12a4.5');
    expect(person).not.toContain('d="M4 10v9');
  });
});
