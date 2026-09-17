// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { NextResponse } from "next/server";
import { livePropertyPins, pinsToGeoJson } from "@/lib/data/propertyPins";

/**
 * The map's pins, as GeoJSON.
 *
 * Served as a route rather than inlined into the map page so the page shell
 * renders instantly and the pins arrive as the map is still loading its own
 * script — and so the same feed can be cached at the edge and reused by the
 * phone app one day. Public, like every listing surface: only live listings
 * reach here, and only the fields a card shows.
 */
export const runtime = "nodejs";

export async function GET() {
  const pins = await livePropertyPins();
  return NextResponse.json(pinsToGeoJson(pins), {
    headers: {
      // The data layer caches for 300s; the edge and the browser may hold it
      // for a minute and serve it stale for another while they refetch.
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
