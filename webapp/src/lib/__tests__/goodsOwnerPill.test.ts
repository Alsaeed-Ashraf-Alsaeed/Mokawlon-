// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A goods page's headline to its own seller (listing_page.dart `_headline`): the app draws the seller's own pill
// (ListingStatusPill, listing_card.dart) where everyone else sees where the deal stands — `if (_isMine)` the pill, the
// deal's word only `!_isMine`. On the new backend a page of a listing the board does not show reaches its seller alone, so
// the pill is drawn on the server; on one the board shows, the server draws the visitor's chip and the browser asks whose
// it is (DealOrOwnerChip, whose swap dealOrOwnerChip.test.ts drives). The words and the order are read from the Dart.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({ found: null as unknown, signIn: "api" as "api" | "firebase" }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => state.signIn }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/listingPage", () => ({ loadListingPage: async () => state.found }));
vi.mock("@/components/chat/StartChatApi", () => ({
  StartChatApi: ({ children }: { children: ReactNode }) => createElement("x-start-chat", null, children),
}));
// The island stood in, so the test sees which chip the server hands it for each side.
vi.mock("@/components/marketplace/DealOrOwnerChip", () => ({
  DealOrOwnerChip: ({ owned, deal, owner }: { owned: { listingId: string }; deal: ReactNode; owner: ReactNode }) =>
    createElement("x-deal-or-owner", { "data-listing": owned.listingId }, createElement("x-deal", null, deal), createElement("x-owner", null, owner)),
}));
vi.mock("next/image", () => ({ default: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }) }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/marketplace/x",
  useSearchParams: () => new URLSearchParams(),
}));

import ListingPage from "@/app/marketplace/[slug]/page";
import { ownListingDetail } from "@/lib/data/myListingDetail";
import { listingDetailFromCore, ownerPillOf, whyHidden, type HiddenStatus, type ListingDetailView } from "@/lib/models/listingDetail";
import { listingFromJson, sellerStatusOf } from "@/lib/models/listing";

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (f: string) => readFileSync(join(ROOT, "mobile-app/lib", f), "utf8");
const PILL = dart("ui/widgets/marketplace/listing_card.dart").slice(dart("ui/widgets/marketplace/listing_card.dart").indexOf("class ListingStatusPill"));
const ID = "0b9d2c3e-5f61-4a7b-8c9d-0e1f2a3b4c5d";
const NOW = Date.parse("2026-11-19T12:00:00.000Z");

/** The seller's own row (core's myListing), in the state given. */
const mine = (over: Record<string, unknown> = {}) => ({
  id: ID, slug: "بلك-l4", status: "approved", reviewNote: "", dealStatus: "available", isActive: true, ownerVisible: true,
  postedAt: "2026-11-01T09:00:00.000Z", expiresAt: null, title: "بلك أسمنتي", description: "", categoryKey: "cement",
  offerType: "sale", offerGroup: "sale", contactPhone: null, condition: null, brand: "", model: "", quantity: 0, minOrder: 0,
  unitKey: null, unitRaw: null, price: 1200, priceUnit: null, priceNegotiable: false, vatIncluded: false, priceText: "",
  cityId: 1, districtId: null, locationUrl: "", deliveryScope: null, specs: {}, photos: [], views: 0, ...over,
});
const place = { city: "الرياض", district: null };
const own = (over: Record<string, unknown>) => ownListingDetail(mine(over) as never, place, NOW);
/** A listing the board shows (core's H3), as everyone's page. */
const live = (dealStatus: string): ListingDetailView => listingDetailFromCore({
  id: ID, slug: "asmant", title: "أسمنت مقاوم", description: "", categoryKey: "cement", offerType: "sale", offerGroup: "sale",
  condition: null, brand: "", model: "", quantity: 0, minOrder: 0, unitKey: null, unitRaw: null, price: 22, priceText: "",
  priceUnit: null, priceNegotiable: false, vatIncluded: false, cityId: 1, regionId: 1, districtId: null, districtRaw: null,
  deliveryScope: null, deliveryAvailable: false, dealStatus, locationUrl: "", specs: {}, images: [], postedAt: "2026-11-01T09:00:00.000Z",
  views: 0, sellerName: "", sellerImageUrl: null, sellerRatings: null,
} as never, place);

const draw = async (view: ListingDetailView) => {
  state.found = { kind: "page", view };
  return renderToStaticMarkup(await ListingPage({ params: Promise.resolve({ slug: "x" }) }));
};
/** The side card's headline row: from the card's first chip to the title. */
const headline = (html: string) => html.slice(0, html.indexOf("<h1"));
const pillOf = (html: string) => headline(html).match(/<span data-owner-pill="true" class="([^"]*)">([^<]*)<\/span>/);

beforeEach(() => { state.signIn = "api"; });

describe("the app's headline and its pill, read from the Dart", () => {
  it("the seller sees their pill and not the deal's word; everyone else the deal's word", () => {
    const page = dart("ui/pages/listing_page.dart");
    expect(page).toContain("if (_isMine) ListingStatusPill(listing: listing),");
    expect(page).toContain("if (listing.dealStatus != ListingDealStatus.available && !_isMine)");
  });

  it("the pill's words and inks, in the pill's order: the review, the sale, an ended run, the pause, «منشور»", () => {
    const steps = [
      "if (listing.status == ListingStatus.rejected) {", "ink = const Color(0xFFB3261E);",
      "} else if (listing.status == ListingStatus.pending) {", "ink = const Color(0xFFB8860B);",
      "} else if (listing.dealStatus == ListingDealStatus.sold) {", "ink = AppTheme.textSecondary;",
      "} else if (listing.isRunEnded) {", `label = '${ownerPillOf("ended").label}';`, "ink = const Color(0xFFB3261E);",
      "} else if (!listing.isActive) {", `label = '${ownerPillOf("paused").label}';`, "ink = AppTheme.textSecondary;",
      "} else {", "label = listing.status.label;", "ink = AppTheme.accent;",
    ];
    let at = 0;
    for (const step of steps) {
      const next = PILL.indexOf(step, at);
      expect(next, step).toBeGreaterThanOrEqual(0);
      at = next + step.length;
    }
  });

  it("each reason the board gives is its pill, in the app's ink", () => {
    const cases: [HiddenStatus | null, string, string][] = [
      ["rejected", "مرفوض", "red"], ["pending", "قيد المراجعة", "amber"], ["sold", "تم البيع", "muted"],
      ["ended", "منتهي الصلاحية", "red"], ["paused", "متوقف مؤقتاً", "muted"], ["held", "منشور", "accent"],
      ["notMoved", "منشور", "accent"], [null, "منشور", "accent"],
    ];
    for (const [hidden, label, tone] of cases) expect(ownerPillOf(hidden), String(hidden)).toEqual({ label, tone });
  });

  it("the pill read from why a listing is hidden is the pill «إعلاناتي» reads from the listing (sellerStatusOf)", () => {
    const rows = [
      { status: "rejected" }, { status: "pending" }, { status: "pending", dealStatus: "sold" }, { dealStatus: "sold" },
      { dealStatus: "sold", isActive: false }, { expiresAt: "2026-11-02T00:00:00.000Z" },
      { expiresAt: "2026-11-02T00:00:00.000Z", isActive: false }, { isActive: false }, { isActive: false, dealStatus: "reserved" },
      { dealStatus: "reserved" }, {},
    ];
    for (const row of rows) {
      const l = listingFromJson({ status: "approved", isActive: true, dealStatus: "available", expiresAt: "", ...row }, "x");
      expect(ownerPillOf(whyHidden(l, NOW)).label, JSON.stringify(row)).toBe(sellerStatusOf(l, NOW).label);
    }
  });
});

describe("the goods page's headline", () => {
  it("the seller's own view on the new backend: their pill in the deal's place, never «محجوز» or «تم البيع» beside it", async () => {
    const cases: [Record<string, unknown>, string, string][] = [
      [{ dealStatus: "sold" }, "تم البيع", "bg-tint text-ink-muted"],
      [{ dealStatus: "reserved", isActive: false }, "متوقف مؤقتاً", "bg-tint text-ink-muted"],
      [{ status: "pending", dealStatus: "reserved" }, "قيد المراجعة", "bg-amber-500/12 text-amber-700"],
      [{ status: "rejected" }, "مرفوض", "bg-red-50 text-red-700"],
      [{ expiresAt: "2026-11-02T00:00:00.000Z" }, "منتهي الصلاحية", "bg-red-50 text-red-700"],
    ];
    for (const [over, label, ink] of cases) {
      const view = own(over);
      expect(view.hidden, label).not.toBeNull();
      const html = await draw(view);
      const pill = pillOf(html);
      expect(pill?.[2], label).toBe(label);
      expect(pill?.[1], label).toContain(ink);
      expect(headline(html), label).not.toContain("data-deal-chip");
      expect(headline(html), label).not.toContain("x-deal-or-owner");
    }
  });

  it("a listing the board shows: the server draws the visitor's chip and hands the browser the seller's «منشور»", async () => {
    const reserved = headline(await draw(live("reserved")));
    expect(reserved).toContain(`<x-deal-or-owner data-listing="${ID}"><x-deal><span data-deal-chip="true" class="rounded-full bg-amber-500/12 px-3 py-1 text-xs font-bold text-amber-700">محجوز</span></x-deal>`);
    expect(reserved).toMatch(/<x-owner><span data-owner-pill="true" class="[^"]*bg-accent\/10 text-accent[^"]*">منشور<\/span><\/x-owner>/);
    // Available: no word for the visitor, the same «منشور» for the seller.
    const available = headline(await draw(live("available")));
    expect(available).toContain("<x-deal></x-deal>");
    expect(available).toMatch(/<x-owner><span data-owner-pill="true"[^>]*>منشور<\/span><\/x-owner>/);
  });

  it("on Firebase's sign-in nothing is asked and nobody's pill is drawn: the deal's word, as before", async () => {
    state.signIn = "firebase";
    const html = headline(await draw({ ...own({ dealStatus: "sold" }) }));
    expect(html).toContain("data-deal-chip");
    expect(html).toContain("تم البيع");
    expect(html).not.toContain("data-owner-pill");
    expect(html).not.toContain("x-deal-or-owner");
  });
});
