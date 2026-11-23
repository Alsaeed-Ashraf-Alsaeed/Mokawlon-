// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The saved-location picture, pressed: the REAL SavedLocationMap run through a small hook store (no DOM here), with a fake
 * `document` that counts every WebGL context asked of it.
 *
 * Two things are held that a rendered string cannot show, because React's server render never calls `getSnapshot` and never
 * runs a handler:
 *
 *  1. S2 of the Opus review of the maps batch (23 Nov 2026): every page that draws a saved pin created a WebGL context right
 *     after hydration, only to decide the «عرض الخريطة» chip (React calls `getSnapshot` in a passive effect after mount). The
 *     chip is now decided with no context, optimistic like the app's (`MapsConfig._gpuOk = true`), and a context is asked for
 *     only on a press, and let go.
 *  2. K19 of the same review: a plain press opens the sheet and does NOT also follow the maps link (`preventDefault`), and a
 *     press where the device cannot draw the map is the link's, with the chip gone, as the app's phone that cannot render maps.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN = "pk.test-token-not-real";
});

const h = vi.hoisted(() => {
  interface Store {
    slots: unknown[];
    i: number;
    queue: { slot: number; fn: () => unknown; deps?: unknown[] }[];
  }
  const stores = new Map<string, Store>();
  const store = (owner: string): Store => {
    let s = stores.get(owner);
    if (!s) stores.set(owner, (s = { slots: [], i: 0, queue: [] }));
    return s;
  };
  let cur = store("main");
  let refNode: object | null = null;
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  return {
    /** What a ref made with `null` holds, for the render that follows (the map's container, which a DOM would give). */
    setRefNode(n: object | null) {
      refNode = n;
    },
    reset() {
      stores.clear();
      cur = store("main");
    },
    /** A component of its own is mounted anew (the sheet's child, which the sheet mounts only while it is open). */
    forget(owner: string) {
      stores.delete(owner);
    },
    begin(owner = "main") {
      cur = store(owner);
      cur.i = 0;
      cur.queue = [];
    },
    flush() {
      for (const e of cur.queue) {
        const prev = cur.slots[e.slot] as { deps?: unknown[]; cleanup?: unknown } | undefined;
        if (prev && e.deps && same(prev.deps, e.deps)) continue;
        if (prev && typeof prev.cleanup === "function") (prev.cleanup as () => void)();
        cur.slots[e.slot] = { deps: e.deps, cleanup: e.fn() };
      }
    },
    useState<T>(init: T | (() => T)) {
      const k = cur.i++;
      if (!(k in cur.slots)) cur.slots[k] = { v: typeof init === "function" ? (init as () => T)() : init };
      const box = cur.slots[k] as { v: T };
      return [box.v, (n: T | ((p: T) => T)) => (box.v = typeof n === "function" ? (n as (p: T) => T)(box.v) : n)] as const;
    },
    useRef<T>(init: T) {
      const k = cur.i++;
      if (!(k in cur.slots)) cur.slots[k] = { current: init === null && refNode ? refNode : init };
      return cur.slots[k] as { current: T };
    },
    useEffect(fn: () => unknown, deps?: unknown[]) {
      const k = cur.i++;
      cur.queue.push({ slot: k, fn, deps });
    },
    // What React does in the browser: the CLIENT snapshot is read after mount (the server one is for the server render only).
    useSyncExternalStore<T>(_subscribe: unknown, getSnapshot: () => T) {
      cur.i++;
      return getSnapshot();
    },
  };
});
const glm = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, useState: h.useState, useRef: h.useRef, useEffect: h.useEffect, useSyncExternalStore: h.useSyncExternalStore };
});
vi.mock("@/lib/mapbox/gl", () => ({ MAP_STYLE: "style", loadMapboxGL: glm.load }));
vi.mock("@/components/ui/Sheet", () => ({ Sheet: function SheetMarker() { return null; } }));

interface Calls {
  getContext: string[];
  lose: number;
}
const calls: Calls = { getContext: [], lose: 0 };
/** A fake `document` whose canvas answers `webgl2` / `webgl` as told, counting every ask. */
function fakeDocument(answers: { webgl2: boolean; webgl: boolean }) {
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: (kind: "webgl2" | "webgl") => {
        calls.getContext.push(kind);
        return answers[kind] ? { getExtension: () => ({ loseContext: () => void calls.lose++ }) } : null;
      },
    }),
  });
}

const REPO = join(__dirname, "../../../../");
const SOURCE = readFileSync(join(__dirname, "../../components/map/SavedLocationMap.tsx"), "utf8");
const code = (src: string) =>
  src
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join("\n");

type El = { type?: { name?: string } | string; props?: Record<string, unknown> };
function walk(tree: unknown, visit: (el: El) => void): void {
  if (Array.isArray(tree)) return tree.forEach((c) => walk(c, visit));
  if (!tree || typeof tree !== "object") return;
  const el = tree as El;
  visit(el);
  if (el.props) walk(el.props.children, visit);
}
const find = (tree: unknown, pred: (el: El) => boolean): El | null => {
  let found: El | null = null;
  walk(tree, (el) => {
    if (!found && pred(el)) found = el;
  });
  return found;
};
const text = (tree: unknown): string => {
  let out = "";
  const go = (n: unknown): void => {
    if (typeof n === "string") out += n;
    else if (Array.isArray(n)) n.forEach(go);
    else if (n && typeof n === "object" && (n as El).props) go((n as El).props!.children);
  };
  go(tree);
  return out;
};

const click = () => ({
  defaultPrevented: false,
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  preventDefault: vi.fn(),
});

async function mount(mapsUrl = "https://maps.example/x") {
  vi.resetModules();
  h.reset();
  const { SavedLocationMap } = await import("@/components/map/SavedLocationMap");
  const props = { lat: 24.8075, lng: 46.6355, mapsUrl };
  const draw = () => {
    h.begin();
    const tree = SavedLocationMap(props);
    h.flush();
    return tree;
  };
  const sheet = (tree: unknown) => find(tree, (el) => typeof el.type === "function" && el.type.name === "SheetMarker")!;
  const picture = (tree: unknown) => find(tree, (el) => el.props?.["data-saved-location"] !== undefined)!;
  /** The sheet's child, run as React would: its effects after it renders (the map is fetched and built there). */
  const drawMap = (tree: unknown) => {
    const el = find(tree, (e) => typeof e.type === "function" && e.type.name === "ReadOnlyPinMap")!;
    h.begin("map");
    h.setRefNode({});
    (el.type as (p: unknown) => unknown)(el.props);
    h.flush();
    h.setRefNode(null);
    return el;
  };
  return { draw, sheet, picture, drawMap, fresh: () => h.reset(), unmountMap: () => h.forget("map") };
}

const made: unknown[] = [];
/** The `mapboxgl` namespace as far as the sheet's map uses it; `Map` throws when the device cannot draw. */
function fakeGl(deviceCannotDraw = false) {
  return {
    Map: class {
      touchZoomRotate = { disableRotation() {} };
      constructor(options: unknown) {
        if (deviceCannotDraw) throw new Error("Failed to initialize WebGL");
        made.push(options);
      }
      addControl() {}
      once() {}
      remove() {}
    },
    NavigationControl: class {},
    AttributionControl: class {},
    Marker: class {
      setLngLat() {
        return this;
      }
      addTo() {
        return this;
      }
    },
  };
}
const tick = async () => {
  for (let k = 0; k < 30; k++) await Promise.resolve();
};

beforeEach(() => {
  made.length = 0;
  glm.load.mockReset();
  calls.getContext.length = 0;
  calls.lose = 0;
  vi.stubGlobal("WebGLRenderingContext", class {});
  fakeDocument({ webgl2: true, webgl: true });
});

describe("S2: the chip is decided with NO WebGL context; one is asked for only on a press", () => {
  it("rendering, and rendering again as React does after hydration, asks for no context and draws the chip", async () => {
    const { draw } = await mount();
    for (let k = 0; k < 3; k++) {
      const tree = draw();
      expect(text(tree)).toContain("عرض الخريطة");
    }
    expect(calls.getContext, "a GPU context made after hydration for the sake of a chip").toEqual([]);
  });

  it("a browser with no WebGL at all draws no chip, still with no context asked", async () => {
    vi.stubGlobal("WebGLRenderingContext", undefined);
    const { draw } = await mount();
    expect(text(draw())).not.toContain("عرض الخريطة");
    expect(calls.getContext).toEqual([]);
  });

  it("a press asks once (webgl2, then webgl only when webgl2 says no), lets the probe's context go, and a second press asks nothing", async () => {
    const { draw, picture } = await mount();
    const press = picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void;
    press(click());
    expect(calls.getContext).toEqual(["webgl2"]);
    expect(calls.lose, "the probe's context is released").toBe(1);
    press(click());
    expect(calls.getContext, "asked once, then remembered").toEqual(["webgl2"]);
    fakeDocument({ webgl2: false, webgl: true });
    const second = await mount();
    (second.picture(second.draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(click());
    expect(calls.getContext.slice(1)).toEqual(["webgl2", "webgl"]);
  });

  it("the source asks for a context in one place, and calls it from the press handler only", () => {
    const src = code(SOURCE);
    expect(src.match(/getContext\(/g)).toHaveLength(2); // webgl2, then webgl: both inside canDrawMaps
    expect(src.match(/canDrawMaps\(\)/g)).toHaveLength(2); // the definition, and the press's one call: nothing at render
    expect(src).toMatch(/function press\(e: MouseEvent<HTMLElement>\) \{[\s\S]*?const can = canDrawMaps\(\);/);
    expect(src).toContain("useSyncExternalStore(noSubscription, mayDrawMaps, () => true)");
    expect(src).toContain('const mayDrawMaps = (): boolean => typeof WebGLRenderingContext !== "undefined";');
  });
});

describe("K19: a plain press opens the sheet and does not follow the link; a device that cannot draw keeps the link", () => {
  it("a plain left press: preventDefault, and the sheet opens", async () => {
    const { draw, picture, sheet } = await mount();
    expect(sheet(draw()).props!.open).toBe(false);
    const e = click();
    (picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(e);
    expect(e.preventDefault, "a plain press also opened a maps tab").toHaveBeenCalledTimes(1);
    expect(sheet(draw()).props!.open).toBe(true);
  });

  it("a new tab (ctrl, meta, shift, alt) or the middle button is the browser's own: no preventDefault, the sheet stays shut", async () => {
    const { draw, picture, sheet } = await mount();
    for (const over of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
      const e = { ...click(), ...over };
      (picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(e);
      expect(e.preventDefault, JSON.stringify(over)).not.toHaveBeenCalled();
    }
    expect(sheet(draw()).props!.open).toBe(false);
  });

  it("a press that finds NO WebGL goes through to the link, the sheet stays shut, and the chip goes", async () => {
    fakeDocument({ webgl2: false, webgl: false });
    const { draw, picture, sheet } = await mount();
    expect(text(draw())).toContain("عرض الخريطة");
    const e = click();
    (picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    const after = draw();
    expect(sheet(after).props!.open).toBe(false);
    expect(text(after)).not.toContain("عرض الخريطة");
    // The picture is still the maps link.
    expect(picture(after).props!.href).toBe("https://maps.example/x");
  });

  it("with no link a press that finds no WebGL leaves a button that is disabled", async () => {
    fakeDocument({ webgl2: false, webgl: false });
    const { draw, picture } = await mount("");
    expect(picture(draw()).props!.disabled).toBe(false);
    (picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(click());
    expect(picture(draw()).props!.disabled).toBe(true);
  });
});

describe("L7: no site-only words in the sheet; a map that will not draw is the device that cannot", () => {
  it("the sheet says nothing while it loads (the app's map draws its own background, pin_map.dart) and has no sentence of its own", () => {
    const src = code(SOURCE);
    expect(src).not.toContain("جارٍ تحميل");
    expect(src).not.toContain("WORDS.failed");
    expect(src).not.toContain("تعذر");
    // The only Arabic the component draws is the app's: the chip, and the maps link in the bar.
    expect(src).toContain("{WORDS.open}");
    expect(src).toContain("{WORDS.external}");
    // And the app's map has no text for loading or for failing either.
    const pinMap = code(readFileSync(join(REPO, "mobile-app/lib/ui/widgets/properties/pin_map.dart"), "utf8"));
    expect(pinMap).not.toContain("جار");
    expect(pinMap).not.toContain("تعذر");
  });

  it("a map that fails to draw closes the sheet and the picture becomes the maps link with no chip, as on a device that cannot render maps", async () => {
    const { draw, picture, sheet } = await mount();
    (picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(click());
    const opened = draw();
    expect(sheet(opened).props!.open).toBe(true);
    const map = find(sheet(opened), (el) => typeof el.type === "function" && el.type.name === "ReadOnlyPinMap")!;
    (map.props!.onFailed as () => void)();
    const after = draw();
    expect(sheet(after).props!.open).toBe(false);
    expect(text(after)).not.toContain("عرض الخريطة");
    expect(picture(after).props!.href).toBe("https://maps.example/x");
  });

  it("and it is remembered: the next picture on the page (another advert, another queue row) is the link at once, with no new probe and no sheet", async () => {
    const { draw, picture, sheet, fresh } = await mount();
    (picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(click());
    const map = find(sheet(draw()), (el) => typeof el.type === "function" && el.type.name === "ReadOnlyPinMap")!;
    (map.props!.onFailed as () => void)();
    const probes = calls.getContext.length;
    fresh(); // another instance of the same page, the same module
    const e = click();
    (picture(draw()).props!.onClick as (e: ReturnType<typeof click>) => void)(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(sheet(draw()).props!.open).toBe(false);
    expect(calls.getContext.length, "asked WebGL again after a map had failed to draw").toBe(probes);
  });
});

describe("R2 (review rounds 2 and 3): a map that will not come ends there for the page, and the picture is the maps link", () => {
  const press = (picture: El) => {
    const e = click();
    (picture.props!.onClick as (e: ReturnType<typeof click>) => void)(e);
    return e;
  };

  it("a DOWNLOAD that fails (a dropped chunk): the sheet closes, the chip goes, and the next press follows the link: there is no retry to open and shut the sheet for ever", async () => {
    // Turbopack's chunk loader hands the retry of a failed chunk the same rejected promise and makes no new request, so the
    // loader here rejects EVERY time, as the shipped build's does after one failure (review round 3, R2-T).
    glm.load.mockRejectedValue(new Error("ChunkLoadError"));
    const { draw, picture, sheet, drawMap, unmountMap } = await mount();
    const first = press(picture(draw()));
    expect(first.preventDefault, "the first press opens the sheet").toHaveBeenCalledTimes(1);
    drawMap(draw());
    await tick();
    const after = draw();
    expect(sheet(after).props!.open, "the sheet stays open on a blank box").toBe(false);
    expect(text(after), "the chip keeps inviting a press that cannot be answered").not.toContain("عرض الخريطة");
    expect(picture(after).props!.href, "the picture is the maps link").toBe("https://maps.example/x");
    // Every later press is the browser's own, to the link: the sheet does not open, and nothing asks the loader again.
    unmountMap();
    for (let n = 0; n < 3; n++) {
      const e = press(picture(draw()));
      expect(e.preventDefault, `press ${n + 2} was taken from the link`).not.toHaveBeenCalled();
      expect(sheet(draw()).props!.open).toBe(false);
    }
    expect(glm.load, "a press asked for the download again").toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(0);
  });

  it("a map that THROWS when built (no WebGL after all) is the same: the sheet closes, the chip goes, the link stays, and the next picture on the page is the link at once", async () => {
    glm.load.mockResolvedValue(fakeGl(true));
    const { draw, picture, sheet, drawMap, fresh } = await mount();
    press(picture(draw()));
    drawMap(draw());
    await tick();
    const after = draw();
    expect(sheet(after).props!.open).toBe(false);
    expect(text(after)).not.toContain("عرض الخريطة");
    expect(picture(after).props!.href).toBe("https://maps.example/x");
    fresh(); // another picture of the same page
    const e = press(picture(draw()));
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(sheet(draw()).props!.open).toBe(false);
    expect(glm.load, "the map was fetched again for a device that cannot draw").toHaveBeenCalledTimes(1);
  });

  it("another picture on the same page after a failed download is the link at once too (the answer is the page's)", async () => {
    glm.load.mockRejectedValue(new Error("ChunkLoadError"));
    const { draw, picture, sheet, drawMap, fresh } = await mount();
    press(picture(draw()));
    drawMap(draw());
    await tick();
    fresh();
    const e = press(picture(draw()));
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(sheet(draw()).props!.open).toBe(false);
    expect(glm.load).toHaveBeenCalledTimes(1);
  });

  it("the source: both failure paths end the map, through the one handler that says «cannot draw» and shuts the sheet", () => {
    const src = code(SOURCE);
    expect(src).toMatch(/\} catch \{\s*failed\.current\(\);\s*return;\s*\}/);
    expect(src).toMatch(/\.catch\(\(\) => \{\s*if \(!cancelled\) failed\.current\(\);\s*\}\);/);
    expect(src.match(/failed\.current\(/g)).toHaveLength(2);
    expect(src).toMatch(/onFailed=\{\(\) => \{\s*drawable = false;\s*setCannotDraw\(true\);\s*setOpen\(false\);\s*\}\}/);
  });
});
