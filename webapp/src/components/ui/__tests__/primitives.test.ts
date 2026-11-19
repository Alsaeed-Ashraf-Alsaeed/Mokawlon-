// منصة مقاولون — the ui/ primitives the site's 2026 look is built from (19 Nov 2026): each decision as a function, and
// each component's markup as the server draws it, the way the site's other component tests render (react-dom/server).
import { describe, expect, it } from "vitest";
import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  dialogMotion,
  magneticOffset,
  morphAccepts,
  morphNext,
  rovingIndex,
  sheetMotion,
  tiltFromPointer,
  trapFocus,
  type MorphEvent,
  type MorphState,
} from "../logic";
import { createToastStore, TOAST_DURATION } from "../toastStore";
import { cssLengthPx } from "../cssLength";
import { MorphButton } from "../MorphButton";
import { Marquee } from "../Marquee";
import { Skeleton, SkeletonList } from "../Skeleton";
import { Tabs } from "../Tabs";
import { GlassBar } from "../GlassBar";
import { TiltCard } from "../TiltCard";
import { Magnetic } from "../Magnetic";
import { Sheet } from "../Sheet";
import { Dialog } from "../Dialog";
import { Chip } from "../Chip";
import { SPRING } from "@/lib/motion";

describe("the morphing button: label → spinner → ✓ with its message", () => {
  it("only a running action ends, a press starts one only from rest, and reset always returns to rest", () => {
    const states: MorphState[] = ["idle", "busy", "done", "error"];
    const events: MorphEvent[] = ["start", "succeed", "fail", "settle", "reset"];
    const table = Object.fromEntries(states.map((s) => [s, events.map((e) => morphNext(s, e)).join(" ")]));
    expect(table).toEqual({
      idle: "busy idle idle idle idle",
      busy: "busy done error busy idle",
      done: "done done done idle idle",
      error: "error error error idle idle",
    });
    expect(states.filter(morphAccepts)).toEqual(["idle"]);
  });

  type El = ReactElement<Record<string, unknown>>;
  const button = (state: MorphState, onClick?: () => void) =>
    MorphButton({ state, doneLabel: "تم الحفظ", busyLabel: "جارٍ الحفظ…", children: "حفظ", onClick }) as El;

  it("a press while busy or while ✓ shows is not a second action; at rest it is the action", () => {
    for (const state of ["busy", "done", "error"] as MorphState[]) {
      let pressed = 0;
      let prevented = 0;
      (button(state, () => pressed++).props.onClick as (e: unknown) => void)({ preventDefault: () => prevented++ });
      expect([state, pressed, prevented]).toEqual([state, 0, 1]);
    }
    let pressed = 0;
    (button("idle", () => pressed++).props.onClick as (e: unknown) => void)({ preventDefault: () => {} });
    expect(pressed).toBe(1);
  });

  it("is aria-disabled (focus stays) rather than disabled while it works, and says each state once", () => {
    const html = (s: MorphState) => renderToStaticMarkup(createElement(MorphButton, { state: s, doneLabel: "تم الحفظ", busyLabel: "جارٍ الحفظ…", children: "حفظ" }));
    expect(html("idle")).not.toMatch(/aria-disabled|aria-busy|disabled=""/);
    expect(html("busy")).toMatch(/data-state="busy" aria-disabled="true" aria-busy="true"/);
    expect(html("busy")).not.toContain('disabled=""');
    expect(html("busy")).toContain('<span class="sr-only" aria-live="polite">جارٍ الحفظ…</span>');
    expect(html("done")).toContain('<span class="sr-only" aria-live="polite">تم الحفظ</span>');
    expect(html("done")).toContain('class="check-draw"');
    expect(html("idle")).not.toContain("check-draw");
    // Every face is in the one grid cell from the first paint, so the width never changes as it morphs.
    expect(html("idle").match(/col-start-1 row-start-1/g)).toHaveLength(3);
  });
});

describe("keyboard", () => {
  it("Tab is held inside a modal: round at each edge, the browser's own move in between", () => {
    expect([trapFocus(2, 3, false), trapFocus(0, 3, true), trapFocus(1, 3, false), trapFocus(1, 3, true)]).toEqual([0, 2, null, null]);
    // From the panel itself (focus outside every control): Tab to the first, Shift+Tab to the last.
    expect([trapFocus(-1, 3, false), trapFocus(-1, 3, true)]).toEqual([0, 2]);
    expect(trapFocus(0, 0, false)).toBeNull();
  });

  it("the arrows move in reading order: ArrowLeft is next in this right-to-left document", () => {
    expect([rovingIndex(0, "ArrowLeft", 3, true), rovingIndex(0, "ArrowRight", 3, true), rovingIndex(2, "ArrowLeft", 3, true)]).toEqual([1, 2, 0]);
    expect([rovingIndex(0, "ArrowRight", 3, false), rovingIndex(0, "ArrowLeft", 3, false)]).toEqual([1, 2]);
    expect([rovingIndex(1, "Home", 3, true), rovingIndex(1, "End", 3, true), rovingIndex(1, "Enter", 3, true)]).toEqual([0, 2, null]);
  });
});

describe("pointer", () => {
  const box = { left: 100, top: 50, width: 200, height: 100 };
  it("a tilt leans toward the pointer, at most max degrees, and the light follows it", () => {
    expect(tiltFromPointer(200, 100, box, 6)).toEqual({ rx: 0, ry: 0, spotX: 50, spotY: 50 });
    expect(tiltFromPointer(100, 50, box, 6)).toEqual({ rx: 6, ry: -6, spotX: 0, spotY: 0 });
    // Outside the box: clamped to its edge, never past max.
    expect(tiltFromPointer(900, 900, box, 6)).toEqual({ rx: -6, ry: 6, spotX: 100, spotY: 100 });
  });

  it("a magnet leans a share of the way and never further than its cap", () => {
    expect(magneticOffset(200, 100, box, 0.3, 10)).toEqual({ x: 0, y: 0 });
    expect(magneticOffset(220, 100, box, 0.3, 10)).toEqual({ x: 6, y: 0 });
    const far = magneticOffset(400, 300, box, 0.3, 10);
    expect(Math.round(Math.hypot(far.x, far.y))).toBe(10);
  });
});

describe("sheets and dialogs arrive on the sheet spring, and only fade under reduced motion", () => {
  it("a side sheet comes from the reading-start side (the right), a bottom sheet from below", () => {
    expect(sheetMotion("side", false)).toMatchObject({ initial: { x: "100%" }, animate: { x: 0 }, exit: { x: "100%" }, transition: SPRING.sheet });
    expect(sheetMotion("side", false, false).initial).toEqual({ x: "-100%" });
    expect(sheetMotion("bottom", false)).toMatchObject({ initial: { y: "100%" }, animate: { y: 0 } });
  });

  it("reduced motion: opacity alone, nothing travels or scales", () => {
    for (const m of [sheetMotion("side", true), sheetMotion("bottom", true), dialogMotion(true)]) {
      expect(Object.keys(m.initial)).toEqual(["opacity"]);
      expect(Object.keys(m.animate)).toEqual(["opacity"]);
    }
    expect(dialogMotion(false).initial).toMatchObject({ scale: 0.94 });
  });

  it("draw nothing on the server: a modal is portalled to <body> once the page is live", () => {
    expect(renderToStaticMarkup(createElement(Sheet, { open: true, onClose: () => {}, title: "الفلاتر", children: "x" }))).toBe("");
    expect(renderToStaticMarkup(createElement(Dialog, { open: true, onClose: () => {}, title: "تأكيد" }))).toBe("");
  });
});

describe("toasts", () => {
  const clock = () => {
    const pending: Array<{ at: number; run: () => void; live: boolean }> = [];
    let now = 0;
    return {
      schedule: (run: () => void, ms: number) => {
        const t = { at: now + ms, run, live: true };
        pending.push(t);
        return () => {
          t.live = false;
        };
      },
      advance(ms: number) {
        now += ms;
        for (const t of pending.filter((p) => p.live && p.at <= now)) {
          t.live = false;
          t.run();
        }
      },
    };
  };

  it("each leaves on its own after its tone's time; a refusal stays longest", () => {
    const c = clock();
    const store = createToastStore({ schedule: c.schedule });
    store.push("تم الحفظ");
    store.push("تعذر الحفظ", { tone: "error" });
    expect(TOAST_DURATION.error).toBeGreaterThan(TOAST_DURATION.success);
    c.advance(TOAST_DURATION.success);
    expect(store.snapshot().map((t) => t.message)).toEqual(["تعذر الحفظ"]);
    c.advance(TOAST_DURATION.error);
    expect(store.snapshot()).toEqual([]);
  });

  it("at most three show, the oldest leaving first; the same sentence twice is one toast; 0 stays until closed", () => {
    const c = clock();
    const store = createToastStore({ max: 3, schedule: c.schedule });
    for (const m of ["أ", "ب", "ج", "د"]) store.push(m);
    expect(store.snapshot().map((t) => t.message)).toEqual(["ب", "ج", "د"]);
    store.push("ج");
    expect(store.snapshot().map((t) => t.message)).toEqual(["ب", "د", "ج"]);
    const kept = store.push("يبقى", { duration: 0 });
    c.advance(60_000);
    expect(store.snapshot().map((t) => t.message)).toEqual(["يبقى"]);
    store.dismiss(kept);
    expect(store.snapshot()).toEqual([]);
  });

  it("the snapshot changes identity only when the list does, and listeners hear each change", () => {
    const store = createToastStore({ schedule: () => () => {} });
    let heard = 0;
    const off = store.subscribe(() => heard++);
    const before = store.snapshot();
    expect(store.snapshot()).toBe(before);
    store.dismiss(999);
    expect([store.snapshot() === before, heard]).toEqual([true, 0]);
    store.push("تم");
    expect([store.snapshot() === before, heard]).toEqual([false, 1]);
    off();
    store.push("ثانية");
    expect(heard).toBe(1);
  });
});

describe("markup the server draws", () => {
  it("a marquee: the list twice, the second copy hidden and inert, so each item is heard and tabbed to once", () => {
    const html = renderToStaticMarkup(createElement(Marquee, { items: ["الرياض", "جدة"], label: "المدن", seconds: 30 }));
    expect(html).toMatch(/^<div role="region" aria-label="المدن" class="marquee-mask/);
    expect(html).toContain('style="animation-duration:30s"');
    expect(html.match(/<ul /g)).toHaveLength(2);
    expect(html).toMatch(/<ul class="[^"]*" aria-hidden="true" inert="" data-copy="">/);
    expect(html.match(/الرياض/g)).toHaveLength(2);
  });

  it("skeletons: every piece hidden from a screen reader, the list announced once", () => {
    expect(renderToStaticMarkup(createElement(Skeleton, { shape: "circle" }))).toBe('<span aria-hidden="true" class="skeleton block rounded-full aspect-square "></span>');
    const list = renderToStaticMarkup(createElement(SkeletonList, { count: 3 }));
    expect(list.startsWith('<div role="status"')).toBe(true);
    expect(list.match(/جارٍ التحميل…/g)).toHaveLength(1);
    expect(list.match(/class="panel block/g)).toHaveLength(3);
  });

  it("tabs as buttons: a tablist with the chosen tab the one stop in the tab order", () => {
    const html = renderToStaticMarkup(
      createElement(Tabs, { label: "نوع العرض", value: "rent", items: [{ key: "sale", label: "للبيع" }, { key: "rent", label: "للإيجار", count: 12 }], onChange: () => {} }),
    );
    expect(html).toMatch(/^<div role="tablist" aria-label="نوع العرض"/);
    expect(html).toMatch(/role="tab" aria-selected="false" tabindex="-1"[^>]*>.*للبيع/);
    expect(html).toMatch(/role="tab" aria-selected="true" tabindex="0"[^>]*>.*للإيجار/);
    // One indicator, under the chosen tab only.
    expect(html.match(/aria-hidden="true" class="absolute inset-0 rounded-full bg-accent/g)).toHaveLength(1);
    expect(html).toContain(">12<");
  });

  it("tabs as links: a nav, the chosen link aria-current", () => {
    const html = renderToStaticMarkup(
      createElement(Tabs, { label: "العرض", value: "a", items: [{ key: "a", label: "أ", href: "/x?o=a" }, { key: "b", label: "ب", href: "/x?o=b" }] }),
    );
    expect(html).toMatch(/^<nav aria-label="العرض"/);
    expect(html).toMatch(/aria-current="page"[^>]*href="\/x\?o=a"|href="\/x\?o=a"[^>]*aria-current="page"/);
    expect(html).not.toContain('role="tab"');
  });

  it("a chip says its state, and its ✓'s slot is always there, so pressing it reflows nothing", () => {
    const on = renderToStaticMarkup(createElement(Chip, { pressed: true, onPressedChange: () => {}, children: "مفروش" }));
    const off = renderToStaticMarkup(createElement(Chip, { pressed: false, onPressedChange: () => {}, children: "مفروش" }));
    expect(on).toContain('aria-pressed="true"');
    expect(off).toContain('aria-pressed="false"');
    expect(off.match(/<svg/g)).toHaveLength(1);
  });

  it("pointer effects are off on the server and for a pointer that is not fine: a plain surface", () => {
    const tilt = renderToStaticMarkup(createElement(TiltCard, { children: "x" }));
    expect(tilt).not.toMatch(/\btilt\b|\bspotlight\b/);
    const magnet = renderToStaticMarkup(createElement(Magnetic, { children: "x" }));
    expect(magnet).not.toContain("magnetic");
  });

  it("a glass bar: a marker above it and a sticky bar that is not stuck until the browser says so", () => {
    const html = renderToStaticMarkup(createElement(GlassBar, { children: "filters" }));
    expect(html).toMatch(/^<span aria-hidden="true" class="block h-px"><\/span><div class="group\/bar sticky top-\[var\(--header-h\)\] z-30/);
    expect(html).not.toContain("data-stuck");
    expect(html).toContain("opacity-0");
  });

  it("a CSS length as pixels, for script that must agree with a token", () => {
    expect([cssLengthPx("4.5rem"), cssLengthPx(" 72px "), cssLengthPx("2em", 10), cssLengthPx("calc(1px)"), cssLengthPx("")]).toEqual([72, 72, 20, 0, 0]);
  });
});

// The element type the helpers return is a real React element (not a string), so the press test above reads a prop.
it("MorphButton returns an element", () => {
  expect(isValidElement(MorphButton({ state: "idle", doneLabel: "تم", children: "x" }))).toBe(true);
});
