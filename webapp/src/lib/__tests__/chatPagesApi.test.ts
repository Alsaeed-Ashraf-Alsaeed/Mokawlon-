// منصة مقاولون — «المحادثات» (/me/chats) and one conversation (/me/chats/[id]) on the new backend (W-14b): read in the
// visitor's own transaction through core's J1, J8 and J3, the room handed what J3 answers and nothing more; the Firebase
// build left as it was. The chats page has the app's tabs and cards since W1 of the closed-chats plan: it is rendered to
// HTML here, with core's own row mapping in between (the stand-in transaction answers as chat_threads_open would), and read
// as a browser gets it — every tab and chip a link, every red count, every card's words, and no photograph of a listing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[], visitor: true,
  tx: [] as Array<{ text: string; values?: unknown[] }>,
  threads: [] as Record<string, unknown>[], messages: [] as Record<string, unknown>[],
  counts: {} as Record<string, number>,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
// The visitor's transaction: answers core's chat statements from the stand-in rows, as chat_threads_open and messages
// would for the account `ME`.
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = {
      query: async (text: string, values?: unknown[]) => {
        server.tx.push({ text, values });
        // J3 first: since the chat card (13 Nov 2026) its one row is read with the card's subqueries, and those order their
        // own rows (a deal, a contractor's trades), so «ORDER BY» alone no longer tells J1 from it.
        if (text.includes("FROM chat_threads_open t WHERE t.id = $1")) {
          return { rows: server.threads.filter((t) => t.id === values?.[0]) };
        }
        // J8 with its tabs: one row of sums.
        if (text.includes("AS open_all")) return { rows: [server.counts] };
        if (text.includes("FROM chat_threads_open t") && text.includes("ORDER BY")) {
          // J1's limit is its last parameter: since the chats page's tabs (13 Nov 2026) J1 binds what it uses, so a first page
          // with no tab binds the limit alone, and a next page the cursor's two keys before it.
          return { rows: server.threads.slice(0, Number(values?.[values.length - 1])) };
        }
        if (text.includes("FROM messages m")) return { rows: server.messages.slice(0, Number(values?.[2])) };
        return { rows: [] };
      },
    };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), "+966590008011") }));
vi.mock("@/lib/data/chat", () => ({
  myThreads: async () => (server.asked.push("myThreads (Firebase)"), []),
  myThread: async () => (server.asked.push("myThread (Firebase)"), null),
}));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { throw new Error("Firebase read on the API build"); } }));
// The catalogues the boards read, stood in: asked only when a card names a place or a person has trades.
vi.mock("@/lib/data/placeCatalogue", () => ({
  places: () => (server.asked.push("places"), {
    cardPlaceNames: async (row: { cityId: number | null; districtId: number | null }) => ({
      city: row.cityId === 1 ? "الرياض" : null, district: row.districtId === 10 ? "الملقا" : null,
    }),
  }),
}));
vi.mock("@/lib/data/tradeCatalogue", () => ({
  trades: () => (server.asked.push("trades"), {
    tradeNames: async (ids: number[]) => ids.map((n) => ({ 7: "سباك", 9: "كهربائي" } as Record<number, string>)[n]).filter(Boolean),
  }),
}));
// Drawn as plain markup, each keeping its name so a tree walk finds it (the room's tests read the tree, the inbox's the HTML).
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { title: string; children?: ReactNode }) { return createElement("main", { "data-title": p.title }, p.children); },
  Empty: function Empty(p: { text: string }) { return createElement("p", { "data-empty": "" }, p.text); },
}));
vi.mock("@/components/motion/Reveal", () => ({ Reveal: function Reveal(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("@/components/nav/AppLink", () => ({
  AppLink: function AppLink(p: { href: string; children?: ReactNode; className?: string; "aria-current"?: string }) {
    return createElement("a", { href: p.href, "aria-current": p["aria-current"], "data-class": p.className }, p.children);
  },
}));
vi.mock("next/image", () => ({ default: function Image(p: { src: string; alt: string }) { return createElement("img", { src: p.src, alt: p.alt }); } }));
vi.mock("@/components/chat/ChatRoom", () => ({ ChatRoom: function ChatRoom() { return null; } }));
vi.mock("@/components/chat/ChatRoomApi", () => ({ ChatRoomApi: function ChatRoomApi() { return null; } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { server.asked.push("notFound"); throw new Error("NEXT_NOT_FOUND"); },
}));

const uuid = (kind: number, n: number) => `0199${kind}${String(n).padStart(3, "0")}-0000-7000-8000-000000000000`;
const ME = uuid(1, 1);
const T = (n: number) => uuid(2, n);
const M = (n: number) => uuid(3, n);
const ADVERT = uuid(5, 1);

/** A chat_threads_open row, the visitor on the low side when `low`; `card` is what J1's card subqueries add (about, person). */
function threadRow(n: number, other: { id: string; name: string }, opts: {
  low?: boolean; unread?: [number, number]; kind?: string; about?: Record<string, unknown>; person?: Record<string, unknown>;
  closed?: "agreed" | "readOnly"; summary?: string; image?: string; gone?: boolean;
} = {}) {
  const low = opts.low ?? true;
  const [mine, theirs] = opts.unread ?? [0, 0];
  const at = `2026-10-${String(30 - (n % 28)).padStart(2, "0")} 09:00:00.123456+00`;
  return {
    id: T(n), party_low: low ? ME : other.id, party_high: low ? other.id : ME,
    project_summary: opts.summary ?? (n === 1 ? "ترميم حمام" : ""), request_id: null, last_message_text: `آخر رسالة ${n}`,
    last_message_at: at, last_message_sender: other.id, unread_low: low ? mine : theirs, unread_high: low ? theirs : mine,
    created_at: "2026-10-01 09:00:00+00", name_low: low ? "أنا" : other.name, name_high: low ? other.name : "أنا",
    image_low: low ? "" : opts.image ?? "", image_high: low ? opts.image ?? "" : "", me: ME, sort_key: at,
    advert_kind: opts.kind ?? null, advert_id: opts.kind ? ADVERT : null,
    gone_low: !low && (opts.gone ?? false), gone_high: low && (opts.gone ?? false),
    closed_at: opts.closed ? "2026-10-02 09:00:00+00" : null, closed_as: opts.closed ?? null,
    about: opts.about ?? null, person: opts.person ?? null,
  };
}
/** A messages row, newest first as J3's read orders them. */
const messageRow = (n: number, mine: boolean) => ({
  id: M(n), sender_id: mine ? ME : uuid(4, 1), text: `رسالة ${n}`, image_url: null,
  sent_at: `2026-10-31T09:${String(n % 60).padStart(2, "0")}:00Z`, me: ME,
});
/** J8's row: every sum 0 but those given. */
function counts(given: Record<string, number> = {}): Record<string, number> {
  const row: Record<string, number> = { n: 0 };
  for (const s of ["open", "closed"]) for (const k of ["all", "property", "listing", "request", "people"]) row[`${s}_${k}`] = 0;
  return { ...row, ...given };
}

beforeEach(() => {
  server.mode = "api"; server.asked.length = 0; server.visitor = true; server.tx.length = 0;
  server.threads = []; server.messages = []; server.counts = counts();
});

function elements(node: unknown, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) { for (const n of node) elements(n, out); return out; }
  if (node && typeof node === "object" && "props" in node) {
    out.push(node as ReactElement);
    elements((node as ReactElement<{ children?: unknown }>).props.children, out);
  }
  return out;
}
const named = (tree: ReactElement[], name: string) =>
  tree.filter((e) => typeof e.type === "function" && (e.type as { name?: string }).name === name);
const props = <P>(e: ReactElement) => e.props as P;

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

/** The chats page at `query`, as the HTML a browser gets. */
async function inbox(query: Record<string, string> = {}): Promise<string> {
  const { default: ChatsPage } = await import("@/app/me/chats/page");
  return renderToStaticMarkup(await resolved(await ChatsPage({ searchParams: Promise.resolve(query) })) as ReactElement);
}
async function chat(id: string) {
  const { default: ChatRoomPage } = await import("@/app/me/chats/[id]/page");
  return elements(await ChatRoomPage({ params: Promise.resolve({ id }) }));
}

/** The links an HTML carries, in order: their address, whether they are the current one, their words (each tag a |), and their markup. */
function links(html: string): { href: string; current: boolean; text: string; html: string }[] {
  return [...html.matchAll(/<a href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g)].map(([, href, attrs, inner]) => ({
    href: href.replaceAll("&amp;", "&"), current: /aria-current="/.test(attrs), text: inner.replace(/<[^>]+>/g, "|"), html: inner,
  }));
}
/** The words of an HTML fragment, its tags as one space. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** The tab and chip links: those to the chats page itself, minus the next page's. */
const tabLinks = (html: string) => links(html).filter((l) => /^\/me\/chats(\?|$)/.test(l.href) && !l.href.includes("cursor="));

describe("«المحادثات» on the new backend: J1 by tab and J8, as the visitor", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-13T12:00:00.000Z")); });
  afterEach(() => vi.useRealTimers());

  it("reads the tab's page, then every tab's count, in the visitor's one transaction, and nothing from Firebase", async () => {
    await inbox();
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.tx).toHaveLength(2);
    // J1, «مفتوحة» «الكل»: the open chats, no kind, a page of 20 asked as 21 (the app's page).
    expect(server.tx[0].text).toContain("FROM chat_threads_open t");
    expect(server.tx[0].text).toContain("t.closed_at IS NULL");
    expect(server.tx[0].text).not.toContain("t.advert_kind = $");
    expect(server.tx[0].values).toEqual([21]);
    // J8: one pass, every tab's sum.
    expect(server.tx[1].text).toContain("AS open_all");
    expect(server.tx[1].text).toContain("AS closed_people");
  });

  it("each tab asks J1 its own state and kind; «الأشخاص» under «مغلقة» is «الكل» there", async () => {
    const people = "coalesce(t.advert_kind, '') NOT IN ('property', 'listing', 'request')";
    const cases: [Record<string, string>, string, unknown[], string | null][] = [
      [{ state: "open" }, "t.closed_at IS NULL", [21], null],
      [{ state: "open", kind: "property" }, "t.closed_at IS NULL", ["property", 21], "t.advert_kind = $1"],
      [{ state: "open", kind: "request" }, "t.closed_at IS NULL", ["request", 21], "t.advert_kind = $1"],
      [{ state: "open", kind: "listing" }, "t.closed_at IS NULL", ["listing", 21], "t.advert_kind = $1"],
      [{ state: "open", kind: "people" }, "t.closed_at IS NULL", [21], people],
      [{ kind: "people" }, "t.closed_at IS NULL", [21], people],
      [{ state: "closed" }, "t.closed_at IS NOT NULL", [21], null],
      [{ state: "closed", kind: "listing" }, "t.closed_at IS NOT NULL", ["listing", 21], "t.advert_kind = $1"],
      [{ state: "closed", kind: "people" }, "t.closed_at IS NOT NULL", [21], null],
    ];
    for (const [query, state, values, kind] of cases) {
      server.tx.length = 0;
      await inbox(query);
      const j1 = server.tx[0];
      expect(j1.text, JSON.stringify(query)).toContain(state);
      expect(j1.values, JSON.stringify(query)).toEqual(values);
      if (kind) expect(j1.text, JSON.stringify(query)).toContain(kind);
      else expect(j1.text, JSON.stringify(query)).not.toMatch(/\bt\.advert_kind = \$|coalesce\(t\.advert_kind/);
    }
  });

  it("the two top tabs and the chips are links to their tabs, in the app's order, the one shown current", async () => {
    expect(tabLinks(await inbox()).map((l) => [l.text.replaceAll("|", ""), l.href, l.current])).toEqual([
      ["مفتوحة", "/me/chats", true], ["مغلقة", "/me/chats?state=closed", false],
      ["الكل", "/me/chats", true], ["العقارات", "/me/chats?state=open&kind=property", false],
      ["المشاريع", "/me/chats?state=open&kind=request", false], ["السلع", "/me/chats?state=open&kind=listing", false],
      ["الأشخاص", "/me/chats?state=open&kind=people", false],
    ]);
    // «مغلقة»: four chips, no «الأشخاص».
    expect(tabLinks(await inbox({ state: "closed", kind: "listing" })).map((l) => [l.text.replaceAll("|", ""), l.href, l.current])).toEqual([
      ["مفتوحة", "/me/chats", false], ["مغلقة", "/me/chats?state=closed", true],
      ["الكل", "/me/chats?state=closed", false], ["العقارات", "/me/chats?state=closed&kind=property", false],
      ["المشاريع", "/me/chats?state=closed&kind=request", false], ["السلع", "/me/chats?state=closed&kind=listing", true],
    ]);
  });

  it("the red counts are J8's: on each top tab and on each chip's corner, «99+» above 99, nothing at 0", async () => {
    server.counts = counts({ n: 100, open_all: 150, open_property: 3, open_people: 0, closed_all: 7, closed_listing: 100 });
    const counted = (html: string) => tabLinks(html).map((l) => l.text.split("|").filter(Boolean));
    expect(counted(await inbox())).toEqual([
      ["مفتوحة", "99+"], ["مغلقة", "7"], ["الكل", "99+"], ["العقارات", "3"], ["المشاريع"], ["السلع"], ["الأشخاص"],
    ]);
    expect(counted(await inbox({ state: "closed" }))).toEqual([
      ["مفتوحة", "99+"], ["مغلقة", "7"], ["الكل", "7"], ["العقارات"], ["المشاريع"], ["السلع", "99+"],
    ]);
    // A numeral kept left to right, so «99+» never reads «+99».
    expect(await inbox()).toContain('dir="ltr">99+</span>');
  });

  it("a top tab counts its own «الكل», whichever chip is chosen; a chip, its own tab under the top tab shown", async () => {
    server.counts = counts({ n: 100, open_all: 150, open_property: 3, open_people: 4, closed_all: 7, closed_property: 0, closed_listing: 100 });
    const counted = (html: string) => tabLinks(html).map((l) => l.text.split("|").filter(Boolean));
    // On a chip that is not «الكل», each top tab still says its whole state's number, as the app's `_topTabs` (ChatTabKind.all).
    expect(counted(await inbox({ state: "open", kind: "property" }))).toEqual([
      ["مفتوحة", "99+"], ["مغلقة", "7"], ["الكل", "99+"], ["العقارات", "3"], ["المشاريع"], ["السلع"], ["الأشخاص", "4"],
    ]);
    expect(counted(await inbox({ state: "closed", kind: "property" }))).toEqual([
      ["مفتوحة", "99+"], ["مغلقة", "7"], ["الكل", "7"], ["العقارات"], ["المشاريع"], ["السلع", "99+"],
    ]);
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/chats_page.dart"), "utf8");
    expect(app).toContain("ChatUnread.labelOf(counts.countOf(ChatTab(state, ChatTabKind.all)))");
  });

  it("each card as the app draws it: a property's, a closed project's, a person's, a sponsored ad's, a deleted account's", async () => {
    server.threads = [
      threadRow(1, { id: uuid(4, 1), name: "مؤسسة ضحى" }, {
        kind: "property", unread: [2, 0], about: {
          title: "شقة في الملقا", mine: false, status: "live", property_type: "apartment", offer_type: "yearlyRent",
          offer_group: "rent", price: 85000, price_negotiable: false, area: 120, bedrooms: 3, bathrooms: 2, city_id: 1,
          district_id: 10, deal: { state: "proposed", mine: false },
        },
      }),
      threadRow(2, { id: uuid(4, 2), name: "أبو فهد" }, {
        kind: "request", closed: "readOnly", low: false, about: {
          title: "ترميم فيلا", mine: false, status: "completed", project_type_key: "structure", trades: [], budget_min: 50000,
          budget_max: 80000, is_urgent: true, applications_count: 5, city_id: 1, district_id: null, quote: "approved", hire: null,
        },
      }),
      threadRow(3, { id: uuid(4, 3), name: "مؤسسة البناء" }, {
        image: "https://files.mokawlon.com/public/avatars/b.webp", person: {
          kind: "contractor", city: "جدة", verified: true, nafath_verified: true, ratings_overall_count: 12,
          ratings_overall_avg: "4.5", trades: [{ tradeId: 7, ordinal: 1, isPrimary: true }, { tradeId: 9, ordinal: 2, isPrimary: false }],
        },
      }),
      threadRow(4, { id: uuid(4, 4), name: "" }, {
        kind: "sponsoredAd", about: { title: "خصم على العزل", mine: true, status: "live", price: 500, price_text: "", city_id: 1 },
        person: { kind: "customer", city: null, verified: false, nafath_verified: false, ratings_overall_count: 0, ratings_overall_avg: null },
      }),
      threadRow(5, { id: uuid(4, 5), name: "" }, { summary: "ترميم قديم", gone: true }),
    ];
    const html = await inbox();
    const cards = links(html).filter((l) => l.href.startsWith("/me/chats/"));
    expect(cards.map((c) => c.href)).toEqual([1, 2, 3, 4, 5].map((n) => `/me/chats/${T(n)}`));
    const said = cards.map((c) => text(c.text.replaceAll("|", " ")));
    expect(said).toEqual([
      "م مؤسسة ضحى المعلن منذ 15 يومًا آخر رسالة 1 2 شقة في الملقا متاح شقة · إيجار سنوي · 3 غرف نوم · 2 دورات مياه · 120 م² · الرياض · الملقا 85,000 ريال / سنويًا بانتظار التأكيد",
      "أ أبو فهد العميل منذ 16 يومًا آخر رسالة 2 ترميم فيلا مكتمل بناء عظم · 5 متقدم · الرياض من 50,000 إلى 80,000 ريال للقراءة فقط",
      "مؤسسة البناء مقاول منذ 17 يومًا جدة · 4.5 (12) · سباك · كهربائي آخر رسالة 3",
      "أ أحد المستخدمين صاحب مشروع أو عقار منذ 18 يومًا آخر رسالة 4 بخصوص إعلانك: خصم على العزل متاح",
      "حساب غير موجود منذ 19 يومًا آخر رسالة 5 بخصوص: ترميم قديم",
    ]);
    // The two marks, named for a screen reader in the app's words.
    expect(cards[2].html).toContain('aria-label="حساب موثق"');
    expect(cards[2].html).toContain('aria-label="موثق عبر النفاذ الوطني"');
    // Each catalogue asked once, for the cards that need it.
    expect(server.asked).toEqual(["asVisitor", "places", "trades"]);
  });

  it("no photograph of a listing: the one picture on a card is the person's own", async () => {
    const photo = "https://files.mokawlon.com/public/avatars/b.webp";
    server.threads = [
      threadRow(1, { id: uuid(4, 1), name: "مؤسسة ضحى" }, {
        kind: "property", image: photo, about: {
          title: "شقة", mine: false, status: "live", property_type: "apartment", offer_type: "sale", offer_group: "sale",
          price: 1, area: 1, bedrooms: 1, bathrooms: 1, city_id: 1, district_id: 10, deal: null,
          cover: "https://files.mokawlon.com/public/listing/cover.webp", photos: 5,
        },
      }),
      threadRow(2, { id: uuid(4, 2), name: "سعد" }, { kind: "listing", about: { title: "أسمنت", mine: false, status: "live", category_key: "cement" } }),
    ];
    const html = await inbox();
    expect([...html.matchAll(/<img [^>]*>/g)].map((m) => m[0])).toEqual([`<img src="${photo}" alt=""/>`]);
    expect(html).not.toContain("cover.webp");
  });

  it("no catalogue is asked when no card needs a name", async () => {
    server.threads = [threadRow(1, { id: uuid(4, 1), name: "مقاول" })];
    await inbox();
    expect(server.asked).toEqual(["asVisitor"]);
  });

  it("a twenty-first conversation is the next page: its link carries the tab and the tab's cursor, and follows it", async () => {
    server.threads = Array.from({ length: 21 }, (_, i) => threadRow(i + 1, { id: uuid(4, i + 1), name: `مقاول ${i + 1}` }, { kind: "listing" }));
    const html = await inbox({ state: "closed", kind: "listing" });
    expect(links(html).filter((l) => l.href.startsWith("/me/chats/"))).toHaveLength(20);
    const next = links(html).find((l) => l.href.includes("cursor="))!;
    expect(next.text).toBe("محادثات أقدم");
    expect(next.href.startsWith("/me/chats?state=closed&kind=listing&cursor=")).toBe(true);
    server.tx.length = 0;
    await inbox(Object.fromEntries(new URL(next.href, "https://x.invalid").searchParams));
    expect(server.tx[0].values).toEqual(["listing", server.threads[19].sort_key, T(20), 21]);
  });

  it("a cursor of another tab, or none at all, reads this tab from the top, and nothing is asked for it", async () => {
    server.threads = Array.from({ length: 21 }, (_, i) => threadRow(i + 1, { id: uuid(4, i + 1), name: `مقاول ${i + 1}` }));
    const minted = new URL(links(await inbox()).find((l) => l.href.includes("cursor="))!.href, "https://x.invalid").searchParams.get("cursor")!;
    // Minted for «مفتوحة» «الكل», and good there.
    server.tx.length = 0;
    await inbox({ cursor: minted });
    expect(server.tx[0].values).toEqual([server.threads[19].sort_key, T(20), 21]);
    for (const [query, top] of [
      [{ state: "closed", kind: "property", cursor: minted }, "/me/chats?state=closed&kind=property"],
      [{ state: "open", kind: "people", cursor: minted }, "/me/chats?state=open&kind=people"],
      [{ cursor: "not-a-cursor" }, "/me/chats"],
    ] as [Record<string, string>, string][]) {
      server.tx.length = 0;
      await expect(inbox(query)).rejects.toThrow(`NEXT_REDIRECT ${top}`);
      expect(server.tx, JSON.stringify(query)).toEqual([]);
    }
  });

  it("an empty tab says what it would hold, in the app's words", async () => {
    expect(await inbox({ state: "closed", kind: "property" })).toContain('<p data-empty="">لا توجد محادثات مغلقة عن عقارات</p>');
    expect(await inbox({ state: "open", kind: "people" })).toContain('<p data-empty="">لا توجد محادثات مع أشخاص بعد</p>');
    expect(await inbox()).toContain('<p data-empty="">لا توجد محادثات بعد</p>');
  });

  it("the contract line, the app's words, at the top of every tab, an empty one too, and in no card", async () => {
    const { CHATS_CONTRACT_TEXT } = await import("@/components/chat/ChatsContract");
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/chat/chats_contract.dart"), "utf8");
    expect(app).toContain(`const String chatsContractText = '${CHATS_CONTRACT_TEXT}';`);
    expect(CHATS_CONTRACT_TEXT).toBe("محادثتك مع المستخدم هي العقد بينكما");
    server.threads = [threadRow(1, { id: uuid(4, 1), name: "مقاول" })];
    for (const query of [{}, { state: "closed" }, { state: "open", kind: "people" }] as Record<string, string>[]) {
      const html = await inbox(query);
      expect(html.split(CHATS_CONTRACT_TEXT), JSON.stringify(query)).toHaveLength(2);
      // Above the tabs, under the page's title.
      expect(html.indexOf(CHATS_CONTRACT_TEXT), JSON.stringify(query)).toBeLessThan(html.indexOf('<nav aria-label="المحادثات"'));
      expect(html.indexOf('data-title="المحادثات"')).toBeLessThan(html.indexOf(CHATS_CONTRACT_TEXT));
      for (const card of links(html).filter((l) => l.href.startsWith("/me/chats/"))) expect(card.html).not.toContain(CHATS_CONTRACT_TEXT);
    }
  });

  it("nobody signed in goes to the sign-in page, and back to the tab after", async () => {
    server.visitor = false;
    await expect(inbox()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fchats");
    await expect(inbox({ state: "closed" })).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent("/me/chats?state=closed")}`);
  });

  it("the Firebase build still reads Firebase, and draws its one list", async () => {
    server.mode = "firebase";
    const html = await inbox({ state: "closed" });
    expect(server.asked).toEqual(["currentPhone", "myThreads (Firebase)"]);
    expect(html).not.toContain("مغلقة");
    expect(html).toContain("لا توجد محادثات");
  });
});

describe("one conversation on the new backend: J3, as the visitor", () => {
  const room = (tree: ReactElement[]) => {
    const [r] = named(tree, "ChatRoomApi");
    return props<Record<string, unknown>>(r);
  };

  it("hands the room J3's thread and messages, oldest first, and no more than the room draws", async () => {
    server.threads = [threadRow(1, { id: uuid(4, 1), name: "مؤسسة ضحى" }, { low: false, unread: [3, 9] })];
    server.messages = [messageRow(3, false), messageRow(2, true), messageRow(1, false)];
    const tree = await chat(T(1));
    expect(server.asked).toEqual(["asVisitor"]);
    expect(room(tree)).toEqual({
      chatId: T(1), otherId: uuid(4, 1), otherName: "مؤسسة ضحى", initialUnread: 3, hasOlder: false,
      initial: [1, 2, 3].map((n) => ({
        id: M(n), mine: n === 2, text: `رسالة ${n}`, imageUrl: null, sentAt: new Date(messageRow(n, false).sent_at).toISOString(),
      })),
      // Open, about no project, nobody gone (W2: chatRoomClosed.test.ts holds the rest).
      closure: { closedAs: "", project: false, gone: false },
    });
    const [shell] = named(tree, "MeShell");
    expect(props<{ title: string; lede?: string }>(shell)).toMatchObject({ title: "مؤسسة ضحى", lede: "ترميم حمام" });
    // J3's page: 25, asked as 26.
    expect(server.tx.find((q) => q.text.includes("FROM messages m"))?.values).toEqual([T(1), null, 26]);
  });

  it("a whole page of 25 offers older messages", async () => {
    server.threads = [threadRow(2, { id: uuid(4, 1), name: "" })];
    server.messages = Array.from({ length: 26 }, (_, i) => messageRow(26 - i, false));
    const r = room(await chat(T(2)));
    expect(r.hasOlder).toBe(true);
    expect((r.initial as unknown[]).length).toBe(25);
    expect(r.otherName).toBe("أحد المستخدمين");
  });

  it("a conversation that is not the visitor's, or that a block has closed, is not found", async () => {
    await expect(chat(T(9))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.asked).toEqual(["asVisitor", "notFound"]);
  });

  it("an id that is not a uuid is no conversation, and is not asked", async () => {
    await expect(chat("966590008011_966590008012")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.asked).toEqual(["notFound"]);
  });

  it("nobody signed in goes to the sign-in page, and back to this conversation after", async () => {
    server.visitor = false;
    await expect(chat(T(1))).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent(`/me/chats/${T(1)}`)}`);
  });

  it("the Firebase build still reads Firebase", async () => {
    server.mode = "firebase";
    await expect(chat("966590008011_966590008012")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(server.asked).toEqual(["currentPhone", "myThread (Firebase)", "notFound"]);
  });
});
