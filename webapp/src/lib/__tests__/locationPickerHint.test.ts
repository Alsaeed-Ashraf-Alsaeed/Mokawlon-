// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The map's foot hint is the app's, and drawn where the app draws it (pin_map.dart: «اضغط على الخريطة لتحديد موقع <subject>» while
// no pin stands, «اضغط في مكان آخر لنقل الدبوس» while one does; the Opus review of batch M, LM2, 23 Nov 2026). The app lays it
// over the foot of the map, on the INLINE map and the full-screen one alike (both come from the one `map` its build makes, `if
// (!widget.readOnly)`), and a press goes through it (`IgnorePointer`). The site drew it only under the full-screen map, with
// «· Esc للخروج» appended to the app's sentence. Now the pill is over the map on both, with the app's sentence alone; «Esc
// للخروج» is the site's own keyboard hint, a line of its own under the full-screen map.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/maps", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/maps")>()), mapsConfigured: () => true }));
// A state's first value, swapped for one render: the picker at full screen.
const seed = vi.hoisted(() => ({ swap: new Map<unknown, unknown>() }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useState: (first: unknown) => react.useState(seed.swap.has(first) ? seed.swap.get(first) : first) };
});

import { LocationPicker } from "@/components/map/LocationPicker";
import { pinHint } from "@/lib/mapbox/placeGeo";
import { PICKER_CORNERS } from "@/components/map/mapLayout";
import { ornaments, overlap, type Box } from "./mapboxCss";

const ROOT = join(__dirname, "..", "..", "..", "..");
const SRC = join(__dirname, "..", "..");
const PICKER = readFileSync(join(SRC, "components/map/LocationPicker.tsx"), "utf8");
const PIN_MAP = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/pin_map.dart"), "utf8");
const MAP_ORNAMENTS = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/map_ornaments.dart"), "utf8");
const DART_PICKER = readFileSync(join(ROOT, "mobile-app/lib/ui/widgets/properties/location_picker.dart"), "utf8");

const PIN = { lat: 24.7136, lng: 46.6753 };
const draw = (props: { lat: number | null; lng: number | null; subject?: string }, full = false) => {
  seed.swap.clear();
  if (full) seed.swap.set("regular", "full");
  try {
    return renderToStaticMarkup(createElement(LocationPicker, { onChange: () => {}, onClear: () => {}, ...props }));
  } finally {
    seed.swap.clear();
  }
};
/** The hint pills the markup holds: their text, and the whole of each tag. */
const pills = (html: string) => [...html.matchAll(/<p data-pin-hint="true"([^>]*)>([^<]*)<\/p>/g)].map((m) => ({ attrs: m[1], text: m[2] }));

const NO_PIN = "اضغط على الخريطة لتحديد موقع العقار";
const MOVE = "اضغط في مكان آخر لنقل الدبوس";

describe("the foot hint is drawn over the INLINE map, with the app's sentences", () => {
  it("no pin: «اضغط على الخريطة لتحديد موقع العقار», with the form's subject", () => {
    const html = draw({ lat: null, lng: null });
    expect(pills(html).map((p) => p.text)).toEqual([NO_PIN]);
    expect(pills(draw({ lat: null, lng: null, subject: "المشروع" })).map((p) => p.text)).toEqual(["اضغط على الخريطة لتحديد موقع المشروع"]);
  });

  it("a pin stands: «اضغط في مكان آخر لنقل الدبوس»", () => {
    expect(pills(draw({ ...PIN })).map((p) => p.text)).toEqual([MOVE]);
  });

  it("it is over the map, inside its frame, and a press goes through it: not a line under the map", () => {
    const html = draw({ ...PIN });
    const [pill] = pills(html);
    for (const c of ["pointer-events-none", "absolute", "inset-x-2"]) expect(pill.attrs, c).toContain(c);
    // Inside the map's frame: after the map's own box and its loading cover, among the buttons laid over it («موقعي الحالي»).
    const cover = html.indexOf("جارٍ تحميل الخريطة");
    const hint = html.indexOf("data-pin-hint");
    expect(cover).toBeGreaterThan(-1);
    expect(hint).toBeGreaterThan(cover);
    expect(html.indexOf("موقعي الحالي")).toBeGreaterThan(hint);
    // The pin row below the map is the app's `_pinRow`, not the hint.
    expect(html).not.toMatch(/<p class="mt-2[^>]*>[^<]*لنقل الدبوس/);
  });

  // LM5 (the Opus review of batch M, round 2; fixE3 on the app, 23 Nov 2026: the app's own hint sat over Mapbox's wordmark and «i», and the owner's
  // pathwalk found it) and F4 (the lead's look in a real browser, round 18). Mapbox's terms want both on screen and pressed, and the app's rule is that
  // nothing of ours lies over them: it lifts the ornaments above an overlay along the foot, with `breathing` of air between. Here Mapbox's wordmark and «i»
  // stack up the picker's bottom right to a height read from its stylesheet (63px: each control's foot margin and height, the wordmark's pulled 4px by
  // its own margin), and the pill, which spans the frame, used to stand at 3.75rem (60px): it met the «i» by 24x3px in every state, painted under it
  // (the pill has no z-index, so the controls win) but still laid over it. It stands above the stack by the app's breathing room, and has no z- class
  // (a z- class would lift it over the controls).
  it("LM5 and F4: the pill stands clear above Mapbox's wordmark and «i» by the app's breathing room, and has no z- class", () => {
    const stack = ornaments().bottomRightHeight;
    // The measure of the real browser: «i» top 63px above the foot (round 18, batch L, F4).
    expect(stack).toBe(63);
    expect(PICKER_CORNERS.logo).toBe("bottom-right");
    expect(PICKER_CORNERS.credit).toBe("bottom-right");
    const breathing = Number(/static const double breathing = (\d+);/.exec(MAP_ORNAMENTS)?.[1]);
    expect(breathing, "the app's breathing room, in map_ornaments.dart").toBe(6);
    for (const full of [false, true]) {
      const [pill] = pills(draw({ ...PIN }, full));
      const classes = /class="([^"]*)"/.exec(pill.attrs)![1].split(/\s+/);
      // EVERY class that places the pill vertically, at any width or state: `sm:bottom-[3.75rem]` beside the base one would put it back on the «i» from 640px (the
      // review of round 18, LATER-R2-3), and so would a `top-`, an `inset-y-` or an `inset-` of any kind. The pill has exactly one, and it is the base one.
      const vertical = classes.filter((c) => /(^|:)(-?(bottom|top)-|inset-y-|inset-(\d|\[))/.test(c));
      expect(vertical, `full screen: ${full}`).toEqual(["bottom-[4.5rem]"]);
      const offsets = vertical;
      const up = Number(/^bottom-\[([\d.]+)rem\]$/.exec(offsets[0])![1]) * 16;
      expect(up, `full screen: ${full}: its foot is above the «i»'s top`).toBeGreaterThanOrEqual(stack + breathing);
      expect(classes.filter((c) => /(^|:)-?z-/.test(c)), `full screen: ${full}`).toEqual([]);
    }
    expect(PICKER).toContain('className="pointer-events-none absolute inset-x-2 bottom-[4.5rem] ');
  });

  it("MEASURE: at 3.75rem the pill met the «i» by 24x3px (the lead's measure), at the old offset and the new one it is computed, not assumed", () => {
    const { bottomRightHeight, infoSize } = ornaments();
    const frame = { w: 316, h: 352 };
    // The «i» is the topmost control of the stack, at the frame's right edge (the picker's corners are bottom-right) and 10px in from it.
    const info: Box = { x: frame.w - 10 - infoSize.w, y: frame.h - bottomRightHeight, ...infoSize };
    const pillAt = (rem: number): Box => ({ x: 8, y: frame.h - rem * 16 - 30, w: frame.w - 16, h: 30 });
    expect(overlap(pillAt(3.75), info)).toEqual({ w: 24, h: 3 });
    expect(overlap(pillAt(4.5), info)).toEqual({ w: 0, h: 0 });
  });

  it("the words are the same function's, held to the Dart by placeGeo.test.ts", () => {
    expect(pinHint("العقار", false)).toBe(NO_PIN);
    expect(pinHint("العقار", true)).toBe(MOVE);
  });
});

describe("the full-screen map: the same pill, and «Esc للخروج» apart from it", () => {
  it("the pill says the app's sentence alone, and the keyboard hint is a line of its own", () => {
    const html = draw({ lat: null, lng: null }, true);
    expect(html, "the picker is at full screen").toContain("fixed inset-0");
    expect(pills(html).map((p) => p.text)).toEqual([NO_PIN]);
    expect(html.match(/Esc للخروج/g), "one keyboard hint").toHaveLength(1);
    expect(html).toMatch(/<p class="mt-2 hidden shrink-0 text-center text-xs text-ink-faint \[@media\(pointer:fine\)\]:block">Esc للخروج<\/p>/);
    expect(pills(draw({ ...PIN }, true)).map((p) => p.text)).toEqual([MOVE]);
  });

  it("not at full screen, there is no keyboard hint", () => {
    expect(draw({ ...PIN })).not.toContain("Esc");
  });

  // The lead's decision (24 Nov 2026, the Opus review of batch M round 2): a phone has no Escape key, so «Esc للخروج» is for a
  // pointer that is fine (a mouse, a trackpad) only. The classes are Tailwind's: compiled here, with Tailwind itself, so what is
  // held is the stylesheet they make and not their spelling: hidden by default, `display:block` only inside `(pointer:fine)`,
  // and written AFTER the default, so it wins at equal specificity.
  it("«Esc للخروج» is hidden, and shown only for a fine pointer: the stylesheet its classes compile to says so", async () => {
    const hint = /<p class="([^"]*)">Esc للخروج<\/p>/.exec(draw({ lat: null, lng: null }, true));
    expect(hint, "the keyboard hint").not.toBeNull();
    const classes = hint![1].split(/\s+/);
    expect(classes).toContain("hidden");
    const { compile } = await import("tailwindcss");
    const never = async () => {
      throw new Error("a stylesheet or a plugin was asked for");
    };
    const css = (await compile("@tailwind utilities;", { loadStylesheet: never, loadModule: never })).build(classes);
    const hidden = css.indexOf(".hidden {");
    expect(hidden, "the default").toBeGreaterThan(-1);
    expect(css.slice(hidden, css.indexOf("}", hidden))).toContain("display: none");
    const media = /@media \(pointer:fine\) \{\s*\.\\\[\\@media\\\(pointer\\:fine\\\)\\\]\\:block \{\s*display: block;\s*\}\s*\}/.exec(css);
    expect(media, `the fine-pointer rule in:\n${css}`).not.toBeNull();
    expect(media!.index, "after the default").toBeGreaterThan(hidden);
  });
});

describe("the site's lines and the app's", () => {
  it("the site: one pill, over the map, from `pinHint`; the keyboard hint is a string of its own", () => {
    expect(PICKER).toContain("{pinHint(subject, hasPin)}");
    expect(PICKER.match(/pinHint\(/g)).toHaveLength(1);
    expect(PICKER).toContain(
      '<p className="mt-2 hidden shrink-0 text-center text-xs text-ink-faint [@media(pointer:fine)]:block">Esc للخروج</p>',
    );
    expect(PICKER).not.toContain("· Esc");
  });

  it("the app: the hint is drawn on every map that is not read-only, over its foot, ignoring presses", () => {
    expect(PIN_MAP).toContain("        if (!widget.readOnly)\n        Positioned(\n          bottom: 8.h,\n          right: 8.w,\n          left: 8.w,\n          child: IgnorePointer(");
    expect(PIN_MAP).toContain(
      "                _hasPin\n                    ? 'اضغط في مكان آخر لنقل الدبوس'\n                    : 'اضغط على الخريطة لتحديد موقع ${widget.subject}',",
    );
  });

  it("the app: the inline map and the full-screen one both come from the same `map`, and the form's subject reaches both", () => {
    expect(PIN_MAP).toContain("    if (widget.fullScreen) return map;\n");
    expect(PIN_MAP).toContain("        child: SizedBox(height: _inlineHeight, child: map),");
    expect(PIN_MAP).toContain("        subject: widget.source.subject,");
    expect(DART_PICKER).toContain("            subject: widget.subject,");
  });
});
