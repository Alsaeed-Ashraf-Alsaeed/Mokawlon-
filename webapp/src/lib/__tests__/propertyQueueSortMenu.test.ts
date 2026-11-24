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
 * What a browser answers for «which ancestor does an absolutely positioned box measure its inset and its percentage against»: the
 * nearest ancestor that is positioned, where a class with the `sm:` prefix counts only from the `sm` breakpoint up.
 */
function positionedAgainst(chain: FakeNode[], from: "phone" | "sm"): FakeNode {
  const positioned = (n: FakeNode) => classes(n).some((c) => ["relative", "absolute", "fixed", "sticky"].includes(c) || (from === "sm" && c === "sm:relative"));
  return chain.find(positioned)!;
}

describe("the sort menu, drawn by real React and read as a browser would place it", () => {
  it("BELOW sm the menu is placed against the bar's row, not against the button: it starts at the row's start edge and cannot be wider than the row", async () => {
    const { menu, chain } = await openMenu();
    const against = positionedAgainst(chain, "phone");
    expect(against.attrs).toHaveProperty("data-queue-actions");
    expect(classes(against)).toContain("relative");
    // The button's own wrapper is not positioned at phone width, or the menu would be hung from the button again.
    const wrapper = menu.parentNode!;
    expect(classes(wrapper)).not.toContain("relative");
    expect(wrapper.parentNode, "the wrapper is a child of the row").toBe(against);
    // Logical start edge, and a width the row caps: never past the row, in either direction.
    expect(classes(menu)).toContain("start-0");
    expect(classes(menu)).toContain("w-[min(18rem,100%)]");
    // The row is as wide as the page's gutters leave (screen less 40 px), and the menu is the smaller of its own width and that: 288 of
    // 335 at 375, 288 of 320 at 360, 280 of 280 at 320. Its width is read off the class, not assumed.
    const cap = /^w-\[min\((\d+(?:\.\d+)?)rem,100%\)\]$/.exec(classes(menu).find((c) => c.startsWith("w-[min("))!);
    expect(cap, "a width capped by the row").not.toBeNull();
    const own = Number(cap![1]) * 16;
    for (const screen of [375, 360, 320]) {
      const row = screen - 40;
      const width = Math.min(own, row);
      expect(width, `${screen} px`).toBeLessThanOrEqual(row);
    }
  });

  it("FROM sm the menu hangs from the button's own wrapper at 18rem, and the row has the room for it", async () => {
    const { menu, chain } = await openMenu();
    const against = positionedAgainst(chain, "sm");
    expect(against).toBe(menu.parentNode);
    expect(classes(against)).toContain("sm:relative");
    expect(classes(menu)).toContain("sm:w-72");
    // 600 px is the narrowest row at sm (640 less 40); the button starts less than 300 px in (the «تصفية» button, however its count reads,
    // is under 200); the menu is 18rem = 72 x 4 px wide, and the two agree with the phone's own cap.
    const width = Number(/^sm:w-(\d+)$/.exec(classes(menu).find((c) => c.startsWith("sm:w-"))!)?.[1]) * 4;
    expect(width).toBe(288);
    expect(300 + width).toBeLessThanOrEqual(600);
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
