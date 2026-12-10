// منصة مقاولون — writing a listing (H4), and the seller's own list (H9).
//
// The READ routes live in `server.ts` and are public. These are signed in, through the same
// `guards().signedIn` as `/me`, with the same live-sign-in check in `withActor`.
//
// The body carries only what a seller chooses. Everything about a listing's STANDING —
// `status`, `reviewNote`, `expiresAt`, `ownerVisible`, `posted_at`, the slug — is locked
// against the application role in the schema (0090), so `additionalProperties: false` makes
// sending one a 400 rather than a value that is silently dropped and a seller who believes
// their listing is approved.
//
// A new listing is `pending` and shows nowhere until a moderator approves it. That is the
// database's doing, not this file's: `trg_listings_publish` forces it on every insert.

import { QUEUE_TABS, type HistoryTab } from '../../core/src/queue-history.ts';
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  BadCursorError, createListing, decideListing, editListing, listingQueue, listingHistory, myListings, myListing, setAvailability,
  withdrawListing, type ListingDraft,
} from '../../core/src/listing-write.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { oneGallery, photosSchema } from './photo-schema.ts';
import { DEAL_STATUSES, DELIVERY_SCOPES, LISTING_CARD_SCHEMA, LISTING_CONDITIONS, MODERATION_DECISIONS, PRICE_UNITS } from '../../core/src/listings.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

// The vocabularies are the enums' own words, spelled once in core (53a) and pinned against
// pg_enum — this file used to declare its own (`new`, `good`, `fair`, `perSquareMetre`),
// which the schema accepted and the `::enum` cast refused with a 500.

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' }, reason: { type: 'string' }, field: { type: 'string' },
      },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

// The board's card (LISTING_CARD_SCHEMA, the one definition: goods B3a) and the owner's keys after it, so a key both name keeps the type
// written here. fast-json-stringify drops a key no schema names: before B3a the seller's card left the server with no quantity, condition, make,
// lowest order, delivery or city.
const MY_LISTING = {
  type: 'object',
  properties: {
    ...LISTING_CARD_SCHEMA.properties,
    id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' },
    categoryKey: { type: 'string' }, offerType: { type: 'string' }, offerGroup: { type: 'string' },
    price: { type: ['number', 'null'] }, priceText: { type: 'string' },
    // What the price is per and what the item is counted in: the seller's own card says «2,990 ريال / طن» from these (pathwalk item 29).
    priceUnit: { type: ['string', 'null'] }, unitKey: { type: ['string', 'null'] }, unitRaw: { type: ['string', 'null'] },
    status: { type: 'string' }, reviewNote: { type: 'string' },
    dealStatus: { type: 'string' }, isActive: { type: 'boolean' },
    ownerVisible: { type: 'boolean' }, coverImage: { type: ['string', 'null'] },
    photos: { type: 'integer' }, views: { type: 'integer' }, postedAt: { type: 'string' },
    expiresAt: { type: ['string', 'null'] },
    // TAKEDOWN-RO (0384): a row a report's takedown hid stays in its owner's list, read-only (its detail stays 404).
    takenDown: { type: 'boolean' },
    // B10 PT1c-d: what deals have taken of a good sold in parts, whether it is sold in parts at all, and whether the last
    // deal emptied it, so «متاح» waits for a new quantity from «تعديل» (`mustRestate`; the availability door refuses it too).
    soldQuantity: { type: 'number' }, takesInPart: { type: 'boolean' }, mustRestate: { type: 'boolean' },
  },
  required: ['id', 'slug', 'title', 'status', 'dealStatus', 'isActive', 'photos', 'views', 'postedAt', 'takenDown'],
} as const;

/** H4a — the seller's own listing, whole: every field the draft takes, and each photograph's upload. */
const MY_LISTING_DETAIL = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' },
    reviewNote: { type: 'string' }, dealStatus: { type: 'string' }, isActive: { type: 'boolean' },
    ownerVisible: { type: 'boolean' }, postedAt: { type: 'string' }, expiresAt: { type: ['string', 'null'] },
    title: { type: 'string' }, description: { type: 'string' }, categoryKey: { type: 'string' },
    offerType: { type: 'string' }, offerGroup: { type: 'string' }, contactPhone: { type: ['string', 'null'] },
    condition: { type: ['string', 'null'] }, brand: { type: 'string' }, model: { type: 'string' },
    quantity: { type: 'number' }, minOrder: { type: 'number' },
    unitKey: { type: ['string', 'null'] }, unitRaw: { type: ['string', 'null'] },
    price: { type: ['number', 'null'] }, priceUnit: { type: ['string', 'null'] },
    priceNegotiable: { type: 'boolean' }, vatIncluded: { type: 'boolean' }, priceText: { type: 'string' },
    cityId: { type: ['integer', 'null'] }, districtId: { type: ['integer', 'null'] },
    locationUrl: { type: 'string' }, deliveryScope: { type: ['string', 'null'] },
    specs: { type: 'object', additionalProperties: true },
    // `uploadId` null: a photograph the migration carried over as an address, which an edit
    // keeps as `{keep: url}` in `photos` (H4i, 0302).
    photos: {
      type: 'array',
      items: { type: 'object', properties: { uploadId: { type: ['string', 'null'] }, url: { type: 'string' } }, required: ['uploadId', 'url'] },
    },
    views: { type: 'integer' },
    // B10 PT1c-d: the edit sends it back, so a save made while a deal took some is refused (`taken_since`) rather than written over it.
    soldQuantity: { type: 'number' },
    // goods PT2c: deals sold it out, so the edit form opens its quantity empty (the list's `mustRestate`, the same definition).
    mustRestate: { type: 'boolean' },
  },
  required: ['id', 'slug', 'status', 'dealStatus', 'isActive', 'postedAt', 'title', 'categoryKey', 'offerType', 'specs', 'photos', 'views'],
} as const;

export function registerListingRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn, elevated } = guards(deps);

  // ---------------------------------------------------------------------------------------
  // H10/H11 — the moderator's queue. THE FIRST /admin ROUTES IN THIS SERVICE.
  //
  // `guards().elevated` is what stands in front of them: signed in, in `moderators`, AND
  // holding a live elevation on THIS session (A7; while the owner's switch is open, 0403, a listed moderator's
  // live session is enough). It is asked of the database on every
  // request rather than read from a claim, so stepping a moderator down takes effect at once
  // — which is the whole reason the access token carries no `mod` claim (batch 13).
  // ---------------------------------------------------------------------------------------
  const QUEUED = {
    type: 'object',
    properties: {
      id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' },
      description: { type: 'string' }, categoryKey: { type: 'string' }, offerType: { type: 'string' },
      // EVERYTHING THE SELLER WROTE THAT THE PUBLIC PAGE PUBLISHES, so a moderator reads it before he approves it (`QueuedListing`,
      // listing-write.ts: the page's own keys, less `images` (= `photos`), `views` and `sellerRatings`).
      offerGroup: { type: ['string', 'null'] }, brand: { type: 'string' }, model: { type: 'string' },
      price: { type: ['number', 'null'] }, priceText: { type: 'string' }, priceUnit: { type: ['string', 'null'] },
      priceNegotiable: { type: 'boolean' }, vatIncluded: { type: 'boolean' },
      quantity: { type: ['number', 'null'] }, minOrder: { type: ['number', 'null'] },
      unitKey: { type: ['string', 'null'] }, unitRaw: { type: ['string', 'null'] },
      condition: { type: ['string', 'null'] },
      status: { type: 'string' }, reviewNote: { type: 'string' },
      // 'sold': under «المكتملة» (0425); the card says so instead of «منشور».
      dealStatus: { type: 'string' },
      cityId: { type: ['integer', 'null'] }, regionId: { type: ['integer', 'null'] },
      districtId: { type: ['integer', 'null'] }, districtRaw: { type: ['string', 'null'] },
      locationUrl: { type: 'string' },
      deliveryScope: { type: ['string', 'null'] }, deliveryAvailable: { type: 'boolean' },
      photos: { type: 'array', items: { type: 'string' } },
      sellerId: { type: 'string' }, sellerName: { type: 'string' }, sellerImageUrl: { type: ['string', 'null'] },
      // The seller's «نفاذ», a mark and never a number: the property queue's `checks.nafathVerified`, for a good's seller.
      sellerNafathVerified: { type: 'boolean' },
      // The seller's platform badge («موثق»), a mark and never a document: the page a moderator opens for a good still waiting cannot read the
      // seller's profile (live goods only), so the seal rides on the row (pathwalk item 50, REVIEW A-50-2).
      publisherVerified: { type: 'boolean' },
      // What the seller answered (filterListingSpecs, the page's own filter): a moderator reads it before the page publishes it.
      specs: { type: 'object', additionalProperties: true },
      postedAt: { type: 'string' }, updatedAt: { type: 'string' },
    },
    required: ['id', 'slug', 'title', 'status', 'photos', 'sellerId', 'sellerNafathVerified', 'publisherVerified', 'specs', 'postedAt', 'updatedAt'],
  } as const;

  app.get('/api/v1/admin/listings', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: {
          // G5: «قيد المراجعة» (pending, the default) keeps the queue's order, oldest first and unpaged (0327); the
          // history tabs «المنشورة», «المرفوضة» and «الكل» are newest changed first, keyset-paged (queue-history.ts, 0379).
          // «المكتملة» (0425): an approved good that was sold, which «المنشورة» no longer lists.
          status: { type: 'string', enum: [...QUEUE_TABS] },
          cursor: { type: 'string', maxLength: 200 },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        },
      },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: QUEUED }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] },
        ...errorResponses, 403: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { status, cursor, limit } = req.query as { status?: 'pending' | HistoryTab; cursor?: string; limit?: number };
    // The pending order is unpaged: a cursor there is one this route never minted. nextCursor null, so one reader
    // serves every tab (phone, 7 Nov).
    if (status === undefined || status === 'pending') {
      if (cursor !== undefined) return fail(reply, 400, 'bad_cursor');
      const items = await withActor(r.tx, r.actor, (tx) => listingQueue(tx, { limit }));
      return reply.code(200).send({ items, nextCursor: null });
    }
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => listingHistory(tx, status, { cursor, limit })));
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  app.post('/api/v1/admin/listings/:id/decision', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      body: {
        type: 'object', additionalProperties: false, required: ['status'],
        properties: {
          // `pending` is deliberately NOT here: it is the state an edit returns a listing to,
          // not a decision a moderator makes, and a route that offered it would put a listing
          // back in the queue it was just taken from.
          status: { type: 'string', enum: [...MODERATION_DECISIONS] },
          // The seller reads this. 300 is the column's own cap (0090).
          note: { type: ['string', 'null'], maxLength: 300 },
          // How long an approved advert runs. The database refuses anything under a day.
          runDays: { type: 'integer', minimum: 1, maximum: 365 },
          // pwR5-Q3a: the state the moderator SAW when he pressed. An item that moved since (a colleague decided it) is refused 409 `state_changed` and nothing is written or told;
          // absent, the door runs as it always did (the paused site, an older build).
          seenStatus: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
        },
      },
      response: {
        200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] },
        ...errorResponses, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const body = req.body as { status: 'approved' | 'rejected'; note?: string | null; runDays?: number; seenStatus?: string };
    const out = await withActor(r.tx, r.actor, (tx) =>
      decideListing(tx, id, body.status, body.note, body.runDays ?? 90, body.seenStatus));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    if (out === 'state_changed') return fail(reply, 409, 'conflict', { reason: 'state_changed' });
    return reply.code(200).send({ status: body.status });
  });

  // H9 — the seller's own listings, in whatever state they are in. NOT the board's view:
  // the rows that matter here are the ones that are not live, and the moderator's note on a
  // rejected one is the only place a seller learns why.
  app.get('/api/v1/me/listings', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: { cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 } },
      },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: MY_LISTING }, nextCursor: { type: ['string', 'null'] } }, required: ['items', 'nextCursor'] },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { cursor, limit } = req.query as { cursor?: string; limit?: number };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => myListings(tx, { cursor, limit })));
    } catch (err) {
      // A cursor this route did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // H4a — one of them, whole, for the edit form: H5 replaces the listing and takes its photographs
  // as uploads or kept addresses (H4i), and nothing else answers either. A stranger's is 404, the same as none.
  app.get('/api/v1/me/listings/:id', {
    schema: {
      params: { type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } } },
      response: { 200: MY_LISTING_DETAIL, ...errorResponses, 404: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const row = await withActor(r.tx, r.actor, (tx) => myListing(tx, id));
    if (!row) return fail(reply, 404, 'not_found');
    return reply.code(200).send(row);
  });

  // ONE DEFINITION of what a seller may say, used by the create and the edit. Two copies of
  // this object is how a field becomes settable on one route and not the other, and the one
  // that matters here is the set of fields NOT in it: `status`, `expiresAt`, `slug`,
  // `ownerId`, `migrated`, `reviewNote` are all locked against the app role in the schema.
  const DRAFT_BODY = {
    type: 'object', additionalProperties: false,
    required: ['title', 'categoryKey', 'offerType'],
    // The gallery, named exactly one way (H4i): `uploadIds`, or the ordered `photos` list.
    ...oneGallery('uploadIds', 'photos'),
    properties: {
      // Five characters is the table's own floor for a row that is not migrated.
      title: { type: 'string', minLength: 5, maxLength: 80 },
      description: { type: 'string', maxLength: 2000 },
      categoryKey: { type: 'string', maxLength: 60 },
      offerType: { type: 'string', maxLength: 40 },
      // The number a buyer dials, which is NOT the seller's login number: E.164, as the
      // column's CHECK has it, and null to leave it off.
      contactPhone: { type: ['string', 'null'], pattern: '^\\+[0-9]{6,15}$' },
      // TWO SPELLINGS OF ONE MEANING: null and 'unstated' both pass here for condition, priceUnit and
      // deliveryScope, and the app sends null. They collapse in every reader today (listingJsonFromApi
      // maps both to '', delivery_available treats them alike), so a filter on "unstated" must say
      // `IS NULL OR = 'unstated'` — or the column gets a default and one spelling goes (mokawlon-c8, H4d-1).
      condition: { type: ['string', 'null'], enum: [...LISTING_CONDITIONS, null] },
      brand: { type: 'string', maxLength: 40 },
      model: { type: 'string', maxLength: 40 },
      quantity: { type: 'number', minimum: 0, maximum: 99999999999 },
      unitKey: { type: ['string', 'null'], maxLength: 24 },
      unitRaw: { type: ['string', 'null'], maxLength: 24 },
      minOrder: { type: 'number', minimum: 0, maximum: 99999999999 },
      // NULL is unpriced and 0 is not a price (0216). The column keeps two places and rounds, so the floor is the smallest price it can keep, a
      // halala: 0.004 passed an exclusive zero, was rounded to 0.00 and failed `listings_price_check` as a 500 (S7). `minimum`, not `multipleOf`:
      // `multipleOf: 0.01` refuses real prices over doubles (0.07, 19.99, measured with this ajv) and would also refuse the third decimal the
      // column rounds today (4500.456), which is no 500.
      price: { type: ['number', 'null'], minimum: 0.01, maximum: 100000000000 },
      priceUnit: { type: ['string', 'null'], enum: [...PRICE_UNITS, null] },
      priceNegotiable: { type: 'boolean' },
      priceText: { type: 'string', maxLength: 40 },
      vatIncluded: { type: 'boolean' },
      cityId: { type: ['integer', 'null'], minimum: 1, maximum: 32767 },
      districtId: { type: ['integer', 'null'], minimum: 1 },
      locationUrl: { type: 'string', maxLength: 500 },
      deliveryScope: { type: ['string', 'null'], enum: [...DELIVERY_SCOPES, null] },
      specs: { type: 'object', maxProperties: 60 },
      // Ten is `ordinal BETWEEN 1 AND 10` (0090). Empty is allowed here and refused by
      // name for everything but `wanted`, which needs no photograph.
      uploadIds: {
        type: 'array', maxItems: 10, uniqueItems: true,
        items: { type: 'string', pattern: UUID_PATTERN },
      },
      // The same ten, as one ordered list that may KEEP a migrated photograph (H4i, 0302).
      photos: photosSchema(10),
    },
  } as const;

  // THE EDIT'S BODY: the draft, and what deals had taken of the good when the form was read (B10 PT1c-d). A deal that takes some while the
  // seller edits lowers `quantity` under the form, and the form's save would put the old amount back; with it, that save is refused
  // (`taken_since`) and nothing is written. Optional, so a client from before it saves as it did. Not on the create: there is nothing sold yet.
  const EDIT_BODY = {
    ...DRAFT_BODY,
    properties: { ...DRAFT_BODY.properties, soldQuantity: { type: 'number', minimum: 0, maximum: 99999999999 } },
  } as const;

  /** Which way the draft named its gallery, so a refusal names the field the client sent. */
  const galleryOf = (body: unknown): string =>
    (body !== null && typeof body === 'object' && 'photos' in body ? 'photos' : 'uploadIds');

  /**
   * The answers a draft can earn, shared by the create and the edit. `field` is the one an outcome names for itself (a rent's
   * `rent_has_no_quantity`: the unit or the amount); the others carry theirs here.
   */
  const draftRefusal = (reply: Parameters<typeof fail>[0], outcome: string, body: unknown, field?: string) => {
    const gallery = galleryOf(body);
    switch (outcome) {
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'unknown_category': return fail(reply, 409, 'conflict', { reason: 'unknown_category', field: 'categoryKey' });
      case 'unknown_offer': return fail(reply, 409, 'conflict', { reason: 'unknown_offer', field: 'offerType' });
      case 'offer_not_for_category': return fail(reply, 409, 'conflict', { reason: 'offer_not_for_category', field: 'offerType' });
      case 'unknown_unit': return fail(reply, 409, 'conflict', { reason: 'unknown_unit', field: 'unitKey' });
      // «لكل ساعة / يوم / أسبوع / شهر / 6 أشهر / سنة» on an offer that is not a hire (pathwalk F42, owner 25 Nov 2026). One reason, one sentence, for
      // every time unit: the two long periods of goods batch B1 are this refusal's, not a rule of their own.
      case 'price_unit_not_for_offer': return fail(reply, 409, 'conflict', { reason: 'price_unit_not_for_offer', field: 'priceUnit' });
      // The mode rules of the door (goods plan §7.2). Conflicts, like `unknown_unit` beside them: the draft is well formed and it contradicts
      // the catalogue's rule for its offer, which the app says in the conflict table by REASON. Not a 422 («this input is missing»): the
      // rent's period is a conflict too, and a 422 would be read by CODE, where `period_required` is already the offer sheet's own sentence.
      case 'rent_period_required': return fail(reply, 409, 'conflict', { reason: 'rent_period_required', field: 'priceUnit' });
      case 'rent_has_no_quantity': return fail(reply, 409, 'conflict', { reason: 'rent_has_no_quantity', field: field ?? 'quantity' });
      case 'min_order_above_quantity': return fail(reply, 409, 'conflict', { reason: 'min_order_above_quantity', field: 'minOrder' });
      // The contract's four (goods B12a, 0574): a sale and a wish to buy are counted in a unit of the list, have a quantity, are priced per
      // one unit, and a wish to buy has no lowest order. Each names the box the form asks it in.
      case 'unit_required': return fail(reply, 409, 'conflict', { reason: 'unit_required', field: 'unitKey' });
      case 'quantity_required': return fail(reply, 409, 'conflict', { reason: 'quantity_required', field: 'quantity' });
      case 'wish_has_no_lowest_order': return fail(reply, 409, 'conflict', { reason: 'wish_has_no_lowest_order', field: 'minOrder' });
      case 'unit_price_required': return fail(reply, 409, 'conflict', { reason: 'unit_price_required', field: 'priceUnit' });
      // A unit of the list AND the seller's own words beside it: the row holds one or the other (listings_check1), so the door names it
      // where that CHECK answered 500 (goods E18). The box it names is the unit's, the one the form asks.
      case 'unit_words_beside_unit': return fail(reply, 409, 'conflict', { reason: 'unit_words_beside_unit', field: 'unitKey' });
      // The seller's old words describe another price than the one sent (`listings_check5`). The box they can edit is the price's.
      case 'price_text_disagrees': return fail(reply, 409, 'conflict', { reason: 'price_text_disagrees', field: 'price' });
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city', field: 'cityId' });
      case 'needs_a_photo': return fail(reply, 422, 'needs_a_photo', { field: gallery });
      // Only a `photos` list can earn these two, and the customer's answer to both is the same:
      // close the form and open it again (H4i, 0302). A keep the row no longer holds that way —
      // an edit elsewhere dropped it, or it is another row's — and an uploaded photograph's
      // address sent as a keep, which must travel as its upload.
      case 'photo_gone': return fail(reply, 409, 'conflict', { reason: 'photo_gone', field: 'photos' });
      case 'photo_has_upload': return fail(reply, 409, 'conflict', { reason: 'photo_has_upload', field: 'photos' });
      // One photograph twice — by a capitalised id `uniqueItems` cannot see, in either field.
      case 'duplicate_photo': return fail(reply, 422, 'duplicate_photo', { field: gallery });
      // Named, not left to the default below — which would call a full queue a bad photograph.
      case 'too_many_pending': return fail(reply, 409, 'conflict', { reason: 'too_many_pending' });
      // An edit only (B10 PT1c-d): a deal took some of the good after the form was read. The box to look at again is the quantity's.
      case 'taken_since': return fail(reply, 409, 'conflict', { reason: 'taken_since', field: 'quantity' });
      // An edit only (goods B10, the wanted half, 0568): a wanted post its supplier met through the chat is closed for good.
      case 'wish_met': return fail(reply, 409, 'conflict', { reason: 'wish_met' });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: gallery });
    }
  };

  // H5 — edit. The whole listing as it now stands, and it goes back for review.
  app.put('/api/v1/listings/:id', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      body: EDIT_BODY,
      response: {
        200: {
          type: 'object',
          properties: { id: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'status'],
        },
        ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => editListing(tx, id, req.body as ListingDraft));
    if (out.outcome !== 'saved') return draftRefusal(reply, out.outcome, req.body, 'field' in out ? out.field : undefined);
    // THE NEW STATUS, said out loud. An edit to an approved listing sends it back for review
    // (`trg_listings_publish` for the row, the gallery's door for its photographs — 0347), and a
    // seller who is not told will think it is still on the board and wonder why nobody is calling.
    return reply.code(200).send({ id, status: out.status });
  });

  // H6 — pause it, or mark it reserved or sold. NOT an edit: these columns are exempt from
  // the re-review trigger, so an approved listing keeps its approval.
  app.patch('/api/v1/listings/:id/availability', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      body: {
        type: 'object', additionalProperties: false, minProperties: 1,
        properties: {
          isActive: { type: 'boolean' },
          dealStatus: { type: 'string', enum: [...DEAL_STATUSES] },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: { isActive: { type: 'boolean' }, dealStatus: { type: 'string' } },
          required: ['isActive', 'dealStatus'],
        },
        ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const body = req.body as { isActive?: boolean; dealStatus?: string };
    const out = await withActor(r.tx, r.actor, (tx) => setAvailability(tx, id, body));
    // Narrowed on `saved`, as G9's route is: a refusal added later cannot fall through into the 200. Switched on over a
    // run that has ended (rev22's N1), an edit sent for review brings it back, a switch cannot.
    // A good sold in parts that a deal emptied waits for a new quantity from the edit (B10 PT1c-d): a conflict by reason, like the
    // draft's, because the answer is a sentence and a form to open, not a field to fix here.
    if (out.outcome !== 'saved') {
      if (out.outcome === 'restate_quantity') return fail(reply, 409, 'conflict', { reason: 'restate_quantity' });
      // A wanted post (goods B10, the wanted half, 0568): a met one stays closed (`wish_met`), and an open one closes only through
      // the chat (`chat_only`, the owner's «1-a»). Each a sentence, by reason, like restate_quantity.
      if (out.outcome === 'wish_met' || out.outcome === 'chat_only') return fail(reply, 409, 'conflict', { reason: out.outcome });
      return out.outcome === 'run_ended' ? fail(reply, 422, 'run_ended') : fail(reply, 404, 'not_found');
    }
    return reply.code(200).send({ isActive: out.isActive, dealStatus: out.dealStatus });
  });

  // H7 — off the marketplace. FINAL: the photographs are let go with it (0241).
  app.delete('/api/v1/listings/:id', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: UUID_PATTERN } },
      },
      response: { 204: { type: 'null' }, ...errorResponses, 404: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawListing(tx, id));
    if (out === 'unknown') return fail(reply, 404, 'not_found');
    return reply.code(204).send();
  });

  // H4 — publish a listing. It is born pending.
  app.post('/api/v1/listings', {
    schema: {
      body: DRAFT_BODY,
      response: {
        200: {
          type: 'object',
          properties: { id: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'slug', 'status'],
        },
        ...errorResponses, 409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const draft = req.body as ListingDraft;
    const out = await withActor(r.tx, r.actor, (tx) => createListing(tx, draft));
    // `pending`, said out loud: a seller whose listing does not appear needs to know it is
    // waiting rather than lost.
    if (out.outcome === 'created') return reply.code(200).send({ id: out.id, slug: out.slug, status: 'pending' });
    // A create cannot answer `unknown` — there is no row to miss — and `draftRefusal` maps it
    // to a 404, which would be a lie here. Everything else is the same set of answers.
    return draftRefusal(reply, out.outcome, req.body, 'field' in out ? out.field : undefined);
  });
}
