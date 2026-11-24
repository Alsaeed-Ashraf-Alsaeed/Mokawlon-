// منصة مقاولون — «الإشعارات» (/me/notifications) on the new backend (W-2y): the visitor's newest notifications read in
// their own transaction (core's K1), each pointed at its page by the row's id; a notification marked read through K4;
// Firebase's read and write as before, the write moved out of the list word for word; the list asking only its
// engine; and what a build for the new backend downloads with it. The page and the list run as functions, the list's
// state held by stand-ins for React's hooks, so a tap is the handler the browser calls.
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { ReactElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesWhere, names, specifiers, staticReach, staticSpecifiers } from "./codeScan";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0 }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useSyncExternalStore: (_subscribe: unknown, _snapshot: unknown, server: () => unknown) => server(),
  // Held across draws in the same slots as useState: the list's pending delete.
  useRef: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = { current: initial };
    return hooks.states[k];
  },
}));

// The page's server reads, stood in, each recording what it was asked; redirect ends the render as Next's does.
const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[], visitor: true,
  tx: [] as Array<{ text: string; values?: unknown[] }>,
  rows: [] as Record<string, unknown>[],
  // NOTIFICATION TAPS: what core's targetStandings read answers per target id — shown unless named here.
  own: [] as string[],
  // The database failing under a read.
  fail: false,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => server.mode }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => {
    server.asked.push("asVisitor");
    if (!server.visitor) return null;
    const tx = {
      query: async (text: string, values?: unknown[]) => {
        if (server.fail) throw new Error("the connection was lost");
        server.tx.push({ text, values });
        if (text.includes("FROM notifications")) return { rows: server.rows.slice(0, Number(values?.[1] ?? 0)) };
        // targetStandings: one row per asked id of each kind (its parameters in KINDS order), shown unless listed own.
        if (text.includes(" AS shown")) {
          const kinds = ["request", "property", "listing", "sponsoredAd"];
          return { rows: ((values ?? []) as string[][]).flatMap((ids, i) =>
            ids.map((id) => ({ t: kinds[i], id, shown: !server.own.includes(id), own: server.own.includes(id) }))) };
        }
        return { rows: [] };
      },
    };
    return { value: await read(tx) };
  },
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => (server.asked.push("currentPhone"), server.visitor ? "+966590008011" : null) }));
vi.mock("@/lib/data/me", () => ({
  myNotifications: async (phone: string) => (server.asked.push(`myNotifications (Firebase) ${phone}`), [
    { id: "fs-1", title: "عرض جديد", body: "على مشروعك", type: "applicationUpdate", read: false, createdAtMs: 1729760000000,
      targetType: "request", targetId: "+966590008019/2024-03-11 09:42:17.123456" },
  ]),
}));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
  Empty: function Empty() { return null; },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { server.asked.push(`redirect ${to}`); throw new Error(`NEXT_REDIRECT ${to}`); },
}));

// Firebase's engine, against stand-ins for every SDK call it makes.
const fb = vi.hoisted(() => ({
  user: { uid: "+966590008011" } as null | { uid: string },
  writes: [] as Array<{ path: string; data: unknown }>, fail: null as null | Error,
}));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: (_auth: unknown, next: (u: unknown) => void) => { queueMicrotask(() => next(fb.user)); return () => {}; },
}));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join("/") }),
  updateDoc: async (ref: { path: string }, data: unknown) => { if (fb.fail) throw fb.fail; fb.writes.push({ path: ref.path, data }); },
}));
vi.mock("@/lib/firebase/client", () => ({ db: "the-db", auth: "the-auth" }));

const SRC = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
/** The app's inbox page, which the site's states are held to. */
const PAGE = readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");
const TILE = readFileSync(join(SRC, "..", "..", "mobile-app/lib/ui/widgets/notifications/notification_tile.dart"), "utf8");
const isFirebase = (spec: string) => spec === "firebase" || spec.startsWith("firebase/") || spec.startsWith("@firebase/");
const ON_DEMAND: Record<string, string[]> = { "components/me/notifications/notificationChoice.ts": ["loadNotificationEngine"] };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
/** An element's words, its children's joined. */
function wordsOf(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(wordsOf).join("");
  if (!node || typeof node !== "object" || !("props" in node)) return "";
  return wordsOf((node as El).props.children);
}
const settle = () => new Promise((r) => setTimeout(r, 0));
/** «تحديد الكل كمقروء» as a draw holds it: the MarkAllButton in the tree (by name: the module a draw imported, after any
 *  doMock), drawn with its props — the bell's count is the server snapshot here, none — and its one button. */
const markAllIn = (tree: unknown): El | undefined => {
  const [bar] = all(tree, (e) => typeof e.type === "function" && (e.type as { name?: string }).name === "MarkAllButton");
  return bar && (bar.type as (p: unknown) => El)(bar.props);
};

const ID = (n: number) => `01a16901-2c3d-7e4f-8a9b-0c1d2e3f4a${String(n).padStart(2, "0")}`;
/** Core's row as `notifications` answers K1: newest first. */
const coreRow = (n: number, target: [string, string] | null, read = false) => ({
  id: ID(n), type: "applicationUpdate", title: `إشعار ${n}`, body: "نص", read, created_at: `2026-10-2${n % 10}T09:00:00Z`,
  target_type: target?.[0] ?? null, target_id: target?.[1] ?? null,
});

beforeEach(() => {
  server.mode = "api"; server.asked.length = 0; server.visitor = true; server.tx.length = 0; server.rows = []; server.own = []; server.fail = false;
  fb.user = { uid: "+966590008011" }; fb.writes = []; fb.fail = null;
  hooks.states = [];
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

async function page(asked: Record<string, string> = {}) {
  const { default: NotificationsPage } = await import("@/app/me/notifications/(inbox)/page");
  return NotificationsPage({ searchParams: Promise.resolve(asked) });
}
const listOf = (tree: unknown) => all(tree, (e) => typeof e.type === "function" && (e.type as { name?: string }).name === "NotificationList");

describe("the new backend: the visitor's own inbox, read in their transaction", () => {
  it("K1 as the visitor: the app's page of twenty, newest first, and no Firebase", async () => {
    server.rows = [coreRow(2, ["property", ID(90)]), coreRow(1, null, true)];
    const tree = await page();
    expect(server.asked).toEqual(["asVisitor"]);
    const k1 = server.tx.find((q) => q.text.includes("FROM notifications"));
    expect(k1?.text).toMatch(/ORDER BY n\.id DESC LIMIT \$2/);
    // A blocked person's rows are left out by core, inside the page (0337): the site has no actor to hide them by.
    expect(k1?.text).toContain("AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = n.account_id AND b.blocked_id = n.actor_id)");
    // core's page asks one past its limit to know whether there is another.
    expect(k1?.values).toEqual([null, 21]);
    const [list] = listOf(tree);
    expect((list.props.initial as Array<{ id: string; read: boolean; href: string | null }>).map((v) => [v.id, v.read, v.href]))
      .toEqual([[ID(2), false, `/properties/${ID(90)}`], [ID(1), true, null]]);
  });

  it("0512 (offrw B1): K1's read carries the offer a notice is about (core's applicationId, null for any other); a tap still opens the project, never the offer, and the page asks nothing more", async () => {
    // A counter's notice names the offer; any other row (here a notice about the project alone) names none.
    server.rows = [{ ...coreRow(2, ["request", ID(91)]), application_id: ID(77) }, coreRow(1, ["request", ID(91)])];
    // The in-process reader the page uses: core's own, on the same rows.
    const { myNotifications: core } = await import("../../../../backend/core/src/notifications.ts");
    const asked: string[] = [];
    const read = await core({ query: async (text: string) => { asked.push(text); return { rows: server.rows }; } } as never, { limit: 20 });
    expect(read.items.map((n) => [n.id, n.targetType, n.targetId, n.applicationId])).toEqual([[ID(2), "request", ID(91), ID(77)], [ID(1), "request", ID(91), null]]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("n.application_id");
    // The page: the same two reads as before (K1, then the standings of its targets), a row about an offer pointed where the
    // other is: the project's door, whose `n=` is its own notice's id.
    const [list] = listOf(await page());
    const hrefs = (list.props.initial as Array<{ href: string | null }>).map((v) => v.href);
    expect(hrefs).toEqual([`/me/notifications/project/${ID(91)}?type=applicationUpdate&n=${ID(2)}`, `/me/notifications/project/${ID(91)}?type=applicationUpdate&n=${ID(1)}`]);
    expect(server.tx.filter((q) => q.text.includes("FROM notifications"))).toHaveLength(1);
    expect(server.tx.filter((q) => q.text.includes("FROM notifications"))[0].text).toContain("n.application_id");
  });

  it("the page reads again, quietly, when it is shown again: one ReadsAgainWhenShown in its tree, beside the list", async () => {
    server.rows = [coreRow(1, null)];
    const tree = await page();
    const { ReadsAgainWhenShown } = await import("@/components/nav/ReadsAgainWhenShown");
    expect(all(tree, (e) => e.type === ReadsAgainWhenShown)).toHaveLength(1);
    expect(listOf(tree)).toHaveLength(1);
  });

  it("each row pointed at its page by its id, a project's and a pre-rebuild good's among them", async () => {
    server.rows = [coreRow(6, ["request", ID(91)]), coreRow(5, ["good", ID(92)]), coreRow(4, ["worker", ID(93)]), coreRow(3, ["sponsoredAd", ID(94)])];
    const [list] = listOf(await page());
    expect((list.props.initial as Array<{ href: string | null }>).map((v) => v.href))
      // A shown project may be the reader's or the board's, with a quote of theirs on it or not: the app reads that on tap
      // (resolveNotificationTarget, 0e6c9866), so its row opens the inbox's door that reads it then, with the notice's kind.
      .toEqual([`/me/notifications/project/${ID(91)}?type=applicationUpdate&n=${ID(6)}`, `/marketplace/${ID(92)}`, `/contractor/${ID(93)}`, `/ads/${ID(94)}`]);
  });

  it("a target that is the visitor's own and not shown opens their own page, in the same transaction (NOTIFICATION TAPS)", async () => {
    server.rows = [coreRow(6, ["request", ID(91)]), coreRow(5, ["sponsoredAd", ID(94)]), coreRow(4, ["request", ID(95)])];
    server.own = [ID(91), ID(94)];
    const [list] = listOf(await page());
    expect((list.props.initial as Array<{ href: string | null }>).map((v) => v.href))
      // The reader's own project, not shown: a notice about its offers opens «العروض على هذا المشروع» (the owner, 17 Nov) — through the door that
      // reads on tap, since a project a report's takedown hid is "own and not shown" too and opens its read-only page instead (0511).
      .toEqual([`/me/notifications/project/${ID(91)}?type=applicationUpdate&n=${ID(6)}`, `/ads/${ID(94)}`, `/me/notifications/project/${ID(95)}?type=applicationUpdate&n=${ID(4)}`]);
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.tx.filter((q) => q.text.includes(" AS shown"))).toHaveLength(1);
  });

  it("nobody signed in goes to the sign-in page", async () => {
    server.visitor = false;
    await expect(page()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fnotifications");
    expect(server.tx).toEqual([]);
  });

  it("nothing received draws the list's own empty inbox under «تحديد الكل كمقروء»: the app's placeholder, its bell silenced, «لا توجد إشعارات», no retry, and the action at rest", async () => {
    const tree = await page();
    const { InboxMessage } = await import("@/components/me/notifications/InboxMessage");
    expect(all(tree, (e) => e.type === InboxMessage), "the page draws no placeholder of its own beside the list").toEqual([]);
    const [list] = listOf(tree);
    expect(list.props).toMatchObject({ initial: [], next: null });
    hooks.states = []; hooks.i = 0;
    const drawn = (list.type as (p: unknown) => El)(list.props);
    expect(all(drawn, (e) => e.type === InboxMessage).map((e) => e.props)).toEqual([{ glyph: "notifications_off_outlined", message: "لا توجد إشعارات" }]);
    // The same empty inbox the browser draws when the last row goes: the bar's action over it, with nothing to do.
    expect(markAllIn(drawn)!.props.disabled).toBe(true);
    // The app keeps «تحديد الكل كمقروء» in its page's bar over every state (the pushed page's AppBar actions).
    expect(PAGE).toMatch(/actions: <Widget>\[_MarkAllAction\(onMarkAll: markAllAsRead\)\]/);
    // notifications_page.dart: an empty first page with no failure is this, word for word, with no `onRetry`.
    expect(PAGE).toMatch(/icon: Icons\.notifications_off_outlined,\s*message: pageError == null\s*\? 'لا توجد إشعارات'\s*: arabicNotificationsError\(pageError\),\s*onRetry: pageError == null \? null : onRefresh,/);
  });

  it("MINE-SET, the app's way: the first twenty, K1's cursor handed to the list as `next` and the page's own read as `more`; no link to another page, and no cursor read from the address", async () => {
    const k1 = () => server.tx.filter((q) => q.text.includes("FROM notifications"));
    // Twenty-one rows as the database answers: twenty drawn, and the one that says there is another page.
    server.rows = Array.from({ length: 21 }, (_, n) => coreRow(n, null));
    const tree = await page({ cursor: ID(20) });
    expect(k1().map((q) => q.values), "the first page, whatever the address carries").toEqual([[null, 21]]);
    const [list] = listOf(tree);
    expect((list.props.initial as unknown[]).length).toBe(20);
    expect(list.props.next).toBe(ID(19));
    expect(typeof list.props.more).toBe("function");
    const { AppLink } = await import("@/components/nav/AppLink");
    expect(all(tree, (e) => e.type === AppLink)).toEqual([]);
    // «إشعارات أقدم» was the site's word for that link; the app has none, and neither does the site now.
    expect(filesWhere(SRC, (path) => !path.includes("__tests__") && readFileSync(path, "utf8").includes("إشعارات أقدم"))).toEqual([]);
    // The last page: nothing after it.
    server.tx.length = 0;
    server.rows = [coreRow(1, null)];
    expect(listOf(await page())[0].props.next).toBeNull();
  });

  it("an older page by `more` (the app's loadMore): K1 below the cursor for the same twenty, its rows pointed by the standings as the first page's are, in the visitor's transaction", async () => {
    server.rows = Array.from({ length: 21 }, (_, n) => coreRow(n, null));
    const more = listOf(await page())[0].props.more as (cursor: unknown) => Promise<unknown>;
    server.tx.length = 0; server.asked.length = 0;
    server.rows = [coreRow(48, ["request", ID(91)]), coreRow(47, ["sponsoredAd", ID(94)])];
    server.own = [ID(91)];
    const got = (await more(ID(49))) as { rows: Array<{ id: string; href: string | null }>; next: string | null };
    expect(got.rows.map((v) => [v.id, v.href])).toEqual([[ID(48), `/me/notifications/project/${ID(91)}?type=applicationUpdate&n=${ID(48)}`], [ID(47), `/ads/${ID(94)}`]]);
    expect(got.next).toBeNull();
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.tx.filter((q) => q.text.includes("FROM notifications")).map((q) => q.values)).toEqual([[ID(49), 21]]);
    expect(server.tx.filter((q) => q.text.includes(" AS shown"))).toHaveLength(1);
    // A whole page has the next one's cursor: its twentieth row's.
    server.rows = Array.from({ length: 21 }, (_, n) => coreRow(n, null));
    expect(((await more(ID(60))) as { next: string | null }).next).toBe(ID(19));
  });

  it("an older page that cannot be read comes back as the code the footer words: signed out, a cursor not K1's, the read failing; nothing read for a cursor that is not a string, nor on Firebase", async () => {
    server.rows = [coreRow(1, null)];
    const more = listOf(await page())[0].props.more as (cursor: unknown) => Promise<unknown>;
    server.tx.length = 0; server.asked.length = 0;
    // Nobody signed in, or the sign-in's token lapsed: the app's 401.
    server.visitor = false;
    expect(await more(ID(9))).toEqual({ failed: "unauthenticated" });
    server.visitor = true;
    // Not K1's: core refuses it before it reads.
    expect(await more("not-an-id")).toEqual({ failed: "bad_cursor" });
    server.asked.length = 0;
    for (const bad of [undefined, null, 7, { id: ID(9) }, ""]) expect(await more(bad), String(bad)).toEqual({ failed: "bad_cursor" });
    expect(server.asked, "a cursor that is not a string asks nothing").toEqual([]);
    expect(server.tx.filter((q) => q.text.includes("FROM notifications"))).toEqual([]);
    // The read failing: the app's «حدث خطأ، حاول مرة أخرى», and the failure logged on the server.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    server.fail = true;
    expect(await more(ID(9))).toEqual({ failed: "internal" });
    expect(logged).toHaveBeenCalledTimes(1);
    logged.mockRestore();
    server.fail = false;
    // Firebase pages none: an older page is empty and last, with no read of the new backend.
    server.mode = "firebase"; server.asked.length = 0;
    expect(await more(ID(9))).toEqual({ rows: [], next: null });
    expect(server.asked).toEqual([]);
  });

  it("the list is handed no phone: only the rows", async () => {
    server.rows = [coreRow(1, ["property", ID(90)])];
    const [list] = listOf(await page());
    // `gone` is a notice's own id, which a project's door hands back when it found nothing to open; `next` K1's cursor and
    // `more` the page's own read for the page after it: no phone.
    expect(Object.keys(list.props).sort()).toEqual(["gone", "initial", "more", "next"]);
    expect(list.props.gone).toBeNull();
  });
});

describe("a Firebase build reads as before", () => {
  it("the session's number and Firestore's inbox, each row pointed as before, and nothing of the new backend", async () => {
    server.mode = "firebase";
    const [list] = listOf(await page());
    expect(server.asked).toEqual(["currentPhone", "myNotifications (Firebase) +966590008011"]);
    expect(server.tx).toEqual([]);
    expect((list.props.initial as Array<{ href: string | null }>)[0].href).toBe(`/requests/${encodeURIComponent("2024-03-11 09:42:17.123456")}`);
    // Firestore's read is the newest fifty: no older page, and no read for one.
    expect(Object.keys(list.props).sort()).toEqual(["gone", "initial", "next"]);
    expect(list.props.next).toBeNull();
  });

  it("nobody signed in goes to the sign-in page", async () => {
    server.mode = "firebase"; server.visitor = false;
    await expect(page()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fnotifications");
  });
});

/** A stand-in for the API: each request recorded as "METHOD path body", answered by `answer`. */
function api(answer: () => { status: number; body?: unknown } | "no answer") {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    sent.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const a = answer();
    if (a === "no answer") throw new TypeError("Failed to fetch");
    return new Response(a.status === 204 ? null : JSON.stringify(a.body ?? {}), { status: a.status, headers: { "Content-Type": "application/json" } });
  }));
  return sent;
}

describe("the engines", () => {
  it("the new backend's: K4 by the notification's id, on the session's cookies; landed only on its 204, a refusal said as the app's cubit words it", async () => {
    const { apiNotificationEngine } = await import("@/components/me/notifications/apiNotificationEngine");
    const sent = api(() => ({ status: 204 }));
    expect(await apiNotificationEngine.markRead(ID(1))).toEqual({ ok: true });
    expect(sent).toEqual([`POST /api/v1/notifications/${ID(1)}/read {}`]);
    for (const [a, message] of [
      [{ status: 401, body: { error: { code: "unauthenticated" } } }, "لا تملك صلاحية عرض الإشعارات"],
      [{ status: 500, body: { error: { code: "internal" } } }, "حدث خطأ، حاول مرة أخرى"],
      ["no answer", "تعذر الاتصال بالإنترنت، حاول مرة أخرى"],
    ] as const) {
      api(() => a);
      expect(await apiNotificationEngine.markRead(ID(1))).toEqual({ ok: false, message });
    }
  });

  it("Firebase's: the inbox's write, at users/{the session's number}/notifications/{id}; nobody, and a failure, land nothing", async () => {
    const { firebaseNotificationEngine } = await import("@/components/me/notifications/firebaseNotificationEngine");
    expect(await firebaseNotificationEngine.markRead("fs-1")).toEqual({ ok: true });
    expect(fb.writes).toEqual([{ path: "users/+966590008011/notifications/fs-1", data: { read: true } }]);
    fb.fail = new Error("permission-denied");
    expect(await firebaseNotificationEngine.markRead("fs-2")).toEqual({ ok: false, message: "حدث خطأ، حاول مرة أخرى" });
    fb.fail = null; fb.user = null;
    expect(await firebaseNotificationEngine.markRead("fs-3")).toEqual({ ok: false, message: "لا تملك صلاحية عرض الإشعارات" });
    expect(fb.writes).toHaveLength(1);
  });
});

describe("the list asks only its engine (NotificationList)", () => {
  const engine = { landed: true, markRead: vi.fn(), markAllRead: vi.fn(), remove: vi.fn() };
  const NO = { ok: false, message: "تعذر الاتصال بالإنترنت، حاول مرة أخرى" };
  beforeEach(() => {
    vi.doMock("@/components/me/notifications/notificationChoice", () => ({ loadNotificationEngine: async () => engine }));
    engine.landed = true;
    hooks.states = [];
    engine.markRead.mockReset().mockImplementation(async () => (engine.landed ? { ok: true } : NO));
    engine.markAllRead.mockReset().mockImplementation(async () => (engine.landed ? { ok: true } : NO));
    engine.remove.mockReset().mockImplementation(async () => (engine.landed ? { ok: true } : NO));
  });
  afterEach(() => { vi.doUnmock("@/components/me/notifications/notificationChoice"); });

  const views = [
    { id: ID(1), title: "إشعار 1", body: "", type: "applicationUpdate", read: false, createdAtMs: null, href: `/properties/${ID(90)}`, gone: false, opens: true, reply: false },
    { id: ID(2), title: "إشعار 2", body: "", type: "system", read: false, createdAtMs: null, href: null, gone: false, opens: false, reply: false },
  ];
  async function list() {
    const { NotificationList } = await import("@/components/me/NotificationList");
    return () => { hooks.i = 0; return NotificationList({ initial: views }) as ReactElement; };
  }
  // The rows' own taps (the link, or the button when it points nowhere): not «تحديد الكل كمقروء» nor a row's delete.
  const rowsDrawn = (tree: unknown) => all(tree, (e) => typeof e.props.onClick === "function" && /^block\b/.test(String(e.props.className ?? "")));

  it("each row drawn where the page pointed it: a link, not prefetched, or a button when it points nowhere", async () => {
    const draw = await list();
    const rows = rowsDrawn(draw());
    expect(rows.map((r) => [r.props.href ?? "(button)", r.props.prefetch])).toEqual([[`/properties/${ID(90)}`, false], ["(button)", undefined]]);
  });

  it("a row on its way to its page wears the app's spinner in its dot's place, inside the row; the link's own spinner, which landed under the card and pushed the rows below it down, is off (notification_tile.dart `busy`)", async () => {
    const draw = await list();
    const [link] = rowsDrawn(draw());
    expect(link.props.spinner).toBe(false);
    const opening = all(link, (e) => e.type === "span" && e.props["data-opening"] === "");
    expect(opening).toHaveLength(1);
    // Drawn only while the link is pending (AppLink's beacon), so no other row's spinner turns.
    expect(String(opening[0].props.className).split(/\s+/)).toEqual(expect.arrayContaining(["hidden", "group-has-[[data-pending]]:block", "animate-spin"]));
    const [dot] = all(link, (e) => e.type === "span" && e.props["data-unread"] === true);
    expect(String(dot.props.className).split(/\s+/)).toEqual(expect.arrayContaining(["group-has-[[data-pending]]:scale-0", "group-has-[[data-pending]]:opacity-0"]));
    // The app's sixteen-pixel place: the spinner while busy, else the dot while unread, else nothing.
    expect(TILE).toMatch(/width: 16\.r,\s*height: 16\.r,\s*child: busy\s*\? SizedBox\([\s\S]*?CircularProgressIndicator\([\s\S]*?: unread/);
  });

  it("«تحديد الكل كمقروء» wears the app's done_all before its words (notifications_page.dart `_MarkAllAction`)", async () => {
    const draw = await list();
    const button = markAllIn(draw())!;
    expect(button.type).toBe("button");
    expect(wordsOf(button.props.children)).toBe("تحديد الكل كمقروء");
    const [first] = [button.props.children].flat() as El[];
    expect(first.type).toBe("svg");
    expect(first.props["data-glyph"]).toBe("done_all");
    expect(PAGE).toMatch(/Icon\(Icons\.done_all, size: 16\.r, color: color\),\s*SizedBox\(width: 5\.w\),\s*Text\(\s*'تحديد الكل كمقروء'/);
  });

  it("a tap on an unread row marks it read through the engine, and it stays read once the write lands", async () => {
    const draw = await list();
    await (rowsDrawn(draw())[0].props.onClick as () => Promise<void>)();
    await settle();
    expect(engine.markRead.mock.calls).toEqual([[ID(1)]]);
    const dots = all(draw(), (e) => e.type === "span" && e.props["data-unread"] === true);
    expect(dots).toHaveLength(1);
  });

  it("a write that does not land puts the row back as unread", async () => {
    engine.landed = false;
    const draw = await list();
    await (rowsDrawn(draw())[1].props.onClick as () => Promise<void>)();
    await settle();
    expect(engine.markRead.mock.calls).toEqual([[ID(2)]]);
    const dots = all(draw(), (e) => e.type === "span" && e.props["data-unread"] === true);
    expect(dots).toHaveLength(2);
  });

  const dotsOf = (tree: unknown) => all(tree, (e) => e.type === "span" && e.props["data-unread"] === true).length;

  it("a mark that fails puts back its row alone, by its id, whatever was drawn meanwhile, and says why as the app's toast (a8e0c971)", async () => {
    engine.markRead.mockImplementation(async (id: string) => (id === ID(1) ? NO : { ok: true }));
    const draw = await list();
    const first = (rowsDrawn(draw())[0].props.onClick as () => Promise<void>)();
    const second = (rowsDrawn(draw())[1].props.onClick as () => Promise<void>)();
    await Promise.all([first, second]);
    await settle();
    expect(dotsOf(draw())).toBe(1);
    expect(rowsDrawn(draw()).map((r) => all(r, (e) => e.type === "span" && e.props["data-unread"] === true).length)).toEqual([1, 0]);
    expect((await toastsOf()).at(-1)).toEqual([NO.message, "error"]);
  });

  it("a row marked read stays read in the page read again and in an older page, until its mark fails (the cubit's `_markedRead`)", async () => {
    let fail: (step: { ok: boolean; message?: string }) => void = () => {};
    engine.markRead.mockImplementation(() => new Promise((answer) => { fail = answer; }));
    const { NotificationList } = await import("@/components/me/NotificationList");
    const { NoticesEnd } = await import("@/components/me/notifications/NoticesEnd");
    const asked: Array<(a: unknown) => void> = [];
    const more = () => new Promise((answer) => asked.push(answer));
    hooks.states = [];
    const draw = (initial: typeof views, next: string | null) => { hooks.i = 0; return NotificationList({ initial, next, more: more as never }) as ReactElement; };
    const unreadOf = (tree: unknown) => rowsDrawn(tree).map((r) => all(r, (e) => e.type === "span" && e.props["data-unread"] === true).length);
    void (rowsDrawn(draw(views, null))[0].props.onClick as () => Promise<void>)();
    await settle();
    // Read again while the mark is out, by a read the server served first: the row stays read.
    const fresh = [{ ...views[1], id: ID(7) }, { ...views[0] }];
    draw(fresh, ID(1));
    expect(unreadOf(draw(fresh, ID(1)))).toEqual([1, 0]);
    // And an older page that brings it unread (it moved down meanwhile): drawn read.
    const again = [{ ...views[1], id: ID(8) }];
    draw(again, ID(8));
    (all(draw(again, ID(8)), (e) => e.type === NoticesEnd)[0].props.onNear as () => void)();
    asked[0]({ rows: [{ ...views[0] }], next: null });
    await settle();
    expect(unreadOf(draw(again, ID(8)))).toEqual([1, 0]);
    // The mark fails: the id let go, its row unread again, and the next read draws it as the server holds it.
    fail(NO);
    await settle();
    expect(unreadOf(draw(again, ID(8)))).toEqual([1, 1]);
    const last = [{ ...views[0] }];
    draw(last, null);
    expect(unreadOf(draw(last, null))).toEqual([1]);
  });
  const saidOf = (tree: unknown) => all(tree, (e) => e.props.role === "status").map((e) => wordsOf(e.props.children));
  // What an action came to goes out as the site's toast (ui/toastStore, drawn by the layout's <Toaster />), as the app's.
  const toastsOf = async () => (await import("@/components/ui/toastStore")).toasts.snapshot().map((t) => [t.message, t.tone]);
  const markAllOf = (tree: unknown) => markAllIn(tree)!;
  const deletesOf = (tree: unknown) => all(tree, (e) => e.type === "button" && e.props["aria-label"] === "حذف الإشعار");

  it("«تحديد الكل كمقروء» marks every row read through the engine and says so; a failure puts them back and says why", async () => {
    const draw = await list();
    expect(markAllOf(draw()).props.disabled).toBe(false);
    await (markAllOf(draw()).props.onClick as () => Promise<void>)();
    await settle();
    expect(engine.markAllRead.mock.calls).toEqual([[[ID(1), ID(2)]]]);
    expect(dotsOf(draw())).toBe(0);
    expect(await toastsOf()).toEqual([["تم تحديد الكل كمقروء", "success"]]);
    expect(saidOf(draw()), "said as a toast, not on the page").toEqual([]);
    expect(markAllOf(draw()).props.disabled, "nothing unread is left to mark").toBe(true);
    hooks.states = []; engine.landed = false;
    await (markAllOf(draw()).props.onClick as () => Promise<void>)();
    await settle();
    expect(dotsOf(draw())).toBe(2);
    expect((await toastsOf()).at(-1)).toEqual([NO.message, "error"]);
  });

  it("«تحديد الكل كمقروء» puts back by id only the rows it drew read when it fails, a row read before staying read; at rest, a press asks nothing (the page's `markAllAsRead`: `if (!notificationsCubit.hasUnread) return;`)", async () => {
    const { NotificationList } = await import("@/components/me/NotificationList");
    const unreadOf = (tree: unknown) => rowsDrawn(tree).map((r) => all(r, (e) => e.type === "span" && e.props["data-unread"] === true).length);
    hooks.states = [];
    const mixed = [{ ...views[0] }, { ...views[1], id: ID(3), read: true }];
    const draw = () => { hooks.i = 0; return NotificationList({ initial: mixed }) as ReactElement; };
    engine.landed = false;
    await (markAllOf(draw()).props.onClick as () => Promise<void>)();
    await settle();
    expect(engine.markAllRead.mock.calls).toEqual([[[ID(1)]]]);
    expect(unreadOf(draw())).toEqual([1, 0]);
    // Nothing unread and no count: at rest, and a press the browser would not even send asks nothing.
    hooks.states = [];
    const read = [{ ...views[0], read: true }];
    const drawRead = () => { hooks.i = 0; return NotificationList({ initial: read }) as ReactElement; };
    expect(markAllOf(drawRead()).props.disabled).toBe(true);
    await (markAllOf(drawRead()).props.onClick as () => Promise<void>)();
    await settle();
    expect(engine.markAllRead.mock.calls, "no second ask").toHaveLength(1);
    expect(PAGE).toMatch(/Future<void> markAllAsRead\(\) async \{\s*if \(!notificationsCubit\.hasUnread\) return;/);
  });

  // The delete's «تراجع» is the site's toast with an action (ui/toastStore), as the app's SnackBar is: its words, tone, time and label.
  const undoToasts = async () => (await import("@/components/ui/toastStore")).toasts.snapshot().filter((t) => t.action)
    .map((t) => ({ id: t.id, message: t.message, tone: t.tone, duration: t.duration, label: t.action?.label }));
  const pressUndo = async (id: number) => (await import("@/components/ui/toastStore")).toasts.act(id);
  const hrefs = (tree: unknown) => rowsDrawn(tree).map((r) => r.props.href ?? "(button)");

  it("a delete takes the row away and says «تم حذف الإشعار» with «تراجع» in the site's toast for four seconds; undone, nothing is sent; let stand, K6 goes out once", async () => {
    vi.useFakeTimers();
    try {
      const draw = await list();
      (deletesOf(draw())[0].props.onClick as () => void)();
      expect(rowsDrawn(draw())).toHaveLength(1);
      const [shown] = await undoToasts();
      expect({ ...shown, id: undefined }).toEqual({ id: undefined, message: "تم حذف الإشعار", tone: "info", duration: 4000, label: "تراجع" });
      expect(saidOf(draw()), "said as the toast, not on the page").toEqual([]);
      await pressUndo(shown.id);
      expect(hrefs(draw())).toEqual([`/properties/${ID(90)}`, "(button)"]);
      expect(await undoToasts(), "«تراجع» closes its toast").toEqual([]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(engine.remove).not.toHaveBeenCalled();
      (deletesOf(draw())[1].props.onClick as () => void)();
      await vi.advanceTimersByTimeAsync(3900);
      expect(engine.remove, "sent before its four seconds").not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(engine.remove.mock.calls).toEqual([[ID(2)]]);
      expect(rowsDrawn(draw())).toHaveLength(1);
      expect(await undoToasts(), "gone with its four seconds, «تراجع» with it").toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a second delete inside the four seconds sends the first at once; a delete that does not land puts its row back and says why", async () => {
    vi.useFakeTimers();
    try {
      engine.landed = false;
      const draw = await list();
      (deletesOf(draw())[0].props.onClick as () => void)();
      (deletesOf(draw())[0].props.onClick as () => void)();
      await vi.advanceTimersByTimeAsync(10);
      expect(engine.remove.mock.calls).toEqual([[ID(1)]]);
      expect(hrefs(draw())).toEqual([`/properties/${ID(90)}`]);
      // The second's toast took the first's place: one «تراجع» showing, the second's, and the first's refusal beside it.
      expect(await toastsOf()).toEqual([["تم حذف الإشعار", "info"], [NO.message, "error"]]);
      await vi.advanceTimersByTimeAsync(4100);
      expect(engine.remove.mock.calls).toEqual([[ID(1)], [ID(2)]]);
      expect(rowsDrawn(draw())).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the toast closed by hand sends the delete at once; a page read again while a delete waits leaves its row out until «تراجع»", async () => {
    vi.useFakeTimers();
    try {
      const { toasts } = await import("@/components/ui/toastStore");
      const draw = await list();
      (deletesOf(draw())[0].props.onClick as () => void)();
      toasts.dismiss((await undoToasts())[0].id);
      await vi.advanceTimersByTimeAsync(10);
      expect(engine.remove.mock.calls, "closed, not undone: the delete goes out").toEqual([[ID(1)]]);
      engine.remove.mockClear();
      const { NotificationList } = await import("@/components/me/NotificationList");
      hooks.states = [];
      const again = (initial: typeof views) => { hooks.i = 0; return NotificationList({ initial }) as ReactElement; };
      again(views);
      (deletesOf(again(views))[1].props.onClick as () => void)();
      // The page's read hands the list new rows (a new array, as a refresh does); React draws again at once, as the second draw.
      const fresh = [...views];
      again(fresh);
      expect(hrefs(again(fresh)), "read again: the waiting row stays out").toEqual([`/properties/${ID(90)}`]);
      await pressUndo((await undoToasts())[0].id);
      expect(hrefs(again(fresh))).toEqual([`/properties/${ID(90)}`, "(button)"]);
      await vi.advanceTimersByTimeAsync(5000);
      expect(engine.remove).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("older notices, as the app's list loads them (onScroll → NotificationsCubit.loadMore, _ListFooter)", () => {
  const view = (n: number, over: Partial<Record<string, unknown>> = {}) => ({ id: ID(n), title: `إشعار ${n}`, body: "", type: "system",
    read: false, createdAtMs: null as number | null, href: null, gone: false, opens: false, reply: false, ...over });
  type Answer = { rows: unknown[]; next: string | null } | { failed: string };
  type End = { armed: boolean; busy: boolean; failed: string | null; onNear: () => void; onRetry: () => void };
  /** The list over `first`, with `more` held: each ask waits until the test answers it. */
  async function lister(first: unknown[], next: string | null) {
    const asked: Array<{ cursor: string; answer: (a: Answer) => void }> = [];
    const more = (cursor: string) => new Promise<Answer>((answer) => asked.push({ cursor, answer }));
    const { NotificationList } = await import("@/components/me/NotificationList");
    const { NoticesEnd } = await import("@/components/me/notifications/NoticesEnd");
    hooks.states = [];
    const draw = (initial: unknown[] = first, cursor: string | null = next) => {
      hooks.i = 0;
      return NotificationList({ initial: initial as never, next: cursor, more: more as never }) as ReactElement;
    };
    const end = (tree: unknown) => all(tree, (e) => e.type === NoticesEnd)[0]?.props as End | undefined;
    return { asked, draw, end };
  }
  const titles = (tree: unknown) => all(tree, (e) => e.type === "p" && /line-clamp-2/.test(String(e.props.className ?? ""))).map((e) => wordsOf(e.props.children));

  it("near the end the page after K1's cursor is asked and added under the rest; one page out at a time; the last ends it", async () => {
    const { asked, draw, end } = await lister([view(1), view(2)], ID(2));
    expect(end(draw())).toMatchObject({ armed: true, busy: false, failed: null });
    end(draw())!.onNear();
    // The watch fires again while the page is out: nothing more is asked.
    end(draw())!.onNear();
    expect(asked.map((a) => a.cursor)).toEqual([ID(2)]);
    expect(end(draw())).toMatchObject({ armed: false, busy: true });
    expect(all(draw(), (e) => e.type === "ul")[0].props["aria-busy"]).toBe(true);
    asked[0].answer({ rows: [view(3), view(4)], next: ID(4) });
    await settle();
    expect(titles(draw())).toEqual(["إشعار 1", "إشعار 2", "إشعار 3", "إشعار 4"]);
    expect(end(draw())).toMatchObject({ armed: true, busy: false, failed: null });
    end(draw())!.onNear();
    expect(asked.map((a) => a.cursor)).toEqual([ID(2), ID(4)]);
    asked[1].answer({ rows: [view(5)], next: null });
    await settle();
    expect(titles(draw())).toEqual(["إشعار 1", "إشعار 2", "إشعار 3", "إشعار 4", "إشعار 5"]);
    expect(end(draw()), "past the last page: no footer, no watch").toBeUndefined();
  });

  it("a page that fails says why and holds the next ask until «إعادة المحاولة», which asks the same page again", async () => {
    const { asked, draw, end } = await lister([view(1)], ID(1));
    end(draw())!.onNear();
    asked[0].answer({ failed: "unavailable" });
    await settle();
    expect(end(draw())).toMatchObject({ armed: false, busy: false, failed: "unavailable" });
    // The watch, the end still in view: nothing is asked of a server already failing.
    end(draw())!.onNear();
    expect(asked).toHaveLength(1);
    end(draw())!.onRetry();
    expect(asked.map((a) => a.cursor)).toEqual([ID(1), ID(1)]);
    expect(end(draw())).toMatchObject({ busy: true, failed: null });
    asked[1].answer({ rows: [view(2)], next: ID(2) });
    await settle();
    expect(titles(draw())).toEqual(["إشعار 1", "إشعار 2"]);
    expect(end(draw())).toMatchObject({ armed: true, failed: null });
  });

  it("the page read again while an older one is out: its rows stand, that page is not added, and the next ask goes from its cursor", async () => {
    const first = [view(1), view(2)];
    const { asked, draw, end } = await lister(first, ID(2));
    end(draw())!.onNear();
    // Shown again: the first page read afresh, with its own cursor.
    const fresh = [view(9), view(1)];
    draw(fresh, ID(1));
    expect(titles(draw(fresh, ID(1)))).toEqual(["إشعار 9", "إشعار 1"]);
    expect(end(draw(fresh, ID(1))), "the page out still counts").toMatchObject({ armed: false, busy: true });
    asked[0].answer({ rows: [view(3)], next: ID(3) });
    await settle();
    expect(titles(draw(fresh, ID(1)))).toEqual(["إشعار 9", "إشعار 1"]);
    expect(end(draw(fresh, ID(1)))).toMatchObject({ armed: true, busy: false });
    end(draw(fresh, ID(1)))!.onNear();
    expect(asked.map((a) => a.cursor)).toEqual([ID(2), ID(1)]);
  });

  it("a failure is forgotten when the page is read again: the watch asks from the fresh cursor", async () => {
    const { asked, draw, end } = await lister([view(1)], ID(1));
    end(draw())!.onNear();
    asked[0].answer({ failed: "internal" });
    await settle();
    expect(end(draw())).toMatchObject({ failed: "internal" });
    const fresh = [view(4), view(1)];
    draw(fresh, ID(1));
    expect(end(draw(fresh, ID(1)))).toMatchObject({ armed: true, failed: null });
    // And read again with nothing after it: no footer.
    const last = [view(4)];
    draw(last, null);
    expect(end(draw(last, null))).toBeUndefined();
  });

  it("an added page rises in the stagger from its own first row, a new day's header with the row under it; the page drawn keeps its places", async () => {
    const { Reveal } = await import("@/components/motion/Reveal");
    const day = (d: number) => Date.UTC(2026, 9, d, 9);
    const { asked, draw, end } = await lister(Array.from({ length: 8 }, (_, n) => view(n + 1, { createdAtMs: day(20) })), ID(8));
    end(draw())!.onNear();
    asked[0].answer({ rows: [view(9, { createdAtMs: day(20) }), view(10, { createdAtMs: day(19) }), view(11, { createdAtMs: day(19) })], next: null });
    await settle();
    const rises = all(draw(), (e) => e.type === "li").map((li) => [
      "data-day-header" in li.props ? "day" : wordsOf(all(li, (e) => e.type === "p")[0]?.props.children),
      all(li, (e) => e.type === Reveal)[0]?.props.index,
    ]);
    expect(rises).toEqual([
      ["day", 0], ...Array.from({ length: 8 }, (_, n) => [`إشعار ${n + 1}`, (n + 1) % 6]),
      ["إشعار 9", 0], ["day", 1], ["إشعار 10", 1], ["إشعار 11", 2],
    ]);
    // Read again, a row that came with an older page now on the page drawn: it rises from its place there.
    const fresh = [view(12, { createdAtMs: day(20) }), view(9, { createdAtMs: day(20) })];
    draw(fresh, null);
    expect(all(draw(fresh, null), (e) => e.type === Reveal).map((r) => r.props.index)).toEqual([0, 1, 2]);
  });

  it("no `more` (a Firebase build), no footer", async () => {
    const { NotificationList } = await import("@/components/me/NotificationList");
    const { NoticesEnd } = await import("@/components/me/notifications/NoticesEnd");
    hooks.states = []; hooks.i = 0;
    expect(all(NotificationList({ initial: [view(1)] as never, next: null }), (e) => e.type === NoticesEnd)).toEqual([]);
  });
});

describe("a muted channel, as the app's cubit drops its rows before the page draws them (`_visible`)", () => {
  const CUBIT = readFileSync(join(SRC, "..", "..", "mobile-app/lib/logic/notifications_cubit/notifications_cubit.dart"), "utf8");
  const engine = { markRead: vi.fn(), markAllRead: vi.fn(), remove: vi.fn() };
  /** This browser's switches on /me/settings, as the list reads them once it is in the browser (the store past version 0). */
  const muting = (channels: string[]) =>
    vi.doMock("@/lib/prefs", async (original) => ({ ...(await original<object>()), prefsServerSnapshot: () => 1, readMuted: () => new Set(channels) }));
  beforeEach(() => {
    vi.doMock("@/components/me/notifications/notificationChoice", () => ({ loadNotificationEngine: async () => engine }));
    for (const f of Object.values(engine)) f.mockReset().mockImplementation(async () => ({ ok: true }));
  });
  afterEach(() => { vi.doUnmock("@/lib/prefs"); vi.doUnmock("@/components/me/notifications/notificationChoice"); });
  const view = (n: number, type: string, read = false) => ({ id: ID(n), title: `إشعار ${n}`, body: "", type, read, createdAtMs: null,
    href: null, gone: false, opens: false, reply: false });
  type Answer = { rows: unknown[]; next: string | null };
  /** The list over `first`; with a cursor, `more` held, each ask waiting until the test answers it. */
  async function drawer(first: unknown[], next: string | null = null) {
    const asked: Array<{ cursor: string; answer: (a: Answer) => void }> = [];
    const more = (cursor: string) => new Promise<Answer>((answer) => asked.push({ cursor, answer }));
    const { NotificationList } = await import("@/components/me/NotificationList");
    const { InboxMessage } = await import("@/components/me/notifications/InboxMessage");
    const { NoticesEnd } = await import("@/components/me/notifications/NoticesEnd");
    hooks.states = [];
    const draw = () => {
      hooks.i = 0;
      return NotificationList({ initial: first as never, next, ...(next === null ? {} : { more: more as never }) }) as ReactElement;
    };
    return {
      asked, draw,
      message: (tree: unknown) => all(tree, (e) => e.type === InboxMessage).map((e) => e.props),
      end: (tree: unknown) => all(tree, (e) => e.type === NoticesEnd)[0]?.props as { armed: boolean; busy: boolean; onNear: () => void } | undefined,
    };
  }
  const titles = (tree: unknown) => all(tree, (e) => e.type === "p" && /line-clamp-2/.test(String(e.props.className ?? ""))).map((e) => wordsOf(e.props.children));
  // notifications_page.dart's empty state, as the page draws it for nothing received (above).
  const EMPTY = [{ glyph: "notifications_off_outlined", message: "لا توجد إشعارات" }];

  it("every row of a muted channel: the app's empty inbox, its bell silenced, «لا توجد إشعارات», and no list; the site's own sentence for it is gone", async () => {
    muting(["myWork"]);
    const { draw, message } = await drawer([view(1, "applicationUpdate"), view(2, "system")]);
    const tree = draw();
    expect(message(tree)).toEqual(EMPTY);
    expect(all(tree, (e) => e.type === "ul" || e.type === "li")).toEqual([]);
    // The app's: each page read, the first and every older one, is filtered before it is held, and an empty list is the page's one
    // empty state, with no word of the channels.
    expect(CUBIT).toMatch(/static List<NotificationModel> _visible\(List<NotificationModel> items\) \{\s*return items\s*\.where\(\(NotificationModel n\) =>\s*NotificationPrefs\.instance\.allows\(n\.type\)\)/);
    expect(CUBIT).toContain("notifications = _withMarks(_visible(page.notifications));");
    expect(CUBIT).toContain("_mergeAll(_visible(page.notifications));");
    expect(PAGE).toMatch(/if \(notifications\.isEmpty\) \{\s*return RefreshIndicator\([^;]*?child: _NotificationsMessage\(\s*icon: Icons\.notifications_off_outlined,/);
    expect(filesWhere(SRC, (path) => !path.includes("__tests__") && readFileSync(path, "utf8").includes("القنوات الحالية"))).toEqual([]);
    expect(PAGE + CUBIT).not.toContain("القنوات الحالية");
  });

  it("a muted channel hides its own rows alone: a message, which nobody may mute, stays drawn, and the list with it", async () => {
    muting(["myWork"]);
    const { draw, message } = await drawer([view(1, "applicationUpdate"), view(2, "newMessage")]);
    expect(message(draw())).toEqual([]);
    expect(titles(draw())).toEqual(["إشعار 2"]);
    // CONTROL: nothing muted, both rows.
    vi.resetModules(); muting([]);
    const open = await drawer([view(1, "applicationUpdate"), view(2, "newMessage")]);
    expect(titles(open.draw())).toEqual(["إشعار 1", "إشعار 2"]);
  });

  it("the last row deleted is the same empty inbox, until «تراجع» puts it back", async () => {
    vi.useFakeTimers();
    try {
      muting([]);
      const { draw, message } = await drawer([view(1, "newMessage")]);
      const [remove] = all(draw(), (e) => e.type === "button" && e.props["aria-label"] === "حذف الإشعار");
      (remove.props.onClick as () => void)();
      expect(message(draw())).toEqual(EMPTY);
      const { toasts } = await import("@/components/ui/toastStore");
      await toasts.act(toasts.snapshot().find((t) => t.action)!.id);
      expect(message(draw())).toEqual([]);
      expect(titles(draw())).toEqual(["إشعار 1"]);
      expect(engine.remove).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("while an older page may still bring a row the end is watched, its rows' shapes drawn while one is out; the message once the last brings none", async () => {
    muting(["myWork"]);
    const { asked, draw, message, end } = await drawer([view(1, "system")], ID(1));
    expect(message(draw())).toEqual([]);
    expect(end(draw())).toMatchObject({ armed: true, busy: false });
    end(draw())!.onNear();
    expect(message(draw()), "a page out: not yet «لا توجد إشعارات»").toEqual([]);
    expect(end(draw())).toMatchObject({ busy: true });
    asked[0].answer({ rows: [view(2, "system")], next: ID(2) });
    await settle();
    expect(message(draw())).toEqual([]);
    end(draw())!.onNear();
    asked[1].answer({ rows: [view(3, "requestUpdate")], next: null });
    await settle();
    expect(message(draw())).toEqual(EMPTY);
    expect(end(draw()), "past the last page: no footer, no watch").toBeUndefined();
  });

  it("«تحديد الكل كمقروء» has nothing to do while every unread row is of a muted channel, as the cubit's `hasUnread`; a press still marks them with the rest", async () => {
    const markAll = (tree: unknown) => markAllIn(tree)!;
    muting(["myWork"]);
    const { draw } = await drawer([view(1, "applicationUpdate"), view(2, "newMessage", true)]);
    expect(markAll(draw()).props.disabled, "the one unread row is muted").toBe(true);
    // Every row muted: the action stays, disabled, over the empty inbox, as the app's header action does.
    vi.resetModules(); muting(["myWork"]);
    const silent = await drawer([view(1, "applicationUpdate"), view(2, "system")]);
    expect(markAll(silent.draw()).props.disabled).toBe(true);
    // CONTROL: the muted row unread beside an unread row shown: the press marks both, the muted one with the rest.
    vi.resetModules(); muting(["myWork"]);
    const mixed = await drawer([view(1, "applicationUpdate"), view(2, "newMessage")]);
    expect(markAll(mixed.draw()).props.disabled).toBe(false);
    await (markAll(mixed.draw()).props.onClick as () => Promise<void>)();
    await settle();
    expect(engine.markAllRead.mock.calls).toEqual([[[ID(1), ID(2)]]]);
    // The app's: the list holds no muted row, and the count beside it is the server's with the muted types left out.
    expect(CUBIT).toMatch(/bool get hasUnread =>\s*unreadCount > 0 \|\| notifications\.any\(\(NotificationModel n\) => !n\.read\);/);
    expect(CUBIT).toMatch(/if \(!NotificationPrefs\.instance\.allows\(type\)\) type,\s*\};\s*if \(setEquals\(muted, _inbox\.muted\)\) return;\s*_inbox\.muted = muted;/);
    expect(CUBIT).toContain("unreadCount = _lastUnread.count;");
  });

  it("an older page that brings a row of a channel not muted draws it in the empty inbox's place", async () => {
    muting(["myWork"]);
    const { asked, draw, message, end } = await drawer([view(1, "system")], ID(1));
    end(draw())!.onNear();
    asked[0].answer({ rows: [view(2, "system"), view(3, "newRating")], next: null });
    await settle();
    expect(message(draw())).toEqual([]);
    expect(titles(draw())).toEqual(["إشعار 3"]);
  });
});

describe("the engine the build's, and what a build for the new backend downloads with the inbox", () => {
  it("the API's in a build for the new backend, Firebase's otherwise", async () => {
    for (const [built, want] of [["api", "api"], ["", "firebase"], [undefined, "firebase"]] as const) {
      vi.resetModules();
      vi.stubEnv("MOKAWLON_BUILT_FOR_SIGN_IN", built);
      const { loadNotificationEngine } = await import("@/components/me/notifications/notificationChoice");
      const { apiNotificationEngine } = await import("@/components/me/notifications/apiNotificationEngine");
      const { firebaseNotificationEngine } = await import("@/components/me/notifications/firebaseNotificationEngine");
      expect(await loadNotificationEngine(), String(built)).toBe(want === "api" ? apiNotificationEngine : firebaseNotificationEngine);
    }
  });

  it("reached by import() alone, and its loader named by the list alone", () => {
    const f = join(SRC, "components/me/notifications/notificationChoice.ts");
    const both = ["./apiNotificationEngine", "./firebaseNotificationEngine"];
    expect(specifiers(f)).toEqual(expect.arrayContaining(both));
    for (const engine of both) expect(staticSpecifiers(f, new Set(ON_DEMAND["components/me/notifications/notificationChoice.ts"])), engine).not.toContain(engine);
    expect(filesWhere(SRC, (path) => names(path).includes("loadNotificationEngine")))
      .toEqual(["components/me/NotificationList.tsx", "components/me/notifications/MarkAllButton.tsx", "components/me/notifications/notificationChoice.ts"]);
  });

  it("the list, and the boundary's «تحديد الكل كمقروء», reach no Firebase package in a build for the new backend", () => {
    expect(read("components/me/NotificationList.tsx")).not.toMatch(/firebase\/|@\/lib\/firebase\/client|updateDoc\(/);
    const { packages, files } = staticReach(SRC, ["components/me/NotificationList.tsx", "app/me/notifications/(inbox)/error.tsx"], ON_DEMAND, "api");
    expect([...packages.keys()].filter(isFirebase)).toEqual([]);
    // CONTROL: the walk went through the list to its engine.
    expect(files).toEqual(expect.arrayContaining(["components/me/notifications/apiNotificationEngine.ts"]));
    // And with its loader undeclared the same walk reaches Firestore, through the engine Firebase's build loads.
    expect([...staticReach(SRC, ["components/me/NotificationList.tsx"]).packages.keys()].filter(isFirebase)).toContain("firebase/firestore");
  });
});

describe("G9: an old notice whose item never loaded", () => {
  const text = (node: unknown): string =>
    Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node
      : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
  it("core's K1 sends its kind with no id; the site reads that, and only that, as gone", async () => {
    const { noticeGone, viewFromCore } = await import("@/lib/models/notification");
    for (const kind of ["worker", "good", "request", "sponsoredAd", "property", "listing"])
      expect(noticeGone({ targetType: kind, targetId: null }), kind).toBe(true);
    expect(noticeGone({ targetType: "property", targetId: ID(9) })).toBe(false);
    expect(noticeGone({ targetType: null, targetId: null })).toBe(false);
    // A place has no row and is not gone: a queue for a reader who is not a moderator simply opens nothing.
    for (const place of ["propertyQueue", "account", "myRequests", "complaint"])
      expect(noticeGone({ targetType: place, targetId: null }), place).toBe(false);
    const v = viewFromCore({ id: ID(3), title: "t", body: "", type: "propertyUpdate", read: false, createdAt: "2026-01-01T00:00:00Z",
      targetType: "property", targetId: null });
    expect([v.href, v.gone]).toEqual([null, true]);
  });

  it("a tap says «لم يعد هذا العنصر متاحا» on that row, and marks it read", async () => {
    vi.doMock("@/components/me/notifications/notificationChoice", () => ({ loadNotificationEngine: async () => ({ markRead: async () => ({ ok: true }) }) }));
    const { NotificationList } = await import("@/components/me/NotificationList");
    const views = [
      { id: ID(4), title: "قديم", body: "", type: "propertyUpdate", read: false, createdAtMs: null, href: null, gone: true, opens: false, reply: false },
      { id: ID(5), title: "عام", body: "", type: "system", read: false, createdAtMs: null, href: null, gone: false, opens: false, reply: false },
    ];
    hooks.states = [];
    const draw = () => { hooks.i = 0; return NotificationList({ initial: views }) as ReactElement; };
    const said = () => all(draw(), (e) => e.props.role === "status").map((e) => text(e.props.children));
    expect(said()).toEqual([]);
    const taps = () => all(draw(), (e) => typeof e.props.onClick === "function" && /^block\b/.test(String(e.props.className ?? "")));
    await (taps()[1].props.onClick as () => Promise<void>)();
    expect(said()).toEqual([]);
    await (taps()[0].props.onClick as () => Promise<void>)();
    await settle();
    expect(said()).toEqual(["لم يعد هذا العنصر متاحا"]);
    vi.doUnmock("@/components/me/notifications/notificationChoice");
  });
});

describe("what a row offers, and the rows the page reads again (the app's f423c1d9, ba00e0ec)", () => {
  const view = (n: number, over: Partial<Record<string, unknown>> = {}) => ({ id: ID(n), title: `إشعار ${n}`, body: "", type: "newRating",
    read: false, createdAtMs: null, href: null as string | null, gone: false, opens: false, reply: false, ...over });
  async function drawer(views: unknown[], gone: string | null = null) {
    vi.doMock("@/components/me/notifications/notificationChoice", () => ({ loadNotificationEngine: async () => ({ markRead: async () => ({ ok: true }) }) }));
    const { NotificationList } = await import("@/components/me/NotificationList");
    hooks.states = [];
    return (initial: unknown[] = views) => { hooks.i = 0; return NotificationList({ initial: initial as never, gone }) as ReactElement; };
  }
  afterEach(() => { vi.doUnmock("@/components/me/notifications/notificationChoice"); });
  const text = (node: unknown): string =>
    Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node
      : node && typeof node === "object" && "props" in node ? text((node as El).props.children) : "";
  const words = (tree: unknown) => all(tree, (e) => e.type === "span").map((e) => text(e.props.children));
  const said = (tree: unknown) => all(tree, (e) => e.props.role === "status").map((e) => text(e.props.children));

  it("each row tells a screen reader its state first, in the app's words, and its time wears the app's clock", async () => {
    const draw = await drawer([view(1, { createdAtMs: Date.UTC(2026, 10, 19, 9) }), view(2, { read: true })]);
    const rows = all(draw(), (e) => e.type === "li" && !("data-day-header" in e.props));
    expect(rows.map((r) => all(r, (e) => e.type === "span" && e.props.className === "sr-only").map((e) => text(e.props.children))))
      .toEqual([["إشعار غير مقروء"], ["إشعار مقروء"]]);
    const time = all(rows[0], (e) => e.type === "time")[0];
    expect(all(time, (e) => e.type === "svg")).toHaveLength(1);
  });

  it("«رد» on a notice of one rating, «اضغط للعرض» on another that opens, neither on a row that opens nothing", async () => {
    const draw = await drawer([view(1, { href: `/me/ratings?rating=${ID(9)}`, opens: true, reply: true }),
      view(2, { href: `/properties/${ID(8)}`, opens: true }), view(3)]);
    const rows = all(draw(), (e) => e.type === "li");
    expect(rows.map((r) => words(r).filter((w) => w === "رد" || w === "اضغط للعرض"))).toEqual([["رد"], ["اضغط للعرض"], []]);
  });

  it("a row that names something which will not open says the app's sentence on a tap, as the app's toast does", async () => {
    const draw = await drawer([view(1, { type: "system", opens: true }), view(2, { type: "system" })]);
    const taps = () => all(draw(), (e) => typeof e.props.onClick === "function" && /^block\b/.test(String(e.props.className ?? "")));
    await (taps()[1].props.onClick as () => Promise<void>)();
    expect(said(draw())).toEqual([]);
    await (taps()[0].props.onClick as () => Promise<void>)();
    await settle();
    expect(said(draw())).toEqual(["لم يعد هذا العنصر متاحا"]);
  });

  it("a project's door that found nothing comes back with the notice's id: said on its row, or above the list when not on it", async () => {
    expect(said((await drawer([view(1), view(2)], ID(2)))())).toEqual(["لم يعد هذا العنصر متاحا"]);
    expect(said((await drawer([view(1)], ID(7)))())).toEqual(["لم يعد هذا العنصر متاحا"]);
    expect(said((await drawer([view(1)]))())).toEqual([]);
  });

  it("the page read again hands new rows, and the list draws them (shown again: ReadsAgainWhenShown)", async () => {
    const first = [view(1), view(2)];
    const draw = await drawer(first);
    const titles = (tree: unknown) => all(tree, (e) => e.type === "p" && /line-clamp-2/.test(String(e.props.className ?? ""))).map((e) => text(e.props.children));
    expect(titles(draw(first))).toEqual(["إشعار 1", "إشعار 2"]);
    const again = [view(3), view(1, { read: true })];
    draw(again);
    expect(titles(draw(again))).toEqual(["إشعار 3", "إشعار 1"]);
  });

  it("each row wears its type's glyph inside its Reveal, so the glyph pops in its row's place in the stagger; the sheet once", async () => {
    const draw = await drawer([view(1), view(2, { type: "dealProposed", read: true }), view(3, { type: "somethingNew" })]);
    const { NoticeIcon, NoticeMotion } = await import("@/components/me/notifications/NoticeIcon");
    const { Reveal } = await import("@/components/motion/Reveal");
    const tree = draw();
    const rows = all(tree, (e) => e.type === "li" && !("data-day-header" in e.props));
    expect(rows.map((r) => all(r, (e) => e.type === Reveal).flatMap((rv) => all(rv, (e) => e.type === NoticeIcon)).map((e) => [e.props.type, e.props.read])))
      .toEqual([[["newRating", false]], [["dealProposed", true]], [["somethingNew", false]]]);
    expect(all(tree, (e) => e.type === NoticeMotion)).toHaveLength(1);
  });
});

describe("«تحديد الكل كمقروء» and a delete with «تراجع», as the app's inbox has them (the parity sweep of 9 Nov)", () => {
  const appPage = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/notifications_page.dart"), "utf8");

  it("says the app's words, holds the app's four seconds, and words a failure as `arabicNotificationsError`", async () => {
    const { NOTICE_COPY, UNDO_MS, noticeErrorText } = await import("@/lib/models/noticeActions");
    for (const w of [NOTICE_COPY.markAll, NOTICE_COPY.markedAll, NOTICE_COPY.deleted, NOTICE_COPY.undo]) expect(appPage).toContain(`'${w}'`);
    expect(appPage).toMatch(/content: const Text\('تم حذف الإشعار'[^)]*\),\s*duration: const Duration\(seconds: 4\)/);
    expect(UNDO_MS).toBe(4000);
    // The app's switch, read case by case: each code's sentence, and the default's.
    const fn = appPage.slice(appPage.indexOf("String arabicNotificationsError(String code) {"));
    const body = fn.slice(0, fn.indexOf("\n}\n"));
    const pairs: [string, string][] = [];
    let cases: string[] = [];
    for (const line of body.split("\n")) {
      const c = /case '([^']+)':/.exec(line); if (c) cases.push(c[1]);
      const r = /return '([^']+)';/.exec(line);
      if (r) { for (const k of cases.length ? cases : ["<default>"]) pairs.push([k, r[1]]); cases = []; }
    }
    expect(pairs.length, "the switch was read").toBeGreaterThanOrEqual(7);
    for (const [code, sentence] of pairs) expect({ code, said: noticeErrorText(code === "<default>" ? "something-else" : code) }).toEqual({ code, said: sentence });
  });

  it("the new backend's: K5 for all, K6 by the id with no body; a refusal said as the app's cubit reads it", async () => {
    const { apiNotificationEngine } = await import("@/components/me/notifications/apiNotificationEngine");
    let sent = api(() => ({ status: 200, body: { marked: 3 } }));
    expect(await apiNotificationEngine.markAllRead([])).toEqual({ ok: true });
    expect(sent).toEqual(["POST /api/v1/notifications/read-all {}"]);
    sent = api(() => ({ status: 204 }));
    expect(await apiNotificationEngine.remove(ID(2))).toEqual({ ok: true });
    expect(sent).toEqual([`DELETE /api/v1/notifications/${ID(2)}`]);
    const cases: [ReturnType<Parameters<typeof api>[0]>, string][] = [
      [{ status: 401, body: { error: { code: "unauthenticated" } } }, "لا تملك صلاحية عرض الإشعارات"],
      [{ status: 403, body: { error: { code: "forbidden" } } }, "لا تملك صلاحية عرض الإشعارات"],
      [{ status: 429, body: { error: { code: "rate_limited" } } }, "الخدمة مشغولة حاليا، حاول بعد قليل"],
      [{ status: 500, body: { error: { code: "internal" } } }, "حدث خطأ، حاول مرة أخرى"],
      ["no answer", "تعذر الاتصال بالإنترنت، حاول مرة أخرى"],
    ];
    for (const [a, message] of cases) {
      api(() => a);
      expect(await apiNotificationEngine.markAllRead([])).toEqual({ ok: false, message });
      expect(await apiNotificationEngine.remove(ID(2))).toEqual({ ok: false, message });
    }
  });
});
