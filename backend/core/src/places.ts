// منصة مقاولون — place names to ids and back, for the boards that move to Postgres.
//
// The website names places: a board URL carries «الرياض» or «جدة», a district
// «العليا», and a card prints the city and the district. Postgres stores ids:
// `city_id`, `region_id`, `district_id`, all integer identity keys assigned by the
// seed in insertion order — so the website cannot know them without asking, and
// hard-coding them would be a copy that drifts on the next reseed.
//
// So one read returns the whole reference catalogue (13 regions, 138 cities, 612
// districts: small, public, changed only by a migration), and two pure functions
// translate against it. The website loads it once per server process.
//
// ## The filter keeps the Firestore board's meaning
//
// The Firestore board filters with one tag from `placeFilterTag` in
// `webapp/src/lib/cities.ts`:
//   - a district that is a listed district of the place narrows to that district;
//   - otherwise a place that names a region means the whole region — «الرياض» names
//     the province and its capital, and a filter reads the pair as the province,
//     the wider and therefore safer default;
//   - otherwise a city means that city;
//   - a place that is none of these matches nothing, because its tag is on no
//     listing — which is `NO_PLACE` here, never "no filter".
// A district that is not a listed district of the place is ignored, as there.
//
// The names are compared EXACTLY but for the tatweel, AND THAT IS A CONTRACT ON THE CALLER.
// The Firestore board canonicalised inside `placeFilterTag`; this does not, so a raw alias
// spelling («جده», «مكه») matches nothing here (`mokawlon-3e`: 18 of 18 aliases, an empty
// board each). The website calls this only through `webapp/src/lib/data/placeCatalogue.ts`,
// which runs `canonicalCity` first, and its test holds every alias. The seed holds exactly
// the canonical names (`places.db.test.ts`).
//
// The one thing ignored is the tatweel (U+0640). The catalogue named «مكة المكرمة» and «الجوف»
// with one until 0564 (F-sweep F03) and the site's canonical spelling still has it, so a
// compare that kept it would give the paused site an empty board for both. It cannot join
// two places: `cities_folded` and `districts_folded` are unique on `ar_fold`, which drops the
// tatweel and more.

export interface Queryer { query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> }

export interface PlaceCatalogue {
  regions: { id: number; name: string }[];
  cities: { id: number; name: string; regionId: number; isRegion: boolean }[];
  districts: { id: number; cityId: number; name: string }[];
}

/** The trade catalogue over HTTP (`GET /api/v1/trades`, 54a): ids and labels, in the seed's order. */
export const TRADE_CATALOGUE_SCHEMA = {
  type: 'object',
  properties: { items: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, label: { type: 'string' } }, required: ['id', 'label'] } } },
  required: ['items'],
} as const;

/** The catalogue's JSON shape over HTTP (`GET /api/v1/places`, 53a): ids and names, nothing else. */
export const PLACE_CATALOGUE_SCHEMA = {
  type: 'object',
  properties: {
    regions: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' } }, required: ['id', 'name'] } },
    cities: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' }, regionId: { type: 'integer' }, isRegion: { type: 'boolean' } }, required: ['id', 'name', 'regionId', 'isRegion'] } },
    districts: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, cityId: { type: 'integer' }, name: { type: 'string' } }, required: ['id', 'cityId', 'name'] } },
  },
  required: ['regions', 'cities', 'districts'],
} as const;

/** The reference catalogue. Reference tables are public read, with no row security. */
export async function placeCatalogue(db: Queryer): Promise<PlaceCatalogue> {
  const regions = (await db.query(
    'SELECT id, name_ar FROM regions ORDER BY ordinal, id')).rows;
  const cities = (await db.query(
    'SELECT id, name_ar, region_id, is_region FROM cities ORDER BY ordinal, id')).rows;
  const districts = (await db.query(
    'SELECT id, city_id, name_ar FROM districts ORDER BY city_id, ordinal, id')).rows;
  return {
    regions: regions.map((r) => ({ id: Number(r.id), name: String(r.name_ar) })),
    cities: cities.map((r) => ({
      id: Number(r.id), name: String(r.name_ar), regionId: Number(r.region_id), isRegion: r.is_region === true,
    })),
    districts: districts.map((r) => ({ id: Number(r.id), cityId: Number(r.city_id), name: String(r.name_ar) })),
  };
}

/**
 * The trades, by id — the catalogue the requests board needs (7a).
 *
 * A request stores `trade_id`s and the website names trades: a board URL carries
 * «سباك» and a card's heading is the chosen trades joined. The ids are assigned by the
 * seed in insertion order, so the website cannot know them without asking, and reading
 * them off the generated `TRADES` array's ORDER would be a copy that drifts on the next
 * reseed — the argument this file makes for places, unchanged.
 *
 * 80 rows, public read, no row security; the website loads it once per process.
 */
export async function tradeCatalogue(db: Queryer): Promise<{ id: number; label: string }[]> {
  const { rows } = await db.query('SELECT id, label FROM trades ORDER BY ordinal, id');
  return rows.map((r) => ({ id: Number(r.id), label: String(r.label) }));
}

/** A name trimmed and without the tatweel (U+0640): the only spelling difference [placeFilter] forgives. */
const bare = (name: string): string => name.replace(/\u0640/g, '').trim();

/** A filter matching no listing: a place that is not in the catalogue. */
export const NO_PLACE = Object.freeze({ none: true as const });

export type PlaceFilter =
  | Record<string, never>
  | { region: number }
  | { city: number }
  | { district: number }
  | typeof NO_PLACE;

/**
 * The board filter for a place and, optionally, a district of it. `{}` is no filter
 * (no place asked for); `NO_PLACE` is a place that matches nothing.
 */
export function placeFilter(cat: PlaceCatalogue, place?: string | null, district?: string | null): PlaceFilter {
  const p = bare(place ?? '');
  if (p === '') return {};
  const d = bare(district ?? '');
  const city = cat.cities.find((c) => bare(c.name) === p);
  if (city && d !== '') {
    const hit = cat.districts.find((x) => x.cityId === city.id && bare(x.name) === d);
    if (hit) return { district: hit.id };
  }
  const region = cat.regions.find((r) => bare(r.name) === p);
  if (region) return { region: region.id };
  if (city) return { city: city.id };
  return NO_PLACE;
}

/**
 * The names a card prints. The district is the catalogue's name when the listing
 * chose one, else what the advertiser typed (`district_raw`, which G1 already
 * publishes), else nothing.
 */
export function placeNamesOf(
  cat: PlaceCatalogue,
  row: { cityId: number | null; districtId: number | null; districtRaw?: string | null },
): { city: string | null; district: string | null } {
  const city = row.cityId === null ? null : cat.cities.find((c) => c.id === row.cityId)?.name ?? null;
  const named = row.districtId === null ? null : cat.districts.find((x) => x.id === row.districtId)?.name ?? null;
  const raw = (row.districtRaw ?? '').trim();
  return { city, district: named ?? (raw === '' ? null : raw) };
}
