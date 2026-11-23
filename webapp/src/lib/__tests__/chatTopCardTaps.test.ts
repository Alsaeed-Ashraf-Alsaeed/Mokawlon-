// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The room's top card, tapped (the app's `_openAdvert` and `_openOffer`, chat_room_page.dart): what each row reads first and the page
// it opens (chatAbout.ts `aboutReads`, `offerReads`), the reads asked (lib/api/chatTargets.ts), the tap itself — one read at a time
// per row, the page or «لم يعد هذا العنصر متاحا» said — (components/chat/rowOpener.ts), and the card's rows as drawn (ChatAboutBand),
// each against the app's own reads and words.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADVERT_GONE, aboutHref, aboutReads, bandView, offerHref, offerReads, roomAboutOf, type BandView, type RoomAbout, type RowOpen,
} from "@/lib/models/chatAbout";
import { firstThatOpens } from "@/lib/api/chatTargets";
import { RowOpener, keptByBrowser, type OpenRow, type OpenWays } from "@/components/chat/rowOpener";

const nav = vi.hoisted(() => ({ pushed: [] as string[] }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: (to: string) => nav.pushed.push(to), refresh: () => {} }),
}));
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: function AppLink(p: { href: string; children?: ReactNode; onClick?: unknown; className?: string } & Record<string, unknown>) {
    return createElement("a", { href: p.href, "aria-label": p["aria-label"], "aria-busy": p["aria-busy"], className: p.className }, p.children);
  },
}));

const APP = join(__dirname, "..", "..", "..", "..", "mobile-app/lib");
const dart = (p: string) => readFileSync(join(APP, p), "utf8");
const ROOM = dart("ui/pages/chat_room_page.dart");
const NOTICES = dart("ui/pages/notifications_page.dart");

const ID = "01a1d0d0-0000-7000-8000-000000000003";
const OTHER = "01a1c0c0-0000-7000-8000-000000000002";
const thread = (kind: string, about: Record<string, unknown> | null) => ({ advertKind: kind, advertId: ID, projectSummary: "فيلا", about });
const of = (kind: string, o: Record<string, unknown> = {}): RoomAbout =>
  roomAboutOf(thread(kind, { kind, status: kind === "request" ? "inProgress" : "live", title: "فيلا", mine: false, ...o }))!;
const reads = (r: RowOpen[]) => r.map((x) => `${x.read} → ${x.href}`);

describe("what the first row reads, and opens, as the app's _openAdvert asks resolveNotificationTarget", () => {
  it("a property, a good, a sponsored ad: the reader's own first (mineDetail), then the public read (loadById); the page either way", () => {
    expect(reads(aboutReads(of("property", { mine: true }), false))).toEqual([`/me/properties/${ID} → /properties/${ID}`, `/properties/${ID} → /properties/${ID}`]);
    expect(reads(aboutReads(of("listing", { mine: true }), false))).toEqual([`/me/listings/${ID} → /marketplace/${ID}`, `/listings/${ID} → /marketplace/${ID}`]);
    expect(reads(aboutReads(of("sponsoredAd", { mine: true }), false))).toEqual([`/me/ads/${ID} → /ads/${ID}`, `/ads/${ID} → /ads/${ID}`]);
    // Somebody else's (J3's `mine` is false, or absent for an advert the caller cannot read at all): only the public read, the one
    // that can answer — the app's own read first would be a 404.
    expect(reads(aboutReads(of("property"), true))).toEqual([`/properties/${ID} → /properties/${ID}`]);
    expect(reads(aboutReads(of("listing"), false))).toEqual([`/listings/${ID} → /marketplace/${ID}`]);
    expect(reads(aboutReads(roomAboutOf(thread("sponsoredAd", { kind: "sponsoredAd", status: "removed" }))!, false))).toEqual([`/ads/${ID} → /ads/${ID}`]);
    // The app's: `mineDetail(id) ?? loadById(id)` for both, and a sponsored ad's `loadNotified`, the same two.
    expect(NOTICES).toContain("? await propertiesCubit.mineDetail(id) ?? await propertiesCubit.loadById(id)");
    expect(NOTICES).toContain("? await listingsCubit.mineDetail(id) ?? await listingsCubit.loadById(id)");
    expect(NOTICES).toContain("await sponsored.loadNotified(targetId ?? '');");
    expect(dart("logic/sponsored_cubit/sponsored_cubit.dart")).toContain("Future<SponsoredAd?> loadNotified(String id) async => await mineDetail(id) ?? await loadById(id);");
    for (const [file, path] of [["properties_owner.dart", "/me/properties/"], ["properties_api.dart", "/properties/"], ["listings_owner.dart", "/me/listings/"],
      ["listings_api.dart", "/listings/"], ["sponsored_ads_owner.dart", "/me/ads/"], ["sponsored_ads_reads.dart", "/ads/"]]) {
      expect(dart(`data/api/${file}`), file).toMatch(new RegExp(`getJson\\('${path.replaceAll("/", "\\/")}\\$\\{Uri\\.encodeComponent\\(`));
    }
  });

  it("a project: the reader's own (D10), and the board (D2) only for whoever is shown it — a customer's tap reads no board", () => {
    expect(reads(aboutReads(of("request", { mine: true }), false))).toEqual([`/me/requests/${ID} → /me/requests/${ID}`]);
    expect(reads(aboutReads(of("request"), true))).toEqual([`/requests/${ID} → /requests/${ID}`]);
    expect(reads(aboutReads(of("request"), false))).toEqual([]);
    // Published by an account shown the board: its own first, then the board, the app's order.
    expect(reads(aboutReads(of("request", { mine: true }), true))).toEqual([`/me/requests/${ID} → /me/requests/${ID}`, `/requests/${ID} → /requests/${ID}`]);
    expect(NOTICES).toContain("final bool board = seesProjectsBoard(guest: isGuestUser, user: users.currentUserModel);");
    expect(NOTICES).toContain("final AskedService? mine = isApiId(id) ? await users.mineDetailById(id) : null;");
    expect(NOTICES).toContain("mine ?? (isApiId(id) && board ? await _quietly(() => users.loadBoardProject(id)) : null);");
    expect(dart("logic/users_cubit/projects_board.dart")).toContain("guest || (user != null && !user.wasCustomer);");
    expect(dart("data/api/me_api.dart")).toContain("'wasCustomer': m['role'] == 'customer',");
    expect(dart("data/api/requests_owner.dart")).toContain("getJson('/me/requests/${Uri.encodeComponent(id)}', auth: true);");
    expect(dart("data/api/requests_api.dart")).toContain("getJson('/requests/${Uri.encodeComponent(idOrSlug)}', authIfSignedIn: true);");
  });

  it("a gone advert's row opens its page too: the tap reads, and its owner's own read may find it (a rejected ad, its own copy)", () => {
    for (const status of ["withdrawn", "removed"]) {
      const mine = of("property", { status, mine: true });
      expect(mine.gone, status).toBe(true);
      expect(aboutHref(mine), status).toBe(`/properties/${ID}`);
      expect(reads(aboutReads(mine, false))[0], status).toBe(`/me/properties/${ID} → /properties/${ID}`);
      expect(aboutHref(of("request", { status, mine: true })), status).toBe(`/me/requests/${ID}`);
      expect(aboutHref(of("request", { status })), status).toBe(`/requests/${ID}`);
    }
    // The app's room asks nothing about the advert's state before the read: the tap reads, whatever J3 said of it.
    const tap = ROOM.slice(ROOM.indexOf("Future<void> _openAdvert() async {"), ROOM.indexOf("bool _openingOffer = false;"));
    expect(tap).toContain("final Widget? page = await (widget.openAdvert ?? resolveNotificationTarget)(context, about.advertKind, about.advertId);");
    expect(tap).not.toMatch(/status|isGone|removed|withdrawn/);
  });

  it("every row of the card opens something, its chevron drawn: the app's three taps are always set", () => {
    expect(ROOM).toContain("thread: _about!, onTap: _openAdvert, onOfferTap: _openOffer, onMilestonesTap: _openMilestones),");
    expect(dart("ui/widgets/chat/chat_about.dart")).toContain("if (onTap != null) Icon(Icons.chevron_left_rounded");
    const band = bandView(of("request", { quote: "pending" }), { chatId: "c-1", otherId: OTHER, today: "2026-12-01", seesBoard: true });
    expect(band.about).toEqual({ kind: "request", line: "بخصوص المشروع: فيلا", href: `/requests/${ID}`, reads: [{ read: `/requests/${ID}`, href: `/requests/${ID}` }] });
    expect(band.second).toEqual({ row: "offer", label: "عرضي على هذا المشروع", hire: "", href: `/me/offers/${ID}`, reads: [{ read: `/requests/${ID}`, href: `/me/offers/${ID}` }] });
    // No board for the visitor: the first row reads nothing, and its tap says the item is gone (as the app's does with no read).
    expect(bandView(of("request"), { chatId: "c-1", otherId: OTHER, today: "2026-12-01" }).about.reads).toEqual([]);
  });
});

describe("what the offer row reads, as the app's resolveChatOffer does", () => {
  it("the customer their own project (D10), the contractor the board's (D2); the page is the row's own", () => {
    const customer = of("request", { mine: true, quote: "pending" });
    // The customer's read is D10, which answers a project a report's takedown hid to its owner (0511): that answer opens nothing.
    // ... and a replaced id answers 404 naming its replacement, which the row follows (`replaced`: the path after `/me/requests/<new>`).
    expect(offerReads(customer, OTHER)).toEqual([{ read: `/me/requests/${ID}`, href: offerHref(customer, OTHER), unlessTakenDown: true, replaced: `/offers?contractor=${OTHER}` }]);
    expect(offerHref(customer, OTHER)).toBe(`/me/requests/${ID}/offers?contractor=${OTHER}`);
    const hired = of("request", { mine: true, quote: "approved", hire: "hired" });
    expect(offerReads(hired, OTHER)).toEqual([{ read: `/me/requests/${ID}`, href: `/me/requests/${ID}/accepted`, unlessTakenDown: true, replaced: "/accepted" }]);
    const contractor = of("request", { quote: "pending" });
    expect(offerReads(contractor, OTHER)).toEqual([{ read: `/requests/${ID}`, href: `/me/offers/${ID}` }]);
    expect(offerReads(of("request"), OTHER)).toEqual([]);
    const app = ROOM.slice(ROOM.indexOf("Future<Widget?> resolveChatOffer("));
    // 0511 (the review's L3): a project a report's takedown hid is read by D10 to its owner, and has no offers to open: the row draws nothing.
    expect(app).toContain("if (about.mine) {\n    final AskedService? mine = await users.mineDetailById(thread.advertId);\n    if (mine == null || mine.takenDown) return null;");
    expect(app).toContain("final AskedService? project = await users.loadBoardProject(thread.advertId);\n  return project == null ? null : MyQuotePage(askedService: project);");
  });
});

describe("the reads asked (firstThatOpens)", () => {
  const asked: { url: string; cache?: RequestCache }[] = [];
  const answers = new Map<string, number>();
  /** The body a 200 carries, by path: the row's own id unless named. */
  const bodies = new Map<string, unknown>();
  /** The error body a non-200 carries, by path: `not_found` unless named (D10's 404 may name `replacedBy`). */
  const errors = new Map<string, unknown>();
  beforeEach(() => {
    asked.length = 0;
    answers.clear();
    bodies.clear();
    errors.clear();
    vi.stubGlobal("document", { cookie: "mk_in=1" });
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      asked.push({ url, cache: init?.cache });
      const status = answers.get(url) ?? 404;
      return new Response(JSON.stringify(status === 200 ? (bodies.get(url) ?? { id: ID }) : (errors.get(url) ?? { error: { code: "not_found" } })), { status, headers: { "Content-Type": "application/json" } });
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const own = { read: `/me/properties/${ID}`, href: `/properties/${ID}` }, open = { read: `/properties/${ID}`, href: `/properties/${ID}?from=public` };

  it("in order, past the browser's cache, and no further than the first that answers", async () => {
    answers.set(`/api/v1/me/properties/${ID}`, 200);
    expect(await firstThatOpens([own, open])).toBe(`/properties/${ID}`);
    expect(asked).toEqual([{ url: `/api/v1/me/properties/${ID}`, cache: "no-store" }]);
  });

  it("the next read when the first finds nothing; null when none does, and after a read with no answer at all", async () => {
    answers.set(`/api/v1/properties/${ID}`, 200);
    expect(await firstThatOpens([own, open])).toBe(`/properties/${ID}?from=public`);
    expect(asked.map((a) => a.url)).toEqual([`/api/v1/me/properties/${ID}`, `/api/v1/properties/${ID}`]);
    answers.clear();
    expect(await firstThatOpens([own, open])).toBeNull();
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    expect(await firstThatOpens([open])).toBeNull();
    expect(await firstThatOpens([])).toBeNull();
  });

  it("the offer row's read of the customer's own project (D10) opens nothing when it answers `takenDown` (0511, the review's L3): a live answer still opens the page", async () => {
    const customer = of("request", { mine: true, quote: "pending" });
    const [row] = offerReads(customer, OTHER);
    const D10 = `/api/v1/me/requests/${ID}`;
    answers.set(D10, 200);
    expect(await firstThatOpens([row])).toBe(row.href);
    bodies.set(D10, { id: ID, takenDown: false });
    expect(await firstThatOpens([row])).toBe(row.href);
    bodies.set(D10, { id: ID, takenDown: true });
    expect(await firstThatOpens([row])).toBeNull();
    // Only that row: the FIRST row (the project's own page) opens the read-only page for a takedown, as the app's `_openAdvert` does, and a
    // read with no such flag is answered as it always was.
    const [about] = aboutReads(customer, false);
    expect(about.unlessTakenDown).toBeUndefined();
    expect(await firstThatOpens([about])).toBe(`/me/requests/${ID}`);
    expect(await firstThatOpens([{ read: row.read, href: row.href }])).toBe(row.href);
    // The tap then says what every row that opens nothing says.
    expect(ADVERT_GONE).toBe("لم يعد هذا العنصر متاحا");
  });

  it("an own project its customer REPLACED answers 404 naming the replacement (D10's `error.replacedBy`): both rows open the NEW project, as the app's `mineDetailById` follows it once (the review's S1)", async () => {
    const NEW = "01a1d0d0-0000-7000-8000-0000000000aa";
    const D10 = `/api/v1/me/requests/${ID}`;
    answers.set(D10, 404);
    errors.set(D10, { error: { code: "not_found", replacedBy: NEW } });
    const customer = of("request", { mine: true, quote: "pending" });
    const [about] = aboutReads(customer, false);
    const [offer] = offerReads(customer, OTHER);
    // The first row opens the replacement's page; the offer row the replacement's offers with this contractor in view (resolveChatOffer: the
    // replacement is a pending project with no hire), a hired one's the accepted offer.
    expect(await firstThatOpens([about])).toBe(`/me/requests/${NEW}`);
    expect(await firstThatOpens([offer])).toBe(`/me/requests/${NEW}/offers?contractor=${OTHER}`);
    const [hired] = offerReads(of("request", { mine: true, quote: "approved", hire: "hired" }), OTHER);
    expect(await firstThatOpens([hired])).toBe(`/me/requests/${NEW}/accepted`);
    // Followed ONCE, by the one read (no second read of the replacement here: its page reads itself).
    expect(asked.map((a) => a.url)).toEqual([D10, D10, D10]);
    // A plain 404 (a stranger's, a contractor's, a project gone) opens nothing; a replacedBy that is empty or no string is none; a row that is
    // not the own project's read (the board's, a property's) never follows it.
    for (const replacedBy of [undefined, "", 7]) {
      errors.set(D10, { error: { code: "not_found", ...(replacedBy === undefined ? {} : { replacedBy }) } });
      expect(await firstThatOpens([about]), String(replacedBy)).toBeNull();
    }
    // Only a 404 names the replacement: any other refusal that carries the same field (a 403, a 500) opens nothing.
    for (const status of [403, 500]) {
      answers.set(D10, status);
      errors.set(D10, { error: { code: "forbidden", replacedBy: NEW } });
      expect(await firstThatOpens([about]), String(status)).toBeNull();
    }
    answers.set(D10, 404);
    errors.set(D10, { error: { code: "not_found", replacedBy: NEW } });
    expect(await firstThatOpens([{ read: D10.replace("/api/v1", ""), href: "/x" }])).toBeNull();
  });

  it("the visitor's own read goes signed or not at all; the public read goes either way", async () => {
    vi.stubGlobal("document", { cookie: "" });
    answers.set(`/api/v1/properties/${ID}`, 200);
    expect(await firstThatOpens([own, open])).toBe(`/properties/${ID}?from=public`);
    expect(asked.map((a) => a.url)).toEqual([`/api/v1/properties/${ID}`]);
  });
});

describe("the tap (RowOpener)", () => {
  const ways = (found: string | null | Error) => {
    const did: string[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const w: OpenWays = {
      read: async (r) => { did.push(`read ${r.map((x) => x.read).join(",")}`); await gate; if (found instanceof Error) throw found; return found; },
      go: (href) => { did.push(`go ${href}`); },
      say: (text) => { did.push(`say ${text}`); },
    };
    return { w, did, release };
  };
  const R: RowOpen[] = [{ read: "/properties/p", href: "/properties/p" }];

  it("found: the page, nothing said; and who reads is told when it starts and when it ends", async () => {
    const heard: string[][] = [];
    const o = new RowOpener((r) => heard.push([...r]));
    const t = ways("/properties/p");
    const tap = o.open("about", R, t.w);
    expect(o.reading("about")).toBe(true);
    t.release();
    await tap;
    expect(t.did).toEqual(["read /properties/p", "go /properties/p"]);
    expect(heard).toEqual([["about"], []]);
    expect(o.reading("about")).toBe(false);
  });

  it("nothing found, a read that throws, or no read to make: «لم يعد هذا العنصر متاحا», and nothing opened", async () => {
    for (const found of [null, new Error("boom")]) {
      const t = ways(found);
      const tap = new RowOpener(() => {}).open("offer", R, t.w);
      t.release();
      await tap;
      expect(t.did).toEqual(["read /properties/p", `say ${ADVERT_GONE}`]);
    }
    const none = ways("/x");
    await new RowOpener(() => {}).open("about", [], none.w);
    expect(none.did).toEqual([`say ${ADVERT_GONE}`]);
    expect(ADVERT_GONE).toBe("لم يعد هذا العنصر متاحا");
    expect(ROOM).toContain(`const String gone = '${ADVERT_GONE}';`);
  });

  it("one read at a time per row, as the app's _openingAdvert and _openingOffer hold theirs; the other row is free", async () => {
    const o = new RowOpener(() => {});
    const first = ways("/a"), again = ways("/b"), other = ways("/c");
    const tap = o.open("about", R, first.w);
    await o.open("about", R, again.w);
    expect(again.did).toEqual([]);
    const side = o.open("offer" as OpenRow, R, other.w);
    other.release();
    await side;
    expect(other.did).toEqual(["read /properties/p", "go /c"]);
    first.release();
    await tap;
    expect(first.did).toEqual(["read /properties/p", "go /a"]);
    const later = ways("/d");
    later.release();
    await o.open("about", R, later.w);
    expect(later.did).toEqual(["read /properties/p", "go /d"]);
    for (const flag of ["_openingAdvert", "_openingOffer"]) {
      expect(ROOM, flag).toContain(`if (about == null || ${flag}) return;`);
      expect(ROOM, flag).toContain(`} finally {\n      ${flag} = false;`);
    }
    // Said in the room and nothing opened, on a read that found nothing and on one that threw (each tap's two SnackBars).
    expect(ROOM.match(/ScaffoldMessenger\.of\(context\)\.showSnackBar\(const SnackBar\(content: Text\(gone\)\)\);/g)?.length).toBe(4);
  });

  it("a click the browser keeps: a modifier, or another button than the main one", () => {
    const click = { metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0 };
    expect(keptByBrowser(click)).toBe(false);
    for (const k of ["metaKey", "ctrlKey", "shiftKey", "altKey"] as const) expect(keptByBrowser({ ...click, [k]: true }), k).toBe(true);
    expect(keptByBrowser({ ...click, button: 1 })).toBe(true);
  });
});

describe("the card's rows as drawn (ChatAboutBand)", () => {
  type El = { type: unknown; props: Record<string, unknown> & { children?: unknown } };
  const draw = async (band: BandView) => {
    const { ChatAboutBand } = await import("@/components/chat/ChatAboutBand");
    return renderToStaticMarkup(createElement(ChatAboutBand, { band }));
  };
  const links = (html: string) => [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], inner: m[2] }));
  const CHEVRON = 'd="M14.5 6 8.5 12l6 6"';

  it("each row a link to its page with its chevron — a gone advert's too, and nothing said before a tap", async () => {
    const gone = bandView(of("property", { status: "removed" }), { chatId: "c-1", otherId: OTHER, today: "2026-12-01" });
    const html = await draw(gone);
    expect(links(html).map((l) => l.href)).toEqual([`/properties/${ID}`]);
    expect(links(html)[0].inner).toContain(CHEVRON);
    expect(html).not.toContain(ADVERT_GONE);
    expect(html).not.toContain("<button");
    const offer = await draw(bandView(of("request", { quote: "pending" }), { chatId: "c-1", otherId: OTHER, today: "2026-12-01" }));
    expect(links(offer).map((l) => l.href)).toEqual([`/requests/${ID}`, `/me/offers/${ID}`]);
    expect(links(offer).every((l) => l.inner.includes(CHEVRON))).toBe(true);
    const plan = await draw(bandView(of("request", { mine: true, quote: "approved", hire: "hired", milestones: { current: null, allDone: false, waitsForMe: false } }),
      { chatId: "c-1", otherId: OTHER, today: "2026-12-01" }));
    expect(links(plan).map((l) => l.href)).toEqual([`/me/requests/${ID}`, "/me/chats/c-1/milestones"]);
    expect(links(plan).every((l) => l.inner.includes(CHEVRON))).toBe(true);
  });

  it("a plain click reads first and keeps the link from going; a click the browser keeps goes as a link and reads nothing", async () => {
    const { Row } = await import("@/components/chat/ChatAboutBand");
    const opened: string[] = [];
    const el = Row({ href: "/properties/p", label: "x", onOpen: () => opened.push("read"), children: "x" }) as unknown as El;
    expect(el.props.href).toBe("/properties/p");
    const press = (o: Partial<{ ctrlKey: boolean; button: number }>) => {
      let prevented = false;
      (el.props.onClick as (e: unknown) => void)({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, ...o, preventDefault: () => { prevented = true; } });
      return prevented;
    };
    expect(press({})).toBe(true);
    expect(opened).toEqual(["read"]);
    expect(press({ ctrlKey: true })).toBe(false);
    expect(press({ button: 1 })).toBe(false);
    expect(opened).toEqual(["read"]);
    // The milestones row opens its page as a link does, with no read: the app's `_openMilestones` pushes the page.
    const plain = Row({ href: "/me/chats/c-1/milestones", label: "x", children: "x" }) as unknown as El;
    expect(plain.props.onClick).toBeUndefined();
    expect(ROOM.slice(ROOM.indexOf("Future<void> _openMilestones() async {"), ROOM.indexOf("late final MilestoneStore _plans"))).not.toMatch(/await [a-z_.]*(load|read|fetch|mineDetail)/i);
  });

  it("the room's band is told whether the visitor sees the board, from the account the page already read", () => {
    const page = readFileSync(join(__dirname, "..", "..", "app/me/chats/[id]/page.tsx"), "utf8");
    expect(page).toContain('seesBoard: me?.role === "contractor" };');
    expect(page).toContain("seesBoard={seesBoard}");
    const room = readFileSync(join(__dirname, "..", "..", "components/chat/ChatRoomApi.tsx"), "utf8");
    expect(room).toContain("const band = about ? bandView(about, { chatId, otherId, today, seesBoard }) : null;");
  });
});
