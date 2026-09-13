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
// TYPE, and there are 139 distinct keys spread over 48 `owner_key`s. Declaring
// the union would admit all 139 to every property, which is a filter in name
// only.
//
// THOSE 48 ARE 45 TYPES AND THREE THINGS THAT ARE NOT TYPES — see `NOT_A_TYPE`,
// which is the whole reason `filterSpecs` composes rather than reads. An earlier
// version of this header said "48 types" and that wording is what the bug looked
// like from the outside: it treats the owner column as a type column, and once
// you believe that, reading one owner's key set looks complete.
//
// So the filter is the catalogue itself. `spec_fields` says which keys a
// `villa` may have and what KIND each is, and `filterSpecs` keeps only those —
// and only when the value matches the kind. Measured, the shape of that
// catalogue is what makes it worth doing:
//
//     boolean 51 · integer 32 · decimal 23 · choice 12 · multiChoice 3
//                                                        -> 121 value-checked
//     text 18                                            ->  18 not
//
// A phone typed into `bathrooms` does not survive, but the KIND check is not what
// stops it — a ten-digit mobile is a valid integer. The RANGE does: `spec_fields`
// declares min and max on all 253 numeric rows and `bathrooms` is 0..100.
// `choice` and `multiChoice` are checked against their declared options, so one
// typed into `finishing` is refused too — which is why the split above reads
// 121/18 rather than the 118/21 it did when `multiChoice` was unchecked. What is
// left is the 18 `text` keys —
// `paymentPlan`, `trafficNotes`, `developer`, the licence numbers — and a phone
// there reaches the page.
//
// THAT IS A COVERAGE GAP, NOT AN EXEMPTION, and the first version of this
// comment had it wrong. It said the text specs were "in exactly the same
// position as `description`, which P1 exempts as published". They are not.
// `description` is EXEMPTED: P1 scans it and a human wrote a reason beside it in
// the allow-list. P1 selects its columns with
//
//     data_type IN ('text', 'character varying')
//
// and `specs` is `jsonb` — the file mentions jsonb nowhere at all. So nothing
// has ever looked inside a spec, on any table. An exemption is a decision
// somebody made after seeing what a column holds; invisibility is not a decision
// anyone made, and calling one the other is how a gap acquires a justification it
// never earned.
//
// The precedent says the gap is worth closing rather than assuming empty:
// `location_raw` is a free-text field P1 CAN see, and in production it carries
// two Saudi mobiles and three identity-shaped values — recorded three times in
// the migrations. A free-text field in this exact dataset demonstrably collects
// phone numbers, and the only reason we know it about `location_raw` and not
// about `paymentPlan` is which data type each happens to have.
//
// NOT A CLAIM THAT PHONES ARE THERE — nobody has looked. The claim is that
// nobody CAN look with the instrument we have. Filed for `P1` to walk jsonb
// string leaves; until it does, these 18 are unmeasured rather than cleared.
// (`mokawlon-2f`, who attacked the reasoning I asked them to attack and found
// the comparison false at the join.)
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
interface SpecField {
  kind: SpecKind;
  options: readonly string[];
  min: number | null;
  max: number | null;
}
export interface Catalogue {
  /** Keyed by `owner_key`, which includes the three pseudo-groups. */
  byOwner: Map<string, Map<string, SpecField>>;
  /** A real property type's group, for the `isBuilt` rule. */
  groupOf: Map<string, string>;
}

/**
 * Loaded once per process, because it is reference data that changes only when
 * a migration reseeds it — and a per-request read would be 48 owners' worth of
 * rows on every property page.
 *
 * NOT a module-level `await`: the database is a dependency the server is handed,
 * and the unit suite builds a server without one. So the cache is filled on
 * first use and the caller passes the connection it already has.
 *
 * ## IT IS A DEPLOY-TIME SNAPSHOT, AND IT FAILS UNSAFELY IN ONE DIRECTION
 *
 * `mokawlon-3a`'s point, and it is worth the paragraph. A cache with no
 * invalidation is fine for a catalogue that only ever GROWS: a key added by a
 * migration is simply not served until the next restart, which is a missing
 * field on a page.
 *
 * The removal direction is not symmetric. Narrowing a range, dropping an option
 * from a `choice`, or deleting a key outright are precisely the edits somebody
 * makes to CLOSE a leak — and every process already running keeps enforcing the
 * old, wider declaration until it is restarted. The one lever this file offers
 * for repairing a bad key (`annualIncome`'s range, above, is the live example)
 * is the one the cache ignores.
 *
 * AND THE COMFORTABLE VERSION OF THIS PARAGRAPH WAS WRONG. It said the fix was
 * operational rather than structural, "because a `spec_fields` change is a
 * migration, a migration is a deploy, and a deploy restarts the process". The
 * first link is false and `mokawlon-3a` measured it: `0010_reference.sql` under
 * `migrations/` creates the table EMPTY, and the rows come from the file of the
 * same name under `seeds/`, which `dev-up.sh` runs as a separate step. The seed
 * is `ON CONFLICT DO UPDATE`, so re-running it against a live database is
 * idempotent and is a supported repair today.
 *
 * So narrowing a range is a seed edit and a re-seed — a data operation with no
 * migration, no deploy and no restart anywhere in the chain, after which every
 * running process keeps serving the old wider declaration indefinitely and
 * nothing announces it. That is the same shape as the finding itself: the repair
 * lever is reachable without the thing that would refresh the cache.
 *
 * AND IT IS A STALE RULE, NOT A STALE RANGE. `mokawlon-2f`'s sharpening, and it
 * is what makes this worth a decision rather than a note. The seed's conflict
 * clause reads
 *
 *     ON CONFLICT (catalogue, owner_key, key) DO UPDATE SET
 *       label, kind, options, unit, min_value, max_value, required, ordinal
 *
 * — `kind`, `options`, `min_value` and `max_value` are every input this filter
 * validates against. So an operator removing a choice that should no longer be
 * selectable, which is exactly the repair a seed edit is FOR, updates the row,
 * sees it updated, and every running process goes on accepting the removed
 * option. What is stale is not a number the page displays; it is the rule
 * deciding what may be published.
 *
 * Still not fixed here — a TTL or a `LISTEN`/version check is a real cost on a
 * read path this hot, and the call is the owner's. But the thing being weighed
 * is "a stale validation rule until the next restart, after a repair that looked
 * complete", not "a stale range until the next deploy".
 */
let catalogue: Catalogue | null = null;

/**
 * The three `owner_key`s that are NOT property types.
 *
 * `spec_fields` is seeded from the same generated schema the form uses, and that
 * schema composes a type's questions from four sources — `gen-seeds.mjs` writes
 * each source under its own owner:
 *
 *     fieldsFor(type, offer) = type's own fields
 *                            + BUILT   when the type's group is not land/space
 *                            + COMMON  always
 *                            + RENT    when the offer's group is rent
 *
 * Reading `spec_fields` by `owner_key` alone therefore misses every shared
 * field. `mokawlon-fa` measured the consequence: 8 keys — `deposit`,
 * `paymentSchedule`, `minimumTermMonths`, `billsIncluded`, `utilities`,
 * `ageYears`, `availableFrom`, `condition` — are declared ONLY under these three
 * and under no real type, so `cat.get('villa')` could never contain them and G5
 * dropped them from every property. A rent advert could not show its deposit.
 *
 * It failed CLOSED, so nothing leaked — which is why no test and no scan found
 * it, and why it needed somebody to ask what the catalogue's shape means rather
 * than what it contains.
 */
const NOT_A_TYPE = { common: 'COMMON', built: 'BUILT', rent: 'RENT' } as const;
/** `isBuilt` in the generated schema: everything except these has a structure. */
const UNBUILT_GROUPS = new Set(['land', 'space']);

export async function loadSpecCatalogue(db: Queryer): Promise<Catalogue> {
  if (catalogue) return catalogue;
  const { rows } = await db.query(
    `SELECT owner_key, key, kind, options, min_value, max_value
       FROM spec_fields WHERE catalogue = 'property'`);
  const groups = await db.query('SELECT key, group_key FROM property_types');
  const map: Catalogue = { byOwner: new Map(), groupOf: new Map() };
  for (const g of groups.rows) map.groupOf.set(String(g.key), String(g.group_key));
  for (const r of rows) {
    const type = String(r.owner_key);
    if (!map.byOwner.has(type)) map.byOwner.set(type, new Map());
    map.byOwner.get(type)!.set(String(r.key), {
      kind: String(r.kind) as SpecKind,
      options: Array.isArray(r.options) ? r.options.map((o) => String(o)) : [],
      // `numeric` arrives from `pg` as a string, so this is Number(), not a cast.
      min: r.min_value === null || r.min_value === undefined ? null : Number(r.min_value),
      max: r.max_value === null || r.max_value === undefined ? null : Number(r.max_value),
    });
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
  cat: Catalogue, propertyType: string | null, offerGroup: string | null,
  specs: unknown,
): Record<string, unknown> {
  if (specs === null || typeof specs !== 'object' || Array.isArray(specs)) return {};
  // AN UNKNOWN TYPE PUBLISHES NOTHING. A property whose `property_type` is not
  // in the catalogue has no declared key set, so there is no basis on which any
  // of its specs is permitted. Failing closed costs a page some rows; failing
  // open publishes whatever a client managed to store.
  //
  // `groupOf` IS THE TEST OF A REAL TYPE, not `byOwner`. `byOwner` is keyed by
  // `owner_key` and the three pseudo-groups are in it, so a `property_type` of
  // `COMMON` would find a key set and collect every shared field — the union
  // this composition exists to avoid handing out. `groupOf` comes from
  // `property_types`, so it holds the 45 real types and nothing else.
  //
  // The database already refuses that row: `properties.property_type` carries a
  // FK to `property_types(key)`, so `COMMON` cannot be stored. This is the
  // second lock on a door the schema shuts, and it is here because the argument
  // for the composition is that the pseudo-groups are NOT types — a function
  // that treats one as a type contradicts the reason it merges them at all.
  if (propertyType === null || !cat.groupOf.has(propertyType)) return {};
  const own = cat.byOwner.get(propertyType);
  if (!own) return {};

  // COMPOSED THE WAY THE FORM COMPOSES IT, not read from one owner. See
  // `NOT_A_TYPE`: a type's own fields, plus BUILT unless it is land or space,
  // plus COMMON always, plus RENT when the offer is a rental.
  //
  // Later sources do not override earlier ones, AND THAT RULE IS CURRENTLY
  // NEVER EXERCISED — which is the honest statement of it. The first version of
  // this comment said the order was safe because "a key declared twice is the
  // same field, and they agree". That reason is false: `unitTypes` is
  // `multiChoice` under both `compound` and `offPlanProject` with DIFFERENT
  // option lists, and `unitsCount` is 1..10000 under `compound` and `mall` but
  // 1..100000 under `offPlanProject`.
  //
  // The conclusion survives for a different reason. Those disagreements are
  // between two real TYPES, and `byOwner` keys per owner, so each type reads its
  // own row and no merge happens. What the merge arbitrates is a key declared
  // under both a type and a pseudo-group — and measured, there are none, nor any
  // key under two pseudo-groups. So `!allowed.has(k)` never fires as a tie-break.
  //
  // Pinned in the db suite, because the day a seed introduces an overlap this
  // becomes a live decision about whose min/max wins, and it should be made
  // deliberately rather than inherited from the order of four lines below.
  const allowed = new Map(own);
  const group = cat.groupOf.get(propertyType)!;
  const merge = (owner: string) => {
    for (const [k, f] of cat.byOwner.get(owner) ?? []) if (!allowed.has(k)) allowed.set(k, f);
  };
  if (!UNBUILT_GROUPS.has(group)) merge(NOT_A_TYPE.built);
  merge(NOT_A_TYPE.common);
  if (offerGroup === 'rent') merge(NOT_A_TYPE.rent);

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(specs as Record<string, unknown>)) {
    const field = allowed.get(k);
    if (field === undefined) continue;
    if (v === null || v === undefined) continue;
    switch (field.kind) {
      case 'integer':
      case 'decimal': {
        // A JSON number, or nothing. `specs` is written verbatim from Firestore
        // so a numeric field may hold the STRING "3" — a loader-shaped value,
        // admitted only when the whole string is a number.
        //
        // AND IT MUST BE IN RANGE, WHICH IS THE HALF THAT STOPS A PHONE. Being
        // a number is not enough: a Saudi mobile is ten digits and nothing else,
        // so `"0500000789"` matches the numeric test, takes this branch, and
        // publishes as `500000789` with the leading zero stripped — the only
        // thing that had distinguished it from the number it now claims to be.
        // `mokawlon-3a` planted one in a key of each kind and measured that
        // integer, decimal, choice and text all carried it through; only boolean
        // refused.
        //
        // `spec_fields` declares `min_value` and `max_value` on all 253 numeric
        // rows, so the fix needed no new data: `bathrooms` is 0..100 and a phone
        // is not in it. Measured, the range check closes 246 of the 253.
        //
        // THE SEVEN IT DOES NOT CLOSE ARE ONE KEY, `annualIncome`, whose range is
        // 0..100,000,000,000 — a nine-digit value is inside it, so a phone there
        // is indistinguishable from a large rental income. That is a catalogue
        // question, not a code one: no filter can separate two numbers that are
        // both plausible. Named rather than rounded away.
        //
        // AND A PHONE IS NOT THE WORST THING THAT FITS. `mokawlon-e6` enumerated
        // all 253: a Saudi national id is ten digits in 1e9..3e9, which 1e11
        // swallows whole, and a national id read as «الدخل السنوي» is a more
        // sensitive disclosure than a mobile. So the honest statement of what
        // this row admits is "any 9–10 digit identifier", not "a mobile".
        //
        // THE BOUND IS ON MAGNITUDE, NEVER ON MEANING — that is the general
        // form, and it is why 151 of the 253 rows are safe by construction
        // rather than by intent: their max is below 1000. A value that fits and
        // happens to be an identifier is admitted, so ~65 area and capacity
        // fields spanning five digits will hold a postcode. Left alone: a
        // five-digit number renders as an area or a headcount and a Saudi
        // postcode is weak PII, so acting on it would widen the code to chase
        // what the catalogue should say. Narrowing `annualIncome` — a real
        // income ceiling is not a hundred billion — closes the phone and the
        // national id together, in one row, with no code change at all.
        const n = typeof v === 'number' && Number.isFinite(v) ? v
          : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim())
          : null;
        if (n === null) break;
        if (field.min !== null && n < field.min) break;
        if (field.max !== null && n > field.max) break;
        out[k] = n;
        break;
      }
      case 'boolean':
        if (typeof v === 'boolean') out[k] = v;
        else if (v === 'true' || v === 'false') out[k] = v === 'true';
        break;
      case 'choice':
        // AGAINST THE DECLARED OPTIONS, not merely "is a string". This arm was
        // byte-for-byte identical to `text` and therefore no check at all — so
        // the count in the header, "118 typed", silently included 12 keys with
        // no protection. `mokawlon-2f` measured it, and measured that all 69
        // `choice` rows carry a non-empty `options` array, so closing it needed
        // no new data and no new decision: the declaration was already loaded.
        if (typeof v === 'string' && field.options.includes(v)) out[k] = v;
        break;
      case 'multiChoice':
        // Same rule, per element. An array of arbitrary strings was the same
        // hole one container deeper.
        if (Array.isArray(v)
            && v.length > 0
            && v.every((x) => typeof x === 'string' && field.options.includes(x))) {
          out[k] = v;
        }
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
    specs: filterSpecs(cat, str(r.property_type), str(r.offer_group), r.specs),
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
