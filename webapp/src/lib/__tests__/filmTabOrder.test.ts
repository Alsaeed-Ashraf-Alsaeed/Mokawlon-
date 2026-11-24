// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * THE LANDING FILM'S MAPBOX CONTROLS ARE OUT OF THE TAB ORDER (the review of round 16's batch B0/MP, round 18 batch P item 2).
 *
 * The film is `aria-hidden` (decorative), and Mapbox builds its wordmark as a link and its credit as a button with links, so Tab landed on
 * controls a screen reader had been told were not there: a focusable element inside an `aria-hidden` one is an accessibility fault. The cure is
 * `tabindex="-1"` on everything a keyboard can reach in the map's container, and on whatever Mapbox adds later (it rewrites the credit's links
 * when the style's sources change). It is NOT `inert` or `hidden`: Mapbox's terms require the wordmark and the «i» on screen AND pressable (the
 * app's fixE3, mapOrnaments.test.ts), so a press on them must still work and nothing may be taken off the screen.
 *
 * No browser here and no DOM environment: the helper is held with an element and an observer stood in for the browser's, and the film's effects
 * are run with React's hooks stood in (the quote sheet's tests do the same), a fake Mapbox that builds its controls into the container as the
 * real one does, and the page's globals.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---- React's hooks, stood in: state and refs by call order, effects run on mount and again when their deps change, with their cleanups ----
const hooks = vi.hoisted(() => ({
  i: 0, e: 0, states: [] as unknown[], seeds: new Map<number, unknown>(),
  deps: [] as Array<unknown[] | undefined>, cleanups: [] as Array<(() => void) | undefined>,
}));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial: unknown) => {
      const k = hooks.i++;
      if (!(k in hooks.states)) hooks.states[k] = typeof initial === "function" ? (initial as () => unknown)() : initial;
      return [hooks.states[k], (v: unknown) => { hooks.states[k] = typeof v === "function" ? (v as (p: unknown) => unknown)(hooks.states[k]) : v; }];
    },
    useRef: (initial: unknown) => {
      const k = hooks.i++;
      if (!(k in hooks.states)) hooks.states[k] = { current: hooks.seeds.has(k) ? hooks.seeds.get(k) : initial };
      return hooks.states[k];
    },
    useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
      const k = hooks.e++;
      const before = hooks.deps[k];
      if (before && deps && before.length === deps.length && deps.every((d, n) => Object.is(d, before[n]))) return;
      hooks.cleanups[k]?.();
      hooks.deps[k] = deps;
      hooks.cleanups[k] = fn() as (() => void) | undefined;
    },
  };
});
vi.mock("@/lib/maps", () => ({ mapsConfigured: () => true }));
const mapbox = vi.hoisted(() => ({ gl: null as unknown }));
vi.mock("@/lib/mapbox/gl", () => ({ MAP_STYLE: "style", loadMapboxGL: () => Promise.resolve(mapbox.gl) }));

import { REACHABLE, keepOutOfTabOrder } from "@/lib/mapbox/tabOrder";

const SRC = join(__dirname, "..", "..");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");
/** A source with its comments taken out (block comments, JSX comments and whole-line comments): what a rule about the CODE is read from. */
const code = (path: string) => read(path).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// ---- an element as the browser has it, as far as the helper reads it ----
const written: Array<[string, string]> = [];
class El {
  nodeType = 1;
  attrs = new Map<string, string>();
  kids: El[] = [];
  constructor(readonly tag: string, attrs: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v);
  }
  append(...els: El[]) { this.kids.push(...els); return this; }
  setAttribute(name: string, value: string) { this.attrs.set(name, value); written.push([name, value]); }
  /** The selector forms REACHABLE uses, and no others (a test below holds the list to exactly these). */
  matches(selector: string) {
    return selector.split(",").map((s) => s.trim()).some((s) =>
      s === "[tabindex]" ? this.attrs.has("tabindex") : s.endsWith("[href]") ? this.tag === s.slice(0, -6) && this.attrs.has("href") : s === this.tag);
  }
  querySelectorAll(selector: string): El[] {
    return this.kids.flatMap((k) => [...(k.matches(selector) ? [k] : []), ...k.querySelectorAll(selector)]);
  }
}
class TextNode { nodeType = 3; }

/** A MutationObserver that keeps its callback and what it was asked to watch, and is driven by the test. */
class FakeObserver {
  static all: FakeObserver[] = [];
  watched: Array<{ root: unknown; options: unknown }> = [];
  disconnects = 0;
  constructor(readonly callback: (records: Array<{ addedNodes: unknown[] }>) => void) { FakeObserver.all.push(this); }
  observe(root: unknown, options: unknown) { this.watched.push({ root, options }); }
  disconnect() { this.disconnects++; }
  /** What the browser does when Mapbox adds `nodes` somewhere under the root. */
  added(...nodes: unknown[]) { this.callback([{ addedNodes: nodes }]); }
}
const asObserver = FakeObserver as unknown as typeof MutationObserver;
const asEl = (e: El) => e as unknown as Element;

beforeEach(() => { written.length = 0; FakeObserver.all = []; });

describe("keepOutOfTabOrder: what a keyboard can reach in Mapbox's markup goes out of the tab order, now and when Mapbox adds more", () => {
  const LOGO = "https://www.mapbox.com/";
  /** The container as Mapbox leaves it: the canvas, the wordmark's link, the credit's «i» button, the credit's (hidden until opened) inner box. */
  function mapContainer() {
    const logo = new El("a", { href: LOGO, "aria-label": "Mapbox logo" });
    const button = new El("button", { type: "button" });
    const inner = new El("div");
    const canvas = new El("canvas");
    const root = new El("div").append(new El("div").append(canvas), new El("div").append(new El("div").append(logo)), new El("div").append(button, inner));
    return { root, logo, button, inner, canvas };
  }

  it("the selector names exactly what the helper's stand-in element understands: links with an href, buttons, fields, anything with a tabindex", () => {
    expect(REACHABLE.split(",").map((s) => s.trim())).toEqual(["a[href]", "button", "input", "select", "textarea", "[tabindex]"]);
  });

  it("the wordmark's link and the credit's button are at tabindex -1 at once; the canvas, a plain box and the container itself are not touched", () => {
    const { root, logo, button, inner, canvas } = mapContainer();
    keepOutOfTabOrder(asEl(root), asObserver);
    expect(logo.attrs.get("tabindex")).toBe("-1");
    expect(button.attrs.get("tabindex")).toBe("-1");
    expect(canvas.attrs.has("tabindex")).toBe(false);
    expect(inner.attrs.has("tabindex")).toBe(false);
    expect(root.attrs.has("tabindex")).toBe(false);
    // Nothing else was written: the control stays what it was, a link to Mapbox that can be pressed, drawn where it was.
    expect(written).toEqual([["tabindex", "-1"], ["tabindex", "-1"]]);
    expect(logo.attrs.get("href")).toBe(LOGO);
    for (const el of [logo, button]) for (const forbidden of ["inert", "hidden", "disabled", "aria-hidden", "style", "class"]) expect(el.attrs.has(forbidden), forbidden).toBe(false);
  });

  it("a control that was reachable another way (tabindex 0) is taken out as well", () => {
    const { root, canvas } = mapContainer();
    const focusable = new El("div", { tabindex: "0" });
    root.append(focusable);
    keepOutOfTabOrder(asEl(root), asObserver);
    expect(focusable.attrs.get("tabindex")).toBe("-1");
    expect(canvas.attrs.has("tabindex")).toBe(false);
  });

  it("the credit's links, which Mapbox writes in later, are taken out when they arrive: inside a box that was added, and as an element added by itself", () => {
    const { root, inner } = mapContainer();
    keepOutOfTabOrder(asEl(root), asObserver);
    const [observer] = FakeObserver.all;
    const first = new El("a", { href: "https://www.mapbox.com/about/maps/" });
    const second = new El("a", { href: "https://www.openstreetmap.org/copyright" });
    const box = new El("div").append(new El("span").append(first), second);
    inner.append(box);
    observer.added(box, new TextNode());
    expect([first, second].map((a) => a.attrs.get("tabindex"))).toEqual(["-1", "-1"]);
    const lone = new El("a", { href: "https://apps.mapbox.com/feedback/" });
    inner.append(lone);
    observer.added(lone);
    expect(lone.attrs.get("tabindex")).toBe("-1");
    // A node that is not an element (text) and a box with nothing in it are passed over.
    const before = written.length;
    observer.added(new TextNode(), new El("div"));
    expect(written).toHaveLength(before);
  });

  it("a callback that carries several records (Mapbox rewrites the credit and the style in one turn) takes every record's new nodes out, not the first record's only", () => {
    const { root } = mapContainer();
    keepOutOfTabOrder(asEl(root), asObserver);
    const [one, two, three] = [1, 2, 3].map((n) => new El("a", { href: `https://example.test/${n}` }));
    FakeObserver.all[0].callback([{ addedNodes: [one] }, { addedNodes: [] }, { addedNodes: [two, three] }]);
    expect([one, two, three].map((a) => a.attrs.get("tabindex"))).toEqual(["-1", "-1", "-1"]);
  });

  it("it watches the container's children and everything under them, and nothing else: no attribute, so its own writes cannot call it again", () => {
    const { root } = mapContainer();
    keepOutOfTabOrder(asEl(root), asObserver);
    expect(FakeObserver.all).toHaveLength(1);
    expect(FakeObserver.all[0].watched).toEqual([{ root, options: { childList: true, subtree: true } }]);
  });

  it("the function it returns disconnects the observer, once per call", () => {
    const { root } = mapContainer();
    const stop = keepOutOfTabOrder(asEl(root), asObserver);
    expect(FakeObserver.all[0].disconnects).toBe(0);
    stop();
    expect(FakeObserver.all[0].disconnects).toBe(1);
  });

  it("with no MutationObserver in the page the controls it has are still taken out, and stopping it does nothing", () => {
    const { root, logo, button } = mapContainer();
    const stop = keepOutOfTabOrder(asEl(root), undefined);
    expect([logo, button].map((el) => el.attrs.get("tabindex"))).toEqual(["-1", "-1"]);
    expect(FakeObserver.all).toHaveLength(0);
    expect(() => stop()).not.toThrow();
  });
});

describe("the film: its map's controls are out of the tab order from the moment it has built them, and the observer goes when the film does", () => {
  /** What Mapbox's constructor and `addControl` put in the container: the wordmark's link, then the credit's button and its inner box. */
  class FakeMap {
    static made: FakeMap[] = [];
    removed = 0;
    handlers = new Map<string, () => void>();
    constructor(readonly options: { container: El }) {
      FakeMap.made.push(this);
      options.container.append(new El("div").append(new El("canvas")), new El("div").append(new El("a", { href: "https://www.mapbox.com/", "aria-label": "Mapbox logo" })));
    }
    addControl(control: { el: El }) { this.options.container.append(control.el); }
    on(event: string, cb: () => void) { this.handlers.set(event, cb); }
    resize() {}
    jumpTo() {}
    flyTo() {}
    remove() { this.removed++; }
  }
  class FakeCredit {
    el = new El("div").append(new El("button", { type: "button" }), new El("div"));
  }

  const idle: Array<() => void> = [];
  const frame = new El("div");
  const container = new El("div");

  beforeEach(() => {
    hooks.i = 0; hooks.e = 0; hooks.states = []; hooks.deps = []; hooks.cleanups = []; hooks.seeds = new Map<number, unknown>([[0, frame], [1, container]]);
    FakeMap.made = [];
    idle.length = 0;
    container.kids = [];
    mapbox.gl = { Map: FakeMap, AttributionControl: FakeCredit };
    vi.stubGlobal("MutationObserver", FakeObserver);
    vi.stubGlobal("IntersectionObserver", class { constructor(readonly cb: (e: Array<{ isIntersecting: boolean }>) => void) {} observe() { this.cb([{ isIntersecting: true }]); } disconnect() {} });
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal("navigator", { hardwareConcurrency: 8 });
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
      requestIdleCallback: (cb: () => void) => idle.push(cb),
      cancelIdleCallback: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  /** The film seen and its map effect armed, the map not yet asked for: the browser has not been idle yet. */
  async function arm() {
    const { PropertyFlyover } = await import("@/components/properties/PropertyFlyover");
    const draw = () => { hooks.i = 0; hooks.e = 0; return PropertyFlyover() as unknown as { props: Record<string, unknown> }; };
    draw(); // the film is seen: the first effect sets `playing`
    const tree = draw(); // and now it builds its map when the browser is idle
    expect(idle).toHaveLength(1);
    return { tree };
  }
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  /** The film's map ref (its third hook): set when the map has loaded, and only then. */
  const mapRef = () => (hooks.states[2] as { current: unknown }).current;
  async function mount() {
    const { tree } = await arm();
    idle[0]();
    await flush();
    return { tree };
  }

  it("the wordmark's link and the credit's button are at tabindex -1 once the map is built; the credit's links that come later are too", async () => {
    await mount();
    expect(FakeMap.made).toHaveLength(1);
    const links = (root: El): El[] => root.querySelectorAll("a[href], button");
    expect(links(container).map((el) => [el.tag, el.attrs.get("tabindex")])).toEqual([["a", "-1"], ["button", "-1"]]);
    expect(FakeObserver.all).toHaveLength(1);
    expect(FakeObserver.all[0].watched).toEqual([{ root: container, options: { childList: true, subtree: true } }]);
    const credit = container.kids.at(-1)!.kids.at(-1)!;
    const link = new El("a", { href: "https://www.openstreetmap.org/copyright" });
    credit.append(link);
    FakeObserver.all[0].added(link);
    expect(link.attrs.get("tabindex")).toBe("-1");
  });

  it("the observer is disconnected when the film's map effect is cleaned up (the film leaves, or plays again)", async () => {
    await mount();
    const [observer] = FakeObserver.all;
    expect(observer.disconnects).toBe(0);
    // The map effect is the second of the film's three.
    hooks.cleanups[1]?.();
    expect(observer.disconnects).toBe(1);
  });

  // The review of round 18, LATER-5 (an older leak, since September): `map.current` is set only on «load», and the cleanup removed only `map.current`, so a
  // visitor who left the home page after the map was built and before it had loaded left a live GL map behind, still fetching its style and tiles on mobile data.
  it("the visitor leaves BEFORE the map has loaded: the map is removed, and the tab-order observer stops in the same cleanup", async () => {
    await mount();
    const [map] = FakeMap.made;
    expect(map.handlers.has("load")).toBe(true);
    expect(mapRef(), "not loaded yet: the ref is still empty").toBeNull();
    expect(map.removed).toBe(0);
    hooks.cleanups[1]?.();
    expect(map.removed).toBe(1);
    expect(FakeObserver.all[0].disconnects).toBe(1);
    expect(mapRef()).toBeNull();
  });

  it("after «load» the cleanup removes the map once, and clears the ref", async () => {
    await mount();
    const [map] = FakeMap.made;
    map.handlers.get("load")?.();
    expect(mapRef()).toBe(map);
    hooks.cleanups[1]?.();
    expect(map.removed).toBe(1);
    expect(mapRef()).toBeNull();
    expect(FakeObserver.all[0].disconnects).toBe(1);
  });

  it("«load» arriving after the visitor has gone sets nothing and keeps nothing: the map was removed, and the ref stays empty", async () => {
    await mount();
    const [map] = FakeMap.made;
    hooks.cleanups[1]?.();
    map.handlers.get("load")?.();
    expect(mapRef()).toBeNull();
    expect(map.removed).toBe(1);
  });

  it("the visitor leaves before the browser is idle, or before Mapbox's code has arrived: no map is built at all", async () => {
    await arm();
    hooks.cleanups[1]?.();
    idle[0]();
    await flush();
    expect(FakeMap.made).toHaveLength(0);
    // And with the idle callback already run but the code still on its way.
    hooks.deps = []; hooks.cleanups = []; hooks.states = []; idle.length = 0;
    await arm();
    idle[0]();
    hooks.cleanups[1]?.();
    await flush();
    expect(FakeMap.made).toHaveLength(0);
    expect(FakeObserver.all).toHaveLength(0);
  });

  it("the film stays aria-hidden and never becomes inert, hidden or disabled, so the wordmark and the «i» stay drawn and pressable", async () => {
    const { tree } = await mount();
    expect(tree.props["aria-hidden"]).toBe("true");
    const seen: string[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== "object") return;
      const { props } = node as { props?: Record<string, unknown> };
      for (const name of Object.keys(props ?? {})) if (["inert", "hidden", "disabled", "tabIndex"].includes(name)) seen.push(name);
      const kids = props?.children;
      for (const kid of Array.isArray(kids) ? kids : [kids]) walk(kid);
    };
    walk(tree);
    expect(seen).toEqual([]);
    const film = code("components/properties/PropertyFlyover.tsx");
    expect(film).not.toMatch(/\binert\b/);
    expect(film).toContain('aria-hidden="true"');
  });

  it("the film's source: the helper is imported, called on the map's own container after the credit is added, and stopped in the effect's cleanup", () => {
    const film = read("components/properties/PropertyFlyover.tsx");
    expect(film).toContain('import { keepOutOfTabOrder } from "@/lib/mapbox/tabOrder";');
    expect(film).toContain("    let untab: (() => void) | undefined;\n");
    const credit = film.indexOf("m.addControl(new gl.AttributionControl({ compact: true }), FILM_CORNERS.credit);");
    const call = film.indexOf("untab = keepOutOfTabOrder(canvas.current);");
    const load = film.indexOf('m.on("load"');
    expect(credit).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(credit);
    expect(load).toBeGreaterThan(call);
    expect(film.match(/keepOutOfTabOrder\(/g)).toHaveLength(1);
    expect(film).toContain("      cancelled = true;\n      untab?.();\n      ro.disconnect();\n");
    // The map is kept in the effect's scope from the moment it is built, and the cleanup removes THAT one, loaded or not.
    expect(film).toContain("    let built: GLMap | undefined;\n");
    expect(film).toContain("        built = m;\n        m.addControl(");
    expect(film).toContain("      built?.remove();\n      built = undefined;\n      map.current = null;\n");
    expect(film).not.toContain("map.current?.remove()");
  });

  it("the helper writes nothing but tabindex -1 and watches no attribute (its source)", () => {
    const helper = code("lib/mapbox/tabOrder.ts");
    expect(helper.match(/setAttribute\(/g)).toHaveLength(2);
    expect(helper.match(/setAttribute\("tabindex", "-1"\)/g)).toHaveLength(2);
    expect(helper).toContain("watching.observe(root, { childList: true, subtree: true });");
    expect(helper).not.toMatch(/attributes\s*:/);
    expect(helper).not.toMatch(/\.remove\(|\.hidden|\.inert|removeAttribute|display|style/);
  });
});
