// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * Where the site's two interactive maps put Mapbox's own furniture, and where
 * the property map's sheet comes to rest. Plain values and arithmetic, kept out
 * of the components so a test can hold them without a browser: the figures they
 * are held to were measured in one.
 */

/** Mapbox names its corners for a left-to-right page: "top-right" is the right-hand side whatever the page's direction. */
export type Corner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export type MapFurniture = {
  /** The zoom control (and the compass, where there is one). */
  zoom: Corner;
  /** The attribution. Mapbox's terms require it on screen. */
  credit: Corner;
  /** The Mapbox wordmark. Required on screen as well. */
  logo: Corner;
};

/**
 * The property map. The page's own buttons are at the bar's end, which in RTL
 * is the left, so the zoom control is on the right, under the bar. The
 * wordmark and the credit are at the bottom left, where they ride the sheet's
 * top edge. PropertiesMap's style block names these corners as CSS classes
 * (.mapboxgl-ctrl-top-right, and the bottom ones), and the test holds its
 * selectors to this table.
 */
export const BOARD_CORNERS: MapFurniture = { zoom: "top-right", credit: "bottom-left", logo: "bottom-left" };

/**
 * The listing form's picker. «موقعي الحالي» and the grow/shrink pair are at the
 * end corners, the left, so all of Mapbox's furniture is on the right.
 * LocationPicker's style block caps the credit's corner by its class, held to
 * this table by the test as well.
 */
export const PICKER_CORNERS: MapFurniture = { zoom: "top-right", credit: "bottom-right", logo: "bottom-right" };

/**
 * The landing page's film, which has no zoom control (nobody drives it). Mapbox's wordmark and credit are at the TOP LEFT: the one
 * corner of its 2:1 frame that nothing of ours is in at any width. The wordmark and the «i» stack down it (the wordmark 88x23 at 6,10 and
 * the «i» 24x24 at 10,39: the box to x 94 and y 63). The caption is at the top right on a phone and the bottom right from `sm`; the
 * listing card is at the bottom RIGHT on a phone (`start` on this RTL page) with its width capped 7.5rem short of the frame's, so its
 * left edge is never nearer than 108px to the left: clear of that stack at every phone width, whatever its height (the card stood at the
 * bottom left, and in a 158px frame its top edge met the «i» by 22x14px, measured in a browser, round 18, F3); from `sm` the frame is tall
 * enough for it at the bottom left. The app's fixE3 puts nothing of ours over the wordmark and the «i» and lifts them above an overlay along
 * the foot; here they sit in the free corner and nothing of ours is moved into it.
 */
export const FILM_CORNERS: Pick<MapFurniture, "credit" | "logo"> = { credit: "top-left", logo: "top-left" };

/**
 * How far a press may move, in px, before it is a drag and not a tap, or null
 * where the browser decides. A finger's tap is the browser's to judge: it sends
 * a click for a touch that moved less than its own allowance and none for a
 * drag past it (Chromium's touch emulation: a click at 12 and at 15px of
 * movement, none at 20), so any allowance of the sheet's own loses the taps in
 * between. A mouse sends a click at the end of every press, a drag included, so
 * for a mouse the sheet decides. A pen, and a pointer the browser cannot name,
 * may do either depending on the platform: 12px, so that a drag that does end
 * in a click is still a drag.
 */
export function dragSlop(pointerType: string): number | null {
  if (pointerType === "touch") return null;
  return pointerType === "mouse" ? 4 : 12;
}

/** What the sheet's rests depend on, in px. */
export type SheetBox = {
  /** The sheet's own height. */
  sheet: number;
  /** The grip's height: all of the sheet that stays on screen at the lowest rest. */
  grip: number;
  /** The board's height. */
  board: number;
  /** The bar's lower edge, from the board's top. */
  barBottom: number;
  /** Mapbox's zoom stack, and the wordmark and credit beside it. */
  zoom: number;
  corner: number;
};

/**
 * The sheet's rests, in px pushed DOWN from fully open: [full, half, peek].
 *
 * `peek` leaves the grip on screen. `half` is a share of the sheet. `full`
 * stops below both of Mapbox's stacks, side by side under the bar: fully open,
 * the sheet otherwise lifted the corner over the bar's own buttons on a phone,
 * and covered the compass everywhere. An opened credit wraps under its cap on a
 * phone and grows: 93px with Mapbox's three links, under the zoom stack's 106,
 * and past it with five links at 360 wide and below and with seven at every
 * phone width, where the corner decides. On a 320 by 568 phone the bar takes
 * four rows and `full` is lower than `half`, so the sheet has two rests there
 * and not three: a drag stops at `full`, and `half` is never reached.
 */
export function sheetRests(b: SheetBox): [number, number, number] {
  const peek = Math.max(0, b.sheet - b.grip);
  const full = Math.min(peek, Math.max(0, b.barBottom + Math.max(b.zoom, b.corner) - (b.board - b.sheet)));
  const half = Math.round(b.sheet * 0.46);
  return [full, half, peek];
}

/** One of the sheet's rests, by its place in sheetRests' answer: 0 the highest, 1 the middle, 2 the lowest. */
export type Rest = 0 | 1 | 2;

/**
 * Where the sheet stands once the rests are measured. On a rest, it goes where
 * that rest now stands, so it moves with its rest when the rests move (the
 * credit opening or closing, the window changing size); held between rests
 * (`on` null), it keeps its place. Either way its travel bounds it, which is
 * how the middle rest stands at the highest where it falls above it.
 */
export function sheetAt(rests: [number, number, number], on: Rest | null, y: number): number {
  return Math.max(rests[0], Math.min(on === null ? y : rests[on], rests[2]));
}

/**
 * The rest the header's toggle sends the sheet to: from the highest down to the
 * lowest, and from any other up to the highest. Compared by where the rests
 * stand, so a middle rest standing at the highest counts as the highest.
 */
export function toggledRest(rests: [number, number, number], on: Rest | null): Rest {
  return on !== null && sheetAt(rests, on, 0) === rests[0] ? 2 : 0;
}
