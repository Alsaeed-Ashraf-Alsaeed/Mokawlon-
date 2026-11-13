// منصة مقاولون — «المحادثات» (/me/chats) and one conversation (/me/chats/[id]) on the new backend (W-14b): read in the
// visitor's own transaction through core's J1 and J3, the room handed what J3 answers and nothing more; the Firebase
// build left as it was.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const server = vi.hoisted(() => ({
  mode: "api" as "api" | "firebase", asked: [] as string[], visitor: true,
  tx: [] as Array<{ text: string; values?: unknown[] }>,
  threads: [] as Record<string, unknown>[], messages: [] as Record<string, unknown>[],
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
vi.mock("@/components/me/MeShell", () => ({
  MeShell: function MeShell(p: { children?: unknown }) { return p.children ?? null; },
  Empty: function Empty() { return null; },
}));
vi.mock("@/components/motion/Reveal", () => ({ Reveal: function Reveal(p: { children?: unknown }) { return p.children ?? null; } }));
vi.mock("@/components/nav/AppLink", () => ({ AppLink: function AppLink(p: { children?: unknown }) { return p.children ?? null; } }));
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

/** A chat_threads_open row, the visitor on the low side when `low`. */
function threadRow(n: number, other: { id: string; name: string }, opts: { low?: boolean; unread?: [number, number] } = {}) {
  const low = opts.low ?? true;
  const [mine, theirs] = opts.unread ?? [0, 0];
  const at = `2026-10-${String(30 - (n % 28)).padStart(2, "0")} 09:00:00.123456+00`;
  return {
    id: T(n), party_low: low ? ME : other.id, party_high: low ? other.id : ME,
    project_summary: n === 1 ? "ترميم حمام" : "", request_id: null, last_message_text: `آخر رسالة ${n}`,
    last_message_at: at, last_message_sender: other.id, unread_low: low ? mine : theirs, unread_high: low ? theirs : mine,
    created_at: "2026-10-01 09:00:00+00", name_low: low ? "أنا" : other.name, name_high: low ? other.name : "أنا",
    image_low: "", image_high: "", me: ME, sort_key: at,
  };
}
/** A messages row, newest first as J3's read orders them. */
const messageRow = (n: number, mine: boolean) => ({
  id: M(n), sender_id: mine ? ME : uuid(4, 1), text: `رسالة ${n}`, image_url: null,
  sent_at: `2026-10-31T09:${String(n % 60).padStart(2, "0")}:00Z`, me: ME,
});

beforeEach(() => {
  server.mode = "api"; server.asked.length = 0; server.visitor = true; server.tx.length = 0;
  server.threads = []; server.messages = [];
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
/** The words a tree draws, in order ('' draws nothing). */
const words = (tree: ReactElement[]) =>
  tree.flatMap((e) => [(e.props as { children?: unknown }).children].flat()
    .filter((c) => (typeof c === "string" && c !== "") || typeof c === "number"));

async function inbox(cursor?: string) {
  const { default: ChatsPage } = await import("@/app/me/chats/page");
  return elements(await ChatsPage({ searchParams: Promise.resolve(cursor === undefined ? {} : { cursor }) }));
}
async function chat(id: string) {
  const { default: ChatRoomPage } = await import("@/app/me/chats/[id]/page");
  return elements(await ChatRoomPage({ params: Promise.resolve({ id }) }));
}

describe("the inbox on the new backend: J1, as the visitor", () => {
  it("reads the first fifty in the visitor's transaction, and nothing from Firebase", async () => {
    await inbox();
    expect(server.asked).toEqual(["asVisitor"]);
    expect(server.tx).toHaveLength(1);
    expect(server.tx[0].text).toContain("FROM chat_threads_open t");
    // The limit alone: no cursor and no tab, so nothing else is bound (the call the site makes today, J1 with neither tab).
    expect(server.tx[0].values).toEqual([51]);
  });

  it("draws each conversation by the other party's name — «أحد المستخدمين» for a deleted one — and the visitor's unread", async () => {
    server.threads = [
      threadRow(1, { id: uuid(4, 1), name: "مؤسسة ضحى" }, { unread: [2, 7] }),
      threadRow(2, { id: uuid(4, 2), name: "" }, { low: false, unread: [0, 5] }),
    ];
    const tree = await inbox();
    const drawn = words(tree);
    expect(drawn).toEqual(["مؤسسة ضحى", "ترميم حمام", "آخر رسالة 1", 2, "أحد المستخدمين", "آخر رسالة 2"]);
    expect(named(tree, "AppLink").map((l) => props<{ href: string }>(l).href)).toEqual([`/me/chats/${T(1)}`, `/me/chats/${T(2)}`]);
  });

  it("a fifty-first conversation is the next page, asked by J1's cursor from the fiftieth", async () => {
    server.threads = Array.from({ length: 51 }, (_, i) => threadRow(i + 1, { id: uuid(4, i + 1), name: `مقاول ${i + 1}` }));
    const links = named(await inbox(), "AppLink").map((l) => props<{ href: string }>(l).href);
    expect(links).toHaveLength(51);
    const next = links[50];
    expect(next.startsWith("/me/chats?cursor=")).toBe(true);
    server.tx.length = 0;
    await inbox(decodeURIComponent(next.slice("/me/chats?cursor=".length)));
    expect(server.tx[0].values).toEqual([server.threads[49].sort_key, T(50), 51]);
  });

  it("no next page draws no link to one", async () => {
    server.threads = [threadRow(1, { id: uuid(4, 1), name: "مقاول" })];
    const links = named(await inbox(), "AppLink").map((l) => props<{ href: string }>(l).href);
    expect(links).toEqual([`/me/chats/${T(1)}`]);
  });

  it("a cursor that is not J1's starts again from the first page, asking nothing", async () => {
    await expect(inbox("not-a-cursor")).rejects.toThrow("NEXT_REDIRECT /me/chats");
    expect(server.tx).toEqual([]);
  });

  it("nobody signed in goes to the sign-in page", async () => {
    server.visitor = false;
    await expect(inbox()).rejects.toThrow("NEXT_REDIRECT /login?next=%2Fme%2Fchats");
  });

  it("the Firebase build still reads Firebase", async () => {
    server.mode = "firebase";
    await inbox();
    expect(server.asked).toEqual(["currentPhone", "myThreads (Firebase)"]);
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
