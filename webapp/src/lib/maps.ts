// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Mapbox configuration for قسم العقارات — the website half.
 *
 * Deliberately the same design as `mobile-app/lib/data/properties/maps_config.dart`:
 * a rendered image from the Static Images API rather than an embedded map SDK.
 * On the site the reasoning is if anything stronger — `mapbox-gl` is roughly
 * 200 kB of JavaScript before a tile is fetched, on a page whose whole point is
 * that it renders fast and indexes well, and a listing page needs to *show*
 * where a property is, not let anyone fly around the Kingdom.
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
 * A rendered map of one pin, as an image URL, or "" when it cannot be drawn.
 *
 * Coordinates go in longitude-first: Mapbox orders them the GeoJSON way, and
 * swapping them puts the pin in the Arabian Sea.
 */
export function staticMapUrl({
  lat,
  lng,
  width = 640,
  height = 320,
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
    `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/` +
    `${pin}/${lng},${lat},${zoom},0/${width}x${height}@2x` +
    `?access_token=${encodeURIComponent(MAPBOX_TOKEN)}&language=ar`
  );
}
