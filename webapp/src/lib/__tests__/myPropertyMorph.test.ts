// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// «عقاراتي»'s photo flies to the ad's first photo on its page, and back (V's `Morph`, worker C14, 20 Nov 2026), as the
// boards' cards' do (propertyMorph.test.ts). A pair forms only when both ends carry one address: the page names its first
// photo by its canonical path, which on the new backend is the ad's slug whichever road the card takes there — the
// board's page (detailFromCore) and the owner's own (ownPropertyDetail) alike — while the card LINKS an ad off the board by
// its id. So the card names its photo by the page's address, not by its own href: by the href, an ad off the board (in
// review, refused, paused, lapsed) would name a photo its page never names, and never pair. On Firebase both are the
// document's id. Held here: the addresses agree on both backends, the card names its photo and nothing else, and a row a
// takedown hid, which opens nothing, names nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const server = vi.hoisted(() => ({ mode: "api" as "api" | "firebase", rows: [] as Record<string, unknown>[], firebase: [] as unknown[] }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => ({ value: await read({ query: async () => ({ rows: server.rows }) }) }),
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => "+9665XXXXXXXX" }));
vi.mock("@/lib/data/properties", () => ({ myProperties: async () => server.firebase }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => react.createElement("img", { src, alt, className }) };
});
vi.mock("@/components/nav/AppLink", async () => {
  const react = await import("react");
  return { AppLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});

const PHOTO = "https://fixture.firebasestorage.app/a.webp";
const ROW = {
  slug: "", title: "", property_type: "apartment", offer_type: "sale", offer_group: "sale", price: "450000",
  status: "approved", review_note: null, deal_status: "available", is_active: true, owner_visible: true,
  ad_license_number: "7200000001", ad_license_expiry: "2099-01-01", licence_lapsed: false,
  cover_image: PHOTO, photos: "3", posted_at: "2026-10-20T10:00:00Z", expires_at: null, views: "0",
};
// On the board; refused (off it, linked by its id); paused (off it); no photo; a takedown's (no link).
const ROWS = [
  { ...ROW, id: "01890a5d-ac96-774b-bcce-b302099a9001", slug: "شقة-للبيع-الرياض-7h3k" },
  { ...ROW, id: "01890a5d-ac96-774b-bcce-b302099a9002", slug: "أرض-للبيع-9k2m", status: "rejected", review_note: "الصور غير واضحة", is_active: false },
  { ...ROW, id: "01890a5d-ac96-774b-bcce-b302099a9003", slug: "فيلا-للإيجار-4p8q", is_active: false },
  { ...ROW, id: "01890a5d-ac96-774b-bcce-b302099a9004", slug: "مطلوب-شقة-2x5z", offer_type: "wanted", offer_group: "wanted", ad_license_number: null, ad_license_expiry: null, cover_image: null },
  { ...ROW, id: "01890a5d-ac96-774b-bcce-b302099a9005", slug: "محل-6t1w", taken_down: true },
];
const at = (slug: string) => `/properties/${encodeURIComponent(slug)}`;

afterEach(() => {
  vi.doUnmock("react");
  vi.resetModules();
});

/** React with a ViewTransition that records each one drawn: its props, and its children drawn as they are. */
async function withViewTransition() {
  vi.resetModules();
  const drawn: Array<Record<string, unknown>> = [];
  const Stub = (p: Record<string, unknown> & { children?: unknown }) => (drawn.push(p), p.children);
  vi.doMock("react", async (original) => ({ ...(await original<object>()), ViewTransition: Stub }));
  return { drawn };
}

type Card = { view: { id: string; href: string | null; morph: string | null; coverImage: string | null } };
const element = (n: unknown): n is { type: unknown; props: Record<string, unknown> } => typeof n === "object" && n !== null && "props" in n;
function cards(node: unknown, type: unknown, out: Card[] = []): Card[] {
  if (Array.isArray(node)) { for (const c of node) cards(c, type, out); return out; }
  if (!element(node)) return out;
  if (node.type === type) out.push(node.props as Card);
  cards(node.props.children, type, out);
  return out;
}
async function page(mode: "api" | "firebase") {
  server.mode = mode;
  server.rows = ROWS;
  const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
  const { default: MyPropertiesPage } = await import("@/app/me/properties/page");
  return cards(await MyPropertiesPage({ searchParams: Promise.resolve({}) }), MyPropertyCard);
}

describe("«عقاراتي»'s photo and the ad's page carry one address", () => {
  it("on the new backend: each card names the page's address, its slug, whichever road its link takes; a takedown's none", async () => {
    const drawn = await page("api");
    expect(drawn.map((c) => [c.view.href, c.view.morph])).toEqual([
      [at(ROWS[0].slug), at(ROWS[0].slug)],
      // Off the board: linked by its id, its page named by its slug.
      [`/properties/${ROWS[1].id}`, at(ROWS[1].slug)],
      [`/properties/${ROWS[2].id}`, at(ROWS[2].slug)],
      [at(ROWS[3].slug), at(ROWS[3].slug)],
      [null, null],
    ]);
  });

  it("…and those are the addresses the two pages name themselves by: the board's (detailFromCore) and the owner's own", async () => {
    const { detailFromCore } = await import("@/lib/models/propertyDetail");
    const { ownPropertyDetail } = await import("@/lib/data/myPropertyDetail");
    const place = { city: "الرياض", district: null };
    const board = detailFromCore({
      id: ROWS[0].id, slug: ROWS[0].slug, title: "شقة", description: "", propertyType: "apartment", offerType: "sale", offerGroup: "sale",
      area: 120, price: 1, dealStatus: "available", specs: {}, images: [PHOTO], coverImage: PHOTO, postedAt: "2026-10-20T10:00:00Z",
      adLicenseNumber: "", adLicenseExpiry: null,
    } as never, place, null);
    expect(board.canonicalPath).toBe(at(ROWS[0].slug));
    const own = ownPropertyDetail({
      id: ROWS[1].id, slug: ROWS[1].slug, status: "rejected", reviewNote: "الصور غير واضحة", dealStatus: "available", isActive: false,
      ownerVisible: true, postedAt: "2026-10-20T10:00:00Z", expiresAt: null, licenceLapsed: false, title: "أرض", description: "",
      propertyType: "land", offerType: "sale", offerGroup: "sale", advertiserRole: "owner", contactPhone: null, cityId: 1, districtId: null,
      lat: null, lng: null, locationUrl: "", nationalAddress: "", area: 600, price: 1, priceNegotiable: false, adLicenseNumber: "",
      adLicenseExpiry: null, falLicenseNumber: "", extraLicenseNumber: "", hasDisputes: false, rightsNotes: "", specs: {}, photos: [],
    } as never, place);
    expect(own.canonicalPath).toBe(at(ROWS[1].slug));
  });

  it("on Firebase: the document's id at both ends, as the card links", async () => {
    const { propertyFromJson } = await import("@/lib/models/property");
    const { detailFromProperty } = await import("@/lib/models/propertyDetail");
    const p = { ...propertyFromJson({ title: "فيلا", images: [PHOTO], city: "الرياض", propertyType: "villa", offerType: "sale", status: "rejected" }, "Fs Doc/ع 1"), views: 0 };
    server.firebase = [p];
    const drawn = await page("firebase");
    expect(drawn.map((c) => [c.view.href, c.view.morph])).toEqual([[detailFromProperty(p).canonicalPath, detailFromProperty(p).canonicalPath]]);
  });
});

describe("the card names its photo, and nothing else", () => {
  it("by the page's address, the photo itself; no photo or a takedown's row, nothing", async () => {
    const { drawn } = await withViewTransition();
    const { morphName } = await import("@/components/motion/Morph");
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    const { default: MyPropertiesPage } = await import("@/app/me/properties/page");
    server.mode = "api";
    server.rows = ROWS;
    const props = cards(await MyPropertiesPage({ searchParams: Promise.resolve({}) }), MyPropertyCard);
    drawn.length = 0;
    const html = renderToStaticMarkup(h("ul", null, props.map((c, i) => h(MyPropertyCard, { ...(c as object), key: i } as never))));
    expect(drawn.map((p) => p.name)).toEqual([at(ROWS[0].slug), at(ROWS[1].slug), at(ROWS[2].slug)].map(morphName));
    expect(drawn.map((p) => [p.share, p.default])).toEqual([["morph", "none"], ["morph", "none"], ["morph", "none"]]);
    for (const d of drawn) expect(renderToStaticMarkup(d.children as never)).toMatch(new RegExp(`^(<link [^>]*>)*<img [^>]*src="${PHOTO.replace(/[./]/g, "\\$&")}"`));
    // The takedown's row still draws its photo, unnamed: it opens nothing.
    expect(html.split(`src="${PHOTO}"`).length - 1).toBe(4);
  });

  it("without React's ViewTransition (this React) the card is drawn exactly as with no address to name", async () => {
    const { MyPropertyCard } = await import("@/components/properties/MyPropertyCard");
    const props = (await page("api"))[1];
    const draw = (morph: string | null) => renderToStaticMarkup(h("ul", null, h(MyPropertyCard, { ...(props as object), view: { ...props.view, morph } } as never)));
    expect(draw(props.view.morph)).toBe(draw(null));
  });
});
