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
      if (c) {
        const hit = { city: c.id, region: c.region_id, sentinel: false };
        cities.set(place, hit);
        return hit;
      }

      // A CITY WITH SOMETHING AFTER IT — «جده حي البوادي», «الرياض البطحاء».
      //
      // Tried only after everything above has failed, and only when the
      // remainder is a DISTRICT of the city the leading words name. That
      // restriction is the whole of the judgement: «جده حي البوادي» is one place
      // written with its neighbourhood, «جده ومكه» is two cities, and a bare
      // first-word match cannot tell them apart.
      //
      // A reviewer read all 41 unresolved multi-word strings and established
      // that first-word matching never puts somebody in a city they did not
      // name — the error is under-inclusion rather than mis-location, which is
      // strictly less harm than today, where they appear in no city at all. But
      // about half name two cities, and choosing the first is a product decision
      // about whether a contractor serves one city or several:
      // `contractor_service_areas` is built for several, and `verifiers.mjs`
      // currently calls more than one an error. Those stay unresolved and go to
      // the owner; only the unambiguous half is recovered here.
      // (`mokawlon-3a`, who raised it six times and was right each time.)
      //
      // The district comes back too — having identified it, making the caller
      // re-derive it is how the two would drift.
      const words = place.split(/\s+/).filter(Boolean);
      for (let take = words.length - 1; take >= 1; take--) {
        const head = words.slice(0, take).join(' ');
        // `حي` is the word "neighbourhood", not part of the name: the catalogue
        // stores `البوادي` and people write `حي البوادي`. Dropping it is the
        // difference between this recovering rows and recovering none, which is
        // what the first version did.
        const tail = words.slice(take).join(' ').replace(/^حي\s+/, '');
        const { rows: [p2] } = await sql.query(
          `SELECT c.id, c.region_id, d.id AS district_id
             FROM cities c
             JOIN districts d ON d.city_id = c.id
                              AND (d.name_ar = $2 OR d.name_folded = ar_fold($2))
            WHERE c.name_ar = $1 OR c.name_folded = ar_fold($1)
               OR EXISTS (SELECT 1 FROM place_aliases a
                           WHERE a.city_id = c.id AND a.alias_folded = ar_fold($1))
            LIMIT 1`, [head, tail]);
        if (p2) {
          const hit = { city: p2.id, region: p2.region_id, district: p2.district_id,
                        sentinel: false, recoveredFrom: 'city_and_district' };
          cities.set(place, hit);
          return hit;
        }
      }

      const out = { city: null, region: null, sentinel: false };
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
