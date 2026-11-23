// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// The places catalogue as the app's `PlaceNames` reads it (mobile-app/lib/data/api/places_api.dart): ids to names and
// names to ids, which the moderators' queue filter needs both ways — a picked place as G13's ids, and the place a
// filter holds as its name. `GET /places` is public and the browser's HTTP cache holds it for the hour the API gives it
// (the same answer `placeIds` and `catalogues` read), so opening the sheet costs one request a session at most; a failed
// read is not kept, so the next opening asks again.
import { apiGet, type ApiError } from "./client";
import type { PlaceLookup } from "@/lib/models/propertyQueueFilter";

/** The catalogue's rows, by id and by name (the first row that has a name wins, as the app's lookups take it). */
export interface PlaceNames extends PlaceLookup {
  /** '' for an unknown or absent id: the model's own «unstated». */
  cityName(id: number | null): string;
  districtName(id: number | null): string;
}

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const rows = (data: unknown, key: string): Record<string, unknown>[] => {
  const list = (data as Record<string, unknown> | null)?.[key];
  return Array.isArray(list) ? list.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null) : [];
};

/** `PlaceNames.fromJson`: tolerant of a missing list (an empty one), strict about what a row's ids are. */
export function placeNamesFrom(data: unknown): PlaceNames {
  const cities = rows(data, "cities").filter((c) => isId(c.id) && typeof c.name === "string")
    .map((c) => ({ id: c.id as number, name: c.name as string, isRegion: c.isRegion === true }));
  const districts = rows(data, "districts").filter((d) => isId(d.id) && isId(d.cityId) && typeof d.name === "string")
    .map((d) => ({ id: d.id as number, cityId: d.cityId as number, name: d.name as string }));
  return {
    cityId: (name) => cities.find((c) => c.name === name)?.id ?? null,
    isRegion: (id) => cities.find((c) => c.id === id)?.isRegion === true,
    districtId: (cityId, name) => districts.find((d) => d.cityId === cityId && d.name === name)?.id ?? null,
    cityName: (id) => (id === null ? "" : cities.find((c) => c.id === id)?.name ?? ""),
    districtName: (id) => (id === null ? "" : districts.find((d) => d.id === id)?.name ?? ""),
  };
}

export type PlaceNamesRead = { ok: true; names: PlaceNames } | { ok: false; error: ApiError };

let loaded: Promise<PlaceNamesRead> | undefined;

/** The catalogue, or why there is none: the fetch's own refusal. Kept once read; a failure is asked again next time. */
export function loadPlaceNames(fetcher?: typeof fetch): Promise<PlaceNamesRead> {
  if (!loaded) {
    const pending = apiGet<unknown>("/places", fetcher).then((r): PlaceNamesRead => (r.ok ? { ok: true, names: placeNamesFrom(r.data) } : { ok: false, error: r.error }));
    loaded = pending;
    void pending.then((l) => { if (!l.ok && loaded === pending) loaded = undefined; });
  }
  return loaded;
}

/** For the tests: forget what was read. */
export function forgetPlaceNames(): void {
  loaded = undefined;
}
