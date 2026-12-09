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
//   * the property type and the offer must agree (0245), and the place must be a city of the
//     catalogue (a region's own entry included: its seat) with its region and district;
//   * a published advertisement needs THREE photographs unless it is `wanted` — a deferred
//     constraint trigger, which is why the row and its pictures go in ONE transaction.
//
// Everything this file checks, the database checks too. It asks first so the answer has a NAME:
// a 23514 from a trigger is a 500 wearing a constraint's clothes, and «the advertisement
// licence has lapsed» is something the person filling in the form needs to be told, in the
// field it belongs to.

import { historyPage, inOrder, type HistoryTab } from './queue-history.ts';
import { likePattern, searchKey, searchKeySql } from './search-key.ts';
import { type Queryer, publishedCount } from './properties.ts';
import { type Catalogue, declaredSpecs, filterSpecs, loadSpecCatalogue, withPublishedCounts } from './property-detail.ts';
import { slugFor } from './auth.ts';
import { moderationState } from './moderation-state.ts';
import { requireNafath } from './nafath.ts';
import { RUN_ENDED_SQL } from './listing-write.ts';
import { BadCursorError, afterNewest, cursorFor } from './cursor.ts';
import { NO_NAME } from './ratings.ts';
import { dealThreadSql } from './chat.ts';
import {
  photoList, keeps, uploadIdsOf, putJson, repeatsAPhoto, type DraftPhoto, type KeepRefusal,
} from './photo-list.ts';
import { UUID_PATTERN } from './ids.ts';
export { BadCursorError };

/** A page of the owner's own list: its rows, and the cursor for the next page, null after the last. */
export interface Page<T> { items: T[]; nextCursor: string | null }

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
  /**
   * `YYYY-MM-DD`. IGNORED since 0484: the end date is REGA's, taken from the check (`adLicenceCheckId`); kept on the
   * wire so an older app's draft is not refused for carrying it.
   */
  adLicenseExpiry?: string | null;
  /**
   * 0484 (the owner, 18 Nov 2026): the «تحقق الآن» that said this licence is valid — `POST /rega/ad-licence/check`'s id.
   * Required on a create, and on an edit that changes the number, the property type or the city, or whose advertisement
   * was never checked. Made by the same account in the last 24 hours (`rega_ad_check_fits`).
   */
  adLicenceCheckId?: string | null;
  falLicenseNumber?: string;
  extraLicenseNumber?: string;
  hasDisputes?: boolean;
  rightsNotes?: string;
  specs?: Record<string, unknown>;
  /** Uploads only — every create, and an edit that keeps nothing. Exactly one of this and `photos`. */
  uploadIds?: string[];
  /** One ordered list of uploads and kept addresses (H4i, 0302): an edit keeping a migrated photograph. */
  photos?: DraftPhoto[];
}

/** Every way a draft can be refused with a name the form can put next to a field. */
export type Refusal =
  | 'unknown_type' | 'unknown_offer' | 'offer_not_for_type' | 'unknown_city'
  | LicenceRefusal | 'nafath_required' | 'role_not_offered'
  | 'needs_photos' | 'unknown_photo' | 'too_many_photos' | KeepRefusal;

export type CreateOutcome =
  | { outcome: 'created'; id: string; slug: string } | { outcome: Refusal | 'too_many_pending_properties' };

/** The app's `PropertiesCubit.maxPendingPerUser`: a sixth property advert waits until one of five is decided. */
export const MAX_PENDING_PROPERTIES = 5;

/**
 * The cap's probe, named so the test EXPLAINs the statement the create runs and not a copy: the publisher's live
 * waiting rows, five at most, through `properties_owner_pending` (0388), whose predicate this carries verbatim — so
 * the LIMIT bounds the rows examined as well as returned (0297's lesson on listings). Run as the app role.
 */
export const PROPERTY_PENDING_CAP_SQL =
  `SELECT count(*)::int AS n FROM (SELECT 1 FROM properties
     WHERE owner_id = app_account_id() AND status = 'pending' AND deleted_at IS NULL
     LIMIT $1) w`;

/**
 * `property_closed`: the advertisement is CLOSED (sold or rented: «تم البيع» or «تم التأجير» by its offer), history (pwJ review N2, the
 * owner's «27-fix it»). `property_published`: the advertisement is PUBLISHED (`approved`), and a published advertisement is not edited
 * (legal issue 6; the owner, 7 Dec 2026: «the add can't be edited after publsihg … editing is not allowed due to regulations», «but
 * they can delete and make a new one»; REGA advertising rules, Art. 8(9)).
 */
export type EditOutcome =
  | { outcome: 'saved'; status: string }
  | { outcome: Refusal | 'unknown' | 'property_closed' | 'property_published' };

const SLUG_ATTEMPTS = 3;
/** `property_photo_floor` (0080): «an advertisement needs at least three photos». */
const PHOTO_FLOOR = 3;

interface Checked {
  offerGroup: string;
  cityId: number | null;
  regionId: number | null;
  specs: Record<string, unknown>;
  licence: Licence;
}

/** What the row is written with: the number, REGA's end date and the check that said it, and the FAL number. */
interface Licence { number: string; expiry: string | null; checkId: string | null; fal: string }

/** An edit's row as it stands, read before the draft is checked against it. */
interface Prior {
  id: string; role: string; number: string; type: string; cityId: number | null;
  checkId: string | null; expiry: string | null; fal: string;
}

/**
 * The licence's refusals, each with its own field in the API's `draftRefusal`. 0484 adds two: `licence_unchecked` (no
 * «تحقق الآن» that fits this advertisement, or one over a day old) and `licence_in_use` (the same licence on another
 * advertisement still standing). `fal_licence_required` now means the ACCOUNT's FAL is not verified and current.
 */
export type LicenceRefusal =
  | 'licence_required' | 'licence_expiry_required' | 'licence_expired' | 'fal_licence_required'
  | 'licence_unchecked' | 'licence_in_use';

/**
 * THE LICENCE, and only for an advertisement that offers a property. `wanted` is somebody
 * LOOKING for one: they are not advertising, and they hold no licence to show. That is the
 * exemption `properties_check1` and both arms of `trg_properties_publish` already share.
 *
 * ONE QUESTION IN ONE ORDER, asked by the create and the edit through `check`, and by G9 once the
 * database has refused to switch an advertisement on (PL3, rev). Since 0322 that refusal covers an
 * INCOMPLETE licence too: an advertisement the migration moved over with no number, no expiry, or
 * a broker's with no فال number. Told "your licence has expired", that owner would go and renew a
 * licence they never entered.
 */
async function licenceRefusal(tx: Queryer, l: {
  offerGroup: string; number?: string | null; expiry?: string | null;
  role?: string | null; fal?: string | null;
}): Promise<LicenceRefusal | null> {
  if (l.offerGroup === 'wanted') return null;
  // The number first, then the date (PL4, rev): an owner who has the number and not the date is
  // told about the date, against the box it goes in, rather than to enter a number they already gave.
  if ((l.number ?? '').trim() === '') return 'licence_required';
  if (!l.expiry) return 'licence_expiry_required';
  // THE COMPARISON IS THE DATABASE'S, and it is asked rather than reproduced. The board's day
  // is Riyadh's, and a `Date` built in this process is the server's — which on either side of
  // midnight is a different date, and got a day wrong here once already (batch 19d). `<=`
  // because a licence whose last day is today has no day left to advertise on.
  const { rows: [when] } = await tx.query(
    `SELECT $1::date <= (now() AT TIME ZONE 'Asia/Riyadh')::date AS lapsed`, [l.expiry]);
  if (when?.lapsed !== false) return 'licence_expired';
  // A broker or an agent advertises somebody else's property, and فال is the licence that
  // lets them. An owner advertising their own needs no such thing.
  if ((l.role ?? 'owner') !== 'owner' && (l.fal ?? '').trim() === '') return 'fal_licence_required';
  return null;
}

/**
 * Everything a create and an edit ask in common, in one place and in one order.
 *
 * Shared deliberately rather than copied: the two paths differ only in the statement at the
 * end, and the day a rule moves — a licence window, a photograph floor — a copy is how one of
 * them keeps the old rule. `listing-write.ts` has the same questions written out twice, and
 * that is the thing worth not repeating here.
 */
/**
 * 0484 — the licence the row is written with, checked the way the owner asked (18 Nov 2026): the ad licence at REGA for
 * every offer, FAL once per account for a broker, «مفوّض» no longer offered on a new advertisement (an old one keeps it,
 * as it is). A «مطلوب» advertisement carries none (N6: نفاذ only).
 */
async function licenceOf(
  tx: Queryer, draft: PropertyDraft, offerGroup: string, cityId: number | null, prior: Prior | null,
): Promise<Licence | { refusal: Refusal }> {
  const role = draft.advertiserRole ?? 'owner';
  if (role === 'agent' && prior?.role !== 'agent') return { refusal: 'role_not_offered' };
  if (offerGroup === 'wanted') return { number: '', expiry: null, checkId: null, fal: '' };

  const number = (draft.adLicenseNumber ?? '').trim();
  if (number === '') return { refusal: 'licence_required' };
  // The check the row already holds stands while the licence it was made for does — the same number, type and city —
  // however old it is: an edit of the description is not a new licence. Anything else needs a check of its own.
  const stands = prior !== null && prior.checkId !== null && prior.number === number
    && prior.type === draft.propertyType && prior.cityId === cityId && !draft.adLicenceCheckId;
  let checkId: string | null;
  let expiry: string | null;
  if (stands) {
    checkId = prior.checkId; expiry = prior.expiry;
  } else {
    const given = draft.adLicenceCheckId ?? '';
    if (!new RegExp(UUID_PATTERN).test(given)) return { refusal: 'licence_unchecked' };
    const { rows: [fit] } = await tx.query(
      `SELECT to_char(rega_ad_check_fits($1::uuid, app_account_id(), $2, $3, $4::smallint), 'YYYY-MM-DD') AS ends`,
      [given, number, draft.propertyType, cityId]);
    if (!fit?.ends) return { refusal: 'licence_unchecked' };
    checkId = given; expiry = String(fit.ends);
  }
  // A5: one licence, one advertisement. Asked through a definer: another owner's waiting advertisement is not the
  // caller's to read, and only the yes or no comes back.
  const { rows: [used] } = await tx.query('SELECT ad_licence_in_use($1, $2::uuid) AS v', [number, prior?.id ?? null]);
  if (used?.v === true) return { refusal: 'licence_in_use' };

  let fal = '';
  if (role === 'broker') {
    // The account's FAL, when the advertisement BECOMES a broker's: a new one, or an owner's turned broker's. A broker's
    // advertisement being edited keeps the number it was posted under; if that FAL has lapsed since, the edit is saved
    // and the advertisement stays hidden until the renewal (F8), which is the database's to hold.
    if (prior === null || prior.role !== 'broker') {
      const { rows: [a] } = await tx.query(
        `SELECT account_fal_current(app_account_id()) AS ok,
                (SELECT fal_number FROM accounts WHERE id = app_account_id()) AS n`);
      if (a?.ok !== true) return { refusal: 'fal_licence_required' };
      fal = String(a.n);
    } else {
      fal = prior.fal;
    }
  } else if (role === 'agent') {
    fal = (draft.falLicenseNumber ?? '').trim() || (prior?.fal ?? '');
  }
  return { number, expiry, checkId, fal };
}

async function check(tx: Queryer, draft: PropertyDraft, prior: Prior | null = null): Promise<Checked | { refusal: Refusal }> {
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

  // A place is a city of the catalogue, a region's own entry included (the owner, 22 October 2026: it is
  // the region's seat, as both apps' pickers offer it), and a district of that city. `city_id` and
  // `region_id` are a composite foreign key, so the region is read rather than asked for.
  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1', [draft.cityId]);
    if (!city) return { refusal: 'unknown_city' };
    cityId = draft.cityId; regionId = Number(city.region_id);
  }
  if (draft.districtId !== undefined && draft.districtId !== null) {
    if (cityId === null) return { refusal: 'unknown_city' };
    const { rows: [d] } = await tx.query(
      'SELECT 1 AS ok FROM districts WHERE id = $1 AND city_id = $2', [draft.districtId, cityId]);
    if (!d) return { refusal: 'unknown_city' };
  }

  const licence = await licenceOf(tx, draft, offerGroup, cityId, prior);
  if ('refusal' in licence) return licence;
  // The terms the row will carry, asked as before (a lapsed date, an agent's missing FAL number).
  const lapsed = await licenceRefusal(tx, {
    offerGroup, number: licence.number, expiry: licence.expiry, role: draft.advertiserRole, fal: licence.fal,
  });
  if (lapsed) return { refusal: lapsed };

  // نفاذ. The refusal is `trg_property_nafath`'s (0245) and, for an edit, 0498's; this only gives it a name, and asks
  // the question every guard asks (nafath_stops_me, 0498) so the two cannot disagree about who is asked.
  const { rows: [nafath] } = await tx.query('SELECT nafath_stops_me() AS needed');
  if (nafath?.needed === true) return { refusal: 'nafath_required' };

  // An advertisement that is not `wanted` needs three photographs, and the deferred floor would
  // raise at COMMIT — after the route has answered on its way out. Said here, by name, first.
  // KEPT AND NEW TOGETHER (H4i): a migrated advertisement's three address-only photographs are
  // three photographs, and the deferred floor counts the rows the save leaves, whichever door.
  const photos = photoList(draft);
  if (offerGroup !== 'wanted' && photos.length < PHOTO_FLOOR) {
    return { refusal: 'needs_photos' };
  }
  if (photos.length > 10) return { refusal: 'too_many_photos' };
  if (repeatsAPhoto(photos)) return { refusal: 'duplicate_photo' };

  // THE SPECS GO THROUGH THE READ SIDE'S OWN FILTER, the one the detail page uses to decide
  // which keys a property type and offer group may carry. If the write side had its own idea,
  // an owner could store a key no page would ever show.
  // `wholeIntegers: true` is THIS DOOR'S alone (pwR5-PROPNUM; goods' E6S wired its own two): a fraction in a whole-number question is refused
  // by name (`SpecNotWhole`, which the API answers 400 `spec_not_whole` with the question's key), for the create and the edit alike. NEVER at
  // a reader: the page (`propertyById`) and `queueSpecs` below read a fraction an older writer stored, and a flagged reader would answer that
  // read with the same 400. `spec-whole.test.ts` pins who may pass it.
  const specs = filterSpecs(
    await loadSpecCatalogue(tx), draft.propertyType, offerGroup, draft.specs ?? {}, { wholeIntegers: true });
  return { offerGroup, cityId, regionId, specs, licence };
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
                 rights_notes = $24, specs = $25, ad_licence_check_id = $26::uuid`;

const values = (draft: PropertyDraft, c: Checked): unknown[] => [
  draft.title, draft.description ?? '', draft.propertyType, draft.offerType, c.offerGroup,
  draft.advertiserRole ?? 'owner', draft.contactPhone ?? null, c.cityId, c.regionId,
  draft.districtId ?? null, draft.lat ?? null, draft.lng ?? null, draft.locationUrl ?? '',
  draft.nationalAddress ?? '', draft.area ?? 0, draft.price ?? null,
  draft.priceNegotiable ?? false, c.licence.number, c.licence.expiry,
  c.licence.fal, draft.extraLicenseNumber ?? '', draft.hasDisputes ?? false,
  draft.rightsNotes ?? '', JSON.stringify(c.specs), c.licence.checkId,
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
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  // A QUEUE ONE PUBLISHER CANNOT FILL (the parity sweep of 9 Nov): the app stops a sixth waiting advert on its own
  // side (property_form_page.dart), and a client of the API is not the app. Read from the publisher's own rows, five
  // at most. Two creates racing past the fifth make six — a limit against accident, not a lock — and an EDIT is not
  // counted: it puts back an advert the publisher already had, as the app's `!_isEditing` and listings' cap say.
  // FIRST, before the advert's own checks (G9, 18 Nov 2026): a publisher at the cap is told so, not sent to verify a
  // licence at REGA only to meet the cap after; the app asks in this order too. check() writes nothing, so nothing moves.
  const { rows: [waiting] } = await tx.query(PROPERTY_PENDING_CAP_SQL, [MAX_PENDING_PROPERTIES]);
  if (Number(waiting.n) >= MAX_PENDING_PROPERTIES) return { outcome: 'too_many_pending_properties' };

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
                                 rights_notes, specs, ad_licence_check_id)
         VALUES (app_account_id(), $1, $2, $3, $4, $5, $6, $7::advertiser_role, $8, $9, $10, $11,
                 CASE WHEN $12::float8 IS NULL OR $13::float8 IS NULL THEN NULL
                      ELSE point($13::float8, $12::float8) END,
                 $14, $15, $16, $17, $18, $19, $20::date, $21, $22, $23, $24, $25, $26::uuid)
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

  if (photoList(draft).length > 0) {
    const refusal = await setPhotos(tx, made.id, photoList(draft));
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
 * `trg_properties_publish` resets `status` to pending on any change outside its exemption list;
 * the photographs are not in the row, so the gallery's door does the same when the gallery
 * changes (0347, W-13c). The caller is TOLD the new status — read once both have run.
 *
 * ONLY WHAT IS NOT PUBLISHED IS EDITED (legal issue 6, 7 Dec 2026): a pending or refused advertisement. A published one
 * (`approved`) is refused, `property_published`: its owner deletes it and adds a new one (REGA's Art. 8(9)).
 */
export async function editProperty(
  tx: Queryer, id: string, draft: PropertyDraft,
): Promise<EditOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  // The row as it stands, so the licence check knows what the edit changes (0484). The owner's own, as the UPDATE below.
  if (!new RegExp(UUID_PATTERN).test(id)) return { outcome: 'unknown' };
  const { rows: [was] } = await tx.query(
    `SELECT id, advertiser_role::text AS role, ad_license_number AS number, property_type AS type, city_id,
            ad_licence_check_id AS check_id, to_char(ad_license_expiry, 'YYYY-MM-DD') AS expiry,
            fal_license_number AS fal, specs, deal_status::text AS deal, status::text AS status
       FROM properties WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL`, [id]);
  if (!was) return { outcome: 'unknown' };
  // A CLOSED advertisement is not edited (the owner, 25 Nov 2026, «27-fix it»: «عقاراتي» offers no «تعديل» on it): an edit would send
  // a sold advertisement back to the moderators. The server says so too, not only the button. «تحديث حالة الصفقة» reopens it (G9), after
  // which an edit is as any other. After the owner's own row is found, so a stranger still learns nothing.
  if (was.deal === 'closed') return { outcome: 'property_closed' };
  // A PUBLISHED advertisement is not edited (legal issue 6; the owner, 7 Dec 2026, first-hand: «the add can't be edited after
  // publsihg … editing is not allowed due to regulations», and «but they can delete and make a new one»). REGA's advertising rules,
  // Art. 8(9): nobody, the advertiser or the platform, changes the content of a published advertisement. Published is `approved`,
  // whatever else holds of it — on the board, paused, reserved, its run over, its licence lapsed, hidden for its broker's FAL — the
  // owner's «منشور». Named as an ALLOWLIST of what may still be edited, so a status added later is locked until it is named here:
  // `pending` (waiting for its first review) and `rejected` (refused, or taken down by a moderator, and so off the board). After the
  // owner's own row is found, so a stranger still learns nothing, and before anything is checked, metered or written.
  if (was.status !== 'pending' && was.status !== 'rejected') return { outcome: 'property_published' };
  const prior: Prior = {
    id: String(was.id), role: String(was.role), number: String(was.number ?? ''), type: String(was.type),
    cityId: was.city_id === null ? null : Number(was.city_id),
    checkId: was.check_id === null ? null : String(was.check_id),
    expiry: was.expiry === null ? null : String(was.expiry), fal: String(was.fal ?? ''),
  };
  const checked = await check(tx, draft, prior);
  if ('refusal' in checked) return { outcome: checked.refusal };
  const c: Checked = {
    ...checked,
    specs: keptSpecs(await loadSpecCatalogue(tx), draft.propertyType, checked.offerGroup, was.specs, checked.specs),
  };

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
  // NOT PUBLISHED IN THE MEANTIME (legal issue 6, review): the status read above holds no lock, so a moderator can approve the
  // advertisement between that read and this write. The WHERE asks again, at the write: an UPDATE waits for the approval's row lock
  // and then re-reads the row, so a row approved in between matches nothing, rather than having its content changed after
  // publishing (`trg_properties_publish` would quietly send it back to pending, and the owner's «تم نشر إعلانك» would be false).
  const { rows: [row] } = await tx.query(
    `UPDATE properties SET ${WRITTEN}
      WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL AND status IN ('pending', 'rejected')
      RETURNING id`,
    [id, ...values(draft, c)]);
  if (!row) {
    await tx.query('ROLLBACK TO SAVEPOINT property_edit');
    // Which miss: published in between, or gone (withdrawn in between). The owner's own row either way, so nothing is disclosed.
    const { rows: [now] } = await tx.query(
      `SELECT status::text AS status FROM properties WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL`, [id]);
    return { outcome: now && now.status !== 'pending' && now.status !== 'rejected' ? 'property_published' : 'unknown' };
  }

  const refusal = await setPhotos(tx, id, photoList(draft));
  if (refusal) {
    // Same rule as a create: a refused save leaves nothing changed, rather than an
    // advertisement carrying new words and the old pictures.
    await tx.query('ROLLBACK TO SAVEPOINT property_edit');
    return { outcome: refusal };
  }
  await tx.query('RELEASE SAVEPOINT property_edit');
  // AFTER the gallery, which may send the advertisement back for review itself (0347).
  const { rows: [now] } = await tx.query('SELECT status::text AS status FROM properties WHERE id = $1', [id]);
  return { outcome: 'saved', status: String(now.status) };
}

/** The most answers one advertisement holds: `properties.specs` is CHECKed to 40 keys (0080), as the route bounds it. */
const MAX_SPEC_KEYS = 40;

/**
 * AN EDIT KEEPS WHAT THE CATALOGUE NO LONGER ASKS (19 Nov 2026, batch 3a of pfields/PLAN-property-fields.md).
 *
 * The form asks each type only its own questions and sends only the answers it showed (owner, 19 Nov 2026: «the
 * details we ask should be precisely details that are only related to this type»). So a question taken off a type —
 * «عدد أدوار المبنى» on an apartment — is never sent again, and a key the server no longer declares for the row's
 * type and offer group used to be dropped by `filterSpecs` on the first edit: an answer the owner gave, gone without
 * their doing anything (owner, 17 Sep 2026: erase nothing). Now:
 *
 *   * a stored key that `declaredSpecs` does NOT declare for the edited type and offer group is KEPT as it was —
 *     unpublished and unfilterable, because both read through the same declaration (`filterSpecs`); the same holds
 *     for the rent answers of an advertisement switched to sale, and for an old-app answer the loader kept as is;
 *   * a key it DOES declare follows the form exactly: absent means the owner cleared it or the offer hides it;
 *   * the kept keys fill only the room left under the 40-key cap, in their stored order, so an edit is never
 *     refused by the CHECK for answers the owner cannot see.
 */
export function keptSpecs(
  cat: Catalogue, propertyType: string | null, offerGroup: string | null,
  stored: unknown, written: Record<string, unknown>,
): Record<string, unknown> {
  const declared = declaredSpecs(cat, propertyType, offerGroup);
  if (declared === null || stored === null || typeof stored !== 'object' || Array.isArray(stored)) return written;
  // `written` is what `filterSpecs` kept, so each of its keys is declared, and no kept key can meet one of them.
  const out: Record<string, unknown> = { ...written };
  let room = MAX_SPEC_KEYS - Object.keys(out).length;
  for (const [k, v] of Object.entries(stored as Record<string, unknown>)) {
    if (room <= 0) break;
    if (declared.has(k)) continue;
    out[k] = v;
    room--;
  }
  return out;
}

/**
 * The pictures, through the door: `property_photos_set` (0246) for uploads alone, and
 * `property_photos_put` (0302) when the list keeps a migrated photograph's address. Returns the
 * refusal, or null when they are set.
 */
async function setPhotos(tx: Queryer, id: string, list: DraftPhoto[]): Promise<Refusal | null> {
  const { rows: [set] } = keeps(list)
    ? await tx.query('SELECT outcome, photos FROM property_photos_put($1, $2::jsonb)', [id, putJson(list)])
    : await tx.query('SELECT outcome, photos FROM property_photos_set($1, $2::uuid[])', [id, uploadIdsOf(list)]);
  switch (set?.outcome) {
    case 'set': return null;
    case 'unknown_photo': return 'unknown_photo';
    case 'too_many_photos': return 'too_many_photos';
    // Only `property_photos_put` answers these: a keep this advertisement does not hold as an
    // address-only photograph, an uploaded photograph's address sent as a keep, a repeat.
    case 'photo_gone': return 'photo_gone';
    case 'photo_has_upload': return 'photo_has_upload';
    case 'duplicate_photo': return 'duplicate_photo';
    // The advertisement was read or made by this same transaction, so `unknown` is not
    // reachable through either route — it is handled because the door may answer it, and
    // turning an outcome into a thrown error is how a future caller learns about it the hard
    // way.
    case 'unknown': return 'unknown_photo';
    default: throw new Error(`the property photo door answered '${String(set?.outcome)}'`);
  }
}

// ---------------------------------------------------------------------------------------
// G9–G14 — the advertisement's life after it is published (batch 25)
//
// The shape is the listings one, proven in batches 21–23. What is not shared is the LICENCE:
// an advertisement can be paused freely and can only be switched back ON while its REGA
// licence is live, which is a refusal no marketplace listing has.

export type FlagsOutcome =
  | { outcome: 'saved'; isActive: boolean; dealStatus: string }
  | { outcome: 'unknown' | 'run_ended' | 'fal_hidden' | 'wish_met' | 'chat_only' | LicenceRefusal };

/**
 * 0570 (pathwalk, wanted properties; the owner, 9 Dec 2026: «3-a wanted propterties like wanted goods»): a wanted property its
 * customer agreed through the chat is MET FOR GOOD, as SQL over the property row aliased `a`: a confirmed deal whose own mode is
 * `wanted` (the deal's copy, so a change of the post's type does not free it: the database's lock asks the same,
 * properties_met_wish_stays_closed). goods' wishMetSql (0568), for a property. One probe of property_deals_property_taker's prefix.
 */
export const propertyWishMetSql = (a: string): string =>
  `EXISTS (SELECT 1 FROM property_deals d WHERE d.property_id = ${a}.id AND d.state = 'confirmed' AND d.offer_group = 'wanted')`;

/**
 * G9. Pausing an advertisement, and marking the deal reserved or closed.
 *
 * NOT AN EDIT, and the difference is the whole reason this is its own route: `is_active` and
 * `deal_status` are on `trg_properties_publish`'s exemption list, so changing them does NOT
 * send an approved advertisement back for review. An owner marking a villa reserved must not
 * lose the approval they waited for.
 *
 * REACTIVATION IS THE ONE THAT CAN BE REFUSED. `trg_properties_publish` raises 23514 when
 * `is_active` goes false → true on a licence that has lapsed — the rule that replaced
 * Firebase's `onPropertyReactivated`, where «فور» meant "a second or two later" and the advert
 * was live in between. Here it never goes live at all. Since 0322 it raises for a licence that
 * is incomplete as well, and the answer names the term, as a create's does. The raise aborts
 * the statement, so the call sits inside a SAVEPOINT: without one, the transaction is poisoned
 * and the route cannot answer 422, it can only fail.
 *
 * SWITCHED ON IS NOT ON THE BOARD. An advertisement the migration moved over with an incomplete
 * licence is published, so it is not edited (legal issue 6): its owner deletes it and adds a new
 * one, which reaches the board when a moderator approves it, not before.
 *
 * AND NOT OVER AN ENDED RUN (`run_ended`, rev22's N1 on PILL-SIBLINGS): an approved ad whose run is over is off the
 * board whatever its switch says (`properties_live`), and no sweep turns its switch off, so switching it on answered
 * 200 and changed nothing anyone could see. Read as a listing's run is (`RUN_ENDED_SQL`), in the UPDATE's own WHERE,
 * so it answers before the licence rule's trigger can: an ad whose licence has lapsed AND whose run is over is
 * `run_ended`, which a renewed licence alone would not cure: a published advertisement is not edited (legal issue 6), so its
 * owner deletes it and adds a new one.
 *
 * A WANTED POST (0570, goods' rule of 0568 for a property): it closes ONLY through the chat, when the person who met it says yes,
 * so marking an open one «مغلق» by hand is refused (`chat_only`); «متاح» and «محجوز» stay free. A met one never leaves «مغلق»
 * (`wish_met`, `propertyWishMetSql`; the database's lock refuses it too, and is answered by the same name if it fires first).
 * Pausing and deleting it stay free. Both in the UPDATE's own WHERE.
 */
export async function setPropertyFlags(
  tx: Queryer, id: string, patch: { isActive?: boolean; dealStatus?: string },
): Promise<FlagsOutcome> {
  // 0498: switching an advert back on puts it back before the public, so it asks for Nafath first; switching it off, or
  // marking it reserved or closed, never does. Taken back from closed, the database's guard asks (it knows the old state).
  if (patch.isActive === true) await requireNafath(tx);
  await tx.query('SAVEPOINT property_flags');
  try {
    const { rows: [row] } = await tx.query(
      `UPDATE properties
          SET is_active = coalesce($2, is_active),
              deal_status = coalesce($3::property_deal_status, deal_status)
        WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL
          AND NOT ($2::boolean IS TRUE AND ${RUN_ENDED_SQL})
          AND NOT ($3::property_deal_status IS NOT NULL AND $3::property_deal_status <> 'closed' AND ${propertyWishMetSql('properties')})
          AND NOT ($3::property_deal_status IS NOT NULL AND $3::property_deal_status = 'closed' AND offer_group = 'wanted' AND deal_status <> 'closed')
        RETURNING is_active, deal_status::text AS deal_status`,
      [id, patch.isActive ?? null, patch.dealStatus ?? null]);
    await tx.query('RELEASE SAVEPOINT property_flags');
    if (row) return { outcome: 'saved', isActive: row.is_active === true, dealStatus: String(row.deal_status) };
    if (patch.isActive === true) {
      const { rows: [ended] } = await tx.query(
        `SELECT 1 FROM properties WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL AND ${RUN_ENDED_SQL}`, [id]);
      if (ended) return { outcome: 'run_ended' };
    }
    if (patch.dealStatus !== undefined && patch.dealStatus !== 'closed') {
      const { rows: [met] } = await tx.query(
        `SELECT 1 FROM properties p WHERE p.id = $1 AND p.owner_id = app_account_id() AND p.deleted_at IS NULL AND ${propertyWishMetSql('p')}`, [id]);
      if (met) return { outcome: 'wish_met' };
    }
    if (patch.dealStatus === 'closed') {
      const { rows: [wish] } = await tx.query(
        `SELECT 1 FROM properties p WHERE p.id = $1 AND p.owner_id = app_account_id() AND p.deleted_at IS NULL
            AND p.offer_group = 'wanted' AND p.deal_status <> 'closed'`, [id]);
      if (wish) return { outcome: 'chat_only' };
    }
    return { outcome: 'unknown' };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT property_flags');
    // MATCHED ON THE NAME, not on the sentence. The code alone is every CHECK on the table,
    // so this has to tell one 23514 from another — and the first version did it by testing the
    // trigger's English (`/licence has lapsed/`), which is a denylist over spellings.
    //
    // `properties_licence_current` is not a row in `pg_constraint`: it is the NAME 0250 gives
    // the rule, through `RAISE … USING CONSTRAINT`, so a caller can ask for it instead of
    // reading a message. Reword the refusal and this keeps working; rename the rule and every
    // site that cares reds together. (`mokawlon-a0`, batch 25 — who also measured that the
    // confusion the string guarded against was unreachable, and that the one site protecting
    // the user-visible 422 was pinned only in the suite easiest to skip.)
    const e = err as { code?: string; constraint?: string } | null;
    // 0484: hidden until the broker's FAL is renewed (F5, F8). The renewal brings it back; the switch cannot.
    if (e?.code === '23514' && e?.constraint === 'properties_fal_hidden') return { outcome: 'fal_hidden' };
    // 0570: the database's own lock on a met wanted post (properties_met_wish_stays_closed), should it fire before the WHERE above.
    if (e?.code === '23514' && e?.constraint === 'wish_met') return { outcome: 'wish_met' };
    if (e?.code === '23514' && e?.constraint === 'properties_licence_current') {
      // WHICH TERM, read from the row and asked the way the create asks it (PL3, rev): since 0322
      // the rule refuses an incomplete licence as well as a lapsed one, and each has its own
      // answer. The row is read after the rollback, so it is the row the trigger refused: this
      // UPDATE changes neither the licence nor the offer group.
      const { rows: [r] } = await tx.query(
        `SELECT offer_group, ad_license_number, to_char(ad_license_expiry, 'YYYY-MM-DD') AS expiry,
                advertiser_role::text AS role, fal_license_number
           FROM properties WHERE id = $1 AND owner_id = app_account_id()`, [id]);
      const named = r ? await licenceRefusal(tx, {
        offerGroup: String(r.offer_group), number: String(r.ad_license_number ?? ''),
        expiry: r.expiry === null ? null : String(r.expiry), role: String(r.role),
        fal: String(r.fal_license_number ?? ''),
      }) : null;
      // The rule refused, so one of the three holds of the row it refused. `licence_expired`,
      // the only answer before PL3, is for a row an edit changed in between.
      return { outcome: named ?? 'licence_expired' };
    }
    throw err;
  }
}

/** G10. Off the board for good, and its photographs let go with it (0248). */
export async function withdrawProperty(tx: Queryer, id: string): Promise<'withdrawn' | 'unknown'> {
  const { rows: [r] } = await tx.query('SELECT property_withdraw($1) AS outcome', [id]);
  if (r?.outcome !== 'withdrawn' && r?.outcome !== 'unknown') {
    throw new Error(`property_withdraw answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}

/** One of the caller's own advertisements, in whatever state it is in. */
// ONE RULE, spliced into the card, the owner list and the owner detail (mokawlon-c8, H4e-1): a
// lapsed licence the three disagreed on would be a seller told two different things, and three
// copies drift one edit at a time with no red. Computed in SQL against Riyadh's date — the same
// comparison the board, the reactivation guard and the hourly sweep use.
/**
 * 0484 — the publisher checks, as the owner's list, the edit form and the moderators' queue read them: the ad licence
 * checked at REGA, the broker's FAL current, the owner's نفاذ, and the advert hidden until the FAL is renewed
 * («مخفية حتى تجديد رخصة فال»). `p` is a `properties` row.
 */
export interface LicenceChecks { adLicenceChecked: boolean; falVerified: boolean; nafathVerified: boolean; falHidden: boolean }
const LICENCE_CHECKS_SQL = `p.ad_licence_check_id IS NOT NULL AS ad_licence_checked,
            (p.advertiser_role = 'broker' AND account_fal_current(p.owner_id)) AS fal_verified,
            EXISTS (SELECT 1 FROM accounts n WHERE n.id = p.owner_id AND n.nafath_verified_at IS NOT NULL) AS nafath_verified,
            p.fal_hidden_at IS NOT NULL AS fal_hidden`;
const licenceChecksOf = (r: Record<string, unknown>): { checks: LicenceChecks } => ({ checks: {
  adLicenceChecked: r.ad_licence_checked === true, falVerified: r.fal_verified === true,
  nafathVerified: r.nafath_verified === true, falHidden: r.fal_hidden === true,
} });
const LICENCE_LAPSED_SQL = `(p.offer_group <> 'wanted'
             AND (p.ad_license_expiry IS NULL
                  OR p.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date))`;

export interface MyProperty {
  id: string;
  slug: string;
  title: string;
  propertyType: string;
  offerType: string;
  offerGroup: string;
  price: number | null;
  status: string;
  reviewNote: string;
  dealStatus: string;
  isActive: boolean;
  ownerVisible: boolean;
  adLicenseNumber: string;
  adLicenseExpiry: string | null;
  licenceLapsed: boolean;
  /** 0484: what the publisher checks say of this advert and its owner (see {@link LicenceChecks}). */
  checks: LicenceChecks;
  coverImage: string | null;
  photos: number;
  /** VIEW-COUNTS: the board's counter (`content_view_counts`, G11), 0 when nobody has counted one. */
  views: number;
  postedAt: string;
  expiresAt: string | null;
  /** TAKEDOWN-RO (0384): hidden by a report's takedown — kept in its owner's list, read-only («أُخفي بعد مراجعة بلاغ»). */
  takenDown: boolean;
  /** The person who took a closed ad through a deal, and the chat it was agreed in (0424); null otherwise. See {@link MyPropertyTaker}. */
  taker: MyPropertyTaker | null;
  /** The rating this ad earned its owner (0402/0406: once per property, by the person who took it), live only; null when none, and
   *  on a wanted post (0570), whose one rating its owner WROTE, of the person who met it. */
  rating: MyPropertyRating | null;
}

/**
 * WHO TOOK IT (0424; owner, 12 Nov 2026: «add the name of the one who took it … then to check the messages press here»). Only on an
 * ad that is CLOSED and was closed by a confirmed deal that has not been reopened since: an ad closed by hand from the menu, or
 * reopened and closed by hand after an earlier sale, names nobody. The owner is a party to the deal and to the thread, so both are read
 * under the rows' own policies (`property_deals_party`, `chat_threads`), and nothing is sent that the owner's chat list does not show
 * already: the other party's name (the generic one when their account is gone or has no name) and the thread's id. No account id.
 */
export interface MyPropertyTaker {
  /** The taker's name as the chat list shows it, or {@link NO_NAME}. */
  name: string;
  /** The pair's one conversation, for the app to open. */
  threadId: string;
}

/**
 * THE RATING OF THIS AD (owner, 12 Nov 2026: «show the rating of that property … the client rated you with … based on this
 * property»). A property is rated once, ever (property_reviews_one_per_property, 0406), by the taker of a confirmed deal, so it is
 * shown whatever the ad's deal status is now: a reopened ad keeps the rating it earned. Read under `property_reviews_read` (the
 * owner is its live subject); a taken-down rating is not shown, as the ratings page does not show it. The writer is named as the
 * ratings page names them (ratings.ts), the generic name when the account is gone.
 */
export interface MyPropertyRating {
  /** 1 to 5 in halves. */
  rate: number;
  /** The words, '' when none were written. */
  body: string;
  raterName: string;
  writtenAt: string;
}

/** The `taker` column (a json object, or null) as the wire's {@link MyPropertyTaker}. */
function takerOf(v: unknown): MyPropertyTaker | null {
  const k = v as { threadId?: unknown; name?: unknown } | null | undefined;
  if (!k || typeof k.threadId !== 'string') return null;
  return { name: typeof k.name === 'string' && k.name !== '' ? k.name : NO_NAME, threadId: k.threadId };
}
/** The `rating` column (a json object, or null) as the wire's {@link MyPropertyRating}. */
function ratingOf(v: unknown): MyPropertyRating | null {
  const r = v as { rate?: unknown; body?: unknown; writtenAt?: unknown; raterLive?: unknown; raterName?: unknown } | null | undefined;
  if (!r || r.rate === null || r.rate === undefined) return null;
  return {
    rate: Number(r.rate),
    body: typeof r.body === 'string' ? r.body : '',
    raterName: r.raterLive === true && typeof r.raterName === 'string' && r.raterName !== '' ? r.raterName : NO_NAME,
    writtenAt: new Date(String(r.writtenAt)).toISOString(),
  };
}

/**
 * G12. NOT `properties_live` — the whole point is the rows that are not live: pending,
 * rejected with the moderator's note, paused, reserved, past their run, or lapsed. The base
 * table, under the `properties_own` policy, with an explicit column list because the app role
 * cannot read `legacy_key`, `legacy_contact_phone` or `location_raw` at all (0080) and
 * `SELECT *` would fail.
 *
 * `licenceLapsed` is computed IN SQL against Riyadh's date, the same comparison the board, the
 * reactivation guard and the hourly sweep use. A client deciding this for itself from
 * `adLicenseExpiry` would be a fourth reader of that rule, in another timezone.
 *
 * PAGED (MINE-CURSOR): fifty at most to a page, newest first, and the next page by cursor.ts's keyset cursor on
 * `(posted_at, id)` (afterNewest), minted from the stored key (`sort_key`). Rows past the fiftieth were reachable
 * nowhere, on either front end.
 *
 * TAKEDOWN-RO (0384): one a report's takedown hid stays here, `takenDown`, in its place in the order; one the owner
 * withdrew does not. It is read-only: myProperty and every write door take only a row with no `deleted_at`.
 */
/** «عقاراتي»'s filter chips (owner, 12 Nov 2026, first-hand: «add filters my properties page with closed and opened»): 'closed' is
 *  a deal done (deal_status 'closed': sold or rented, the «المغلقة» chip); 'open' is every other (available or reserved). */
export const MY_PROPERTIES_DEAL = ['closed', 'open'] as const;
export type MyPropertiesDeal = typeof MY_PROPERTIES_DEAL[number];

export async function myProperties(
  tx: Queryer, opts: { cursor?: string | null; limit?: number; deal?: MyPropertiesDeal | null } = {},
): Promise<Page<MyProperty>> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 50);
  const after = afterNewest(opts.cursor, 'G12');
  const { rows } = await tx.query(
    `SELECT p.id, p.slug, p.title, p.property_type, p.offer_type, p.offer_group, p.price,
            p.status::text AS status, p.review_note, p.deal_status::text AS deal_status,
            p.is_active, p.owner_visible, p.ad_license_number, p.posted_at, p.expires_at,
            to_char(p.ad_license_expiry, 'YYYY-MM-DD') AS ad_license_expiry,
            ${LICENCE_LAPSED_SQL} AS licence_lapsed, ${LICENCE_CHECKS_SQL},
            (SELECT i.url FROM property_images i WHERE i.property_id = p.id
              ORDER BY i.ordinal LIMIT 1) AS cover_image,
            (SELECT count(*) FROM property_images i WHERE i.property_id = p.id) AS photos,
            COALESCE((SELECT v.views FROM content_view_counts v WHERE v.target = 'property' AND v.content_id = p.id), 0) AS views,
            p.deleted_at IS NOT NULL AS taken_down,
            -- WHO TOOK IT (0424): the confirmed deal that closed this ad and was never reopened, and the thread that deal is shown in
            -- (chat.ts's dealThreadSql, 0436: the pair's thread about THIS ad). A per-row subquery like the three above, so it runs for the page's rows only, after the owner
            -- index has given them in order (0321's test: a join here made the page a sort). Asked only of a closed ad, through
            -- property_deals_property_taker's leading property_id; LIMIT 1, newest first, in case the invariant 0424's test pins were
            -- ever broken: a wrong name is worse than the newest.
            CASE WHEN p.deal_status = 'closed' THEN
              (SELECT json_build_object('threadId', t.id,
                        'name', nullif(app_trim(CASE WHEN t.party_low = d.taker_id THEN t.name_low ELSE t.name_high END), ''))
                 FROM property_deals d
                 JOIN chat_threads t ON t.id = ${dealThreadSql('LEAST(d.owner_id, d.taker_id)', 'GREATEST(d.owner_id, d.taker_id)', 'property', 'd.property_id')}
                WHERE d.property_id = p.id AND d.state = 'confirmed' AND d.reopened_at IS NULL
                ORDER BY d.answered_at DESC, d.id DESC
                LIMIT 1)
            END AS taker,
            -- THE RATING OF THIS AD: one per property (property_reviews_one_per_property is the lookup), live only, and only one the
            -- owner EARNED (its subject): a wanted post's (0570) is the owner's own rating of the person who met it, which «قيّمك …»
            -- would name its own writer under.
            (SELECT json_build_object('rate', r.rate, 'body', r.body, 'writtenAt', r.written_at,
                      'raterLive', a.id IS NOT NULL AND a.deleted_at IS NULL, 'raterName', nullif(app_trim(a.name), ''))
               FROM property_reviews r
               LEFT JOIN accounts a ON a.id = r.rater_id
              WHERE r.property_id = p.id AND r.subject_id = p.owner_id AND r.deleted_at IS NULL
              LIMIT 1) AS rating,
            p.posted_at::text AS sort_key
       FROM properties p
      WHERE p.owner_id = app_account_id()
        AND (p.deleted_at IS NULL OR my_content_taken_down('property', p.id, p.deleted_at))
        AND ($2::uuid IS NULL OR (p.posted_at, p.id) < ($3::timestamptz, $2::uuid))
        -- The chip, as a filter on the same owner-index read (the owner's own rows are few; no index of its own).
        AND ($4::text IS NULL OR (p.deal_status = 'closed') = ($4::text = 'closed'))
      ORDER BY p.posted_at DESC, p.id DESC
      LIMIT $1`, [limit + 1, after?.id ?? null, after?.key ?? null, opts.deal ?? null]);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const items = page.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    propertyType: String(r.property_type),
    offerType: String(r.offer_type),
    offerGroup: String(r.offer_group),
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    status: String(r.status),
    reviewNote: String(r.review_note ?? ''),
    dealStatus: String(r.deal_status),
    isActive: r.is_active === true,
    ownerVisible: r.owner_visible === true,
    adLicenseNumber: String(r.ad_license_number ?? ''),
    // `to_char` in SQL, never `new Date(...).toISOString()`: a date read back through a JS
    // Date is the SERVER's day, and in Riyadh (+03) that turned 2026-03-01 into 2026-02-28
    // once already (batch 19d).
    adLicenseExpiry: r.ad_license_expiry === null || r.ad_license_expiry === undefined
      ? null : String(r.ad_license_expiry),
    licenceLapsed: r.licence_lapsed === true,
    ...licenceChecksOf(r),
    coverImage: r.cover_image === null || r.cover_image === undefined ? null : String(r.cover_image),
    photos: Number(r.photos),
    views: Number(r.views ?? 0),
    postedAt: new Date(r.posted_at as string).toISOString(),
    expiresAt: r.expires_at === null || r.expires_at === undefined
      ? null : new Date(r.expires_at as string).toISOString(),
    takenDown: r.taken_down === true,
    taker: takerOf(r.taker),
    rating: ratingOf(r.rating),
  }));
  return { items, nextCursor: rows.length > limit && last ? cursorFor(last, 'G12') : null };
}

export interface QueuedProperty {
  id: string;
  slug: string;
  title: string;
  description: string;
  propertyType: string;
  offerType: string;
  offerGroup: string;
  price: number | null;
  area: number;
  /** The four counts as the advertisement will publish them (`publishedCount`, the card's and G5's rule). */
  rooms: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  floors: number | null;
  status: string;
  /** The owner's deal: 'closed' is sold or rented, filed under «المكتملة» (0425) and no longer on the board. */
  dealStatus: string;
  reviewNote: string;
  cityId: number | null;
  districtId: number | null;
  /** The advertisement's pin, as the detail publishes it (pathwalk, 23 Nov 2026): the moderator who approves an advert sees where it is. Null, null when none was placed. */
  lat: number | null;
  lng: number | null;
  /** The number the advertisement publishes for contact (G5 serves it), which the review checks is the advertiser's. */
  contactPhone: string | null;
  /** What the owner disclosed of a dispute over the property, which an approval vouches was read. */
  hasDisputes: boolean;
  rightsNotes: string;
  adLicenseNumber: string;
  adLicenseExpiry: string | null;
  licenceLapsed: boolean;
  /** 0484: what the publisher checks say of this advert and its owner (see {@link LicenceChecks}). */
  checks: LicenceChecks;
  /**
   * EVERYTHING THE SELLER WROTE THAT THE PUBLIC PAGE PUBLISHES IS ON THIS ROW (pwR5-PQ; the owner said yes on 28 Nov 2026), so a
   * moderator reads it before he approves it: the page publishes each of these the moment he does, and the two other doors a
   * moderator could read a waiting advert through (the public page, the owner's own copy) both answer 404 for one that is not live
   * and not his. Until this change the row carried none of them («"the moderator opens the page" is not "the moderator sees it"»,
   * docs/LESSONS.md, the goods queue's B5 and its twin here).
   *
   * `specs` is the page's OWN composition (`filterSpecs`, then `withPublishedCounts`: the offer group reaches the filter, a hotel's
   * rooms come back under `roomsCount`), so every answer the type asks, a written «أخرى: …» and the 18 free-text questions included,
   * is read, and a stale or foreign key is not. UNLIKE the public page it still carries the seven LICENCE NUMBERS
   * (`LICENCE_SPEC_KEYS`): the moderators check them, and the page serves them as badges only.
   */
  specs: Record<string, unknown>;
  nationalAddress: string;
  /** The seller's own maps link, as the page serves it: '' when none. */
  locationUrl: string;
  priceNegotiable: boolean;
  /** The extra licence's number (a tourism permit, وافي): the moderators' only; the page serves its mark. '' when none. */
  extraLicenseNumber: string;
  /** The district as a legacy row wrote it, shown when it is not one of the catalogue's; no door writes it. */
  districtRaw: string | null;
  regionId: number | null;
  /**
   * The publisher holds the platform's own badge («موثق», `accounts.verification_status = 'verified'`: the status a moderator's
   * verdict gives, never «pending»). A mark only, on the MODERATORS' queue row alone: the page a moderator opens from a row for an
   * advert still waiting cannot ask the profile door, which answers a live advert only, so without this the seal the other
   * viewers see was missing exactly where the moderator decides (the owner, 21 Nov 2026: every viewer sees every badge, the review
   * queue too; pathwalk item 50, REVIEW A-50-2). Nothing new is disclosed: the badge is public on a live advert's profile.
   */
  publisherVerified: boolean;
  advertiserRole: string;
  falLicenseNumber: string;
  photos: string[];
  ownerId: string;
  ownerName: string;
  /** S-C3b (0432): the owner's picture, null when none; the queue's avatar opens their profile by ownerId (by-account). */
  ownerImageUrl: string | null;
  postedAt: string;
  updatedAt: string;
}

/** The row every view of the queue reads (propertyQueue, propertyHistory): its columns and joins, before the WHERE. */
const PROPERTY_QUEUE_SELECT = `SELECT p.id, p.slug, p.title, p.description, p.property_type, p.offer_type, p.offer_group, p.price,
            p.area, p.status::text AS status, p.deal_status::text AS deal_status, p.review_note, p.city_id, p.district_id, p.contact_phone,
            -- A point is (lng, lat): location[0] is the longitude.
            (p.location)[1] AS lat, (p.location)[0] AS lng,
            p.has_disputes, p.rights_notes, p.ad_license_number,
            -- What the public page publishes and the row did not carry (pwR5-PQ). Never location_raw: a legacy private column the page never
            -- publishes, which mokawlon_app cannot read (a test holds the grant).
            p.specs, p.national_address, p.location_url, p.price_negotiable, p.extra_license_number, p.district_raw, p.region_id,
            ${publishedCount('rooms')} AS rooms, ${publishedCount('bedrooms')} AS bedrooms,
            ${publishedCount('bathrooms')} AS bathrooms, ${publishedCount('floors')} AS floors,
            p.advertiser_role::text AS advertiser_role, p.fal_license_number,
            p.posted_at, p.updated_at, a.id AS owner_id, a.name AS owner_name, nullif(app_trim(a.image_url), '') AS owner_image,
            a.verification_status = 'verified' AS publisher_verified,
            to_char(p.ad_license_expiry, 'YYYY-MM-DD') AS ad_license_expiry,
            ${LICENCE_LAPSED_SQL} AS licence_lapsed, ${LICENCE_CHECKS_SQL},
            coalesce((SELECT array_agg(i.url ORDER BY i.ordinal)
                        FROM property_images i WHERE i.property_id = p.id), '{}') AS photos
       FROM properties p JOIN accounts a ON a.id = p.owner_id`;
/**
 * The queue's rows, each with its `specs` composed as the PAGE composes them: the same two calls (`property-detail.ts`, `propertyById`),
 * the offer group handed to the filter so a rent-only or wanted-only question survives (the goods lesson Q-F1), and a count the type
 * declares published under the key it declares. The catalogue is the page's own cache, read once per process and already warm from the
 * public page, so a queue read adds no statement per row. NOT the licence strip: a moderator reads the numbers here. NEVER the whole-number
 * flag (`filterSpecs`' fifth argument; only `check()` passes it): a moderator reads a fraction an older writer stored, and a flagged queue would
 * answer that read `400 spec_not_whole` (pwR5-PROPNUM).
 */
const queueSpecs = async (tx: Queryer) => {
  const cat = await loadSpecCatalogue(tx);
  return (r: Record<string, unknown>) => queuedProperty(r, withPublishedCounts(
    filterSpecs(cat, r.property_type === null || r.property_type === undefined ? null : String(r.property_type),
      r.offer_group === null || r.offer_group === undefined ? null : String(r.offer_group), r.specs),
    r, String(r.property_type ?? '')));
};
/** One queue row as the routes answer it, its `specs` already composed ([queueSpecs]). */
const queuedProperty = (r: Record<string, unknown>, specs: Record<string, unknown>): QueuedProperty => ({
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    description: String(r.description ?? ''),
    propertyType: String(r.property_type),
    offerType: String(r.offer_type),
    offerGroup: String(r.offer_group),
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    area: Number(r.area),
    rooms: r.rooms === null || r.rooms === undefined ? null : Number(r.rooms),
    bedrooms: r.bedrooms === null || r.bedrooms === undefined ? null : Number(r.bedrooms),
    bathrooms: r.bathrooms === null || r.bathrooms === undefined ? null : Number(r.bathrooms),
    floors: r.floors === null || r.floors === undefined ? null : Number(r.floors),
    status: String(r.status),
    dealStatus: String(r.deal_status),
    reviewNote: String(r.review_note ?? ''),
    cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
    districtId: r.district_id === null || r.district_id === undefined ? null : Number(r.district_id),
    // Both or neither: a half pin is no pin.
    lat: r.lat === null || r.lat === undefined || r.lng === null || r.lng === undefined ? null : Number(r.lat),
    lng: r.lat === null || r.lat === undefined || r.lng === null || r.lng === undefined ? null : Number(r.lng),
    contactPhone: r.contact_phone === null || r.contact_phone === undefined ? null : String(r.contact_phone),
    hasDisputes: r.has_disputes === true,
    rightsNotes: String(r.rights_notes ?? ''),
    adLicenseNumber: String(r.ad_license_number ?? ''),
    adLicenseExpiry: r.ad_license_expiry === null || r.ad_license_expiry === undefined
      ? null : String(r.ad_license_expiry),
    licenceLapsed: r.licence_lapsed === true,
    ...licenceChecksOf(r),
    specs,
    nationalAddress: String(r.national_address ?? ''),
    locationUrl: String(r.location_url ?? ''),
    priceNegotiable: r.price_negotiable === true,
    extraLicenseNumber: String(r.extra_license_number ?? ''),
    districtRaw: r.district_raw === null || r.district_raw === undefined ? null : String(r.district_raw),
    regionId: r.region_id === null || r.region_id === undefined ? null : Number(r.region_id),
    publisherVerified: r.publisher_verified === true,
    advertiserRole: String(r.advertiser_role),
    falLicenseNumber: String(r.fal_license_number ?? ''),
    photos: (r.photos as string[] | null) ?? [],
    ownerId: String(r.owner_id),
    ownerName: String(r.owner_name ?? ''),
    ownerImageUrl: r.owner_image === null || r.owner_image === undefined ? null : String(r.owner_image),
    postedAt: new Date(r.posted_at as string).toISOString(),
    updatedAt: new Date(r.updated_at as string).toISOString(),
  });

/**
 * G13. What is waiting. Ordered OLDEST FIRST — a queue a moderator works through, not a
 * board: the newest-first ordering every public surface uses would leave the first
 * advertisement somebody posted at the bottom for ever.
 *
 * THE LICENCE COLUMNS ARE IN THE QUEUE because they are what a moderator is checking. This is
 * the REGA review: the advertisement number, whether it is still live, the advertiser's role
 * and their فال number if they are not the owner. A queue that showed the title and the price
 * would be asking a moderator to approve an advertisement without its licence in front of them.
 *
 * WHAT ELSE AN APPROVAL VOUCHES FOR rides on the same row (W-12e): the counts as the card and the detail will publish
 * them, the district, the contact number the detail serves, and what the owner disclosed of a dispute — the website's
 * queue showed each of them on Firebase. No other table: the counts' rule reads `spec_fields`, as the card's does.
 *
 * PENDING ONLY (0327). This order, oldest first and at most fifty rows, is a queue's and no history's:
 * an approved list in it could only ever show the fifty oldest approvals. The history — «المنشورة», «المرفوضة»,
 * «الكل», newest first and paged, as the app's admin screens show it — is `propertyHistory` below (G5, 0379).
 */
export async function propertyQueue(
  tx: Queryer, opts: { limit?: number; filter?: PropertyQueueFilter; sort?: PropertyQueueSort } = {},
): Promise<QueuedProperty[]> {
  return (await queueRows(tx, opts)).items;
}

// ---------------------------------------------------------------------------------------
// The approval queue, narrowed and ordered (owner, 10 Nov 2026: "in the admin app when they approve proprties add. a
// lot of filters ... the newest the oldest and with letters ... like sorting too"). PENDING ONLY, and server-side:
// the queue is capped at fifty rows with no cursor, so a filter applied by the client could only ever look through
// the fifty OLDEST and would report "nothing matches" for a villa waiting at row fifty-one. The history tabs are
// keyset-paged on per-tab indexes built for one order (0379); a sort there is its own batch and the route refuses
// the parameters on them rather than ignore them.
//
// THE PLAN: every filter is an ordinary predicate on the rows the `properties_queue` partial index already narrows
// to `pending`, so the default read (no filter, `oldest`) is the statement it always was — index order, no sort.
// A filtered or re-sorted read walks the same small set and sorts it in memory; there is no index per filter on
// purpose (an index nobody issues is write amplification on every insert). `status = 'pending'` stays a literal:
// under row security an enum's `=` is not leakproof, so only a literal proves the partial index's predicate.
// ---------------------------------------------------------------------------------------
export const PROPERTY_QUEUE_SORTS = [
  'oldest', 'newest', 'titleAsc', 'titleDesc', 'priceAsc', 'priceDesc', 'areaAsc', 'areaDesc', 'ownerAsc',
] as const;
export type PropertyQueueSort = typeof PROPERTY_QUEUE_SORTS[number];

/**
 * Each sort's ORDER BY, written here and never built from a caller's text; every one ends in `id`, the tiebreak.
 *
 * THE ALPHABETICAL SORTS ORDER BY THE SAME FOLD THE SEARCH USES (search-key.ts), in the "C" collation: أ إ آ ا are one
 * letter, ة sorts as ه, ى as ي, Latin case is no rank, and the short-vowel marks are no letter. After that fold the
 * Arabic letters' code points ARE the alphabet's order (ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي), so
 * "C" gives the order a person reads, in every database, with no ICU build to be there: a COLLATE "und-x-icu" that a
 * server without ICU rejects would turn a sort into a 500. Raw, the default collation (and ICU as well) puts «أحمد»
 * before «إبراهيم» (the hamza above before the hamza below, ahead of the second letter); folded, ب comes before ح.
 */
const QUEUE_ORDER: Record<PropertyQueueSort, string> = {
  oldest: 'p.updated_at, p.id',
  newest: 'p.updated_at DESC, p.id DESC',
  titleAsc: `${searchKeySql('p.title')} COLLATE "C", p.id`,
  titleDesc: `${searchKeySql('p.title')} COLLATE "C" DESC, p.id DESC`,
  priceAsc: 'p.price NULLS LAST, p.id',
  priceDesc: 'p.price DESC NULLS LAST, p.id DESC',
  areaAsc: 'p.area, p.id',
  areaDesc: 'p.area DESC, p.id DESC',
  ownerAsc: `${searchKeySql(`coalesce(a.name, '')`)} COLLATE "C", p.id`,
};

/** What a moderator can narrow the pending queue by. Every field optional; the set given is ANDed. */
export interface PropertyQueueFilter {
  /** Letters: matches the title, the owner's name and the two licence numbers, folded (search-key.ts). */
  q?: string;
  propertyType?: string;
  offerType?: string;
  advertiserRole?: string;
  /** A whole province (the pickers' first rung, the board's `region`): every city in it, its seat included. */
  regionId?: number;
  cityId?: number;
  districtId?: number;
  licence?: 'lapsed' | 'valid';
  hasDisputes?: boolean;
  hasPhotos?: boolean;
  priceMin?: number;
  priceMax?: number;
  areaMin?: number;
  areaMax?: number;
  /** Waiting at least this many days / less than this many days, by `updated_at` (when it entered the queue). */
  waitingOverDays?: number;
  waitingUnderDays?: number;
}

/** The most rows the count looks at; past it the answer is "more than this" (`totalCapped`). */
export const QUEUE_COUNT_CAP = 1000;

/** The WHERE of the pending queue under `filter`; every value goes in `params`, none into the text. */
function queueWhere(filter: PropertyQueueFilter, params: unknown[]): string {
  const arg = (v: unknown): string => { params.push(v); return `$${params.length}`; };
  const where = [`p.deleted_at IS NULL`, `p.status = 'pending'`];
  if (filter.q !== undefined) {
    const key = searchKey(filter.q);
    if (key === '') throw new Error('queue_q_empty');
    const pat = arg(likePattern(key));
    where.push(`(${[
      'p.title', 'a.name', `coalesce(p.ad_license_number, '')`, `coalesce(p.fal_license_number, '')`,
    ].map((c) => `${searchKeySql(c)} LIKE ${pat} ESCAPE '\\'`).join(' OR ')})`);
  }
  if (filter.propertyType !== undefined) where.push(`p.property_type = ${arg(filter.propertyType)}`);
  if (filter.offerType !== undefined) where.push(`p.offer_type = ${arg(filter.offerType)}`);
  if (filter.advertiserRole !== undefined) where.push(`p.advertiser_role::text = ${arg(filter.advertiserRole)}`);
  // The region is the property's own column, read from its city when it was written (property-write's place
  // check), so a province is one equality and not a join through the catalogue.
  if (filter.regionId !== undefined) where.push(`p.region_id = ${arg(filter.regionId)}`);
  if (filter.cityId !== undefined) where.push(`p.city_id = ${arg(filter.cityId)}`);
  if (filter.districtId !== undefined) where.push(`p.district_id = ${arg(filter.districtId)}`);
  if (filter.licence === 'lapsed') where.push(LICENCE_LAPSED_SQL);
  if (filter.licence === 'valid') where.push(`NOT ${LICENCE_LAPSED_SQL}`);
  if (filter.hasDisputes !== undefined) where.push(filter.hasDisputes ? 'p.has_disputes' : 'NOT p.has_disputes');
  if (filter.hasPhotos !== undefined) {
    where.push(`${filter.hasPhotos ? '' : 'NOT '}EXISTS (SELECT 1 FROM property_images i WHERE i.property_id = p.id)`);
  }
  if (filter.priceMin !== undefined) where.push(`p.price >= ${arg(filter.priceMin)}`);
  if (filter.priceMax !== undefined) where.push(`p.price <= ${arg(filter.priceMax)}`);
  if (filter.areaMin !== undefined) where.push(`p.area >= ${arg(filter.areaMin)}`);
  if (filter.areaMax !== undefined) where.push(`p.area <= ${arg(filter.areaMax)}`);
  if (filter.waitingOverDays !== undefined) {
    where.push(`p.updated_at <= now() - make_interval(days => ${arg(filter.waitingOverDays)}::int)`);
  }
  if (filter.waitingUnderDays !== undefined) {
    where.push(`p.updated_at > now() - make_interval(days => ${arg(filter.waitingUnderDays)}::int)`);
  }
  return where.join(' AND ');
}

/** The queue's rows under `opts`, and the WHERE and its parameters so a count can ask the same question. */
async function queueRows(
  tx: Queryer, opts: { limit?: number; filter?: PropertyQueueFilter; sort?: PropertyQueueSort },
): Promise<{ items: QueuedProperty[]; where: string; params: unknown[] }> {
  const sort = opts.sort ?? 'oldest';
  if (!Object.hasOwn(QUEUE_ORDER, sort)) throw new Error('queue_sort_unknown');
  const params: unknown[] = [];
  const where = queueWhere(opts.filter ?? {}, params);
  const counted = [...params];
  params.push(Math.min(Math.max(opts.limit ?? 25, 1), 50));
  const { rows } = await tx.query(
    `${PROPERTY_QUEUE_SELECT}
      WHERE ${where}
      ORDER BY ${QUEUE_ORDER[sort]}
      LIMIT $${params.length}`,
    params);
  return { items: rows.map(await queueSpecs(tx)), where, params: counted };
}

/**
 * The pending queue as the route answers it: the rows, how many rows match, and whether that is "more than a
 * thousand". The count runs over a LIMIT, never over the whole set — a number that costs the same at a hundred
 * thousand waiting rows as at a hundred (AGENTS.md: counters are bounded, never counted).
 */
export async function propertyQueuePage(
  tx: Queryer, opts: { limit?: number; filter?: PropertyQueueFilter; sort?: PropertyQueueSort } = {},
): Promise<{ items: QueuedProperty[]; total: number; totalCapped: boolean }> {
  const { items, where, params } = await queueRows(tx, opts);
  const { rows: [c] } = await tx.query(
    `SELECT count(*)::int AS n FROM (SELECT 1 FROM properties p JOIN accounts a ON a.id = p.owner_id
      WHERE ${where} LIMIT ${QUEUE_COUNT_CAP + 1}) c`, params);
  const n = Number(c?.n ?? 0);
  return { items, total: Math.min(n, QUEUE_COUNT_CAP), totalCapped: n > QUEUE_COUNT_CAP };
}

/**
 * G5: propertyQueue's history — «المنشورة», «المرفوضة» or «الكل», newest changed first, keyset-paged (queue-history.ts, 0379) —
 * the same row, so a moderator reads one card in every tab.
 */
export async function propertyHistory(
  tx: Queryer, tab: HistoryTab, opts: { cursor?: string | null; limit?: number } = {},
): Promise<{ items: QueuedProperty[]; nextCursor: string | null }> {
  const page = await historyPage(tx, 'properties', tab, opts);
  if (page.ids.length === 0) return { items: [], nextCursor: page.nextCursor };
  const { rows } = await tx.query(`${PROPERTY_QUEUE_SELECT}
      WHERE p.id = ANY($1::uuid[])`, [page.ids]);
  return { items: inOrder(page.ids, rows).map(await queueSpecs(tx)), nextCursor: page.nextCursor };
}

/**
 * PQ-NIT3 (the PQ delta review's NIT-3, 2 Dec 2026): ONE advertisement as a moderator reads it in every tab, by id, whatever its status — the
 * same row, numbers and all. The review page opened from the queue reads the advertisement again through this, so what it draws after the
 * seller edits a number and the advert is approved again is the number NOW: through the public door, which serves none of them, the page
 * could only put back the row's, which may be the old one. Under the same reading rights as the tabs (an elevated moderator; the route's guard
 * answers 403 before). Null when there is none, or it was deleted.
 */
export async function propertyQueueRow(tx: Queryer, id: string): Promise<QueuedProperty | null> {
  const { rows: [r] } = await tx.query(`${PROPERTY_QUEUE_SELECT}
      WHERE p.id = $1 AND p.deleted_at IS NULL`, [id]);
  return r ? (await queueSpecs(tx))(r) : null;
}

/**
 * G14. The decision, and the owner is told in the same transaction (0249) — including the
 * moderator's note, which is the only place an owner learns why.
 *
 * `runDays` defaults to SIXTY here and ninety on the marketplace. That is not an oversight to
 * be tidied: a property advertisement's run is bounded by the licence behind it.
 */
export async function decideProperty(
  tx: Queryer, id: string, status: 'approved' | 'rejected' | 'pending',
  note?: string | null, runDays = 60, seen?: string,
): Promise<'decided' | 'unknown' | 'state_changed'> {
  // pwR5-Q3a: the press says what the moderator SAW; an item that moved since is refused before the door writes (a caller that says nothing is not asked).
  if (seen !== undefined) {
    const held = await moderationState(tx, 'property', id, seen, { status });
    if (held === 'changed') return 'state_changed';
    if (held === 'same') return 'decided';
  }
  const { rows: [r] } = await tx.query(
    'SELECT property_review($1, $2::moderation_status, $3, $4) AS outcome',
    [id, status, note ?? null, runDays]);
  if (r?.outcome !== 'decided' && r?.outcome !== 'unknown') {
    throw new Error(`property_review answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}

// ---------------------------------------------------------------------------------------
// H4e-1 — the owner's own advertisement, whole, for the edit form.
//
// G8 REPLACES the advertisement and takes its photographs as `uploadIds`, or as the ordered
// `photos` when it keeps a migrated one (H4i); the card in
// `myProperties` has none of the draft's fields and only a count of pictures, and the public
// detail reads `properties_live` — approved only, addresses only. So an edit needs this, the
// same as a listing's (H4a): every field the draft takes, and each photograph's upload beside
// its address. `uploadId` null is a photograph the migration carried over as an address, which
// an edit keeps as `{keep: url}` (H4i, 0302).
//
// The owner's own row in whatever state; anybody else's is null, the same as none. For an
// APPROVED advertisement the WHERE is the only layer saying so — `properties_board` lets the
// app role read every approved row — the shape `myProperties` documents and the test builds.
// ---------------------------------------------------------------------------------------
export interface MyPropertyPhoto { uploadId: string | null; url: string }
export interface MyPropertyDetail {
  id: string; slug: string; status: string; reviewNote: string; dealStatus: string;
  isActive: boolean; ownerVisible: boolean; postedAt: string; expiresAt: string | null;
  licenceLapsed: boolean;
  /** 0484: what the publisher checks say of this advert and its owner (see {@link LicenceChecks}). */
  checks: LicenceChecks;
  title: string; description: string; propertyType: string; offerType: string; offerGroup: string;
  advertiserRole: string; contactPhone: string | null; cityId: number | null; districtId: number | null;
  lat: number | null; lng: number | null; locationUrl: string; nationalAddress: string; area: number;
  price: number | null; priceNegotiable: boolean; adLicenseNumber: string; adLicenseExpiry: string | null;
  falLicenseNumber: string; extraLicenseNumber: string; hasDisputes: boolean; rightsNotes: string;
  specs: Record<string, unknown>; photos: MyPropertyPhoto[];
  /** VIEW-COUNTS: as G12's card. */
  views: number;
}

const orNullP = <T>(v: unknown, f: (x: unknown) => T): T | null => (v === null || v === undefined ? null : f(v));

export async function myProperty(tx: Queryer, id: string): Promise<MyPropertyDetail | null> {
  const { rows: [r] } = await tx.query(
    `SELECT p.id, p.slug, p.status::text AS status, p.review_note, p.deal_status::text AS deal_status,
            p.is_active, p.owner_visible, p.posted_at, p.expires_at,
            ${LICENCE_LAPSED_SQL} AS licence_lapsed, ${LICENCE_CHECKS_SQL},
            p.title, p.description, p.property_type, p.offer_type, p.offer_group,
            p.advertiser_role::text AS advertiser_role, p.contact_phone, p.city_id, p.district_id,
            (p.location)[0] AS lng, (p.location)[1] AS lat,
            p.location_url, p.national_address, p.area, p.price, p.price_negotiable,
            p.ad_license_number, to_char(p.ad_license_expiry, 'YYYY-MM-DD') AS ad_license_expiry,
            p.fal_license_number, p.extra_license_number, p.has_disputes, p.rights_notes, p.specs,
            coalesce((SELECT json_agg(json_build_object('uploadId', i.upload_id, 'url', i.url) ORDER BY i.ordinal)
                        FROM property_images i WHERE i.property_id = p.id), '[]'::json) AS photos,
            COALESCE((SELECT v.views FROM content_view_counts v WHERE v.target = 'property' AND v.content_id = p.id), 0) AS views
       FROM properties p
      WHERE p.id = $1 AND p.owner_id = app_account_id() AND p.deleted_at IS NULL`, [id]);
  if (!r) return null;
  return {
    id: String(r.id), slug: String(r.slug), status: String(r.status), reviewNote: String(r.review_note ?? ''),
    dealStatus: String(r.deal_status), isActive: r.is_active === true, ownerVisible: r.owner_visible === true,
    postedAt: new Date(r.posted_at as string).toISOString(),
    expiresAt: orNullP(r.expires_at, (v) => new Date(v as string).toISOString()),
    licenceLapsed: r.licence_lapsed === true,
    ...licenceChecksOf(r),
    title: String(r.title), description: String(r.description ?? ''), propertyType: String(r.property_type),
    offerType: String(r.offer_type), offerGroup: String(r.offer_group), advertiserRole: String(r.advertiser_role),
    contactPhone: orNullP(r.contact_phone, String), cityId: orNullP(r.city_id, Number), districtId: orNullP(r.district_id, Number),
    lat: orNullP(r.lat, Number), lng: orNullP(r.lng, Number),
    locationUrl: String(r.location_url ?? ''), nationalAddress: String(r.national_address ?? ''),
    area: Number(r.area ?? 0), price: orNullP(r.price, Number), priceNegotiable: r.price_negotiable === true,
    adLicenseNumber: String(r.ad_license_number ?? ''), adLicenseExpiry: orNullP(r.ad_license_expiry, String),
    falLicenseNumber: String(r.fal_license_number ?? ''), extraLicenseNumber: String(r.extra_license_number ?? ''),
    hasDisputes: r.has_disputes === true, rightsNotes: String(r.rights_notes ?? ''),
    specs: (r.specs ?? {}) as Record<string, unknown>,
    photos: (r.photos as { uploadId: string | null; url: string }[])
      .map((p) => ({ uploadId: p.uploadId === null ? null : String(p.uploadId), url: String(p.url) })),
    views: Number(r.views ?? 0),
  };
}
