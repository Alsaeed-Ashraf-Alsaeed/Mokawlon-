// منصة مقاولون — an advert's page follows the advert while it is open (property_page.dart's ReadsAgainWhenShown and
// readAgain, 290645dd): the price, the deal, the photos and the ad licence the cached page drew are read again when the
// page is shown again — the visitor's own read first while signed in, then the public one — and a read that answers
// nothing keeps what is drawn; «محجوز» is never the advert's own publisher's (`reserved && !_isMine`). The two reads'
// bodies are taken as the page's own model takes them, and a lapsed licence's number and any licence's expiry never
// travel to the browser with the page. The island runs as a function, its state held by stand-ins for React's hooks.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({
  slots: [] as unknown[], i: 0, effects: [] as (() => void)[], context: null as unknown, shown: null as null | (() => void),
}));
const reads = vi.hoisted(() => ({
  own: null as unknown, pub: null as unknown, asked: [] as string[], gate: null as null | Promise<void>,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.slots[k], (v: unknown) => {
      hooks.slots[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.slots[k]) : v;
    }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.slots)) hooks.slots[k] = { current: initial };
    return hooks.slots[k];
  },
  useEffect: (fn: () => void) => { hooks.effects.push(fn); },
  useContext: () => hooks.context,
  useSyncExternalStore: (_s: unknown, client: () => unknown) => client(),
}));
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ useReadsAgainWhenShown: (read: () => void) => { hooks.shown = read; } }));
vi.mock("@/lib/api/ownAdvert", () => ({
  askIfMine: async (o: { propertyId: string }) => {
    reads.asked.push(`own ${o.propertyId}`);
    if (reads.gate) await reads.gate;
    return reads.own ? { ok: true, data: reads.own } : { ok: false, status: 404, error: { code: "not_found" } };
  },
}));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<object>()),
  apiRequest: async (method: string, path: string) => {
    reads.asked.push(`${method} ${path}`);
    return reads.pub ? { ok: true, data: reads.pub } : { ok: false, status: 404, error: { code: "not_found" } };
  },
}));

import {
  LiveAdLicence, LiveDealChips, LiveGallery, LiveLicenceBadges, LiveOfferRega, LivePrice, PropertyLiveIsland, readLiveAgain,
} from "@/components/properties/PropertyLive";
import {
  drawAdLicence, drawDealChips, drawOfferRega, drawPrice, VERIFIED_BY_REGA, type PriceFrame,
} from "@/components/properties/PropertyLiveParts";
import { liveFromMine, liveFromPublic, liveOf, sameLive, type PropertyLive } from "@/lib/models/propertyLive";
import { VERIFIED_AD } from "@/lib/models/licenceBadges";
import { Morph } from "@/components/motion/Morph";

const ROOT = join(__dirname, "..", "..", "..", "..");
/** What the page hands the island beside the price: no area, so no price by the metre. */
const FRAME: PriceFrame = { unit: "ريال", area: null, by: "", wanted: false };
const APP_PAGE = readFileSync(join(ROOT, "mobile-app/lib/ui/pages/property_page.dart"), "utf8");
const SITE_PAGE = readFileSync(join(__dirname, "..", "..", "app/properties/[id]/page.tsx"), "utf8");

type El = { type: unknown; key?: unknown; props: Record<string, unknown> };
const text = (node: unknown): string => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
};
const settle = async () => { for (let n = 0; n < 5; n++) await new Promise((r) => setTimeout(r, 0)); };
/** Every element of `type` in a drawn tree. */
const findAll = (node: unknown, type: unknown): El[] => {
  if (Array.isArray(node)) return node.flatMap((n) => findAll(n, type));
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const el = node as El;
  return [...(el.type === type ? [el] : []), ...findAll(el.props.children, type)];
};

const FUTURE = "2099-01-01";
/** Core's public detail (propertyById), the fields the island reads. */
const pub = (over: Record<string, unknown> = {}) => ({
  id: "p-1", offerGroup: "sale", price: 1_500_000, priceNegotiable: false, dealStatus: "available",
  adLicenseNumber: " 7200012345 ", adLicenseExpiry: FUTURE, images: ["https://files.invalid/a.jpg", "https://files.invalid/b.jpg"], ...over,
});
/** Core's owner read (myProperty), the fields the island reads. */
const mine = (over: Record<string, unknown> = {}) => ({
  id: "p-1", offerGroup: "sale", price: 1_400_000, priceNegotiable: true, dealStatus: "reserved",
  adLicenseNumber: "7200099999", adLicenseExpiry: FUTURE,
  photos: [
    { uploadId: "u1", url: "https://files.invalid/a.jpg" }, { uploadId: null, url: "https://files.invalid/old.jpg" },
    { uploadId: null, url: "https://files.invalid/old.jpg" }, { uploadId: "u2", url: "https://files.invalid/c.jpg" },
  ],
  ...over,
});
const DRAWN: PropertyLive = liveFromPublic(pub())!;

describe("the fields, as the page's model takes each read", () => {
  it("the public read: a price of none as none, an unknown deal «متاح» as the page reads it, the licence's number while it is live, trimmed", () => {
    expect(DRAWN).toEqual({
      price: 1_500_000, priceNegotiable: false, dealStatus: "available",
      images: ["https://files.invalid/a.jpg", "https://files.invalid/b.jpg"], adLicence: "7200012345",
    });
    // An unknown deal as the app's `_dealStatusFrom` and the page (detailFromCore) read it: `available`.
    expect(liveFromPublic(pub({ price: 0, dealStatus: "sold", images: ["https://files.invalid/a.jpg", 7] })))
      .toMatchObject({ price: null, dealStatus: "available", images: ["https://files.invalid/a.jpg"] });
    for (const body of [null, "x", [], { images: [] }, { adLicenseNumber: "1" }]) expect(liveFromPublic(body)).toBeNull();
  });

  it("a lapsed licence, a wanted ad, or no expiry: no number to draw", () => {
    expect(liveFromPublic(pub({ adLicenseExpiry: "2020-01-01" }))?.adLicence).toBe("");
    expect(liveFromPublic(pub({ offerGroup: "wanted" }))?.adLicence).toBe("");
    expect(liveFromPublic(pub({ adLicenseExpiry: null }))?.adLicence).toBe("");
    // At Riyadh's midnight of its day, as the page reads it.
    expect(liveFromPublic(pub({ adLicenseExpiry: "2026-11-20" }), Date.parse("2026-11-20T00:00:00+03:00") - 1)?.adLicence).toBe("7200012345");
    expect(liveFromPublic(pub({ adLicenseExpiry: "2026-11-20" }), Date.parse("2026-11-20T00:00:00+03:00"))?.adLicence).toBe("");
  });

  it("the owner's read: the photos by address, an address the migration carried twice once, uploads kept", () => {
    expect(liveFromMine(mine())).toEqual({
      price: 1_400_000, priceNegotiable: true, dealStatus: "reserved", adLicence: "7200099999",
      images: ["https://files.invalid/a.jpg", "https://files.invalid/old.jpg", "https://files.invalid/c.jpg"],
    });
    expect(liveFromMine({ photos: "x", adLicenseNumber: "" })).toBeNull();
  });

  it("the page's own: neither a lapsed number nor any expiry goes to the browser with it", () => {
    const view = { price: 9, priceNegotiable: false, dealStatus: null, images: [], adLicenseNumber: "7200012345", offerGroup: "sale" as const };
    expect(liveOf({ ...view, adLicenseExpiry: "2020-01-01" })).toEqual({ price: 9, priceNegotiable: false, dealStatus: null, images: [], adLicence: "" });
    expect(JSON.stringify(liveOf({ ...view, adLicenseExpiry: FUTURE }))).not.toContain(FUTURE);
    expect(sameLive(DRAWN, { ...DRAWN, images: [...DRAWN.images] })).toBe(true);
    for (const change of [{ price: 1 }, { priceNegotiable: true }, { dealStatus: "reserved" as const }, { adLicence: "" }, { images: ["x"] }]) {
      expect(sameLive(DRAWN, { ...DRAWN, ...change }), JSON.stringify(change)).toBe(false);
    }
  });
});

describe("the read again (readLiveAgain): the visitor's own first, then the public one", () => {
  beforeEach(() => { reads.own = null; reads.pub = null; reads.asked = []; reads.gate = null; });
  const target = { id: "p-1", ownOnly: false };

  it("signed in, the visitor's own: the owner's fields, and no public read", async () => {
    reads.own = mine();
    expect(await readLiveAgain(target, true)).toMatchObject({ mine: true, live: { price: 1_400_000 } });
    expect(reads.asked).toEqual(["own p-1"]);
  });

  it("signed in, anybody else's: the public read after the owner's 404; a guest: the public read alone", async () => {
    reads.pub = pub({ price: 2_000_000 });
    expect(await readLiveAgain(target, true)).toMatchObject({ mine: false, live: { price: 2_000_000 } });
    expect(reads.asked).toEqual(["own p-1", "GET /properties/p-1"]);
    reads.asked = [];
    expect(await readLiveAgain(target, false)).toMatchObject({ mine: false });
    expect(reads.asked).toEqual(["GET /properties/p-1"]);
  });

  it("nothing answered: null, and what is drawn stays; the owner's own page off the board, and the arrival, ask the owner alone", async () => {
    expect(await readLiveAgain(target, false)).toBeNull();
    reads.asked = [];
    reads.pub = pub();
    expect(await readLiveAgain({ id: "p-1", ownOnly: true }, true)).toBeNull();
    expect(await readLiveAgain(target, true, { publicToo: false })).toBeNull();
    expect(reads.asked).toEqual(["own p-1", "own p-1"]);
  });

  it("the app's order: an advert is read as its owner's first where it can be the viewer's, then the public read (`_readWhole`)", () => {
    // The app asks the owner's door first for an advert handed in whole and for a row it knows is the viewer's (`_own`); a
    // board's card that is not the viewer's goes straight to the public read, so a stranger's advert costs no second request.
    // The site asks the owner's door first whenever the visitor is signed in, which costs no request more: HiddenFromOwner asks
    // the same read at the same moment and the two share it while it is in flight (askIfMine).
    expect(APP_PAGE).toContain("Future<Property?> _readWhole(PropertiesCubit cubit) async {");
    expect(APP_PAGE).toContain("final bool mineFirst = isApiId(id) && (!widget.property.isCard || _own);");
    expect(APP_PAGE).toContain("return (mineFirst ? await cubit.mineDetail(id) : null) ?? await cubit.loadById(id);");
    expect(APP_PAGE).toContain("final Property? whole = await _readWhole(context.read<PropertiesCubit>());");
    expect(APP_PAGE).toContain("if (whole != null && mounted) setState(() => _whole = whole);");
  });
});

describe("the island over the page", () => {
  const CHILD = { type: "server-drawing", props: {} };
  let props: { initial: PropertyLive; target: { id: string; ownOnly: boolean } | null; mine?: boolean; children: unknown };
  let cookie: string;
  beforeEach(() => {
    hooks.slots = [];
    hooks.effects = [];
    hooks.shown = null;
    reads.own = null; reads.pub = null; reads.asked = []; reads.gate = null;
    cookie = "";
    vi.stubGlobal("document", { get cookie() { return cookie; } });
    props = { initial: DRAWN, target: { id: "p-1", ownOnly: false }, children: CHILD };
  });
  /** One render; the provider's value becomes what every part reads. */
  const draw = () => {
    hooks.i = 0;
    hooks.effects = [];
    const el = PropertyLiveIsland(props as never) as unknown as El;
    hooks.context = el.props.value;
    return el.props.value as { live: PropertyLive; mine: boolean; own: boolean };
  };
  const arrive = () => { draw(); for (const fn of hooks.effects) fn(); };
  const parts = () => ({
    price: LivePrice({ frame: FRAME, children: CHILD } as never) as unknown as El,
    chips: LiveDealChips({ children: CHILD } as never) as unknown as El,
    gallery: LiveGallery({ title: "فيلا", children: CHILD } as never) as unknown as El,
    licence: LiveAdLicence({ children: CHILD } as never) as unknown as El,
    offerRega: LiveOfferRega({ children: CHILD } as never) as unknown as El,
    badges: LiveLicenceBadges({ others: [{ key: "extra", label: "مرخّص" }], children: CHILD } as never) as unknown as El,
  });

  it("until a read changes something, every part draws the server's own drawing; a guest is asked nothing on arrival", async () => {
    arrive();
    await settle();
    expect(reads.asked).toEqual([]);
    draw();
    for (const [name, part] of Object.entries(parts())) expect(part.props.children, name).toBe(CHILD);
  });

  it("shown again, a guest: the public read; the new price, the deal and the licence drawn by the parts, what is new rising in", async () => {
    arrive();
    reads.pub = pub({ price: 1_700_000, dealStatus: "reserved", adLicenseNumber: "7200077777" });
    hooks.shown!();
    await settle();
    const s = draw();
    expect([s.own, s.mine, s.live.price]).toEqual([true, false, 1_700_000]);
    const { price, chips, licence, badges } = parts();
    expect(text(price.props.children)).toContain("1,700,000");
    // What a square metre costs follows the price, over the area the page handed the island (property_page.dart's
    // `pricePerMeter`, the app's price row).
    const priced = LivePrice({ frame: { ...FRAME, area: 400, by: "" }, children: CHILD } as never) as unknown as El;
    expect(text(priced.props.children)).toContain("4,250 ريال/م²");
    expect(text(price.props.children)).not.toContain("ريال/م²");
    expect(text(chips.props.children)).toContain("محجوز");
    expect(text(licence.props.children)).toContain("7200077777");
    // REGA's mark beside the offer's word follows the licence: drawn by the part once a read changed the advert.
    expect(JSON.stringify(parts().offerRega.props.children)).toContain(VERIFIED_BY_REGA);
    expect(text(badges.props.children)).toContain(VERIFIED_AD);
    expect(JSON.stringify(price.props.children)).toContain("rise-in");
  });

  it("its own gallery names its first photo by the page's address, as the server's does, so a card still flies into it", async () => {
    arrive();
    reads.pub = pub({ images: ["https://files.invalid/c.jpg", "https://files.invalid/a.jpg", "https://files.invalid/b.jpg"] });
    hooks.shown!();
    await settle();
    expect(draw().own).toBe(true);
    const named = LiveGallery({ title: "فيلا", address: "/properties/villa-1", children: CHILD } as never) as unknown as El;
    const morphs = findAll(named.props.children, Morph);
    expect(morphs.map((m) => m.props.of)).toEqual(["/properties/villa-1"]);
    // The named photo is the gallery's first (its title for alt, the first paint's), and the page's address is the only
    // name: no address, no name.
    expect((morphs[0].props.children as El).props).toMatchObject({ alt: "فيلا", priority: true });
    expect(findAll(parts().gallery.props.children, Morph)).toEqual([]);
  });

  it("an answer that changes nothing keeps the server's drawing; one that answers nothing keeps what is drawn", async () => {
    arrive();
    reads.pub = pub();
    hooks.shown!();
    await settle();
    expect(draw().own).toBe(false);
    reads.pub = null;
    hooks.shown!();
    await settle();
    expect(draw()).toMatchObject({ own: false, live: DRAWN });
  });

  it("signed in, the advert's own publisher: the owner's read on arrival (HiddenFromOwner's, shared), and no «محجوز» for them", async () => {
    cookie = "mk_in=1";
    reads.own = mine();
    arrive();
    await settle();
    expect(reads.asked).toEqual(["own p-1"]);
    const s = draw();
    expect([s.own, s.mine, s.live.dealStatus]).toEqual([true, true, "reserved"]);
    expect(text(parts().chips.props.children)).not.toContain("محجوز");
    expect(text(drawDealChips(s.live, false))).toContain("محجوز");
    expect(APP_PAGE).toMatch(/if \(property\.dealStatus == PropertyDealStatus\.reserved && !_isMine\)/);
  });

  it("only the latest answer counts; the mark as the gate hears it", async () => {
    arrive();
    let release!: () => void;
    reads.gate = new Promise((r) => { release = r; });
    // Signed in in this tab: drawn again on the mark, the read again is the owner's (held at the gate).
    cookie = "mk_in=1";
    draw();
    reads.own = mine({ price: 1_111_111 });
    hooks.shown!();
    expect(reads.asked).toEqual(["own p-1"]);
    // Signed out: the next read again is the public one, and it answers first.
    cookie = "";
    draw();
    reads.pub = pub({ price: 2_222_222 });
    hooks.shown!();
    await settle();
    expect(draw().live.price).toBe(2_222_222);
    release();
    await settle();
    expect(draw().live.price).toBe(2_222_222);
  });

  it("a newer render of the page is taken as it comes; nothing to read (a Firebase build) asks nothing", async () => {
    draw();
    props = { ...props, initial: { ...DRAWN, price: 3_000_000 } };
    // A state set while drawing is drawn again at once, as React does.
    draw();
    expect(draw()).toMatchObject({ own: false, live: { price: 3_000_000 }, drawn: { price: 3_000_000 } });
    props = { ...props, target: null };
    arrive();
    hooks.shown!();
    await settle();
    expect(reads.asked).toEqual([]);
  });

  it("the page: the island keyed by the advert, around the gallery, the chips, the licence and the price, each part's first drawing the server's", () => {
    expect(SITE_PAGE).toContain("<PropertyLiveIsland key={p.canonicalPath} initial={live} target={target} mine={p.hidden !== null}>");
    for (const part of [
      "<LiveGallery title={p.title} address={p.canonicalPath}>{drawGallery(live.images, p.title, p.canonicalPath)}</LiveGallery>",
      "<LiveDealChips>{drawDealChips(live, p.hidden !== null)}</LiveDealChips>",
      "<LiveAdLicence>{drawAdLicence(live)}</LiveAdLicence>",
      "<LiveOfferRega>{drawOfferRega(live)}</LiveOfferRega>",
      "<LiveLicenceBadges others={otherLicenceBadges(p)}>{drawLicenceBadges(licenceBadgesOf(p))}</LiveLicenceBadges>",
      "<LivePrice frame={frame}>{drawPrice(live, frame)}</LivePrice>",
    ]) expect(SITE_PAGE, part).toContain(part);
    expect(SITE_PAGE.indexOf("<PropertyLiveIsland")).toBeLessThan(SITE_PAGE.indexOf("<LiveGallery"));
    expect(SITE_PAGE.indexOf("</PropertyLiveIsland>")).toBeGreaterThan(SITE_PAGE.indexOf("<LivePrice"));
    expect(text(drawPrice(DRAWN, FRAME))).toContain("1,500,000");
    expect(drawAdLicence({ ...DRAWN, adLicence: "" })).toBeNull();
    expect(drawOfferRega({ ...DRAWN, adLicence: "" })).toBeNull();
    expect(JSON.stringify(drawOfferRega(DRAWN))).toContain(VERIFIED_BY_REGA);
  });
});
