// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO HEART, NO «إخفاء المحتوى», NO REPORT MENU AND NO «مراسلة» ON ONE'S OWN ITEM (the app's f076ed889, 76c05aa7c, the review 4a785ea5e and
// its points A-C, d3f8016a9 / c680d72b9; pathwalk item 19; the owner, 23 Nov 2026: «nothing an owner cannot use on his own item»). On
// the property, goods-listing and sponsored-advert pages the heart, a moderator's red «إخفاء المحتوى», the report menu and «مراسلة»,
// and on a project the bookmark and the «إخفاء المحتوى», make no sense aimed at oneself, and the page is one cached page for every
// visitor, so who is looking is decided in the browser by the owner-only read (HiddenFromOwner). Held by value: each page is run
// with its server read stood in and its tree walked unrendered; each such control must sit inside a HiddenFromOwner that WAITS for
// the answer (the app's `ownHeld`: nothing for the moment before the server says it is not the visitor's, and no longer than 3 s:
// the hold's own clock is ownHold.test.ts's), asked by the item's own id, EXCEPT «مراسلة», a buyer's main action: it is drawn at once
// and hidden when the server says «yours» (the app lane's change of mind of 23 Nov 2026 about part B of d3f8016a9: the Dart in this
// tree still holds the bar, so no pin here reads the bar's held rule). CONTROLS: «مراسلة» does not wait; the project page's report
// menu is NOT held either, as the app's project page holds back only its bookmark and its takedown.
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
import { ModeratorRead, ModeratorTakedown } from "@/components/ModeratorTakedown";
import { SaveToggle } from "@/components/SaveToggle";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { OWN_HOLD_MS, drawsBesideOwner } from "@/lib/models/ownAdvert";

const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (f: string) => readFileSync(join(ROOT, "mobile-app/lib", f), "utf8");

type El = ReactElement<Record<string, unknown>>;
interface Found { what: string; owned: unknown; waits: unknown; early: unknown; inside: boolean; reads: boolean }

/** Every heart, bookmark, takedown, report menu and «مراسلة» in the unrendered tree, with the nearest HiddenFromOwner it is drawn inside,
 *  and whether a `ModeratorRead` stands above it: the component itself, by identity, so a local stand-in of the same name is none. */
function controls(n: unknown, hidden: El | null = null, out: Found[] = [], reader = false): Found[] {
  if (Array.isArray(n)) { for (const c of n) controls(c, hidden, out, reader); return out; }
  if (!isValidElement(n)) return out;
  const el = n as El;
  const what =
    el.type === SaveToggle ? "save"
      : el.type === ModeratorTakedown ? "takedown"
        : el.type === StartChatApi ? "chat"
          : el.type === ReportOrBlock ? "report"
            : null;
  if (what) out.push({ what, owned: hidden?.props.owned ?? null, waits: hidden?.props.waits ?? false, early: hidden?.props.readsEarly ?? false, inside: hidden !== null, reads: reader });
  const inside = el.type === HiddenFromOwner ? el : hidden;
  const reading = reader || el.type === ModeratorRead;
  for (const v of Object.values(el.props)) if (Array.isArray(v) || isValidElement(v)) controls(v, inside, out, reading);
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

/**
 * What each page draws that makes no sense aimed at oneself, written out: the set the walk must find, by the id each asks by, and
 * whether it is held back until the server has said whose the item is (`waits`), and whether it is mounted at once, drawing nothing, so its own
 * saved-list read goes out beside the owner-only read (`early`: the heart and the bookmark alone; round 16's review, INT-L2). «مراسلة» and the project's report menu are the
 * two that are not: «مراسلة» is a buyer's main action (drawn at once, hidden on «yours»), and the app's project `ModerationMenu`
 * stays `!_isOwner && !_mineOnServer`.
 */
const SELF_AIMED: Record<keyof typeof PAGES, { what: string; owned: Record<string, string>; waits: boolean; reads?: boolean; early?: boolean }[]> = {
  property: [
    { what: "save", owned: { propertyId: ID }, waits: true, early: true }, { what: "takedown", owned: { propertyId: ID }, waits: true, reads: true },
    { what: "report", owned: { propertyId: ID }, waits: true }, { what: "chat", owned: { propertyId: ID }, waits: false },
  ],
  listing: [
    { what: "save", owned: { listingId: ID }, waits: true, early: true }, { what: "takedown", owned: { listingId: ID }, waits: true, reads: true },
    { what: "report", owned: { listingId: ID }, waits: true }, { what: "chat", owned: { listingId: ID }, waits: false },
  ],
  ad: [
    { what: "takedown", owned: { adId: ID }, waits: true, reads: true }, { what: "report", owned: { adId: ID }, waits: true },
    { what: "chat", owned: { adId: ID }, waits: false },
  ],
  request: [
    { what: "save", owned: { requestId: ID }, waits: true, early: true }, { what: "takedown", owned: { requestId: ID }, waits: true, reads: true },
    { what: "report", owned: { requestId: ID }, waits: false },
  ],
};

describe("the app's rule", () => {
  it("none of the heart, the bookmark, the takedown and the report menu is drawn on one's own item, by the row or by the server's word, while the server has not answered and the hold has not run out", () => {
    const property = dart("ui/pages/property_page.dart");
    const listing = dart("ui/pages/listing_page.dart");
    const sponsored = dart("ui/pages/sponsored_ad_page.dart");
    const project = dart("ui/pages/full_asked_service_page.dart");
    expect(property).toContain("if (!ownHeld && !_own) SavePropertyButton(property: property),");
    expect(listing).toContain("if (!ownHeld && !_own) SaveListingButton(listing: listing),");
    expect(project).toContain("if (!ownHeld && !(_isOwner || _mineOnServer)) SaveRequestButton(askedService: widget.askedService, size: 21.r),");
    // The report menu waits with the heart on the three adverts' pages.
    for (const [name, page] of [["property", property], ["listing", listing], ["sponsored", sponsored]] as const) {
      expect(page, name).toMatch(/if \(!ownHeld && !_own\)\s+ModerationMenu\(/);
      // «مراسلة» is NOT behind the hold: it draws at once and goes on «yours» (the app's own_hold.dart says so). The bar is the
      // page's `_contactBar()`, below a review bar when one is handed in, and only the row's own owner (`_own`) takes it away: the
      // whole line, so putting `ownHeld ||` back in front of `_own` turns this red (Opus review 2, L5, mutant DH3).
      expect(page, name).toContain("bottomNavigationBar: widget.reviewBar ?? (_own ? null : _contactBar()),");
      expect(page, name).toMatch(/if \(!ownHeld && !_own\)\s+ModeratorTakedownButton\(/);
      // Nobody signed in has nothing of his own to wait for: the hold never starts for him.
      expect(page, name).toContain("if (cubit.phone.isNotEmpty) startOwnHold();");
      expect(page, name).toContain("releaseOwnHold();");
      expect(page, name).toMatch(/with ReadsAgainWhenShown<\w+>, OwnHold<\w+> \{/);
    }
    expect(project).toMatch(/if \(!ownHeld && !\(_isOwner \|\| _mineOnServer\)\)\s+ModeratorTakedownButton\(/);
    expect(project).toContain("if (!isGuestUser) startOwnHold();");
    expect(project).toContain("releaseOwnHold();");
    expect(project).toMatch(/with ReadsAgainWhenShown<\w+>, OwnHold<\w+> \{/);
    // CONTROL: the project's report menu is not behind the hold.
    expect(project).toMatch(/if \(!_isOwner && !_mineOnServer\)\s+ModerationMenu\(/);
  });

  it("the hold is the app's own_hold.dart: 3 s, ended by the answer or by the silence, and the answer is the last word", () => {
    const hold = dart("ui/widgets/own_hold.dart");
    expect(hold).toContain("const Duration kOwnHoldFor = Duration(seconds: 3);");
    expect(OWN_HOLD_MS).toBe(3000);
    expect(hold).toContain("mixin OwnHold<T extends StatefulWidget> on State<T> {");
    // The doc that says «مراسلة» is not held (a doc anchor beside the code line pinned on each page's bar).
    expect(hold).toContain("/// «مراسلة» is NOT held (the owner, via the coordinator, 23 Nov 2026)");
    expect(hold).toContain("_ownHoldTimer = Timer(kOwnHoldFor, () {");
    expect(hold).toContain("if (mounted && _ownHeld) setState(() => _ownHeld = false);");
    // The answer cancels the timer; a late answer sets the page's own flag (`_mineOnServer`), which no timer undoes.
    expect(hold).toMatch(/void releaseOwnHold\(\) \{\s+_ownHoldTimer\?\.cancel\(\);\s+_ownHeld = false;/);
    expect(hold).toMatch(/void dispose\(\) \{\s+_ownHoldTimer\?\.cancel\(\);/);
  });

  it("a failed read is «not his», what waits waits only for the first answer, and the silence ends the wait but never the answer", () => {
    for (const waits of [false, true]) {
      expect([true, false].map((answer) => drawsBesideOwner(answer, waits)), `waits ${waits}`).toEqual([false, true]);
      // The answer is the last word, hold over or not.
      expect([true, false].map((answer) => drawsBesideOwner(answer, waits, true)), `waits ${waits}, hold over`).toEqual([false, true]);
    }
    expect([drawsBesideOwner(null, false), drawsBesideOwner(null, true)]).toEqual([true, false]);
    // The hold over, no answer: drawn as for a stranger's.
    expect([drawsBesideOwner(null, false, true), drawsBesideOwner(null, true, true)]).toEqual([true, true]);
  });
});

describe("each page, walked: what makes no sense on one's own item waits for the owner-only read, by the item's own id", () => {
  for (const [name, page] of Object.entries(PAGES) as [keyof typeof PAGES, () => Promise<unknown>][]) {
    it(`the ${name}'s page`, async () => {
      const found = controls(await page());
      // CONTROL: the walk found what the page draws, each of them, and nothing else.
      expect(found.map((c) => c.what).sort(), name).toEqual(SELF_AIMED[name].map((c) => c.what).sort());
      for (const want of SELF_AIMED[name]) {
        // `reads`: the takedown stands under the page's ModeratorRead (B1 asked beside the owner-only read, the Opus review of hG L3 and
        // of batch P, L2), the component itself; nothing else on the page does.
        expect(found.find((c) => c.what === want.what), `${name}: ${want.what}`).toEqual({ ...want, reads: want.reads ?? false, early: want.early ?? false, inside: true });
      }
    });
  }

  it("CONTROL: «مراسلة» does not wait, so a buyer never waits on it (the app lane, 23 Nov 2026)", async () => {
    for (const name of ["property", "listing", "ad"] as const) {
      const chat = controls(await PAGES[name]()).filter((c) => c.what === "chat");
      expect(chat.map((c) => [c.inside, c.waits]), name).toEqual([[true, false]]);
    }
  });

  it("CONTROL: the project's report menu does not wait, as the app's does not (a project's bookmark and takedown are all it holds back)", async () => {
    const report = controls(await PAGES.request()).filter((c) => c.what === "report");
    expect(report.map((c) => [c.inside, c.waits])).toEqual([[true, false]]);
  });
});
