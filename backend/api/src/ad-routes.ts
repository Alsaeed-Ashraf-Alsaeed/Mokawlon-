// منصة مقاولون — posting a sponsored announcement (I3), and editing it (I4).
//
// The READ routes live in `server.ts` and are public. These are signed in, through the same
// `guards().signedIn` as `/me`, with the same live-sign-in check in `withActor`.
//
// The body carries only what a publisher chooses. Everything about an announcement's
// STANDING — `status`, `reviewNote`, `expiresAt`, `ownerVisible`, `postedAt`, `priority`, the
// slug — is locked against the application role in the schema (0100), so
// `additionalProperties: false` makes sending one a 400 rather than a value silently dropped
// and a publisher who believes their announcement is approved.
//
// `price` IS NOT IN THIS SCHEMA and that is not an omission: it is a generated column derived
// from `priceText` by the database (0100). A client sends «١٢٥٠ ريال قابل للتفاوض» and the
// board gets 1250.00 without anybody parsing it. Adding `price` here would be a field the
// app role has no grant to write.

import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { createAd, editAd, type AdDraft } from '../../core/src/ad-write.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';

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

export function registerAdRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);

  // ONE DEFINITION of what a publisher may say, used by the create and the edit.
  const DRAFT_BODY = {
    type: 'object', additionalProperties: false,
    required: ['title', 'kind', 'uploadIds'],
    properties: {
      // One to eighty is the table's own rule (0100) — no floor of five here, unlike a
      // listing or a property advertisement.
      title: { type: 'string', minLength: 1, maxLength: 80 },
      details: { type: 'string', maxLength: 1500 },
      kind: { type: 'string', enum: ['offering', 'seeking'] },
      // The number a caller dials, which is NOT the publisher's login number.
      contactPhone: { type: ['string', 'null'], pattern: '^\\+[0-9]{6,15}$' },
      cityId: { type: ['integer', 'null'], minimum: 1, maximum: 32767 },
      districtId: { type: ['integer', 'null'], minimum: 1 },
      locationUrl: { type: 'string', maxLength: 500 },
      // FREE TEXT, and forty characters is the column's cap. The numeric price is the
      // database's to derive.
      priceText: { type: 'string', maxLength: 40 },
      // Three is `ordinal BETWEEN 1 AND 3` (0100), and a repeat is refused rather than
      // collapsed — by `uniqueItems` here and by `duplicate_trade` in core, which agree.
      tradeIds: {
        type: 'array', maxItems: 3, uniqueItems: true,
        items: { type: 'integer', minimum: 1, maximum: 32767 },
      },
      // Four is `ordinal BETWEEN 1 AND 4` (0100), and an empty list is allowed: this table
      // has no photo floor.
      uploadIds: {
        type: 'array', maxItems: 4, uniqueItems: true,
        items: { type: 'string', pattern: '^[0-9a-fA-F-]{36}$' },
      },
    },
  } as const;

  /** The answers a draft can earn, shared by the create and the edit. */
  const draftRefusal = (reply: Parameters<typeof fail>[0], outcome: string) => {
    switch (outcome) {
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'unknown_city': return fail(reply, 409, 'conflict', { reason: 'unknown_city', field: 'cityId' });
      case 'unknown_trade': return fail(reply, 409, 'conflict', { reason: 'unknown_trade', field: 'tradeIds' });
      // THESE THREE ARE UNREACHABLE THROUGH THIS DOOR, and that is recorded rather than
      // pretended. `maxItems`/`uniqueItems` refuse first, with a 400 `validation_failed`
      // whose `issues` already name the field (`/tradeIds must NOT have more than 3 items`),
      // so an HTTP client never sees these 422s. They are the IN-PROCESS contract: AGENTS.md
      // has the website's server code calling core directly with no HTTP hop, and that caller
      // gets the named outcome. Measured by `mokawlon-a0` over the real route stack with
      // positive controls, after core and the schema were found to disagree about what a
      // repeated trade means — they now agree that it is refused. Do not delete these as dead
      // code, and do not widen the schema to reach them: the caps fail closed and are cheap.
      case 'duplicate_trade': return fail(reply, 422, 'duplicate_trade', { field: 'tradeIds' });
      case 'too_many_trades': return fail(reply, 422, 'too_many_trades', { field: 'tradeIds' });
      case 'too_many_photos': return fail(reply, 422, 'too_many_photos', { field: 'uploadIds' });
      default: return fail(reply, 409, 'conflict', { reason: 'unknown_photo', field: 'uploadIds' });
    }
  };

  const REFUSALS = { ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD,
    422: ERROR_WITH_FIELD };

  // I3 — post an announcement. It is born pending.
  app.post('/api/v1/ads', {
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
    const out = await withActor(r.tx, r.actor, (tx) => createAd(tx, req.body as AdDraft));
    // `pending`, said out loud: a publisher whose announcement does not appear needs to know
    // it is waiting rather than lost.
    if (out.outcome === 'created') {
      return reply.code(200).send({ id: out.id, slug: out.slug, status: 'pending' });
    }
    // A create cannot answer `unknown` — there is no row to miss.
    return draftRefusal(reply, out.outcome);
  });

  // I4 — edit. The whole announcement as it now stands, and it goes back for review.
  app.put('/api/v1/ads/:id', {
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
    const out = await withActor(r.tx, r.actor, (tx) => editAd(tx, id, req.body as AdDraft));
    if (out.outcome !== 'saved') return draftRefusal(reply, out.outcome);
    // THE NEW STATUS, said out loud. An edit sends an approved announcement back for review.
    return reply.code(200).send({ id, status: out.status });
  });
}
