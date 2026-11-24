// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ROOM GOES WITH THE DOOR WHERE THE DOOR IS GONE FOR GOOD (round 18, batch I; the round 17 review of batch G, R4-L2; round 18's review, L1: the
// API answers 409 `self` for contractors alone, so the door that can meet it is the HEART on a contractor's page, not the property's, the listing's or
// the project's toggle). The gate (`SaveToggle`) puts the door's room (`SaveDoorRoom`) in the server's HTML so nothing beside the door moves when it
// arrives. When the profile turns out to be the visitor's own (the account read says so, or a press is refused with 409 `self`) the heart draws nothing
// for good: it tells the gate (`onNoDoor`), which draws no room, and the box is empty again. The room comes back when the heart leaves the page (a
// sign-out swaps in the guest's heart). Drawn with real React over `fakeDom.ts`, as guestDoorsPress.test.ts draws the guest's doors.
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { elements, fakeDocument, press, type FakeNode } from "./fakeDom";

const S = vi.hoisted(() => ({
  calls: [] as string[],
  put: { status: 204, body: undefined as unknown },
  me: "acct-stranger",
  motionProps: new Set(["initial", "animate", "exit", "transition", "whileTap", "whileHover", "whileInView", "whileFocus", "layout", "layoutId",
    "variants", "viewport", "onAnimationComplete", "custom", "drag", "dragConstraints", "onViewportEnter"]),
}));
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const SELF = { error: { code: "conflict", reason: "self" } };

vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
vi.mock("next/dynamic", async () => ({ default: (await import("next/dist/shared/lib/app-dynamic")).default }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => "/x",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("motion/react", async (orig) => {
  const { createElement, forwardRef } = await import("react");
  const made = new Map<string, unknown>();
  const strip = (p: Record<string, unknown>) => Object.fromEntries(Object.entries(p).filter(([k]) => !S.motionProps.has(k)));
  const motion = new Proxy({}, {
    get: (_t, tag: string) => {
      if (!made.has(tag)) made.set(tag, forwardRef((props: Record<string, unknown>, ref) => createElement(tag, { ...strip(props), ref })));
      return made.get(tag);
    },
  });
  const pass = ({ children }: { children?: unknown }) => children;
  return { ...(await orig<object>()), motion, m: motion, AnimatePresence: pass, MotionConfig: pass, useReducedMotion: () => true };
});

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (unmount) await unmount();
  unmount = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A signed-in browser: the API's sign-in mark, a list that holds nothing, and a save that answers `S.put`. */
function browser() {
  vi.resetModules();
  S.calls = [];
  S.put = { status: 204, body: undefined };
  S.me = "acct-stranger";
  const doc = fakeDocument() as ReturnType<typeof fakeDocument> & { cookie: string; visibilityState: string; body: unknown };
  const make = doc.createElement;
  doc.createElement = (tag: string) => {
    const n = make(tag) as unknown as FakeNode & { style: Record<string, unknown> };
    n.style.setProperty = (k: string, v: unknown) => { n.style[k] = v; };
    n.style.removeProperty = (k: string) => { delete n.style[k]; };
    const any = n as unknown as Record<string, unknown>;
    any.querySelector = () => null;
    any.querySelectorAll = () => [];
    any.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 });
    any.focus = () => {};
    Object.defineProperty(n, "innerHTML", {
      configurable: true,
      set(v: string) { if (String(v).startsWith("<script")) n.appendChild(make("script") as never); },
      get() { return ""; },
    });
    return n as never;
  };
  doc.cookie = "mk_in=1";
  doc.body = doc.createElement("body");
  doc.visibilityState = "visible";
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("dispatchEvent", () => false);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async (input: unknown, init?: { method?: string }) => {
    const path = String(input).replace(/^\/api\/v1/, "");
    const method = init?.method ?? "GET";
    S.calls.push(`${method} ${path}`);
    const answer = (status: number, body?: unknown) => new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { "content-type": "application/json" } });
    if (path === "/me") return answer(200, { id: S.me, role: "contractor" });
    if (method === "GET" && path.startsWith("/me/saved/")) return answer(200, { ids: [] });
    if (method === "PUT") return answer(S.put.status, S.put.body);
    return answer(204);
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return doc;
}

const isDoor = (n: FakeNode) => n.nodeName === "BUTTON" && !!n.attrs["aria-label"];
const rooms = (c: FakeNode) => elements(c).filter((n) => "data-save-room" in n.attrs);

async function drawn(kind: string, me = "acct-stranger", waitForDoor = true) {
  const doc = browser();
  S.me = me;
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { SaveToggle } = await import("@/components/SaveToggle");
  const container = doc.createElement("div") as unknown as FakeNode;
  const root = createRoot(container as unknown as Element);
  await React.act(async () => { root.render(React.createElement(SaveToggle, { kind: kind as never, itemId: ID })); });
  if (waitForDoor) for (const t0 = Date.now(); Date.now() - t0 < 5000 && !elements(container).some(isDoor);) await React.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  for (let i = 0; i < 8; i++) await React.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  unmount = async () => { await React.act(async () => root.unmount()); };
  const settle = async () => { for (let i = 0; i < 20; i++) await React.act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  return { React, container, settle };
}

describe("the heart on a contractor's page takes its room with it where the profile is the visitor's own", () => {
  it("a press refused with the API's own 409 `self` (the CHECK on saved_contractors): no heart, no room, nothing said, and the box is empty again", async () => {
    const { React, container, settle } = await drawn("saved");
    expect(elements(container).filter(isDoor), "the heart is drawn once the list is read").toHaveLength(1);
    expect(rooms(container), "and its room is before it").toHaveLength(1);
    const { toasts } = await import("@/components/ui/toastStore");
    const before = new Set(toasts.snapshot().map((t) => t.id));
    S.put = { status: 409, body: SELF };
    await React.act(async () => { press(container, elements(container).find(isDoor)!); });
    await settle();
    expect(S.calls.filter((c) => c.startsWith("PUT ")), "the press was sent, to the contractor's list").toEqual([`PUT /me/saved/contractor/${ID}`]);
    expect(elements(container).filter(isDoor), "the heart is gone").toEqual([]);
    expect(rooms(container), "the room went with it").toEqual([]);
    expect(elements(container), "nothing at all is left in the box (`empty:hidden` takes it away)").toHaveLength(1);
    expect(toasts.snapshot().filter((t) => !before.has(t.id)), "nothing is said for one's own profile").toEqual([]);
  });

  it("the account read says the profile is the visitor's own: no heart and no room", async () => {
    const { container } = await drawn("saved", ID, false);
    expect(elements(container).filter(isDoor)).toEqual([]);
    expect(rooms(container)).toEqual([]);
    expect(elements(container)).toHaveLength(1);
  });

  it("CONTROL: a press the list takes keeps the heart and its room, and says the app's word", async () => {
    const { React, container, settle } = await drawn("saved");
    const { toasts } = await import("@/components/ui/toastStore");
    const before = new Set(toasts.snapshot().map((t) => t.id));
    await React.act(async () => { press(container, elements(container).find(isDoor)!); });
    await settle();
    expect(elements(container).filter(isDoor)).toHaveLength(1);
    expect(rooms(container)).toHaveLength(1);
    expect(toasts.snapshot().filter((t) => !before.has(t.id)).map((t) => t.message)).toEqual(["تمت الإضافة إلى المفضلة"]);
  });

  it("CONTROL: a press refused in any other way (a 500) keeps the heart and its room: the heart is not gone", async () => {
    const { React, container, settle } = await drawn("saved");
    S.put = { status: 500, body: { error: { code: "internal" } } };
    await React.act(async () => { press(container, elements(container).find(isDoor)!); });
    await settle();
    expect(elements(container).filter(isDoor)).toHaveLength(1);
    expect(rooms(container)).toHaveLength(1);
  });

  it("the room comes back when the heart leaves the page: a sign-out swaps in the guest's heart, which needs its room", async () => {
    const { React, container, settle } = await drawn("saved");
    S.put = { status: 409, body: SELF };
    await React.act(async () => { press(container, elements(container).find(isDoor)!); });
    await settle();
    expect(rooms(container)).toEqual([]);
    // The sign-in mark goes (a sign-out in this tab): the gate swaps the signed-in heart for the guest's, after its room.
    const { markMayHaveChanged } = await import("@/lib/auth/signedInMark");
    (document as unknown as { cookie: string }).cookie = "";
    await React.act(async () => { markMayHaveChanged(); });
    await settle();
    expect(elements(container).filter(isDoor), "the guest's heart").toHaveLength(1);
    expect(rooms(container), "and its room, back").toHaveLength(1);
  });
});

describe("the property's, the listing's and the project's toggle can never be told «own» (the API answers 409 `self` for contractors alone)", () => {
  it("their half is not given the word, and holds none: nothing of `onNoDoor` is in it", () => {
    const live = readFileSync(join(__dirname, "..", "..", "components", "SaveToggleLive.tsx"), "utf8");
    expect(live).not.toContain("onNoDoor");
    const gate = readFileSync(join(__dirname, "..", "..", "components", "SaveToggle.tsx"), "utf8");
    expect(gate).toContain("return <>{room}<Live {...props} /></>;");
  });
});
