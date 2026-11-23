// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The place-changed question, run through the REAL LocationPicker (the app's `_recheckPin`, location_picker.dart).
 *
 * Why a hook store and not a DOM: there is no DOM here, and what is under test is WHEN the picker asks, which is a matter
 * of its effects and their order. React's hooks are stood in by a tiny store that runs the component as a function and
 * runs its effects after each render in declaration order, with React's dependency rule. Mapbox GL never loads (the map
 * stays null), the Dialog is a marker whose props are read and whose buttons are pressed, and nothing makes a request (a
 * place with no district never geocodes; `fetch` throws for anything else).
 *
 * Found by the Opus review of the maps batch (23 Nov 2026, S1): a restored property draft asked «الدبوس بعيد عن المكان
 * الجديد» on page load, because the picker is already mounted behind the step when the draft's place and pin arrive in one
 * update. The app never asks there: its form is a PageView that disposes the pages it is not on, so the picker is built
 * after the restore.
 */
import { describe, expect, it, vi } from "vitest";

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

vi.mock("react", async (original) => {
  const real = await original<typeof import("react")>();
  return { ...real, useRef: h.useRef, useState: h.useState, useCallback: h.useCallback, useEffect: h.useEffect };
});
vi.mock("@/lib/maps", async (original) => ({ ...(await original<object>()), mapsConfigured: () => true }));
vi.mock("@/lib/mapbox/gl", () => ({ DEFAULT_CENTER: [46.67, 24.71], MAP_STYLE: "x", loadMapboxGL: () => new Promise(() => {}) }));
vi.mock("@/components/ui/Dialog", () => ({ Dialog: function DialogMarker() { return null; } }));
vi.stubGlobal("fetch", () => {
  throw new Error("a test made a request it was not told about");
});

import { LocationPicker } from "@/components/map/LocationPicker";

type Props = Parameters<typeof LocationPicker>[0];

function render(p: Props) {
  h.begin();
  const tree = LocationPicker(p);
  h.flush();
  return tree;
}

interface Asked {
  title: string;
  open: boolean;
  description: string;
  onClose: () => void;
  actions: { props: { children: { props: { onClick: () => void } }[] } };
}
/** The Dialog marker's props, wherever it sits in the returned tree; null when the picker asked nothing. */
function asked(tree: unknown): Asked | null {
  const walk = (n: unknown): Asked | null => {
    if (!n || typeof n !== "object") return null;
    if (Array.isArray(n)) {
      for (const c of n) {
        const f = walk(c);
        if (f) return f;
      }
      return null;
    }
    const el = n as { type?: { name?: string }; props?: Record<string, unknown> };
    if (el.type && el.type.name === "DialogMarker") return el.props as unknown as Asked;
    return el.props ? walk(el.props.children) : null;
  };
  return walk(tree);
}
/** «إبقاء الدبوس» is the first button (the safe answer, false); «إزالة الدبوس» the second (true). */
const press = (q: Asked, yes: boolean) => q.actions.props.children[yes ? 1 : 0].props.onClick();
const tick = async () => {
  for (let k = 0; k < 20; k++) await Promise.resolve();
};

const RIYADH = { lat: 24.7136, lng: 46.6753 };
const MAKKAH_SIDE = { lat: 21.4858, lng: 39.1925 };
const DAMMAM = { lat: 26.4207, lng: 50.0888 };
const QUESTION = "الدبوس بعيد عن المكان الجديد";

describe("the place-changed question asks only of the pin that stood BEFORE the place changed", () => {
  it("CONTROL: the place changes under a pin that stands (the legitimate case): asked, naming how far", async () => {
    h.reset();
    const onClear = vi.fn();
    const base = { onChange: () => {}, onClear };
    render({ ...base, ...RIYADH, city: "الرياض", district: "" });
    render({ ...base, ...RIYADH, city: "جدة", district: "" });
    await tick();
    const q = asked(render({ ...base, ...RIYADH, city: "جدة", district: "" }));
    expect(q?.title).toBe(QUESTION);
    expect(q?.open).toBe(true);
    expect(q?.description).toMatch(/^الدبوس الحالي يبعد بنحو \d+ كم عن جدة\. هل تريد إزالته وتحديد الموقع من جديد؟$/);
  });

  it("CONTROL: a picker built AFTER the restore (as the app's PageView builds the location step) asks nothing", async () => {
    h.reset();
    render({ onChange: () => {}, onClear: () => {}, ...RIYADH, city: "جدة", district: "" });
    await tick();
    expect(asked(render({ onChange: () => {}, onClear: () => {}, ...RIYADH, city: "جدة", district: "" }))).toBeNull();
  });

  it("THE RESTORE: mounted empty (the form's hidden step panel), then place AND pin set in one batch (readDraft's effect): nothing is asked", async () => {
    h.reset();
    const base = { onChange: () => {}, onClear: () => {} };
    render({ ...base, lat: null, lng: null, city: "", district: "" });
    render({ ...base, ...RIYADH, city: "جدة", district: "" });
    await tick();
    expect(asked(render({ ...base, ...RIYADH, city: "جدة", district: "" })), "a restored pin 845 km from the restored city").toBeNull();
  });

  it("a pin MOVED in the same update as the place (a chosen result filling the city and the pin together) is not asked about either", async () => {
    h.reset();
    const base = { onChange: () => {}, onClear: () => {} };
    render({ ...base, ...RIYADH, city: "الرياض", district: "" });
    // The pin the author kept with «تثبيت هنا» for جدة, far from it: judged when it was placed, not again with the place.
    render({ ...base, ...DAMMAM, city: "جدة", district: "" });
    await tick();
    expect(asked(render({ ...base, ...DAMMAM, city: "جدة", district: "" }))).toBeNull();
  });

  it("a pin that moved in ONE coordinate only (the same latitude, or the same longitude) in the same update as the place is not asked about either", async () => {
    for (const moved of [{ lat: RIYADH.lat, lng: 50.0888 }, { lat: 26.4207, lng: RIYADH.lng }]) {
      h.reset();
      const base = { onChange: () => {}, onClear: () => {} };
      render({ ...base, ...RIYADH, city: "الرياض", district: "" });
      render({ ...base, ...moved, city: "جدة", district: "" });
      await tick();
      expect(asked(render({ ...base, ...moved, city: "جدة", district: "" })), JSON.stringify(moved)).toBeNull();
    }
  });

  it("after a restore the pin STANDS: the next change of place under it is asked about (the pin it saw is recorded)", async () => {
    h.reset();
    const base = { onChange: () => {}, onClear: () => {} };
    render({ ...base, lat: null, lng: null, city: "", district: "" });
    render({ ...base, ...RIYADH, city: "الرياض", district: "" }); // the restore
    await tick();
    expect(asked(render({ ...base, ...RIYADH, city: "الرياض", district: "" }))).toBeNull();
    render({ ...base, ...RIYADH, city: "جدة", district: "" }); // the author changes the city
    await tick();
    expect(asked(render({ ...base, ...RIYADH, city: "جدة", district: "" }))?.title).toBe(QUESTION);
  });

  it("the form gave no way to remove the pin: nothing is asked (as before)", async () => {
    h.reset();
    render({ onChange: () => {}, ...RIYADH, city: "الرياض", district: "" });
    render({ onChange: () => {}, ...RIYADH, city: "جدة", district: "" });
    await tick();
    expect(asked(render({ onChange: () => {}, ...RIYADH, city: "جدة", district: "" }))).toBeNull();
  });
});

describe("the picker's own guard after the dialog: «إزالة الدبوس» removes the pin only if the pin and the place are still the ones asked about", () => {
  /** Opens the question over Riyadh's pin with جدة picked, and returns what the test needs to move things under it. */
  async function opened() {
    h.reset();
    const onClear = vi.fn();
    const base = { onChange: () => {}, onClear };
    render({ ...base, ...RIYADH, city: "الرياض", district: "" });
    render({ ...base, ...RIYADH, city: "جدة", district: "" });
    await tick();
    const q = asked(render({ ...base, ...RIYADH, city: "جدة", district: "" }))!;
    expect(q.title).toBe(QUESTION);
    return { base, onClear, q };
  }

  it("CONTROL: nothing moved while it was open: «إزالة الدبوس» takes the pin off, once", async () => {
    const { onClear, q } = await opened();
    press(q, true);
    await tick();
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("«إبقاء الدبوس» keeps it", async () => {
    const { onClear, q } = await opened();
    press(q, false);
    await tick();
    expect(onClear).not.toHaveBeenCalled();
  });

  it("the CITY changed meanwhile (to one the pin fits, so no newer question replaced this one): the old answer removes nothing", async () => {
    const { base, onClear, q } = await opened();
    // الرياض again: the pin fits it, so the effect asks nothing and this dialog is still the one open.
    expect(asked(render({ ...base, ...RIYADH, city: "الرياض", district: "" }))?.title).toBe(QUESTION);
    press(q, true);
    await tick();
    expect(onClear, "the author picked another city while the question was open").not.toHaveBeenCalled();
  });

  it("the PIN moved meanwhile: the old answer removes nothing", async () => {
    const { base, onClear, q } = await opened();
    render({ ...base, ...MAKKAH_SIDE, city: "جدة", district: "" });
    press(q, true);
    await tick();
    expect(onClear, "the author placed a newer pin while the question was open").not.toHaveBeenCalled();
  });
});
