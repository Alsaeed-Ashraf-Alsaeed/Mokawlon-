// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Mapbox configuration for قسم العقارات — the website half.
 *
 * Deliberately the same design as `mobile-app/lib/data/properties/maps_config.dart`:
 * a rendered image from the Static Images API rather than an embedded map SDK.
 * On the site the reasoning is if anything stronger — `mapbox-gl` is roughly
 * 200 kB of JavaScript before a tile is fetched, on a page whose whole point is
 * that it renders fast and indexes well, and a listing page needs to *show*
 * where a property is. A press on the picture opens the map itself, read-only,
 * in Arabic, and only then is `mapbox-gl` fetched (`SavedLocationMap`, the
 * app's `SavedLocationMap`, 23 Nov 2026).
 *
 * With no token the map is not drawn and the page is exactly what it was. The
 * "open in maps" link is unaffected either way — it never needed a token.
 *
 * The token is public (`pk.…`) and belongs in the client, but restrict it by
 * URL in the Mapbox dashboard: a shipped token's only fence is its restriction.
 */

/** The Kingdom's bounding box — mirrored in `firestore.rules` and in the app. */
export const KINGDOM = { minLat: 15, maxLat: 33, minLng: 34, maxLng: 56 };

export const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "";

export function mapsConfigured(): boolean {
  return MAPBOX_TOKEN.length > 0;
}

export function insideKingdom(
  lat: number | null | undefined,
  lng: number | null | undefined,
): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  return (
    lat >= KINGDOM.minLat &&
    lat <= KINGDOM.maxLat &&
    lng >= KINGDOM.minLng &&
    lng <= KINGDOM.maxLng
  );
}

/**
 * The language every map draws its place names in (maps_config.dart's `MapsConfig.language`; pathwalk F06, 23 Nov
 * 2026: «Riyadh» and «King Saud University» were in English on the app's pin map). Mapbox GL takes it as the map's
 * `language` option, which the Standard style reads; the site's maps all pass it, and `mapLanguage.test.ts` holds each
 * `new gl.Map(` to it.
 */
export const MAP_LANGUAGE = "ar";

/**
 * A rendered map of one pin, as an image URL, or "" when it cannot be drawn.
 *
 * SATELLITE, not the street style, on purpose (maps_config.dart's `staticMapUrl`, 23 Nov 2026): the Static Images API
 * has no language option (measured: `language=ar` and `language=de` return the same English labels), so a street map's
 * names were Latin on a page whose every other word is Arabic. The imagery carries no text at all, and for a plot or a
 * building the roofs and the neighbours say more than a road name would. The interactive map a tap opens is Mapbox GL,
 * in Arabic (`SavedLocationMap`).
 *
 * The default size is the box the picture fills (400x170 at @2x, a phone's width by about 170 px): 640x320@2x was a
 * 324 KB satellite JPEG in the first viewport, for a picture shown at about 360x170.
 *
 * Coordinates go in longitude-first: Mapbox orders them the GeoJSON way, and
 * swapping them puts the pin in the Arabian Sea.
 */
export function staticMapUrl({
  lat,
  lng,
  width = 400,
  height = 170,
  zoom = 15,
}: {
  lat: number | null | undefined;
  lng: number | null | undefined;
  width?: number;
  height?: number;
  zoom?: number;
}): string {
  if (!mapsConfigured() || !insideKingdom(lat, lng)) return "";
  const pin = `pin-l+2E7D32(${lng},${lat})`;
  return (
    `https://api.mapbox.com/styles/v1/mapbox/satellite-v9/static/` +
    `${pin}/${lng},${lat},${zoom},0/${width}x${height}@2x` +
    `?access_token=${encodeURIComponent(MAPBOX_TOKEN)}`
  );
}
