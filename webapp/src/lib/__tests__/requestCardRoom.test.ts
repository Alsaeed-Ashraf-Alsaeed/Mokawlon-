// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE BOARD'S CARD DOES NOT MOVE WHEN ITS BOOKMARK ARRIVES (round 18, batch I, round 2; the lead's real-browser look, F2). The strip under a project card
// made room for the bookmark only once the door was drawn (`group-has-[[data-save]]/req:pe-12`), and the door comes after hydration or the saved list's
// read: so every card of the board shifted its strip list 36 px at once (390 wide: the board grew from 4784 to 4824 px). Round 17's batch G said these
// cards do not move; they did. The room (`pe-12`) is now in the server's HTML from the first frame, wherever the card draws a bookmark (`saveId`, not
// `compact`, the door's own test), as a contractor's card keeps its heart's room (`pe-8`). Held with real React: the strip's classes in the server's
// HTML equal its classes after the door has arrived, for a guest and for a signed-in visitor; a guest's tap still says the sentence and saves nothing.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { elements, fakeDocument, press, type FakeNode } from "./fakeDom";

const S = vi.hoisted(() => ({
  calls: [] as string[],
  touches: [] as string[],
  motionProps: new Set(["initial", "animate", "exit", "transition", "whileTap", "whileHover", "whileInView", "whileFocus", "layout", "layoutId",
    "variants", "viewport", "onAnimationComplete", "custom", "drag", "dragConstraints", "onViewportEnter"]),
}));
const ID = "01890a5d-ac96-774b-bcce-b302099e0001";
const SENTENCE = "سجل الدخول لاستخدام حسابك";

vi.mock("@/lib/auth/builtSignIn", () => ({ builtSignIn: "api" }));
vi.mock("@/components/nav/CardLink", async () => {
  const react = await import("react");
  return { CardLink: ({ href, className, children }: { href: string; className?: string; children?: React.ReactNode }) => react.createElement("a", { href, className }, children) };
});
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => "/x",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("motion/react", async (orig) => {
  const { createElement: h, forwardRef } = await import("react");
  const made = new Map<string, unknown>();
  const strip = (p: Record<string, unknown>) => Object.fromEntries(Object.entries(p).filter(([k]) => !S.motionProps.has(k)));
  const motion = new Proxy({}, {
    get: (_t, tag: string) => {
      if (!made.has(tag)) made.set(tag, forwardRef((props: Record<string, unknown>, ref) => h(tag, { ...strip(props), ref })));
      return made.get(tag);
    },
  });
  const pass = ({ children }: { children?: unknown }) => children;
  return { ...(await orig<object>()), motion, m: motion, AnimatePresence: pass, MotionConfig: pass, useReducedMotion: () => true };
});

const SRC = join(__dirname, "..", "..");
const site = (p: string) => readFileSync(join(SRC, p), "utf8");

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (unmount) await unmount();
  unmount = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A browser for a guest (no sign-in mark, `/me` answers 401) or a signed-in visitor (the mark, an empty saved list). */
function browser(who: "guest" | "member") {
  vi.resetModules();
  S.calls = [];
  S.touches = [];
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
  const trap = (name: string): Storage => {
    const data = new Map<string, string>();
    return {
      get length() { S.touches.push(`${name}.length`); return data.size; },
      getItem: (k: string) => { S.touches.push(`${name}.getItem(${k})`); return data.get(k) ?? null; },
      key: (i: number) => { S.touches.push(`${name}.key(${i})`); return [...data.keys()][i] ?? null; },
      removeItem: (k: string) => { S.touches.push(`${name}.removeItem(${k})`); data.delete(k); },
      setItem: (k: string, v: string) => { S.touches.push(`${name}.setItem(${k})`); data.set(k, v); },
    } as Storage;
  };
  vi.stubGlobal("localStorage", trap("local"));
  vi.stubGlobal("sessionStorage", trap("session"));
  vi.stubGlobal("dispatchEvent", () => false);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", async (input: unknown, init?: { method?: string }) => {
    const path = String(input).replace(/^\/api\/v1/, "");
    S.calls.push(`${init?.method ?? "GET"} ${path}`);
    const answer = (status: number, body?: unknown) => new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status, headers: { "content-type": "application/json" } });
    if (who === "guest" && path.startsWith("/me")) return answer(401, { error: { code: "unauthenticated" } });
    if (path === "/me") return answer(200, { id: "acct-stranger", role: "contractor" });
    if (path.startsWith("/me/saved/")) return answer(200, { ids: [] });
    return answer(200, {});
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  return doc;
}

const CARD = {
  href: "/requests/x", title: "ترميم دورة مياه", placeLine: "الرياض", details: "تفاصيل", price: null, cover: null,
  trades: [], postedAt: null, status: "open" as const, isUrgent: false, applicationsCount: 2, views: 11, photoCount: 0, start: null, saveId: ID,
};
type Card = Omit<typeof CARD, "saveId"> & { saveId: string | null };

/** A class attribute's tokens, sorted: what a stylesheet sees. */
const tokens = (cls: string) => cls.split(/\s+/).filter(Boolean).sort();

/** The strip's classes in the server's HTML: the first frame, before any script has run. */
async function serverStrip(card: Partial<Card>, compact = false) {
  browser("guest");
  const { RequestCard } = await import("@/components/RequestCard");
  const html = renderToString(createElement("ul", null, createElement(RequestCard, { request: { ...CARD, ...card }, compact })));
  const strip = /<div data-card-strip="" class="([^"]*)"/.exec(html);
  expect(strip, "the card draws its strip").not.toBeNull();
  return { classes: tokens(strip![1]), html };
}

/** The card drawn by real React for `who`, left on the page until the bookmark is there (or a moment has passed, for a card with none). */
async function drawn(who: "guest" | "member", card: Partial<Card>, compact = false, waitForDoor = true) {
  const doc = browser(who);
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { RequestCard } = await import("@/components/RequestCard");
  const container = doc.createElement("div") as unknown as FakeNode;
  const root = createRoot(container as unknown as Element);
  await React.act(async () => { root.render(createElement("ul", null, createElement(RequestCard, { request: { ...CARD, ...card }, compact })) as never); });
  const door = () => elements(container).find((n) => n.nodeName === "BUTTON" && !!n.attrs["aria-label"]);
  if (waitForDoor) for (const t0 = Date.now(); Date.now() - t0 < 5000 && !door();) await React.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  for (let i = 0; i < 10; i++) await React.act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  unmount = async () => { await React.act(async () => root.unmount()); };
  const strip = () => elements(container).find((n) => "data-card-strip" in n.attrs)!;
  return { React, container, door, strip, classes: () => tokens(String(strip().attrs["class"] ?? strip().attrs["className"] ?? "")) };
}

describe("the strip keeps the bookmark's room from the first frame", () => {
  it("in the server's HTML the strip already has `pe-12` (and `ps-3`), and nothing that waits for the door: no `group-has`, no padding transition", async () => {
    const { classes, html } = await serverStrip({});
    expect(classes).toEqual(expect.arrayContaining(["pe-12", "ps-3"]));
    expect(classes).not.toContain("pe-3");
    expect(classes.filter((c) => c.includes("group-has") || c.includes("data-save") || c.startsWith("transition"))).toEqual([]);
    // No door is in the first frame: it is drawn on the client.
    expect(html).not.toContain('data-save=""');
  });

  it("after the door has arrived, the strip's classes are the same, for a guest and for a signed-in visitor (so the list in it does not move)", async () => {
    const first = (await serverStrip({})).classes;
    for (const who of ["guest", "member"] as const) {
      const card = await drawn(who, {});
      expect(card.door(), `${who}: the bookmark has arrived`).toBeDefined();
      expect(elements(card.container).some((n) => "data-save" in n.attrs), `${who}: in its wrapper`).toBe(true);
      expect(card.classes(), who).toEqual(first);
      await unmount?.();
      unmount = null;
    }
  });

  it("a card with no bookmark (compact, or one with no project id) keeps the ordinary end padding, and draws no door", async () => {
    for (const [name, card, compact] of [["compact", {}, true], ["no id", { saveId: null }, false]] as const) {
      const server = (await serverStrip(card, compact)).classes;
      expect(server, name).toContain("pe-3");
      expect(server, name).not.toContain("pe-12");
      const client = await drawn("member", card, compact, false);
      expect(client.door(), name).toBeUndefined();
      expect(client.classes(), name).toEqual(server);
      await unmount?.();
      unmount = null;
    }
  });

  it("the room is asked for by the same test as the door, in the one place", () => {
    const card = site("components/RequestCard.tsx");
    expect(card).toContain("const room = request.saveId && !compact;");
    expect(card).toContain('${room ? "pe-12" : "pe-3"}');
    expect(card).toContain("{room && request.saveId && <CardSaveButton projectId={request.saveId} />}");
    expect(card).not.toContain("group-has-[[data-save]]/req");
  });
});

describe("a guest's tap on the board's bookmark still says the sentence and saves nothing", () => {
  it("once, as the alert toast; no request, no storage touch; the strip is as it was", async () => {
    const card = await drawn("guest", {});
    const before = card.classes();
    const { toasts } = await import("@/components/ui/toastStore");
    const had = new Set(toasts.snapshot().map((t) => t.id));
    S.calls = [];
    S.touches = [];
    await card.React.act(async () => { press(card.container, card.door()!); });
    for (let i = 0; i < 10; i++) await card.React.act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(toasts.snapshot().filter((t) => !had.has(t.id)).map((t) => [t.message, t.tone, t.duration])).toEqual([[SENTENCE, "error", 4000]]);
    expect([S.calls, S.touches]).toEqual([[], []]);
    expect(card.door()!.attrs["aria-pressed"] ?? "false").toBe("false");
    expect(card.classes()).toEqual(before);
  });
});
