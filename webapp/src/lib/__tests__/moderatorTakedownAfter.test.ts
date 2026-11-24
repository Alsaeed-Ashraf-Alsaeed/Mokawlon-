// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// AFTER A TAKEDOWN THE PAGE THAT SHOWS IT UPDATES (round 18, batch T, round 2, LATER-1; the owner, 12 Nov 2026: «every actions should push a
// notification and update the relevant page»). The app's history footer, once a takedown is done, says it (`showDoneToast`) and reads the
// page again from where it stood (`_load(_cursor)`); the advert's own page is left (`maybePop`). The site's button kept both pages as they
// were («No refresh: the page … answers 404», true of a live advert's page, not of the admin list or the view), so the row went on saying
// «منشور» with «عرض» and the button until a reload.
//
// Drawn here with REAL React, in the stand-in DOM, and pressed as the browser presses it (the button, the reason typed, the confirmation),
// with the router and the API stood in: what the press did is read off the router's calls, the toasts said and the request sent. Then the
// list is drawn again from the row as the server holds it after the decision, as the router's `refresh()` makes the page do.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { elements, fakeDocument, press, type FakeNode } from "./fakeDom";

const W = vi.hoisted(() => ({
  refreshes: 0,
  replaced: [] as string[],
  posts: [] as { path: string; body: unknown }[],
  answer: { ok: true, status: 200, data: { status: "decided" } } as unknown,
  onPost: (() => {}) as () => void,
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  useRouter: () => ({ refresh: () => { W.refreshes += 1; }, replace: (to: string) => { W.replaced.push(to); }, push() {}, prefetch() {}, back() {} }),
}));
vi.mock("@/lib/api/client", () => ({
  apiPost: async (path: string, body: unknown) => { W.posts.push({ path, body }); W.onPost(); return W.answer; },
}));
vi.mock("@/lib/api/ownAdvert", () => ({ askIfMine: async () => ({ ok: true, status: 200, data: { isListedModerator: true } }) }));

import { TAKEDOWN_COPY } from "@/lib/models/moderatorTakedown";
import { NAMES, PID, queuedProperty } from "./queueRows";

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  if (unmount) await unmount();
  unmount = null;
  // What the API answers and does is each test's own to set; the next test starts from a decision that is taken and nothing else.
  W.answer = { ok: true, status: 200, data: { status: "decided" } };
  W.onPost = () => {};
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A browser with the sign-in mark, as `guestDoorsPress` makes one. */
function browser() {
  vi.resetModules();
  W.refreshes = 0;
  W.replaced = [];
  W.posts = [];
  const doc = fakeDocument() as ReturnType<typeof fakeDocument> & { cookie: string; visibilityState: string; body: unknown };
  const make = doc.createElement;
  doc.createElement = (tag: string) => {
    const n = make(tag) as unknown as FakeNode & { style: Record<string, unknown> };
    n.style.setProperty = (k: string, v: unknown) => { n.style[k] = v; };
    n.style.removeProperty = (k: string) => { delete n.style[k]; };
    const any = n as unknown as Record<string, unknown>;
    any.querySelector = () => null;
    any.querySelectorAll = () => [];
    any.focus = () => {};
    return n as never;
  };
  // React's change plugin takes `input` events only where the document says it knows them (`'oninput' in document`), and reads that once, when
  // react-dom loads: so this is set before it does (`vi.resetModules()` above), or a typed reason would never reach its box's `onChange`.
  (doc as unknown as Record<string, unknown>).oninput = null;
  doc.cookie = "mk_in=1";
  doc.body = doc.createElement("body");
  doc.visibilityState = "visible";
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("removeEventListener", () => {});
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "error").mockImplementation(() => {});
  return doc;
}

/** What the browser does when a moderator types into the reason's box: the box holds the text, and `input` reaches React's root listener. */
function typeInto(root: FakeNode, target: FakeNode, value: string) {
  (target as unknown as { value: string }).value = value;
  const event = { type: "input", target, bubbles: true, cancelable: true, defaultPrevented: false, timeStamp: 0, preventDefault() {}, stopPropagation() {} };
  for (const [type, fn, capture] of root.listeners) if (type === "input" && !capture) fn(event);
}

type Props = { kind: "property" | "listing" | "ad" | "request"; id: string; after?: "refresh" | { leave: string } };

/** Draws the button as the page does, presses it, types a reason and confirms; returns what was on the page and what the press did. */
async function takeDown(props: Props, note = "مخالف لشروط النشر") {
  const doc = browser();
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { ModeratorTakedown } = await import("@/components/ModeratorTakedown");
  const { toasts } = await import("@/components/ui/toastStore");
  const container = doc.createElement("div") as unknown as FakeNode;
  const root = createRoot(container as unknown as Element);
  const settle = async () => { for (let i = 0; i < 8; i++) await React.act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
  await React.act(async () => { root.render(createElement(ModeratorTakedown, props)); });
  await settle();
  unmount = async () => { await React.act(async () => root.unmount()); };
  const button = (text: string) => elements(container).find((n) => n.nodeName === "BUTTON" && n.textContent === text);
  const before = new Set(toasts.snapshot().map((t) => t.id));
  const open = button(TAKEDOWN_COPY.button);
  expect(open, "the button is drawn for a listed moderator").toBeDefined();
  await React.act(async () => { press(container, open!); });
  const box = elements(container).find((n) => n.nodeName === "TEXTAREA");
  expect(box, "the reason's box opens").toBeDefined();
  await React.act(async () => { typeInto(container, box!, note); });
  const confirm = button(TAKEDOWN_COPY.confirm);
  expect(confirm, "the confirmation").toBeDefined();
  await React.act(async () => { press(container, confirm!); });
  await settle();
  const said = toasts.snapshot().filter((t) => !before.has(t.id)).map((t) => [t.message, t.tone]);
  return { container, said, text: container.textContent };
}

const BODY = (note: string) => ({ status: "rejected", note });
const LIST = "/admin/properties?tab=published&cursor=C1";

describe("THE APP: a done takedown says so and the page that showed it is read again, or left", () => {
  const DART = (p: string) => readFileSync(join(__dirname, "..", "..", "..", "..", "mobile-app/lib", p), "utf8");
  it("the history footer reads the page again from where it stood, after the toast", () => {
    const history = DART("ui/widgets/moderation/queue_history.dart");
    const at = history.indexOf("Future<void> _hide(int index, T item) async {");
    const body = history.slice(at, history.indexOf("\n  }\n", at));
    expect(body).toContain("showDoneToast(kTakedownCopy['done']!, context);");
    expect(body).toContain("    // The row's status moved; this page is read again, from where it stood.\n    _load(_cursor);");
    expect(body.indexOf("showDoneToast")).toBeLessThan(body.indexOf("_load(_cursor)"));
  });
  it("an advert's own page is left on success, after the toast", () => {
    const takedown = DART("ui/widgets/moderator_takedown.dart");
    expect(takedown).toContain("/// rejection with the note; on success the page is left, since the content now answers nothing,");
    expect(takedown).toContain("    showDoneToast(kTakedownCopy['done']!, context);\n    Navigator.of(context).maybePop();");
  });
});

describe("THE LIST: after the takedown the page is read again, from where it stood", () => {
  it("the list's button (`after=\"refresh\"`): the rejection is sent, the done toast is said once, and the router reads the page again, once, going nowhere", async () => {
    const { said } = await takeDown({ kind: "property", id: PID, after: "refresh" });
    expect(W.posts).toEqual([{ path: `/admin/properties/${PID}/decision`, body: BODY("مخالف لشروط النشر") }]);
    expect(said).toEqual([[TAKEDOWN_COPY.done, "success"]]);
    expect(W.refreshes).toBe(1);
    expect(W.replaced).toEqual([]);
  });

  it("THE ROW CHANGES: the badge says «مرفوض» with the note, and «عرض» and the button are gone, once the page is read again", async () => {
    const { QueueHistory } = await import("@/components/admin/QueueHistory");
    const { ModeratorTakedown } = await import("@/components/ModeratorTakedown");
    const { historyRow } = await import("@/lib/models/queueHistory");
    // The server's row: live until the decision lands, then refused with the moderator's note (a takedown is the review's rejection).
    let row = queuedProperty({ status: "approved" });
    const page = () => QueueHistory({ kind: "property", tab: "published", rows: [historyRow("property", row, NAMES)], next: null, paged: false, current: "C1" }) as unknown;
    type El = { type: unknown; props: Record<string, unknown> };
    const all = (node: unknown, pick: (e: El) => boolean, out: El[] = []): El[] => {
      if (Array.isArray(node)) { for (const n of node) all(n, pick, out); return out; }
      if (!node || typeof node !== "object" || !("props" in node)) return out;
      const el = node as El;
      if (pick(el)) out.push(el);
      all(el.props.children, pick, out);
      return out;
    };
    const textOf = (n: unknown): string => (typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : n && typeof n === "object" && "props" in n ? textOf((n as El).props.children) : "");
    const badge = (tree: unknown) => all(tree, (e) => "data-queue-row-badge" in e.props).map((e) => textOf(e.props.children));
    const views = (tree: unknown) => all(tree, (e) => "data-queue-row-view" in e.props);
    const buttons = (tree: unknown) => all(tree, (e) => e.type === ModeratorTakedown);
    const reasons = (tree: unknown) => all(tree, (e) => e.type === "p" && String(e.props.className ?? "").includes("text-red-700")).map((e) => textOf(e.props.children));

    const first = page();
    expect([badge(first), views(first).length, buttons(first).length, reasons(first)]).toEqual([["منشور"], 1, 1, []]);

    // The press, with the props the list gave the button; the decision lands on the server, and the router's refresh reads the page again.
    W.onPost = () => { row = queuedProperty({ status: "rejected", reviewNote: "مخالف لشروط النشر" }); };
    const props = buttons(first)[0].props as unknown as Props;
    expect(props).toEqual({ kind: "property", id: PID, after: "refresh" });
    await takeDown(props);
    expect(W.refreshes, "the press asked for the page again").toBe(1);

    const again = page();
    expect(badge(again)).toEqual(["مرفوض"]);
    expect(views(again), "«عرض» is gone with the advert's liveness").toHaveLength(0);
    expect(buttons(again), "and the button with it").toHaveLength(0);
    expect(reasons(again)).toEqual(["سبب الرفض: مخالف لشروط النشر"]);
  });

  it("a takedown that did not happen reads nothing again and says no «تم»: the failure stays under the button, and the step-up is said", async () => {
    W.answer = { ok: false, status: 500, error: { code: "server_error" } };
    const failed = await takeDown({ kind: "property", id: PID, after: "refresh" });
    expect(failed.said).toEqual([]);
    expect(W.refreshes).toBe(0);
    expect(W.replaced).toEqual([]);
    expect(failed.text).toContain(TAKEDOWN_COPY.failed);
    W.answer = { ok: false, status: 403, error: { code: "elevation_required" } };
    const stepUp = await takeDown({ kind: "property", id: PID, after: "refresh" });
    expect(stepUp.said).toEqual([]);
    expect(W.refreshes).toBe(0);
    expect(stepUp.text).toContain(TAKEDOWN_COPY.stepUp);
  });
});

describe("THE VIEW: after the takedown it leaves for the list", () => {
  it("the view's button (`after={{ leave }}`): the done toast, and the router goes to the list's own address, replacing the view, reading nothing", async () => {
    const { said } = await takeDown({ kind: "property", id: PID, after: { leave: LIST } });
    expect(said).toEqual([[TAKEDOWN_COPY.done, "success"]]);
    expect(W.replaced).toEqual([LIST]);
    expect(W.refreshes).toBe(0);
  });
});

describe("A LIVE ADVERT'S OWN PAGE is left as it was: no read again, no going, the sentence stays", () => {
  it("no `after`: the rejection is sent and «تم إخفاء المحتوى» stands under the button (a read would take it with the 404)", async () => {
    const done = await takeDown({ kind: "listing", id: PID });
    expect(W.posts).toEqual([{ path: `/admin/listings/${PID}/decision`, body: BODY("مخالف لشروط النشر") }]);
    expect(done.said).toEqual([]);
    expect(W.refreshes).toBe(0);
    expect(W.replaced).toEqual([]);
    expect(done.text).toContain(TAKEDOWN_COPY.done);
  });
});
