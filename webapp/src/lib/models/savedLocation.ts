// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A saved location, shown to whoever reads the advert (mobile-app/lib/ui/widgets/properties/saved_location_map.dart;
 * pathwalk F28, 23 Nov 2026: «no map on the page»; the owner: «the whole map thing has to work perfectly»): the words on
 * it, and the two rules that depend on what the pin marks. The component is `components/map/SavedLocationMap.tsx`.
 */

export const SAVED_LOCATION = {
  /** The chip on the picture where the map can be drawn: a press opens it. */
  open: "عرض الخريطة",
  /** The maps app, in the map's bar. */
  external: "افتح في الخرائط",
  /** A «مطلوب» advert's pin, which says where the author is LOOKING, not a plot. */
  wanted: "الموقع المطلوب",
  /** The maps app would not open (the app's `failureMessage`). A link opened in the browser cannot say it failed, and a map that
   *  will not draw has no words in the app (the device is one that cannot draw, and the picture is the maps link), so nothing
   *  on the page draws this; it is kept so the word stays the app's. */
  failed: "تعذر فتح الخرائط على هذا الجهاز",
  /** What the pin marks, by default; the project's is «المشروع». */
  subject: "العقار",
} as const;

/** The advert's pin: both numbers or neither, a half pin is no pin (the app's `propertyJsonFromApi` reads the detail's lat and lng so). */
export function pinOf(lat: unknown, lng: unknown): { lat: number | null; lng: number | null } {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
    ? { lat, lng }
    : { lat: null, lng: null };
}

/** An advert's pin as a moderator's row carries it: the pin, what its offer says of it, and the link built from it. */
export interface SavedPin { lat: number; lng: number; title: string | null; zoom: number; mapsUrl: string }

/**
 * The pin of a queue row (the review queue's and its history's: the app opens the advert's page from either, and that page draws
 * the saved-location map), or null where none was placed. A «مطلوب» is the district it looks in, titled «الموقع المطلوب».
 */
export function savedPinOf(lat: unknown, lng: unknown, offerGroup: string | null | undefined): SavedPin | null {
  const at = pinOf(lat, lng);
  return at.lat === null || at.lng === null
    ? null
    : { lat: at.lat, lng: at.lng, ...savedLocationOf(offerGroup), mapsUrl: pinMapsUrl(at.lat, at.lng) };
}

/** The maps link built from a pin: the one the advert's page and the app's `propertyMapsUrl` fall back to when the author pasted none. */
export function pinMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat}%2C${lng}`;
}

/** The map's heading: the words the caller laid on the picture, else «موقع <subject>» (`title ?? 'موقع $subject'`). */
export function savedLocationTitle(subject: string, title?: string | null): string {
  return title ?? `موقع ${subject}`;
}

/** How close the read-only map opens: a street (15) at most, a district (13) for a wanted advert (`zoom < 15 ? zoom : 15`). */
export function mapOpensAt(zoom: number): number {
  return zoom < 15 ? zoom : 15;
}

/**
 * Whether a press on the picture opens the map in the sheet, or goes through to the maps link (the picture is that link):
 * a plain left click where the browser can draw a map opens it; a new tab (ctrl, meta, shift, alt, the middle button) is the
 * browser's own, and a device that cannot draw the map keeps the picture and the link, as the app's phone that cannot draw
 * the map opens the maps app (`onTap: live || mapsUrl.isNotEmpty ? open : null`).
 */
export function opensTheMap(
  press: { defaultPrevented: boolean; button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  canDraw: boolean,
): boolean {
  return !press.defaultPrevented && press.button === 0 && !press.metaKey && !press.ctrlKey && !press.shiftKey && !press.altKey && canDraw;
}

/**
 * What the pin of an advert says, by its offer: a «مطلوب» draws its pin too, as the district it looks in (the picture at
 * 13, titled «الموقع المطلوب»), not a close-up of a plot it does not have; everything else is a street (16), untitled,
 * the card around it having its own heading (property_page.dart's `_mapPreview`).
 */
export function savedLocationOf(offerGroup: string | null | undefined): { title: string | null; zoom: number } {
  return offerGroup === "wanted" ? { title: SAVED_LOCATION.wanted, zoom: 13 } : { title: null, zoom: 16 };
}
