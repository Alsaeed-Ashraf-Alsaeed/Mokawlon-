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

import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  createListing, myListings, type ListingDraft,
} from '../../core/src/listing-write.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';

const LISTING_CONDITIONS = ['new', 'likeNew', 'good', 'fair', 'used', 'refurbished', 'unstated'] as const;
const DELIVERY_SCOPES = ['none', 'city', 'region', 'kingdom', 'unstated'] as const;
const PRICE_UNITS = ['total', 'perUnit', 'perHour', 'perDay', 'perWeek', 'perMonth', 'perSquareMetre', 'perMetre'] as const;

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

const MY_LISTING = {
  type: 'object',
  properties: {
    id: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' },
    categoryKey: { type: 'string' }, offerType: { type: 'string' }, offerGroup: { type: 'string' },
    price: { type: ['number', 'null'] }, priceText: { type: 'string' },
    status: { type: 'string' }, reviewNote: { type: 'string' },
    dealStatus: { type: 'string' }, isActive: { type: 'boolean' },
    ownerVisible: { type: 'boolean' }, coverImage: { type: ['string', 'null'] },
    photos: { type: 'integer' }, postedAt: { type: 'string' },
    expiresAt: { type: ['string', 'null'] },
  },
  required: ['id', 'slug', 'title', 'status', 'dealStatus', 'isActive', 'photos', 'postedAt'],
} as const;

export function registerListingRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);

  // H9 — the seller's own listings, in whatever state they are in. NOT the board's view:
  // the rows that matter here are the ones that are not live, and the moderator's note on a
  // rejected one is the only place a seller learns why.
  app.get('/api/v1/me/listings', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: { limit: { type: 'integer', minimum: 1, maximum: 50 } },
      },
      response: {
        200: { type: 'object', properties: { items: { type: 'array', items: MY_LISTING } }, required: ['items'] },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { limit } = req.query as { limit?: number };
    const items = await withActor(r.tx, r.actor, (tx) => myListings(tx, limit ?? 50));
    return reply.code(200).send({ items });
  });

  // H4 — publish a listing. It is born pending.
  app.post('/api/v1/listings', {
    schema: {
      body: {
        type: 'object', additionalProperties: false,
        required: ['title', 'categoryKey', 'offerType', 'uploadIds'],
        properties: {
          // Five characters is the table's own floor for a row that is not migrated.
          title: { type: 'string', minLength: 5, maxLength: 80 },
          description: { type: 'string', maxLength: 2000 },
          categoryKey: { type: 'string', maxLength: 60 },
          offerType: { type: 'string', maxLength: 40 },
          // The number a buyer dials, which is NOT the seller's login number: E.164, as the
          // column's CHECK has it, and null to leave it off.
          contactPhone: { type: ['string', 'null'], pattern: '^\\+[0-9]{6,15}$' },
          condition: { type: ['string', 'null'], enum: [...LISTING_CONDITIONS, null] },
          brand: { type: 'string', maxLength: 40 },
          model: { type: 'string', maxLength: 40 },
          quantity: { type: 'number', minimum: 0, maximum: 99999999999 },
          unitKey: { type: ['string', 'null'], maxLength: 24 },
          unitRaw: { type: ['string', 'null'], maxLength: 24 },
          minOrder: { type: 'number', minimum: 0, maximum: 99999999999 },
          // NULL is unpriced and 0 is not a price (0216), so the floor is exclusive.
          price: { type: ['number', 'null'], exclusiveMinimum: 0, maximum: 100000000000 },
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
            items: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' },
          },
        },
      },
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
    switch (out.outcome) {
      case 'created':
        // `pending`, said out loud: a seller whose listing does not appear needs to know it
        // is waiting rather than lost.
        return reply.code(200).send({ id: out.id, slug: out.slug, status: 'pending' });
      case 'unknown_category': return fail(reply, 409, 'conflict', { reason: 'unknown_category', field: 'categoryKey' });
      case 'unknown_offer': return fail(reply, 409, 'conflict', { reason: 'unknown_offer', field: 'offerType' });
      // The category exists and the offer exists, and this category is not offered that way.
      case 'offer_not_for_category': return fail(reply, 409, 'conflict', { reason: 'offer_not_for_category', field: 'offerType' });
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city', field: 'cityId' });
      case 'needs_a_photo': return fail(reply, 422, 'needs_a_photo', { field: 'uploadIds' });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: 'uploadIds' });
    }
  });
}
