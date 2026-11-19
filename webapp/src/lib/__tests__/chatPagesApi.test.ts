// منصة مقاولون — «المحادثات» (/me/chats) and one conversation (/me/chats/[id]) on the new backend (W-14b): read in the
// visitor's own transaction through core's J1, J8 and J3, the room handed what J3 answers and nothing more; the Firebase
// build left as it was. The chats page has the app's tabs and cards since W1 of the closed-chats plan: it is rendered to
// HTML here, with core's own row mapping in between (the stand-in transaction answers as chat_threads_open would), and read
// as a browser gets it — every tab and chip a link, every red count, every card's words, and no photograph of a listing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import type { ChatCardView } from "@/lib/models/chatCard";
import { join } from "node:path";

const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[], visitor: true,
  tx: [] as Array<{ text: string; values?: unknown[] }>,
  threads: [] as Record<string, unknown>[], messages: [] as Record<string, unknown>[],
  counts: {} as Record<string, number>,
  me: [] as Record<string, unknown>[],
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
        if (text.includes('AS "open_all"')) return { rows: [server.counts] };
        if (text.includes("FROM chat_threads_open t") && text.includes("ORDER BY")) {
          // J1's limit is its last parameter: since the chats page's tabs (13 Nov 2026) J1 binds what it uses, so a first page
          // with no tab binds the limit alone, and a next page the cursor's two keys before it.
          return { rows: server.threads.slice(0, Number(values?.[values.length - 1])) };
        }
        if (text.includes("FROM messages m")) return { rows: server.messages.slice(0, Number(values?.[2])) };
        // Core's readMe: the visitor's own account, for the picture beside their own messages.
        if (text.includes("FROM accounts a") && text.includes("WHERE a.id = app_account_id()")) return { rows: server.me };
        return { rows: [] };
      },
    };
    // And the account the transaction is read as, as asVisitor hands it back (the contract dialog's box is kept under it).
    return { value: await read(tx), accountId: ME };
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
vi.mock("@/components/nav/ReadsAgainWhenShown", () => ({ ReadsAgainWhenShown: function ReadsAgainWhenShown() { return null; } }));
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
  for (const s of ["open", "agreed", "readOnly", "closed"]) for (const k of ["all", "property", "listing", "request", "people"]) row[`${s}_${k}`] = 0;
  return { ...row, ...given };
}

beforeEach(() => {
  server.mode = "api"; server.asked.length = 0; server.visitor = true; server.tx.length = 0; server.me = [];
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
    // J1 and J8, and nothing else: whose chats they are (the contract dialog's account, 440069ff) is the account the
    // transaction was read as, which asVisitor hands back, so the page runs no statement of its own for it.
    expect(server.tx).toHaveLength(2);
    // J1, «نشطة» «الكل»: the open chats, no kind, a page of 20 asked as 21 (the app's page).
    expect(server.tx[0].text).toContain("FROM chat_threads_open t");
    expect(server.tx[0].text).toContain("t.closed_at IS NULL");
    expect(server.tx[0].text).not.toContain("t.advert_kind = $");
    expect(server.tx[0].values).toEqual([21]);
    // J8: one pass, every tab's sum, the three top tabs' among them.
    for (const name of ["open_all", "agreed_all", "readOnly_people", "closed_people"]) expect(server.tx[1].text).toContain(`AS "${name}"`);
  });

  it("each tab asks J1 its own state and kind; «الأشخاص» under «مكتملة» or «مغلقة» is «الكل» there; the old «مغلقة» address asks the read-only alone", async () => {
    const people = "coalesce(t.advert_kind, '') NOT IN ('property', 'listing', 'request')";
    const cases: [Record<string, string>, string, unknown[], string | null][] = [
      [{ state: "open" }, "t.closed_at IS NULL", [21], null],
      [{ state: "open", kind: "property" }, "t.closed_at IS NULL", ["property", 21], "t.advert_kind = $1"],
      [{ state: "open", kind: "request" }, "t.closed_at IS NULL", ["request", 21], "t.advert_kind = $1"],
      [{ state: "open", kind: "listing" }, "t.closed_at IS NULL", ["listing", 21], "t.advert_kind = $1"],
      [{ state: "open", kind: "people" }, "t.closed_at IS NULL", [21], people],
      [{ kind: "people" }, "t.closed_at IS NULL", [21], people],
      [{ state: "agreed" }, "t.closed_as = 'agreed'", [21], null],
      [{ state: "agreed", kind: "request" }, "t.closed_as = 'agreed'", ["request", 21], "t.advert_kind = $1"],
      [{ state: "agreed", kind: "people" }, "t.closed_as = 'agreed'", [21], null],
      [{ state: "readOnly" }, "t.closed_as = 'readOnly'", [21], null],
      [{ state: "readOnly", kind: "listing" }, "t.closed_as = 'readOnly'", ["listing", 21], "t.advert_kind = $1"],
      [{ state: "readOnly", kind: "people" }, "t.closed_as = 'readOnly'", [21], null],
      // A link to the two-tab page's «مغلقة» (a notice's, a bookmark's): «مغلقة» of the three, never both closings.
      [{ state: "closed" }, "t.closed_as = 'readOnly'", [21], null],
      [{ state: "closed", kind: "listing" }, "t.closed_as = 'readOnly'", ["listing", 21], "t.advert_kind = $1"],
    ];
    for (const [query, state, values, kind] of cases) {
      server.tx.length = 0;
      await inbox(query);
      const j1 = server.tx[0];
      expect(j1.text, JSON.stringify(query)).toContain(state);
      expect(j1.values, JSON.stringify(query)).toEqual(values);
      if (kind) expect(j1.text, JSON.stringify(query)).toContain(kind);
      else expect(j1.text, JSON.stringify(query)).not.toMatch(/\bt\.advert_kind = \$|coalesce\(t\.advert_kind/);
      // One state, never another's test with it: «مغلقة» is not «both closings», «نشطة» not a closing.
      const tests = ["t.closed_at IS NULL", "t.closed_at IS NOT NULL", "t.closed_as = 'agreed'", "t.closed_as = 'readOnly'"];
      expect(tests.filter((t) => j1.text.includes(t)), JSON.stringify(query)).toEqual([state]);
    }
  });

  it("every chats list is sorted by its latest message, newest first: an unread chat keeps its highlight and its place (c73d7294)", async () => {
    // J1's own order, asked of the database for every tab and kind: the latest message (or the opening) first, the id as the
    // tiebreak; no unread-first group since 18 Nov (the owner: «I want to sort every chat list with the latest message sent»).
    server.threads = [
      threadRow(1, { id: uuid(4, 1), name: "الأحدث" }),
      threadRow(2, { id: uuid(4, 2), name: "غير مقروءة" }, { unread: [4, 0] }),
      threadRow(3, { id: uuid(4, 3), name: "الأقدم" }),
    ];
    const html = await inbox();
    const j1 = server.tx.find((q) => q.text.includes("FROM chat_threads_open t") && q.text.includes("ORDER BY"))!.text;
    expect(j1).toContain("ORDER BY coalesce(t.last_message_at, t.created_at) DESC, t.id DESC");
    expect(j1).not.toMatch(/unread_(low|high)\s*>\s*0\s*(DESC|THEN)/);
    // The page keeps that order: no sort of its own, the unread one between the two read ones, highlighted where it stands.
    const cards = links(html).filter((l) => l.href.startsWith("/me/chats/") && l.href.length > "/me/chats/".length);
    expect(cards.map((c) => c.href)).toEqual([T(1), T(2), T(3)].map((t) => `/me/chats/${t}`));
    const classOf = (href: string) => html.match(new RegExp(`<a href="${href}"[^>]*data-class="([^"]*)"`))?.[1] ?? "";
    expect(classOf(`/me/chats/${T(2)}`)).toContain("border-accent/60 bg-tint/[0.42]");
    expect(classOf(`/me/chats/${T(1)}`)).toContain("border-black/[0.08] bg-white");
    expect(classOf(`/me/chats/${T(1)}`)).not.toContain("bg-tint/[0.42]");
    // The app's list: the same order where it moves a row itself (chat_cubit.dart's _threadOrder, no unread group).
    const cubit = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/logic/chat_cubit/chat_cubit.dart"), "utf8");
    expect(cubit).toContain("_threadOrder");
    expect(cubit).not.toContain("unreadFirst");
  });

  it("the three top tabs and the chips are links to their tabs, in the app's order, the one shown current", async () => {
    const top = (on: string): [string, string, boolean][] => [
      ["نشطة", "/me/chats", on === "open"], ["مكتملة", "/me/chats?state=agreed", on === "agreed"],
      ["مغلقة", "/me/chats?state=readOnly", on === "readOnly"],
    ];
    expect(tabLinks(await inbox()).map((l) => [l.text.replaceAll("|", ""), l.href, l.current])).toEqual([
      ...top("open"),
      ["الكل", "/me/chats", true], ["العقارات", "/me/chats?state=open&kind=property", false],
      ["المشاريع", "/me/chats?state=open&kind=request", false], ["السلع", "/me/chats?state=open&kind=listing", false],
      ["الأشخاص", "/me/chats?state=open&kind=people", false],
    ]);
    // «مكتملة» and «مغلقة»: four chips each, no «الأشخاص».
    expect(tabLinks(await inbox({ state: "agreed", kind: "request" })).map((l) => [l.text.replaceAll("|", ""), l.href, l.current])).toEqual([
      ...top("agreed"),
      ["الكل", "/me/chats?state=agreed", false], ["العقارات", "/me/chats?state=agreed&kind=property", false],
      ["المشاريع", "/me/chats?state=agreed&kind=request", true], ["السلع", "/me/chats?state=agreed&kind=listing", false],
    ]);
    expect(tabLinks(await inbox({ state: "readOnly", kind: "listing" })).map((l) => [l.text.replaceAll("|", ""), l.href, l.current])).toEqual([
      ...top("readOnly"),
      ["الكل", "/me/chats?state=readOnly", false], ["العقارات", "/me/chats?state=readOnly&kind=property", false],
      ["المشاريع", "/me/chats?state=readOnly&kind=request", false], ["السلع", "/me/chats?state=readOnly&kind=listing", true],
    ]);
  });

  it("the hint above the top tabs says what the tab shown holds, in the app's words, and only its", async () => {
    const { CHATS_STATE_HINT } = await import("@/lib/models/chatTabs");
    for (const state of ["open", "agreed", "readOnly"] as const) {
      const html = await inbox(state === "open" ? {} : { state });
      const at = html.indexOf(`data-hint="${state}"`);
      expect(at, state).toBeGreaterThan(0);
      expect(html, state).toContain(CHATS_STATE_HINT[state]);
      for (const other of (["open", "agreed", "readOnly"] as const).filter((s) => s !== state)) {
        expect(html.includes(CHATS_STATE_HINT[other]), `${other}'s hint under ${state}`).toBe(false);
      }
      // Above the top tabs, and the first words on the page: no contract card above it any more, the contract line is a
      // dialog (the app's 440069ff: «the hint is now the first words on the page (no card, no title)»).
      expect(at, state).toBeLessThan(html.indexOf('aria-label="المحادثات"'));
      expect(html, state).not.toContain("محادثتك مع المستخدم هي العقد بينكما");
      const main = html.indexOf(">", html.indexOf('data-title="المحادثات"')) + 1;
      expect(text(html.slice(main, at).replace(/<[^>]*$/, "")), state).toBe("");
    }
  });

  it("the hint is a small line after an info mark, smaller than every tab's word, and said to a screen reader when it changes", async () => {
    /** A class's own font size, `text-[Npx]`. */
    const px = (cls: string) => Number(cls.match(/(?:^|\s)text-\[(\d+(?:\.\d+)?)px\](?:\s|$)/)?.[1]);
    for (const state of ["open", "agreed", "readOnly"] as const) {
      const html = await inbox(state === "open" ? {} : { state });
      const hint = html.match(/<p data-hint="[^"]*"([^>]*)>([\s\S]*?)<\/p>/);
      expect(hint, state).not.toBeNull();
      const [, attrs, inner] = hint!;
      // A new tab's hint is read out where it stands, the reader left where they are (the app's Semantics liveRegion).
      expect(attrs, state).toContain('aria-live="polite"');
      // The app's Icons.info_outline, before the words.
      expect(inner, state).toMatch(/^<span data-mark="info"[^>]*><svg/);
      // Smaller than every top tab's word and every chip's (the owner, 14 Nov 2026: «make the hint more smaller»).
      const size = px(attrs.match(/class="([^"]*)"/)?.[1] ?? "");
      const tabs = [...html.matchAll(/<a href="(\/me\/chats[^"]*)"([^>]*)>/g)]
        .filter(([, href]) => /^\/me\/chats(\?|$)/.test(href) && !href.includes("cursor="))
        .map(([, , a]) => px(a.match(/class="([^"]*)"/)?.[1] ?? ""));
      expect(tabs.length, state).toBe(state === "open" ? 8 : 7);
      expect([size, ...tabs].every(Number.isFinite), `${state}: ${size} / ${tabs}`).toBe(true);
      expect(size, state).toBeLessThan(Math.min(...tabs));
    }
  });

  it("each top tab carries the app's mark: a conversation going on, a deal made, a lock", async () => {
    const marks = (html: string) => tabLinks(html).slice(0, 3).map((l) => [l.text.split("|").filter(Boolean)[0], l.html.match(/^<span data-mark="([^"]+)"[^>]*><svg/)?.[1]]);
    for (const query of [{}, { state: "agreed" }, { state: "readOnly" }] as Record<string, string>[]) {
      expect(marks(await inbox(query)), JSON.stringify(query)).toEqual([["نشطة", "forum"], ["مكتملة", "handshake"], ["مغلقة", "lock"]]);
    }
    // The app's (chats_page.dart's `_topIcon`), by Material's name for the same outline.
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/chats_page.dart"), "utf8");
    const body = app.match(/static IconData _topIcon\(ChatTabState state\) \{([\s\S]*?)\n {2}\}/)?.[1] ?? "";
    const material: Record<string, string> = { forum_outlined: "forum", handshake_outlined: "handshake", lock_outline: "lock" };
    expect([...body.matchAll(/case ChatTabState\.(\w+):\s*return Icons\.(\w+);/g)].map(([, s, i]) => [s, material[i] ?? i])).toEqual([
      ["open", "forum"], ["agreed", "handshake"], ["closed", "lock"],
    ]);
  });

  it("the red counts are J8's: on each top tab and on each chip's corner, «99+» above 99, nothing at 0", async () => {
    // The two-tab build's `closed` row (both closings) is set to numbers no tab here may say.
    server.counts = counts({ n: 100, open_all: 150, open_property: 3, open_people: 0, agreed_all: 2, agreed_request: 2, readOnly_all: 7,
      readOnly_listing: 100, closed_all: 9, closed_listing: 100, closed_request: 2 });
    const counted = (html: string) => tabLinks(html).map((l) => l.text.split("|").filter(Boolean));
    expect(counted(await inbox())).toEqual([
      ["نشطة", "99+"], ["مكتملة", "2"], ["مغلقة", "7"], ["الكل", "99+"], ["العقارات", "3"], ["المشاريع"], ["السلع"], ["الأشخاص"],
    ]);
    expect(counted(await inbox({ state: "readOnly" }))).toEqual([
      ["نشطة", "99+"], ["مكتملة", "2"], ["مغلقة", "7"], ["الكل", "7"], ["العقارات"], ["المشاريع"], ["السلع", "99+"],
    ]);
    expect(counted(await inbox({ state: "agreed" }))).toEqual([
      ["نشطة", "99+"], ["مكتملة", "2"], ["مغلقة", "7"], ["الكل", "2"], ["العقارات"], ["المشاريع", "2"], ["السلع"],
    ]);
    // A numeral kept left to right, so «99+» never reads «+99».
    expect(await inbox()).toContain('dir="ltr">99+</span>');
  });

  it("a top tab counts its own «الكل», whichever chip is chosen; a chip, its own tab under the top tab shown", async () => {
    server.counts = counts({ n: 100, open_all: 150, open_property: 3, open_people: 4, agreed_all: 1, agreed_property: 1, readOnly_all: 7,
      readOnly_property: 0, readOnly_listing: 100 });
    const counted = (html: string) => tabLinks(html).map((l) => l.text.split("|").filter(Boolean));
    // On a chip that is not «الكل», each top tab still says its whole state's number, as the app's `_topTabs` (ChatTabKind.all).
    expect(counted(await inbox({ state: "open", kind: "property" }))).toEqual([
      ["نشطة", "99+"], ["مكتملة", "1"], ["مغلقة", "7"], ["الكل", "99+"], ["العقارات", "3"], ["المشاريع"], ["السلع"], ["الأشخاص", "4"],
    ]);
    expect(counted(await inbox({ state: "readOnly", kind: "property" }))).toEqual([
      ["نشطة", "99+"], ["مكتملة", "1"], ["مغلقة", "7"], ["الكل", "7"], ["العقارات"], ["المشاريع"], ["السلع", "99+"],
    ]);
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/chats_page.dart"), "utf8");
    expect(app).toContain("ChatUnread.labelOf(counts.countOf(ChatTab(state, ChatTabKind.all)))");
  });

  it("each card as the app draws it: a property's, a closed project's, a person's, a sponsored ad's, a deleted account's, a sold good's, a project in hand's", async () => {
    server.threads = [
      threadRow(1, { id: uuid(4, 1), name: "مؤسسة فوز" }, {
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
      threadRow(6, { id: uuid(4, 6), name: "متجر الحديد" }, {
        kind: "listing", closed: "agreed", about: {
          title: "حديد تسليح", mine: true, status: "sold", category_key: "cement", condition: "isNew", price: 2650, price_text: "",
          price_unit: "total", price_negotiable: false, city_id: 1, district_id: 10, deal: { state: "confirmed", mine: true },
        },
      }),
      threadRow(7, { id: uuid(4, 7), name: "م. فهد" }, {
        kind: "request", about: {
          title: "بناء فيلا", mine: true, status: "inProgress", project_type_key: "structure", trades: [], budget_min: null,
          budget_max: 500000, is_urgent: true, applications_count: 3, city_id: 1, district_id: 10, quote: "pending", hire: "hired",
        },
      }),
    ];
    const html = await inbox();
    const cards = links(html).filter((l) => l.href.startsWith("/me/chats/"));
    expect(cards.map((c) => c.href)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `/me/chats/${T(n)}`));
    const said = cards.map((c) => text(c.text.replaceAll("|", " ")));
    // A listing's ONE row, in its order: the title, the price, the status (the owner, 14 Nov 2026). NOTHING ELSE about it: no
    // facts or place, no deal, quote or hire, no closed footer, open or closed.
    expect(said).toEqual([
      "م مؤسسة فوز المعلن منذ 15 يومًا آخر رسالة 1 2 شقة في الملقا 85,000 ريال / سنويًا متاح",
      "أ أبو فهد العميل منذ 16 يومًا آخر رسالة 2 ترميم فيلا من 50,000 إلى 80,000 ريال مكتمل",
      "مؤسسة البناء مقاول منذ 17 يومًا جدة · 4.5 (12) · سباك · كهربائي آخر رسالة 3",
      "أ أحد المستخدمين صاحب مشروع أو عقار منذ 18 يومًا آخر رسالة 4 بخصوص إعلانك: خصم على العزل متاح",
      "حساب غير موجود منذ 19 يومًا آخر رسالة 5 بخصوص: ترميم قديم",
      "م متجر الحديد مهتم منذ 20 يومًا آخر رسالة 6 حديد تسليح 2650 ريال تم البيع",
      "م م. فهد مقاول منذ 21 يومًا آخر رسالة 7 بناء فيلا حتى 500,000 ريال قيد التنفيذ",
    ]);
    // The two marks, named for a screen reader in the app's words.
    expect(cards[2].html).toContain('aria-label="حساب موثق"');
    expect(cards[2].html).toContain('aria-label="موثق عبر النفاذ الوطني"');
    // The trades catalogue asked once, for the person's card; the place catalogue never: the row names no place.
    expect(server.asked).toEqual(["asVisitor", "trades"]);
  });

  it("a listing's row: the title cut first, the price never cut, the status at the end of the first line", async () => {
    server.threads = [
      threadRow(1, { id: uuid(4, 1), name: "مؤسسة فوز" }, {
        kind: "property", about: {
          title: "شقة في الملقا", mine: false, status: "live", property_type: "apartment", offer_type: "yearlyRent",
          offer_group: "rent", price: 85000, price_negotiable: false, area: 120, bedrooms: 3, bathrooms: 2, city_id: 1, district_id: 10,
        },
      }),
    ];
    const panelsOf = (html: string) => [...html.matchAll(/<div data-panel="listing" class="([^"]*)">([\s\S]*?)<\/a>/g)];
    const panels = panelsOf(await inbox());
    expect(panels).toHaveLength(1);
    const classOf = (inner: string, mark: string) => inner.match(new RegExp(`<(?:div|span) ${mark}="" class="([^"]*)"`))?.[1] ?? null;
    const [[, panelClass, row]] = panels;
    // The panel is the container its 30% is measured against.
    expect(panelClass.split(" ")).toContain("@container");
    const head = classOf(row, "data-head")!.split(" ");
    const price = classOf(row, "data-price")!.split(" ");
    // The title's share: at least 30% of the row (and the kind's mark beside it) before the price may sit on its line, the whole
    // title at most; it takes the free space before the price does, and gives way first.
    expect(head).toEqual(expect.arrayContaining(["basis-[calc(30cqw_+_21px)]", "max-w-max", "grow-[1000]", "min-w-0"]));
    expect(row).toMatch(/<div class="min-w-0 truncate [^"]*">شقة في الملقا<\/div>/);
    // The price whole: nothing on it cuts, hides or holds it to one line (it wraps to its own line instead).
    for (const cut of ["truncate", "overflow-hidden", "text-ellipsis", "whitespace-nowrap", "line-clamp-1"]) expect(price, cut).not.toContain(cut);
    expect(classOf(row, "data-row")!.split(" ")).toContain("flex-wrap");
    // In the row's order (the app's 46cfa3cf, «its price right after its title and its status at the end»): the title, the
    // price RIGHT AFTER it with nothing growing between them, then the status, outside the wrapping row, which takes the rest of
    // the line, so what the row leaves sits between the price and the status.
    expect(row.indexOf("شقة في الملقا")).toBeLessThan(row.indexOf("85,000"));
    expect(row).not.toContain('class="grow"');
    expect(classOf(row, "data-row")!.split(" ")).toContain("flex-1");
    expect(row.indexOf("</div>", row.indexOf("85,000"))).toBeLessThan(row.indexOf("متاح"));
    expect(readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/chat/chat_card.dart"), "utf8"))
      .toContain("// The title and its price together at the start, the status at the end: what the row leaves sits between them.");
    // With no status (a word this build does not know yet: core sends none such today): the price follows the title and ends it.
    const { ChatCard } = await import("@/components/chat/ChatCard");
    const view: ChatCardView = {
      id: T(9), href: `/me/chats/${T(9)}`, name: "أبو فهد", gone: false, avatar: { kind: "letter", letter: "أ" },
      mark: { glyph: "listing", ink: "#C1612B", label: "سلعة" }, role: "المعلن",
      verified: false, nafath: false, fal: false, personLine: null, time: "منذ يوم", last: "آخر رسالة", unread: 0, unreadLabel: null,
      panel: { kind: "listing", advert: "listing", title: "أسمنت", status: null, price: "1500 ريال" },
    };
    const [[, , bare]] = panelsOf(renderToStaticMarkup(createElement(ChatCard, { view })));
    expect(bare).not.toContain('class="grow"');
    expect(bare.indexOf("أسمنت")).toBeLessThan(bare.indexOf("1500 ريال"));
  });

  it("no photograph of a listing: the one picture on a card is the person's own", async () => {
    const photo = "https://files.mokawlon.com/public/avatars/b.webp";
    server.threads = [
      threadRow(1, { id: uuid(4, 1), name: "مؤسسة فوز" }, {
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
    const html = await inbox({ state: "readOnly", kind: "listing" });
    expect(links(html).filter((l) => l.href.startsWith("/me/chats/"))).toHaveLength(20);
    const next = links(html).find((l) => l.href.includes("cursor="))!;
    expect(next.text).toBe("محادثات أقدم");
    expect(next.href.startsWith("/me/chats?state=readOnly&kind=listing&cursor=")).toBe(true);
    server.tx.length = 0;
    await inbox(Object.fromEntries(new URL(next.href, "https://x.invalid").searchParams));
    expect(server.tx[0].values).toEqual(["listing", server.threads[19].sort_key, T(20), 21]);
  });

  it("a cursor of another tab, or none at all, reads this tab from the top, and nothing is asked for it", async () => {
    server.threads = Array.from({ length: 21 }, (_, i) => threadRow(i + 1, { id: uuid(4, i + 1), name: `مقاول ${i + 1}` }));
    const minted = new URL(links(await inbox()).find((l) => l.href.includes("cursor="))!.href, "https://x.invalid").searchParams.get("cursor")!;
    // Minted for «نشطة» «الكل», and good there.
    server.tx.length = 0;
    await inbox({ cursor: minted });
    expect(server.tx[0].values).toEqual([server.threads[19].sort_key, T(20), 21]);
    for (const [query, top] of [
      [{ state: "readOnly", kind: "property", cursor: minted }, "/me/chats?state=readOnly&kind=property"],
      [{ state: "agreed", cursor: minted }, "/me/chats?state=agreed"],
      // The two-tab page's address: back to «مغلقة» of the three, by its own word.
      [{ state: "closed", kind: "property", cursor: minted }, "/me/chats?state=readOnly&kind=property"],
      [{ state: "open", kind: "people", cursor: minted }, "/me/chats?state=open&kind=people"],
      [{ cursor: "not-a-cursor" }, "/me/chats"],
    ] as [Record<string, string>, string][]) {
      server.tx.length = 0;
      await expect(inbox(query)).rejects.toThrow(`NEXT_REDIRECT ${top}`);
      expect(server.tx, JSON.stringify(query)).toEqual([]);
    }
  });

  it("an empty tab says what it would hold, in the app's words", async () => {
    expect(await inbox({ state: "readOnly", kind: "property" })).toContain('<p data-empty="">لا توجد محادثات مغلقة عن عقارات</p>');
    expect(await inbox({ state: "agreed" })).toContain('<p data-empty="">لا توجد محادثات مكتملة</p>');
    expect(await inbox({ state: "open", kind: "people" })).toContain('<p data-empty="">لا توجد محادثات مع أشخاص بعد</p>');
    expect(await inbox()).toContain('<p data-empty="">لا توجد محادثات نشطة</p>');
    // Above the words, the app's picture for the tab (chatsEmptyIcon), drawn and never read out.
    for (const [query, icon] of [[{}, "bubble"], [{ state: "agreed" }, "handshake"], [{ state: "readOnly", kind: "property" }, "property"],
      [{ state: "open", kind: "people" }, "people"]] as [Record<string, string>, string][]) {
      const html = await inbox(query);
      expect(html, icon).toMatch(new RegExp(`<span aria-hidden="true" data-empty-mark="${icon}" class="[^"]*starting:scale-50[^"]*"><svg[\\s\\S]*?</svg></span><p data-empty="">`));
    }
  });

  it("the contract line is a dialog now, once (440069ff): on every tab, an empty one too, for the visitor's own account; no card", async () => {
    const { CHATS_CONTRACT_TEXT, CHATS_CONTRACT_NEVER, CHATS_CONTRACT_OK } = await import("@/components/chat/ChatsContract");
    const app = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/widgets/chat/chats_contract.dart"), "utf8");
    expect(app).toContain(`const String chatsContractText = '${CHATS_CONTRACT_TEXT}';`);
    expect(app).toContain(`const String kChatsContractNever = '${CHATS_CONTRACT_NEVER}';`);
    expect(app).toContain(`const String kChatsContractOk = '${CHATS_CONTRACT_OK}';`);
    expect(CHATS_CONTRACT_TEXT).toBe("محادثتك مع المستخدم هي العقد بينكما");
    // The card is gone from the app: the dialog replaces it.
    expect(app).not.toContain("class ChatsContractCard");
    expect(app).toContain("class ChatsContractDialog extends StatefulWidget");
    const { default: ChatsPage } = await import("@/app/me/chats/page");
    for (const rows of [[threadRow(1, { id: uuid(4, 1), name: "مقاول" })], []]) {
      server.threads = rows;
      for (const query of [{}, { state: "readOnly" }, { state: "agreed" }, { state: "open", kind: "people" }] as Record<string, string>[]) {
        const tree = elements(await resolved(await ChatsPage({ searchParams: Promise.resolve(query) })));
        const dialogs = named(tree, "ChatsContractDialog");
        expect(dialogs, JSON.stringify(query)).toHaveLength(1);
        expect((dialogs[0].props as { account: string }).account).toBe(ME);
        // Nothing of it in the page as drawn: it opens in the visitor's browser, once, and never above the cards as a card.
        const html = await inbox(query);
        expect(html, JSON.stringify(query)).not.toContain(CHATS_CONTRACT_TEXT);
        expect(html).not.toContain(CHATS_CONTRACT_NEVER);
      }
    }
    // The account is the one the visitor's own transaction was read as (asVisitor's): no statement asks it, and every
    // statement the page ran is J1's or J8's.
    expect(server.tx.length).toBeGreaterThan(0);
    expect(server.tx.filter((q) => !q.text.includes("FROM chat_threads_open t") && !q.text.includes('AS "open_all"'))).toEqual([]);
  });

  it("nobody signed in goes to the sign-in page, and back to the tab after", async () => {
    server.visitor = false;
    await expect(inbox()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fchats");
    await expect(inbox({ state: "readOnly" })).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent("/me/chats?state=readOnly")}`);
    // The two-tab page's address comes back by the three tabs' word.
    await expect(inbox({ state: "closed" })).rejects.toThrow(`NEXT_REDIRECT /login?next=${encodeURIComponent("/me/chats?state=readOnly")}`);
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
    const theirs = "https://firebasestorage.googleapis.com/v0/b/mk/o/their-face.webp";
    const mine = "https://firebasestorage.googleapis.com/v0/b/mk/o/my-face.webp";
    server.threads = [threadRow(1, { id: uuid(4, 1), name: "مؤسسة فوز" }, { low: false, unread: [3, 9], image: theirs })];
    server.messages = [messageRow(3, false), messageRow(2, true), messageRow(1, false)];
    server.me = [{ id: ME, phone: null, name: "سلمان", image_url: mine, role: "customer", created_at: "2026-10-01T09:00:00Z", has_profile: false }];
    const tree = await chat(T(1));
    expect(server.asked).toEqual(["asVisitor"]);
    expect(room(tree)).toEqual({
      chatId: T(1), otherId: uuid(4, 1), otherName: "مؤسسة فوز", initialUnread: 3, hasOlder: false,
      initial: [1, 2, 3].map((n) => ({
        id: M(n), mine: n === 2, text: `رسالة ${n}`, imageUrl: null, sentAt: new Date(messageRow(n, false).sent_at).toISOString(),
      })),
      // Open, about no project, nobody gone (W2: chatRoomClosed.test.ts holds the rest).
      closure: { closedAs: "", project: false, gone: false },
      // Each sender's picture (1052c855): the other party's from J3, the visitor's own from their account, in the same transaction.
      otherPicture: theirs,
      me: { name: "سلمان", picture: mine },
      // A customer is not shown the projects board (the app's seesProjectsBoard), for the top card's first row's reads.
      seesBoard: false,
    });
    const [shell] = named(tree, "MeShell");
    expect(props<{ title: string; lede?: string }>(shell)).toMatchObject({ title: "مؤسسة فوز", lede: "ترميم حمام" });
    // J3's page: 25, asked as 26.
    expect(server.tx.find((q) => q.text.includes("FROM messages m"))?.values).toEqual([T(1), null, 26]);
  });

  it("a contractor's room is told they see the board, from the same account read: nothing more is read for it", async () => {
    server.threads = [threadRow(1, { id: uuid(4, 1), name: "مؤسسة فوز" })];
    server.messages = [messageRow(1, false)];
    server.me = [{ id: ME, phone: null, name: "سلمان", image_url: null, role: "contractor", created_at: "2026-10-01T09:00:00Z", has_profile: true }];
    const tree = await chat(T(1));
    expect(server.asked).toEqual(["asVisitor"]);
    expect(room(tree).seesBoard).toBe(true);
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
