// منصة مقاولون — the quotes on a project, read: D11 (the customer's list), D18 (one quote with
// its negotiation, to either party), D19 («عروضي», the contractor's offers across every project).
//
// A file of its own rather than more of `request-routes.ts`, which the two write batches
// before this one had already taken past six hundred lines — and because these three are one
// SHAPE (`QuoteRow`, from `application-read.ts`) with three readers, which is easier to hold
// to the database when the schema for that shape is declared once, here.
//
// EVERY REFUSAL IS ONE 404. A project that is not the caller's, a quote that is not on the
// project in the URL, a quote the policy hides, a quote that does not exist: the same answer,
// so none of these routes can be walked for ids. The policy (`applications_read`) decides who
// is a party; core runs every SELECT as the caller and a row the policy hides is `null`.

import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { listQuotes, quoteWithRounds, myOffers } from '../../core/src/application-read.ts';
import { APPLICATION_STATUSES, NEGOTIATION_STATUSES, VISIT_STATUSES } from '../../core/src/application-write.ts';
import { BadCursorError } from '../../core/src/cursor.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';
import { PROPOSED_STAGES_OUT, ROUND_OUT } from './quote-schema.ts';

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string' }, reason: { type: 'string' }, field: { type: 'string' },
        issues: { type: 'array', items: { type: 'string' } },
      },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

/** A quote as D11, D18 and D19 serialise it. */
const QUOTE_ROW = {
  type: 'object',
  properties: {
    id: { type: 'string' }, requestId: { type: 'string' },
    contractor: { type: 'object',
      properties: { id: { type: 'string' }, name: { type: 'string' }, slug: { type: 'string' },
                    imageUrl: { type: 'string' }, ratingScore: { type: ['number', 'null'] },
                    ratingCount: { type: 'integer' } },
      required: ['id', 'name', 'slug', 'imageUrl', 'ratingScore', 'ratingCount'] },
    message: { type: 'string' }, price: { type: 'number' }, durationDays: { type: 'integer' },
    validDays: { type: 'integer' }, materials: { type: 'string' }, vat: { type: 'string' },
    vatRate: { type: 'number' }, status: { type: 'string', enum: [...APPLICATION_STATUSES] },
    negotiation: { type: 'string', enum: [...NEGOTIATION_STATUSES] },
    rounds: { type: 'integer' },
    // WHO PROPOSED IT is said relative to the caller, never as an account id (rev, H5-1d): a
    // contractor reading a customer's proposal would otherwise hold the customer's account id —
    // the stable per-customer handle D1 and D2 withhold by decision — and no client needs it once
    // `proposedByMe` exists. Core keeps `proposedBy` for its own logic; the serialiser drops it.
    visit: { type: 'object',
      properties: { at: { type: ['string', 'null'] }, status: { type: 'string', enum: [...VISIT_STATUSES] },
                    proposedByMe: { type: 'boolean' } },
      required: ['at', 'status', 'proposedByMe'] },
    filedAt: { type: 'string' }, decidedAt: { type: ['string', 'null'] },
    // The staged bid (H5-1a): what the customer compares besides the price, on every reader.
    proposedStages: PROPOSED_STAGES_OUT,
    // The cost breakdown: the quote's parties read it (the owner, 29 September 2026; core's
    // `QUOTE_COLUMNS` says who those are).
    costLabour: { type: 'number' }, costMaterials: { type: 'number' },
    costEquipment: { type: 'number' }, costOther: { type: 'number' },
  },
  required: ['id', 'requestId', 'contractor', 'message', 'price', 'durationDays', 'validDays',
             'materials', 'vat', 'vatRate', 'status', 'negotiation', 'rounds', 'visit',
             'filedAt', 'decidedAt', 'proposedStages',
             'costLabour', 'costMaterials', 'costEquipment', 'costOther'],
} as const;

/**
 * D19's page — «عروضي». Exported for the test that holds the project's description to a string on
 * the wire (0316), as the board's and the request page's schemas are held (`my-offers.test.ts`).
 */
export const MY_OFFERS_PAGE = {
  type: 'object',
  properties: {
    items: { type: 'array', items: { ...QUOTE_ROW, properties: { ...QUOTE_ROW.properties,
      request: { type: ['object', 'null'],
        properties: { id: { type: 'string' }, slug: { type: 'string' }, details: { type: 'string' },
                      status: { type: 'string' }, cityId: { type: ['integer', 'null'] } },
        required: ['id', 'slug', 'details', 'status', 'cityId'] } },
      required: [...QUOTE_ROW.required, 'request'] } },
    nextCursor: { type: ['string', 'null'] },
  },
  required: ['items', 'nextCursor'],
} as const;

export function registerQuoteReadRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const REFUSALS = { ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD } as const;

  // ---------------------------------------------------------------------------------------
  // D11 / D18 / D19 — the quotes on a project, READ (batch 34). Writes are D13/D14 (the
  // contractor's own, above) and D16 (the decision, above); D15/D17 (rounds, visits) follow.
  // ---------------------------------------------------------------------------------------
  // D11's rows carry their negotiation inline (H5-1d): the customer compares quotes with their
  // rounds on one screen, and a D18 per quote would be a request per row.
  const LISTED_QUOTE = {
    ...QUOTE_ROW,
    properties: { ...QUOTE_ROW.properties, thread: { type: 'array', items: ROUND_OUT } },
    required: [...QUOTE_ROW.required, 'thread'],
  } as const;
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;

  // D11 — the customer compares every quote on their project. OWNER ONLY: Firebase let anyone
  // read every application (`read: if true`); the plan tightens it, and the policy enforces it
  // — a project that is not the caller's answers 404, the same as one that does not exist.
  app.get('/api/v1/requests/:id/applications', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 200: { type: 'object', properties: { items: { type: 'array', items: LISTED_QUOTE } }, required: ['items'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const items = await withActor(r.tx, r.actor, (tx) => listQuotes(tx, id));
    if (!items) return fail(reply, 404, 'not_found');
    return reply.code(200).send({ items });
  });

  // D18 — one quote with its negotiation, to either party.
  app.get('/api/v1/requests/:id/applications/:appId', {
    schema: {
      params: { type: 'object', required: ['id', 'appId'], properties: { id: UUID, appId: UUID } },
      response: { 200: { type: 'object', properties: { quote: QUOTE_ROW, rounds: { type: 'array', items: ROUND_OUT } }, required: ['quote', 'rounds'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, appId } = req.params as { id: string; appId: string };
    const out = await withActor(r.tx, r.actor, (tx) => quoteWithRounds(tx, id, appId));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // D19 — «عروضي»: the contractor's quotes across every project, paged.
  app.get('/api/v1/me/offers', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: {
          // Written FROM core's union, not copied: one place per side for a new label.
          status: { type: 'string', enum: [...APPLICATION_STATUSES] },
          cursor: { type: 'string', maxLength: 200 },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        } },
      response: {
        200: MY_OFFERS_PAGE,
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { status, cursor, limit } = req.query as { status?: string; cursor?: string; limit?: number };
    try {
      const out = await withActor(r.tx, r.actor, (tx) => myOffers(tx, { status, cursor, limit }));
      return reply.code(200).send(out);
    } catch (err) {
      // A MANGLED CURSOR IS 400 AND NAMES ITSELF, never a silent first page — the same
      // mapping every other paged route carries, per route, because the error handler
      // does not know which errors are a caller's and which are ours.
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });
}
