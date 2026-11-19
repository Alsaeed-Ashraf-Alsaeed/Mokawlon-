// منصة مقاولون — what the owner's own page draws on the new backend (PILL-SIBLINGS, rev11's F3 and F5): no call or
// WhatsApp button to the owner's own number on the listing's page or the property's — the app's own page draws no
// contact bar for its owner (listing_page.dart and property_page.dart, `_isMine`) — and a banner that names who sees
// it as the build lets them: the seller alone on the new backend's sign-in, the seller or a moderator on Firebase's.
// Each page is called with its loader stood in, and what it returns is walked unrendered: every string it carries, in a
// prop or as text. The control puts the number back and the walk finds the link. Neither page draws a call or WhatsApp
// to anyone since the owner's 10 Nov 2026 rule («contact through the app only»), so the property's control is synthetic:
// its own tree, a call link put back where the buttons stood. The listing's view has no field for a number at all: its arm
// builds the owner's view from a row that carries the seller's number, finds it nowhere in the view, then rides it on the
// view under the name the page once drew, and the walk STILL finds none: the control that shows the walk can find a link
// is the property's.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cloneElement, createElement, isValidElement, type ReactElement, type ReactNode } from "react";

const state = vi.hoisted(() => ({ found: null as unknown, signIn: "api" as "api" | "firebase" }));
vi.mock("@/lib/data/listingPage", () => ({ loadListingPage: async () => state.found }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => state.signIn }));

import { ownListingDetail } from "@/lib/data/myListingDetail";
import { ownPropertyDetail } from "@/lib/data/myPropertyDetail";

/** Every string the tree carries, in a prop or as a child, without calling a component. */
function strings(node: unknown, out: string[] = []): string[] {
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const n of node) strings(n, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  for (const v of Object.values((node as { props: Record<string, unknown> }).props)) strings(v, out);
  return out;
}
const links = (tree: unknown) => strings(tree).filter((s) => s.startsWith("tel:") || s.includes("wa.me/"));

/** The tree with `add` drawn last inside the first element `pick` finds, as a page that drew it there would return it. */
function withChild(node: ReactNode, pick: (el: ReactElement) => boolean, add: ReactNode): { tree: ReactNode; added: boolean } {
  let added = false;
  const walk = (n: ReactNode): ReactNode => {
    if (Array.isArray(n)) return n.map(walk);
    if (!isValidElement(n)) return n;
    const el = n as ReactElement<{ children?: ReactNode }>;
    const kids = el.props.children;
    const list = Array.isArray(kids) ? kids : kids === undefined ? [] : [kids];
    if (!added && pick(el)) { added = true; return cloneElement(el, {}, ...list, add); }
    return kids === undefined ? el : cloneElement(el, {}, ...list.map(walk));
  };
  return { tree: walk(node), added };
}
const named = (name: string) => (el: ReactElement) => typeof el.type === "function" && el.type.name === name;

const NUMBER = "+966500000000";
const place = { city: "الرياض", district: null };
const LISTING = ownListingDetail({
  ownerId: "seller", id: "0b9d2c3e-5f61-4a7b-8c9d-0e1f2a3b4c5d", slug: "بلك-l4", status: "approved", reviewNote: "",
  dealStatus: "available", isActive: false, ownerVisible: true, postedAt: "2026-07-01T09:00:00.000Z", expiresAt: null,
  title: "بلك أسمنتي", description: "", categoryKey: "cement", offerType: "sale", offerGroup: "sale", contactPhone: NUMBER,
  condition: null, brand: "", model: "", quantity: 0, minOrder: 0, unitKey: null, unitRaw: null, price: 1200, priceUnit: null,
  priceNegotiable: false, vatIncluded: false, priceText: "", cityId: 1, districtId: null, locationUrl: "", deliveryScope: null,
  specs: {}, photos: [],
} as never, place);
const PROPERTY = ownPropertyDetail({
  id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "villa-sale-riyadh-7h3k9q", status: "approved", reviewNote: "",
  dealStatus: "available", isActive: false, ownerVisible: true, postedAt: "2026-03-04T09:00:00.000Z", expiresAt: null,
  licenceLapsed: false, title: "فيلا للبيع", description: "", propertyType: "villa", offerType: "sale", offerGroup: "sale",
  advertiserRole: "owner", contactPhone: NUMBER, cityId: 1, districtId: null, lat: null, lng: null, locationUrl: "",
  nationalAddress: "", area: 400, price: 2500000, priceNegotiable: false, adLicenseNumber: "7200012345",
  adLicenseExpiry: "2099-01-01", falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "",
  specs: {}, photos: [],
} as never, place);

const listingPage = async () => (await import("@/app/marketplace/[slug]/page")).default({ params: Promise.resolve({ slug: "x" }) } as never);
const propertyPage = async () => (await import("@/app/properties/[id]/page")).default({ params: Promise.resolve({ id: "x" }) } as never);

beforeEach(() => { state.signIn = "api"; });

describe("the owner's own page", () => {
  it("the listing's: hidden, its banner, and no call or WhatsApp — not even with the seller's number in the view", async () => {
    expect(LISTING.hidden?.status).toBe("paused");
    state.found = { kind: "page", view: LISTING };
    expect(links(await listingPage())).toEqual([]);
    // The owner's row carries the seller's number (for the form); the view built from it holds it nowhere.
    const digits = NUMBER.replace(/\D/g, "");
    expect(JSON.stringify(LISTING)).not.toContain(digits.slice(3));
    // The number ridden on the view under the name the page once drew (`contactDigits`, gone from its type), on the owner's
    // view and on everybody else's — a live listing with its id, so every door of the side card is drawn («مراسلة» among
    // them): still no link and no digits.
    const views = [{ ...LISTING, contactDigits: digits }, { ...LISTING, hidden: null, advertKey: "0b9d2c3e-5f61-4a7b-8c9d-0e1f2a3b4c5d", contactDigits: digits }];
    state.found = { kind: "page", view: views[1] };
    expect(strings(await listingPage())).toContain("مراسلة");
    for (const view of views) {
      state.found = { kind: "page", view };
      const tree = await listingPage();
      expect(links(tree)).toEqual([]);
      expect(strings(tree).some((t) => t.includes(digits.slice(3)))).toBe(false);
    }
  });

  it("the property's: hidden, and no call or WhatsApp to the owner's number, nor to any number — the control puts one back", async () => {
    expect(PROPERTY.hidden?.status).toBe("paused");
    state.found = { kind: "page", view: PROPERTY, similar: [] };
    const tree = await propertyPage();
    expect(links(tree)).toEqual([]);
    // A number in the view draws nothing either: «مراسلة» is the advert's one door (property_page.dart's `_contactBar`).
    state.found = { kind: "page", view: { ...PROPERTY, contactPhone: NUMBER }, similar: [] };
    expect(links(await propertyPage())).toEqual([]);
    // The synthetic control: the page's own tree with a call and a WhatsApp link drawn back in the rail's HiddenFromOwner,
    // where «واتساب المعلن» and «اتصال» stood, fails the walk.
    const back = withChild(tree, named("HiddenFromOwner"), [
      createElement("a", { key: "wa", href: `https://wa.me/${NUMBER.replace(/\D/g, "")}` }, "واتساب المعلن"),
      createElement("a", { key: "tel", href: `tel:${NUMBER}` }, "اتصال"),
    ]);
    expect(back.added).toBe(true);
    expect(links(back.tree)).toEqual([`https://wa.me/${NUMBER.replace(/\D/g, "")}`, `tel:${NUMBER}`]);
  });

  it("the listing's banner names who sees it as the build lets them", async () => {
    state.found = { kind: "page", view: LISTING };
    const api = strings(await listingPage());
    expect([api.includes("تراه لأنك صاحب الإعلان."), api.includes("تراه لأنك صاحب الإعلان أو أحد المشرفين.")]).toEqual([true, false]);
    state.signIn = "firebase";
    const firebase = strings(await listingPage());
    expect([firebase.includes("تراه لأنك صاحب الإعلان."), firebase.includes("تراه لأنك صاحب الإعلان أو أحد المشرفين.")]).toEqual([false, true]);
  });
});
