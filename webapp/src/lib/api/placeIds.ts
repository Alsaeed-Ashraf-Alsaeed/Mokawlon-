// منصة مقاولون — a property's place as the new backend's ids (W-2i): the city and the district the composer's picker
// chose, by name, to the ids GET /places answers, matched as the app matches them (PlaceNames.cityId and districtId,
// mobile-app/lib/data/api/places_api.dart): the exact name, the first row that has it, a district only within its
// city. The picker's names are the database's (cities and districts, measured equal when this was written), so a name
// the catalogue does not know means the two have drifted, and the caller refuses rather than sending no place.
//
// The catalogue is fetched once per page and kept; a failed fetch is not kept, so the next call asks again. It is
// the same answer the sign-up's catalogue reads (./catalogues), which the browser's HTTP cache holds for the hour the
// API's cache-control gives it.
import { apiGet } from "./client";

interface PlaceIds {
  cities: Map<string, number>;
  /** By `${cityId}|${name}`: district names repeat across cities. */
  districts: Map<string, number>;
}

/** The catalogue, or why there is none: the fetch's own code, or `malformed_catalogue` for an answer not its shape. */
type Loaded = { ok: true; ids: PlaceIds } | { ok: false; code: string };

let loaded: Promise<Loaded> | undefined;

const districtKey = (cityId: number, name: string) => `${cityId}|${name}`;
const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

function placeIds(fetcher?: typeof fetch): Promise<Loaded> {
  if (!loaded) {
    const pending = apiGet<unknown>("/places", fetcher).then((r): Loaded => {
      if (!r.ok) return { ok: false, code: r.error.code };
      const data = r.data as { cities?: unknown; districts?: unknown } | null;
      if (!data || !Array.isArray(data.cities) || !Array.isArray(data.districts)) return { ok: false, code: "malformed_catalogue" };
      const cities = new Map<string, number>();
      for (const c of data.cities as Array<Record<string, unknown> | null>) {
        if (isId(c?.id) && typeof c.name === "string" && !cities.has(c.name)) cities.set(c.name, c.id);
      }
      const districts = new Map<string, number>();
      for (const d of data.districts as Array<Record<string, unknown> | null>) {
        if (!isId(d?.id) || !isId(d.cityId) || typeof d.name !== "string") continue;
        const key = districtKey(d.cityId, d.name);
        if (!districts.has(key)) districts.set(key, d.id);
      }
      return { ok: true, ids: { cities, districts } };
    });
    loaded = pending;
    // Not kept when it failed: a later call asks again.
    void pending.then((l) => { if (!l.ok && loaded === pending) loaded = undefined; });
  }
  return loaded;
}

/**
 * The ids of the city and the district named (each trimmed): null for a name the catalogue does not know, and for no
 * district; or, when the catalogue cannot be read, why not.
 */
export async function placeIdsFor(
  city: string, district: string, fetcher?: typeof fetch,
): Promise<{ ok: true; cityId: number | null; districtId: number | null } | { ok: false; code: string }> {
  const l = await placeIds(fetcher);
  if (!l.ok) return l;
  const cityId = l.ids.cities.get(city.trim()) ?? null;
  const name = district.trim();
  const districtId = cityId === null || !name ? null : (l.ids.districts.get(districtKey(cityId, name)) ?? null);
  return { ok: true, cityId, districtId };
}

/** For the tests: forget what was fetched. */
export function forgetPlaceIds(): void {
  loaded = undefined;
}
