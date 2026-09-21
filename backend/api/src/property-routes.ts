// منصة مقاولون — advertising a property (G7), and editing the advertisement (G8).
//
// The READ routes live in `server.ts` and are public. These are signed in, through the same
// `guards().signedIn` as `/me`, with the same live-sign-in check in `withActor`.
//
// The body carries only what an owner chooses. Everything about an advertisement's STANDING —
// `status`, `reviewNote`, `expiresAt`, `ownerVisible`, `postedAt`, `licenceRetiredAt`, the slug
// — is locked against the application role in the schema (0080), so `additionalProperties:
// false` makes sending one a 400 rather than a value that is silently dropped and an owner who
// believes their advertisement is approved.
//
// WHAT MAKES THIS DIFFERENT FROM `listing-routes.ts`, and it is not the shape: a property
// advertisement is regulated. The REGA licence number and its expiry are required of anything
// that offers a property, a broker or an agent needs a فال licence as well, and نفاذ can be
// switched on for publishers. Each of those earns its own refusal CODE and names the FIELD it
// belongs to, because "conflict" on a form with four licence boxes tells the person nothing.

import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import {
  createProperty, editProperty, type PropertyDraft,
} from '../../core/src/property-write.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';

const ADVERTISER_ROLES = ['owner', 'broker', 'agent'] as const;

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

export function registerPropertyRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);

  // ONE DEFINITION of what an owner may say, used by the create and the edit. Two copies is how
  // a field becomes settable on one route and not the other.
  const DRAFT_BODY = {
    type: 'object', additionalProperties: false,
    required: ['title', 'propertyType', 'offerType', 'uploadIds'],
    properties: {
      // Five to eighty is the table's own rule, and it has no `migrated` exemption.
      title: { type: 'string', minLength: 5, maxLength: 80 },
      description: { type: 'string', maxLength: 2000 },
      propertyType: { type: 'string', maxLength: 60 },
      offerType: { type: 'string', maxLength: 40 },
      advertiserRole: { type: 'string', enum: [...ADVERTISER_ROLES] },
      // The number a buyer dials, which is NOT the owner's login number: E.164, as the
      // column's CHECK has it, and null to leave it off.
      contactPhone: { type: ['string', 'null'], pattern: '^\\+[0-9]{6,15}$' },
      cityId: { type: ['integer', 'null'], minimum: 1, maximum: 32767 },
      districtId: { type: ['integer', 'null'], minimum: 1 },
      // The Kingdom's own box, which is the column's CHECK: a pin outside it is the ETL's
      // `pin_outside_ksa` quarantine reason, and there is no reason to accept one here.
      lat: { type: ['number', 'null'], minimum: 15, maximum: 33 },
      lng: { type: ['number', 'null'], minimum: 34, maximum: 56 },
      locationUrl: { type: 'string', maxLength: 500 },
      nationalAddress: { type: 'string', maxLength: 20 },
      area: { type: 'number', minimum: 0, maximum: 10000000 },
      // NULL is unpriced and 0 is not a price (0216), so the floor is exclusive.
      price: { type: ['number', 'null'], exclusiveMinimum: 0, maximum: 100000000000 },
      priceNegotiable: { type: 'boolean' },
      // THE LICENCES. Shape only here — whether one is REQUIRED depends on the offer group and
      // the advertiser's role, and whether it is still valid depends on Riyadh's date. Both of
      // those are answered against the database, by name, rather than in a schema.
      adLicenseNumber: { type: 'string', maxLength: 40 },
      adLicenseExpiry: { type: ['string', 'null'], format: 'date' },
      falLicenseNumber: { type: 'string', maxLength: 40 },
      extraLicenseNumber: { type: 'string', maxLength: 40 },
      hasDisputes: { type: 'boolean' },
      rightsNotes: { type: 'string', maxLength: 500 },
      specs: { type: 'object', maxProperties: 40 },
      // Ten is `ordinal BETWEEN 1 AND 10` (0080). Fewer than THREE is refused by name for
      // everything but `wanted`, which needs no photograph at all.
      uploadIds: {
        type: 'array', maxItems: 10, uniqueItems: true,
        items: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' },
      },
    },
  } as const;

  /**
   * The answers a draft can earn, shared by the create and the edit.
   *
   * EVERY LICENCE REFUSAL CARRIES ITS OWN CODE AND FIELD. These are the four a person filling
   * in the form has to be able to act on, and they are not interchangeable: one says «you have
   * not given a licence number», one says «the one you gave has expired», one says «a broker
   * needs a فال licence too», and one says «verify your identity through نفاذ first». Folded
   * into a single `conflict` they would all read as «something is wrong».
   */
  const draftRefusal = (reply: Parameters<typeof fail>[0], outcome: string) => {
    switch (outcome) {
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'unknown_type': return fail(reply, 409, 'conflict', { reason: 'unknown_type', field: 'propertyType' });
      case 'unknown_offer': return fail(reply, 409, 'conflict', { reason: 'unknown_offer', field: 'offerType' });
      case 'offer_not_for_type': return fail(reply, 409, 'conflict', { reason: 'offer_not_for_type', field: 'offerType' });
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city', field: 'cityId' });
      case 'licence_required': return fail(reply, 422, 'licence_required', { field: 'adLicenseNumber' });
      case 'licence_expired': return fail(reply, 422, 'licence_expired', { field: 'adLicenseExpiry' });
      case 'fal_licence_required': return fail(reply, 422, 'fal_licence_required', { field: 'falLicenseNumber' });
      // 403 rather than 422, because this is about WHO is asking and not about what they
      // sent — no correction to the form makes it go through.
      case 'nafath_required': return fail(reply, 403, 'forbidden', { reason: 'nafath_required' });
      case 'needs_photos': return fail(reply, 422, 'needs_photos', { field: 'uploadIds' });
      case 'too_many_photos': return fail(reply, 422, 'too_many_photos', { field: 'uploadIds' });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: 'uploadIds' });
    }
  };

  const REFUSALS = { ...errorResponses, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD,
    409: ERROR_WITH_FIELD, 422: ERROR_WITH_FIELD };

  // G7 — advertise a property. It is born pending.
  app.post('/api/v1/properties', {
    schema: {
      body: DRAFT_BODY,
      response: {
        200: {
          type: 'object',
          properties: { id: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'slug', 'status'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const draft = req.body as PropertyDraft;
    const out = await withActor(r.tx, r.actor, (tx) => createProperty(tx, draft));
    // `pending`, said out loud: an owner whose advertisement does not appear needs to know it
    // is waiting rather than lost.
    if (out.outcome === 'created') {
      return reply.code(200).send({ id: out.id, slug: out.slug, status: 'pending' });
    }
    // A create cannot answer `unknown` — there is no row to miss — and `draftRefusal` maps it
    // to a 404, which would be a lie here. Everything else is the same set of answers.
    return draftRefusal(reply, out.outcome);
  });

  // G8 — edit. The whole advertisement as it now stands, and it goes back for review.
  app.put('/api/v1/properties/:id', {
    schema: {
      params: {
        type: 'object', required: ['id'],
        properties: { id: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' } },
      },
      body: DRAFT_BODY,
      response: {
        200: {
          type: 'object',
          properties: { id: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'status'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => editProperty(tx, id, req.body as PropertyDraft));
    if (out.outcome !== 'saved') return draftRefusal(reply, out.outcome);
    // THE NEW STATUS, said out loud. An edit to an approved advertisement sends it back for
    // review (`trg_properties_publish`), and an owner who is not told will think it is still on
    // the board and wonder why nobody is calling.
    return reply.code(200).send({ id, status: out.status });
  });
}
