// منصة مقاولون — a location string becomes a city, or says why not.
//
// Resolved by the DATABASE, not here. `ar_fold` is already defined there and
// already tested there, and the schema's own generated columns are built on
// it — a JavaScript fold would agree with it until it did not, which is the
// `parse_loose_price` lesson. So this caches the answers the database gives
// rather than computing any.
//
// The order is the one `city-aliases-drift` tests and `normalize_cities.js`
// used: exact name, then a listed alias, then a fold of the city name.
const SENTINEL = new Set(['', 'الكل', 'كل المدن', 'all']);
export const isSentinel = (s) => SENTINEL.has(String(s ?? '').trim());

export async function placeResolver(sql) {
  const cities = new Map();
  const districts = new Map();

  return {
    /** { city, region } or null, with `sentinel` telling the two nulls apart. */
    async city(raw) {
      const place = String(raw ?? '').trim();
      if (isSentinel(place)) return { city: null, region: null, sentinel: true };
      if (cities.has(place)) return cities.get(place);
      const { rows: [c] } = await sql.query(
        `SELECT c.id, c.region_id FROM cities c
          WHERE c.name_ar = $1 OR c.name_folded = ar_fold($1)
             OR EXISTS (SELECT 1 FROM place_aliases a
                         WHERE a.city_id = c.id AND a.alias_folded = ar_fold($1))
          LIMIT 1`, [place]);
      const out = c ? { city: c.id, region: c.region_id, sentinel: false }
                    : { city: null, region: null, sentinel: false };
      cities.set(place, out);
      return out;
    },

    /**
     * A district only means anything inside its city — `districts` is keyed
     * `(id, city_id)` and the foreign key from a board carries both. So a
     * district string with no city resolves to nothing rather than to the
     * first district of that name in the country.
     */
    async district(raw, cityId) {
      const name = String(raw ?? '').trim();
      if (!name || !cityId) return null;
      const key = `${cityId}|${name}`;
      if (districts.has(key)) return districts.get(key);
      const { rows: [d] } = await sql.query(
        `SELECT id FROM districts
          WHERE city_id = $2 AND (name_ar = $1 OR name_folded = ar_fold($1)) LIMIT 1`,
        [name, cityId]);
      const out = d?.id ?? null;
      districts.set(key, out);
      return out;
    },
  };
}
