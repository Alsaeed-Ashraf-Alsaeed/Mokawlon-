// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Mapbox's own stylesheet as the tests read it, and the boxes its controls take from it. A helper of the tests, not a test.
 *
 * The wordmark and the «i» are what the app's fixE3 keeps clear of everything of ours (Mapbox's terms require them on screen and pressed). Their
 * sizes and margins are in `mapbox-gl.css`, so a test that asks whether something of ours meets them reads the numbers from there and computes the
 * boxes, rather than carrying numbers of its own that a library update would leave behind. The numbers agree with what a real browser measured in the
 * lead's look (round 18, batch L): the wordmark 88x23 and the «i» 24x24 down the top left to y 63, and up the bottom right to 63 from the foot.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const WEB = join(__dirname, "..", "..", "..");
export const MAPBOX_CSS = readFileSync(join(WEB, "node_modules/mapbox-gl/dist/mapbox-gl.css"), "utf8");

/** The declarations of every rule in a stylesheet whose selector list names exactly `selector`, as property to value (later rules win). */
export function declarationsOf(css: string, selector: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // A comma inside a class name is escaped (`.h-\[min\(60dvh\,32rem\)\]`): only an unescaped one ends a selector.
    if (!selectors.split(/(?<!\\),/).some((s) => s.trim().replaceAll("\\", "") === selector)) continue;
    for (const declaration of body.split(";")) {
      const at = declaration.indexOf(":");
      if (at > 0) out.set(declaration.slice(0, at).trim(), declaration.slice(at + 1).trim());
    }
  }
  return out;
}

const px = (value: string | undefined, what: string): number => {
  const n = Number.parseFloat(value ?? "");
  if (!Number.isFinite(n)) throw new Error(`${what}: no length in ${JSON.stringify(value)}`);
  return n;
};
/** `margin: a b c d` as top, right, bottom, left (the four-value form Mapbox's rules are written in). */
function margin(value: string | undefined, what: string) {
  const parts = (value ?? "").trim().split(/\s+/).map((p) => px(p, what));
  if (parts.length !== 4) throw new Error(`${what}: expected four margins in ${JSON.stringify(value)}`);
  return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[3] };
}

export interface Box { x: number; y: number; w: number; h: number }
/** The size of the overlap of two boxes: 0 x 0 where they do not meet. */
export function overlap(a: Box, b: Box): { w: number; h: number } {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? { w, h } : { w: 0, h: 0 };
}

/** What the stylesheet says of the wordmark and the «i», as numbers. */
export function ornaments() {
  const logo = declarationsOf(MAPBOX_CSS, "a.mapboxgl-ctrl-logo");
  const info = declarationsOf(MAPBOX_CSS, ".mapboxgl-ctrl-attrib-button");
  const logoSize = { w: px(logo.get("width"), "logo width"), h: px(logo.get("height"), "logo height") };
  const infoSize = { w: px(info.get("width"), "«i» width"), h: px(info.get("height"), "«i» height") };
  const logoMargin = margin(logo.get("margin"), "logo margin");
  const topLeft = margin(declarationsOf(MAPBOX_CSS, ".mapboxgl-ctrl-top-left .mapboxgl-ctrl").get("margin"), "top-left control margin");
  const bottomRight = margin(declarationsOf(MAPBOX_CSS, ".mapboxgl-ctrl-bottom-right .mapboxgl-ctrl").get("margin"), "bottom-right control margin");
  return {
    logoSize,
    infoSize,
    /**
     * The two boxes at the TOP LEFT of a map, from its top-left corner (the film's): the wordmark first, its anchor pulled 4px left and 4px
     * down by its own margins; the «i» in the next control, under the wordmark's control (which is as tall as the anchor less its negative margin).
     */
    topLeft: {
      wordmark: { x: topLeft.left + logoMargin.left, y: topLeft.top, ...logoSize } as Box,
      info: { x: topLeft.left, y: topLeft.top + logoSize.h + logoMargin.bottom + topLeft.top, ...infoSize } as Box,
    },
    /** How far up from the foot of a map the TOP of the two reaches at the BOTTOM RIGHT (the picker's): each control's foot margin, and its height. */
    bottomRightHeight: bottomRight.bottom + infoSize.h + (bottomRight.bottom + logoSize.h + logoMargin.bottom),
  };
}
