// منصة مقاولون — G5, one property's page.
//
// The click-through from G1. What is different from the board is not the row —
// it is the same row from the same view — but WHAT MAY BE PUBLISHED. `G1`'s
// comment sets out the split and this is the other half of it: the detail page
// is where `national_address`, `location_url` and the REGA ad licence's number
// are for. A buyer deciding on a property needs the licence to check; a card in
// a grid needs neither. The broker's FAL number is published here as well (the
// owner, 7 Dec 2026, on the legal audit's issue 4: «the broker licence number should
// be displayed», for Brokerage Law م١٠/٧: a broker names their licence in any
// advert). EVERY OTHER LICENCE is a badge here, never its number (the owner, 13 and
// 18 Nov 2026): the extra licence since 0484, and the seven licence answers of
// `specs` since pwR5-PQ (`withoutLicenceNumbers`).
//
// ## THIS PAGE PUBLISHES NO PHONE NUMBER (owner, 10 November 2026)
//
// «so that the contact should be through the app only», asked where it applies and
// answered «Everywhere a user contacts another user». The number the advertiser typed
// (`contact_phone`) used to be here, for the call and WhatsApp buttons; those buttons are
// gone, so the number is not selected, not carried and not declared. A buyer reaches the
// advertiser by the chat the app opens FROM the advert (`POST /api/v1/chats`
// {propertyId}), where the server finds the owner from the live view.
// `contact_phone` stays in `properties` for two readers only: the owner's own edit form
// (`myProperty`) and the moderator's review (`propertyQueue`). Pinned by
// `no-contact-numbers-published.db.test.ts`, which looks for the VALUE in every body.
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
// there reaches the page. (The seven licence-number answers among them are taken
// out of the page afterwards, `withoutLicenceNumbers`, since pwR5-PQ; the rest
// are published as typed.)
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
import { type Queryer, publishedCount, COUNT_KEYS, roomsKeyOf, CLOSED_AD, TAKER_OF_THE_CLOSING } from './properties.ts';
import { RATING_SUMMARY_SCHEMA, ratingSummaryColumns, ratingSummaryFrom, type RatingSummary } from './ratings.ts';
import {
  type Catalogue, type SpecField, readCatalogue, compose, filterValues,
} from './spec-filter.ts';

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

/**
 * WHO MAY OPEN A CLOSED ADVERT (the owner, 25 Nov 2026, pathwalk F34: «the owner and the buyer can still open the advertise»).
 * `properties_live` hides a closed advert from everybody, so the person who TOOK a property read «لم يعد هذا العنصر متاحًا»
 * from the chat that was about it. A closed advert is now opened by its OWNER and by its TAKER, and by nobody else: a stranger,
 * a guest and a person who only contacted it all meet the same miss as an advert that never existed.
 *
 * ONE GATE, WRITTEN ONCE, used by the resolver and by the read, so the two cannot name different sets. `p` is the `properties` row:
 *   - approved, closed, not deleted: the advert as it was published, no longer on any board;
 *   - the caller is its owner, or the TAKER of the confirmed deal that closed it and was never reopened (`reopened_at IS NULL`: the
 *     very definition «عقاراتي» names a taker by, 0424). An advert closed by hand names no taker, so only its owner opens it;
 *   - for the taker, the owner is still visible (`owner_visible`): a suspended or deleted publisher's advert is nobody else's to
 *     read, as the live set says. The row policy (`properties_board`, `property_deals_party`) bounds it again underneath.
 * `app_account_id()` is NULL for a guest, so a guest matches neither arm. Read as the CALLER, never on the pool.
 */
export const CLOSED_PARTY_GATE = `${CLOSED_AD}
   AND (p.owner_id = app_account_id() OR (p.owner_visible AND ${TAKER_OF_THE_CLOSING}))`;

/**
 * The closed advert `address` names, when the caller may open it ([CLOSED_PARTY_GATE]): by id or by its canonical slug. A legacy address
 * is not resolved here: it answers a redirect only for a live advert, and a closed one has no old link worth keeping. Call it only
 * AFTER {@link resolveProperty} found nothing, and as the caller.
 */
export async function resolveClosedProperty(
  db: Queryer, address: string,
): Promise<{ id: string; slug: string | null; matchedBy: 'id' | 'slug' } | null> {
  const byId = UUID.test(address);
  const { rows } = await db.query(
    `SELECT p.id, p.slug FROM properties p WHERE ${byId ? 'p.id = $1::uuid' : 'p.slug = $1'} AND ${CLOSED_PARTY_GATE}`, [address]);
  if (rows.length === 0) return null;
  const r = rows[0];
  return { id: String(r.id), slug: r.slug === null || r.slug === undefined ? null : String(r.slug), matchedBy: byId ? 'id' : 'slug' };
}

// ---------------------------------------------------------------------------
// The spec catalogue
// ---------------------------------------------------------------------------

// The shapes and the value check now live in `spec-filter.ts`, shared with D2.
// What stays here is the PROPERTY composition rule, because it mirrors
// `fieldsFor` in `propertySchema.ts` and the project rule mirrors a different
// function with six pseudo-groups instead of three.
export type { Catalogue, SpecField, SpecKind } from './spec-filter.ts';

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
  catalogue = await readCatalogue(db, 'property', 'property_types', 'group_key');
  return catalogue;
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
  opts: { wholeIntegers?: boolean } = {},
): Record<string, unknown> {
  if (propertyType === null) return {};

  // COMPOSED THE WAY THE FORM COMPOSES IT. `fieldsFor` in
  // `webapp/src/lib/generated/propertySchema.ts` reads
  //
  //     spec.fields + (isBuilt(group) ? BUILT : []) + COMMON
  //                 + (offer.group === 'rent' ? RENT : [])
  //
  // and `isBuilt(group)` is `!['land','space'].includes(group)`. The group comes
  // from `property_types`, and `offerGroup` from the row's own column — which is
  // the same signal the form tests, because a composite FK to
  // `property_offer_types(key, group_key)` forces the pair to agree and all
  // three columns are NOT NULL.
  const allowed = declaredSpecs(cat, propertyType, offerGroup);
  if (allowed === null) return {};
  // «أخرى: …» is a good answer on a property, on the way in and on the way out (owner, 10 Nov 2026); see
  // `otherAnswer` in spec-filter.ts for the shape and what it refuses.
  // `wholeIntegers` is forwarded as the BOOLEAN and nothing else (`=== true`): a truthy non-true is off, and the default is off, so the public
  // page (`propertyById`) and the moderators' queue (`queueSpecs`, property-write.ts), which pass nothing, show a fraction already stored.
  // Only the writer's `check()` (property-write.ts) passes `true`; a narrow option, not a spread, so no caller can override `allowOther`.
  return filterValues(allowed, specs, { allowOther: true, wholeIntegers: opts.wholeIntegers === true });
}

/**
 * The questions a property type declares under an offer group — what `filterSpecs` keeps — or null when
 * `propertyType` is not a type. Its own function since 19 Nov 2026 because an edit asks it too: what is NOT in
 * here is kept from the stored row rather than dropped (`keptSpecs`, property-write.ts).
 */
export function declaredSpecs(
  cat: Catalogue, propertyType: string | null, offerGroup: string | null,
): Map<string, SpecField> | null {
  if (propertyType === null) return null;
  const group = cat.groupOf.get(propertyType);
  const owners: string[] = [];
  if (group !== undefined && !UNBUILT_GROUPS.has(group)) owners.push(NOT_A_TYPE.built);
  owners.push(NOT_A_TYPE.common);
  if (offerGroup === 'rent') owners.push(NOT_A_TYPE.rent);
  return compose(cat, propertyType, owners);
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
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  districtRaw: string | null;
  nationalAddress: string;
  locationUrl: string;
  /** The advert's pin, the one the map already publishes for every live advert (pathwalk F28, 23 Nov 2026); null when none was placed. */
  lat: number | null;
  lng: number | null;
  area: number | null;
  price: number | null;
  priceNegotiable: boolean;
  dealStatus: string | null;
  adLicenseNumber: string;
  adLicenseExpiry: string | null;
  falLicenseNumber: string;
  extraLicenseNumber: string;
  /** 0484: the ad licence was checked at REGA («إعلان موثّق»); the broker's FAL is current («مرخّص من فال»); an extra licence is given. */
  adLicenceChecked: boolean;
  falVerified: boolean;
  extraLicensed: boolean;
  hasDisputes: boolean;
  rightsNotes: string;
  specs: Record<string, unknown>;
  /**
   * The licence questions of this advert whose answers hold a number, in the app's order (`kLicenceSpecBadges`): each is a BADGE a
   * viewer reads, and its answer is TAKEN OUT of `specs` — no licence number is on this page for anyone but the ad's own licence
   * (`adLicenseNumber`; the owner, 13 and 18 Nov 2026). The 0484 shape: the number blanked, the mark sent. The owner reads their
   * numbers at `/me/properties/:id`, and a moderator reads them on the queue's row, never here.
   */
  specLicences: string[];
  images: string[];
  postedAt: string;
  /** The name REGA requires beside the advert (0215); `''` when the account has none. */
  advertiserName: string;
  /**
   * S-C3 (owner, 12 Nov: «show the avatar of the one who published it, pressed -> their page»): the advertiser's picture, the
   * very one their public profile shows through this advert (public_profile, 0427), or null when they have none. The app
   * opens that profile by the advert (`/api/v1/profiles/by-property/:id`), so no id travels here either.
   */
  advertiserImageUrl: string | null;
  /**
   * The advertiser's ratings, the three kinds and the overall, the very card their public profile shows through this advert
   * (owner, 14 Nov 2026: «Show the publisher's stars on the property page»). From `public_profile`'s counters in this same read:
   * no second query, and no second request from the phone. Zeros and null averages for a person never rated.
   */
  advertiserRatings: RatingSummary;
  /** The public view counter (`content_view_counts`); 0 when nobody has counted one. */
  views: number;
  /**
   * True only on a CLOSED advert read by the person who took it (25 Nov 2026): the page then offers «مراسلة», which opens THEIR chat with
   * the publisher and never a new one (`openThreadByAdvert`). False for a live advert, for its owner and for everyone else.
   */
  takenByYou: boolean;
}

function iso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v);
}

/**
 * The four count keys as the card publishes them, over whatever `filterSpecs` made
 * of the raw value. `filterSpecs` read "٣" as nothing and published 2.5 and 0, which
 * the card, G1's filter and the website all call no count — so the same advert
 * contradicted itself between the board and its own page (`mokawlon-84`). A count
 * `publishedCount` refuses is removed; one it publishes replaces the raw value.
 */
export function withPublishedCounts(
  specs: Record<string, unknown>, r: Record<string, unknown>, propertyType: string,
): Record<string, unknown> {
  const out = { ...specs };
  for (const col of COUNT_KEYS) {
    // A hotel's rooms live under `roomsCount` (0209): the published value goes back
    // under the key its type declares, and a stray `rooms` it does not declare goes.
    const k = col === 'rooms' ? roomsKeyOf(propertyType) : col;
    if (k !== col) delete out[col];
    const v = r[col];
    if (v === null || v === undefined) delete out[k];
    else out[k] = Number(v);
  }
  return out;
}

/**
 * THE SEVEN LICENCE QUESTIONS (owner, 13 Nov 2026: «any licence don't show the number just show a badge»; 18 Nov: the REGA ad licence's
 * own number is the one number every viewer reads). Each is a `text` question of the spec catalogue, so `filterSpecs` KEEPS its answer,
 * and until pwR5-PQ the public page published every one of them to anybody who asked (the Opus review of the plan, HIGH-1: a building
 * permit read with no token). Three copies of one rule, held together by tests: this set and the digit rule here, `kLicenceSpecBadges`
 * and `licenceNumberGiven` in `property_schema.dart`, `LICENCE_SPEC_BADGES` and `licenceNumberGiven` in the site's `licenceBadges.ts`.
 * In the app's order.
 */
export const LICENCE_SPEC_KEYS: readonly string[] = [
  'buildingPermit', 'industrialLicense', 'tourismLicense', 'wellLicense', 'municipalLicense', 'healthLicense', 'educationLicense',
];

/**
 * What «a number» is in a licence answer: any NUMERAL, `\p{N}` (the decimal digits of every script, the Roman numerals, and the
 * superscripts, subscripts, circled and parenthesized forms; review LOW-1 of pwR5-PQ). The first version was `\p{Nd}`, and the create
 * door stores «①②③», «¹²³» and «Ⅻ» as readily as «123», so the page published each of them in `specs`. The strip is what keeps a number
 * off the wire, so it errs towards taking out: «½» goes too. Numbers SPELLED IN WORDS («سبعة آلاف») are out of reach of any rule and
 * stay; that is accepted. The pattern is ONE with the app's (`licenceNumberGiven` in `property_schema.dart`, `RegExp(r'\p{N}', unicode:
 * true)`), held by a test that reads it from the source; the site's `licenceBadges.ts` is the third copy and is the site lane's.
 */
export const LICENCE_NUMERAL = /\p{N}/u;

/**
 * Whether an answer to a licence question holds a number: a numeral of any kind ([LICENCE_NUMERAL]), or a stored number other than 0. An
 * answer written with none («لا يوجد», «قيد الإصدار») is no licence to badge and no number to hide, so it stays as written.
 */
export function licenceNumberGiven(answer: unknown): boolean {
  return (typeof answer === 'number' && answer !== 0) || (typeof answer === 'string' && LICENCE_NUMERAL.test(answer));
}

/**
 * `specs` without the licence NUMBERS, and the questions they answered (the badges). Only the seven keys, only an answer that holds a
 * number; every other key, a digit in `paymentPlan` or `planNumber` included, is left as it was (the owner's rule is about licences).
 * Pure: the caller's object is not changed. NEVER applied to the moderators' queue row or the owner's own copy, which read the numbers.
 */
export function withoutLicenceNumbers(
  specs: Record<string, unknown>,
): { specs: Record<string, unknown>; specLicences: string[] } {
  const kept = { ...specs };
  const specLicences: string[] = [];
  for (const key of LICENCE_SPEC_KEYS) {
    if (!Object.hasOwn(kept, key) || !licenceNumberGiven(kept[key])) continue;
    delete kept[key];
    specLicences.push(key);
  }
  return { specs: kept, specLicences };
}

/**
 * G5's body. The coordinate IS carried, as `lat` and `lng` (the owner, 23 Nov 2026, first-hand: «a saved location is
 * SHOWN to viewers … the whole map thing has to work perfectly»; pathwalk F28: the page drew no map, because this
 * body said nothing of the pin). It used to be left out «because G3's limits would be decorative», and
 * property-pins.ts has since said why that never held: the cap bounds server work, not exposure — anyone who can pass
 * a bbox collects every live advert's pin, and the map publishes them to anyone. A property's location IS the thing
 * advertised (a buyer cannot judge a villa without it), so this publishes nothing the map does not already, read from
 * the same gate (`properties_live`) as one advert's own page. The raw column `location` stays out; a coordinate
 * never travels as a point string.
 * `location_url` IS carried, because a maps link is what the seller chose to
 * publish and is the thing the current page shows.
 *
 * `owner_id` stays out for D1's reason: a stable per-advertiser handle lets
 * anyone group every advert by the same person, and `advertiser_role` is what a
 * buyer actually needs.
 *
 * The advertiser's picture (S-C3) is carried, from `public_profile` through this
 * advert's own door: the same value, under the same rule (none for a deleted or
 * suspended account), as the profile page it opens. The grouping D1 kept the id out
 * for is now the owner's own feature (10 Nov, item 14): the profile lists the
 * person's live adverts (S-C2, 0429). The id still travels nowhere.
 */
export async function propertyById(
  db: Queryer, id: string, closedParty = false,
): Promise<PropertyDetail | null> {
  // `closedParty` reads the CLOSED advert its owner or its taker may open ([CLOSED_PARTY_GATE], re-asked HERE, so this read is
  // never the one that forgot it): from `properties` instead of the live view, and told who is asking. Two fixed texts, never built
  // from a request. What the live-only definers below answer for a closed advert is nothing (the name, the profile card), and the
  // page reads that as no name.
  const source = closedParty ? 'properties' : 'properties_live';
  const gate = closedParty ? `AND ${CLOSED_PARTY_GATE}` : '';
  const takenByYou = closedParty
    ? `(p.owner_id <> app_account_id() AND ${TAKER_OF_THE_CLOSING})`
    : 'false';
  // THE PUBLISHER'S NAME AND PICTURE. A live advert reads them through the definers the live page has always used (the name REGA
  // requires, 0215; the profile card, 0427), which answer only for a row `properties_live` shows. A closed advert is no such row, so
  // its party reads them from the account itself, AS THEMSELVES: `accounts_read` admits the account of the person you have a
  // conversation with (the taker has the one the deal was agreed in) and your own, and nothing else, so what comes back is what the chat
  // already shows. Only those two columns, never a phone or an id. The advertiser's ratings are not read there (the profile door is
  // live-only too): the page draws none for a closed advert, rather than «لا تقييمات» over a publisher who has some.
  const advertiser = closedParty
    ? { name: `(SELECT nullif(app_trim(a.name), '') FROM accounts a WHERE a.id = p.owner_id)`,
        image: `(SELECT nullif(app_trim(a.image_url), '') FROM accounts a WHERE a.id = p.owner_id)` }
    : { name: 'property_advertiser_name(p.id)', image: 'pub.image_url' };
  const { rows } = await db.query(
    `SELECT p.id, p.slug, p.title, p.description, p.property_type, p.offer_type,
            p.offer_group, p.advertiser_role, p.city_id,
            p.region_id, p.district_id, p.district_raw, p.national_address,
            p.location_url, (p.location)[1] AS lat, (p.location)[0] AS lng,
            p.area, p.price, p.price_negotiable, p.deal_status,
            p.ad_license_number,
            -- ::text, for the reason completed_on is read that way in
            -- contractor-reviews.ts: node-postgres parses a DATE into a JS Date at
            -- LOCAL midnight, and toISOString() of that is the PREVIOUS day anywhere
            -- east of UTC. Read as a Date, a licence stored as 2027-01-01 published
            -- as 2026-12-31 in Riyadh — shown lapsed on the last day it covers, on
            -- the field REGA requires beside the advert. (mokawlon-2f.)
            p.ad_license_expiry::text AS ad_license_expiry,
            -- 0484 (the owner, 18 Nov 2026): the ad licence NUMBER is on the advert (REGA م٨/١١); the extra licence is a
            -- BADGE, its number the moderators' only. So what is read of it is whether it is there, not what it is.
            -- The FAL NUMBER is on the advert too (the owner, 7 Dec 2026), the one the advert was posted under, beside its
            -- badge: for a broker who posted here, the account's checked FAL (property-write's licenceOf); for an old «مفوّض»
            -- advert, the number typed then; for one moved over from Firebase, the number it held there. Only a broker's or
            -- an agent's, the two roles a FAL is asked of, named (a role added later publishes nothing until it is named
            -- here), and never a «مطلوب» advert's, which carries no licence: an owner's advert never publishes a number a
            -- loaded row happens to hold.
            CASE WHEN p.advertiser_role IN ('broker', 'agent') AND p.offer_group <> 'wanted' THEN p.fal_license_number ELSE '' END
              AS fal_license_number,
            (p.advertiser_role = 'broker' AND account_fal_current(p.owner_id)) AS fal_verified,
            p.extra_license_number <> '' AS extra_licensed,
            (SELECT q.ad_licence_check_id IS NOT NULL FROM properties q WHERE q.id = p.id) AS ad_licence_checked,
            p.has_disputes, p.rights_notes, p.specs,
            p.posted_at,
            ${advertiser.name} AS advertiser_name,
            ${advertiser.image} AS advertiser_image, ${ratingSummaryColumns('pub')},
            COALESCE((SELECT v.views FROM content_view_counts v
                       WHERE v.target = 'property' AND v.content_id = p.id), 0) AS views,
            ${takenByYou} AS taken_by_you,
            ${publishedCount('rooms')} AS rooms, ${publishedCount('bedrooms')} AS bedrooms,
            ${publishedCount('bathrooms')} AS bathrooms, ${publishedCount('floors')} AS floors,
            COALESCE((SELECT array_agg(i.url ORDER BY i.ordinal)
                        FROM property_images i WHERE i.property_id = p.id),
                     '{}') AS images
       FROM ${source} p
       -- S-C3: the header the profile shows through this door (0427); no row for a miss, so a LEFT join.
       LEFT JOIN LATERAL public_profile('property', p.id::text) pub ON true
      WHERE p.id = $1::uuid ${gate}`, [id]);
  if (rows.length === 0) return null;
  const r = rows[0];

  const cat = await loadSpecCatalogue(db);
  const num = (v: unknown): number | null =>
    v === null || v === undefined ? null : Number(v);
  const str = (v: unknown): string | null =>
    v === null || v === undefined ? null : String(v);
  // The licence NUMBERS leave here, after the page's own two calls, for every reader of this door (pwR5-PQ).
  const { specs, specLicences } = withoutLicenceNumbers(
    withPublishedCounts(filterSpecs(cat, str(r.property_type), str(r.offer_group), r.specs), r, String(r.property_type ?? '')));
  const pinned = r.lat !== null && r.lat !== undefined && r.lng !== null && r.lng !== undefined;

  return {
    id: String(r.id),
    slug: str(r.slug),
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    propertyType: str(r.property_type),
    offerType: str(r.offer_type),
    offerGroup: str(r.offer_group),
    advertiserRole: str(r.advertiser_role),
    cityId: num(r.city_id),
    regionId: num(r.region_id),
    districtId: num(r.district_id),
    districtRaw: str(r.district_raw),
    nationalAddress: String(r.national_address ?? ''),
    locationUrl: String(r.location_url ?? ''),
    // A point is (lng, lat): location[0] is the longitude. Both or neither: a half pin is no pin.
    lat: pinned ? Number(r.lat) : null,
    lng: pinned ? Number(r.lng) : null,
    area: num(r.area) === 0 ? null : num(r.area),
    // `price` is nullable since `0196`, so it needs no sentinel handling. `area`
    // is still `NOT NULL DEFAULT 0` and does — the asymmetry is argued in G1.
    price: num(r.price),
    priceNegotiable: r.price_negotiable === true,
    dealStatus: str(r.deal_status),
    adLicenseNumber: String(r.ad_license_number ?? ''),
    adLicenseExpiry: str(r.ad_license_expiry),
    // The FAL number, a broker's or an agent's, as selected above (the owner, 7 Dec 2026).
    falLicenseNumber: String(r.fal_license_number ?? ''),
    // Kept on the wire, EMPTY, so an older app that reads it is not broken by its absence (0484): the badge below is
    // what a viewer is told.
    extraLicenseNumber: '',
    adLicenceChecked: r.ad_licence_checked === true,
    falVerified: r.fal_verified === true,
    extraLicensed: r.extra_licensed === true,
    hasDisputes: r.has_disputes === true,
    rightsNotes: String(r.rights_notes ?? ''),
    specs,
    specLicences,
    images: Array.isArray(r.images) ? r.images.map((u) => String(u)) : [],
    postedAt: iso(r.posted_at),
    advertiserName: String(r.advertiser_name ?? ''),
    advertiserImageUrl: str(r.advertiser_image),
    advertiserRatings: ratingSummaryFrom(r),
    views: Number(r.views ?? 0),
    takenByYou: r.taken_by_you === true,
  };
}

/**
 * A LIVE property's Firestore document id, or null (0215). For the website's writes
 * that stay on Firestore until the write flip — saving, reporting, counting a view —
 * which Firestore keys by that id. Not on any API route. Dropped at decommission.
 */
export async function propertyFirestoreId(db: Queryer, id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const { rows } = await db.query('SELECT property_firestore_id($1::uuid) AS f', [id]);
  const f = rows[0]?.f;
  return f === null || f === undefined ? null : String(f);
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
    cityId: { type: ['integer', 'null'] },
    regionId: { type: ['integer', 'null'] },
    districtId: { type: ['integer', 'null'] },
    districtRaw: { type: ['string', 'null'] },
    nationalAddress: { type: 'string' },
    locationUrl: { type: 'string' },
    lat: { type: ['number', 'null'] },
    lng: { type: ['number', 'null'] },
    area: { type: ['number', 'null'] },
    price: { type: ['number', 'null'] },
    priceNegotiable: { type: 'boolean' },
    dealStatus: { type: ['string', 'null'] },
    adLicenseNumber: { type: 'string' },
    adLicenseExpiry: { type: ['string', 'null'] },
    falLicenseNumber: { type: 'string' },
    extraLicenseNumber: { type: 'string' },
    adLicenceChecked: { type: 'boolean' },
    falVerified: { type: 'boolean' },
    extraLicensed: { type: 'boolean' },
    hasDisputes: { type: 'boolean' },
    rightsNotes: { type: 'string' },
    specs: { type: 'object', additionalProperties: true },
    // The licence questions whose numbers are NOT in `specs`: a viewer reads each as its badge (pwR5-PQ).
    specLicences: { type: 'array', items: { type: 'string' } },
    images: { type: 'array', items: { type: 'string' } },
    postedAt: { type: 'string' },
    advertiserName: { type: 'string' },
    advertiserImageUrl: { type: ['string', 'null'] },
    advertiserRatings: RATING_SUMMARY_SCHEMA,
    views: { type: 'integer' },
    takenByYou: { type: 'boolean' },
  },
  required: ['id', 'title', 'postedAt', 'specs', 'specLicences', 'images'],
} as const;
