// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// EVERY GUEST SAVE DOOR, DRAWN WITH REAL REACT AND PRESSED AS THE BROWSER PRESSES IT (the Opus review of batch G, B1). Each guest door
// handed its injectable `say` straight to the button as `onClick`, so the browser called `saySignInToUse(mouseEvent)`, whose first
// parameter is the sayer: «say is not a function», the handler ended, and the guest was told nothing at all, on EVERY door. The suite was
// green because every test called `onPress()` with no argument. Here each door is drawn into a DOM by react-dom/client and pressed
// through React's root listener (an event is passed, as in a browser), and what the press did is read off the world: the toasts said,
// every request made, and every touch of localStorage and of sessionStorage. A guest's press must say «سجل الدخول لاستخدام حسابك» once,
// as the app's alert toast (error tone, four seconds), throw nothing, send nothing and touch no storage; and nothing at all happens on
// first paint. A signed-in stranger's press is the control that shows the harness sees a request.
import { afterEach, describe, expect, it, vi } from "vitest";
import { elements, fakeDocument, press, type FakeNode } from "./fakeDom";

const S = vi.hoisted(() => ({
  calls: [] as string[],
  touches: [] as string[],
  errors: [] as string[],
  motionProps: new Set(["initial", "animate", "exit", "transition", "whileTap", "whileHover", "whileInView", "whileFocus", "layout", "layoutId",
    "variants", "viewport", "onAnimationComplete", "custom", "drag", "dragConstraints", "onViewportEnter"]),
}));
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const OTHER = "01890a5d-ac96-774b-bcce-b302099e0002";
const SENTENCE = "سجل الدخول لاستخدام حسابك";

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

/** The API as a signed-in STRANGER sees it (the control); nobody (401 on every `/me`) for a guest. */
function answer(path: string, guest: boolean): [number, unknown] {
  const p = path.replace(/^\/api\/v1/, "");
  if (guest && p.startsWith("/me")) return [401, { error: { code: "unauthenticated" } }];
  if (p === "/me") return [200, { id: "acct-stranger", role: "contractor" }];
  if (p.startsWith("/me/saved/")) return [p.split("/").length > 4 ? 204 : 200, { ids: [] }];
  return [200, {}];
}

/** A storage that records every touch, by name and key. */
function trap(name: string): Storage {
  const data = new Map<string, string>();
  return {
    get length() { S.touches.push(`${name}.length`); return data.size; },
    clear: () => { S.touches.push(`${name}.clear()`); data.clear(); },
    getItem: (k: string) => { S.touches.push(`${name}.getItem(${k})`); return data.get(k) ?? null; },
    key: (i: number) => { S.touches.push(`${name}.key(${i})`); return [...data.keys()][i] ?? null; },
    removeItem: (k: string) => { S.touches.push(`${name}.removeItem(${k})`); data.delete(k); },
    setItem: (k: string, v: string) => { S.touches.push(`${name}.setItem(${k})`); data.set(k, v); },
  } as Storage;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (unmount) await unmount();
  unmount = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A browser for `who`: a document with (or without) the API's sign-in mark, trapped storages, a counting `fetch`, and the error React reports. */
function browser(who: "guest" | "stranger") {
  vi.resetModules();
  S.calls = [];
  S.touches = [];
  S.errors = [];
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
  doc.cookie = who === "guest" ? "" : "mk_in=1";
  doc.body = doc.createElement("body");
  doc.visibilityState = "visible";
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("localStorage", trap("local"));
  vi.stubGlobal("sessionStorage", trap("session"));
  // What React reports when a handler throws (reportGlobalError dispatches an ErrorEvent on window): kept, so a press that throws is SEEN.
  vi.stubGlobal("dispatchEvent", (e: { error?: unknown; message?: string }) => { S.errors.push(String((e.error as Error)?.message ?? e.message)); return false; });
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async (input: unknown, init?: { method?: string }) => {
    S.calls.push(`${init?.method ?? "GET"} ${String(input).replace(/^\/api\/v1/, "")}`);
    const [status, body] = answer(String(input), who === "guest");
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return doc;
}

type Door = { name: string; room: boolean; element: () => Promise<unknown> };
/** Every guest door of the site, as the pages compose them. */
const DOORS: Door[] = [
  { name: "the heart on a contractor's card", room: false, element: async () => (await mk()).createElement((await import("@/components/contractors/ContractorHeart")).ContractorHeart, { id: ID }) },
  { name: "the heart on a contractor's page (SaveToggle kind saved)", room: true, element: async () => (await mk()).createElement((await import("@/components/SaveToggle")).SaveToggle, { kind: "saved", itemId: ID }) },
  { name: "the heart on a property (SaveToggle savedProperties)", room: true, element: async () => (await mk()).createElement((await import("@/components/SaveToggle")).SaveToggle, { kind: "savedProperties", itemId: ID }) },
  { name: "the heart on a listing (SaveToggle savedGoods)", room: true, element: async () => (await mk()).createElement((await import("@/components/SaveToggle")).SaveToggle, { kind: "savedGoods", itemId: ID }) },
  { name: "the bookmark on a project's page (SaveToggle savedRequests)", room: true, element: async () => (await mk()).createElement((await import("@/components/SaveToggle")).SaveToggle, { kind: "savedRequests", itemId: OTHER }) },
  { name: "the bookmark on a project's card (CardSaveButton)", room: false, element: async () => (await mk()).createElement((await import("@/components/requests/CardSaveButton")).CardSaveButton, { projectId: ID }) },
  { name: "«احفظ في دفتر أفكار» (SaveToIdeabook)", room: false, element: async () => (await mk()).createElement((await import("@/components/SaveToIdeabook")).SaveToIdeabook, { photo: { from: "api", draft: { id: ID, url: "https://example.invalid/p.jpg", caption: "", projectId: null } } as never }) },
];
const mk = async () => import("react");

const isDoor = (n: FakeNode) =>
  n.nodeName === "BUTTON" && (!!n.attrs["aria-label"] || n.textContent.includes("احفظ في دفتر أفكار") || n.textContent.startsWith("محفوظ في"));

/** Draws the door for `who` into a real React root, lets it settle, and returns what was on the page and the container. */
async function drawn(door: Door, who: "guest" | "stranger") {
  const doc = browser(who);
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const container = doc.createElement("div") as unknown as FakeNode;
  const root = createRoot(container as unknown as Element);
  await React.act(async () => { root.render((await door.element()) as never); });
  // Until the door is on the page (a cold lazy half can take a while to load), then a moment more for any late read to start.
  for (const t0 = Date.now(); Date.now() - t0 < 5000 && !elements(container).some(isDoor);) await React.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  for (let i = 0; i < 12; i++) await React.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  unmount = async () => { await React.act(async () => root.unmount()); };
  return { React, container, doors: elements(container).filter(isDoor), first: { calls: [...S.calls], touches: [...S.touches] } };
}

describe("a guest's press on every save door says the app's sentence, and does nothing else (real React, a real event)", () => {
  for (const door of DOORS) {
    it(door.name, async () => {
      const { React, container, doors, first } = await drawn(door, "guest");
      // First paint: one door, drawn as not saved with the app's tooltip, and no request and no storage touch of any kind.
      expect(doors, "the door is on the page").toHaveLength(1);
      expect(doors[0].attrs["aria-pressed"] ?? "false").toBe("false");
      expect(first, "first paint reads and writes nothing").toEqual({ calls: [], touches: [] });
      // The room the door makes way for (`SaveDoorRoom`): on the doors that sit beside something, one inert room, BEFORE the door, which is marked.
      const all = elements(container);
      const rooms = all.filter((n) => "data-save-room" in n.attrs);
      expect(rooms, "the door's room").toHaveLength(door.room ? 1 : 0);
      if (door.room) {
        expect(all.indexOf(rooms[0]), "the room comes before the door").toBeLessThan(all.indexOf(doors[0]));
        expect(rooms[0].attrs["aria-hidden"]).toBe("true");
        expect("data-save-door" in doors[0].attrs, "the door is marked").toBe(true);
      }
      const { toasts } = await import("@/components/ui/toastStore");
      const before = new Set(toasts.snapshot().map((t) => t.id));
      S.calls = [];
      S.touches = [];
      S.errors = [];
      await React.act(async () => { press(container, doors[0]); });
      for (let i = 0; i < 20; i++) await React.act(async () => { await new Promise((r) => setTimeout(r, 5)); });
      const said = toasts.snapshot().filter((t) => !before.has(t.id));
      expect(S.errors, "the handler threw nothing").toEqual([]);
      expect(said.map((t) => [t.message, t.tone, t.duration]), "the sentence, once, as the app's alert toast").toEqual([[SENTENCE, "error", 4000]]);
      expect(S.calls, "no request").toEqual([]);
      expect(S.touches, "no localStorage or sessionStorage touch").toEqual([]);
      expect(doors[0].attrs["aria-pressed"] ?? "false", "the door stays as it was: not saved").toBe("false");
      // Pressed again: it throws nothing the second time either, and still sends and touches nothing.
      await React.act(async () => { press(container, doors[0]); });
      expect(S.errors).toEqual([]);
      expect(toasts.snapshot().filter((t) => t.message === SENTENCE)).not.toHaveLength(0);
      expect(S.calls).toEqual([]);
      expect(S.touches).toEqual([]);
    });
  }
});

describe("CONTROL: the same harness sees a request, a toast and a throw", () => {
  it("a signed-in stranger's press on the property heart is sent (PUT), the app's word is said, and nothing throws", async () => {
    const { React, container, doors } = await drawn(DOORS[2], "stranger");
    expect(doors).toHaveLength(1);
    // The signed-in door has its room first, as the guest's does: the box does not move when the list has been read.
    const all = elements(container);
    const rooms = all.filter((n) => "data-save-room" in n.attrs);
    expect(rooms).toHaveLength(1);
    expect(all.indexOf(rooms[0])).toBeLessThan(all.indexOf(doors[0]));
    const { toasts } = await import("@/components/ui/toastStore");
    const before = new Set(toasts.snapshot().map((t) => t.id));
    S.calls = [];
    S.errors = [];
    await React.act(async () => { press(container, doors[0]); });
    for (let i = 0; i < 20; i++) await React.act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(S.calls).toEqual([`PUT /me/saved/property/${ID}`]);
    expect(S.errors).toEqual([]);
    expect(toasts.snapshot().filter((t) => !before.has(t.id)).map((t) => [t.message, t.tone])).toEqual([["تمت الإضافة إلى المفضلة", "success"]]);
  });

  it("and a handler that throws is seen: a button whose press calls the sentence's sayer with the event reports «is not a function»", async () => {
    browser("guest");
    const React = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { saySignInToUse } = await import("@/components/save/signInToUse");
    const doc = document as unknown as { createElement: (t: string) => FakeNode };
    const container = doc.createElement("div");
    const root = createRoot(container as unknown as Element);
    // The bug, written out: `onClick={saySignInToUse}` hands the sayer the click event as its first parameter.
    await React.act(async () => { root.render(React.createElement("button", { type: "button", onClick: saySignInToUse as never }, "x")); });
    const button = elements(container).find((n) => n.nodeName === "BUTTON")!;
    await React.act(async () => { press(container, button); });
    expect(S.errors.join(" ")).toMatch(/is not a function/);
    unmount = async () => { await React.act(async () => root.unmount()); };
  });
});
