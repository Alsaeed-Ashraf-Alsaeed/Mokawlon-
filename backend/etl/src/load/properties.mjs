// منصة مقاولون — properties → properties + property_images.
//
// The board REGA regulates. Every advertisement carries a licence number and
// an expiry, and `المادة الثامنة` is why `ad_license_number`,
// `ad_license_expiry`, `fal_license_number` and `has_disputes` are columns
// rather than a `specs` blob: a regulator asks about them by name.
//
// All four triggers on this table fire on INSERT, so there is no transition to
// present. The photo floor — at least three photos unless the advert is a
// `wanted` — is a CONSTRAINT trigger, `DEFERRABLE INITIALLY DEFERRED`, so it
// runs at COMMIT rather than at insert. That is what lets the images land
// after the row they belong to; a non-deferred version would refuse every
// advertisement at the moment it was created.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { placeResolver } from '../place.mjs';
import { slugify } from '../slug.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';
import { readEnum, readBool, MODERATION_STATUS } from '../enum-read.mjs';
import { statedPrice } from '../price.mjs';

export const id = 'properties';
export const source = 'properties';
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['properties'];
export const targets = ['properties', 'property_images'];
export const after = ['accounts'];
export const REASONS_HERE = ['orphan_advert',
                             'location_unresolved'];

export const FLAGS_HERE = [
  'boolean_value_coerced',
  'city_unmapped',
  'district_unmapped',
  'enum_value_unknown',
  'licence_incomplete',
  'post_time_assumed',
  'review_time_assumed',
  'sentinel_city',
  'under_photo_floor',
];
/**
 * The pair the database will check, from one document. `(offer_type, offer_group)` is a
 * VALIDATED composite foreign key to `property_offer_types`, and a pair the catalogue does
 * not list aborts the whole load — see the same function in `load/listings.mjs` for why this
 * is one definition shared with the pre-load check rather than two readings of `data`.
 */
export function catalogueKeys(data) {
  return {
    propertyType: data.propertyType || null,
    offerType: data.offerType || null,
    offerGroup: data.offerGroup || null,
  };
}

/**
 * THE ENUM COLUMNS, READ AS FIREBASE READ THEM (rev, PL). Each is cast in the INSERT, and a value
 * the type does not list fails the cast with 22P02 — which, in a load that is one transaction,
 * rolled back every collection. The app trims the field and falls back for anything it does not
 * name (`_statusFrom` → pending, `_dealStatusFrom` → available, `_roleFrom` → owner, in
 * `property_model.dart`), so a Firestore document can carry a value nobody ever noticed. The loader
 * takes the same fallback, so the row loads as it showed, and is flagged.
 *
 * EXCEPT AN APPROVAL, WHICH MUST BE EXACT. Both boards matched the status EXACTLY — the app's
 * `.where('status', isEqualTo: …approved.name)` and the site's `.where("status", "==",
 * "approved")` — so an advert holding ` approved ` was never listed on either, only shown as live
 * on its own page, opened by link. Trimming it would publish it on the Postgres board, so a padded
 * approval loads pending, flagged, for a moderator to approve again (rev, PL LOW). ` rejected `
 * and ` pending ` publish nothing either way, so they are trimmed as the app trimmed them, and a
 * padded rejection stays rejected rather than reaching the moderators' queue again (rev, PL).
 * The rule is `enum-read.mjs`'s now, shared with every loader that casts a status (LB).
 */
export const ENUM_FALLBACK = {
  status: MODERATION_STATUS,
  deal_status: { values: ['available', 'reserved', 'closed'], fallback: 'available', exact: [] },
  advertiser_role: { values: ['owner', 'broker', 'agent'], fallback: 'owner', exact: [] },
};
export const asFirebaseReadIt = (column, value) => readEnum(ENUM_FALLBACK[column], value);

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'properties');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const place = await placeResolver(sql);
  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));

  let loaded = 0, images = 0;
  for (const d of docs) {
    const data = d.data ?? {};
    const owner = byPhone.get(data.ownerPhone);
    if (!owner) {
      await q.add(source, d.path, 'orphan_advert',
                  'the account that published it did not load; see that account',
                  JSON.stringify(data));
      continue;
    }

    // A row's flags and part-rows say it LOADED, so they wait until it has: an advert the licence
    // check parks below leaves none behind (rev, PL).
    const onceKept = [];
    const { city, region, sentinel } = await place.city(data.city);
    if (sentinel) onceKept.push(() => q.flag('sentinel_city'));
    else if (city === null) {
      onceKept.push(() => q.flag('city_unmapped'));
      // The string, not only the count — see `accounts`.
      onceKept.push(() => q.addPart(source, `${d.path}#location`, 'location_unresolved',
                                    String(data.location ?? ''),
                                    JSON.stringify({ location: data.location ?? null })));
    }
    // The recovered district, when the location string carried one.
    //
    // «جده حي البوادي» resolves to Jeddah AND to البوادي in one step, and
    // this used to throw the second half away and re-derive from the
    // document's own district field — usually empty on those rows, so the
    // district the recovery had just identified was discarded. `place.mjs`
    // returns it for exactly this reason.
    const district = (await place.city(data.city)).district
      ?? await place.district(data.district, city);
    if (data.district && district === null) onceKept.push(() => q.flag('district_unmapped'));

    // A PROPERTY WITH NO READABLE DATE loads at the stand-in, never the load's clock, and the same time
    // is its `updated_at` (G13's order, oldest first), flagged — for the reasons the listings loader
    // gives (LB-6a).
    const dated = parseDate(data.date);
    if (dated === null) onceKept.push(() => q.flag('post_time_assumed'));
    const posted = dated ?? UNDATED_PHOTO_AT;
    // A REVIEWED ROW CARRIES A REVIEW TIME. `properties_check3` wants a reviewer or a time on
    // every row that is not pending, and since 0315 a reviewer wants a time too
    // (`properties_reviewer_needs_a_review_time`), so that erasing the reviewer still leaves the
    // row saying when it was reviewed. So a time is written whenever either holds, and the
    // reviewer is always kept. Where Firestore recorded none, the posting time stands in — the
    // earliest the review can have been — itself 1 January 2000, Riyadh, with no readable posting
    // date (BD's stand-in for an undated photograph, and since LB-6a the row's `posted_at` too).
    // Either way the row is flagged, so a stand-in is never read as the real time. A pending row
    // with no reviewer needs no time and gets none.
    //
    // It once dropped the reviewer when there was no date, and a REJECTED row was then left with
    // neither, which `properties_check3` refuses — and one such document threw out of this loop
    // and stopped every property loading (rev, S-2 F1).
    const status = asFirebaseReadIt('status', data.status).value;
    const dealStatus = asFirebaseReadIt('deal_status', data.dealStatus);
    const role = asFirebaseReadIt('advertiser_role', data.advertiserRole);
    if (asFirebaseReadIt('status', data.status).unknown || dealStatus.unknown || role.unknown) {
      onceKept.push(() => q.flag('enum_value_unknown'));
    }
    // The switch and REGA's dispute flag, read as both apps read them (`asBool`): `0` and "false" are
    // off, "true" is a dispute (rev, LB-1b).
    const active = readBool(data.isActive, true);
    const disputes = readBool(data.hasDisputes, false);
    if (active.unknown || disputes.unknown) onceKept.push(() => q.flag('boolean_value_coerced'));
    const reviewer = byPhone.get(data.reviewedBy) ?? null;
    const recorded = parseDate(data.reviewedAt);
    const needsTime = reviewer !== null || status !== 'pending';
    const reviewedAt = recorded ?? (needsTime ? posted : null);
    if (recorded === null && needsTime) onceKept.push(() => q.flag('review_time_assumed'));
    const values = {
      owner_id: owner,
      slug: `pending-${loaded}`,
      legacy_key: d.id,
      title: String(data.title ?? '').slice(0, 200),
      description: String(data.description ?? '').slice(0, 4000),
      contact_phone: data.contactPhone || null,
      advertiser_role: role.value,
      property_type: catalogueKeys(data).propertyType,
      offer_type: catalogueKeys(data).offerType,
      offer_group: catalogueKeys(data).offerGroup,
      city_id: city, region_id: region, district_id: district,
      location_raw: city ? null : (isBlank(data.city) ? null : data.city),
      district_raw: district ? null : (data.district || null),
      // A pin only means something if both halves are there and inside the
      // Kingdom; half a coordinate is worse than none, because it renders.
      location: inKingdom(data.lat, data.lng) ? `(${data.lng},${data.lat})` : null,
      location_url: data.locationUrl || null,
      national_address: data.nationalAddress || null,
      area: data.area ?? null,
      // Zero is Firestore's «على السوم», not a price; see `price.mjs`.
      price: statedPrice(data.price),
      price_negotiable: data.priceNegotiable === true,
      specs: data.specs && Object.keys(data.specs).length ? JSON.stringify(data.specs) : null,
      ad_license_number: data.adLicenseNumber || null,
      ad_license_expiry: parseDate(data.adLicenseExpiry),
      fal_license_number: data.falLicenseNumber || null,
      extra_license_number: data.extraLicenseNumber || null,
      has_disputes: disputes.value,
      rights_notes: data.rightsNotes || null,
      status,
      deal_status: dealStatus.value,
      review_note: data.reviewNote || null,
      reviewed_at: reviewedAt,
      reviewed_by: reviewer,
      is_active: active.value,
      posted_at: posted, updated_at: posted, legacy_date_text: data.date ?? null,
      expires_at: parseDate(data.expiresAt),
    };
    const casts = { status: 'moderation_status', deal_status: 'property_deal_status',
                    advertiser_role: 'advertiser_role', location: 'point' };
    // REGA'S RULE IS THE DATABASE'S TO APPLY, NOT RESTATED HERE (rev, PL). `properties_check1`
    // wants, on every SHOWN advert that is not a `wanted`, a licence number, a licence expiry, and
    // an owner or a FAL licence number (0322) — and it reads the columns AFTER `insertRow` has left
    // a missing number or FAL to the column's '' and a missing role to its 'owner'. A copy of that
    // here would drift from it. So the row is tried inside a savepoint, and the refusal BY NAME is
    // what moves it over SWITCHED OFF: on no board, for its owner to complete the licence and
    // switch it back on — the owner's decision, 8 October 2026, over parking it where its owner
    // would never see it again. `licence_retired_at` records why it is off, as Firebase's own
    // retirement did. Anything else still stops the load, loudly, as it did; and a row's flags are
    // recorded once, after the attempt that kept it.
    await sql.query('SAVEPOINT property_row');
    let row;
    let switchedOff = false;
    try {
      row = await insertRow(sql, 'properties', values, 'id', casts);
      await sql.query('RELEASE SAVEPOINT property_row');
    } catch (e) {
      await sql.query('ROLLBACK TO SAVEPOINT property_row');
      await sql.query('RELEASE SAVEPOINT property_row');
      if (e?.code !== '23514' || e?.constraint !== 'properties_check1') throw e;
      row = await insertRow(sql, 'properties', { ...values, is_active: false }, 'id', casts);
      await sql.query(
        'UPDATE properties SET licence_retired_at = now(), licence_retired_expiry = ad_license_expiry WHERE id = $1',
        [row.id]);
      switchedOff = true;
    }
    for (const record of onceKept) await record();
    if (switchedOff) q.flag('licence_incomplete');

    await sql.query('UPDATE properties SET slug = $2 WHERE id = $1',
                    [row.id, slugify([data.propertyType, data.offerType, data.city, data.district]
                      .filter(Boolean).join(' '), row.id)]);
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'properties',$2,$3)`, [d.path, row.id, runId]);

    let n = 0;
    for (const url of (Array.isArray(data.images) ? data.images : [])) {
      if (typeof url !== 'string' || !url) continue;
      await sql.query(
        'INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,$2,$3)',
        [row.id, ++n, url]);
      images++;
    }
    // The floor is deferred to COMMIT, so a shortfall is not an error here —
    // but it IS one at the end of the transaction, and a reader wants to know
    // which advert before the whole load rolls back.
    if (n < 3 && data.offerGroup !== 'wanted' && status !== 'rejected') {
      q.flag('under_photo_floor');
    }
    loaded++;
  }

  log(`  properties=${loaded} images=${images}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: docs.length, loaded, quarantined: q.total, flags: q.flags };
}

const isBlank = (s) => !String(s ?? '').trim();
/** Roughly the Kingdom's bounding box — a pin outside it is a data error. */
const inKingdom = (lat, lng) =>
  typeof lat === 'number' && typeof lng === 'number'
  && lat >= 15 && lat <= 33 && lng >= 34 && lng <= 56;
