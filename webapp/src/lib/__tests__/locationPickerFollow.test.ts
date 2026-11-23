// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Where the picker's camera goes when its pin is taken away, run through the REAL LocationPicker (the app's PinMap, pin_map.dart's
 * `didUpdateWidget` and `_followPlace`).
 *
 * The same stand-in as locationPickerQuestions.test.ts, with no DOM: React's hooks are a small store that runs the component as a
 * function and its effects in declaration order, with React's dependency rule. Mapbox GL is a fake that records every flight, so
 * the camera that a real map would move is read here as `flights`; the geocoder is a `fetch` that names two districts of الرياض at
 * their own spots; the dialog is a marker whose buttons are pressed. Nothing makes a request.
 *
 * Found on Android in the app's pathwalk of 23 Nov 2026 and fixed there (the app's «after إزالة الدبوس the camera follows the
 * CURRENT place»): a draft with «الرياض / العليا» and a pin in العليا, the district changed to الملقا, «الدبوس بعيد عن المكان
 * الجديد» answered «إزالة الدبوس»: the pin went and the camera stayed over العليا. The picker follows a place change only when no
 * pin stands (the pin wins over the place), so the change itself flew nowhere, and nothing re-ran the follow when the pin went. The
 * site had the same effect, with the same dependencies.
 */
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
    /** The picker's first ref is its map's container, which a browser would fill with the element: here, anything. */
    attach() {
      const container = slots[0] as { current: unknown };
      container.current ??= {};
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

/** A stand-in for Mapbox GL: a map that records where it was told to fly. */
const gl = vi.hoisted(() => {
  const flights: { center: [number, number]; zoom: number }[] = [];
  class FakeMap {
    addControl() {}
    on() {}
    off() {}
    remove() {}
    resize() {}
    flyTo(o: { center: [number, number]; zoom: number }) {
      flights.push({ center: o.center, zoom: o.zoom });
    }
  }
  class FakeMarker {
    on() {}
    setLngLat() {
      return this;
    }
    addTo() {
      return this;
    }
    remove() {}
    getLngLat() {
      return { lat: 0, lng: 0 };
    }
  }
  class FakeControl {}
  return { flights, namespace: { Map: FakeMap, Marker: FakeMarker, NavigationControl: FakeControl, AttributionControl: FakeControl } };
});

vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, useRef: h.useRef, useState: h.useState, useCallback: h.useCallback, useEffect: h.useEffect };
});
vi.mock("@/lib/maps", async (original) => ({ ...(await original<object>()), mapsConfigured: () => true }));
vi.mock("@/lib/mapbox/gl", () => ({
  DEFAULT_CENTER: [46.67, 24.71],
  MAP_STYLE: "x",
  loadMapboxGL: () => Promise.resolve(gl.namespace),
}));
vi.mock("@/components/ui/Dialog", () => ({ Dialog: function DialogMarker() { return null; } }));
// The picker's resize waits a frame; here it does not wait.
vi.stubGlobal("window", { setTimeout: (fn: () => void) => void fn(), clearTimeout: () => {} });

import { LocationPicker } from "@/components/map/LocationPicker";
import { districtCentre, forgetDistrictSpots } from "@/lib/mapbox/placeGeo";
import { placeCentre } from "@/lib/cities";

type Props = Parameters<typeof LocationPicker>[0];
type El = { type?: { name?: string } | string; props?: Record<string, unknown> };

function render(p: Props) {
  h.begin();
  const tree = LocationPicker(p);
  h.attach();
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
/** Past a request that answers: the microtasks, a turn of the event loop, and the microtasks it released. */
const settle = async () => {
  await tick();
  await new Promise((r) => setTimeout(r, 0));
  await tick();
};
const dialog = (tree: unknown) =>
  all(tree, (el) => typeof el.type === "function" && el.type.name === "DialogMarker")[0]?.props as
    | { title: string; actions: { props: { children: { props: { onClick: () => void } }[] } } }
    | undefined;
/** «إبقاء الدبوس» is the first button (false); «إزالة الدبوس» the second (true). */
const answer = (q: NonNullable<ReturnType<typeof dialog>>, yes: boolean) => q.actions.props.children[yes ? 1 : 0].props.onClick();
/** The pin row's «إزالة» (the one `<button>` whose text it is), pressed. */
const pressRemove = (tree: unknown) => {
  const found = all(tree, (el) => el.type === "button" && el.props?.children === "إزالة");
  expect(found, "the pin row's «إزالة»").toHaveLength(1);
  (found[0].props!.onClick as () => void)();
};

// The geocoder names الملقا and العليا of الرياض at their own spots (longitude, latitude), as it answers a district.
const SPOTS: Record<string, [number, number]> = { الملقا: [46.5975, 24.799], العليا: [46.6845, 24.6931] };
/** Every request the geocoder was sent. */
const requests: string[] = [];
const reply = (url: string) => {
  const asked = decodeURIComponent(String(url));
  const name = Object.keys(SPOTS).find((n) => asked.includes(n));
  return new Response(JSON.stringify({ features: name ? [{ text: name, center: SPOTS[name] }] : [] }), { status: 200 });
};
const geocoder = () =>
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(String(url));
    return reply(url);
  });
/** A geocoder that holds every answer until the returned function is called. */
const held = () => {
  let open!: () => void;
  const opened = new Promise<void>((r) => (open = r));
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(String(url));
    await opened;
    return reply(url);
  });
  return open;
};

const OLAYA_PIN = { lat: 24.6931, lng: 46.6845 };

/**
 * The form around the picker: the props it holds, a render of them, and what its «إزالة» and «إزالة الدبوس» do (the form's own
 * `setLat(null); setLng(null)`).
 */
function form(initial: { city: string; district: string; lat: number | null; lng: number | null }) {
  const props: Props = {
    ...initial,
    onChange: (p) => {
      props.lat = p.lat;
      props.lng = p.lng;
    },
    onClear: () => {
      props.lat = null;
      props.lng = null;
    },
  };
  return { props, show: () => render({ ...props }) };
}

/** Mounts the picker and lets its map be made, as the browser would after the script loads. */
async function mounted(f: ReturnType<typeof form>) {
  f.show();
  await settle();
  const tree = f.show();
  await settle();
  gl.flights.length = 0;
  return tree;
}

beforeEach(() => {
  h.reset();
  gl.flights.length = 0;
  requests.length = 0;
  forgetDistrictSpots();
  geocoder();
});

describe("the camera follows the place when its pin is taken away (the app's PinMap.didUpdateWidget)", () => {
  it("«إزالة الدبوس» after the district changed under the pin: the camera goes to the CURRENT district's spot, not the old one", async () => {
    const f = form({ city: "الرياض", district: "العليا", ...OLAYA_PIN });
    await mounted(f);
    // The district changes to الملقا under the pin in العليا: «الدبوس بعيد عن المكان الجديد».
    f.props.district = "الملقا";
    f.show();
    await settle();
    const q = dialog(f.show());
    expect(q?.title).toBe("الدبوس بعيد عن المكان الجديد");
    expect(gl.flights, "the pin was still there: it wins over the place").toEqual([]);
    answer(q!, true);
    await settle();
    expect(f.props.lat, "«إزالة الدبوس» took the pin off").toBeNull();
    f.show();
    await settle();
    expect(gl.flights, "the pin is gone and the camera stayed where it was").toHaveLength(1);
    expect(gl.flights[0].center, "الملقا, the CURRENT district, [longitude, latitude]").toEqual([46.5975, 24.799]);
    expect(gl.flights[0].zoom).toBe(13.4);
  });

  it("«إبقاء الدبوس» moves nothing: the pin stands, so the place does not move the camera", async () => {
    const f = form({ city: "الرياض", district: "العليا", ...OLAYA_PIN });
    await mounted(f);
    f.props.district = "الملقا";
    f.show();
    await settle();
    answer(dialog(f.show())!, false);
    await settle();
    f.show();
    await settle();
    expect(f.props.lat).toBe(OLAYA_PIN.lat);
    expect(gl.flights).toEqual([]);
  });

  it("«إزالة» on the pin row, with no place change: the camera goes to the place's own spot", async () => {
    const f = form({ city: "الرياض", district: "العليا", lat: 24.7, lng: 46.69 });
    const tree = await mounted(f);
    expect(gl.flights, "mounted over its pin: no flight").toEqual([]);
    pressRemove(tree);
    expect(f.props.lat).toBeNull();
    f.show();
    await settle();
    expect(gl.flights).toHaveLength(1);
    expect(gl.flights[0].center).toEqual([46.6845, 24.6931]);
  });

  it("a city and no district: the camera goes to the city's frame", async () => {
    const f = form({ city: "الرياض", district: "", lat: 24.7, lng: 46.69 });
    const tree = await mounted(f);
    pressRemove(tree);
    f.show();
    await settle();
    const frame = placeCentre("الرياض")!;
    expect(gl.flights).toEqual([{ center: [frame[1], frame[0]], zoom: frame[2] }]);
  });

  it("a pin that stands makes the place's change cost nothing: no lookup is made for a camera that will not move", async () => {
    // No way to remove the pin (no `onClear`), so the place-changed question is not asked either: the follow is the only reader.
    const f = form({ city: "الرياض", district: "العليا", ...OLAYA_PIN });
    delete f.props.onClear;
    await mounted(f);
    requests.length = 0;
    f.props.district = "الملقا";
    f.show();
    await settle();
    expect(requests, "the pin wins over the place: the lookup is not made").toEqual([]);
    expect(gl.flights).toEqual([]);
  });

  it("a pin that only MOVES is no pin taken away: the camera is not yanked back to the place mid-drag", async () => {
    const f = form({ city: "الرياض", district: "العليا", ...OLAYA_PIN });
    await mounted(f);
    f.props.lat = 24.7;
    f.props.lng = 46.7;
    f.show();
    await settle();
    f.props.lat = 24.71;
    f.props.lng = 46.71;
    f.show();
    await settle();
    expect(gl.flights).toEqual([]);
  });

  it("a pin PLACED where there was none does not fly either (it is the pin that is the answer now)", async () => {
    const f = form({ city: "الرياض", district: "العليا", lat: null, lng: null });
    await mounted(f);
    // With no pin the camera follows the place: that flight is the existing behaviour, and is not what is asked here.
    gl.flights.length = 0;
    f.props.lat = 24.7;
    f.props.lng = 46.69;
    f.show();
    await settle();
    expect(gl.flights).toEqual([]);
  });

  it("a pin placed while the place was being looked up: the lookup's answer is dropped, the pin wins", async () => {
    const f = form({ city: "الرياض", district: "العليا", ...OLAYA_PIN });
    const tree = await mounted(f);
    // The geocoder answers late: «إزالة» starts the follow, and a new pin is placed before the answer comes.
    forgetDistrictSpots();
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    vi.stubGlobal("fetch", async (url: string) => {
      await slow;
      const name = Object.keys(SPOTS).find((n) => decodeURIComponent(String(url)).includes(n));
      return new Response(JSON.stringify({ features: name ? [{ text: name, center: SPOTS[name] }] : [] }), { status: 200 });
    });
    pressRemove(tree);
    f.show();
    await tick();
    f.props.lat = 24.72;
    f.props.lng = 46.7;
    f.show();
    release();
    await settle();
    expect(gl.flights).toEqual([]);
  });
});

describe("the follow flies at most ONCE per update, and a district is asked for once (the app's dea44d977, F1 and F2)", () => {
  it("F2: ONE update that removes the pin AND changes the district: one flight, one request", async () => {
    // The pin's own district's spot is cached already (the place-changed question had asked it).
    await districtCentre("الرياض", "العليا");
    const f = form({ city: "الرياض", district: "العليا", ...OLAYA_PIN });
    await mounted(f);
    requests.length = 0;
    f.props.district = "الملقا";
    f.props.lat = null;
    f.props.lng = null;
    f.show();
    await settle();
    expect(gl.flights, "two flights to the same spot").toHaveLength(1);
    expect(gl.flights[0].center).toEqual([46.5975, 24.799]);
    expect(requests, "two requests for one district").toHaveLength(1);
  });

  it("F2: a place change while the map is still being made follows ONCE when the map is ready, with one request", async () => {
    const f = form({ city: "الرياض", district: "", lat: null, lng: null });
    f.show();
    // The map is not made yet (the loader answers after this turn): the place changes, and changes again.
    f.props.district = "العليا";
    f.show();
    f.props.district = "الملقا";
    f.show();
    expect(requests, "a lookup was started for a map that is not there").toEqual([]);
    await settle();
    f.show();
    await settle();
    expect(gl.flights, "one flight, to the place as it is now").toHaveLength(1);
    expect(gl.flights[0].center).toEqual([46.5975, 24.799]);
    expect(requests).toHaveLength(1);
  });

  it("F2: the place-changed question and the follow ask for the SAME district while it is out: one request, the follow joins it", async () => {
    const f = form({ city: "الرياض", district: "العليا", ...OLAYA_PIN });
    await mounted(f);
    requests.length = 0;
    const release = held();
    // The district changes under the pin: the question asks for الملقا's spot, which is out.
    f.props.district = "الملقا";
    f.show();
    await tick();
    expect(requests).toHaveLength(1);
    // The author takes the pin off before the answer comes: the follow wants the same spot.
    pressRemove(f.show());
    f.show();
    await tick();
    expect(requests, "the follow started its own request for a district being looked up").toHaveLength(1);
    release();
    await settle();
    expect(gl.flights).toHaveLength(1);
    expect(gl.flights[0].center).toEqual([46.5975, 24.799]);
    expect(dialog(f.show()), "the question was about a pin that is gone").toBeUndefined();
  });

  it("F1: a NEW PIN placed while the spot is still being looked up is not flown away from", async () => {
    const f = form({ city: "الرياض", district: "الملقا", lat: 24.8, lng: 46.6 });
    const tree = await mounted(f);
    requests.length = 0;
    const release = held();
    pressRemove(tree);
    f.show();
    await tick();
    expect(requests, "the spot was not cached, so the follow is waiting on the geocoder").toHaveLength(1);
    // The author places a new pin while the lookup is out.
    f.props.lat = 24.801;
    f.props.lng = 46.601;
    f.show();
    release();
    await settle();
    f.show();
    await settle();
    expect(f.props.lat).toBe(24.801);
    expect(gl.flights, "the camera flew away from the pin the author had just placed").toEqual([]);
    expect(requests).toHaveLength(1);
  });
});
