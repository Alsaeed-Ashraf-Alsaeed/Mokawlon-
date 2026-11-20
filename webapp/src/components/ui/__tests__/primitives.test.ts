// منصة مقاولون — the ui/ primitives the site's 2026 look is built from (19 Nov 2026): each decision as a function, and
// each component's markup as the server draws it, the way the site's other component tests render (react-dom/server).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  dialogMotion,
  focusOrphaned,
  isToastKey,
  toastKeyTarget,
  magneticOffset,
  morphAccepts,
  morphNext,
  rovingIndex,
  barSticks,
  STICKY_SHARE,
  sheetMotion,
  tiltFromPointer,
  trapFocus,
  type MorphEvent,
  type MorphState,
} from "../logic";
import { createToastStore, TOAST_DURATION, TOAST_RESUME_MIN, type ToastCloseReason } from "../toastStore";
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
    // Every face is in the one grid cell from the first paint, so the width never changes as it morphs — the ✓ too,
    // which widened the button by its 18px and the gap when it was drawn only on arrival.
    expect(html("idle").match(/col-start-1 row-start-1/g)).toHaveLength(3);
    for (const s of ["idle", "busy", "error"] as MorphState[]) expect(html(s), s).toMatch(/<svg width="18" height="18"[^>]*><path d="m5 12\.5 4\.5 4\.5L19 7"><\/path><\/svg>تم الحفظ<\/span>/);
  });

  // The app's buttons say what they are doing («جارٍ الإرسال…», «جارٍ رفع الصور…»); asked, the busy face says it too.
  it("asked, the busy face shows its words beside the spinner, in the one cell from the first paint; by default the spinner alone", () => {
    const html = (s: MorphState, showBusyLabel?: boolean) =>
      renderToStaticMarkup(createElement(MorphButton, { state: s, doneLabel: "تم الإرسال", busyLabel: "جارٍ الإرسال…", children: "إرسال", showBusyLabel }));
    const busyFace = (markup: string) => /<span aria-hidden="true" class="(col-start-1 row-start-1 [^"]*)"><span aria-hidden="true" class="inline-block shrink-0 animate-spin[^"]*"><\/span>([^<]*)<\/span>/.exec(markup);
    const shown = busyFace(html("busy", true));
    expect(shown?.[2]).toBe("جارٍ الإرسال…");
    expect(shown?.[1]).not.toMatch(/opacity-0/);
    // At rest the words are already in the cell, faded and lowered: the button is their width before the press.
    const resting = busyFace(html("idle", true));
    expect(resting?.[2]).toBe("جارٍ الإرسال…");
    expect(resting?.[1]).toMatch(/pointer-events-none opacity-0 translate-y-3/);
    // Opacity and the moves only, as every face: Tailwind v4 writes translate and scale as properties of their own, so the
    // list names them, or the lift and the rise land in one frame (V14).
    expect(resting?.[1]).toMatch(/transition-\[opacity,transform,translate,scale\]/);
    // Today's default: the spinner alone on the face, the words in the live region only.
    for (const s of ["idle", "busy"] as MorphState[]) expect(busyFace(html(s))?.[2], s).toBe("");
    expect(html("busy")).toContain('<span class="sr-only" aria-live="polite">جارٍ الإرسال…</span>');
    expect(html("busy", true).match(/جارٍ الإرسال…/g)).toHaveLength(2);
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
      now: () => now,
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

  // The inbox's «تم حذف الإشعار» with «تراجع» (notifications_page.dart: a 4-second undo; the delete goes out only when
  // the bar closes un-actioned).
  const undoToast = (store: ReturnType<typeof createToastStore>, why: ToastCloseReason[], ran: { n: number }, message = "تم حذف الإشعار") =>
    store.push(message, { tone: "info", duration: 4000, action: { label: "تراجع", onAction: () => ran.n++ }, onClose: (r) => why.push(r) });

  it("an action is offered while the toast shows: pressed, it runs once and closes it; after it has gone, nothing runs", () => {
    const c = clock();
    const store = createToastStore({ schedule: c.schedule, now: c.now });
    const why: ToastCloseReason[] = [];
    const ran = { n: 0 };
    const id = undoToast(store, why, ran);
    expect(store.snapshot()[0].action?.label).toBe("تراجع");
    store.act(id);
    store.act(id);
    expect([ran.n, why, store.snapshot()]).toEqual([1, ["action"], []]);
    const late = undoToast(store, why, ran);
    c.advance(4000);
    store.act(late);
    expect([ran.n, why]).toEqual([1, ["action", "timeout"]]);
    // A toast with no action has nothing to run, and pressing at it does not close it.
    const plain = store.push("تم الحفظ");
    store.act(plain);
    expect(store.snapshot().map((t) => [t.message, t.action])).toEqual([["تم الحفظ", undefined]]);
  });

  it("onClose says how each left, once: run out, closed, the same sentence again, pushed out by newer ones", () => {
    const c = clock();
    const store = createToastStore({ max: 3, schedule: c.schedule, now: c.now });
    const why: Record<string, ToastCloseReason[]> = {};
    const tell = (m: string) => ({ onClose: (r: ToastCloseReason) => (why[m] ??= []).push(r) });
    store.push("انتهى", { duration: 100, ...tell("انتهى") });
    c.advance(100);
    const shut = store.push("أُغلق", tell("أُغلق"));
    store.dismiss(shut);
    store.dismiss(shut);
    store.push("مكرر", tell("مكرر"));
    store.push("مكرر", tell("مكرر2"));
    for (const m of ["ب", "ج", "د"]) store.push(m);
    c.advance(60_000);
    expect(why).toEqual({ انتهى: ["timeout"], "أُغلق": ["dismissed"], مكرر: ["replaced"], مكرر2: ["replaced"] });
  });

  it("one still offering its action is the last a newer toast pushes out", () => {
    const store = createToastStore({ max: 3, schedule: () => () => {} });
    const why: ToastCloseReason[] = [];
    const ran = { n: 0 };
    undoToast(store, why, ran);
    for (const m of ["أ", "ب", "ج"]) store.push(m);
    expect(store.snapshot().map((t) => t.message)).toEqual(["تم حذف الإشعار", "ب", "ج"]);
    expect(why).toEqual([]);
    // Every one offering: the oldest goes, and the newest, plain or not, is never the one pushed out.
    const all = createToastStore({ max: 3, schedule: () => () => {} });
    for (const m of ["١", "٢", "٣"]) undoToast(all, why, ran, m);
    all.push("تم الحفظ");
    expect(all.snapshot().map((t) => t.message)).toEqual(["٢", "٣", "تم الحفظ"]);
    expect(why).toEqual(["replaced"]);
  });

  it("held while the pointer or focus is on it: its time stops, and runs on from where it was once both let go", () => {
    const c = clock();
    const store = createToastStore({ schedule: c.schedule, now: c.now });
    const id = store.push("تم الحفظ");
    c.advance(1000);
    store.hold(id);
    store.hold(id);
    c.advance(60_000);
    store.release(id);
    c.advance(60_000);
    expect(store.snapshot()).toHaveLength(1);
    store.release(id);
    c.advance(TOAST_DURATION.success - 1000 - 1);
    expect(store.snapshot()).toHaveLength(1);
    c.advance(1);
    expect(store.snapshot()).toEqual([]);
    // Let go with a moment left, it still stays long enough to be seen leaving on purpose.
    const brief = store.push("تم الحفظ");
    c.advance(TOAST_DURATION.success - 100);
    store.hold(brief);
    store.release(brief);
    c.advance(TOAST_RESUME_MIN - 1);
    expect(store.snapshot()).toHaveLength(1);
    c.advance(1);
    expect(store.snapshot()).toEqual([]);
  });

  it("Alt+T by the key's place, on any layout; it lands on the newest action, else the newest close; focus left in a gone toast is given back", () => {
    const key = (o: Partial<{ altKey: boolean; ctrlKey: boolean; metaKey: boolean; code: string }>) =>
      isToastKey({ altKey: false, ctrlKey: false, metaKey: false, code: "KeyT", ...o });
    expect([key({ altKey: true }), key({}), key({ altKey: true, ctrlKey: true }), key({ altKey: true, metaKey: true }), key({ altKey: true, code: "KeyY" })])
      .toEqual([true, false, false, false, false]);
    const act = { label: "تراجع", onAction: () => {} };
    expect(toastKeyTarget([])).toBeNull();
    expect(toastKeyTarget([{ id: 1 }, { id: 2 }])).toEqual({ id: 2, part: "close" });
    expect(toastKeyTarget([{ id: 1, action: act }, { id: 2 }, { id: 3, action: act }, { id: 4 }])).toEqual({ id: 3, part: "action" });
    expect([focusOrphaned("3", [{ id: 3 }]), focusOrphaned("3", [{ id: 4 }]), focusOrphaned(null, [])]).toEqual([false, true, false]);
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

  it("unpressed, a chip's label leans 4px into the ✓'s slot at the reading start: right here, left in a left-to-right page (worker V15)", () => {
    // G16's measure at 390: the bare `-translate-x-1` leaned it away from the slot in this right-to-left document, 41px of
    // blank at the chip's start and 11px at its end. Leaning toward the slot: 33/19, the left-to-right look (sV15-chipgap.mjs).
    const label = (pressed: boolean) => {
      const html = renderToStaticMarkup(createElement(Chip, { pressed, onPressedChange: () => {}, children: "مفروش" }));
      return /<span class="([^"]*)">مفروش<\/span>/.exec(html)![1].split(" ");
    };
    expect(label(false)).toEqual(expect.arrayContaining(["ltr:-translate-x-1", "rtl:translate-x-1"]));
    expect(label(false)).not.toContain("-translate-x-1");
    expect(label(true).filter((c) => /translate/.test(c))).toEqual([]);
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

  it("a glass bar sticks only while it covers at most a quarter of the window; an unmeasured window lets it stick", () => {
    expect(STICKY_SHARE).toBe(0.25);
    // /requests' bar at 390 (four stacked selects and the tabs: 311px of 844) lies in the page; at 1440 (96 of 900) it sticks.
    expect([barSticks(311, 844), barSticks(96, 900), barSticks(77, 844)]).toEqual([false, true, true]);
    expect([barSticks(211, 844), barSticks(211.5, 844), barSticks(400, 0)]).toEqual([true, false, true]);
  });

  it("a glass bar measures itself in the browser: too tall, it is in the page (relative), not stuck, and shows no glass", () => {
    const src = readFileSync(join(__dirname, "..", "GlassBar.tsx"), "utf8");
    expect(src).toContain("const measure = () => setSticks(barSticks(el.offsetHeight, window.innerHeight));");
    expect(src).toContain("const ro = new ResizeObserver(measure);");
    expect(src).toContain("ro.observe(el);");
    expect(src).toContain("ref={bar}");
    expect(src).toContain('window.addEventListener("resize", measure);');
    expect(src).toContain('${sticks ? `sticky ${top === "header" ? "top-[var(--header-h)]" : "top-0"}` : "relative"}');
    expect(src).toContain('data-stuck={stuck && sticks ? "" : undefined}');
    expect(src).toContain('stuck && sticks ? "scale-100 opacity-100" : "scale-[0.985] opacity-0"');
    expect(src).toContain("const [sticks, setSticks] = useState(true);");
  });

  it("a CSS length as pixels, for script that must agree with a token", () => {
    expect([cssLengthPx("4.5rem"), cssLengthPx(" 72px "), cssLengthPx("2em", 10), cssLengthPx("calc(1px)"), cssLengthPx("")]).toEqual([72, 72, 20, 0, 0]);
  });
});

// The element type the helpers return is a real React element (not a string), so the press test above reads a prop.
it("MorphButton returns an element", () => {
  expect(isValidElement(MorphButton({ state: "idle", doneLabel: "تم", children: "x" }))).toBe(true);
});
