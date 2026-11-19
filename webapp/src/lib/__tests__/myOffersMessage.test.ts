// منصة مقاولون — «مراسلة العميل» on «عروضي»'s cards of work won, and «فتح المحادثة» on «عرضي على هذا المشروع» (one
// component, MessageCustomer): the project's conversation opened BY THE HIRE (J2 by hire, POST /requests/:id/chat), as
// the app's ChatApi.open sends it for `ChatParty(hiredOnRequestId: …)`, and what its answer does, as ChatApi.open and
// ChatCubit.openFailure decide. The button runs as a function, its state held by stand-ins for React's hooks, so a tap is
// the handler the browser calls. Every word expected is written out, and the app's is read from the Dart.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], i: 0, pushed: [] as string[] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const k = hooks.i++;
    if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
  },
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: (to: string) => { hooks.pushed.push(to); }, refresh: () => {} }),
}));

const ROOT = join(__dirname, "..", "..", "..", "..");
const dart = (p: string) => readFileSync(join(ROOT, "mobile-app/lib", p), "utf8");
const PROJECT = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const THREAD = "01a16802-2c3d-7e4f-8a9b-0c1d2e3f4a5b";
const CUSTOMER = "01a16803-2c3d-7e4f-8a9b-0c1d2e3f4a5b";

type El = { type: unknown; props: Record<string, unknown> };
function find(node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) find(n, pick, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (pick(el)) out.push(el);
  find(el.props.children, pick, out);
  return out;
}
const textOf = (node: unknown): string => {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) return textOf((node as El).props.children);
  return "";
};

/** A stand-in for the API: each request recorded as "METHOD path body", answered by `answer`. */
function api(answer: () => { status: number; body?: unknown } | "no answer") {
  const sent: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    sent.push(`${init?.method ?? "GET"} ${url}${init?.body ? ` ${init.body as string}` : ""}`);
    const a = answer();
    if (a === "no answer") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(a.body ?? {}), { status: a.status, headers: { "Content-Type": "application/json" } });
  }));
  return sent;
}
const settle = async () => { for (let n = 0; n < 6; n++) await new Promise((r) => setTimeout(r, 0)); };

async function button(props: { label?: string } = {}) {
  const { MessageCustomer } = await import("@/components/me/myOffers/MessageCustomer");
  const draw = () => { hooks.i = 0; return MessageCustomer({ requestId: PROJECT, projectSummary: "  دهان واجهة فيلا  ", ...props }); };
  const theButton = () => find(draw(), (e) => typeof e.props.onClick === "function")[0];
  return {
    draw,
    theButton,
    tap: async () => { (theButton().props.onClick as () => void)(); await settle(); },
    said: () => find(draw(), (e) => e.props.role === "alert").map((e) => textOf(e)),
  };
}

beforeEach(() => { hooks.states.length = 0; hooks.i = 0; hooks.pushed.length = 0; vi.stubGlobal("document", { cookie: "mk_in=1" }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("J2 BY HIRE, as the app asks it", () => {
  it("the project is the path's; the body is the project's line, trimmed and cut to 200, and nothing when there is none", async () => {
    const { byHirePath, byHireBody, canOpenByHire } = await import("@/components/me/myOffers/openByHire");
    expect(byHirePath(PROJECT)).toBe(`/requests/${PROJECT}/chat`);
    expect(byHirePath("a/b")).toBe("/requests/a%2Fb/chat");
    expect(byHireBody("  دهان واجهة فيلا  ")).toEqual({ projectSummary: "دهان واجهة فيلا" });
    expect(byHireBody("   ")).toEqual({});
    expect(byHireBody("ب".repeat(250))).toEqual({ projectSummary: "ب".repeat(200) });
    // The app's canOpen by hire: only an id the API names.
    expect([PROJECT, "", "+9665XXXXXXXX", "2026-10-23 09:00:00.000000"].map(canOpenByHire)).toEqual([true, false, false, false]);
    const store = dart("data/api/chat_store.dart");
    for (const rule of ["byHire ? '/requests/${Uri.encodeComponent(other.hiredOnRequestId)}/chat' : '/chats',",
      "if (summary.isNotEmpty) 'projectSummary': summary,", "isApiId(other.hiredOnRequestId);",
      "final String summary = cutText(projectSummary.trim(), maxProjectSummary);"]) expect(store, rule).toContain(rule);
    expect(dart("ui/pages/my_offers_page.dart")).toContain("other: ChatParty(name: '', hiredOnRequestId: offer.projectApiId),");
  });

  it("sent signed, POST /api/v1/requests/:id/chat, and never from a browser that holds no sign-in", async () => {
    const { openChatByHire } = await import("@/components/me/myOffers/openByHire");
    const sent = api(() => ({ status: 200, body: { id: THREAD, created: false, otherId: CUSTOMER } }));
    const r = await openChatByHire(PROJECT, " ترميم ");
    expect(sent).toEqual([`POST /api/v1/requests/${PROJECT}/chat {"projectSummary":"ترميم"}`]);
    expect(r).toEqual({ ok: true, status: 200, data: { id: THREAD, created: false, otherId: CUSTOMER } });
    sent.length = 0;
    await openChatByHire(PROJECT, "");
    expect(sent).toEqual([`POST /api/v1/requests/${PROJECT}/chat {}`]);
    vi.stubGlobal("document", { cookie: "" });
    sent.length = 0;
    expect((await openChatByHire(PROJECT, "x")).ok).toBe(false);
    expect(sent).toEqual([]);
  });

  it("what the answer does: the room by the conversation's id; every refusal in the API's sentence; a closed or nameless answer said, never opened", async () => {
    const { openedByHire } = await import("@/components/me/myOffers/openByHire");
    const ok = (data: unknown) => ({ ok: true as const, status: 200, data: data as { id?: unknown; otherId?: unknown } });
    const no = (status: number, code: string) => ({ ok: false as const, status, error: { code } });
    expect(openedByHire(ok({ id: THREAD, created: true, otherId: CUSTOMER }))).toEqual({ go: `/me/chats/${THREAD}` });
    // One 404 for every way of not being hired on it, in the API's sentence (api_messages.dart).
    expect(openedByHire(no(404, "not_found"))).toEqual({ say: "العنصر غير موجود" });
    expect(openedByHire(no(403, "blocked"))).toEqual({ say: "لا يمكن التواصل مع هذا الحساب" });
    expect(openedByHire(no(0, "network"))).toEqual({ say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    // A conversation a block has closed (null, not absent), an answer with no conversation or nobody the API names.
    expect(openedByHire(ok({ id: THREAD, created: false, otherId: null }))).toEqual({ say: "لا يمكن التواصل مع هذا الحساب" });
    expect(openedByHire(ok({ id: "", otherId: CUSTOMER }))).toEqual({ say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    expect(openedByHire(ok({ id: THREAD }))).toEqual({ say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    expect(openedByHire(ok({ id: THREAD, otherId: "+9665XXXXXXXX" }))).toEqual({ say: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" });
    const store = dart("data/api/chat_store.dart");
    expect(store).toContain("if (json.containsKey('otherId') && json['otherId'] == null) throw const ApiException(403, 'blocked');");
    expect(store).toContain("if (!isApiId(otherId)) throw const ApiException(0, 'network');");
  });
});

describe("the button", () => {
  it("says the card's word, «مراسلة العميل», or the word it is given; nothing said under it yet", async () => {
    const b = await button();
    expect(textOf(b.theButton())).toBe("مراسلة العميل");
    expect(b.said()).toEqual([]);
    expect(dart("ui/pages/my_offers_page.dart")).toContain("'مراسلة العميل',");
    const page = await button({ label: "فتح المحادثة" });
    expect(textOf(page.theButton())).toBe("فتح المحادثة");
  });

  it("a tap asks J2 by hire once, with the project's line, and goes to the room; a tap while it works asks nothing", async () => {
    const sent = api(() => ({ status: 200, body: { id: THREAD, created: false, otherId: CUSTOMER } }));
    const b = await button();
    const tap = b.theButton().props.onClick as () => void;
    tap();
    // Still working: the same button's handler, pressed again, sends nothing more.
    expect(b.theButton().props["data-phase"]).toBe("opening");
    expect(b.theButton().props.disabled).toBe(true);
    (b.theButton().props.onClick as () => void)();
    await settle();
    expect(sent).toEqual([`POST /api/v1/requests/${PROJECT}/chat {"projectSummary":"دهان واجهة فيلا"}`]);
    expect(hooks.pushed).toEqual([`/me/chats/${THREAD}`]);
    expect(b.theButton().props["data-phase"]).toBe("opened");
  });

  it("refused: the API's sentence under it, no room, and the button free again; a failure the door did not name is the app's own line", async () => {
    api(() => ({ status: 404, body: { error: { code: "not_found" } } }));
    const b = await button();
    await b.tap();
    expect(hooks.pushed).toEqual([]);
    expect(b.said()).toEqual(["العنصر غير موجود"]);
    expect([b.theButton().props["data-phase"], b.theButton().props.disabled]).toEqual(["idle", false]);
    // A closed conversation is said as the block it is.
    hooks.states.length = 0;
    api(() => ({ status: 200, body: { id: THREAD, created: false, otherId: null } }));
    const closed = await button();
    await closed.tap();
    expect([hooks.pushed, closed.said()]).toEqual([[], ["لا يمكن التواصل مع هذا الحساب"]]);
    // Thrown where the door answers none: ChatCubit.openFailure's own line.
    hooks.states.length = 0;
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("boom"); }));
    vi.doMock("@/lib/api/client", async (original) => ({ ...(await original<object>()), apiRequest: async () => { throw new Error("boom"); } }));
    vi.resetModules();
    const thrown = await button();
    await thrown.tap();
    vi.doUnmock("@/lib/api/client");
    vi.resetModules();
    expect(thrown.said()).toEqual(["تعذر فتح المحادثة، حاول مرة أخرى"]);
    expect(dart("logic/chat_cubit/chat_cubit.dart")).toContain("error is ApiException ? apiMessage(error) : 'تعذر فتح المحادثة، حاول مرة أخرى';");
  });
});
