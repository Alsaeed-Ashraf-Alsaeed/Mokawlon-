// منصة مقاولون — loadAdPage on the new backend's sign-in: an owner following their notice to their own advert that the
// board does not show (pending, refused, paused, past its run) reaches its page, saying why in the app's words
// (sponsored_ad_page.dart's `_ownerStatusLine`), with no door on it; anybody else, nobody, and any address that is not
// an id reach the 404 of no advert. Every data source is replaced, so this is the decision alone.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const state = vi.hoisted(() => ({
  signIn: "api" as "firebase" | "api",
  postgres: { kind: "missing" } as unknown,
  visitor: null as string | null,
  mine: new Map<string, Record<string, unknown>>(),
  asked: [] as string[],
}));
vi.mock("@/lib/postgres/mode", () => ({ publicReadsFrom: () => "postgres" }));
vi.mock("@/lib/postgres/reader", () => ({ publicReader: async () => ({ query: async () => ({ rows: [] }) }) }));
vi.mock("@/lib/data/placeCatalogue", () => ({ places: () => ({ cardPlaceNames: async () => ({ city: "جدة", district: null }) }) }));
vi.mock("@/lib/data/tradeCatalogue", () => ({ trades: () => ({ tradeNames: async (ids: number[]) => ids.map((i) => `حرفة ${i}`) }) }));
vi.mock("@/lib/data/ads", () => ({ getAd: async () => null, liveAds: async () => [] }));
vi.mock("@/lib/data/contractors", () => ({ getContractor: async () => null }));
vi.mock("@/lib/data/adSurfacesPostgres", () => ({ adPageFromPostgres: async () => state.postgres, adStripFromPostgres: async () => [] }));
vi.mock("@/lib/auth/signInMode", async (orig) => ({ ...(await orig<object>()), signInFrom: () => state.signIn }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    state.asked.push(`asVisitor ${state.visitor}`);
    return state.visitor === null ? null : { value: await read({ visitor: state.visitor }) };
  },
}));
vi.mock("../../../../backend/core/src/ad-write.ts", () => ({
  myAd_: async (tx: { visitor: string }, id: string) => {
    state.asked.push(`myAd_ ${id}`);
    const m = state.mine.get(id);
    return m && m.publisher === tx.visitor ? m : null;
  },
}));

const ID = "01890a5d-ac96-774b-bcce-b302099a9077";
const DAY = 86_400_000;
const mine = (over: Record<string, unknown> = {}) => ({
  publisher: "owner", id: ID, slug: "tashtib-villas-k2p9", title: "تشطيب فلل", details: "تنفيذ كامل", kind: "offering",
  priceText: "", price: 5000, status: "pending", reviewNote: "", isActive: true, ownerVisible: true, cityId: 3,
  tradeIds: [4, 9], photos: [{ uploadId: "u1", url: "https://x/a.webp" }, { uploadId: "u1", url: "https://x/a.webp" }, { uploadId: null, url: "https://x/b.webp" }],
  views: 0, postedAt: "2026-11-01T09:00:00.000Z", expiresAt: null, contactPhone: null, takenDown: false, ...over,
});
const APP_PAGE = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/sponsored_ad_page.dart"), "utf8");

describe("loadAdPage: the owner's own advert off the board, on the new backend", async () => {
  const { loadAdPage } = await import("@/lib/data/adSurfaces");
  beforeEach(() => {
    state.signIn = "api";
    state.postgres = { kind: "missing" };
    state.visitor = null;
    state.mine = new Map([[ID, mine()]]);
    state.asked = [];
  });

  it("its owner, by its id: the page, with the app's line and no door", async () => {
    state.visitor = "owner";
    const page = await loadAdPage(ID);
    expect(page.kind).toBe("page");
    const view = (page as unknown as { view: Record<string, unknown> }).view;
    expect(view).toMatchObject({
      canonicalPath: `/ads/${ID}`, title: "تشطيب فلل", place: "جدة", trades: ["حرفة 4", "حرفة 9"], price: "5,000",
      images: ["https://x/a.webp", "https://x/b.webp"], advertKey: null, reportKey: null, publisher: null, contactPhone: "",
      ownerLine: "هذا إعلانك، وهو قيد المراجعة. سيظهر للمستخدمين بعد اعتماده.",
    });
    expect(state.asked).toEqual(["asVisitor owner", `myAd_ ${ID}`]);
  });

  it("anybody else, nobody signed in, an address that is not an id, a Firebase sign-in: the 404 of no advert", async () => {
    state.visitor = "stranger";
    expect(await loadAdPage(ID)).toEqual({ kind: "missing" });
    state.visitor = null;
    expect(await loadAdPage(ID)).toEqual({ kind: "missing" });
    state.visitor = "owner";
    state.asked = [];
    expect(await loadAdPage("tashtib-villas-k2p9")).toEqual({ kind: "missing" });
    expect(state.asked, "a slug is never asked as an id").toEqual([]);
    state.signIn = "firebase";
    expect(await loadAdPage(ID)).toEqual({ kind: "missing" });
    expect(state.asked, "Firebase's sign-in asks no owner read").toEqual([]);
  });

  it("the board's own answer stands: a live page or a redirect is never asked again as the owner's", async () => {
    state.visitor = "owner";
    const live = { kind: "page", view: { title: "حي" } };
    state.postgres = live;
    expect(await loadAdPage(ID)).toBe(live);
    state.postgres = { kind: "redirect", to: "/ads/tashtib-villas-k2p9" };
    expect(await loadAdPage(ID)).toEqual({ kind: "redirect", to: "/ads/tashtib-villas-k2p9" });
    expect(state.asked).toEqual([]);
  });
});

describe("the owner's line: sponsored_ad_page.dart's _ownerStatusLine, in its words and its order", () => {
  it("each state", async () => {
    const { ownerAdLine } = await import("@/lib/models/adDetail");
    const now = Date.parse("2026-11-19T12:00:00Z");
    const at = (ms: number) => new Date(now + ms).toISOString();
    const lines = {
      pending: ownerAdLine({ status: "pending", reviewNote: "", isActive: true, expiresAt: null }, now),
      unknown: ownerAdLine({ status: "withdrawn", reviewNote: "", isActive: true, expiresAt: null }, now),
      refused: ownerAdLine({ status: "rejected", reviewNote: "  ", isActive: true, expiresAt: null }, now),
      refusedWhy: ownerAdLine({ status: "rejected", reviewNote: "صور غير واضحة", isActive: true, expiresAt: null }, now),
      ended: ownerAdLine({ status: "approved", reviewNote: "", isActive: false, expiresAt: at(-1) }, now),
      paused: ownerAdLine({ status: "approved", reviewNote: "", isActive: false, expiresAt: at(3 * DAY) }, now),
      always: ownerAdLine({ status: "approved", reviewNote: "", isActive: true, expiresAt: null }, now),
      days: ownerAdLine({ status: "approved", reviewNote: "", isActive: true, expiresAt: at(2 * DAY + 3_600_000) }, now),
      lastHour: ownerAdLine({ status: "approved", reviewNote: "", isActive: true, expiresAt: at(1_000) }, now),
    };
    expect(lines).toEqual({
      pending: "هذا إعلانك، وهو قيد المراجعة. سيظهر للمستخدمين بعد اعتماده.",
      unknown: "هذا إعلانك، وهو قيد المراجعة. سيظهر للمستخدمين بعد اعتماده.",
      refused: "لم يتم اعتماد هذا الإعلان. يمكنك تعديله وإعادة إرساله.",
      refusedWhy: "لم يتم اعتماد هذا الإعلان: صور غير واضحة",
      ended: "انتهت مدة عرض هذا الإعلان.",
      paused: "هذا إعلانك، وهو متوقف مؤقتًا ولا يظهر للمستخدمين.",
      always: "هذا إعلانك، وهو معروض الآن في الصفحة الرئيسية.",
      days: "هذا إعلانك، وهو معروض الآن. متبقٍ 3 يومًا.",
      lastHour: "هذا إعلانك، وهو معروض الآن. متبقٍ 1 يومًا.",
    });
    for (const line of [lines.pending, lines.refused, lines.ended, lines.paused, lines.always]) {
      expect(APP_PAGE, line).toContain(`'${line}'`);
    }
    expect(APP_PAGE).toContain("'لم يتم اعتماد هذا الإعلان: ${ad.reviewNote}'");
    expect(APP_PAGE).toContain("'هذا إعلانك، وهو معروض الآن. متبقٍ $days يومًا.'");
    // The app's order: the run's end before the pause.
    expect(APP_PAGE.indexOf("if (ad.isExpired) {")).toBeLessThan(APP_PAGE.indexOf("if (!ad.isActive) {"));
  });

  it("the page draws the line, is never indexed for it, and its doors stay keyed to a public advert", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app/ads/[id]/page.tsx"), "utf8");
    expect(page).toContain("if (ad.ownerLine) return { title: ad.title, robots: { index: false } };");
    // In its box (AdOwnerLineBox, the live page's too: adLiveOwnerLine.test.ts), after the trades, as the app's note comes
    // after them: where the live page draws its owner's line, in «مراسلة»'s place, and before the rest of the card.
    const body = APP_PAGE.slice(APP_PAGE.indexOf("body: ListView("));
    expect(body.indexOf("_trades(),")).toBeGreaterThan(body.indexOf("_facts(),"));
    expect(body.indexOf("_ownerNote(),")).toBeGreaterThan(body.indexOf("_trades(),"));
    const trades = page.indexOf("{ad.trades.length > 0 && (");
    const live = page.indexOf("<LiveAdOwnerLine adId={ad.advertKey} />");
    const line = page.indexOf(`{ad.ownerLine && <AdOwnerLineBox line={ad.ownerLine} className="mt-8" />}`);
    const publisher = page.indexOf("{publisher && (");
    expect(trades).toBeGreaterThan(page.indexOf("<h1"));
    expect(live).toBeGreaterThan(trades);
    expect(line).toBeGreaterThan(live);
    expect(publisher).toBeGreaterThan(line);
    expect(page.match(/<AdOwnerLineBox /g)).toHaveLength(1);
    // Every door of the page needs the public advert's key, which the owner's own view never carries.
    for (const door of ["<BumpAdvertViews", "<StartChatApi", "<ReportOrBlock", "<ModeratorTakedown"]) {
      const at = page.indexOf(door);
      expect(at, door).toBeGreaterThan(-1);
      expect(page.slice(Math.max(0, at - 400), at), door).toContain("ad.advertKey &&");
    }
  });
});
