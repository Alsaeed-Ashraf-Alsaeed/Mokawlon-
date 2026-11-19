// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The property map's cards and camera, as pure functions — what `PropertiesMap` decides apart from drawing it, so a
 * test can read it in words and numbers (the app's `map_card_image.dart` and `properties_map_page.dart`).
 *
 * ## The card (3b6cfda0, b8e7e4b4)
 *
 * The owner, 17 Nov 2026: the card «moves a little bit when I move the map … make it way better, the card has to be
 * better too and it has to be stuck to the point it points at». A photo, the price bold with its unit, the title, and
 * how it is offered (in the board's blue for a need). On the web the map itself places each card: a marker positioned
 * by the map in the same frame as the streets, anchored at the tail's tip, upright to the screen whatever the tilt —
 * so it cannot trail its point through a pan, a zoom, a tilt or a turn.
 *
 * ## Which dots get a card (a9de71a1)
 *
 * Asked for when the camera settles, for the loose dots on screen: ranked — the card last opened first, then the
 * newest (the pins come newest first) — and placed while they fit, a card that would cover a better-ranked one left
 * out (its dot still says something is there), at most [MAX_CARDS].
 */
import type { PropertyPin } from "@/lib/data/propertyPins";
import { KINGDOM } from "@/lib/maps";
import { PITCH_3D } from "@/lib/mapbox/gl";

/** The card's measures in CSS pixels — the app's `MapCardSize`. */
export const CARD = {
  width: 184,
  height: 60,
  photo: 48,
  tail: 8,
  /** Space kept between two placed cards. */
  gap: 6,
} as const;

/** Never more cards than this on screen at once (the app's `ids.take(40)`). */
export const MAX_CARDS = 40;

/** What a card says (`MapCardFace`). */
export interface CardFace {
  /** «900,000», or «على السوم» when the price is the buyer's to name. */
  price: string;
  /** «ريال», «ريال / سنويًا»…; empty beside «على السوم». */
  unit: string;
  title: string;
  /** How it is offered: «للبيع», «إيجار سنوي», «مطلوب للشراء»… */
  offer: string;
  /** A need, not a property: drawn in the board's blue, as its chip is. */
  wanted: boolean;
}

export function cardFace(p: Pick<PropertyPin, "price" | "amount" | "priceUnit" | "title" | "offer" | "offerGroup">): CardFace {
  return {
    price: p.price,
    unit: p.amount === null ? "" : p.priceUnit,
    title: p.title.trim(),
    offer: p.offer,
    wanted: p.offerGroup === "wanted",
  };
}

/** The ink of the offer line: the accent for what is offered, the blue for what is wanted (`mapCardOfferInk`). */
export const WANTED_INK = "#2E6FA8";

export interface CardCandidate {
  id: string;
  /** The point, in pixels from the map's top-left. */
  x: number;
  y: number;
  /** The server's order: lower is newer. */
  rank: number;
}

/**
 * Which candidates get a card, best first: the card last opened, then by rank; each placed only if its card — the
 * body above the point, the tail's tip on it — clears every card placed before it.
 */
export function placeCards(candidates: readonly CardCandidate[], selected: string | null, max = MAX_CARDS): string[] {
  const order = [...candidates].sort((a, b) => {
    if (a.id === selected) return -1;
    if (b.id === selected) return 1;
    return a.rank - b.rank;
  });
  const placed: { left: number; top: number; right: number; bottom: number; id: string }[] = [];
  const w = CARD.width + CARD.gap;
  const h = CARD.height + CARD.tail + CARD.gap;
  for (const c of order) {
    if (placed.length >= max) break;
    const box = { left: c.x - w / 2, right: c.x + w / 2, top: c.y - h, bottom: c.y, id: c.id };
    const hits = placed.some((p) => box.left < p.right && box.right > p.left && box.top < p.bottom && box.bottom > p.top);
    if (!hits) placed.push(box);
  }
  return placed.map((p) => p.id);
}

/**
 * The small size of a photo, the app's `ImageVariants.urlFor(url, small)`: a photo stored with its smaller sizes
 * (`t2_` on the new store or on Firebase Storage) is fetched at 240px, `_s` beside it; any other goes through the
 * site's image optimiser at 128px — never the full-size original on a 48px square. Null: no photo (the house mark).
 */
export function smallPhoto(url: string): string | null {
  if (!url || url.startsWith("/brand/")) return null;
  try {
    const u = new URL(url);
    if (u.pathname.includes("/o/")) {
      // Firebase Storage: the object's name is encoded after /o/, its last segment the id.
      const at = u.pathname.indexOf("/o/") + 3;
      const name = decodeURIComponent(u.pathname.slice(at));
      const id = name.slice(name.lastIndexOf("/") + 1);
      if (id.startsWith("t2_") && !/_(s|m)\.[^.]+$/.test(id) && !/_(s|m)$/.test(id)) {
        const dot = name.lastIndexOf(".");
        const small = dot > name.lastIndexOf("/") ? `${name.slice(0, dot)}_s${name.slice(dot)}` : `${name}_s`;
        return `${u.origin}${u.pathname.slice(0, at)}${encodeURIComponent(small)}?alt=media`;
      }
    } else if (u.pathname.includes("/public/images/")) {
      const id = u.pathname.slice(u.pathname.lastIndexOf("/") + 1);
      if (id.startsWith("t2_") && !/_(s|m)\.[^.]+$/.test(id)) {
        const dot = u.pathname.lastIndexOf(".");
        const path = dot > u.pathname.lastIndexOf("/") ? `${u.pathname.slice(0, dot)}_s${u.pathname.slice(dot)}` : `${u.pathname}_s`;
        return `${u.origin}${path}`;
      }
    }
  } catch {
    return null;
  }
  return `/_next/image?url=${encodeURIComponent(url)}&w=128&q=70`;
}

/**
 * The tilt for a zoom (`_pitchFor`): with 3D asked for, the full tilt at every zoom; without, flat until the camera is
 * close enough for height to mean anything (9), the full tilt by the time a street is legible (14).
 */
export function pitchFor(zoom: number, tilted: boolean): number {
  if (tilted) return PITCH_3D;
  const flatBelow = 9, fullAt = 14;
  if (zoom <= flatBelow) return 0;
  if (zoom >= fullAt) return PITCH_3D;
  return (PITCH_3D * (zoom - flatBelow)) / (fullAt - flatBelow);
}

/** The zoom below which 3D shows distortion rather than shape: turning it on from further out moves in (`_minTilt`). */
export const MIN_TILT_ZOOM = 12;

/**
 * The largest knot of listings within about a city of each other (`_densestGroup`): where 3D takes a reader from a
 * country-wide view. A quarter-degree cell is roughly 25 km.
 */
export function densestGroup<T extends { lat: number; lng: number }>(pins: readonly T[]): T[] {
  const cells = new Map<string, T[]>();
  for (const p of pins) {
    const key = `${Math.floor(p.lat * 4)}:${Math.floor(p.lng * 4)}`;
    const cell = cells.get(key);
    if (cell) cell.push(p);
    else cells.set(key, [p]);
  }
  let best: T[] = [];
  for (const cell of cells.values()) if (cell.length > best.length) best = cell;
  return best;
}

/** The Kingdom, corner to corner, as Mapbox takes bounds: every pin is inside it, so it is the opening view. */
export const KINGDOM_BOUNDS: [[number, number], [number, number]] = [
  [KINGDOM.minLng, KINGDOM.minLat],
  [KINGDOM.maxLng, KINGDOM.maxLat],
];

/** The pins' text a search reads (`matchesQuery`, over what a pin carries). */
export const pinText = (p: Pick<PropertyPin, "title" | "city" | "district" | "type" | "offer">): string =>
  `${p.title} ${p.city} ${p.district} ${p.type} ${p.offer}`;
