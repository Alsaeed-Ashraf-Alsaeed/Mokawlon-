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
//     in, and the place must be a real city with its own region and district.
//
// What it does decide is what a client may say at all. Two rules are worth naming:
//   * THE OFFER GROUP IS DERIVED, never accepted. `(offer_type, offer_group)` is a composite
//     foreign key, so a client that sends a disagreeing pair earns a 23503 — a 500 dressed
//     as a validation failure. It is read from `listing_offer_types` here instead.
//   * THE SPECS GO THROUGH THE READ SIDE'S OWN FILTER. `filterListingSpecs` is what the
//     detail page uses to decide which keys are legal for a category and group; if the write
//     side had its own idea, a seller could store a key no page would ever show.

import type { Queryer } from './listings.ts';
import { filterListingSpecs, loadFamilies, loadListingCatalogue } from './listing-detail.ts';
import { slugFor } from './auth.ts';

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
  uploadIds: string[];
}

export type CreateOutcome =
  | { outcome: 'created'; id: string; slug: string }
  | { outcome: 'unknown_category' | 'unknown_offer' | 'offer_not_for_category' | 'unknown_city'
      | 'unknown_photo' | 'too_many_photos' | 'needs_a_photo' };

const SLUG_ATTEMPTS = 3;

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
  // The offer decides its own group: a client that sent both could send a pair the composite
  // foreign key refuses, which is a 500 where a 409 belongs.
  const { rows: [offer] } = await tx.query(
    'SELECT group_key FROM listing_offer_types WHERE key = $1', [draft.offerType]);
  if (!offer) return { outcome: 'unknown_offer' };
  const offerGroup = String(offer.group_key);

  const { rows: [type] } = await tx.query(
    'SELECT 1 AS ok FROM listing_types WHERE key = $1', [draft.categoryKey]);
  if (!type) return { outcome: 'unknown_category' };
  // 0239 refuses this in a trigger; asking first turns a 23514 into an answer with a name.
  const { rows: [pair] } = await tx.query(
    'SELECT 1 AS ok FROM listing_type_offers WHERE type_key = $1 AND offer_key = $2',
    [draft.categoryKey, draft.offerType]);
  if (!pair) return { outcome: 'offer_not_for_category' };

  // A place is a real city with its own region, and a district of that city. `city_id` and
  // `region_id` are a composite foreign key, so the region is read rather than asked for.
  let cityId: number | null = null, regionId: number | null = null;
  if (draft.cityId !== undefined && draft.cityId !== null) {
    const { rows: [city] } = await tx.query(
      'SELECT region_id FROM cities WHERE id = $1 AND NOT is_region', [draft.cityId]);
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
  if (offerGroup !== 'wanted' && draft.uploadIds.length === 0) return { outcome: 'needs_a_photo' };

  const specs = filterListingSpecs(
    await loadListingCatalogue(tx), await loadFamilies(tx),
    draft.categoryKey, offerGroup, draft.specs ?? {});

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

  if (draft.uploadIds.length > 0) {
    const { rows: [set] } = await tx.query(
      'SELECT outcome, photos FROM listing_photos_set($1, $2::uuid[])', [made.id, draft.uploadIds]);
    switch (set?.outcome) {
      case 'set': break;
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

/** One of the caller's own listings, in whatever state it is in. */
export interface MyListing {
  id: string;
  slug: string;
  title: string;
  categoryKey: string;
  offerType: string;
  offerGroup: string;
  price: number | null;
  priceText: string;
  status: string;
  reviewNote: string;
  dealStatus: string;
  isActive: boolean;
  ownerVisible: boolean;
  coverImage: string | null;
  photos: number;
  postedAt: string;
  expiresAt: string | null;
}

/**
 * H9. NOT `listings_live` — the whole point is the rows that are not live: pending, rejected
 * with the moderator's note, paused, sold, or past their run. The base table, under the
 * `listings_own` policy, with an explicit column list because the app role cannot read
 * `legacy_slug`, `legacy_key`, `legacy_contact_phone` or `location_raw` at all (0090) and
 * `SELECT *` would fail.
 */
export async function myListings(tx: Queryer, limit = 50): Promise<MyListing[]> {
  const { rows } = await tx.query(
    `SELECT l.id, l.slug, l.title, l.category_key, l.offer_type, l.offer_group, l.price,
            l.price_text, l.status::text AS status, l.review_note, l.deal_status::text AS deal_status,
            l.is_active, l.owner_visible, l.posted_at, l.expires_at,
            (SELECT i.url FROM listing_images i WHERE i.listing_id = l.id
              ORDER BY i.ordinal LIMIT 1) AS cover_image,
            (SELECT count(*) FROM listing_images i WHERE i.listing_id = l.id) AS photos
       FROM listings l
      WHERE l.owner_id = app_account_id() AND l.deleted_at IS NULL
      ORDER BY l.posted_at DESC, l.id DESC
      LIMIT $1`, [Math.min(Math.max(limit, 1), 50)]);
  return rows.map((r) => ({
    id: String(r.id),
    slug: String(r.slug),
    title: String(r.title),
    categoryKey: String(r.category_key),
    offerType: String(r.offer_type),
    offerGroup: String(r.offer_group),
    price: r.price === null || r.price === undefined ? null : Number(r.price),
    priceText: String(r.price_text ?? ''),
    status: String(r.status),
    reviewNote: String(r.review_note ?? ''),
    dealStatus: String(r.deal_status),
    isActive: r.is_active === true,
    ownerVisible: r.owner_visible === true,
    coverImage: r.cover_image === null || r.cover_image === undefined ? null : String(r.cover_image),
    photos: Number(r.photos),
    postedAt: new Date(r.posted_at as string).toISOString(),
    expiresAt: r.expires_at === null || r.expires_at === undefined
      ? null : new Date(r.expires_at as string).toISOString(),
  }));
}
