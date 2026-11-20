// منصة مقاولون — G3: the map's pins, and the viewport query the map never had.
//
// ## What ships today, because it decides what this is allowed to be
//
// `webapp/src/lib/data/propertyPins.ts` reads the newest 500 approved
// properties, keeps the ones that are live and inside the Kingdom, and serves
// every one of their coordinates as GeoJSON to anyone who asks. No bbox, no
// offer filter, unauthenticated, edge-cached for five minutes. The Flutter map
// (`properties_map_page.dart`) mirrors that exact shape.
//
// So a precise coordinate per live advert is not a decision this endpoint gets
// to make — it is the product, already shipped, on both clients. G3 is narrower
// WITH a bbox and EQUAL without it: same cap of 500, plus a viewport and an
// offer filter that can only remove rows, and the no-bbox path serves exactly
// what the site serves today. "Strictly narrower" is what this said and it
// overstated the unbounded case by the whole of it (`mokawlon-e6`), which
// matters because that path is the default and the one a client hits first. Its own comment predicted this file: "at five hundred the section will
// have outgrown one-shot loading and need a viewport query — a different index
// and a different day".
//
// ## THE CAP IS A COST CEILING, NOT A PRIVACY BOUNDARY, and saying otherwise
// would be the more comfortable sentence
//
// It is tempting to describe 500 as the thing that limits exposure. It is not,
// and the reasoning matters more than the number: anyone who can pass a bbox can
// tile the Kingdom and collect every pin regardless of the cap, in as many
// requests as they care to make. A cap bounds SERVER WORK PER REQUEST. It does
// not bound what a determined reader can accumulate, and treating it as though
// it does is how a limit acquires a protective reputation it never earned.
//
// What actually bounds exposure is the FIELD LIST below, and that is where the
// care goes. `properties_live` carries `contact_phone`, `owner_id`,
// `national_address` and the licence numbers; a pin carries none of them. A map
// popup needs a title, a price, a picture and a link — the rest is one click
// away on G5, which is the endpoint that decided to publish a phone number.
//
// ## Why a coordinate is publishable here when a contractor's is not
//
// The product-versus-person test. A property advert's location IS the thing
// being advertised: a buyer cannot evaluate a villa without knowing where it
// stands, and the seller pinned it themselves in order to be found. A
// contractor's location is a fact about a person who wants to be contacted, not
// visited, which is why C6 aggregates to a city and publishes no point at all.
// Same column type, opposite answer, and the discriminator is whose location it
// is rather than how precise the column can be.
// ## THE GIST INDEX IS UNREACHABLE FOR THE ROLE THAT SERVES THIS, and the
// reason is structural rather than a planner whim
//
// `properties_geo` is a partial GiST on `location` whose predicate is a
// conjunct-for-conjunct subset of `properties_live`'s, so the implication holds
// and the index looks obviously usable. It is — for `mokawlon_owner`. It is not
// for `mokawlon_app`, which is the role the API connects as.
//
// Measured at 40,000 live pinned properties, half crowded into a Riyadh-sized
// box because that is the shape a real map has. Same statement, same data, two
// roles:
//
//     mokawlon_owner   Bitmap Index Scan on properties_geo    2,072 buffers
//     mokawlon_app     Seq Scan, 40,000 rows                 44,265 buffers
//
// 21x the pages. And it is not the planner declining a cheap index: with
// `enable_seqscan = off` the app role still does not choose `properties_geo`,
// it picks an unrelated btree and reads 82,608 buffers. It CANNOT use it.
//
// THE MECHANISM. Under RLS, Postgres must evaluate the security qual before any
// user qual that is not LEAKPROOF — otherwise a non-leakproof function could
// disclose values from rows the caller may not see. `point <@ box` is
// implemented by `on_pb`, and `on_pb` is not leakproof:
//
//     SELECT proleakproof FROM pg_proc WHERE proname = 'on_pb';   -- false
//
// So the bbox cannot be pushed beneath the policy into an index condition, and
// what remains is a filter over every live row. `properties_geo` is dead for
// every caller that is not the owner.
//
// NOT FIXED HERE, because every fix is somebody else's decision. Marking a core
// geometric function leakproof needs superuser and changes a global;
// restructuring `properties_read` so the public arm is a plain conjunct rather
// than one arm of a disjunction is a security change that wants its own review.
// At twenty live properties none of it is measurable. It is written down with
// the numbers and the cause so that whoever meets it at forty thousand starts
// from here rather than from a plan they cannot explain.
//
// This is the third surface where the same shape has been measured — the memory
// of it is `rls-cost-is-the-disjunction`, from `accounts_read` costing 34x on
// `contractor_directory`. The lesson that keeps being relearned is that a plan
// measured as the owner is a plan for a role the API never uses.
//
// The unbounded case is unaffected and cheap: no bbox means no `<@`, so
// `properties_strip` serves it — 29 buffers, measured while its tiebreak still ran
// ascending; `0321` turned it to `(posted_at DESC, id DESC)`, the order this reads —
// and that is exactly today's production shape.
//
// MEASURED AGAIN 17 Nov 2026 (pfilter), WHEN THE BOARD'S FILTERS CAME HERE, AND THAT SENTENCE NO LONGER HOLDS AT
// SCALE. 40,000 live properties (vacuumed, analysed, `updated_at` spread), as `mokawlon_app`, `offerGroup=sale`, no
// bbox, LIMIT 501: the planner walks `properties_history_published` (updated_at DESC — the moderators' history
// index, no use to this order) over all 28,000 sale rows and top-N sorts them, 30,000–68,000 buffers; with
// `enable_sort = off` it reads `properties_strip`, 544 buffers. The same statement as the owner takes
// `properties_strip`, 42 buffers, and plain SQL over `properties` costs that index at 4,880 as it should: only under
// the row-security qual does its estimate fall to 6.76 for 15,000 rows. G1 is untouched (its LIMIT ≤ 50 keeps the
// board index cheaper). The filters do not cause it — each only shrinks the rows walked (district 10k, region 6k,
// two days 4k buffers) — and it was the plan before them. NOT FIXED HERE: the cause is a planner estimate under RLS
// and wants its own measurement and its own batch; at today's tens of adverts it costs nothing measurable.
//
// FIXED 17 Nov 2026 (pfilter, 0480), for both of the above: G3 reads through `property_map_pins`, a SECURITY DEFINER
// function holding the public gate and G1's clauses, so its statement is planned as the table's owner, with the
// statistics and with `<@` free to reach the GiST. Same 40,000, sale, the cover photo included: 73,010 → 3,030
// buffers with no other filter, 70,186 → 1,503 for a small viewport (`properties_geo`), 52,526 → 2,640 for a
// district. The paragraphs above stay as the record of why; the leakproof pin below still holds for the app role.
//
// THE ESTIMATE'S CAUSE, FOUND 20 Nov 2026 (pfields, 0492): `properties_history_published`'s predicate said
// `deal_status <> 'closed'` (0425). Under row security an enum's `<>` is estimated from the distinct count alone, and with
// every deal 'available' (one distinct value) that is no rows, so a walk of the index cost almost nothing. 0492 names
// the open deals instead, which G1 and the goods board needed. The map keeps its function: the viewport's `<@` is not
// leakproof either, and that, not the history index, is what kept it off `properties_geo`.
//
// AND A WIDE VIEWPORT IS READ NEWEST FIRST, 20 Nov 2026 (pfields, 0495). `<@` is estimated at a fixed 0.1% of the table
// whatever the box, so every viewport went through `properties_geo` and read every pin inside it: the Kingdom's box
// cost 228,859 buffers / 366 ms at 74,150 adverts, a request anyone may make. The function now counts the box's pins
// through the GiST first (an index-only read, capped) and, past the cap, writes the box with `<@@`, the same function
// estimated as removing almost nothing, so the statement is planned as the map without a viewport: 4,123 buffers / 5 ms.
// The same pins either way; the migration's header has the numbers and what it leaves (a crowded box where the filter's
// own adverts are few walks the filtered slice).
//
// AND THE GATES ARE ASKED OF THE NEWEST ROWS ONLY, 20 Nov 2026 (pfields, 0496): the app's own path, no viewport. The
// gates (account_is_live, a type's bounds for rooms, baths and floors, a multiChoice's published options) pass almost
// every advert, but the planner cannot see that, so it expected few matches, read every one and sorted: villas for rent
// with floors ≥ 3 cost 64,418 buffers / 66 ms for 501 pins. The function now takes the filters' newest 2 x limit rows
// first and asks the gates of those, reading on only when the gates refused more than half of them: 6,548 / 5.6 ms. The
// same pins in the same order; each clause G1 writes with a gate in it is in the body in two halves, the filter then its
// gate (`api/test/property-pins.db.test.ts` finds them so).
//
// (My first attempt at this measurement was worthless twice over, and both are
// worth recording. The fixture drove longitude and latitude from one counter, so
// every point lay on a diagonal lattice and a realistic rectangle contained
// NOTHING — a Bitmap Index Scan over zero rows, which proves the index was
// CHOSEN and says nothing about what it costs. And the run after that measured
// 40,623 buffers over dead tuples left by an INSERT the deferred photo-floor
// trigger had rejected, on a table I had not checked was populated.)
import { type BoardFilterQuery, type Queryer } from './properties.ts';

/** The same 500 the site serves today. A map that truncates lies about density. */
export const PIN_LIMIT = 500;

/**
 * The Kingdom's bounding box, matching the CHECK on `properties.location`
 * (`0080_properties.sql`) and `insideKingdom` in the webapp.
 *
 * A point is `(lng, lat)` — `location[0]` is checked against 34..56 and
 * `location[1]` against 15..33 — and getting that order wrong silently swaps
 * every axis, so it is written out here rather than remembered at each use.
 */
export const KINGDOM = { west: 34, south: 15, east: 56, north: 33 } as const;

export interface Bbox { west: number; south: number; east: number; north: number }

/**
 * Parse `west,south,east,north`, or refuse.
 *
 * REFUSES RATHER THAN CLAMPS, and the difference is a silent lie. A bbox that
 * clamps to the Kingdom would answer a query about Cairo with pins in Tabuk, and
 * the caller — a map, which will draw them wherever the server says — has no way
 * to tell that it asked one question and was answered another. `null` here
 * becomes a 400.
 */
export function parseBbox(raw: string): Bbox | null {
  const parts = raw.split(',');
  if (parts.length !== 4) return null;
  const n = parts.map((p) => {
    const t = p.trim();
    // Number('') is 0 and Number(' ') is 0, so the emptiness test comes first.
    if (t === '' || !/^-?\d+(\.\d+)?$/.test(t)) return Number.NaN;
    return Number(t);
  });
  if (n.some((v) => !Number.isFinite(v))) return null;
  const [west, south, east, north] = n as [number, number, number, number];
  // A degenerate or inverted box is a caller bug, not an empty result: `<@` on
  // an inverted box silently normalises it in Postgres, so refusing here is what
  // stops a transposed pair returning plausible pins from the wrong rectangle.
  if (!(west < east && south < north)) return null;
  if (west < KINGDOM.west || east > KINGDOM.east) return null;
  if (south < KINGDOM.south || north > KINGDOM.north) return null;
  return { west, south, east, north };
}

export interface Pin {
  id: string;
  slug: string | null;
  lng: number;
  lat: number;
  title: string;
  price: number | null;
  priceNegotiable: boolean;
  propertyType: string | null;
  offerType: string | null;
  offerGroup: string | null;
  cityId: number | null;
  districtId: number | null;
  /** The district as typed, where no catalogue district was chosen — G1's card publishes the same column. */
  districtRaw: string | null;
  coverImage: string | null;
}

export interface FeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    id: string;
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: Omit<Pin, 'lng' | 'lat'>;
  }[];
  /** True when the cap was reached, so a client can say so instead of implying completeness. */
  truncated: boolean;
}

/**
 * The viewport, the cap, and the property board's own filters (owner, 17 Nov 2026: the map's «الفلاتر» «does the
 * exact same as the listings properties»). The filters are G1's: `boardFilterWhere`'s clauses, text for text, inside
 * 0480's function, and `api/test/property-pins.db.test.ts` renders `boardFilterWhere` and finds each one there, so the map and the list
 * cannot disagree on what a filter means. Every one can only remove pins, so the cap and the field
 * list above are unchanged by them.
 */
export interface PinQuery extends BoardFilterQuery { bbox?: Bbox; limit?: number }

/**
 * G3. Live pins as GeoJSON.
 *
 * `location IS NOT NULL` is the pin filter and it is separate from liveness: an
 * advert with no coordinate is perfectly live and simply has nothing to draw.
 * The webapp did this after the read, in `toPin`, because it could not express
 * it in the query — which is also why its 500 was 500 DOCUMENTS and its output
 * could be far fewer pins. Here the cap counts what is actually returned.
 */
export async function propertyPins(
  db: Queryer, q: PinQuery = {},
): Promise<FeatureCollection> {
  const limit = Number.isInteger(q.limit) && (q.limit as number) > 0
    ? Math.min(q.limit as number, PIN_LIMIT) : PIN_LIMIT;

  // THROUGH `property_map_pins` (0480, replaced by 0490), a SECURITY DEFINER function, and the reason is the plan: read here as
  // `mokawlon_app`, under row security, the planner had no statistics for the enum conjuncts and walked the
  // moderators' history index over the whole offer group (73,010 buffers at 40,000 adverts, against 3,030). The
  // function holds the gate (`properties_live` AND the policy's public arm AND a coordinate) and G1's clauses as text;
  // this side passes VALUES only, every one bound. A field left out is NULL there, which is "no such filter".
  const b = q.bbox;
  const t = q.types === undefined ? null : [...q.types];
  // The type's own questions (0490) travel as the list `parseSpecFilter` built — key, op, values/options, lo/hi —
  // which the function reads from its 20th argument inside the statement; none is ever text in it.
  const spec = q.specFilters === undefined || q.specFilters.length === 0 ? null : JSON.stringify(q.specFilters);
  const { rows } = await db.query(
    `SELECT id, slug, lng, lat, title, price, price_negotiable, property_type, offer_type, offer_group,
            city_id, district_id, district_raw, cover_image
       FROM property_map_pins($1::text, $2::text, $3::text[], $4::integer, $5::integer, $6::integer,
                              $7::numeric, $8::numeric, $9::numeric, $10::numeric, $11::timestamptz,
                              $12::integer, $13::integer,
                              $14::float8, $15::float8, $16::float8, $17::float8, $18::integer,
                              $19::integer, $20::jsonb)`,
    [q.offerGroup ?? null, q.type ?? null, t, q.city ?? null, q.region ?? null, q.district ?? null,
     q.priceMin ?? null, q.priceMax ?? null, q.areaMin ?? null, q.areaMax ?? null, q.postedAfter ?? null,
     q.rooms ?? null, q.baths ?? null,
     b?.west ?? null, b?.south ?? null, b?.east ?? null, b?.north ?? null,
     // Newest first, matching the board and matching what the site truncates to today (the function's ORDER BY).
     limit + 1,
     q.floors ?? null, spec]);

  // The +1 is read and discarded: it is how `truncated` is known without a
  // second COUNT over the same predicate.
  const truncated = rows.length > limit;
  const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
  const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

  return {
    type: 'FeatureCollection',
    features: rows.slice(0, limit).map((r) => ({
      type: 'Feature' as const,
      id: String(r.id),
      geometry: { type: 'Point' as const, coordinates: [Number(r.lng), Number(r.lat)] as [number, number] },
      properties: {
        id: String(r.id),
        slug: str(r.slug),
        title: String(r.title ?? ''),
        price: num(r.price),
        priceNegotiable: r.price_negotiable === true,
        propertyType: str(r.property_type),
        offerType: str(r.offer_type),
        offerGroup: str(r.offer_group),
        cityId: num(r.city_id),
        districtId: num(r.district_id),
        districtRaw: str(r.district_raw),
        coverImage: str(r.cover_image),
      },
    })),
    truncated,
  };
}

/** The response schema. Every pin field is named, so nothing else can ride along. */
export const PIN_COLLECTION_SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string' },
    truncated: { type: 'boolean' },
    features: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string' },
          id: { type: 'string' },
          geometry: {
            type: 'object',
            properties: {
              type: { type: 'string' },
              coordinates: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
            },
            required: ['type', 'coordinates'],
          },
          properties: {
            type: 'object',
            properties: {
              id: { type: 'string' }, slug: { type: ['string', 'null'] },
              title: { type: 'string' },
              price: { type: ['number', 'null'] },
              priceNegotiable: { type: 'boolean' },
              propertyType: { type: ['string', 'null'] },
              offerType: { type: ['string', 'null'] },
              offerGroup: { type: ['string', 'null'] },
              cityId: { type: ['integer', 'null'] },
              districtId: { type: ['integer', 'null'] },
              districtRaw: { type: ['string', 'null'] },
              coverImage: { type: ['string', 'null'] },
            },
            required: ['id', 'title'],
          },
        },
        required: ['type', 'id', 'geometry', 'properties'],
      },
    },
  },
  required: ['type', 'features', 'truncated'],
} as const;
