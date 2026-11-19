// منصة مقاولون — a picked chat photo waits in the box until «إرسال», as the app's room holds it (phone's batch B1,
// item 2; chat_room_page.dart since 9cea9a52, owner 8 Nov). The site's room uploaded and sent a photo the moment it was
// picked. Now nothing goes up at the pick; «إرسال» sends the photo and the words as one message; «إزالة الصورة» takes
// it out; picking again replaces it; a failed send puts both back. ChatRoomApi runs as a function, its state held by
// stand-ins for React's hooks, so a tap is the handler the browser calls.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], refs: [] as Array<{ current: unknown }>, i: 0, r: 0 }));
const api = vi.hoisted(() => ({
  calls: [] as string[],
  shrink: { ok: true, contentType: "image/webp", full: "FULL" } as unknown,
  upload: { ok: true, data: { id: "up-1" } } as unknown,
  send: { ok: true, data: { id: "m-9", sentAt: "2026-11-09T12:00:00Z" } } as unknown,
  words: { ok: true, data: { id: "m-8", sentAt: "2026-11-09T12:00:00Z" } } as unknown,
  gate: null as null | Promise<void>,
}));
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
  useEffect: () => {},
  useMemo: (f: () => unknown) => f(),
}));
vi.mock("next/image", () => ({ default: function Image() { return null; } }));
vi.mock("@/components/ReportOrBlock", () => ({ ReportOrBlock: function ReportOrBlock() { return null; } }));
vi.mock("@/lib/api/auth", () => ({ refresh: async () => ({ ok: false }) }));
vi.mock("@/lib/photoLadder", () => ({
  fullOnlyPhoto: async (f: File) => (api.calls.push(`shrink ${f.name}`), api.shrink),
}));
vi.mock("@/lib/api/uploads", () => ({
  uploadChatPhoto: async () => { api.calls.push("upload"); if (api.gate) await api.gate; return api.upload; },
}));
vi.mock("@/lib/api/chat", () => ({
  chatPhotoPath: (t: string, m: string) => `/api/v1/chats/${t}/messages/${m}/photo`,
  markChatRead: async () => ({ ok: true }),
  olderChatMessages: async () => ({ ok: true, data: { items: [], nextCursor: null } }),
  openChatStream: async () => ({ ok: false }),
  readChat: async () => ({ ok: false }),
  sendChatMessage: async (_t: string, body: string) => (api.calls.push(`words «${body}»`), api.words),
  sendChatPhoto: async (_t: string, id: string, body: string) => (api.calls.push(`photo ${id} «${body}»`), api.send),
}));

import { ChatRoomApi, PHOTO_FAILED } from "@/components/chat/ChatRoomApi";
import { toasts } from "@/components/ui/toastStore";
import { rejectionReason } from "@/lib/moderation/contentFilter";

type El = { type: unknown; props: Record<string, unknown> };
function all(node: unknown, type: unknown, out: El[] = []): El[] {
  if (Array.isArray(node)) { for (const n of node) all(n, type, out); return out; }
  if (!node || typeof node !== "object" || !("props" in node)) return out;
  const el = node as El;
  if (el.type === type) out.push(el);
  all(el.props.children, type, out);
  return out;
}
const words = (el: El) => [el.props.children].flat(3).filter((c) => typeof c === "string").join("").trim();
const settle = async () => { for (let n = 0; n < 8; n++) await new Promise((r) => setTimeout(r, 0)); };

const T = "01a16801-2c3d-7e4f-8a9b-0c1d2e3f4a77";
const taken: unknown[] = [];
const draw = () => {
  hooks.i = 0; hooks.r = 0;
  const tree = ChatRoomApi({
    chatId: T, otherId: "acc-b", otherName: "مؤسسة البناء", initial: [], initialUnread: 0, hasOlder: false,
    closure: { closedAs: "", project: false, gone: false },
  }) as unknown;
  // The room's LiveRoom is made in an effect; a stand-in takes what the room lays in.
  hooks.refs[0].current ??= { take: (m: unknown[]) => taken.push(...m), end: (s: string) => taken.push(`ended ${s}`) };
  return tree;
};
const file = (name: string) => ({ name, type: "image/jpeg", size: 1000 }) as unknown as File;
const picker = () => all(draw(), "input").find((x) => x.props.type === "file")!;
const pick = (f: File) => { const target = { files: [f], value: "C:\\fakepath\\x" }; (picker().props.onChange as (e: unknown) => void)({ target }); return target; };
const type = (s: string) => (all(draw(), "textarea")[0].props.onChange as (e: unknown) => void)({ target: { value: s } });
const sendButton = () => all(draw(), "button").find((x) => x.props.type === "submit")!;
const removeButton = () => all(draw(), "button").find((x) => x.props["aria-label"] === "إزالة الصورة");
const waiting = () => all(draw(), "img").find((x) => x.props.alt === "الصورة المرفقة");
const submit = async () => { (all(draw(), "form")[0].props.onSubmit as (e: unknown) => void)({ preventDefault() {} }); await settle(); };
const box = () => all(draw(), "textarea")[0].props.value;
const alertSaid = () => all(draw(), "p").filter((x) => x.props.role === "alert").map(words).join(" | ");
/** What the room said in the site's toast (the app's `_say`: a SnackBar for a failed send), and how. */
const toldInToast = () => toasts.snapshot().map((t) => ({ message: t.message, tone: t.tone, duration: t.duration }));

beforeEach(() => {
  for (const t of toasts.snapshot()) toasts.dismiss(t.id);
  hooks.states = []; hooks.refs = []; api.calls = []; taken.length = 0; api.gate = null;
  api.shrink = { ok: true, contentType: "image/webp", full: "FULL" };
  api.upload = { ok: true, data: { id: "up-1" } };
  api.send = { ok: true, data: { id: "m-9", sentAt: "2026-11-09T12:00:00Z" } };
  vi.spyOn(URL, "createObjectURL").mockImplementation((f) => `blob:${(f as File).name}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("a picked photo waits in the box until «إرسال»", () => {
  it("THE PICK SENDS NOTHING: the photo waits above the words with «إزالة الصورة», and «إرسال» is open with no words", async () => {
    const target = pick(file("a.jpg"));
    await settle();
    expect(api.calls).toEqual([]);
    expect(waiting()?.props.src).toBe("blob:a.jpg");
    expect(removeButton()?.props.title).toBe("إزالة الصورة");
    expect(sendButton().props.disabled).toBe(false);
    expect(target.value).toBe("");
  });

  it("«إرسال» uploads it and sends it with the words as one message; the box is empty after", async () => {
    pick(file("a.jpg"));
    type("  هذه صورة الموقع  ");
    await submit();
    expect(api.calls).toEqual(["shrink a.jpg", "upload", "photo up-1 «هذه صورة الموقع»"]);
    expect(taken).toEqual([{ id: "m-9", mine: true, text: "هذه صورة الموقع", imageUrl: `/api/v1/chats/${T}/messages/m-9/photo`, sentAt: "2026-11-09T12:00:00Z" }]);
    expect(waiting()).toBeUndefined();
    expect(box()).toBe("");
    expect(sendButton().props.disabled).toBe(true);
  });

  it("a photo alone goes with no words", async () => {
    pick(file("a.jpg"));
    await submit();
    expect(api.calls).toEqual(["shrink a.jpg", "upload", "photo up-1 «»"]);
  });

  it("«إزالة الصورة» takes it out of the box, and nothing is sent", async () => {
    pick(file("a.jpg"));
    (removeButton()!.props.onClick as () => void)();
    expect(waiting()).toBeUndefined();
    expect(sendButton().props.disabled).toBe(true);
    await submit();
    expect(api.calls).toEqual([]);
  });

  it("picking again replaces the one waiting", async () => {
    pick(file("a.jpg"));
    pick(file("b.jpg"));
    expect(all(draw(), "img").filter((x) => x.props.alt === "الصورة المرفقة").map((x) => x.props.src)).toEqual(["blob:b.jpg"]);
    await submit();
    expect(api.calls).toEqual(["shrink b.jpg", "upload", "photo up-1 «»"]);
  });

  it("A FAILED SEND puts the photograph and the words back in the box, and says why", async () => {
    api.upload = { ok: false, status: 0, error: { code: "network" } };
    pick(file("a.jpg"));
    type("صورة");
    await submit();
    expect(waiting()?.props.src).toBe("blob:a.jpg");
    expect(box()).toBe("صورة");
    // Said in the toast, as the app's SnackBar, for its four seconds; nothing stays drawn under the conversation.
    expect(toldInToast()).toHaveLength(1);
    expect(toldInToast()[0]).toMatchObject({ tone: "error", duration: 4000 });
    expect(toldInToast()[0].message).not.toBe("");
    expect(alertSaid()).toBe("");
    expect(taken).toEqual([]);
    api.send = { ok: false, error: { code: "conflict", reason: "unknown_photo" } };
    api.upload = { ok: true, data: { id: "up-2" } };
    await submit();
    expect(toldInToast().at(-1)).toEqual({ message: PHOTO_FAILED, tone: "error", duration: 4000 });
    expect(alertSaid()).toBe("");
    expect(waiting()?.props.src).toBe("blob:a.jpg");
    expect(box()).toBe("صورة");
  });

  it("J5's «already used» is a send that landed: nothing comes back into the box, and the stream brings the message", async () => {
    api.send = { ok: false, error: { code: "conflict", reason: "already_used" } };
    pick(file("a.jpg"));
    type("صورة");
    await submit();
    expect(waiting()).toBeUndefined();
    expect(box()).toBe("");
    expect(alertSaid()).toBe("");
    expect(toldInToast()).toEqual([]);
  });

  it("words typed while the photograph goes up are kept, sent or not (REVIEW-CP, finding 4)", async () => {
    let open!: () => void;
    api.gate = new Promise<void>((r) => { open = r; });
    api.upload = { ok: false, status: 0, error: { code: "network" } };
    pick(file("a.jpg"));
    type("الأولى");
    (all(draw(), "form")[0].props.onSubmit as (e: unknown) => void)({ preventDefault() {} });
    await settle();
    // Out of the box at once; «إرسال» shows the upload and the picker waits.
    expect(box()).toBe("");
    expect(waiting()).toBeUndefined();
    expect(sendButton().props["aria-busy"]).toBe(true);
    expect(picker().props.disabled).toBe(true);
    type("الثانية");
    open();
    await settle();
    expect(box()).toBe("الثانية");
    expect(waiting()?.props.src).toBe("blob:a.jpg");
  });

  it("words alone go as before, and come back when refused", async () => {
    type("مرحبا");
    await submit();
    expect(api.calls).toEqual(["words «مرحبا»"]);
    expect(box()).toBe("");
    api.words = { ok: false, error: { code: "rate_limited" } };
    type("مرة أخرى");
    await submit();
    expect(box()).toBe("مرة أخرى");
    api.words = { ok: true, data: { id: "m-8", sentAt: "2026-11-09T12:00:00Z" } };
  });

  it("the words' filter runs before anything goes up", async () => {
    pick(file("a.jpg"));
    type("this is shit");
    await submit();
    expect(api.calls).toEqual([]);
    expect(waiting()?.props.src).toBe("blob:a.jpg");
    expect(toldInToast()).toEqual([{ message: rejectionReason("this is shit"), tone: "error", duration: 4000 }]);
    expect(alertSaid()).toBe("");
  });
});

describe("the room's words are the app's", () => {
  const dart = readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib/ui/pages/chat_room_page.dart"), "utf8");

  it("a failed action is the app's `_say`: one SnackBar of the cubit's error, nothing kept drawn (so the site's toast, 4 s)", () => {
    const say = dart.slice(dart.indexOf("void _say(BuildContext context, ChatStates state) {"), dart.indexOf("bool _isMine(ChatStates state)"));
    expect(say).toContain("final String? error = (state as ChatRoomState).error;");
    expect(say).toContain("ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error)));");
    expect(say).not.toContain("duration:");
  });

  it("«إرفاق صورة» and «إزالة الصورة», as the app's tooltips", () => {
    const tree = draw();
    const attach = all(tree, "label").find((x) => all(x, "input").some((i) => i.props.type === "file"))!;
    expect(attach.props.title).toBe("إرفاق صورة");
    expect(dart).toContain("tooltip: 'إرفاق صورة',");
    expect(dart).toContain("tooltip: 'إزالة الصورة',");
  });

  it("the box's hint and the empty room, word for word; a room ended empty says only why", () => {
    expect(all(draw(), "textarea")[0].props.placeholder).toBe("اكتب رسالتك");
    expect(dart).toContain("hintText: 'اكتب رسالتك',");
    const empty = all(draw(), "p").map(words);
    expect(empty).toContain("ابدأ المحادثة برسالة");
    expect(empty).toContain("اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.");
    expect(dart).toContain("title: 'ابدأ المحادثة برسالة',");
    expect(dart).toContain("message: 'اكتب رسالتك في الأسفل — سيصل إشعار للطرف الآخر فوراً.',");
    // Ended with nothing to show: the reason alone.
    hooks.states[0] = { messages: [], notice: "انتهت المحادثة", ended: true };
    const closed = all(draw(), "p").map(words);
    expect(closed).not.toContain("ابدأ المحادثة برسالة");
    expect(closed).toContain("انتهت المحادثة");
  });
});
