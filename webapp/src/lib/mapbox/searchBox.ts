// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The Mapbox Search Box API, as the composer uses it.
 *
 * Two calls per completed search: `/suggest` as the author types, `/retrieve`
 * when they pick a row. Both carry the same `session_token`, which is what
 * Mapbox bills as ONE session — without it every keystroke is its own billable
 * request. The token is a UUID minted when the search box mounts and replaced
 * after each retrieve, which is exactly the session boundary Mapbox describes.
 *
 * Everything is fenced to the Kingdom: `country=sa` and the bounding box the
 * rules enforce, so a suggestion can never resolve to a pin the write would
 * then refuse. `language=ar` gives Arabic names, which is what fills the
 * district field.
 *
 * Runs in the browser only — the token is the public `pk.` one, same as the
 * map tiles, and the calls are the author's own session.
 */
import { KINGDOM, MAPBOX_TOKEN } from "@/lib/maps";

export interface PlaceSuggestion {
  id: string;
  name: string;
  /** "الرياض، السعودية" — the line under the name. */
  placeFormatted: string;
  /** The city-level context name, when Mapbox named one. */
  place: string;
  /** The neighbourhood, when named — prefills the district. */
  neighborhood: string;
}

export interface ResolvedPlace extends PlaceSuggestion {
  lat: number;
  lng: number;
}

const BASE = "https://api.mapbox.com/search/searchbox/v1";

const bbox = `${KINGDOM.minLng},${KINGDOM.minLat},${KINGDOM.maxLng},${KINGDOM.maxLat}`;

export const newSessionToken = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

type Ctx = { name?: string } | undefined;
type SuggestRow = {
  mapbox_id: string;
  name: string;
  feature_type?: string;
  place_formatted?: string;
  context?: { place?: Ctx; locality?: Ctx; neighborhood?: Ctx; district?: Ctx };
};

/**
 * Saudi districts come back from Mapbox under `locality` at least as often
 * as under `neighborhood` — النرجس is a locality of الرياض in its data — and
 * when the suggestion IS the district, its own name is the district. All
 * three are tried, in that order.
 */
function rowToSuggestion(r: SuggestRow): PlaceSuggestion {
  const ctx = r.context ?? {};
  const isDistrictLike = r.feature_type === "neighborhood" || r.feature_type === "locality";
  return {
    id: r.mapbox_id,
    name: r.name,
    placeFormatted: r.place_formatted ?? "",
    place: ctx.place?.name ?? "",
    // A locality's `name` arrives as its whole formatted address —
    // "النرجس، الرياض، منطقة الرياض، السعودية" — and only the first segment is
    // the district.
    neighborhood:
      ctx.neighborhood?.name ??
      ctx.locality?.name ??
      (isDistrictLike ? r.name.split(/[،,]/)[0].trim() : ""),
  };
}

/**
 * `near` is `[longitude, latitude]`: where the ranking leans (the picked district's spot, else the picked city's frame:
 * `placeGeo.ts`'s `nearOf`), so «الملز» typed by someone in جدة finds the one in their city, not a lookalike four
 * regions away. None: no lean.
 */
export async function suggestPlaces(
  query: string,
  sessionToken: string,
  signal?: AbortSignal,
  near?: readonly [number, number] | null,
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (!MAPBOX_TOKEN || q.length < 2) return [];
  const url =
    `${BASE}/suggest?q=${encodeURIComponent(q)}&language=ar&country=sa` +
    (near ? `&proximity=${near[0]},${near[1]}` : "") +
    `&bbox=${bbox}&limit=6&types=place,locality,neighborhood,street,address` +
    `&session_token=${encodeURIComponent(sessionToken)}` +
    `&access_token=${encodeURIComponent(MAPBOX_TOKEN)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = (await res.json()) as { suggestions?: SuggestRow[] };
  return (data.suggestions ?? []).map(rowToSuggestion);
}

export async function retrievePlace(
  suggestion: PlaceSuggestion,
  sessionToken: string,
): Promise<ResolvedPlace | null> {
  if (!MAPBOX_TOKEN) return null;
  const url =
    `${BASE}/retrieve/${encodeURIComponent(suggestion.id)}` +
    `?session_token=${encodeURIComponent(sessionToken)}&language=ar` +
    `&access_token=${encodeURIComponent(MAPBOX_TOKEN)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    features?: { geometry?: { coordinates?: [number, number] }; properties?: SuggestRow }[];
  };
  const f = data.features?.[0];
  const c = f?.geometry?.coordinates;
  if (!c) return null;
  // GeoJSON order: longitude first. Swapping them puts the pin in the Arabian Sea.
  const [lng, lat] = c;
  if (
    lat < KINGDOM.minLat || lat > KINGDOM.maxLat ||
    lng < KINGDOM.minLng || lng > KINGDOM.maxLng
  ) {
    return null;
  }
  const props = f.properties ? rowToSuggestion(f.properties) : suggestion;
  return {
    ...suggestion,
    place: suggestion.place || props.place,
    neighborhood: suggestion.neighborhood || props.neighborhood,
    lat,
    lng,
  };
}
