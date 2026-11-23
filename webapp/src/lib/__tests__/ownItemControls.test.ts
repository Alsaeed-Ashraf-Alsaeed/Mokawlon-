// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO HEART AND NO «إخفاء المحتوى» ON ONE'S OWN ITEM (the app's f076ed889, 76c05aa7c and the review 4a785ea5e; pathwalk item 19; the
// owner, 23 Nov 2026: «nothing an owner cannot use on his own item»). On the property, goods-listing, sponsored-advert and project
// pages the heart (the bookmark, on a project) and a moderator's red «إخفاء المحتوى» make no sense aimed at oneself, and the
// page is one cached page for every visitor, so who is looking is decided in the browser by the owner-only read
// (HiddenFromOwner). Held by value: each page is run with its server read stood in and its tree walked unrendered; each control
// must sit inside a HiddenFromOwner that WAITS for the answer (the app's `_ownKnown`: nothing for the moment before the server
// says it is not the visitor's), asked by the item's own id. The contact stays drawn until the answer says it is theirs, so a
// buyer never waits on «مراسلة» (CONTROL: that one does not wait).
import { describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/listingPage", () => ({ loadListingPage: async () => state.found }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/data/adSurfaces", () => ({ loadAdPage: async () => state.found }));
vi.mock("@/lib/data/requestPage", () => ({ loadRequestPage: async () => state.found }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));

import { HiddenFromOwner } from "@/components/HiddenFromOwner";
import { ModeratorTakedown } from "@/components/ModeratorTakedown";
import { SaveToggle } from "@/components/SaveToggle";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { drawsBesideOwner } from "@/lib/models/ownAdvert";

const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (f: string) => readFileSync(join(ROOT, "mobile-app/lib", f), "utf8");

type El = ReactElement<Record<string, unknown>>;
interface Found { what: string; owned: unknown; waits: unknown; inside: boolean }

/** Every heart, bookmark, takedown and «مراسلة» in the unrendered tree, with the nearest HiddenFromOwner it is drawn inside. */
function controls(n: unknown, hidden: El | null = null, out: Found[] = []): Found[] {
  if (Array.isArray(n)) { for (const c of n) controls(c, hidden, out); return out; }
  if (!isValidElement(n)) return out;
  const el = n as El;
  const what = el.type === SaveToggle ? "save" : el.type === ModeratorTakedown ? "takedown" : el.type === StartChatApi ? "chat" : null;
  if (what) out.push({ what, owned: hidden?.props.owned ?? null, waits: hidden?.props.waits ?? false, inside: hidden !== null });
  const inside = el.type === HiddenFromOwner ? el : hidden;
  for (const v of Object.values(el.props)) if (Array.isArray(v) || isValidElement(v)) controls(v, inside, out);
  return out;
}

const PAGES = {
  property: async () => {
    const { detailFromCore } = await import("@/lib/models/propertyDetail");
    state.found = { kind: "page", similar: [], view: detailFromCore({
      id: ID, slug: "villa-sale-riyadh-7h3k9q", title: "فيلا للبيع", description: "وصف", propertyType: "villa", offerType: "sale",
      offerGroup: "sale", advertiserRole: "owner", cityId: 1, regionId: 1, districtId: null, districtRaw: "",
      nationalAddress: "", locationUrl: "", area: 400, price: 2500000, priceNegotiable: false, dealStatus: null, adLicenseNumber: "7200012345",
      adLicenseExpiry: "2099-01-01", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {},
      images: [], postedAt: "2026-03-04T09:00:00.000Z", advertiserName: "", views: 0,
    } as never, { city: "الرياض", district: null }, null) };
    return (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "villa-sale-riyadh-7h3k9q" }) } as never);
  },
  listing: async () => {
    const { listingDetailFromCore } = await import("@/lib/models/listingDetail");
    state.found = { kind: "page", view: listingDetailFromCore({
      id: ID, slug: "asmant-riyadh-7h3k9q", title: "أسمنت مقاوم", description: "وصف", categoryKey: "cement", offerType: "sale",
      offerGroup: "sale", condition: "used", brand: "", model: "", quantity: 50, minOrder: 5, unitKey: "طن", unitRaw: null, price: 22,
      priceText: "", priceUnit: "perUnit", priceNegotiable: false, vatIncluded: false, cityId: 1, regionId: 1, districtId: null,
      districtRaw: "", deliveryScope: "city", deliveryAvailable: true, dealStatus: "available", locationUrl: "",
      specs: {}, images: ["https://files.mokawlon.com/x.webp"], postedAt: "2026-03-04T09:00:00.000Z",
    } as never, { city: "الرياض", district: null }) };
    return (await import("@/app/marketplace/[slug]/page")).default({ params: Promise.resolve({ slug: "asmant-riyadh-7h3k9q" }) } as never);
  },
  ad: async () => {
    const { adDetailFromCore } = await import("@/lib/models/adDetail");
    state.found = { kind: "page", view: adDetailFromCore({
      id: ID, slug: "khasm-al-azl-7h3k", title: "خصم على العزل", details: "تفاصيل", kind: "offering", cityId: 1, regionId: 1,
      districtId: null, districtRaw: "", price: 500, priceText: "٥٠٠ ريال", postedAt: "2026-09-01T07:00:00.000Z", expiresAt: null,
      coverImage: null, tradeIds: [], locationUrl: "", images: [],
    } as never, { trades: [], place: null }) };
    return (await import("@/app/ads/[id]/page")).default({ params: Promise.resolve({ id: "khasm-al-azl-7h3k" }) } as never);
  },
  request: async () => {
    const { requestDetailFromCore } = await import("@/lib/models/requestDetail");
    state.found = { kind: "page", view: requestDetailFromCore({
      id: ID, slug: "sabaka-riyadh", details: "ترميم دورة مياه", cityId: 1, regionId: 1, districtId: null, projectTypeKey: null,
      contractScope: null, budgetMin: 5000, budgetMax: 9000, isUrgent: false, status: "open", applicationsCount: 0, views: 0,
      publishedAt: "2026-10-20T09:00:00.000Z", specs: {}, trades: [7], sitePhotos: ["https://x/a.webp"], inspirationPhotos: [],
      posterFirstName: "سعد", posterImageUrl: null, customerBlockedByCaller: false, posterRating: { average: null, count: 0 },
      posterReviews: { items: [], nextCursor: null }, cancelledAt: null, siteLocation: null,
    } as never, { trades: ["سباك"], city: "الرياض" }) };
    return (await import("@/app/requests/[slug]/page")).default({ params: Promise.resolve({ slug: "sabaka-riyadh" }) } as never);
  },
};

/** What each page draws that makes no sense aimed at oneself, written out: the set the walk must find, by the id each asks by. */
const SELF_AIMED: Record<keyof typeof PAGES, { what: string; owned: Record<string, string> }[]> = {
  property: [{ what: "save", owned: { propertyId: ID } }, { what: "takedown", owned: { propertyId: ID } }],
  listing: [{ what: "save", owned: { listingId: ID } }, { what: "takedown", owned: { listingId: ID } }],
  ad: [{ what: "takedown", owned: { adId: ID } }],
  request: [{ what: "save", owned: { requestId: ID } }, { what: "takedown", owned: { requestId: ID } }],
};

describe("the app's rule", () => {
  it("none of the heart, the bookmark and the takedown is drawn on one's own item, by the row or by the server's word, until the server has answered", () => {
    const property = dart("ui/pages/property_page.dart");
    expect(property).toContain("if (_ownKnown && !_own) SavePropertyButton(property: property),");
    expect(property).toContain("bool get _ownKnown => _isMine || _ownAnswered || context.read<PropertiesCubit>().phone.isEmpty;");
    expect(dart("ui/pages/listing_page.dart")).toContain("if (_ownKnown && !_own) SaveListingButton(listing: listing),");
    expect(dart("ui/pages/sponsored_ad_page.dart")).toContain("bool get _ownKnown => _isMine || _ownAnswered || context.read<SponsoredCubit>().phone.isEmpty;");
    const project = dart("ui/pages/full_asked_service_page.dart");
    expect(project).toContain("if (_ownKnown && !(_isOwner || _mineOnServer)) SaveRequestButton(askedService: widget.askedService, size: 21.r),");
    for (const page of [property, dart("ui/pages/listing_page.dart"), dart("ui/pages/sponsored_ad_page.dart"), project]) {
      expect(page).toContain("if (_ownKnown && ");
      expect(page).toContain("ModeratorTakedownButton(");
    }
  });

  it("a failed read is «not his», and what waits waits only for the first answer", () => {
    for (const waits of [false, true]) {
      expect([true, false].map((answer) => drawsBesideOwner(answer, waits)), `waits ${waits}`).toEqual([false, true]);
    }
    expect([drawsBesideOwner(null, false), drawsBesideOwner(null, true)]).toEqual([true, false]);
  });
});

describe("each page, walked: its heart, bookmark and takedown wait for the owner-only read, by the item's own id", () => {
  for (const [name, page] of Object.entries(PAGES) as [keyof typeof PAGES, () => Promise<unknown>][]) {
    it(`the ${name}'s page`, async () => {
      const found = controls(await page()).filter((c) => c.what !== "chat");
      // CONTROL: the walk found what the page draws, each of them.
      expect(found.map((c) => c.what).sort(), name).toEqual(SELF_AIMED[name].map((c) => c.what).sort());
      for (const want of SELF_AIMED[name]) {
        expect(found.find((c) => c.what === want.what), `${name}: ${want.what}`).toEqual({ ...want, waits: true, inside: true });
      }
    });
  }

  it("CONTROL: «مراسلة» does not wait, so a buyer never waits on it", async () => {
    for (const name of ["property", "listing"] as const) {
      const chat = controls(await PAGES[name]()).filter((c) => c.what === "chat");
      expect(chat.map((c) => [c.inside, c.waits]), name).toEqual([[true, false]]);
    }
  });
});
