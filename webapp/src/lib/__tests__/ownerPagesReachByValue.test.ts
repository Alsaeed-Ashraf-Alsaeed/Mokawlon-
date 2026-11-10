// منصة مقاولون — every way to reach somebody that an advert's page or a contractor's profile DRAWS is drawn inside
// HiddenFromOwner (PRE-2d, rev11's P-a on PRE-2). Held by value: each of the four pages is run with its server reads
// stood in, on the new backend's build, and rendered; then every link the HTML carries whose address is a call
// (`tel:`) or WhatsApp (`wa.me/`), and every chat starter, must sit inside the marker HiddenFromOwner is drawn as.
// A link built by a helper, a constant, or a component of its own is caught the same as one written inline, because
// what is read is the address the page drew, not how its source spells it (hiddenFromOwner.test.ts's pin reads the
// spelling, and finds which pages there are). And a link counts by the NUMBER it carries as well as by its scheme
// (rev11's PP-a): `whatsapp://send?phone=…`, as the app writes its WhatsApp links, `api.whatsapp.com/send` and `sms:`
// each passed a walk that knew only `tel:` and `wa.me/`. Only links are read: the profile's JSON-LD `telephone` sits
// outside the marker by design.
//
// Stood in: the loaders (a public view, with its number), the sign-in mode, the visitor's phone; HiddenFromOwner and
// the two chat starters as markers; ContactLead as what it draws on the server (its children: the lead counter is a
// client-only wrapper); ModerationMenu as nothing (a moderator's menu, which draws no contact); and the three that make
// no sense aimed at yourself on your own profile — the invitation to bid, «حفظ», report or block (PRE-2c) — as markers,
// held on the contractor's page the same way. Nothing else.
import { describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const state = vi.hoisted(() => ({ found: null as unknown }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => "api" }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/listingPage", () => ({ loadListingPage: async () => state.found }));
vi.mock("@/lib/data/propertyPage", () => ({ loadPropertyPage: async () => state.found }));
vi.mock("@/lib/data/adSurfaces", () => ({ loadAdPage: async () => state.found }));
vi.mock("@/lib/data/contractorPage", () => ({ loadContractorPage: async () => state.found, relatedContractors: async () => [] }));
vi.mock("@/components/HiddenFromOwner", () => ({
  HiddenFromOwner: ({ owned, children }: { owned: unknown; children: ReactNode }) =>
    createElement("x-hidden-from-owner", { "data-owned": JSON.stringify(owned) }, children),
}));
vi.mock("@/components/chat/StartChatApi", () => ({ StartChatApi: () => createElement("x-start-chat") }));
vi.mock("@/components/chat/StartChatButton", () => ({ StartChatButton: () => createElement("x-start-chat") }));
vi.mock("@/components/ContactLead", () => ({ ContactLead: ({ children }: { children: ReactNode }) => createElement("div", null, children) }));
vi.mock("@/components/ModerationMenu", () => ({ ModerationMenu: () => null }));
vi.mock("@/components/InviteToBid", () => ({ InviteToBid: () => createElement("x-self-aimed", { "data-what": "invite" }) }));
vi.mock("@/components/SaveToggle", () => ({ SaveToggle: () => createElement("x-self-aimed", { "data-what": "save" }) }));
vi.mock("@/components/ReportOrBlock", () => ({ ReportOrBlock: () => createElement("x-self-aimed", { "data-what": "report" }) }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

// Declared in backend/etl/fixtures/known-numbers.txt. Two, so the profile's WhatsApp link carries a number of its own.
const NUMBER = "+966500000000";
const WHATSAPP = "+966500000001";
const DIGITS = [NUMBER, WHATSAPP].map((n) => n.slice(4));
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";

/** An async server component's output, awaited, all the way down; anything else is left to React. */
async function resolved(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolved));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<{ children?: ReactNode }>;
  if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
    return resolved(await (el.type as (p: unknown) => Promise<ReactNode>)(el.props));
  }
  if (el.props.children === undefined) return el;
  return { ...el, props: { ...el.props, children: await resolved(el.props.children) } } as ReactElement;
}
async function html(page: () => Promise<ReactNode>): Promise<string> {
  return renderToStaticMarkup(await resolved(await page()) as ReactElement);
}

/** Each way to reach somebody in the HTML, and whether it sits inside the marker: a tag walk, depth counted. A link is
 *  one by its scheme or by carrying a stood-in number's digits, whatever its scheme. With `selfAimed`, the profile's
 *  three that make no sense aimed at yourself as well. */
function reaches(markup: string, selfAimed = false): { what: string; hidden: boolean }[] {
  const out: { what: string; hidden: boolean }[] = [];
  let depth = 0;
  for (const m of markup.matchAll(/<(\/?)([a-z][a-z0-9-]*)([^>]*)>/g)) {
    const [, closing, tag, attrs] = m;
    if (tag === "x-hidden-from-owner") { depth += closing ? -1 : 1; continue; }
    if (closing) continue;
    if (tag === "x-start-chat") out.push({ what: "chat", hidden: depth > 0 });
    if (selfAimed && tag === "x-self-aimed") out.push({ what: /data-what="(\w+)"/.exec(attrs)![1], hidden: depth > 0 });
    const href = /\shref="([^"]*)"/.exec(attrs)?.[1] ?? "";
    // A link with no number in it (a share to WhatsApp, say) reaches nobody.
    const carries = DIGITS.some((d) => href.includes(d));
    const what = href.startsWith("tel:") ? "call"
      : href.includes("wa.me/") || (carries && href.includes("whatsapp")) ? "whatsapp"
      : carries ? "number" : null;
    if (what) out.push({ what, hidden: depth > 0 });
  }
  expect(depth, "the marker's tags did not balance").toBe(0);
  return out;
}

const PAGES = {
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
  ad: async () => {
    const { adDetailFromCore } = await import("@/lib/models/adDetail");
    state.found = { kind: "page", view: adDetailFromCore({
      id: ID, slug: "khasm-al-azl-7h3k", title: "خصم على العزل", details: "تفاصيل", kind: "offering", cityId: 1, regionId: 1,
      districtId: null, districtRaw: "", price: 500, priceText: "٥٠٠ ريال", postedAt: "2026-09-01T07:00:00.000Z", expiresAt: null,
      coverImage: null, tradeIds: [], locationUrl: "", images: [],
    } as never, { trades: [], place: null }) };
    return (await import("@/app/ads/[id]/page")).default({ params: Promise.resolve({ id: "khasm-al-azl-7h3k" }) } as never);
  },
  contractor: async () => {
    const { contractorDetailFromCore } = await import("@/lib/models/contractorDetail");
    state.found = { kind: "page", similar: [], view: contractorDetailFromCore({
      id: ID, slug: "moassasat-albinaa-7h3k", matchedBy: "slug", name: "مؤسسة البناء", imageUrl: "", aboutMe: "", cityId: 1,
      regionId: 1, verified: false, nafathVerified: false, joinedAt: "2025-01-02", isAvailable: true,
      ratingCount: 0, ratingAvg: null, avgResponseMinutes: null, hourlyRateMinor: null, hourlyRateText: "",
      trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }], serviceAreas: [{ cityId: 1, isPrimary: true }],
      portfolio: [], portfolioTotal: 0, jobsDoneCount: 0,
    } as never, [], { trades: ["سباك"], city: "الرياض" }) };
    return (await import("@/app/contractor/[address]/page")).default({ params: Promise.resolve({ address: "moassasat-albinaa-7h3k" }) } as never);
  },
};

// What each page draws for a visitor, written out: the set the walk must find, so a page that stops drawing one is seen.
// Since 10 Nov (owner: contact through the app only) the listing's, the property's, the contractor's AND the sponsored ad's
// pages draw NO call or WhatsApp link (core no longer sends any of the four numbers, and their fixtures carry none). The
// listing's and the property's draw «مراسلة»; the sponsored ad's page draws NOTHING to reach the advertiser on the new
// backend yet: its site half («مراسلة» through { sponsoredAdId }, as the app has it) waits for the site to resume.
const DRAWN: Record<keyof typeof PAGES, string[]> = {
  listing: ["chat"],
  property: ["chat"],
  ad: [],
  contractor: ["chat", "invite", "report", "save"],
};

describe("every way to reach somebody an owner's page draws is drawn inside HiddenFromOwner, read from the HTML", () => {
  for (const [name, page] of Object.entries(PAGES) as [keyof typeof PAGES, () => Promise<ReactNode>][]) {
    it(`the ${name}'s page`, async () => {
      // The three self-aimed are the profile's rule alone: an advert's «حفظ» reaches nobody, and stays for its owner.
      const found = reaches(await html(page), name === "contractor");
      // CONTROL: the walk found what the page draws, each kind of it.
      expect([...new Set(found.map((f) => f.what))].sort(), name).toEqual(DRAWN[name]);
      expect(found.filter((f) => !f.hidden), name).toEqual([]);
    });
  }

  it("CONTROL: a link drawn outside the marker is found outside it, whatever spelled it", () => {
    const outside = `<div><x-hidden-from-owner data-owned="{}"><a href="tel:${NUMBER}"></a></x-hidden-from-owner><a href="https://wa.me/966500000000"></a><x-start-chat></x-start-chat></div>`;
    expect(reaches(outside)).toEqual([{ what: "call", hidden: true }, { what: "whatsapp", hidden: false }, { what: "chat", hidden: false }]);
    // By the number, whatever the scheme (PP-a): the app's spelling, WhatsApp's other host, a text message.
    const byNumber = `<p><a href="whatsapp://send?phone=966500000000"></a><a href="https://api.whatsapp.com/send?phone=966500000001"></a><a href="sms:${NUMBER}"></a><a href="https://api.whatsapp.com/send?text=x"></a><a href="/contractors"></a></p>`;
    expect(reaches(byNumber)).toEqual([{ what: "whatsapp", hidden: false }, { what: "whatsapp", hidden: false }, { what: "number", hidden: false }]);
  });
});
