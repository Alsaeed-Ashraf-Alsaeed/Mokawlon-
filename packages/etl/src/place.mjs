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

/**
 * Several cities in one string, such as «جده ومكه» or «الدمام الخبر».
 *
 * The owner decided on 11 September 2026 (YOUR-STEPS, item A) that a contractor
 * who names several cities serves several, and appears under each. Pure over
 * `resolve` (text → a city id, or null) so it is tested without a database.
 *
 * Greedy from the left, longest span first, because a city's name can be more
 * than one word (مكة المكرمة, خميس مشيط). A word may carry the conjunction و on
 * its front (ومكه); the span is tried as written first, since a name can begin
 * with it (وادي الدواسر). EVERY word must belong to a city: a string with
 * anything else in it is not a list of cities, and stays unresolved rather than
 * guessed at. Answers the cities in the order written, each once, or null.
 */
export async function splitCities(raw, resolve) {
  const words = String(raw ?? '').split(/[\s،,/]+/).filter((w) => w && w !== 'و');
  const found = [];
  for (let i = 0; i < words.length;) {
    let hit = null, used = 0;
    for (let take = words.length - i; take >= 1 && hit === null; take--) {
      const span = words.slice(i, i + take).join(' ');
      const candidates = span.startsWith('و') && span.length > 1 ? [span, span.slice(1)] : [span];
      for (const text of candidates) {
        const id = await resolve(text);
        if (id != null) { hit = id; used = take; break; }
      }
    }
    if (hit === null) return null;
    if (!found.includes(hit)) found.push(hit);
    i += used;
  }
  return found.length ? found : null;
}

export async function placeResolver(sql) {
  const cities = new Map();
  const districts = new Map();
  const spans = new Map();
  const regions = new Map();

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
      // about whether a contractor serves one city or several. The owner
      // answered on 11 September 2026 (YOUR-STEPS, item A): several. So a string
      // that is a list of cities resolves below, after this, to every city it
      // names; only the city-with-district half is recovered here.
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

      // A LIST OF CITIES — «جده ومكه», «الدمام الخبر». Tried last, after a city
      // with its district, so «جده حي البوادي» stays one place. It resolves only
      // when every word belongs to a city; the account takes the first named,
      // and the contractors loader serves all of them.
      const several = await splitCities(place, async (text) => {
        if (!spans.has(text)) {
          const { rows: [s] } = await sql.query(
            `SELECT c.id, c.region_id FROM cities c
              WHERE c.name_ar = $1 OR c.name_folded = ar_fold($1)
                 OR EXISTS (SELECT 1 FROM place_aliases a
                             WHERE a.city_id = c.id AND a.alias_folded = ar_fold($1))
              LIMIT 1`, [text]);
          spans.set(text, s ?? null);
          if (s) regions.set(s.id, s.region_id);
        }
        return spans.get(text)?.id ?? null;
      });
      if (several) {
        const hit = { city: several[0], region: regions.get(several[0]), cities: several,
                      sentinel: false, recoveredFrom: 'cities' };
        cities.set(place, hit);
        return hit;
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
