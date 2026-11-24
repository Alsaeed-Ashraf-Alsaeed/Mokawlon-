// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// THE SORT MENU STAYS INSIDE THE SCREEN (round 16 Q's review, LATER 8): the menu is 18rem wide and the button it opens from starts
// well in from the row's start edge, so a menu hung from the button's own start edge reached about 40 px past the other edge of a
// 375 px phone. There is no browser here, so this is held where it can be: REAL React draws the bar into a stand-in DOM, the sort
// button is pressed, and the CSS the menu is drawn with is read off what was drawn, with the question a browser would ask of it
// («which ancestor is the menu positioned against, at this width?») answered over the drawn ancestors. What it cannot see is a pixel:
// the geometry is the worked arithmetic in SortMenu's comment, and these pins hold the classes that arithmetic stands on.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { elements, fakeDocument, press, type FakeNode } from "./fakeDom";

// motion's own machinery needs a browser (matchMedia, animation frames). The menu's classes are what is under test, not its easing: the
// stand-ins draw the same element with the same className and drop the animation props.
vi.mock("motion/react", async () => {
  const react = await import("react");
  const strip = ({ initial, animate, exit, transition, ...rest }: Record<string, unknown>) => {
    void initial; void animate; void exit; void transition;
    return rest;
  };
  return {
    AnimatePresence: ({ children }: { children?: ReactNode }) => react.createElement(react.Fragment, null, children),
    motion: new Proxy({}, { get: (_t, tag: string) => (props: Record<string, unknown>) => react.createElement(tag, strip(props)) }),
    useReducedMotion: () => false,
  };
});

import { PropertyQueueFilterBar } from "@/components/admin/PropertyQueueFilterBar";
import { queueFilter } from "@/lib/models/propertyQueueFilter";

const SRC = readFileSync(join(__dirname, "..", "..", "components", "admin", "PropertyQueueFilterBar.tsx"), "utf8");
const CONTAINER = readFileSync(join(__dirname, "..", "..", "components", "layout", "Container.tsx"), "utf8");

let root: Root | null = null;
let container: FakeNode;
beforeEach(() => {
  const doc = fakeDocument();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = doc.createElement("div");
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const classes = (n: FakeNode): string[] => (n.attrs.class ?? "").split(/\s+/).filter(Boolean);
const attr = (name: string) => (n: FakeNode) => name in n.attrs;

/** The bar drawn, its sort button pressed: the open menu, and the nodes between it and the bar. */
async function openMenu(): Promise<{ menu: FakeNode; chain: FakeNode[] }> {
  root = createRoot(container as unknown as Element);
  await act(async () => root!.render(createElement(PropertyQueueFilterBar, {
    filter: queueFilter(), text: "", onText() {}, onSearch() {}, onFilters() {}, onSort() {}, onClear() {},
  }) as never));
  const button = elements(container).find(attr("data-queue-sort"))!;
  expect(button, "the sort button is drawn").toBeDefined();
  await act(async () => press(container, button));
  const menu = elements(container).find((n) => n.attrs.role === "menu");
  expect(menu, "pressing the button opens the menu").toBeDefined();
  const chain: FakeNode[] = [];
  for (let n = menu!.parentNode; n && n !== container; n = n.parentNode) chain.push(n);
  return { menu: menu!, chain };
}

/**
 * Whether a class is in force at a screen width: a plain class always, a `max-*:` class below that breakpoint (so at a phone), a `sm:` class
 * from `sm` up. A state variant (`hover:`, `focus:`, …) is not in force until the state is.
 */
function inForce(token: string, at: "phone" | "sm"): boolean {
  const parts = token.split(":");
  const variants = parts.slice(0, -1);
  return variants.every((v) => (at === "phone" ? v.startsWith("max-") : v === "sm" || v === "min-sm" || (v.startsWith("max-") && v !== "max-sm")));
}
/** A class that makes its element the containing block of an absolutely positioned descendant: a position, or a transform, a filter, a backdrop filter, a will-change, a containment or a perspective. */
const MAKES_A_CONTAINING_BLOCK = /^(relative|absolute|fixed|sticky|transform(-gpu|-cpu)?|-?(translate|scale|rotate|skew)(-.*)?|filter|blur(-.*)?|backdrop-.*|will-change-.*|contain-.*|perspective(-.*)?)$/;

/**
 * What a browser answers for «which ancestor does an absolutely positioned box measure its inset and its percentage against»: the
 * nearest ancestor that has a class making it one, in force at that width, whichever way it is spelled.
 */
function positionedAgainst(chain: FakeNode[], at: "phone" | "sm"): FakeNode {
  const makesOne = (n: FakeNode) => classes(n).some((c) => inForce(c, at) && MAKES_A_CONTAINING_BLOCK.test(c.split(":").pop()!));
  return chain.find(makesOne)!;
}

describe("the sort menu, drawn by real React and read as a browser would place it", () => {
  it("BELOW sm the menu is placed against the bar's row, not against the button: it starts at the row's start edge and cannot be wider than the row", async () => {
    const { menu, chain } = await openMenu();
    const against = positionedAgainst(chain, "phone");
    expect(against.attrs).toHaveProperty("data-queue-actions");
    expect(classes(against)).toContain("relative");
    // The button's own wrapper makes no containing block at phone width, or the menu would be hung from the button again, and its
    // classes are exactly these two: nothing else can make one by another name (a `max-sm:relative`, a transform, a filter).
    const wrapper = menu.parentNode!;
    expect(classes(wrapper)).toEqual(["min-w-0", "sm:relative"]);
    expect(wrapper.parentNode, "the wrapper is a child of the row").toBe(against);
    expect(classes(against)).toEqual(["relative", "flex", "flex-wrap", "items-center", "gap-2"]);
    // Logical start edge, and a width the row caps: never past the row, in either direction.
    expect(classes(menu)).toContain("start-0");
    expect(classes(menu)).toContain("w-[min(18rem,100%)]");
    // Its width is the smaller of 18rem and the ROW (`100%`, the row being what it is positioned against): the cap is read off the class.
    const cap = /^w-\[min\((\d+(?:\.\d+)?)rem,100%\)\]$/.exec(classes(menu).find((c) => c.startsWith("w-[min("))!);
    expect(cap, "a width capped by the row").not.toBeNull();
    expect(Number(cap![1]) * 16, "18rem").toBe(288);
  });

  it("FROM sm the menu hangs from the button's own wrapper at 18rem, and the row has the room for it", async () => {
    const { menu, chain } = await openMenu();
    const against = positionedAgainst(chain, "sm");
    expect(against).toBe(menu.parentNode);
    expect(classes(against)).toContain("sm:relative");
    expect(classes(menu)).toContain("sm:w-72");
    // The narrowest row at `sm` is 640 less the page's gutter there, read off Container (`px-5 sm:px-8`: 576); the button starts under 200
    // px in (the «تصفية» button, however its count reads, and the gap are about 130); the menu is 18rem = 72 x 4 px wide, the phone's cap too.
    const gutter = /\bpx-(\d+) sm:px-(\d+)\b/.exec(CONTAINER)!;
    const rowAtSm = 640 - 2 * Number(gutter[2]) * 4;
    const width = Number(/^sm:w-(\d+)$/.exec(classes(menu).find((c) => c.startsWith("sm:w-"))!)?.[1]) * 4;
    expect(width).toBe(288);
    expect(rowAtSm).toBe(576);
    expect(200 + width, "the menu from the button fits the narrowest row at sm").toBeLessThanOrEqual(rowAtSm);
  });

  it("the menu names no physical inset, no viewport width, and no top: it is under the button where the button's own line left it", async () => {
    const { menu } = await openMenu();
    const own = classes(menu);
    for (const c of own) {
      expect(c, c).not.toMatch(/^(left|right|top|bottom|inset|ml|mr|-ml|-mr|translate-x)-/);
      expect(c, c).not.toMatch(/100vw|100dvw|vw\b/);
      expect(c, c).not.toMatch(/^sm:(left|right|top|bottom|inset)-/);
    }
    // Its top is `auto` (its place in the button's flow) with a margin for the gap, not a `top` that measures from a positioned wrapper.
    expect(own).toContain("mt-[0.4rem]");
    expect(own).toContain("absolute");
  });

  it("CONTROL: the containing-block check sees every spelling a wrapper could make one by, and only those in force at the width", () => {
    const node = (cls: string) => ({ attrs: { class: cls } }) as unknown as FakeNode;
    const row = node("relative");
    const at = (wrapper: string, width: "phone" | "sm") => positionedAgainst([node(wrapper), row], width) === row;
    // Not in force at a phone: the wrapper is not the containing block, the row is.
    for (const w of ["min-w-0", "min-w-0 sm:relative", "min-w-0 md:relative", "min-w-0 hover:relative", "min-w-0 sm:transform", "min-w-0 group"]) expect(at(w, "phone"), w).toBe(true);
    // In force at a phone, however spelled: the wrapper is the containing block, the overflow is back.
    for (const w of ["max-sm:relative", "relative", "absolute", "sticky", "transform", "translate-x-1", "-translate-y-2", "scale-95", "rotate-3", "filter", "blur-sm", "backdrop-blur-md", "will-change-transform", "contain-paint", "perspective-near", "max-md:relative"]) {
      expect(at(`min-w-0 ${w}`, "phone"), w).toBe(false);
    }
    // From sm, `sm:relative` is the one that holds, and `max-sm:` is not in force.
    expect(at("min-w-0 sm:relative", "sm")).toBe(false);
    expect(at("min-w-0 max-sm:relative", "sm")).toBe(true);
  });

  it("the file names no physical side anywhere in the bar: logical insets only (RTL); the one physical word is the menu's transform origin", () => {
    const withoutComments = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const tokens = withoutComments.split(/[\s"'`{}]+/).map((t) => t.replace(/^(?:[a-z-]+:)+/, ""));
    const physical = tokens.filter((t) => /^-?(left|right|ml|mr|pl|pr|text-left|text-right|rounded-[lr]|rounded-t[lr]|rounded-b[lr]|border-[lr])(-|$)/.test(t));
    expect(physical).toEqual([]);
    // The control: the check does see a physical word where there is one.
    expect(["ms-auto", "start-0", "ml-2", "sm:text-right", "origin-top-right"].filter((t) => /^-?(left|right|ml|mr|pl|pr|text-left|text-right)(-|$)/.test(t.replace(/^(?:[a-z-]+:)+/, ""))))
      .toEqual(["ml-2", "sm:text-right"]);
  });
});
