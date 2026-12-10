// منصة مقاولون — a seller publishes a listing (H4), and sees their own (H9).
//
// The READ side is `listings.ts` and `listing-detail.ts`, and both read `listings_live`.
// This module writes, and it is the first thing in the codebase that does: until now only
// the ETL ever made a `listings` row.
//
// WHAT THIS FILE DOES NOT DECIDE, because the database decides it and a handler cannot get
// it wrong:
//   * the row is born `pending` — `trg_listings_publish` forces it, and rejects an insert
//     that claims to be migrated or already approved;
//   * a seller who is suspended or deleted gets a row born hidden (`trg_set_owner_visible`);
//   * a published listing needs a photograph unless it is `wanted` (the deferred photo
//     floor), which is why the row and its pictures go in ONE transaction;
//   * the category and the offer must agree (0239), the unit must be one the category sells
//     in, and the place must be a city of the catalogue (a region's own entry included: its seat)
//     with its region and district.
//
// What it does decide is what a client may say at all. Two rules are worth naming:
//   * THE OFFER GROUP IS DERIVED, never accepted. `(offer_type, offer_group)` is a composite
//     foreign key, so a client that sends a disagreeing pair earns a 23503 — a 500 dressed
//     as a validation failure. It is read from `listing_offer_types` here instead.
//   * THE SPECS GO THROUGH THE READ SIDE'S OWN FILTER. `filterListingSpecs` is what the
//     detail page uses to decide which keys are legal for a category and group; if the write
//     side had its own idea, a seller could store a key no page would ever show.

import { historyPage, inOrder, type HistoryTab } from './queue-history.ts';
import { CARD_COLUMNS, card, type ListingCard, type Queryer } from './listings.ts';
import { filterListingSpecs, loadFamilies, loadListingCatalogue } from './listing-detail.ts';
import { slugFor } from './auth.ts';
import { moderationState } from './moderation-state.ts';
import { requireNafath } from './nafath.ts';
import { BadCursorError, afterNewest, cursorFor } from './cursor.ts';
import {
  photoList, keeps, uploadIdsOf, putJson, isKeepRefusal, repeatsAPhoto, type DraftPhoto, type KeepRefusal,
} from './photo-list.ts';
export { BadCursorError };

/** A page of the owner's own list: its rows, and the cursor for the next page, null after the last. */
export interface Page<T> { items: T[]; nextCursor: string | null }

/** What a client may send. Anything else is the database's or the trigger's to decide. */
export interface ListingDraft {
  title: string;
  description?: string;
  categoryKey: string;
  offerType: string;
  contactPhone?: string | null;
  condition?: string | null;
  brand?: string;
  model?: string;
  quantity?: number;
  unitKey?: string | null;
  unitRaw?: string | null;
  minOrder?: number;
  /** An edit only (goods PT1c-d): how much of the good had been sold when the form was read (`soldQuantity` of the owner's read).
   *  Sent, the edit is refused `taken_since` if a deal has moved the stock since; left out (an app before PT1c-d), it is not checked. */
  soldQuantity?: number;
  price?: number | null;
  priceUnit?: string | null;
  priceNegotiable?: boolean;
  priceText?: string;
  vatIncluded?: boolean;
  cityId?: number | null;
  districtId?: number | null;
  locationUrl?: string;
  deliveryScope?: string | null;
  specs?: Record<string, unknown>;
  /** Uploads only — every create, and an edit that keeps nothing. Exactly one of this and `photos`. */
  uploadIds?: string[];
  /** One ordered list of uploads and kept addresses (H4i, 0302): an edit keeping a migrated photograph. */
  photos?: DraftPhoto[];
}

export type CreateOutcome =
  | { outcome: 'created'; id: string; slug: string }
  | { outcome: 'unknown_category' | 'unknown_offer' | 'offer_not_for_category' | 'unknown_unit' | 'unknown_city'
      | 'unknown_photo' | 'too_many_photos' | 'needs_a_photo' | 'too_many_pending' | 'price_unit_not_for_offer'
      | 'price_text_disagrees' | KeepRefusal }
  | PriceRefusal;

/**
 * The price units that count time — a hire's: `price_unit`'s «لكل ساعة / يوم / أسبوع / شهر / 6 أشهر / سنة». The six periods a rent is priced by
 * (goods plan §2.2, the owner's D1: every rentable good offers all six), in the order a reader counts them: the same words as the enum's time
 * members. ONE list, for the two rules that read it: a time unit on an offer that is not a hire is refused (`price_unit_not_for_offer`), and a
 * `rent` priced by anything else is refused (`rent_period_required`).
 */
export const TIMED_PRICE_UNITS: readonly string[] = ['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear'];

/**
 * Whether an offer's price may count time: a rent (its group — the four old rents and the new `rent` are all in it), or a wish to rent. An
 * item for sale, or wanted to buy, is not hired by the hour: «٤٥ ريال / ساعة» on a bag of cement was the walk's finding (pathwalk F42, the
 * owner 25 Nov 2026: «30-fix it» — per hour, day, week, month, six months or year only when the listing is for rent). The app's
 * `takesTimedPrice`, the same offer types (nine in the app today; `rent` is the tenth, in the group), and held to the catalogue's own offer
 * table (listing-write.db.test.ts, «THE NINE OFFERS» and the rent describe).
 */
export function takesTimedPrice(offerType: string, offerGroup: string): boolean {
  return offerGroup === 'rent' || offerType === 'wantedRent';
}

/**
 * THE FOUR MODES (goods plan §2.1, the contract of B12a): للبيع, للإيجار, مطلوب للشراء, مطلوب للإيجار. Every other offer the catalogue
 * still names (`clearance`, `exchange`, the four old rents) is a pair the seed marks retired, and the door refuses it as an offer the type
 * is not listed under (`offer_not_for_category`), whatever the flag says: 0574's `listing_mode_problem` answers the same, so the door and
 * the database cannot disagree on a database seeded before the flags.
 */
export const LISTING_MODES: readonly string[] = ['sale', 'rent', 'wantedBuy', 'wantedRent'];

/**
 * What the price and the quantity of a draft may not say, refused by name before the row is written (goods plan §7.2, B1b; §4 of the B12
 * plan). The rules a draft alone decides: the one about a time unit on an offer that is not a hire needs the offer's GROUP (a row of the
 * catalogue), so it is asked in `createListing` and `editListing` (`price_unit_not_for_offer`, beside this). `rent_has_no_quantity` also
 * says WHICH field is the offender: the unit (`unitKey`, a catalogue unit or the seller's own words), or the amount (the available
 * quantity and the lowest order are both «كمية»); each of the others names its own field in the route.
 */
export type PriceRefusal =
  | { outcome: 'rent_period_required' | 'min_order_above_quantity' | 'unit_required' | 'quantity_required'
      | 'wish_has_no_lowest_order' | 'unit_price_required' | 'unit_words_beside_unit' }
  | { outcome: 'rent_has_no_quantity'; field: 'quantity' | 'unitKey' };

/**
 * THE MODE RULES THE DOOR HOLDS (B12a). Pure: it asks the draft, never the database, so a create and an edit cannot disagree about it. In
 * the order 0574's `listing_mode_problem` asks them, with its names, so the door and the database name the same first problem.
 *
 * للإيجار · مطلوب للإيجار (a rental is priced by time and counts nothing — the owner's G9/D2; a wish to rent since B12a):
 *   * `priceUnit` must be one of the six periods (`TIMED_PRICE_UNITS`). None sent, null, `unstated`, `total` or `perUnit` — anything that is
 *     not a period — is `rent_period_required`: kept even when there is no price, because «إيجار يومي · السعر عند الطلب» still says its period.
 *   * no `unitKey` and no `unitRaw` (any string, the empty one included: a rent is counted in nothing, and the unit check below would
 *     otherwise answer an unknown unit) and no quantity or lowest order above 0: `rent_has_no_quantity`, on the field `unitKey` for the unit
 *     words, a catalogue unit or the seller's own, and `quantity` for the amounts.
 *
 * للبيع · مطلوب للشراء (counted, and priced per one of what is counted):
 *   * a unit of the catalogue (`unitKey`; the seller's own words alone are no unit): `unit_required`. WHICH units the type takes is the
 *     door's next question (`unknown_unit`, a retired one included), asked of the database.
 *   * no words of the seller's beside that unit (`unitRaw`, any string, the empty one included): `unit_words_beside_unit`, where the
 *     table's CHECK (listings_check1, 0090: a row holds a unit of the list or the seller's words, never both) answered 500 (goods E18).
 *     `listing_mode_problem` names no such rule: the CHECK refuses the pair for every writer, so it is no mode's.
 *   * a quantity above 0: `quantity_required`.
 *   * a wish to buy has no lowest order: `wish_has_no_lowest_order`.
 *   * a price is per unit (`perUnit`), and no price says no «per» (none, null or `unstated`, the two spellings of 0216):
 *     `unit_price_required`. A time unit on either is the time-unit rule's, asked before this (`price_unit_not_for_offer`).
 *   * a sale's lowest order is not above its quantity: `min_order_above_quantity`, where the 0090 CHECK answered 500 (F10).
 *
 * Any other offer is not a mode, and the door has refused it before this is asked.
 */
export function priceRefusal(draft: ListingDraft): PriceRefusal | null {
  const unit = draft.priceUnit ?? null;
  const quantity = draft.quantity ?? 0;
  const minOrder = draft.minOrder ?? 0;
  if (draft.offerType === 'rent' || draft.offerType === 'wantedRent') {
    if (unit === null || !TIMED_PRICE_UNITS.includes(unit)) return { outcome: 'rent_period_required' };
    if (draft.unitKey !== undefined && draft.unitKey !== null) return { outcome: 'rent_has_no_quantity', field: 'unitKey' };
    if (draft.unitRaw !== undefined && draft.unitRaw !== null) return { outcome: 'rent_has_no_quantity', field: 'unitKey' };
    if (quantity > 0 || minOrder > 0) return { outcome: 'rent_has_no_quantity', field: 'quantity' };
    return null;
  }
  if (draft.offerType !== 'sale' && draft.offerType !== 'wantedBuy') return null;
  if (draft.unitKey === undefined || draft.unitKey === null) return { outcome: 'unit_required' };
  if (draft.unitRaw !== undefined && draft.unitRaw !== null) return { outcome: 'unit_words_beside_unit' };
  if (quantity <= 0) return { outcome: 'quantity_required' };
  if (draft.offerType === 'wantedBuy' && minOrder > 0) return { outcome: 'wish_has_no_lowest_order' };
  const priced = draft.price !== undefined && draft.price !== null;
  if (priced ? unit !== 'perUnit' : unit !== null && unit !== 'unstated') return { outcome: 'unit_price_required' };
  if (draft.offerType === 'sale' && minOrder > quantity) return { outcome: 'min_order_above_quantity' };
  return null;
}

/**
 * THE NUMBER AND THE SELLER'S WORDS CANNOT DISAGREE, asked first (goods E1). `listings_check5` (0090) refuses a row whose `price_text`
 * parses to a number that `price` does not equal to two places, and a client that sent such a pair earned a 23514 that the create loop and
 * the edit's UPDATE do not catch: a 500 and a failure report for a draft the seller can fix. The app's own form can send one (an old listing
 * whose price box the opener emptied, still carrying its old words), so the door asks and answers by name, as it does for the lowest order
 * above the quantity.
 *
 * IT ASKS THE DATABASE'S OWN FUNCTION, never a copy of the parser: `parse_loose_price` folds Arabic-Indic and Persian digits, reads «٫٬» and
 * decides what a comma is, and two copies of it already exist outside the database (the app's `parseLoosePrice` and the migration script's `parsePrice`).
 * The mirror is the CHECK's own sentence, with its two arms: the words must parse (`IS NOT NULL`: words that parse to nothing, «عند
 * الطلب», «0», «1.2.3», disagree with nothing) and the price, rounded to two places as the column rounds it, must be that number, rounded
 * the same. `price` null beside words that parse is a disagreement (`IS DISTINCT FROM`, not `<>`: a null price is the case this exists for).
 * The answer is never NULL, so a NULL cannot pass for «agrees». `price_text` is compared RAW, as the column stores it. Held to the CHECK by a
 * differential grid (listing-price-text.db.test.ts): every pair the table refuses is a pair this answers true for, and the reverse.
 *
 * Empty words (the common path, every new form: it never types them) ask nothing at all, no round trip.
 */
export async function priceTextDisagrees(tx: Queryer, draft: Pick<ListingDraft, 'price' | 'priceText'>): Promise<boolean> {
  if ((draft.priceText ?? '') === '') return false;
  const { rows: [r] } = await tx.query(
    `SELECT parse_loose_price($1::text) IS NOT NULL
        AND round($2::numeric, 2) IS DISTINCT FROM round(parse_loose_price($1::text), 2) AS disagrees`,
    [draft.priceText, draft.price ?? null]);
  return r?.disagrees === true;
}

const SLUG_ATTEMPTS = 3;

/**
 * How many listings one seller may have waiting for review at once (H4a) — the app's own number,
 * `ListingsCubit.maxPendingPerUser`. The app kept it on its side because counting inside
 * `firestore.rules` bills a read per create; here it is one probe of `listings_owner_pending`,
 * and it holds for every client of the API, not only the app.
 *
 * AGAINST CREATING, NOT AGAINST WAITING (H4a-1): an edit that sends an approved listing back to
 * pending is never counted and never refused — a seller correcting an advertisement they already
 * had is not the queue-papering this stops, and it is bounded by what they were already approved
 * for. So the invariant is "ten waiting FROM CREATES", by design.
 */
export const MAX_PENDING = 10;

/**
 * The cap's probe, named so the test can EXPLAIN the statement the create runs and not a copy.
 * H4a called it "ten rows at most"; it was not (mokawlon-c8): a LIMIT bounds the rows RETURNED,
 * and until 0297 no index carried (owner, pending, live), so the probe walked the seller's whole
 * catalogue to find no waiting row — 300 rows examined to answer zero, on every create. Now it
 * is `listings_owner_pending`, an index of exactly those rows, and the LIMIT bounds what is
 * examined too. Measured as the app role, the role that runs it: RLS can make an index the
 * owner's plan uses one the app role's cannot, and it is the app role's plan that is billed.
 */
export const PENDING_CAP_SQL =
  `SELECT count(*)::int AS n FROM (SELECT 1 FROM listings
     WHERE owner_id = app_account_id() AND status = 'pending' AND deleted_at IS NULL
     LIMIT $1) w`;

/**
 * H4. One transaction: the row, then its pictures. The photo floor is a DEFERRED constraint
 * trigger, so it is checked at COMMIT — which is what lets the row be written before the
 * photographs it requires.
 *
 * The address is minted here from the title, the way a registration mints one from the name
 * (`slugFor`), and a taken one is tried again inside a savepoint because the refusal aborts
 * whatever it runs in.
 */
export async function createListing(
  tx: Queryer, draft: ListingDraft, mint: () => string = () => crypto.randomUUID(),
): Promise<CreateOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  // The offer decides its own group: a client that sent both could send a pair the composite
  // foreign key refuses, which is a 500 where a 409 belongs.
  const { rows: [offer] } = await tx.query(
    'SELECT group_key FROM listing_offer_types WHERE key = $1', [draft.offerType]);
  if (!offer) return { outcome: 'unknown_offer' };
  const offerGroup = String(offer.group_key);

  const { rows: [type] } = await tx.query(
    'SELECT 1 AS ok FROM listing_types WHERE key = $1', [draft.categoryKey]);
  if (!type) return { outcome: 'unknown_category' };
  // One of the four modes, and a pair the type is listed under TODAY: 0239 refuses a missing pair and 0574 a retired one (or an offer that
  // is no mode), each in a trigger; asking first turns a 23514 into an answer with a name. An old build's `dailyRent` is refused here (G9).
  if (!LISTING_MODES.includes(draft.offerType)) return { outcome: 'offer_not_for_category' };
  const { rows: [pair] } = await tx.query(
    'SELECT 1 AS ok FROM listing_type_offers WHERE type_key = $1 AND offer_key = $2 AND NOT retired',
    [draft.categoryKey, draft.offerType]);
  if (!pair) return { outcome: 'offer_not_for_category' };

  // WHAT THE PRICE IS PER must be a thing the offer can be priced by: the hour, day, week, month, six months or year only for a hire. A
  // create has no row that could already hold it, so it is refused outright (and since goods B12a the edit asks it the same way).
  if (TIMED_PRICE_UNITS.includes(draft.priceUnit ?? '') && !takesTimedPrice(draft.offerType, offerGroup)) {
    return { outcome: 'price_unit_not_for_offer' };
  }

  // WHAT THE OFFER MAY SAY ABOUT ITS PRICE AND QUANTITY, before the unit is looked up: a unit on a rent is refused as a rent's, not as an unknown one.
  const priced = priceRefusal(draft);
  if (priced) return priced;
  // THE WORDS AND THE NUMBER (E1): `listings_check5`, asked first. A draft with no words asks nothing.
  if (await priceTextDisagrees(tx, draft)) return { outcome: 'price_text_disagrees' };

  // The unit is one the category sells in TODAY (`listing_type_units`, a composite key with the
  // category, and not retired: 0574) — asked by name like the offer above it; NULL is exempt from
  // the key, an empty string is not, and either way the answer is a word, not a 500 (53a fix,
  // mokawlon-c8). A sale and a wish to buy always reach it (`unit_required` before it).
  if (draft.unitKey !== undefined && draft.unitKey !== null) {
    const { rows: [u] } = await tx.query(
      'SELECT 1 AS ok FROM listing_type_units WHERE type_key = $1 AND unit_key = $2 AND NOT retired',
      [draft.categoryKey, draft.unitKey]);
    if (!u) return { outcome: 'unknown_unit' };
  }

  // A place is a city of the catalogue, a region's own entry included (the owner, 22 October 2026: it is
  // the region's seat, as both apps' pickers offer it), and a district of that city. `city_id` and
  // `region_id` are a composite foreign key, so the region is read rather than asked for.
  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1', [draft.cityId]);
    if (!city) return { outcome: 'unknown_city' };
    cityId = draft.cityId; regionId = Number(city.region_id);
  }
  if (draft.districtId !== undefined && draft.districtId !== null) {
    if (cityId === null) return { outcome: 'unknown_city' };
    const { rows: [d] } = await tx.query(
      'SELECT 1 AS ok FROM districts WHERE id = $1 AND city_id = $2', [draft.districtId, cityId]);
    if (!d) return { outcome: 'unknown_city' };
  }

  // A listing that is not `wanted` needs a photograph, and the deferred floor would raise at
  // COMMIT — after the route has answered on its way out. Said here, by name, first.
  if (offerGroup !== 'wanted' && photoList(draft).length === 0) return { outcome: 'needs_a_photo' };
  if (repeatsAPhoto(photoList(draft))) return { outcome: 'duplicate_photo' };

  // A QUEUE ONE SELLER CANNOT PAPER (H4a). The old marketplace has an account that posted one
  // advert 43 times; the app stopped the eleventh waiting listing on its own side, and a client
  // of the API is not the app. Read from the seller's own rows through `listings_owner`, ten at
  // most. Two creates racing past the tenth make eleven — a limit against accident, not a lock —
  // and an EDIT is not counted: it puts back a listing the seller already had.
  const { rows: [waiting] } = await tx.query(PENDING_CAP_SQL, [MAX_PENDING]);
  if (Number(waiting.n) >= MAX_PENDING) return { outcome: 'too_many_pending' };

  // A WRITE DOOR: a fraction in a whole-number question is refused by name (`SpecNotWhole`, thrown before the savepoint and
  // the INSERT, answered 400 `spec_not_whole` by the API's error handler). The readers of this file pass nothing.
  const specs = filterListingSpecs(
    await loadListingCatalogue(tx), await loadFamilies(tx),
    draft.categoryKey, offerGroup, draft.specs ?? {}, { wholeIntegers: true });

  // EVERYTHING FROM HERE IS ONE UNIT. The row goes in before its pictures — it has to, they
  // reference it — so a refusal after the insert would leave a listing with no photographs.
  // Measured rather than reasoned: the first version returned 409 and left the row, and the
  // DEFERRED photo floor then raised at COMMIT, so the caller got a 500 and a listing that
  // half existed. A savepoint means a refused create leaves nothing at all.
  await tx.query('SAVEPOINT listing_write');
  let made: { id: string; slug: string } | null = null;
  for (let attempt = 1; made === null; attempt++) {
    await tx.query('SAVEPOINT listing_address');
    try {
      const slug = slugFor(draft.title, mint());
      const { rows: [row] } = await tx.query(
        `INSERT INTO listings (owner_id, slug, title, description, category_key, offer_type,
                               offer_group, contact_phone, condition, brand, model, quantity,
                               unit_key, unit_raw, min_order, price, price_unit,
                               price_negotiable, price_text, vat_included, city_id, region_id,
                               district_id, location_url, delivery_scope, specs)
         VALUES (app_account_id(), $1, $2, $3, $4, $5, $6, $7, $8::listing_condition, $9, $10,
                 $11, $12, $13, $14, $15, $16::price_unit, $17, $18, $19, $20, $21, $22, $23,
                 $24::delivery_scope, $25)
         RETURNING id, slug`,
        [slug, draft.title, draft.description ?? '', draft.categoryKey, draft.offerType,
         offerGroup, draft.contactPhone ?? null, draft.condition ?? null, draft.brand ?? '',
         draft.model ?? '', draft.quantity ?? 0, draft.unitKey ?? null, draft.unitRaw ?? null,
         draft.minOrder ?? 0, draft.price ?? null, draft.priceUnit ?? null,
         draft.priceNegotiable ?? false, draft.priceText ?? '', draft.vatIncluded ?? false,
         cityId, regionId, draft.districtId ?? null, draft.locationUrl ?? '',
         draft.deliveryScope ?? null, JSON.stringify(specs)]);
      made = { id: String(row.id), slug: String(row.slug) };
      await tx.query('RELEASE SAVEPOINT listing_address');
    } catch (err) {
      await tx.query('ROLLBACK TO SAVEPOINT listing_address');
      const message = err instanceof Error ? err.message : '';
      // A taken address, from this table or from a retired one somebody else holds (0170).
      const taken = /listings_slug_key|legacy_slugs_reserved/.test(message);
      if (attempt >= SLUG_ATTEMPTS || !taken) throw err;
    }
  }

  if (photoList(draft).length > 0) {
    const set = await setPhotos(tx, made.id, photoList(draft));
    switch (set?.outcome) {
      case 'set': break;
      // A new listing holds no photograph to keep, so a keep here is refused by the door by name.
      case 'photo_gone': case 'photo_has_upload': case 'duplicate_photo':
        await tx.query('ROLLBACK TO SAVEPOINT listing_write');
        return { outcome: set.outcome };
      // The listing was made a moment ago by this same transaction, so `unknown` here is not
      // reachable through the route — it is kept because the door may answer it, and turning
      // an outcome into a thrown error is how a future caller learns about it the hard way.
      case 'unknown_photo': case 'too_many_photos': case 'unknown':
        await tx.query('ROLLBACK TO SAVEPOINT listing_write');
        return { outcome: 'unknown_photo' };
      default: throw new Error(`listing_photos_set answered '${String(set?.outcome)}'`);
    }
  }
  await tx.query('RELEASE SAVEPOINT listing_write');
  return { outcome: 'created', ...made };
}

export type EditOutcome =
  | { outcome: 'saved'; status: string }
  | { outcome: 'unknown' | 'unknown_category' | 'unknown_offer' | 'offer_not_for_category'
      | 'unknown_unit' | 'unknown_city' | 'unknown_photo' | 'needs_a_photo' | 'price_unit_not_for_offer' | 'price_text_disagrees'
      | 'taken_since' | 'wish_met' | KeepRefusal }
  | PriceRefusal;

/**
 * H5. An edit sends the listing as it now stands — every field, and the photographs as a
 * list — so this REPLACES rather than patches: a client that omits a field means to clear it,
 * and a partial update would make "I removed the brand" indistinguishable from "I did not
 * mention the brand".
 *
 * AN EDIT SENDS IT BACK FOR REVIEW, and that is the database's doing, not this function's:
 * `trg_listings_publish` resets `status` to pending on any change outside its exemption list,
 * and clears the moderator's note with it; the photographs are not in the row, so the gallery's
 * door does the same when the gallery changes (0347, W-13c). The caller is TOLD the new status —
 * read once both have run, since the gallery's is the later — rather than left to assume the
 * listing is still on the board, which is the one thing a seller editing an approved listing
 * needs to know.
 */
export async function editListing(
  tx: Queryer, id: string, draft: ListingDraft,
): Promise<EditOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  // The same catalogue questions as a create, in the same order and with the same answers.
  const { rows: [offer] } = await tx.query(
    'SELECT group_key FROM listing_offer_types WHERE key = $1', [draft.offerType]);
  if (!offer) return { outcome: 'unknown_offer' };
  const offerGroup = String(offer.group_key);
  const { rows: [type] } = await tx.query(
    'SELECT 1 AS ok FROM listing_types WHERE key = $1', [draft.categoryKey]);
  if (!type) return { outcome: 'unknown_category' };
  if (!LISTING_MODES.includes(draft.offerType)) return { outcome: 'offer_not_for_category' };
  const { rows: [pair] } = await tx.query(
    'SELECT 1 AS ok FROM listing_type_offers WHERE type_key = $1 AND offer_key = $2 AND NOT retired',
    [draft.categoryKey, draft.offerType]);
  if (!pair) return { outcome: 'offer_not_for_category' };

  // WHAT THE PRICE IS PER, asked as a create asks it. Until B12a an edit spared a row that ALREADY held a time unit on the same offer
  // that takes none (a migrated «للبيع» advert that read «يومي» out of its free text), as «an edit keeps its saved choice» had it. The
  // contract ends that (plan D2, D3: every edit is in a mode, a migrated good's included; the app's form sends a sale «per unit» and
  // never a period), so the row is no longer read for it, and the edit answers what a create answers.
  if (TIMED_PRICE_UNITS.includes(draft.priceUnit ?? '') && !takesTimedPrice(draft.offerType, offerGroup)) {
    return { outcome: 'price_unit_not_for_offer' };
  }

  // WHAT THE OFFER MAY SAY ABOUT ITS PRICE AND QUANTITY, before the unit is looked up: a unit on a rent is refused as a rent's, not as an unknown one.
  const priced = priceRefusal(draft);
  if (priced) return priced;
  // THE WORDS AND THE NUMBER (E1): `listings_check5`, asked first. A draft with no words asks nothing.
  if (await priceTextDisagrees(tx, draft)) return { outcome: 'price_text_disagrees' };

  // The unit is one the category sells in TODAY (`listing_type_units`, a composite key with the
  // category, and not retired: 0574) — asked by name like the offer above it; NULL is exempt from
  // the key, an empty string is not, and either way the answer is a word, not a 500 (53a fix,
  // mokawlon-c8). A sale and a wish to buy always reach it (`unit_required` before it).
  if (draft.unitKey !== undefined && draft.unitKey !== null) {
    const { rows: [u] } = await tx.query(
      'SELECT 1 AS ok FROM listing_type_units WHERE type_key = $1 AND unit_key = $2 AND NOT retired',
      [draft.categoryKey, draft.unitKey]);
    if (!u) return { outcome: 'unknown_unit' };
  }

  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1', [draft.cityId]);
    if (!city) return { outcome: 'unknown_city' };
    cityId = draft.cityId; regionId = Number(city.region_id);
  }
  if (draft.districtId !== undefined && draft.districtId !== null) {
    if (cityId === null) return { outcome: 'unknown_city' };
    const { rows: [d] } = await tx.query(
      'SELECT 1 AS ok FROM districts WHERE id = $1 AND city_id = $2', [draft.districtId, cityId]);
    if (!d) return { outcome: 'unknown_city' };
  }
  if (offerGroup !== 'wanted' && photoList(draft).length === 0) return { outcome: 'needs_a_photo' };
  if (repeatsAPhoto(photoList(draft))) return { outcome: 'duplicate_photo' };

  // A WRITE DOOR, as in `createListing`: refused by name before the savepoint and the UPDATE.
  const specs = filterListingSpecs(
    await loadListingCatalogue(tx), await loadFamilies(tx),
    draft.categoryKey, offerGroup, draft.specs ?? {}, { wholeIntegers: true });

  await tx.query('SAVEPOINT listing_edit');
  // THE WHERE CARRIES THE OWNER AS WELL AS THE POLICY, and the reason is dated rather than
  // general. `listings_own` refuses another account's row today, so removing this clause
  // changes nothing and a mutant of it survives — I disclosed that. What makes it two
  // defences rather than one is that the POLICY IS THE LAYER THAT GROWS: `listings_board`
  // already carries three arms and `accounts_read` seven, and H10/H11 will add a MODERATOR
  // arm to exactly this table. The day that lands on `listings_own`, this clause is what
  // stops an elevated moderator's session using the SELLER's door to edit somebody else's
  // row (`mokawlon-a0`, batch 22). Do not simplify it away.
  //
  // A withdrawn listing is not editable either — it has let its pictures go.
  const { rows: [row] } = await tx.query(
    `UPDATE listings SET title = $2, description = $3, category_key = $4, offer_type = $5,
            offer_group = $6, contact_phone = $7, condition = $8::listing_condition, brand = $9,
            model = $10, quantity = $11, unit_key = $12, unit_raw = $13, min_order = $14,
            price = $15, price_unit = $16::price_unit, price_negotiable = $17, price_text = $18,
            vat_included = $19, city_id = $20, region_id = $21, district_id = $22,
            location_url = $23, delivery_scope = $24::delivery_scope, specs = $25
      WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL
        AND ($26::numeric IS NULL OR sold_quantity = $26::numeric)
        AND NOT ${wishMetSql('listings')}
      RETURNING id`,
    [id, draft.title, draft.description ?? '', draft.categoryKey, draft.offerType, offerGroup,
     draft.contactPhone ?? null, draft.condition ?? null, draft.brand ?? '', draft.model ?? '',
     draft.quantity ?? 0, draft.unitKey ?? null, draft.unitRaw ?? null, draft.minOrder ?? 0,
     draft.price ?? null, draft.priceUnit ?? null, draft.priceNegotiable ?? false,
     draft.priceText ?? '', draft.vatIncluded ?? false, cityId, regionId,
     draft.districtId ?? null, draft.locationUrl ?? '', draft.deliveryScope ?? null,
     JSON.stringify(specs), draft.soldQuantity ?? null]);
  if (!row) {
    await tx.query('ROLLBACK TO SAVEPOINT listing_edit');
    // 0568 (goods B10, the wanted half): a wanted post its customer agreed through the chat is met for good; an edit would send a
    // closed post back for review, so it is refused by name, as «عروضي» offers it none.
    const { rows: [met] } = await tx.query(
      `SELECT 1 FROM listings l WHERE l.id = $1 AND l.owner_id = app_account_id() AND l.deleted_at IS NULL AND ${wishMetSql('l')}`, [id]);
    if (met) return { outcome: 'wish_met' };
    // goods PT1c-d (partial plan §2.7): the form read the good when `soldQuantity` had been sold, and a deal has taken some since
    // (the answer door moves sold_quantity under the row's lock, and the WHERE above is read under the same lock). The seller's
    // quantity was typed against a stock that is gone: nothing is written, and they are told to look again.
    if (draft.soldQuantity !== undefined && draft.soldQuantity !== null) {
      const { rows: [moved] } = await tx.query(
        'SELECT 1 FROM listings WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL', [id]);
      if (moved) return { outcome: 'taken_since' };
    }
    return { outcome: 'unknown' };
  }

  const set = await setPhotos(tx, id, photoList(draft));
  if (set?.outcome !== 'set') {
    // Same rule as a create: a refused save leaves nothing changed, rather than a listing
    // carrying new words and the old pictures. A keep's refusal keeps its name (H4i): the
    // seller is told to reopen the form, which the generic photograph line would not say.
    await tx.query('ROLLBACK TO SAVEPOINT listing_edit');
    return { outcome: isKeepRefusal(set?.outcome) ? set.outcome : 'unknown_photo' };
  }
  await tx.query('RELEASE SAVEPOINT listing_edit');
  // AFTER the gallery: a changed photograph sends an approved listing back as a changed word does,
  // and the row's own UPDATE above ran before it (0347).
  const { rows: [now] } = await tx.query('SELECT status::text AS status FROM listings WHERE id = $1', [id]);
  return { outcome: 'saved', status: String(now.status) };
}

export type AvailabilityOutcome = { outcome: 'saved'; isActive: boolean; dealStatus: string }
  | { outcome: 'unknown' | 'run_ended' | 'restate_quantity' | 'wish_met' | 'chat_only' };

/**
 * An approved listing whose run is over: `retire_expired_listings`' own predicate, so the door refuses exactly what the
 * sweep switches off. Shared with the property's flags (`property-write.ts`), whose run is read the same way, and the
 * sponsored announcement's switch (`setAdActive`), whose sweep, `retire_expired_ads` (0349), asks the same three.
 * Held to both sweeps and to `properties_live` by value, over a grid of states (run-ended-pin.db.test.ts).
 */
export const RUN_ENDED_SQL = `status = 'approved' AND expires_at IS NOT NULL AND expires_at <= now()`;

/**
 * goods PT1c-d (partial plan §2.6): a good taken in parts whose stock DEALS sold out must say what it has now before it goes back on
 * sale, as SQL over the listing row aliased `a`. While ALL hold:
 *   - it is «تم البيع» (`deal_status = 'sold'`);
 *   - it is taken in parts (listing_takes_in_part, 0556: a sale with a stated quantity and a unit);
 *   - a confirmed deal of this round sold the rest (`left_after = 0`, 0555; not reopened, 0447), a whole take included: at the
 *     close the answer door counts what it sold (`sold_quantity`) and leaves `quantity` as it was, so the quantity no longer says
 *     what is for sale. A sale marked by hand has no such deal, and its quantity is still the seller's own word: no refusal;
 *   - no approval since that deal (`reviewed_at` before it was answered; an edit waiting for review has none).
 * One definition: setAvailability's refusal (`restate_quantity`), the seller's own list and their detail read (`mustRestate`) read it.
 */
export const mustRestateSql = (a: string): string =>
  `(${a}.deal_status = 'sold'
    AND listing_takes_in_part(${a}.offer_group, ${a}.quantity, ${a}.unit_key, ${a}.unit_raw)
    AND EXISTS (SELECT 1 FROM listing_deals d
                 WHERE d.listing_id = ${a}.id AND d.state = 'confirmed' AND d.reopened_at IS NULL AND d.left_after = 0
                   AND coalesce(${a}.reviewed_at, '-infinity'::timestamptz) < d.answered_at))`;

/**
 * 0568 (goods B10, the wanted half): a wanted post its customer agreed through the chat is MET FOR GOOD, as SQL over the listing row
 * aliased `a`: a confirmed deal whose own mode is `wanted` (the deal's copy, 0561, so an edit of the post's type does not free it:
 * the database's lock asks the same, listings_met_wish_stays_closed). The lock refuses taking it out of «تم البيع» from any writer;
 * the doors here answer by name first (`wish_met`): setAvailability's, and editListing's, whose edit would send a closed post back
 * for review. Pausing and deleting it stay free. One probe of listing_deals_listing_taker's prefix.
 */
export const wishMetSql = (a: string): string =>
  `EXISTS (SELECT 1 FROM listing_deals d WHERE d.listing_id = ${a}.id AND d.state = 'confirmed' AND d.offer_group = 'wanted')`;

/**
 * H6. Pausing a listing, and marking it reserved or sold.
 *
 * NOT AN EDIT, and the difference is the whole reason this is its own route: `is_active` and
 * `deal_status` are on `trg_listings_publish`'s exemption list, so changing them does NOT
 * send an approved listing back for review. A seller marking something sold must not lose
 * their approval for it.
 *
 * SWITCHING ON AN ENDED RUN IS REFUSED (`run_ended`, rev22's N1 on PILL-SIBLINGS). It answered 200, and the worker's
 * sweep switched the listing off again within the interval: a dead action, guarded only by each front end hiding its
 * switch on the device's clock. Switching off and the deal status stay free. The refusal is in the UPDATE's own
 * WHERE, so nothing is written; which of the two a row-less answer was is asked of the same row after it.
 *
 * TAKING A GOOD OUT OF «تم البيع» THAT DEALS SOLD OUT IS REFUSED (`restate_quantity`, goods PT1c-d) while `mustRestateSql`
 * holds: to «متاح» or to «محجوز» (both live). The way back is «تعديل» with the quantity it has now, and its approval. In the
 * same WHERE, under the same row lock as the answer door's close.
 *
 * A WANTED POST (0568, goods B10, the wanted half; the owner, 9 Dec 2026: «1-a»): it closes ONLY through the chat, when the supplier
 * who met it says yes, so marking an open one «تم البيع» by hand is refused (`chat_only`); «مفتوح» and «قيد الاتفاق» stay free. A
 * met one never leaves «تم البيع» (`wish_met`, `wishMetSql`; the database's lock refuses it too). Both in the same WHERE.
 */
export async function setAvailability(
  tx: Queryer, id: string, patch: { isActive?: boolean; dealStatus?: string },
): Promise<AvailabilityOutcome> {
  // 0498: switching a good back on puts it back before the public, so it asks for Nafath first; switching it off, or
  // marking it reserved or sold, never does. Taken back from sold, the database's guard asks (it knows the old state).
  if (patch.isActive === true) await requireNafath(tx);
  const { rows: [row] } = await tx.query(
    `UPDATE listings
        SET is_active = coalesce($2, is_active),
            deal_status = coalesce($3::listing_deal_status, deal_status)
      WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL
        AND NOT ($2::boolean IS TRUE AND ${RUN_ENDED_SQL})
        AND NOT ($3::listing_deal_status IS NOT NULL AND $3::listing_deal_status <> 'sold' AND ${mustRestateSql('listings')})
        AND NOT ($3::listing_deal_status IS NOT NULL AND $3::listing_deal_status <> 'sold' AND ${wishMetSql('listings')})
        AND NOT ($3::listing_deal_status IS NOT NULL AND $3::listing_deal_status = 'sold' AND offer_group = 'wanted' AND deal_status <> 'sold')
      RETURNING is_active, deal_status::text AS deal_status`,
    [id, patch.isActive ?? null, patch.dealStatus ?? null]);
  if (row) return { outcome: 'saved', isActive: row.is_active === true, dealStatus: String(row.deal_status) };
  if (patch.isActive === true) {
    const { rows: [ended] } = await tx.query(
      `SELECT 1 FROM listings WHERE id = $1 AND owner_id = app_account_id() AND deleted_at IS NULL AND ${RUN_ENDED_SQL}`, [id]);
    if (ended) return { outcome: 'run_ended' };
  }
  if (patch.dealStatus !== undefined && patch.dealStatus !== 'sold') {
    const { rows: [held] } = await tx.query(
      `SELECT 1 FROM listings l WHERE l.id = $1 AND l.owner_id = app_account_id() AND l.deleted_at IS NULL AND ${mustRestateSql('l')}`, [id]);
    if (held) return { outcome: 'restate_quantity' };
    const { rows: [met] } = await tx.query(
      `SELECT 1 FROM listings l WHERE l.id = $1 AND l.owner_id = app_account_id() AND l.deleted_at IS NULL AND ${wishMetSql('l')}`, [id]);
    if (met) return { outcome: 'wish_met' };
  }
  if (patch.dealStatus === 'sold') {
    const { rows: [wish] } = await tx.query(
      `SELECT 1 FROM listings l WHERE l.id = $1 AND l.owner_id = app_account_id() AND l.deleted_at IS NULL
          AND l.offer_group = 'wanted' AND l.deal_status <> 'sold'`, [id]);
    if (wish) return { outcome: 'chat_only' };
  }
  return { outcome: 'unknown' };
}

/** H7. Off the marketplace for good, and its photographs let go with it (0241). */
export async function withdrawListing(tx: Queryer, id: string): Promise<'withdrawn' | 'unknown'> {
  const { rows: [r] } = await tx.query('SELECT listing_withdraw($1) AS outcome', [id]);
  if (r?.outcome !== 'withdrawn' && r?.outcome !== 'unknown') {
    throw new Error(`listing_withdraw answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}

/**
 * One of the caller's own listings, in whatever state it is in. H9's row: the board's card (`ListingCard`, the ONE definition of what a card carries: goods B3a) and what only the owner reads. Before B3a the
 * row carried 22 columns and none of the card's quantity, condition, make, lowest order, delivery or city, so the seller's own card in «عروضي»
 * drew none of them while the board's card of the same good drew all. The keys both carry keep this interface's narrower types.
 */
export interface MyListing extends ListingCard {
  id: string;
  slug: string;
  title: string;
  categoryKey: string;
  offerType: string;
  offerGroup: string;
  price: number | null;
  priceText: string;
  /**
   * What the price is per and what the item is counted in, as the board's card carries them (`priceUnit`, `unitKey`, `unitRaw`; null where the
   * seller said none). The seller's own card says «2,990 ريال / طن» from these: without them «عروضي في السوق» read «2,990 ريال» for a price
   * per tonne (pathwalk item 29, the review of pwK).
   */
  priceUnit: string | null;
  unitKey: string | null;
  unitRaw: string | null;
  status: string;
  reviewNote: string;
  dealStatus: string;
  isActive: boolean;
  ownerVisible: boolean;
  coverImage: string | null;
  photos: number;
  /** VIEW-COUNTS: the board's counter (`content_view_counts`, H8), 0 when nobody has counted one. */
  views: number;
  postedAt: string;
  expiresAt: string | null;
  /** TAKEDOWN-RO (0384): hidden by a report's takedown — kept in its owner's list, read-only («أُخفي بعد مراجعة بلاغ»). */
  takenDown: boolean;
  /** goods PT1c-d: how much of it deals have sold this round (0553's `sold_quantity`; 0 again once it leaves «تم البيع»). */
  soldQuantity: number;
  /** goods PT1c-d: it is taken in parts (listing_takes_in_part, 0556: a sale with a stated quantity and a unit). */
  takesInPart: boolean;
  /** goods PT1c-d: deals sold it out, and it goes back on sale only through «تعديل» with what it has now (mustRestateSql). */
  mustRestate: boolean;
}

/**
 * H9. NOT `listings_live` — the whole point is the rows that are not live: pending, rejected
 * with the moderator's note, paused, sold, or past their run. The base table, under the
 * `listings_own` policy, with an explicit column list because the app role cannot read
 * `legacy_slug`, `legacy_key`, `legacy_contact_phone` or `location_raw` at all (0090) and
 * `SELECT *` would fail.
 *
 * PAGED (MINE-CURSOR): fifty at most to a page, newest first, and the next page by cursor.ts's keyset cursor on
 * `(posted_at, id)` (afterNewest), minted from the stored key (`sort_key`). Rows past the fiftieth were reachable
 * nowhere, on either front end.
 *
 * TAKEDOWN-RO (0384): one a report's takedown hid stays here, `takenDown`, in its place in the order; one the owner
 * withdrew does not. It is read-only: myListing and every write door take only a row with no `deleted_at`.
 */
export async function myListings(
  tx: Queryer, opts: { cursor?: string | null; limit?: number } = {},
): Promise<Page<MyListing>> {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 50);
  const after = afterNewest(opts.cursor, 'H9');
  const { rows } = await tx.query(
    // The board's card columns (CARD_COLUMNS: the cover image among them) and the owner's. Same index (`listings_owner`), no new subquery.
    `SELECT ${CARD_COLUMNS},
            l.status::text AS status, l.review_note,
            l.is_active, l.owner_visible, l.expires_at,
            (SELECT count(*) FROM listing_images i WHERE i.listing_id = l.id) AS photos,
            COALESCE((SELECT v.views FROM content_view_counts v WHERE v.target = 'listing' AND v.content_id = l.id), 0) AS views,
            l.deleted_at IS NOT NULL AS taken_down,
            l.sold_quantity, listing_takes_in_part(l.offer_group, l.quantity, l.unit_key, l.unit_raw) AS takes_in_part,
            ${mustRestateSql('l')} AS must_restate,
            l.posted_at::text AS sort_key
       FROM listings l
      WHERE l.owner_id = app_account_id()
        AND (l.deleted_at IS NULL OR my_content_taken_down('good', l.id, l.deleted_at))
        AND ($2::uuid IS NULL OR (l.posted_at, l.id) < ($3::timestamptz, $2::uuid))
      ORDER BY l.posted_at DESC, l.id DESC
      LIMIT $1`, [limit + 1, after?.id ?? null, after?.key ?? null]);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  // The card first, then the owner's row over it: every key H9 carried before B3a keeps the value it had.
  const items = page.map((r) => ({
    ...card(r),
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    categoryKey: String(r.category_key),
    offerType: String(r.offer_type),
    offerGroup: String(r.offer_group),
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    priceText: String(r.price_text ?? ''),
    priceUnit: r.price_unit === null || r.price_unit === undefined ? null : String(r.price_unit),
    unitKey: r.unit_key === null || r.unit_key === undefined ? null : String(r.unit_key),
    unitRaw: r.unit_raw === null || r.unit_raw === undefined ? null : String(r.unit_raw),
    status: String(r.status),
    reviewNote: String(r.review_note ?? ''),
    dealStatus: String(r.deal_status),
    isActive: r.is_active === true,
    ownerVisible: r.owner_visible === true,
    coverImage: r.cover_image === null || r.cover_image === undefined ? null : String(r.cover_image),
    photos: Number(r.photos),
    views: Number(r.views ?? 0),
    postedAt: new Date(r.posted_at as string).toISOString(),
    expiresAt: r.expires_at === null || r.expires_at === undefined
      ? null : new Date(r.expires_at as string).toISOString(),
    takenDown: r.taken_down === true,
    soldQuantity: Number(r.sold_quantity ?? 0),
    takesInPart: r.takes_in_part === true,
    mustRestate: r.must_restate === true,
  }));
  return { items, nextCursor: rows.length > limit && last ? cursorFor(last, 'H9') : null };
}

/** One photograph of the seller's own listing, and the upload it came from — null for one the
 *  migration carried over as an address, which an edit keeps as `{keep: url}` (H4i, 0302). */
export interface MyListingPhoto { uploadId: string | null; url: string }

/** H9's one row, whole (H4a): every field the draft takes, in the draft's own names. */
export interface MyListingDetail {
  id: string; slug: string; status: string; reviewNote: string; dealStatus: string;
  isActive: boolean; ownerVisible: boolean; postedAt: string; expiresAt: string | null;
  title: string; description: string; categoryKey: string; offerType: string; offerGroup: string;
  contactPhone: string | null; condition: string | null; brand: string; model: string;
  quantity: number; minOrder: number; unitKey: string | null; unitRaw: string | null;
  price: number | null; priceUnit: string | null; priceNegotiable: boolean; vatIncluded: boolean;
  priceText: string; cityId: number | null; districtId: number | null; locationUrl: string;
  deliveryScope: string | null; specs: Record<string, unknown>; photos: MyListingPhoto[];
  /** VIEW-COUNTS: as H9's card. */
  views: number;
  /** goods PT1c-d: how much of it deals have sold this round, which the edit sends back (`soldQuantity`) so a take made while the
   *  form was open is not overwritten (`taken_since`). */
  soldQuantity: number;
  /** goods PT2c: deals sold it out (mustRestateSql, the list's own): the edit form opens its quantity empty, and the seller's pill
   *  says «بيعت الكمية كلها», from this read whatever door opened the good. */
  mustRestate: boolean;
}

const orNull = <T>(v: unknown, f: (x: unknown) => T): T | null => (v === null || v === undefined ? null : f(v));

/**
 * The seller's own listing, whole (H4a) — what the edit form needs to put it back exactly as it
 * is, since H5 REPLACES the listing and takes its photographs as `uploadIds`. H9 is cards; the
 * public detail reads `listings_live`, which is approved only, and has addresses, not uploads.
 *
 * The seller's own row in whatever state; anybody else's is `null`, the same as none. For an
 * APPROVED listing the WHERE is the only layer saying so — `listings_board` lets the app role
 * read every approved row — which is the shape `myListings` documents and the test builds.
 * The column list is explicit for the same reason as there: the app role cannot read the legacy
 * columns, and `SELECT *` would fail.
 */
export async function myListing(tx: Queryer, id: string): Promise<MyListingDetail | null> {
  const { rows: [r] } = await tx.query(
    `SELECT l.id, l.slug, l.status::text AS status, l.review_note, l.deal_status::text AS deal_status,
            l.is_active, l.owner_visible, l.posted_at, l.expires_at, l.title, l.description,
            l.category_key, l.offer_type, l.offer_group, l.contact_phone, l.condition::text AS condition,
            l.brand, l.model, l.quantity, l.min_order, l.unit_key, l.unit_raw, l.price,
            l.price_unit::text AS price_unit, l.price_negotiable, l.vat_included, l.price_text,
            l.city_id, l.district_id, l.location_url, l.delivery_scope::text AS delivery_scope, l.specs,
            coalesce((SELECT json_agg(json_build_object('uploadId', i.upload_id, 'url', i.url) ORDER BY i.ordinal)
                        FROM listing_images i WHERE i.listing_id = l.id), '[]'::json) AS photos,
            COALESCE((SELECT v.views FROM content_view_counts v WHERE v.target = 'listing' AND v.content_id = l.id), 0) AS views,
            l.sold_quantity, ${mustRestateSql('l')} AS must_restate
       FROM listings l
      WHERE l.id = $1 AND l.owner_id = app_account_id() AND l.deleted_at IS NULL`, [id]);
  if (!r) return null;
  return {
    id: String(r.id), slug: String(r.slug), status: String(r.status), reviewNote: String(r.review_note ?? ''),
    dealStatus: String(r.deal_status), isActive: r.is_active === true, ownerVisible: r.owner_visible === true,
    postedAt: new Date(r.posted_at as string).toISOString(),
    expiresAt: orNull(r.expires_at, (v) => new Date(v as string).toISOString()),
    title: String(r.title), description: String(r.description ?? ''), categoryKey: String(r.category_key),
    offerType: String(r.offer_type), offerGroup: String(r.offer_group),
    contactPhone: orNull(r.contact_phone, String), condition: orNull(r.condition, String),
    brand: String(r.brand ?? ''), model: String(r.model ?? ''),
    quantity: Number(r.quantity ?? 0), minOrder: Number(r.min_order ?? 0),
    unitKey: orNull(r.unit_key, String), unitRaw: orNull(r.unit_raw, String),
    price: orNull(r.price, Number), priceUnit: orNull(r.price_unit, String),
    priceNegotiable: r.price_negotiable === true, vatIncluded: r.vat_included === true,
    priceText: String(r.price_text ?? ''),
    cityId: orNull(r.city_id, Number), districtId: orNull(r.district_id, Number),
    locationUrl: String(r.location_url ?? ''), deliveryScope: orNull(r.delivery_scope, String),
    specs: (r.specs ?? {}) as Record<string, unknown>,
    photos: (r.photos as { uploadId: string | null; url: string }[])
      .map((p) => ({ uploadId: p.uploadId === null ? null : String(p.uploadId), url: String(p.url) })),
    views: Number(r.views ?? 0),
    soldQuantity: Number(r.sold_quantity ?? 0),
    mustRestate: r.must_restate === true,
  };
}

// ---------------------------------------------------------------------------------------
// H10/H11 — the moderator's queue, and the decision (batch 23)
//
// A listing is born `pending` and an EDIT returns an approved one to `pending` (batch 22), so
// without these two a listing that anybody edits never reaches the board again. The queue
// reads the BASE TABLE, because every row in it is one no public view returns.

export interface QueuedListing {
  id: string;
  slug: string;
  title: string;
  description: string;
  categoryKey: string;
  offerType: string;
  /**
   * EVERYTHING THE SELLER WROTE THAT THE PUBLIC PAGE PUBLISHES (`ListingDetail`, listing-detail.ts) IS ON THIS ROW, so a moderator reads it before he
   * approves it: the page publishes each of these the moment he does, and the two doors an elevated moderator could read a pending good through (the
   * public page, the seller's own copy) both answer 404. A card that carried only part of it let the rest go public unread (a phone number written into
   * the brand passed the app's word filter, which catches only obscene words). The columns the page has and this row leaves out, on purpose: `images`
   * (this row's `photos`), `views` and `sellerRatings` (the page's counters, not the seller's words). A test holds the set, written out.
   */
  offerGroup: string | null;
  brand: string;
  model: string;
  price: number | null;
  priceText: string;
  /** What the price is per (0090's price_unit), null where the seller said none. */
  priceUnit: string | null;
  priceNegotiable: boolean;
  vatIncluded: boolean;
  /** How much, in what unit — the catalogue's key, or the seller's own word — and in what condition: what an approval
   *  vouches for beside the photographs (W-12d), null where the seller gave none. */
  quantity: number | null;
  /** `min_order` is `NOT NULL DEFAULT 0`, so 0 is «not stated»: null here, as the page serves it. */
  minOrder: number | null;
  unitKey: string | null;
  unitRaw: string | null;
  condition: string | null;
  status: string;
  /** The seller's deal: 'sold' is filed under «المكتملة» (0425) and no longer on the board. */
  dealStatus: string;
  reviewNote: string;
  cityId: number | null;
  regionId: number | null;
  districtId: number | null;
  /** The district as a legacy row wrote it, when it is not one of the catalogue's; the doors never write it. */
  districtRaw: string | null;
  /** The seller's own maps link, as the page serves it: '' when none. The coordinate itself is on no surface. */
  locationUrl: string;
  deliveryScope: string | null;
  /** Derived from `delivery_scope` by the column (0090), never stored beside it. */
  deliveryAvailable: boolean;
  photos: string[];
  sellerId: string;
  sellerName: string;
  /** S-C3b (0432): the seller's picture, null when none; the queue's avatar opens their profile by sellerId (by-account). */
  sellerImageUrl: string | null;
  /**
   * The seller's «نفاذ» (accounts.nafath_verified_at set), the same column the property queue reads for its publisher
   * (`checks.nafathVerified`, 0484), on the account row this query already joins. A mark only, never a number: every viewer
   * sees every badge, a moderator in the queue too (the owner, 21 Nov 2026; the licence number of an AD is the only number shown).
   */
  sellerNafathVerified: boolean;
  /**
   * The seller holds the platform's own badge («موثق», `accounts.verification_status = 'verified'`), on the account row this query
   * already joins. A mark only, on the MODERATORS' queue row alone: the page opened from a row for a good still waiting cannot read
   * the seller's profile (the profile door answers a live good only), so without it the seal every other viewer sees was missing
   * where the moderator decides (the owner, 21 Nov 2026; pathwalk item 50, REVIEW A-50-2). Nothing new is disclosed: the badge is
   * public on a live good's seller profile.
   */
  publisherVerified: boolean;
  /**
   * What the seller ANSWERED, through the page's own filter (`filterListingSpecs`: the catalogue's keys for this type and offer,
   * each value of its kind, a written «أخرى: …» well-formed), so a moderator reads every answer, a written «أخرى» and every text
   * answer included, BEFORE approving: the page publishes them the moment he does. Without it a pending good was approved
   * unread: the two doors a moderator could read it through (the public page, the seller's own copy) both answer 404 for a good
   * that is not live and not his.
   */
  specs: Record<string, unknown>;
  postedAt: string;
  updatedAt: string;
}

/** The row every view of the queue reads (listingQueue, listingHistory): its columns and joins, before the WHERE. */
const LISTING_QUEUE_SELECT = `SELECT l.id, l.slug, l.title, l.description, l.category_key, l.offer_type, l.price,
            l.price_text, l.price_unit::text AS price_unit, l.quantity, l.unit_key, l.unit_raw,
            l.condition::text AS condition, l.status::text AS status, l.deal_status::text AS deal_status, l.review_note, l.city_id,
            l.brand, l.model, l.min_order, l.price_negotiable, l.vat_included, l.region_id, l.district_id, l.district_raw,
            l.location_url, l.delivery_scope::text AS delivery_scope, l.delivery_available,
            l.offer_group, l.specs, l.posted_at, l.updated_at, a.id AS seller_id, a.name AS seller_name, nullif(app_trim(a.image_url), '') AS seller_image,
            a.nafath_verified_at IS NOT NULL AS seller_nafath_verified, a.verification_status = 'verified' AS publisher_verified,
            coalesce((SELECT array_agg(i.url ORDER BY i.ordinal)
                        FROM listing_images i WHERE i.listing_id = l.id), '{}') AS photos
       FROM listings l JOIN accounts a ON a.id = l.owner_id`;
/** The catalogue the queue's specs are filtered by: read once per process, like the page's (`loadListingCatalogue`). */
const queueFilter = async (tx: Queryer) => {
  const [cat, families] = [await loadListingCatalogue(tx), await loadFamilies(tx)];
  return (r: Record<string, unknown>) => queuedListing(r, filterListingSpecs(
    cat, families, String(r.category_key), r.offer_group === null || r.offer_group === undefined ? null : String(r.offer_group), r.specs));
};
/** One queue row as the routes answer it, its `specs` already filtered. */
const queuedListing = (r: Record<string, unknown>, specs: Record<string, unknown>): QueuedListing => ({
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    description: String(r.description ?? ''),
    categoryKey: String(r.category_key),
    offerType: String(r.offer_type),
    offerGroup: r.offer_group === null || r.offer_group === undefined ? null : String(r.offer_group),
    brand: String(r.brand ?? ''),
    model: String(r.model ?? ''),
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    priceText: String(r.price_text ?? ''),
    priceUnit: r.price_unit === null || r.price_unit === undefined ? null : String(r.price_unit),
    priceNegotiable: r.price_negotiable === true,
    vatIncluded: r.vat_included === true,
    // 0090's quantity and min_order are NOT NULL DEFAULT 0, where 0 is "not stated".
    quantity: r.quantity === null || r.quantity === undefined || Number(r.quantity) === 0 ? null : Number(r.quantity),
    minOrder: r.min_order === null || r.min_order === undefined || Number(r.min_order) === 0 ? null : Number(r.min_order),
    unitKey: r.unit_key === null || r.unit_key === undefined ? null : String(r.unit_key),
    unitRaw: r.unit_raw === null || r.unit_raw === undefined ? null : String(r.unit_raw),
    condition: r.condition === null || r.condition === undefined ? null : String(r.condition),
    status: String(r.status),
    dealStatus: String(r.deal_status),
    reviewNote: String(r.review_note ?? ''),
    cityId: r.city_id === null || r.city_id === undefined ? null : Number(r.city_id),
    regionId: r.region_id === null || r.region_id === undefined ? null : Number(r.region_id),
    districtId: r.district_id === null || r.district_id === undefined ? null : Number(r.district_id),
    districtRaw: r.district_raw === null || r.district_raw === undefined ? null : String(r.district_raw),
    locationUrl: String(r.location_url ?? ''),
    deliveryScope: r.delivery_scope === null || r.delivery_scope === undefined ? null : String(r.delivery_scope),
    deliveryAvailable: r.delivery_available === true,
    photos: (r.photos as string[] | null) ?? [],
    sellerId: String(r.seller_id),
    sellerName: String(r.seller_name ?? ''),
    sellerImageUrl: r.seller_image === null || r.seller_image === undefined ? null : String(r.seller_image),
    sellerNafathVerified: r.seller_nafath_verified === true,
    publisherVerified: r.publisher_verified === true,
    specs,
    postedAt: new Date(r.posted_at as string).toISOString(),
    updatedAt: new Date(r.updated_at as string).toISOString(),
  });

/**
 * H10. What is waiting. Ordered OLDEST FIRST — a queue a moderator works through, not a
 * board: the newest-first ordering every public surface uses would leave the first advert
 * somebody posted at the bottom for ever.
 *
 * Only a moderator sees it, and that is the ROUTE's guard plus the `listings_board` policy's
 * `OR app_is_moderator()` arm; this query adds no owner filter because it is the one reader
 * that is meant to see everybody's.
 *
 * PENDING ONLY (0327). This order, oldest first and at most fifty rows, is a queue's and no history's:
 * an approved list in it could only ever show the fifty oldest approvals. The history — «المنشورة», «المرفوضة»,
 * «الكل», newest first and paged, as the app's admin screens show it — is `listingHistory` below (G5, 0379).
 */
export async function listingQueue(
  tx: Queryer, opts: { limit?: number } = {},
): Promise<QueuedListing[]> {
  const { rows } = await tx.query(
    `${LISTING_QUEUE_SELECT}
      WHERE l.deleted_at IS NULL AND l.status = 'pending'
      ORDER BY l.updated_at, l.id
      LIMIT $1`,
    [Math.min(Math.max(opts.limit ?? 25, 1), 50)]);
  return rows.map(await queueFilter(tx));
}

/**
 * G5: listingQueue's history — «المنشورة», «المرفوضة» or «الكل», newest changed first, keyset-paged (queue-history.ts, 0379) —
 * the same row, so a moderator reads one card in every tab.
 */
export async function listingHistory(
  tx: Queryer, tab: HistoryTab, opts: { cursor?: string | null; limit?: number } = {},
): Promise<{ items: QueuedListing[]; nextCursor: string | null }> {
  const page = await historyPage(tx, 'listings', tab, opts);
  if (page.ids.length === 0) return { items: [], nextCursor: page.nextCursor };
  const { rows } = await tx.query(`${LISTING_QUEUE_SELECT}
      WHERE l.id = ANY($1::uuid[])`, [page.ids]);
  return { items: inOrder(page.ids, rows).map(await queueFilter(tx)), nextCursor: page.nextCursor };
}

/**
 * H11. The decision, and the seller is told in the same transaction (0243) — including the
 * moderator's note, which is the only place a seller learns why.
 *
 * `runDays` is how long an approved advert stays on the board. The database refuses NULL or
 * less than a day rather than defaulting silently, because the run window is what takes a
 * listing off the board again.
 */
export async function decideListing(
  tx: Queryer, id: string, status: 'approved' | 'rejected' | 'pending',
  note?: string | null, runDays = 90, seen?: string,
): Promise<'decided' | 'unknown' | 'state_changed'> {
  // pwR5-Q3a: the press says what the moderator SAW; an item that moved since is refused before the door writes (a caller that says nothing is not asked).
  if (seen !== undefined) {
    const held = await moderationState(tx, 'listing', id, seen, { status });
    if (held === 'changed') return 'state_changed';
    if (held === 'same') return 'decided';
  }
  const { rows: [r] } = await tx.query(
    'SELECT listing_review($1, $2::moderation_status, $3, $4) AS outcome',
    [id, status, note ?? null, runDays]);
  if (r?.outcome !== 'decided' && r?.outcome !== 'unknown') {
    throw new Error(`listing_review answered '${String(r?.outcome)}'`);
  }
  return r.outcome;
}

/**
 * The gallery through the right door (H4i): `listing_photos_set` for a list of uploads — every
 * path that existed before 0302 — and `listing_photos_put` when the list keeps a migrated
 * photograph's address.
 */
async function setPhotos(tx: Queryer, id: string, list: DraftPhoto[]): Promise<{ outcome: string } | undefined> {
  const { rows: [set] } = keeps(list)
    ? await tx.query('SELECT outcome, photos FROM listing_photos_put($1, $2::jsonb)', [id, putJson(list)])
    : await tx.query('SELECT outcome, photos FROM listing_photos_set($1, $2::uuid[])', [id, uploadIdsOf(list)]);
  return set as { outcome: string } | undefined;
}
