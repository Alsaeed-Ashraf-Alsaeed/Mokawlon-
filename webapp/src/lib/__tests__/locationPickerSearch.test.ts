// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The address search of the pin picker, run through the REAL LocationPicker (location_picker.dart's `_fetchSuggestions` and
 * `_pickSuggestion`): what the search leans on, and what choosing a result does to the pin.
 *
 * The same stand-in as locationPickerQuestions.test.ts, with no DOM: React's hooks are a small store that runs the component
 * as a function and its effects in order; Mapbox GL never loads; the dialog is a marker whose buttons are pressed; the Search
 * Box API (`suggestPlaces`, `retrievePlace`) is two functions that are told what to answer, so nothing makes a request.
 *
 * Held here, from the Opus review of the maps batch (23 Nov 2026): L4 (with no city picked the app's search leans on Riyadh,
 * `MapsConfig.defaultLat` and `defaultLng`; the site leaned on nothing), K24 (a DECLINED result keeps the list so another can
 * be taken; a mutant that closed it and flew the camera there survived), and the filled city (on the form that fills the
 * place, with no city picked, a result's pin is judged against the city it is about to fill: `_pickSuggestion` passes it to
 * `_acceptPin`; the site judged against the empty city and asked nothing).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const slots: unknown[] = [];
  let i = 0;
  let queue: { slot: number; fn: () => unknown; deps?: unknown[] }[] = [];
  const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  return {
    reset() {
      slots.length = 0;
      i = 0;
      queue = [];
    },
    begin() {
      i = 0;
      queue = [];
    },
    flush() {
      for (const e of queue) {
        const prev = slots[e.slot] as { deps?: unknown[]; cleanup?: unknown } | undefined;
        if (prev && e.deps && same(prev.deps, e.deps)) continue;
        if (prev && typeof prev.cleanup === "function") (prev.cleanup as () => void)();
        const cleanup = e.fn();
        slots[e.slot] = { deps: e.deps, cleanup };
      }
    },
    useRef<T>(init: T) {
      const k = i++;
      if (!(k in slots)) slots[k] = { current: init };
      return slots[k] as { current: T };
    },
    useState<T>(init: T | (() => T)) {
      const k = i++;
      if (!(k in slots)) slots[k] = { v: typeof init === "function" ? (init as () => T)() : init };
      const box = slots[k] as { v: T };
      return [box.v, (n: T | ((p: T) => T)) => (box.v = typeof n === "function" ? (n as (p: T) => T)(box.v) : n)] as const;
    },
    useCallback<F>(fn: F, deps: unknown[]) {
      const k = i++;
      const prev = slots[k] as { fn: F; deps: unknown[] } | undefined;
      if (prev && same(prev.deps, deps)) return prev.fn;
      slots[k] = { fn, deps };
      return fn;
    },
    useEffect(fn: () => unknown, deps?: unknown[]) {
      const k = i++;
      queue.push({ slot: k, fn, deps });
    },
  };
});
const sb = vi.hoisted(() => ({ suggest: vi.fn(), retrieve: vi.fn() }));

vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, useRef: h.useRef, useState: h.useState, useCallback: h.useCallback, useEffect: h.useEffect };
});
vi.mock("@/lib/maps", async (original) => ({ ...(await original<object>()), mapsConfigured: () => true }));
vi.mock("@/lib/mapbox/gl", () => ({ DEFAULT_CENTER: [46.67, 24.71], MAP_STYLE: "x", loadMapboxGL: () => new Promise(() => {}) }));
vi.mock("@/components/ui/Dialog", () => ({ Dialog: function DialogMarker() { return null; } }));
vi.mock("@/lib/mapbox/searchBox", () => ({ newSessionToken: () => "session", suggestPlaces: sb.suggest, retrievePlace: sb.retrieve }));
vi.stubGlobal("fetch", () => {
  throw new Error("a test made a request it was not told about");
});
// The search waits 280 ms for quiet before it asks; here it asks at once.
vi.stubGlobal("window", { setTimeout: (fn: () => void) => void fn(), clearTimeout: () => {} });

import { LocationPicker } from "@/components/map/LocationPicker";

type Props = Parameters<typeof LocationPicker>[0];
type El = { type?: { name?: string } | string; props?: Record<string, unknown> };

function render(p: Props) {
  h.begin();
  const tree = LocationPicker(p);
  h.flush();
  return tree;
}
function walk(tree: unknown, visit: (el: El) => void): void {
  if (Array.isArray(tree)) return tree.forEach((c) => walk(c, visit));
  if (!tree || typeof tree !== "object") return;
  const el = tree as El;
  visit(el);
  if (el.props) walk(el.props.children, visit);
}
const all = (tree: unknown, pred: (el: El) => boolean): El[] => {
  const out: El[] = [];
  walk(tree, (el) => {
    if (pred(el)) out.push(el);
  });
  return out;
};
const tick = async () => {
  for (let k = 0; k < 30; k++) await Promise.resolve();
};

const input = (tree: unknown) => all(tree, (el) => el.type === "input" && el.props?.id === "prop-place-search")[0];
const rows = (tree: unknown) => all(tree, (el) => el.type === "button" && el.props?.role === "option");
const dialog = (tree: unknown) =>
  all(tree, (el) => typeof el.type === "function" && el.type.name === "DialogMarker")[0]?.props as
    | { title: string; description: string; actions: { props: { children: { props: { onClick: () => void } }[] } } }
    | undefined;
/** «اختيار نقطة أخرى» is the first button (the safe answer, false); «تثبيت هنا» the second (true). */
const answer = (q: NonNullable<ReturnType<typeof dialog>>, yes: boolean) => q.actions.props.children[yes ? 1 : 0].props.onClick();

const JEDDAH_PIN = { lat: 21.4858, lng: 39.1925 };
const RIYADH_PIN = { lat: 24.7136, lng: 46.6753 };
const result = (pin: { lat: number; lng: number }, place: string) => ({
  id: "r1",
  name: "حي الملقا",
  placeFormatted: "الرياض، السعودية",
  place,
  neighborhood: "الملقا",
  ...pin,
});

/** Types into the search box and lets the search answer; returns the tree with the rows listed. */
async function search(props: Omit<Props, "onChange" | "onClear">, typed = "الملقا") {
  const onChange = vi.fn();
  const full: Props = { onChange, onClear: () => {}, ...props };
  render({ ...full, lat: props.lat, lng: props.lng });
  (input(render(full))!.props!.onChange as (e: { target: { value: string } }) => void)({ target: { value: typed } });
  render(full); // the query is in; its effect asks
  await tick();
  return { onChange, full, tree: render(full) };
}

beforeEach(() => {
  h.reset();
  sb.suggest.mockReset();
  sb.retrieve.mockReset();
});

describe("L4: what the search leans on (`proximity`)", () => {
  it("with NO city picked it leans on Riyadh, as the app's does (MapsConfig.defaultLat and defaultLng)", async () => {
    sb.suggest.mockResolvedValue([]);
    await search({ lat: null, lng: null, city: "", district: "" });
    expect(sb.suggest).toHaveBeenCalledTimes(1);
    const [query, session, , near] = sb.suggest.mock.calls[0];
    expect(query).toBe("الملقا");
    expect(session).toBe("session");
    expect(near, "[longitude, latitude]").toEqual([46.6753, 24.7136]);
    const dart = readFileSync(join(__dirname, "../../../../mobile-app/lib/data/properties/maps_config.dart"), "utf8");
    expect(dart).toContain("static const double defaultLat = 24.7136, defaultLng = 46.6753;");
  });

  it("with a city picked it leans on that city's frame, and names the city in the query", async () => {
    sb.suggest.mockResolvedValue([]);
    await search({ lat: null, lng: null, city: "جدة", district: "" });
    const [query, , , near] = sb.suggest.mock.calls[0];
    expect(query).toBe("الملقا، جدة");
    expect(near[0]).toBeLessThan(40);
    expect(near[1]).toBeLessThan(22);
  });
});

describe("K24: a result far from the place picked is asked about, and DECLINED it is not taken and the list stays", () => {
  const far = { lat: null, lng: null, city: "جدة", district: "" } as const;

  it("«اختيار نقطة أخرى»: the form is told nothing, the rows are still listed, the box still holds what was typed", async () => {
    sb.suggest.mockResolvedValue([{ id: "r1", name: "حي الملقا", placeFormatted: "الرياض، السعودية", place: "الرياض", neighborhood: "الملقا" }]);
    sb.retrieve.mockResolvedValue(result(RIYADH_PIN, "الرياض"));
    const { onChange, full, tree } = await search({ ...far });
    expect(rows(tree)).toHaveLength(1);
    (rows(tree)[0].props!.onClick as () => void)();
    await tick();
    const q = dialog(render(full))!;
    expect(q.title).toBe("الموقع بعيد عن المكان المختار");
    answer(q, false);
    await tick();
    const after = render(full);
    expect(onChange, "a pin the author declined was saved").not.toHaveBeenCalled();
    expect(rows(after), "a declined result closed the list").toHaveLength(1);
    expect(input(after)!.props!.value, "a declined result wrote its name in the box").toBe("الملقا");
  });

  it("CONTROL «تثبيت هنا»: the pin is taken with what Mapbox knew, the list closes and the box shows the result", async () => {
    sb.suggest.mockResolvedValue([{ id: "r1", name: "حي الملقا", placeFormatted: "الرياض، السعودية", place: "الرياض", neighborhood: "الملقا" }]);
    sb.retrieve.mockResolvedValue(result(RIYADH_PIN, "الرياض"));
    const { onChange, full, tree } = await search({ ...far });
    (rows(tree)[0].props!.onClick as () => void)();
    await tick();
    answer(dialog(render(full))!, true);
    await tick();
    const after = render(full);
    expect(onChange).toHaveBeenCalledWith({ ...RIYADH_PIN, place: "الرياض", neighborhood: "الملقا" });
    expect(rows(after)).toHaveLength(0);
    expect(input(after)!.props!.value).toBe("حي الملقا");
  });

  it("a result near the place is taken with no question", async () => {
    sb.suggest.mockResolvedValue([{ id: "r1", name: "حي الملقا", placeFormatted: "", place: "الرياض", neighborhood: "الملقا" }]);
    sb.retrieve.mockResolvedValue(result(RIYADH_PIN, "الرياض"));
    const { onChange, full, tree } = await search({ lat: null, lng: null, city: "الرياض", district: "" });
    (rows(tree)[0].props!.onClick as () => void)();
    await tick();
    expect(dialog(render(full))).toBeUndefined();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("the filled city: with no city picked, on the form that fills it, a result's pin is judged against the city it is about to fill", () => {
  const empty = { lat: null, lng: null, city: "", district: "" } as const;
  const farFromItsOwnCity = () => {
    // The geocoder says الرياض and the pin is in جدة's neighbourhood: a result that contradicts itself.
    sb.suggest.mockResolvedValue([{ id: "r1", name: "حي الملقا", placeFormatted: "", place: "الرياض", neighborhood: "الملقا" }]);
    sb.retrieve.mockResolvedValue(result(JEDDAH_PIN, "الرياض"));
  };

  it("fillsPlace and no city: the pin is asked about against الرياض, the city it is about to fill", async () => {
    farFromItsOwnCity();
    const { onChange, full, tree } = await search({ ...empty, fillsPlace: true });
    (rows(tree)[0].props!.onClick as () => void)();
    await tick();
    const q = dialog(render(full));
    expect(q?.title).toBe("الموقع بعيد عن المكان المختار");
    expect(q?.description).toContain("عن الرياض.");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("the project form (no fillsPlace) fills nothing, so it judges nothing against a city it does not have", async () => {
    farFromItsOwnCity();
    const { onChange, full, tree } = await search({ ...empty });
    (rows(tree)[0].props!.onClick as () => void)();
    await tick();
    expect(dialog(render(full))).toBeUndefined();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("a city the vocabulary does not have is no city to judge against: nothing is asked", async () => {
    sb.suggest.mockResolvedValue([{ id: "r1", name: "x", placeFormatted: "", place: "بلدة لا وجود لها", neighborhood: "" }]);
    sb.retrieve.mockResolvedValue({ ...result(JEDDAH_PIN, "بلدة لا وجود لها"), neighborhood: "" });
    const { onChange, full, tree } = await search({ ...empty, fillsPlace: true });
    (rows(tree)[0].props!.onClick as () => void)();
    await tick();
    expect(dialog(render(full))).toBeUndefined();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("with a city already picked, the pin is judged against THAT one, filled or not (the form fills only an empty city)", async () => {
    farFromItsOwnCity();
    const { onChange, full, tree } = await search({ lat: null, lng: null, city: "جدة", district: "", fillsPlace: true });
    (rows(tree)[0].props!.onClick as () => void)();
    await tick();
    // The pin IS in جدة: it fits the picked city, whatever the geocoder called the result.
    expect(dialog(render(full))).toBeUndefined();
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
