// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The shared element across a route change (`Morph`, worker V12, 19 Nov 2026): a card's photo flies to the same photo
// on the page it opens. Held here: alone it is its children (this React has no ViewTransition, as a browser path without
// one); with React's ViewTransition it names the photo by the thing's address, morphs on a pair and nothing else; the
// name is a CSS identifier the same however the address was escaped; and the advert's two ends — the strip's card and
// its page's first photo — carry the same address on both backends, so the pair forms.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
  useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  permanentRedirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
}));
vi.mock("next/image", async () => {
  const react = await import("react");
  return { default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => react.createElement("img", { src, alt, className }) };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase/client", () => ({ auth: {}, db: {}, storage: {}, firebaseApp: {} }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => ({}), adminAuth: () => ({}), adminStorage: () => ({}) }));
vi.mock("firebase/auth", () => ({ onAuthStateChanged: () => () => {}, getAuth: () => ({}) }));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/uidCookie", () => ({ useUidCookie: () => null }));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/auth/account", () => ({ asVisitor: async () => ({ value: null }), currentMe: async () => null, currentAccount: async () => ({ id: "account" }) }));
vi.mock("@/components/marketplace/OwnAdvertBanner", () => ({ OwnAdvertBanner: () => null }));
const PHOTOS = ["https://fixture.firebasestorage.app/a.webp", "https://fixture.firebasestorage.app/b.webp", "https://fixture.firebasestorage.app/c.webp"];
vi.mock("@/lib/data/adSurfaces", () => ({
  loadAdPage: async () => ({ kind: "page", view: {
    canonicalPath: "/ads/a1", title: "عرض على الواجهات", details: "تفاصيل", kindLabel: "خدمات", postedAt: null, price: "١٥٠ ر.س", place: "الرياض",
    trades: ["واجهات"], images: PHOTOS, contactPhone: "", publisher: null, reportKey: null, advertKey: "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a10",
  } }),
}));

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
  return { drawn, Stub };
}

describe("alone, and with React's ViewTransition", () => {
  it("without it (this React): the photo exactly as it was, and nothing named", async () => {
    const { Morph } = await import("@/components/motion/Morph");
    const photo = h("img", { src: "/p.webp", alt: "" });
    expect(renderToStaticMarkup(h(Morph, { of: "/ads/a1", children: photo }))).toBe(renderToStaticMarkup(photo));
  });

  it("under a test's mock of react that lacks it (the ad form's tests stand in its hooks so): it loads, and the photo is drawn", async () => {
    vi.resetModules();
    vi.doMock("react", async (original) => ({ ...(await original<object>()) }));
    const { Morph } = await import("@/components/motion/Morph");
    const photo = h("img", { src: "/p.webp", alt: "" });
    expect(renderToStaticMarkup(h(Morph, { of: "/ads/a1", children: photo }))).toBe(renderToStaticMarkup(photo));
  });

  it("with it: the photo named by its address, morphing on a pair and still otherwise", async () => {
    const { Stub } = await withViewTransition();
    const { Morph, morphName } = await import("@/components/motion/Morph");
    const el = Morph({ of: "/ads/a1", children: "x" }) as ReactElement<Record<string, unknown>>;
    expect(el.type).toBe(Stub);
    expect(el.props).toEqual({ name: morphName("/ads/a1"), share: "morph", default: "none", children: "x" });
  });
});

describe("the name", () => {
  it("is a CSS identifier, the same for an address escaped or not, and its own for each thing", async () => {
    const { morphName } = await import("@/components/motion/Morph");
    const slug = "عرض-خاص-على-الواجهات-٢٠٢٦";
    expect(morphName(`/ads/${encodeURIComponent(slug)}`)).toBe(morphName(`/ads/${slug}`));
    expect(morphName(`/ads/${slug}`)).toMatch(/^morph-[0-9a-z]+$/);
    // An address that does not decode still names something, and the same thing each time.
    expect(morphName("/ads/%E0%A4%A")).toMatch(/^morph-[0-9a-z]+$/);
    expect(morphName("/ads/%E0%A4%A")).toBe(morphName("/ads/%E0%A4%A"));
    const many = Array.from({ length: 500 }, (_, i) => morphName(`/ads/${i}`));
    expect(new Set(many).size).toBe(500);
    expect(morphName("/ads/1")).not.toBe(morphName("/properties/1"));
  });
});

describe("an advert's two ends carry one address, so its photo flies from the strip to its page", () => {
  it("the strip's card links where its page says it lives, on both backends, by slug and by id", async () => {
    const { adCardFromCore, cardFromAd } = await import("@/lib/models/adCard");
    const { adDetailFromCore, detailFromAd } = await import("@/lib/models/adDetail");
    const names = { trades: ["واجهات"], place: "الرياض" };
    for (const slug of ["عرض-الواجهات-k2m9", null]) {
      const row = { id: "01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a10", slug, title: "عرض", details: "", kind: "service", postedAt: "2026-11-18T09:00:00Z",
        price: 150, priceText: "", coverImage: PHOTOS[0], images: PHOTOS };
      expect(adCardFromCore(row as never, names).href, String(slug)).toBe(adDetailFromCore(row as never, names).canonicalPath);
    }
    const ad = { id: "sZ8q2", title: "عرض", details: "", images: PHOTOS, publisherName: "", kind: "service", date: "2026-11-18", price: "", location: "",
      services: [], contactPhone: "", publisherPhone: "" };
    expect(cardFromAd(ad as never).href).toBe(detailFromAd(ad as never, null).canonicalPath);
  });

  it("the card names its photo by its href, and the page its first photo alone by its canonical path", async () => {
    const { drawn } = await withViewTransition();
    const { morphName } = await import("@/components/motion/Morph");
    const { AdCard } = await import("@/components/AdCard");
    const card = { href: "/ads/a1", title: "عرض", coverImage: PHOTOS[0], publisher: "", kindLabel: "خدمات", postedAt: null, price: null, place: null, trades: [] };
    const cardHtml = renderToStaticMarkup(h(AdCard, { ad: card as never }));
    expect(drawn.map((p) => p.name)).toEqual([morphName("/ads/a1")]);
    // The named thing is the photo itself, nothing around it (React puts an image's preload ahead of it).
    expect(renderToStaticMarkup(drawn[0].children as never)).toMatch(/^(<link [^>]*>)*<img [^>]*src="https:\/\/fixture\.firebasestorage\.app\/a\.webp"/);
    expect(cardHtml).toContain('src="https://fixture.firebasestorage.app/a.webp"');
    // A card with no photo names nothing: its stand-in is not the page's photo.
    drawn.length = 0;
    renderToStaticMarkup(h(AdCard, { ad: { ...card, coverImage: null } as never }));
    expect(drawn).toEqual([]);

    const { default: AdPage } = await import("@/app/ads/[id]/page");
    const html = renderToStaticMarkup((await AdPage({ searchParams: Promise.resolve({}), params: Promise.resolve({ id: "a1" }) } as never)) as never);
    const named = drawn.filter((p) => typeof p.name === "string" && String(p.name).startsWith("morph-"));
    expect(named.map((p) => p.name)).toEqual([morphName("/ads/a1")]);
    expect(renderToStaticMarkup(named[0].children as never)).toMatch(/^(<link [^>]*>)*<img [^>]*src="https:\/\/fixture\.firebasestorage\.app\/a\.webp"/);
    // CONTROL: the page drew all three photos, the other two unnamed.
    expect(PHOTOS.every((src) => html.includes(`src="${src}"`))).toBe(true);
  });
});
