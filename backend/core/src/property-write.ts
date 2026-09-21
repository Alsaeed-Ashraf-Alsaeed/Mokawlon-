// منصة مقاولون — an owner advertises a property (G7), and edits it (G8).
//
// The READ side is `properties.ts` and `property-detail.ts`, and both read `properties_live`.
// This module writes, and it is the first thing in the codebase that does: until now only the
// ETL ever made a `properties` row.
//
// It is `listing-write.ts` with one difference that runs through everything: A PROPERTY
// ADVERTISEMENT IS A REGULATED OBJECT. النظام, المادة الثامنة — an advertisement carries a
// REGA licence number and its expiry, a broker carries a فال licence as well, and where the
// platform is told to, the advertiser's identity has been asserted by the state through نفاذ.
// None of that applies to a bag of cement.
//
// WHAT THIS FILE DOES NOT DECIDE, because the database decides it and a handler cannot get it
// wrong:
//   * the row is born `pending` — `trg_properties_publish` forces it;
//   * an advertisement whose licence has lapsed is refused, on create (0247) as on
//     reactivation (0080);
//   * نفاذ, where `app_config` says it is required, is `trg_property_nafath` (0245 attached it);
//   * the property type and the offer must agree (0245), and the place must be a real city
//     with its own region and district;
//   * a published advertisement needs THREE photographs unless it is `wanted` — a deferred
//     constraint trigger, which is why the row and its pictures go in ONE transaction.
//
// Everything this file checks, the database checks too. It asks first so the answer has a NAME:
// a 23514 from a trigger is a 500 wearing a constraint's clothes, and «the advertisement
// licence has lapsed» is something the person filling in the form needs to be told, in the
// field it belongs to.

import type { Queryer } from './properties.ts';
import { filterSpecs, loadSpecCatalogue } from './property-detail.ts';
import { slugFor } from './auth.ts';

/** What a client may send. Anything else is the database's or the trigger's to decide. */
export interface PropertyDraft {
  title: string;
  description?: string;
  propertyType: string;
  offerType: string;
  advertiserRole?: 'owner' | 'broker' | 'agent';
  contactPhone?: string | null;
  cityId?: number | null;
  districtId?: number | null;
  /** Riyadh's own bounds are the CHECK's: latitude 15–33, longitude 34–56. */
  lat?: number | null;
  lng?: number | null;
  locationUrl?: string;
  nationalAddress?: string;
  area?: number;
  price?: number | null;
  priceNegotiable?: boolean;
  adLicenseNumber?: string;
  /** `YYYY-MM-DD`. Compared against Riyadh's date, in SQL — never against a JS `Date`. */
  adLicenseExpiry?: string | null;
  falLicenseNumber?: string;
  extraLicenseNumber?: string;
  hasDisputes?: boolean;
  rightsNotes?: string;
  specs?: Record<string, unknown>;
  uploadIds: string[];
}

/** Every way a draft can be refused with a name the form can put next to a field. */
export type Refusal =
  | 'unknown_type' | 'unknown_offer' | 'offer_not_for_type' | 'unknown_city'
  | 'licence_required' | 'licence_expired' | 'fal_licence_required' | 'nafath_required'
  | 'needs_photos' | 'unknown_photo' | 'too_many_photos';

export type CreateOutcome = { outcome: 'created'; id: string; slug: string } | { outcome: Refusal };
export type EditOutcome = { outcome: 'saved'; status: string } | { outcome: Refusal | 'unknown' };

const SLUG_ATTEMPTS = 3;
/** `property_photo_floor` (0080): «an advertisement needs at least three photos». */
const PHOTO_FLOOR = 3;

interface Checked {
  offerGroup: string;
  cityId: number | null;
  regionId: number | null;
  specs: Record<string, unknown>;
}

/**
 * Everything a create and an edit ask in common, in one place and in one order.
 *
 * Shared deliberately rather than copied: the two paths differ only in the statement at the
 * end, and the day a rule moves — a licence window, a photograph floor — a copy is how one of
 * them keeps the old rule. `listing-write.ts` has the same questions written out twice, and
 * that is the thing worth not repeating here.
 */
async function check(tx: Queryer, draft: PropertyDraft): Promise<Checked | { refusal: Refusal }> {
  // The offer decides its own group: `(offer_type, offer_group)` is a composite foreign key, so
  // a client that sent both could send a pair that earns a 23503 — a 500 where an answer belongs.
  const { rows: [offer] } = await tx.query(
    'SELECT group_key FROM property_offer_types WHERE key = $1', [draft.offerType]);
  if (!offer) return { refusal: 'unknown_offer' };
  const offerGroup = String(offer.group_key);

  const { rows: [type] } = await tx.query(
    'SELECT 1 AS ok FROM property_types WHERE key = $1', [draft.propertyType]);
  if (!type) return { refusal: 'unknown_type' };
  // 0245 refuses this in a trigger; asking first turns a 23514 into an answer with a name.
  const { rows: [pair] } = await tx.query(
    'SELECT 1 AS ok FROM property_type_offers WHERE type_key = $1 AND offer_key = $2',
    [draft.propertyType, draft.offerType]);
  if (!pair) return { refusal: 'offer_not_for_type' };

  // A place is a real city with its own region, and a district of that city. `city_id` and
  // `region_id` are a composite foreign key, so the region is read rather than asked for.
  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1 AND NOT is_region', [draft.cityId]);
    if (!city) return { refusal: 'unknown_city' };
    cityId = draft.cityId; regionId = Number(city.region_id);
  }
  if (draft.districtId !== undefined && draft.districtId !== null) {
    if (cityId === null) return { refusal: 'unknown_city' };
    const { rows: [d] } = await tx.query(
      'SELECT 1 AS ok FROM districts WHERE id = $1 AND city_id = $2', [draft.districtId, cityId]);
    if (!d) return { refusal: 'unknown_city' };
  }

  // THE LICENCE, and only for an advertisement that offers a property. `wanted` is somebody
  // LOOKING for one: they are not advertising, and they hold no licence to show. That is the
  // exemption `properties_check1` and both arms of `trg_properties_publish` already share.
  if (offerGroup !== 'wanted') {
    const number = (draft.adLicenseNumber ?? '').trim();
    if (number === '' || !draft.adLicenseExpiry) return { refusal: 'licence_required' };
    // THE COMPARISON IS THE DATABASE'S, and it is asked rather than reproduced. The board's day
    // is Riyadh's, and a `Date` built in this process is the server's — which on either side of
    // midnight is a different date, and got a day wrong here once already (batch 19d). `<=`
    // because a licence whose last day is today has no day left to advertise on.
    const { rows: [when] } = await tx.query(
      `SELECT $1::date <= (now() AT TIME ZONE 'Asia/Riyadh')::date AS lapsed`,
      [draft.adLicenseExpiry]);
    if (when?.lapsed !== false) return { refusal: 'licence_expired' };
    // A broker or an agent advertises somebody else's property, and فال is the licence that
    // lets them. An owner advertising their own needs no such thing.
    if ((draft.advertiserRole ?? 'owner') !== 'owner'
        && (draft.falLicenseNumber ?? '').trim() === '') return { refusal: 'fal_licence_required' };
  }

  // نفاذ. The refusal is `trg_property_nafath`'s (0245); this only gives it a name, and reads
  // exactly what the trigger reads so the two cannot disagree about who is asked.
  const { rows: [nafath] } = await tx.query(
    `SELECT coalesce((SELECT (value->>'requiredForPublishers')::boolean
                        FROM app_config WHERE key = 'nafath'), false)
            AND NOT EXISTS (SELECT 1 FROM accounts a
                             WHERE a.id = app_account_id() AND a.nafath_verified_at IS NOT NULL)
            AS needed`);
  if (nafath?.needed === true) return { refusal: 'nafath_required' };

  // An advertisement that is not `wanted` needs three photographs, and the deferred floor would
  // raise at COMMIT — after the route has answered on its way out. Said here, by name, first.
  if (offerGroup !== 'wanted' && draft.uploadIds.length < PHOTO_FLOOR) {
    return { refusal: 'needs_photos' };
  }
  if (draft.uploadIds.length > 10) return { refusal: 'too_many_photos' };

  // THE SPECS GO THROUGH THE READ SIDE'S OWN FILTER, the one the detail page uses to decide
  // which keys a property type and offer group may carry. If the write side had its own idea,
  // an owner could store a key no page would ever show.
  const specs = filterSpecs(
    await loadSpecCatalogue(tx), draft.propertyType, offerGroup, draft.specs ?? {});
  return { offerGroup, cityId, regionId, specs };
}

/** The columns a client may set, in one place, so the create and the edit cannot drift apart. */
const WRITTEN = `title = $2, description = $3, property_type = $4, offer_type = $5,
                 offer_group = $6, advertiser_role = $7::advertiser_role, contact_phone = $8,
                 city_id = $9, region_id = $10, district_id = $11,
                 location = CASE WHEN $12::float8 IS NULL OR $13::float8 IS NULL THEN NULL
                                 ELSE point($13::float8, $12::float8) END,
                 location_url = $14, national_address = $15, area = $16, price = $17,
                 price_negotiable = $18, ad_license_number = $19, ad_license_expiry = $20::date,
                 fal_license_number = $21, extra_license_number = $22, has_disputes = $23,
                 rights_notes = $24, specs = $25`;

const values = (draft: PropertyDraft, c: Checked): unknown[] => [
  draft.title, draft.description ?? '', draft.propertyType, draft.offerType, c.offerGroup,
  draft.advertiserRole ?? 'owner', draft.contactPhone ?? null, c.cityId, c.regionId,
  draft.districtId ?? null, draft.lat ?? null, draft.lng ?? null, draft.locationUrl ?? '',
  draft.nationalAddress ?? '', draft.area ?? 0, draft.price ?? null,
  draft.priceNegotiable ?? false, draft.adLicenseNumber ?? '', draft.adLicenseExpiry ?? null,
  draft.falLicenseNumber ?? '', draft.extraLicenseNumber ?? '', draft.hasDisputes ?? false,
  draft.rightsNotes ?? '', JSON.stringify(c.specs),
];

/**
 * G7. One transaction: the row, then its pictures. The photo floor is a DEFERRED constraint
 * trigger, so it is checked at COMMIT — which is what lets the row be written before the three
 * photographs it requires.
 *
 * The address is minted here from the title, the way a registration mints one from the name
 * (`slugFor`), and a taken one is tried again inside a savepoint because the refusal aborts
 * whatever it runs in.
 */
export async function createProperty(
  tx: Queryer, draft: PropertyDraft, mint: () => string = () => crypto.randomUUID(),
): Promise<CreateOutcome> {
  const c = await check(tx, draft);
  if ('refusal' in c) return { outcome: c.refusal };

  // EVERYTHING FROM HERE IS ONE UNIT. The row goes in before its pictures — it has to, they
  // reference it — so a refusal after the insert would leave an advertisement with none.
  // Measured on the listings side rather than reasoned: the first version returned its refusal
  // and left the row, and the DEFERRED photo floor then raised at COMMIT, so the caller got a
  // 500 and an advertisement that half existed. A savepoint means a refused create leaves
  // nothing at all.
  await tx.query('SAVEPOINT property_write');
  let made: { id: string; slug: string } | null = null;
  for (let attempt = 1; made === null; attempt++) {
    await tx.query('SAVEPOINT property_address');
    try {
      const slug = slugFor(draft.title, mint());
      const { rows: [row] } = await tx.query(
        `INSERT INTO properties (owner_id, slug, title, description, property_type, offer_type,
                                 offer_group, advertiser_role, contact_phone, city_id, region_id,
                                 district_id, location, location_url, national_address, area,
                                 price, price_negotiable, ad_license_number, ad_license_expiry,
                                 fal_license_number, extra_license_number, has_disputes,
                                 rights_notes, specs)
         VALUES (app_account_id(), $1, $2, $3, $4, $5, $6, $7::advertiser_role, $8, $9, $10, $11,
                 CASE WHEN $12::float8 IS NULL OR $13::float8 IS NULL THEN NULL
                      ELSE point($13::float8, $12::float8) END,
                 $14, $15, $16, $17, $18, $19, $20::date, $21, $22, $23, $24, $25)
         RETURNING id, slug`,
        [slug, ...values(draft, c)]);
      made = { id: String(row.id), slug: String(row.slug) };
      await tx.query('RELEASE SAVEPOINT property_address');
    } catch (err) {
      await tx.query('ROLLBACK TO SAVEPOINT property_address');
      const message = err instanceof Error ? err.message : '';
      // A taken address, from this table or from a retired one somebody else holds (0170).
      const taken = /properties_slug_key|legacy_slugs_reserved/.test(message);
      if (attempt >= SLUG_ATTEMPTS || !taken) throw err;
    }
  }

  if (draft.uploadIds.length > 0) {
    const refusal = await setPhotos(tx, made.id, draft.uploadIds);
    if (refusal) {
      await tx.query('ROLLBACK TO SAVEPOINT property_write');
      return { outcome: refusal };
    }
  }
  await tx.query('RELEASE SAVEPOINT property_write');
  return { outcome: 'created', ...made };
}

/**
 * G8. An edit sends the advertisement as it now stands — every field, and the photographs as a
 * list — so this REPLACES rather than patches: a client that omits a field means to clear it,
 * and a partial update would make "I removed the فال number" indistinguishable from "I did not
 * mention it".
 *
 * AN EDIT SENDS IT BACK FOR REVIEW, and that is the database's doing, not this function's:
 * `trg_properties_publish` resets `status` to pending on any change outside its exemption list.
 * The caller is TOLD the new status rather than left to assume the advertisement is still on
 * the board — which is the one thing an owner editing an approved advertisement needs to know.
 */
export async function editProperty(
  tx: Queryer, id: string, draft: PropertyDraft,
): Promise<EditOutcome> {
  const c = await check(tx, draft);
  if ('refusal' in c) return { outcome: c.refusal };

  await tx.query('SAVEPOINT property_edit');
  // THE WHERE CARRIES THE OWNER AS WELL AS THE POLICY, for the reason batch 22 recorded on the
  // listings side. Removing it changes nothing TODAY and the mutant survives; that is
  // disclosed rather than hidden, and it is measured rather than assumed:
  //
  //   `properties_own` is the ONLY policy governing an UPDATE here — `USING (owner_id =
  //   app_account_id())`, no moderator arm. Built and run, not read: an account with a live
  //   elevation (`app_is_moderator()` true, asserted first) CAN SELECT another owner's
  //   advertisement, because `properties_board` does carry `OR app_is_moderator()` — and the
  //   same session running this UPDATE with the owner clause removed changes 0 ROWS.
  //
  // So RLS refuses it, not this clause. `mokawlon-a0` read the moderator arm on the SELECT
  // policy and concluded the clause was the only thing standing there; it is not, and the
  // asymmetry is the whole point — the moderator arm exists on the policy that READS and not
  // on the policy that WRITES.
  //
  // It stays because THE POLICY IS THE LAYER THAT GROWS, and that asymmetry is exactly what a
  // later batch closes: the day `properties_own` gains the arm `properties_board` already has,
  // this clause is the only thing left stopping an elevated moderator using the OWNER's door
  // to edit somebody else's advertisement. Do not simplify it away.
  const { rows: [row] } = await tx.query(
    `UPDATE properties SET ${WRITTEN}
      WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL
      RETURNING status::text AS status`,
    [id, ...values(draft, c)]);
  if (!row) {
    await tx.query('ROLLBACK TO SAVEPOINT property_edit');
    return { outcome: 'unknown' };
  }

  const refusal = await setPhotos(tx, id, draft.uploadIds);
  if (refusal) {
    // Same rule as a create: a refused save leaves nothing changed, rather than an
    // advertisement carrying new words and the old pictures.
    await tx.query('ROLLBACK TO SAVEPOINT property_edit');
    return { outcome: refusal };
  }
  await tx.query('RELEASE SAVEPOINT property_edit');
  return { outcome: 'saved', status: String(row.status) };
}

/** The pictures, through the door (0246). Returns the refusal, or null when they are set. */
async function setPhotos(tx: Queryer, id: string, uploadIds: string[]): Promise<Refusal | null> {
  const { rows: [set] } = await tx.query(
    'SELECT outcome, photos FROM property_photos_set($1, $2::uuid[])', [id, uploadIds]);
  switch (set?.outcome) {
    case 'set': return null;
    case 'unknown_photo': return 'unknown_photo';
    case 'too_many_photos': return 'too_many_photos';
    // The advertisement was read or made by this same transaction, so `unknown` is not
    // reachable through either route — it is handled because the door may answer it, and
    // turning an outcome into a thrown error is how a future caller learns about it the hard
    // way.
    case 'unknown': return 'unknown_photo';
    default: throw new Error(`property_photos_set answered '${String(set?.outcome)}'`);
  }
}
