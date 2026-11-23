// منصة مقاولون — A CHAT CLOSES WITH ITS ADVERT, on the site's room (W2 of the closed-chats plan: the site half of the app's B4,
// 32e7563d, word for word; the owner, 13 Nov 2026, first-hand: the plan approved), and a chat whose other party deleted their
// account (the room's half of 0442; the owner, 13 Nov 2026: «deleted chat partner = a line IN the chat»). Here:
//  - the server page hands the room what its J3 read says (`roomClosure`), and names a gone account «حساب غير موجود»;
//  - read-only: the composer gives way to «هذه المحادثة مغلقة لأن الإعلان أُغلق» («… المشروع …» for a project), a line under the
//    header says «تم إغلاق هذا الإعلان», and the old messages stay; agreed: the composer stays, and the line says they go on;
//  - a gone account is said first, a room the server ended first of all;
//  - a send J5 refuses with `advert_closed` closes the room at once, and «نسخ الرسالة» gives back what was typed, for six seconds;
//  - back on the tab the room reads J3 once, and a read older than a refusal does not open it again;
//  - the words are the app's, read from its Dart.
// ChatRoomApi runs as a function, its state held by stand-ins for React's hooks and its effects run after each draw, as React
// commits them, so a tap or a tab's return is the handler the browser calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  refs: [] as Array<{ current: unknown }>,
  effects: [] as Array<{ deps: readonly unknown[] | undefined; cleanup: unknown } | undefined>,
  queued: [] as Array<() => void>,
  i: 0, r: 0, e: 0,
}));
const api = vi.hoisted(() => ({
  calls: [] as string[],
  words: null as unknown,
  photo: null as unknown,
  /** The stream's answer: none keeps it waiting until the room lets it go. */
  stream: null as unknown,
  /** Each J7 the room asked, by the message it asked from. */
  opens: [] as string[],
  /** J3 reads out, answered by the test. */
  reads: [] as Array<(answer: unknown) => void>,
}));
const tab = vi.hoisted(() => ({ visibility: "visible", listeners: [] as Array<() => void>, copied: [] as string[] }));
const server = vi.hoisted(() => ({ threads: [] as Record<string, unknown>[], messages: [] as Record<string, unknown>[] }));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
  useRef: (initial: unknown) => {
    const k = hooks.r++;
    if (!(k in hooks.refs)) hooks.refs[k] = { current: initial };
    return hooks.refs[k];
  },
  useMemo: (f: () => unknown) => f(),
  // Run after the draw, as React commits; again only when a dependency changed, its cleanup first.
  useEffect: (effect: () => unknown, deps?: readonly unknown[]) => {
    const k = hooks.e++;
    const held = hooks.effects[k];
    if (held && deps && held.deps && deps.length === held.deps.length && deps.every((d, n) => Object.is(d, held.deps![n]))) return;
    hooks.queued.push(() => {
      if (typeof held?.cleanup === "function") (held.cleanup as () => void)();
      hooks.effects[k] = { deps, cleanup: effect() };
    });
  },
}));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));
vi.mock("@/components/ReportOrBlock", () => ({ ReportOrBlock: function ReportOrBlock() { return null; } }));
vi.mock("@/lib/api/auth", () => ({ refresh: async () => ({ ok: false }) }));
vi.mock("@/lib/photoLadder", () => ({ fullOnlyPhoto: async () => ({ ok: true, contentType: "image/webp", full: "FULL" }) }));
vi.mock("@/lib/api/uploads", () => ({ uploadChatPhoto: async () => (api.calls.push("upload"), { ok: true, data: { id: "up-1" } }) }));
vi.mock("@/lib/api/chat", () => ({
  chatPhotoPath: (t: string, m: string) => `/api/v1/chats/${t}/messages/${m}/photo`,
  markChatRead: async () => ({ ok: true }),
  olderChatMessages: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
  openChatStream: (_t: string, last: string, signal: AbortSignal) => (api.opens.push(last), api.stream !== null
    ? Promise.resolve(api.stream)
    : new Promise((resolve) => signal.addEventListener("abort", () => resolve({ ok: false, status: 0, error: { code: "network" } }), { once: true }))),
  readChat: () => { api.calls.push("J3"); return new Promise((resolve) => api.reads.push(resolve)); },
  sendChatMessage: async (_t: string, body: string) => (api.calls.push(`J5 «${body}»`), api.words),
  sendChatPhoto: async (_t: string, id: string, body: string) => (api.calls.push(`J5 ${id} «${body}»`), api.photo),
}));
// The server page's reads: a transaction answering core's J3 from the stand-in rows, as chat_threads_open and messages would.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/signInMode", () => ({ signInFrom: () => "api" }));
vi.mock("@/lib/auth/account", () => ({
  asVisitor: async (read: (tx: unknown) => Promise<unknown>) => ({
    value: await read({
      query: async (text: string, values?: unknown[]) => {
        if (text.includes("FROM chat_threads_open t WHERE t.id = $1")) return { rows: server.threads.filter((t) => t.id === values?.[0]) };
        if (text.includes("FROM messages m")) return { rows: server.messages.slice(0, Number(values?.[2])) };
        return { rows: [] };
      },
    }),
  }),
}));
vi.mock("@/lib/auth/server", () => ({ currentPhone: async () => null }));
vi.mock("@/lib/data/chat", () => ({ myThreads: async () => [], myThread: async () => null }));
vi.mock("@/lib/firebase/admin", () => ({ adminDb: () => { throw new Error("no Firebase on the API build"); } }));
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
  Empty: function Empty() { return null; },
}));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("@/components/chat/ChatRoom", () => ({ ChatRoom: function ChatRoom() { return null; } }));
// The deal's doors (`RoomDeal`): what GET /chats/:id/deal answers, as the test sets it; every read counted.
const dealApi = vi.hoisted(() => ({ answer: { deal: null, candidates: [] } as unknown, reads: 0 }));
vi.mock("@/lib/api/chatDeal", () => ({
  chatDealDoors: () => ({
    read: async () => (dealApi.reads++, { ok: true, status: 200, data: dealApi.answer }),
    propose: async () => ({ ok: false, status: 0, error: { code: "network" } }),
    answer: async () => ({ ok: false, status: 0, error: { code: "network" } }),
    withdraw: async () => ({ ok: false, status: 0, error: { code: "network" } }),
    review: async () => ({ ok: false, status: 0, error: { code: "network" } }),
  }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  redirect: (to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); },
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));

import { ChatRoomApi } from "@/components/chat/ChatRoomApi";
import type { RoomMessage } from "@/components/chat/chatRoomEngine";
import {
  AGREED_LINE, AGREED_PROJECT_LINE, CLOSED_LINE, CLOSED_NOTICE, CLOSED_PROJECT_LINE, CLOSED_PROJECT_NOTICE, COPY_UNSENT, GONE_NAME,
  GONE_NOTICE, NOT_SENT, NOT_SENT_MS, RoomClosing, closedNotice, closingPlan, isAdvertClosed, roomClosure, roomName,
  type ClosingView, type RoomClosure,
} from "@/components/chat/roomClosure";
import { SIGN_IN_CONFLICTS, apiMessage } from "@/lib/api/messages";
import { toasts } from "@/components/ui/toastStore";

const T = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const DRAFT = "هل ما زالت الفيلا متاحة للبيع؟";
const SAID: RoomMessage[] = [
  { id: "0199b001-0000-7000-8000-000000000001", mine: false, text: "الفيلا ما زالت معروضة", imageUrl: null, sentAt: "2026-11-13T11:00:00.000Z" },
];
const NONE: RoomMessage[] = [];
const closure = (o: Partial<RoomClosure> = {}): RoomClosure => ({ closedAs: "", project: false, gone: false, ...o });
/** J3's thread as the API sends it: about a property unless `kind` says otherwise; open unless `closedAs` is given. */
const wire = (o: { closedAs?: string | null; closedAt?: string | null; gone?: boolean; kind?: string | null } = {}) => {
  const kind = o.kind === undefined ? "property" : o.kind;
  const closedAs = o.closedAs ?? null;
  return {
    id: T, otherGone: o.gone ?? false, advertKind: kind, about: kind === null ? null : { kind, status: "closed", title: "فيلا في النرجس" },
    closedAs, closedAt: o.closedAt !== undefined ? o.closedAt : closedAs === null ? null : "2026-11-13T12:00:00.000Z",
  };
};
const REFUSED = { ok: false, status: 409, error: { code: "conflict", reason: "advert_closed" } };
const SENT = { ok: true, status: 200, data: { id: "0199b001-0000-7000-8000-000000000009", sentAt: "2026-11-13T12:01:00.000Z" } };

/** Lets every promise the room is waiting on settle, with real or fake clocks alike. */
const settle = async () => { for (let n = 0; n < 40; n++) await Promise.resolve(); };

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  all(el.props.children, pick, out);
  return out;
}
/** Every word under `node`, its elements' included, never calling a component. */
function textOf(node: unknown): string {
  if (typeof node === "string") return node;
  if (typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) return textOf((node as El).props.children);
  return "";
}
const named = (name: string) => (e: El) => typeof e.type === "function" && (e.type as { name?: string }).name === name;

// ---- the room, drawn as a function

let props: Parameters<typeof ChatRoomApi>[0];
/** One render and its commit: the effects queued by the draw run after it. */
function draw(): unknown {
  hooks.i = 0; hooks.r = 0; hooks.e = 0;
  const tree = ChatRoomApi(props) as unknown;
  for (const run of hooks.queued.splice(0)) run();
  return tree;
}
function open(c: RoomClosure, initial: RoomMessage[] = SAID, otherName = "سلطان") {
  props = { chatId: T, otherId: "acc-b", otherName, initial, initialUnread: 0, hasOlder: false, closure: c };
  return draw();
}
/** The room left: every effect's cleanup, once, as React runs them on unmount. */
function leave() {
  for (const held of hooks.effects.splice(0)) if (typeof held?.cleanup === "function") (held.cleanup as () => void)();
}
const composer = () => all(draw(), (e) => e.type === "form");
const textarea = () => all(draw(), (e) => e.type === "textarea")[0];
const line = () => all(draw(), (e) => e.type === "p" && e.props["data-closed-line"] !== undefined)[0];
const mark = (el: El | undefined) => all(el, named("RoomMark"))[0]?.props.name;
const notices = () => all(draw(), (e) => e.props["data-notice"] !== undefined).map((e) => `${String(e.props["data-notice"])} ${e.type} ${textOf(e)}`);
const bar = () => all(draw(), (e) => e.type === "div" && e.props.role === "status")[0];
const barAction = () => all(bar(), (e) => e.type === "button")[0];
const header = () => textOf(all(draw(), (e) => e.type === "span" && String(e.props.className).startsWith("truncate text-sm"))[0]);
const alertSaid = () => all(draw(), (e) => e.type === "p" && e.props.role === "alert").map(textOf).join(" | ");
const drawn = () => textOf(draw());
const type = (s: string) => (textarea().props.onChange as (e: unknown) => void)({ target: { value: s } });
async function submit() {
  (composer()[0].props.onSubmit as (e: unknown) => void)({ preventDefault() {} });
  await settle();
}
function pick(name: string) {
  const input = all(draw(), (e) => e.type === "input" && e.props.type === "file")[0];
  (input.props.onChange as (e: unknown) => void)({ target: { files: [{ name, type: "image/jpeg", size: 1000 }], value: "x" } });
}
/** The tab hidden or shown again: the browser's `visibilitychange`, to every listener the room left on the document. */
function tabIs(visibility: "visible" | "hidden") {
  tab.visibility = visibility;
  for (const f of [...tab.listeners]) f();
}
async function answer(thread: unknown, n = 0) {
  api.reads.splice(n, 1)[0]({ ok: true, status: 200, data: { thread, messages: [] } });
  await settle();
}

beforeEach(() => {
  for (const t of toasts.snapshot()) toasts.dismiss(t.id);
  hooks.states = []; hooks.refs = []; hooks.effects = []; hooks.queued = [];
  api.calls = []; api.words = SENT; api.photo = SENT; api.stream = null; api.reads = []; api.opens = [];
  tab.visibility = "visible"; tab.listeners = []; tab.copied = [];
  server.threads = []; server.messages = [];
  vi.stubGlobal("document", {
    get visibilityState() { return tab.visibility; },
    addEventListener: (event: string, f: () => void) => { if (event === "visibilitychange") tab.listeners.push(f); },
    removeEventListener: (event: string, f: () => void) => { tab.listeners = tab.listeners.filter((g) => g !== f); },
  });
  vi.stubGlobal("navigator", { clipboard: { writeText: async (t: string) => { tab.copied.push(t); } } });
  vi.spyOn(URL, "createObjectURL").mockImplementation((f) => `blob:${(f as File).name}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => {
  leave();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the server page hands the room what its J3 read says", () => {
  const ME = "0199a001-0000-7000-8000-000000000001";
  const OTHER = "0199a002-0000-7000-8000-000000000002";
  /** A chat_threads_open row as core's J3 reads it, the visitor on the low side. */
  function row(o: { closedAs?: "agreed" | "readOnly"; closedAt?: boolean; kind?: string | null; gone?: boolean; name?: string } = {}) {
    const kind = o.kind === undefined ? "property" : o.kind;
    return {
      id: T, party_low: ME, party_high: OTHER, project_summary: "فيلا في النرجس", request_id: null, last_message_text: "",
      last_message_at: null, last_message_sender: null, unread_low: 0, unread_high: 0, created_at: "2026-11-01 09:00:00+00",
      name_low: "أنا", name_high: o.name ?? "سلطان", image_low: "", image_high: "", me: ME,
      advert_kind: kind, advert_id: kind === null ? null : "0199c001-0000-7000-8000-0000000000a1", gone_low: false, gone_high: o.gone ?? false,
      closed_at: o.closedAs !== undefined && o.closedAt !== false ? "2026-11-13 12:00:00+00" : null, closed_as: o.closedAs ?? null,
      about: null, person: null,
    };
  }
  async function room() {
    const { default: ChatRoomPage } = await import("@/app/me/chats/[id]/page");
    const tree = await ChatRoomPage({ params: Promise.resolve({ id: T }) });
    const [r] = all(tree, named("ChatRoomApi"));
    const [shell] = all(tree, named("MeShell"));
    return { closure: r.props.closure, otherName: r.props.otherName, title: shell.props.title };
  }

  it("read-only, agreed and open, each as J3 says it", async () => {
    server.threads = [row({ closedAs: "readOnly" })];
    expect((await room()).closure).toEqual({ closedAs: "readOnly", project: false, gone: false });
    server.threads = [row({ closedAs: "agreed" })];
    expect((await room()).closure).toEqual({ closedAs: "agreed", project: false, gone: false });
    server.threads = [row()];
    expect((await room()).closure).toEqual({ closedAs: "", project: false, gone: false });
  });

  it("a closedAs with no closedAt is open", async () => {
    server.threads = [row({ closedAs: "readOnly", closedAt: false })];
    expect((await room()).closure).toEqual({ closedAs: "", project: false, gone: false });
  });

  it("a chat about a project says so; one about a property, a good or nothing does not", async () => {
    server.threads = [row({ kind: "request", closedAs: "readOnly" })];
    expect((await room()).closure).toEqual({ closedAs: "readOnly", project: true, gone: false });
    for (const kind of ["property", "listing", "sponsoredAd", null]) {
      server.threads = [row({ kind })];
      expect((await room()).closure, String(kind)).toMatchObject({ project: false });
    }
  });

  it("a gone account: «حساب غير موجود» heads the page and the room is told; a live one keeps its name", async () => {
    server.threads = [row({ gone: true, name: "", closedAs: "readOnly" })];
    expect(await room()).toEqual({
      closure: { closedAs: "readOnly", project: false, gone: true }, otherName: "أحد المستخدمين", title: "حساب غير موجود",
    });
    // CONTROL: a live account with no name is «أحد المستخدمين», not gone.
    server.threads = [row({ name: "" })];
    expect(await room()).toMatchObject({ title: "أحد المستخدمين", closure: { gone: false } });
    server.threads = [row({ name: "سلطان" })];
    expect(await room()).toMatchObject({ title: "سلطان", otherName: "سلطان" });
  });
});

describe("roomClosure: J3's thread, read for the room", () => {
  it("closed only with a closedAt beside a closedAs it knows", () => {
    expect(roomClosure(wire({ closedAs: "readOnly" })).closedAs).toBe("readOnly");
    expect(roomClosure(wire({ closedAs: "agreed" })).closedAs).toBe("agreed");
    expect(roomClosure(wire()).closedAs).toBe("");
    // closedAs with no closedAt, or an empty one: open.
    expect(roomClosure(wire({ closedAs: "readOnly", closedAt: null })).closedAs).toBe("");
    expect(roomClosure(wire({ closedAs: "agreed", closedAt: "" })).closedAs).toBe("");
    // A word this build does not know is open, never one of the two.
    for (const word of ["closed", "readonly", "Agreed", "", null]) expect(roomClosure(wire({ closedAs: word, closedAt: "2026-11-13T12:00:00.000Z" })).closedAs, String(word)).toBe("");
  });

  it("about a project when what it is about, or the kind it was opened about, is a project", () => {
    expect(roomClosure({ about: { kind: "request" }, advertKind: null }).project).toBe(true);
    expect(roomClosure({ about: null, advertKind: "request" }).project).toBe(true);
    for (const kind of ["property", "listing", "sponsoredAd", null]) expect(roomClosure(wire({ kind })).project, String(kind)).toBe(false);
  });

  it("gone only when J3 says otherGone true", () => {
    expect(roomClosure(wire({ gone: true })).gone).toBe(true);
    expect(roomClosure(wire()).gone).toBe(false);
    expect(roomClosure({ ...wire(), otherGone: "true" }).gone).toBe(false);
  });

  it("anything that is not a thread reads as open, about nothing, nobody gone", () => {
    for (const t of [null, undefined, "x", 7, []]) expect(roomClosure(t)).toEqual({ closedAs: "", project: false, gone: false });
  });

  it("a gone account is «حساب غير موجود»; a nameless live one «أحد المستخدمين»; any other keeps its name", () => {
    expect(roomName("", true)).toBe(GONE_NAME);
    expect(roomName("سلطان", true)).toBe(GONE_NAME);
    expect(roomName("", false)).toBe("أحد المستخدمين");
    expect(roomName("سلطان", false)).toBe("سلطان");
  });

  it("J5's advert_closed is a conflict by that reason, and nothing else is", () => {
    expect(isAdvertClosed({ code: "conflict", reason: "advert_closed" })).toBe(true);
    for (const e of [{ code: "conflict", reason: "other_gone" }, { code: "conflict" }, { code: "not_found", reason: "advert_closed" }, { code: "blocked" }]) {
      expect(isAdvertClosed(e), JSON.stringify(e)).toBe(false);
    }
  });
});

describe("closingPlan: where each thing is said", () => {
  const withMessages = { empty: false, ended: false, notice: null };
  const empty = { empty: true, ended: false, notice: null };
  const ended = (isEmpty: boolean) => ({ empty: isEmpty, ended: true, notice: "العنصر غير موجود" });

  it("open: the composer, nothing else", () => {
    expect(closingPlan(closure(), withMessages)).toEqual({ line: null, middle: "messages", bottom: null, composer: true });
    expect(closingPlan(closure(), empty).middle).toBe("invite");
  });

  it("read-only: no composer, the notice under the messages or in the middle of an empty room, and the closed line", () => {
    expect(closingPlan(closure({ closedAs: "readOnly" }), withMessages)).toEqual({
      line: { text: CLOSED_LINE, agreed: false }, middle: "messages", bottom: "closed", composer: false,
    });
    expect(closingPlan(closure({ closedAs: "readOnly" }), empty)).toEqual({
      line: { text: CLOSED_LINE, agreed: false }, middle: "closed", bottom: null, composer: false,
    });
    expect(closingPlan(closure({ closedAs: "readOnly", project: true }), withMessages).line).toEqual({ text: CLOSED_PROJECT_LINE, agreed: false });
  });

  it("agreed: the composer stays, no notice, the agreed line in green", () => {
    expect(closingPlan(closure({ closedAs: "agreed" }), withMessages)).toEqual({
      line: { text: AGREED_LINE, agreed: true }, middle: "messages", bottom: null, composer: true,
    });
    expect(closingPlan(closure({ closedAs: "agreed" }), empty).middle).toBe("invite");
    expect(closingPlan(closure({ closedAs: "agreed", project: true }), withMessages).line).toEqual({ text: AGREED_PROJECT_LINE, agreed: true });
  });

  it("gone is said first: its notice, not the closing's; no line; no composer, open or closed", () => {
    for (const closedAs of ["", "readOnly", "agreed"] as const) {
      expect(closingPlan(closure({ closedAs, gone: true }), withMessages), closedAs).toEqual({ line: null, middle: "messages", bottom: "gone", composer: false });
      expect(closingPlan(closure({ closedAs, gone: true }), empty).middle, closedAs).toBe("gone");
    }
  });

  it("a room the server ended says its own sentence first: nothing about the closing or the account under it", () => {
    expect(closingPlan(closure({ closedAs: "readOnly" }), ended(false))).toMatchObject({ middle: "messages", bottom: null, composer: false });
    expect(closingPlan(closure({ closedAs: "readOnly" }), ended(true))).toMatchObject({ middle: "ended", bottom: null });
    expect(closingPlan(closure({ gone: true }), ended(false))).toMatchObject({ bottom: null });
    expect(closingPlan(closure({ gone: true }), ended(true))).toMatchObject({ middle: "ended" });
    // The line stays, as the app's card does in a room that ended.
    expect(closingPlan(closure({ closedAs: "readOnly" }), ended(true)).line).toEqual({ text: CLOSED_LINE, agreed: false });
    // CONTROL: open and ended, as before W2.
    expect(closingPlan(closure(), ended(true))).toEqual({ line: null, middle: "ended", bottom: null, composer: true });
  });

  it("the closed notice by what the chat is about", () => {
    expect(closedNotice(false)).toBe(CLOSED_NOTICE);
    expect(closedNotice(true)).toBe(CLOSED_PROJECT_NOTICE);
  });
});

describe("RoomClosing: what the room keeps of the closing", () => {
  function closing(initial: RoomClosure) {
    const out: ClosingView[] = [];
    const reads: Array<(r: unknown) => void> = [];
    let throws = false;
    const c = new RoomClosing(initial, () => (throws ? Promise.reject(new Error("boom")) : new Promise((resolve) => reads.push(resolve as (r: unknown) => void))), (v) => out.push(v));
    const answer = async (thread: unknown, n = 0) => { reads.splice(n, 1)[0]({ ok: true, status: 200, data: { thread, messages: [] } }); await settle(); };
    return { c, out, reads, answer, throwing: () => { throws = true; } };
  }

  it("a read takes what the server says now: closed, agreed, open again, gone", async () => {
    const { c, answer } = closing(closure());
    void c.readAgain(); await answer(wire({ closedAs: "readOnly" }));
    expect(c.view().closure).toEqual(closure({ closedAs: "readOnly" }));
    void c.readAgain(); await answer(wire({ closedAs: "agreed" }));
    expect(c.view().closure.closedAs).toBe("agreed");
    void c.readAgain(); await answer(wire());
    expect(c.view().closure.closedAs).toBe("");
    void c.readAgain(); await answer(wire({ gone: true }));
    expect(c.view().closure.gone).toBe(true);
  });

  it("A READ SENT BEFORE A REFUSAL and answered after it does not open the room again; what it says of the account is taken", async () => {
    const { c, answer } = closing(closure());
    void c.readAgain();
    c.refused(DRAFT);
    await answer(wire({ gone: true }));
    expect(c.view().closure).toEqual(closure({ closedAs: "readOnly", gone: true }));
    // CONTROL: a read sent after the refusal is believed.
    void c.readAgain(); await answer(wire());
    expect(c.view().closure.closedAs).toBe("");
  });

  it("of two reads out at once only the later is taken, whichever answers last", async () => {
    const { c, answer } = closing(closure());
    void c.readAgain();
    void c.readAgain();
    await answer(wire({ closedAs: "readOnly" }), 1);
    await answer(wire({ gone: true }), 0);
    expect(c.view().closure).toEqual(closure({ closedAs: "readOnly" }));
  });

  it("a read refused, or never answered, changes nothing and says nothing", async () => {
    const { c, out, reads, throwing } = closing(closure({ closedAs: "readOnly" }));
    // Awaited: a refused read must end quietly, never by reading an answer that is not there.
    const refused = c.readAgain();
    reads[0]({ ok: false, status: 404, error: { code: "not_found" } });
    await refused;
    throwing();
    await c.readAgain();
    expect(c.view().closure).toEqual(closure({ closedAs: "readOnly" }));
    expect(out).toEqual([]);
  });

  it("refused: read-only at once, and «لم تُرسل رسالتك: …» with the words for six seconds", async () => {
    vi.useFakeTimers();
    const { c } = closing(closure());
    c.refused(DRAFT);
    expect(c.view()).toEqual({ closure: closure({ closedAs: "readOnly" }), unsent: { said: `${NOT_SENT}: ${CLOSED_NOTICE}`, typed: DRAFT } });
    await vi.advanceTimersByTimeAsync(NOT_SENT_MS - 1);
    expect(c.view().unsent).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(c.view().unsent).toBeNull();
    expect(c.view().closure.closedAs).toBe("readOnly");
    expect(NOT_SENT_MS).toBe(6000);
  });

  it("a SECOND refusal while the bar shows gets its own six seconds: the first refusal's clock does not take it away", async () => {
    // Reachable: each send is its own J5, so a photograph still uploading when the words were refused is refused in its turn.
    vi.useFakeTimers();
    const { c } = closing(closure());
    c.refused(DRAFT);
    await vi.advanceTimersByTimeAsync(4_000);
    c.refused("");
    // Past the first refusal's six seconds: the second bar is still up, with nothing to copy.
    await vi.advanceTimersByTimeAsync(NOT_SENT_MS - 4_000 + 1);
    expect(c.view().unsent).toEqual({ said: `${NOT_SENT}: ${CLOSED_NOTICE}`, typed: "" });
    // The second's own six seconds: gone.
    await vi.advanceTimersByTimeAsync(4_000 - 1);
    expect(c.view().unsent).toBeNull();
  });

  it("a project's bar says «المشروع»; a photograph alone leaves nothing to copy", () => {
    const { c } = closing(closure({ project: true }));
    c.refused("");
    expect(c.view().unsent).toEqual({ said: "لم تُرسل رسالتك: هذه المحادثة مغلقة لأن المشروع أُغلق", typed: "" });
  });

  it("dismissed, the bar goes at once and its clock with it; the room left, its clock is let go", async () => {
    vi.useFakeTimers();
    const one = closing(closure());
    one.c.refused(DRAFT);
    one.c.dismiss();
    expect(one.c.view().unsent).toBeNull();
    const told = one.out.length;
    await vi.advanceTimersByTimeAsync(NOT_SENT_MS);
    expect(one.out.length).toBe(told);
    const two = closing(closure());
    two.c.refused(DRAFT);
    two.c.quiet();
    await vi.advanceTimersByTimeAsync(NOT_SENT_MS);
    expect(two.out.length).toBe(1);
  });
});

describe("the room: READ-ONLY, the advert closed and this is not the pair who agreed", () => {
  it("CONTROL, open: the composer, the messages, no line and no notice", () => {
    open(closure());
    expect(composer()).toHaveLength(1);
    expect(drawn()).toContain("الفيلا ما زالت معروضة");
    expect(line()).toBeUndefined();
    expect(notices()).toEqual([]);
  });

  it("the old messages stay; the WHOLE composer gives way to «هذه المحادثة مغلقة لأن الإعلان أُغلق»; the line «تم إغلاق هذا الإعلان», quiet, with a lock", () => {
    open(closure({ closedAs: "readOnly" }));
    expect(drawn()).toContain("الفيلا ما زالت معروضة");
    expect(composer()).toEqual([]);
    expect(all(draw(), (e) => e.type === "textarea" || e.type === "input" || (e.type === "button" && e.props.type === "submit"))).toEqual([]);
    expect(notices()).toEqual([`closed p ${CLOSED_NOTICE}`]);
    expect(textOf(line())).toBe(CLOSED_LINE);
    expect(line().props["data-closed-line"]).toBe("readOnly");
    expect(String(line().props.className)).toContain("text-ink-muted");
    expect(String(line().props.className)).not.toContain("#2F8F5B");
    expect(mark(line())).toBe("lock");
  });

  it("a project says «المشروع»: «هذه المحادثة مغلقة لأن المشروع أُغلق» and «تم إغلاق هذا المشروع»", () => {
    open(closure({ closedAs: "readOnly", project: true }));
    expect(notices()).toEqual([`closed p ${CLOSED_PROJECT_NOTICE}`]);
    expect(textOf(line())).toBe(CLOSED_PROJECT_LINE);
    expect(drawn()).not.toContain(CLOSED_NOTICE);
  });

  it("empty: the notice in the middle with a lock, said once; no invitation, no composer", () => {
    open(closure({ closedAs: "readOnly" }), NONE);
    expect(notices()).toEqual([`closed li ${CLOSED_NOTICE}`]);
    expect(mark(all(draw(), (e) => e.props["data-notice"] === "closed")[0])).toBe("lock");
    expect(drawn()).not.toContain("ابدأ المحادثة برسالة");
    expect(composer()).toEqual([]);
  });

  it("CONTROL: an open empty room invites a first message", () => {
    open(closure(), NONE);
    expect(drawn()).toContain("ابدأ المحادثة برسالة");
    expect(notices()).toEqual([]);
  });
});

describe("the room: AGREED, the two who agreed keep writing", () => {
  it("the composer stays; «تم الاتفاق وأُغلق الإعلان، ويمكنكما متابعة المحادثة» in the confirmed green with a check; no notice", () => {
    open(closure({ closedAs: "agreed" }));
    expect(composer()).toHaveLength(1);
    expect(textOf(line())).toBe(AGREED_LINE);
    expect(line().props["data-closed-line"]).toBe("agreed");
    expect(String(line().props.className)).toContain("text-[#2F8F5B]");
    expect(mark(line())).toBe("taskAlt");
    expect(notices()).toEqual([]);
  });

  it("a project: «أُغلق المشروع، ويمكنكما متابعة المحادثة», with no «اكتمل»", () => {
    open(closure({ closedAs: "agreed", project: true }));
    expect(textOf(line())).toBe(AGREED_PROJECT_LINE);
    expect(drawn()).not.toContain("اكتمل");
    expect(composer()).toHaveLength(1);
  });
});

describe("the room: an account that is GONE is said first", () => {
  it("named «حساب غير موجود»; «هذا الحساب غير موجود» where the composer was, under the messages; no closing said, no line", () => {
    open(closure({ closedAs: "readOnly", gone: true }), SAID, "أحد المستخدمين");
    expect(header()).toBe(GONE_NAME);
    expect(drawn()).toContain("الفيلا ما زالت معروضة");
    expect(notices()).toEqual([`gone p ${GONE_NOTICE}`]);
    expect(drawn()).not.toContain(CLOSED_NOTICE);
    expect(line()).toBeUndefined();
    expect(composer()).toEqual([]);
  });

  it("empty: in the middle, with the person struck out", () => {
    open(closure({ closedAs: "readOnly", gone: true }), NONE);
    expect(notices()).toEqual([`gone li ${GONE_NOTICE}`]);
    expect(mark(all(draw(), (e) => e.props["data-notice"] === "gone")[0])).toBe("personOff");
    expect(drawn()).not.toContain("ابدأ المحادثة برسالة");
  });

  it("open and gone: no composer either", () => {
    open(closure({ gone: true }));
    expect(notices()).toEqual([`gone p ${GONE_NOTICE}`]);
    expect(composer()).toEqual([]);
  });

  it("CONTROL: a live account keeps its name, and a nameless one is «أحد المستخدمين»", () => {
    open(closure({ closedAs: "readOnly" }));
    expect(header()).toBe("سلطان");
    open(closure(), SAID, "أحد المستخدمين");
    expect(header()).toBe("أحد المستخدمين");
  });
});

describe("the room: one the server ended says that first", () => {
  it("ended over a read-only chat: its sentence, no closed notice under it, no composer", async () => {
    api.stream = { ok: false, status: 404, error: { code: "not_found" } };
    open(closure({ closedAs: "readOnly" }));
    await settle();
    expect(alertSaid()).toBe(apiMessage({ code: "not_found" }));
    expect(notices()).toEqual([]);
    expect(composer()).toEqual([]);
  });

  it("ended, empty, and read-only or gone: the sentence alone, nothing in the middle", async () => {
    for (const c of [closure({ closedAs: "readOnly" }), closure({ gone: true })]) {
      hooks.states = []; hooks.refs = []; hooks.effects = [];
      api.stream = { ok: false, status: 404, error: { code: "not_found" } };
      open(c, NONE);
      await settle();
      expect(alertSaid(), JSON.stringify(c)).toBe(apiMessage({ code: "not_found" }));
      expect(notices(), JSON.stringify(c)).toEqual([]);
    }
  });

  it("CONTROL: ended over a gone account's chat with messages: no gone notice under the sentence", async () => {
    api.stream = { ok: false, status: 404, error: { code: "not_found" } };
    open(closure({ gone: true }));
    await settle();
    expect(alertSaid()).toBe(apiMessage({ code: "not_found" }));
    expect(notices()).toEqual([]);
  });
});

describe("the room: A SEND REFUSED BECAUSE THE ADVERT CLOSED (0448: 409 advert_closed)", () => {
  it("closes the room at once; «لم تُرسل رسالتك: …» with «نسخ الرسالة», which copies what was typed and takes the bar away", async () => {
    open(closure());
    api.words = REFUSED;
    type(`  ${DRAFT}  `);
    await submit();
    expect(api.calls).toEqual([`J5 «${DRAFT}»`]);
    expect(composer()).toEqual([]);
    expect(notices()).toEqual([`closed p ${CLOSED_NOTICE}`]);
    expect(textOf(line())).toBe(CLOSED_LINE);
    expect(textOf(bar())).toBe(`لم تُرسل رسالتك: هذه المحادثة مغلقة لأن الإعلان أُغلق${COPY_UNSENT}`);
    expect(alertSaid()).toBe("");
    (barAction().props.onClick as () => void)();
    await settle();
    expect(tab.copied).toEqual([DRAFT]);
    expect(bar()).toBeUndefined();
  });

  it("a project's: «لم تُرسل رسالتك: هذه المحادثة مغلقة لأن المشروع أُغلق»", async () => {
    open(closure({ project: true }));
    api.words = REFUSED;
    type(DRAFT);
    await submit();
    expect(textOf(all(bar(), (e) => e.type === "span")[0])).toBe("لم تُرسل رسالتك: هذه المحادثة مغلقة لأن المشروع أُغلق");
  });

  it("a photograph alone: the room closes, and the bar has no action, there being nothing to copy", async () => {
    open(closure());
    api.photo = REFUSED;
    pick("site.jpg");
    await submit();
    expect(api.calls).toEqual(["upload", "J5 up-1 «»"]);
    expect(composer()).toEqual([]);
    expect(textOf(bar())).toBe(`${NOT_SENT}: ${CLOSED_NOTICE}`);
    expect(barAction()).toBeUndefined();
  });

  it("a photograph with words: the action copies the words", async () => {
    open(closure());
    api.photo = REFUSED;
    pick("site.jpg");
    type(DRAFT);
    await submit();
    expect(api.calls).toEqual(["upload", `J5 up-1 «${DRAFT}»`]);
    (barAction().props.onClick as () => void)();
    await settle();
    expect(tab.copied).toEqual([DRAFT]);
  });

  it("the bar goes by itself after six seconds, and leaves the notice it repeats", async () => {
    vi.useFakeTimers();
    open(closure());
    api.words = REFUSED;
    type(DRAFT);
    await submit();
    expect(bar()).toBeDefined();
    await vi.advanceTimersByTimeAsync(5_999);
    expect(bar()).toBeDefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(bar()).toBeUndefined();
    expect(notices()).toEqual([`closed p ${CLOSED_NOTICE}`]);
  });

  it("CONTROL: a send refused for another reason closes nothing; the words stay in the box and the reason is said", async () => {
    open(closure());
    api.words = { ok: false, status: 409, error: { code: "conflict", reason: "other_gone" } };
    type(DRAFT);
    await submit();
    expect(composer()).toHaveLength(1);
    expect(textarea().props.value).toBe(DRAFT);
    expect(notices()).toEqual([]);
    expect(bar()).toBeUndefined();
    // Any other refusal is said in the toast (the app's `_say`), and the room stays open with the words in the box.
    expect(toasts.snapshot().at(-1)).toMatchObject({ message: apiMessage({ code: "conflict", reason: "other_gone" }), tone: "error", duration: 4000 });
    expect(alertSaid()).toBe("");
  });
});

describe("the room READS AGAIN when the tab is shown again, so it closes while the visitor looks away", () => {
  it("one J3 per return: closed, then open again, the words still in the box; none while hidden", async () => {
    open(closure());
    expect(api.calls).toEqual([]);
    tabIs("hidden");
    expect(api.calls).toEqual([]);
    tabIs("visible");
    expect(api.calls).toEqual(["J3"]);
    await answer(wire({ closedAs: "readOnly" }));
    expect(composer()).toEqual([]);
    expect(notices()).toEqual([`closed p ${CLOSED_NOTICE}`]);
    tabIs("hidden");
    tabIs("visible");
    expect(api.calls).toEqual(["J3", "J3"]);
    await answer(wire({ closedAs: "agreed" }));
    expect(composer()).toHaveLength(1);
    expect(textOf(line())).toBe(AGREED_LINE);
    tabIs("visible");
    await answer(wire());
    expect(line()).toBeUndefined();
    expect(composer()).toHaveLength(1);
  });

  it("and asks J7 again at once, from the message it stood at: a stream that died while the tab was hidden is not waited out", async () => {
    // The app's room on the app's return (ChatNudge.appBack, dc08df2c); none while hidden.
    open(closure());
    await settle();
    expect(api.opens).toHaveLength(1);
    tabIs("hidden");
    await settle();
    expect(api.opens).toHaveLength(1);
    tabIs("visible");
    await settle();
    expect(api.opens).toEqual([api.opens[0], api.opens[0]]);
  });

  it("a refusal's words come back in the box when a later read opens the room again", async () => {
    open(closure());
    api.words = REFUSED;
    type(DRAFT);
    await submit();
    expect(composer()).toEqual([]);
    tabIs("visible");
    await answer(wire());
    expect(composer()).toHaveLength(1);
    expect(textarea().props.value).toBe(DRAFT);
  });

  it("A READ SENT BEFORE A REFUSAL and answered after it does not open the room again", async () => {
    open(closure());
    tabIs("visible");
    expect(api.calls).toEqual(["J3"]);
    api.words = REFUSED;
    type(DRAFT);
    await submit();
    await answer(wire());
    expect(composer()).toEqual([]);
    expect(notices()).toEqual([`closed p ${CLOSED_NOTICE}`]);
    // CONTROL: a read sent after the refusal is believed.
    tabIs("visible");
    await answer(wire());
    expect(composer()).toHaveLength(1);
  });

  it("an account deleted while the visitor looked away: named and said on the return", async () => {
    open(closure());
    tabIs("visible");
    await answer(wire({ gone: true }));
    expect(header()).toBe(GONE_NAME);
    expect(notices()).toEqual([`gone p ${GONE_NOTICE}`]);
  });

  it("the room left, nothing more is read, and the bar's clock is let go", async () => {
    vi.useFakeTimers();
    open(closure());
    api.words = REFUSED;
    type(DRAFT);
    await submit();
    const before = hooks.states.slice();
    leave();
    tabIs("visible");
    expect(api.calls).toEqual([`J5 «${DRAFT}»`]);
    await vi.advanceTimersByTimeAsync(NOT_SENT_MS);
    expect(hooks.states).toEqual(before);
  });
});

describe("the words are the app's, read from its Dart", () => {
  const repo = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", p), "utf8");
  const room = repo("mobile-app/lib/ui/pages/chat_room_page.dart");
  const store = repo("mobile-app/lib/data/api/chat_store.dart");
  const strip = repo("mobile-app/lib/ui/widgets/chat/deal_strip.dart");
  /** The pairs whose site word is NOT the Dart constant's, word for word. */
  const missing = (pairs: Array<[string, string, string]>) =>
    pairs.filter(([src, name, word]) => !src.includes(`static const String ${name} = '${word}';`)).map(([, name]) => name);
  const PAIRS: Array<[string, string, string]> = [
    [room, "closedNotice", CLOSED_NOTICE], [room, "closedProjectNotice", CLOSED_PROJECT_NOTICE],
    [room, "closedLine", CLOSED_LINE], [room, "closedProjectLine", CLOSED_PROJECT_LINE],
    [room, "agreedLine", AGREED_LINE], [room, "agreedProjectLine", AGREED_PROJECT_LINE],
    [room, "notSent", NOT_SENT], [room, "copyUnsent", COPY_UNSENT],
    [room, "goneNotice", GONE_NOTICE], [store, "gone", GONE_NAME], [store, "someone", roomName("", false)],
  ];

  it("each of the room's lines, word for word", () => {
    expect(missing(PAIRS)).toEqual([]);
  });

  it("CONTROL: a wrong word is found missing — one letter off, the project's in the advert's place, a name the Dart has not", () => {
    expect(missing([[room, "closedNotice", CLOSED_NOTICE.replace("أُغلق", "اغلق")]])).toEqual(["closedNotice"]);
    expect(missing([[room, "closedNotice", CLOSED_PROJECT_NOTICE], [room, "agreedLine", AGREED_PROJECT_LINE]])).toEqual(["closedNotice", "agreedLine"]);
    expect(missing([[room, "closedNoticeX", CLOSED_NOTICE]])).toEqual(["closedNoticeX"]);
  });

  it("the bar is «notSent: notice» for six seconds, and the agreed line the confirmed deal's green", () => {
    expect(room).toContain("content: Text('$notSent: $_closedNotice'),");
    const bar = room.slice(room.indexOf("void _sayNotSent("), room.indexOf("void _sayNotSent(") + 600);
    expect(bar).toContain("duration: const Duration(seconds: 6),");
    expect(bar).toContain("action: text.isEmpty");
    expect(NOT_SENT_MS).toBe(6 * 1000);
    expect(strip).toContain("const Color _confirmedInk = Color(0xFF2F8F5B);");
    expect(strip).toContain("final Color ink = agreed ? _confirmedInk : AppTheme.textSecondary;");
  });

  it("the conflict's own sentence is the app's, by J5's reason", () => {
    expect(SIGN_IN_CONFLICTS.advert_closed).toBe("أُغلقت هذه المحادثة، ولا يمكن إرسال رسائل فيها");
    const dart = repo("mobile-app/lib/data/api/api_messages.dart");
    expect(dart).toContain(`'advert_closed': '${SIGN_IN_CONFLICTS.advert_closed}',`);
    const routes = repo("backend/api/src/chat-routes.ts");
    expect(routes).toContain("case 'advert_closed': return fail(reply, 409, 'conflict', { reason: 'advert_closed' });");
  });
});

describe("the room: the deal in its top card (deal_strip.dart)", () => {
  const confirmed = { id: "d1", kind: "property", propertyId: "p1", propertyTitle: "فيلا", state: "confirmed", mine: "taker", canRate: true, review: null };
  const card = () => all(draw(), named("ChatAboutBand"))[0];
  const bandsDrawn = () => {
    const deal = card()?.props.deal as { props: { bands: { kind: string }[] } } | null;
    return deal ? deal.props.bands.map((b) => b.kind) : [];
  };
  beforeEach(() => {
    dealApi.answer = { deal: confirmed, candidates: [] };
    dealApi.reads = 0;
  });

  it("read on opening: a confirmed deal is a row of the card, and the agreed line it says already is not drawn over it", async () => {
    open(closure({ closedAs: "agreed" }));
    await settle();
    expect(dealApi.reads).toBe(1);
    expect(bandsDrawn()).toEqual(["confirmed"]);
    expect(line()).toBeUndefined();
  });

  it("CONTROL: with no deal read, the agreed line is drawn, in the card, and no deal row", async () => {
    dealApi.answer = { deal: null, candidates: [] };
    open(closure({ closedAs: "agreed" }));
    await settle();
    expect(bandsDrawn()).toEqual([]);
    expect(textOf(line())).toBe(AGREED_LINE);
    expect(all(card(), (e) => e.type === "p" && e.props["data-closed-line"] !== undefined)).toHaveLength(1);
  });

  it("a read-only chat offers no deal and keeps its closed line; a gone account is offered none", async () => {
    open(closure({ closedAs: "readOnly" }));
    await settle();
    expect(bandsDrawn()).toEqual([]);
    expect(textOf(line())).toBe(CLOSED_LINE);
    leave();
    hooks.states = []; hooks.refs = []; hooks.effects = []; hooks.queued = [];
    open(closure({ gone: true }));
    await settle();
    expect(dealApi.reads).toBe(2);
    expect(bandsDrawn()).toEqual([]);
  });

  it("the tab shown again reads the deal again, with the thread", async () => {
    open(closure());
    await settle();
    tabIs("hidden");
    tabIs("visible");
    await settle();
    expect(dealApi.reads).toBe(2);
  });
});

describe("the room: the hire's card of the accepted offer's milestones (0503, the app's OfferMilestonesCard)", () => {
  const OFFER = { hiredOn: "2026-12-10", milestones: [{
    id: "m-1", title: "التبليط", amount: 12000, startsOn: "2026-12-01", endsOn: "2026-12-20", state: "active", offeredEndsOn: null,
  }] };
  const said = (mine: boolean): RoomMessage => ({
    id: "0199b001-0000-7000-8000-000000000003", mine, text: "أُضيفت مراحل العرض إلى المحادثة", imageUrl: null,
    sentAt: "2026-12-10T09:00:00.000Z",
    offerMilestones: { hiredOn: "2026-12-10", milestones: [{ ...OFFER.milestones[0], state: "active" as const }] },
  });
  it.each([true, false])("drawn as its card on its sender's side (mine: %s), opening this chat's milestones, never as its sentence; the others stay messages", (mine) => {
    {
      const tree = open(closure({ project: true }), [...SAID, said(mine)]);
      const [card] = all(tree, named("OfferMilestonesCard"));
      expect(card.props).toMatchObject({ chatId: T, messageId: said(mine).id, card: said(mine).offerMilestones, mine, today: expect.any(String) });
      const row = all(tree, (e) => e.type === "li" && all(e.props.children, named("OfferMilestonesCard")).length > 0)[0];
      expect(String(row.props.className)).toContain(mine ? "justify-start" : "justify-end");
      expect(textOf(tree)).not.toContain("أُضيفت مراحل العرض إلى المحادثة");
      expect(textOf(tree)).toContain(SAID[0].text);
    }
  });
});
