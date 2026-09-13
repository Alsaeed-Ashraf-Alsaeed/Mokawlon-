// منصة مقاولون — G5, one property's page.
//
// The click-through from G1. What is different from the board is not the row —
// it is the same row from the same view — but WHAT MAY BE PUBLISHED. `G1`'s
// comment sets out the split and this is the other half of it: the detail page
// is where `contact_phone`, `national_address`, `location_url` and the licence
// numbers are for. A buyer deciding on a property needs the number to call and
// the licence to check; a card in a grid needs neither.
//
// ## `specs` is the whole problem, and the catalogue is the answer
//
// `specs` is `jsonb` written verbatim from Firestore under a CHECK that asks
// only for an object of at most 40 keys, so anything a client posted is in
// there. G1 solves that by not carrying it. G5 cannot: the specs ARE the page.
//
// `fast-json-stringify` drops what a schema does not name at every level, so a
// static schema is a real defence — but a property's key set depends on its
// TYPE, and there are 139 distinct keys across 48 types. Declaring the union
// would admit all 139 to every property, which is a filter in name only.
//
// So the filter is the catalogue itself. `spec_fields` says which keys a
// `villa` may have and what KIND each is, and `filterSpecs` keeps only those —
// and only when the value matches the kind. Measured, the shape of that
// catalogue is what makes it worth doing:
//
//     integer 32 keys · boolean 51 · decimal 23 · choice 12   -> 118 typed
//     text 18 · multiChoice 3                                 ->  21 free
//
// A phone typed into `bathrooms` does not survive a kind check. A phone typed
// into `paymentPlan` or `trafficNotes` does — those are free text, and they are
// in exactly the same position as `description`: seller-written prose on a
// public advert, which `P1` exempts as published and which is a moderation
// matter with a reports-and-takedown path, not something a serialiser can fix.
// Naming that boundary is the point; pretending the filter closes it would be
// worse than not having one.
import { type Queryer } from './properties.ts';

/** How the caller's address matched. Anything but `slug` wants a 301. */
export type MatchedBy = 'id' | 'slug' | 'legacy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve an address to a property the public may see.
 *
 * Mirrors `resolveContractor`, including the part that looks redundant and is
 * not: after `slug_resolve` answers, the destination is checked against
 * `properties_live` AGAIN. The redirect table records where an address WENT;
 * whether the destination may be shown is the view's question. A property that
 * has since been rejected, expired, sold or whose owner was suspended resolves
 * to an id the view declines — and the answer must be 404 rather than a redirect
 * to a page that would itself 404.
 *
 * `slug_resolve` is a bare lookup with no liveness filter and the table carries
 * none either, so the loader's behaviour governs what is INSERTED and says
 * nothing about the table an hour later.
 */
export async function resolveProperty(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: MatchedBy } | null> {
  const seen = (r: Record<string, unknown>, matchedBy: MatchedBy) => ({
    id: String(r.id),
    slug: r.slug === null || r.slug === undefined ? null : String(r.slug),
    matchedBy,
  });

  // A malformed uuid must not reach a `::uuid` cast: Postgres answers 22P02 and
  // the route would turn a caller's typo into a 500. Tested in JS so the round
  // trip is never made rather than made and recovered from.
  if (UUID.test(address)) {
    const { rows } = await db.query(
      'SELECT id, slug FROM properties_live WHERE id = $1::uuid', [address]);
    return rows.length > 0 ? seen(rows[0], 'id') : null;
  }

  const { rows } = await db.query(
    'SELECT id, slug FROM properties_live WHERE slug = $1', [address]);
  if (rows.length > 0) return seen(rows[0], 'slug');

  const legacy = await db.query(
    "SELECT slug_resolve('property'::notification_target, $1) AS id", [address]);
  const id = legacy.rows[0]?.id;
  if (id === null || id === undefined) return null;

  // The second look, and it reads the VIEW rather than a predicate that happens
  // to exclude the same rows. `properties_live` carries seven conditions —
  // approved, active, not closed, not deleted, unexpired, licence unlapsed, and
  // the owner visible — and any substitute drops all seven at once.
  const live = await db.query(
    'SELECT id, slug FROM properties_live WHERE id = $1::uuid', [String(id)]);
  return live.rows.length > 0 ? seen(live.rows[0], 'legacy') : null;
}

// ---------------------------------------------------------------------------
// The spec catalogue
// ---------------------------------------------------------------------------

type SpecKind = 'integer' | 'decimal' | 'boolean' | 'choice' | 'multiChoice' | 'text';
type Catalogue = Map<string, Map<string, SpecKind>>;

/**
 * Loaded once per process, because it is reference data that changes only when
 * a migration reseeds it — and a per-request read would be 48 types' worth of
 * rows on every property page.
 *
 * NOT a module-level `await`: the database is a dependency the server is handed,
 * and the unit suite builds a server without one. So the cache is filled on
 * first use and the caller passes the connection it already has.
 */
let catalogue: Catalogue | null = null;

export async function loadSpecCatalogue(db: Queryer): Promise<Catalogue> {
  if (catalogue) return catalogue;
  const { rows } = await db.query(
    `SELECT owner_key, key, kind FROM spec_fields WHERE catalogue = 'property'`);
  const map: Catalogue = new Map();
  for (const r of rows) {
    const type = String(r.owner_key);
    if (!map.has(type)) map.set(type, new Map());
    map.get(type)!.set(String(r.key), String(r.kind) as SpecKind);
  }
  catalogue = map;
  return map;
}

/** For the tests, which must not inherit a cache from another case. */
export const resetSpecCatalogue = () => { catalogue = null; };

/**
 * Keep only what the catalogue says this property type may have, and only where
 * the value matches the declared kind.
 *
 * THE KIND CHECK IS THE HALF THAT HARDENS. Filtering by key alone drops injected
 * junk; it does not stop a phone number sitting in `bathrooms`. 118 of the 139
 * keys are integer, decimal, boolean or choice, and a phone is none of those. So
 * a value that does not match its declared kind is dropped rather than coerced —
 * dropping is the honest answer, because a `bathrooms` of "٠٥٥١٢٣٤٥٦٧" is not a
 * number that needs parsing, it is a field somebody misused.
 */
export function filterSpecs(
  cat: Catalogue, propertyType: string | null, specs: unknown,
): Record<string, unknown> {
  if (specs === null || typeof specs !== 'object' || Array.isArray(specs)) return {};
  const allowed = propertyType === null ? undefined : cat.get(propertyType);
  // AN UNKNOWN TYPE PUBLISHES NOTHING. A property whose `property_type` is not
  // in the catalogue has no declared key set, so there is no basis on which any
  // of its specs is permitted. Failing closed costs a page some rows; failing
  // open publishes whatever a client managed to store.
  if (!allowed) return {};

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(specs as Record<string, unknown>)) {
    const kind = allowed.get(k);
    if (kind === undefined) continue;
    if (v === null || v === undefined) continue;
    switch (kind) {
      case 'integer':
      case 'decimal':
        // A JSON number, or nothing. `specs` is written verbatim from Firestore
        // so a numeric field may hold the STRING "3" — that is a loader-shaped
        // value and it is admitted, but only when it is entirely a number.
        if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
        else if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) {
          out[k] = Number(v.trim());
        }
        break;
      case 'boolean':
        if (typeof v === 'boolean') out[k] = v;
        else if (v === 'true' || v === 'false') out[k] = v === 'true';
        break;
      case 'choice':
        if (typeof v === 'string') out[k] = v;
        break;
      case 'multiChoice':
        if (Array.isArray(v) && v.every((x) => typeof x === 'string')) out[k] = v;
        break;
      case 'text':
        // FREE TEXT, AND THE FILTER STOPS HERE. 18 of 139 keys — `paymentPlan`,
        // `trafficNotes`, `developer`, the licence numbers. A phone typed into
        // one of these reaches the page, exactly as one typed into `description`
        // does, and for the same reason: it is seller-written prose on a public
        // advert. `P1` exempts that class as published and the remedy is the
        // reports-and-takedown path, not a serialiser.
        if (typeof v === 'string') out[k] = v;
        break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------

export interface PropertyDetail {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  propertyType: string | null;
  offerType: string | null;
  offerGroup: string | null;
  advertiserRole: string | null;
  contactPhone: string;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  districtRaw: string | null;
  nationalAddress: string;
  locationUrl: string;
  area: number | null;
  price: number | null;
  priceNegotiable: boolean;
  dealStatus: string | null;
  adLicenseNumber: string;
  adLicenseExpiry: string | null;
  falLicenseNumber: string;
  extraLicenseNumber: string;
  hasDisputes: boolean;
  rightsNotes: string;
  specs: Record<string, unknown>;
  images: string[];
  postedAt: string;
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/**
 * G5's body. `location` — the coordinate — is deliberately absent even here:
 * G3 is the endpoint that publishes pins, with a bbox and a cap, and a detail
 * page that carried a precise point would make G3's limits decorative.
 * `location_url` IS carried, because a maps link is what the seller chose to
 * publish and is the thing the current page shows.
 *
 * `owner_id` stays out for D1's reason: a stable per-advertiser handle lets
 * anyone group every advert by the same person, and `advertiser_role` is what a
 * buyer actually needs.
 */
export async function propertyById(
  db: Queryer, id: string,
): Promise<PropertyDetail | null> {
  const { rows } = await db.query(
    `SELECT p.id, p.slug, p.title, p.description, p.property_type, p.offer_type,
            p.offer_group, p.advertiser_role, p.contact_phone, p.city_id,
            p.region_id, p.district_id, p.district_raw, p.national_address,
            p.location_url, p.area, p.price, p.price_negotiable, p.deal_status,
            p.ad_license_number, p.ad_license_expiry, p.fal_license_number,
            p.extra_license_number, p.has_disputes, p.rights_notes, p.specs,
            p.posted_at,
            COALESCE((SELECT array_agg(i.url ORDER BY i.ordinal)
                        FROM property_images i WHERE i.property_id = p.id),
                     '{}') AS images
       FROM properties_live p
      WHERE p.id = $1::uuid`, [id]);
  if (rows.length === 0) return null;
  const r = rows[0];

  const cat = await loadSpecCatalogue(db);
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);

  return {
    id: String(r.id),
    slug: str(r.slug),
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    propertyType: str(r.property_type),
    offerType: str(r.offer_type),
    offerGroup: str(r.offer_group),
    advertiserRole: str(r.advertiser_role),
    contactPhone: String(r.contact_phone ?? ''),
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    districtId: num(r.district_id),
    districtRaw: str(r.district_raw),
    nationalAddress: String(r.national_address ?? ''),
    locationUrl: String(r.location_url ?? ''),
    area: num(r.area) === 0 ? null : num(r.area),
    // `price` is nullable since `0196`, so it needs no sentinel handling. `area`
    // is still `NOT NULL DEFAULT 0` and does — the asymmetry is argued in G1.
    price: num(r.price),
    priceNegotiable: r.price_negotiable === true,
    dealStatus: str(r.deal_status),
    adLicenseNumber: String(r.ad_license_number ?? ''),
    adLicenseExpiry: r.ad_license_expiry === null || r.ad_license_expiry === undefined
      ? null : iso(r.ad_license_expiry).slice(0, 10),
    falLicenseNumber: String(r.fal_license_number ?? ''),
    extraLicenseNumber: String(r.extra_license_number ?? ''),
    hasDisputes: r.has_disputes === true,
    rightsNotes: String(r.rights_notes ?? ''),
    specs: filterSpecs(cat, str(r.property_type), r.specs),
    images: Array.isArray(r.images) ? r.images.map((u) => String(u)) : [],
    postedAt: iso(r.posted_at),
  };
}

/**
 * The response schema.
 *
 * `specs` is declared `additionalProperties: true` ON PURPOSE, and it is the one
 * place in this codebase where that is not a mistake. The serialiser cannot vary
 * its shape per property type, so a static schema would either admit all 139
 * catalogue keys to every property — a filter in name only — or drop legitimate
 * specs. `filterSpecs` does the work instead, against the catalogue for THAT
 * type and against each key's declared kind, which is strictly narrower than any
 * static declaration could be. The comment is here because
 * `additionalProperties: true` is exactly what a reviewer should stop at.
 */
export const PROPERTY_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: ['string', 'null'] },
    title: { type: 'string' }, description: { type: 'string' },
    propertyType: { type: ['string', 'null'] },
    offerType: { type: ['string', 'null'] },
    offerGroup: { type: ['string', 'null'] },
    advertiserRole: { type: ['string', 'null'] },
    contactPhone: { type: 'string' },
    cityId: { type: ['integer', 'null'] },
    regionId: { type: ['integer', 'null'] },
    districtId: { type: ['integer', 'null'] },
    districtRaw: { type: ['string', 'null'] },
    nationalAddress: { type: 'string' },
    locationUrl: { type: 'string' },
    area: { type: ['number', 'null'] },
    price: { type: ['number', 'null'] },
    priceNegotiable: { type: 'boolean' },
    dealStatus: { type: ['string', 'null'] },
    adLicenseNumber: { type: 'string' },
    adLicenseExpiry: { type: ['string', 'null'] },
    falLicenseNumber: { type: 'string' },
    extraLicenseNumber: { type: 'string' },
    hasDisputes: { type: 'boolean' },
    rightsNotes: { type: 'string' },
    specs: { type: 'object', additionalProperties: true },
    images: { type: 'array', items: { type: 'string' } },
    postedAt: { type: 'string' },
  },
  required: ['id', 'title', 'postedAt', 'specs', 'images'],
} as const;
