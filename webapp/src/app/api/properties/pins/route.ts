// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { NextResponse } from "next/server";
import { livePropertyPins, pinsToGeoJson } from "@/lib/data/propertyPins";
import { boardFiltersFrom } from "@/lib/models/boardFilters";

/**
 * The map's pins, as GeoJSON, for the property board's filters.
 *
 * Served as a route rather than inlined into the map page so the page shell renders instantly and the pins arrive as
 * the map is still loading its own script. Public, like every listing surface: only live listings reach here, and
 * only the fields a card shows.
 *
 * THE BOARD'S QUERY STRING (3eb0ef22: the map's «الفلاتر» «does the exact same as the listings properties»): the same
 * parameters the list's URL carries, read by the same `boardFiltersFrom`, so the map and the list ask the same
 * question. The order is no part of it (the map orders its own list), so the map asks without it and one cached
 * answer serves every order. `truncated` says the cap was reached.
 */
export const runtime = "nodejs";

export async function GET(request: Request) {
  const filters = boardFiltersFrom(new URL(request.url).searchParams);
  const { pins, truncated } = await livePropertyPins(filters);
  return NextResponse.json(pinsToGeoJson(pins, truncated), {
    headers: {
      // The data layer holds each filter set for 300s; the edge and the browser may hold an answer for a minute and
      // serve it stale for another while they refetch. Per URL, so per filter set.
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    },
  });
}
