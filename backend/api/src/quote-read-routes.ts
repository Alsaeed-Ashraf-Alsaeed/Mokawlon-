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
import { approvedQuote, listQuotes, quoteWithRounds, myOffers, moderatorOffer, withChanges, withSchedule, MY_OFFER_FILTERS, MY_OFFER_SORTS, MY_OFFER_CHIPS } from '../../core/src/application-read.ts';
import { APPLICATION_STATUSES, NEGOTIATION_STATUSES, VISIT_STATUSES } from '../../core/src/application-write.ts';
import { BadCursorError } from '../../core/src/cursor.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';
import { TALLY_SCHEMA } from '../../core/src/ratings.ts';
import { PROPOSED_STAGES_OUT, ROUND_OUT, CHANGES_OUT, SCHEDULE_OUT, MODERATOR_CHANGE_OUT, MODERATOR_MESSAGE_OUT, QUOTE_TERMS_OUT, QUOTE_TERMS_REQUIRED } from './quote-schema.ts';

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
                    ratingCount: { type: 'integer' },
                    // The card's stars and «الأفضل تقييماً»'s order (0456; core's `QuoteRow` says why).
                    overall: TALLY_SCHEMA, fair: { type: ['number', 'null'] } },
      required: ['id', 'name', 'slug', 'imageUrl', 'ratingScore', 'ratingCount', 'overall', 'fair'] },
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
    // Turned out by the customer's hire of another quote (0479): «لم يُختر», not «مرفوض».
    lostToHire: { type: 'boolean' },
    // Ended by the customer's BLOCK (0525): `rejected` too and closed for good, «ملغي», not «مرفوض». On D11, D18, D19 and the moderator's reader (this schema); D12's own is in request-routes.
    closedByBlock: { type: 'boolean' },
    // Ended by a MODERATOR'S CANCEL of the project (0533): `rejected` (a waiting offer) or `approved` (the hire) and closed for good, «ملغي». On D11, D18, D19 and the moderator's reader (this schema); D12's own is in request-routes.
    cancelledByModerator: { type: 'boolean' },
    // The staged bid (H5-1a): what the customer compares besides the price, on every reader.
    proposedStages: PROPOSED_STAGES_OUT,
    // The cost breakdown: the quote's parties read it (the owner, 29 September 2026; core's
    // `QUOTE_COLUMNS` says who those are).
    costLabour: { type: 'number' }, costMaterials: { type: 'number' },
    costEquipment: { type: 'number' }, costOther: { type: 'number' },
    // 0501 (the owner, 20 Nov 2026: the offer sheet): how it is priced, the period, the contractor's own lines (the same
    // audience as the cost breakdown above), the price as sent, the warranty.
    ...QUOTE_TERMS_OUT,
  },
  required: ['id', 'requestId', 'contractor', 'message', 'price', 'durationDays', 'validDays',
             'materials', 'vat', 'vatRate', 'status', 'negotiation', 'rounds', 'visit',
             'filedAt', 'decidedAt', 'lostToHire', 'closedByBlock', 'cancelledByModerator', 'proposedStages',
             'costLabour', 'costMaterials', 'costEquipment', 'costOther', ...QUOTE_TERMS_REQUIRED],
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
        required: ['id', 'slug', 'details', 'status', 'cityId'] },
      // Which of «عروضي»'s eight partitioning chips the offer is under, from its project's state too (16 Nov 2026;
      // «ملغي», `cancelled`, the seventh, and «لم يُختر», `notPicked`, the eighth, 17 Nov).
      chip: { type: ['string', 'null'], enum: [...MY_OFFER_CHIPS, null] },
      // The negotiation inline, as D11's (18 Nov 2026: the card says what the customer did). By ROLE, never an account id.
      thread: { type: 'array', items: ROUND_OUT },
      // 0513: what the contractor did to the offer outside the talk (the path merges it with `thread` by `at`). No ids, no names.
      changes: CHANGES_OUT,
      // 0514: the schedule talk («موعد جديد»), composed beside `changes`. No ids, no names.
      schedule: SCHEDULE_OUT },
      required: [...QUOTE_ROW.required, 'request', 'chip', 'thread', 'changes', 'schedule'] } },
    nextCursor: { type: ['string', 'null'] },
    // How many of the caller's offers each of «عروضي»'s chips holds, on the first page; `null` on every later one.
    counts: { type: ['object', 'null'],
      properties: Object.fromEntries(MY_OFFER_FILTERS.map((f) => [f, { type: 'integer' }])),
      required: [...MY_OFFER_FILTERS] },
  },
  required: ['items', 'nextCursor', 'counts'],
} as const;

export function registerQuoteReadRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn, elevated } = guards(deps);
  const REFUSALS = { ...errorResponses, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD } as const;

  // ---------------------------------------------------------------------------------------
  // D11 / D18 / D19 — the quotes on a project, READ (batch 34). Writes are D13/D14 (the
  // contractor's own, above) and D16 (the decision, above); D15/D17 (rounds, visits) follow.
  // ---------------------------------------------------------------------------------------
  // D11's rows carry their negotiation inline (H5-1d): the customer compares quotes with their
  // rounds on one screen, and a D18 per quote would be a request per row.
  const LISTED_QUOTE = {
    ...QUOTE_ROW,
    properties: { ...QUOTE_ROW.properties, thread: { type: 'array', items: ROUND_OUT }, changes: CHANGES_OUT, schedule: SCHEDULE_OUT },
    required: [...QUOTE_ROW.required, 'thread', 'changes', 'schedule'],
  } as const;
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;

  // D11 — the customer compares every quote on their project. OWNER ONLY: Firebase let anyone
  // read every application (`read: if true`); the plan tightens it, and the policy enforces it
  // — a project that is not the caller's answers 404, the same as one that does not exist.
  // D11 pages (D11-PAGE; rev11's FR14-a): `cursor` is the one the last page answered, `nextCursor` null after the last;
  // a cursor this list did not mint is 400 `bad_cursor`, never a first page. A caller that sends no cursor reads the
  // first page as before, `items` unchanged in shape. `approved` is the accepted quote wherever it sits in the pages,
  // or null (core's approvedQuote): the app draws the hire's cards — the plan, the completion, the review — from it,
  // and a quote accepted past the fiftieth is on no first page. It may also be among `items`; it is the same row.
  app.get('/api/v1/requests/:id/applications', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      querystring: { type: 'object', additionalProperties: false,
        properties: { cursor: { type: 'string', maxLength: 200 }, limit: { type: 'integer', minimum: 1, maximum: 50 } } },
      response: { 200: { type: 'object', properties: { items: { type: 'array', items: LISTED_QUOTE }, nextCursor: { type: ['string', 'null'] },
        approved: { ...LISTED_QUOTE, type: ['object', 'null'] } }, required: ['items', 'nextCursor', 'approved'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { cursor, limit } = req.query as { cursor?: string; limit?: number };
    try {
      const page = await withActor(r.tx, r.actor, async (tx) => {
        const quotes = await listQuotes(tx, id, { cursor, limit });
        return quotes && { ...quotes, approved: await approvedQuote(tx, id) };
      });
      if (!page) return fail(reply, 404, 'not_found');
      return reply.code(200).send(page);
    } catch (err) {
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });

  // D18 — one quote with its negotiation, to either party.
  app.get('/api/v1/requests/:id/applications/:appId', {
    schema: {
      params: { type: 'object', required: ['id', 'appId'], properties: { id: UUID, appId: UUID } },
      response: { 200: { type: 'object', properties: { quote: QUOTE_ROW, rounds: { type: 'array', items: ROUND_OUT }, changes: CHANGES_OUT, schedule: SCHEDULE_OUT },
                          required: ['quote', 'rounds', 'changes', 'schedule'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id, appId } = req.params as { id: string; appId: string };
    const out = await withActor(r.tx, r.actor, (tx) => quoteWithRounds(tx, id, appId));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });

  // D19 — «عروضي»: the contractor's quotes across every project, paged, under a chip and in an order, the first page
  // with each chip's count.
  app.get('/api/v1/me/offers', {
    schema: {
      querystring: { type: 'object', additionalProperties: false,
        properties: {
          // Written FROM core's union, not copied: one place per side for a new label.
          status: { type: 'string', enum: [...APPLICATION_STATUSES] },
          // «عروضي»'s chips and orders (the owner, 16 Nov 2026), FROM core's sets as `status` is.
          filter: { type: 'string', enum: [...MY_OFFER_FILTERS] },
          sort: { type: 'string', enum: [...MY_OFFER_SORTS] },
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
    const { status, filter, sort, cursor, limit } = req.query as {
      status?: string; filter?: string; sort?: string; cursor?: string; limit?: number };
    try {
      // 0513: each offer carries what its contractor did to it outside the talk, composed beside the reader (withChanges says why).
      const out = await withActor(r.tx, r.actor, async (tx) => {
        const page = await myOffers(tx, { status, filter, sort, cursor, limit });
        return { ...page, items: await withSchedule(tx, await withChanges(tx, page.items)) };
      });
      return reply.code(200).send(out);
    } catch (err) {
      // A MANGLED CURSOR IS 400 AND NAMES ITSELF, never a silent first page — the same
      // mapping every other paged route carries, per route, because the error handler
      // does not know which errors are a caller's and which are ours.
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });
  // The moderator's read of ONE offer's whole path (0513, case 4.1): opened from the report card of an offer. The offer, its rounds, and every
  // step its contractor took outside the talk with what each was before (so every message the offer ever carried is read), the steps a change back left
  // VOID for the parties too (`void: true`), and `messages`: every message the contractor wrote, in order (offer_message_log; the review's HIGH-1). Offers have no
  // takedown (`report_targets` 'offer' has no hide columns, 0120): this READS, and the moderator acts on the account.
  // THE GUARD IS ELEVATION, answered before any row is looked up (auth-routes.ts: a 404 from an authorisation guard is an oracle), so a
  // non-moderator, a party to the offer included, gets the 403 every /admin read gives and learns nothing about the id. A moderator
  // meets one 404 for an offer that is not there. The quote-party policies would let a party read the offer through core; core asks
  // `app_is_moderator()` itself too (moderatorOffer).
  const MODERATOR_OFFER = {
    type: 'object',
    properties: {
      quote: QUOTE_ROW, rounds: { type: 'array', items: ROUND_OUT }, changes: { type: 'array', items: MODERATOR_CHANGE_OUT }, schedule: SCHEDULE_OUT,
      messages: { type: 'array', items: MODERATOR_MESSAGE_OUT },
      request: { type: 'object',
        properties: { id: { type: 'string' }, slug: { type: 'string' }, status: { type: 'string' }, deleted: { type: 'boolean' },
                      customerId: { type: 'string' }, customerName: { type: 'string' } },
        required: ['id', 'slug', 'status', 'deleted', 'customerId', 'customerName'] },
    },
    required: ['quote', 'rounds', 'changes', 'schedule', 'messages', 'request'],
  } as const;
  app.get('/api/v1/admin/applications/:appId', {
    schema: {
      params: { type: 'object', required: ['appId'], properties: { appId: UUID } },
      response: { 200: MODERATOR_OFFER, ...REFUSALS, 403: ERROR_WITH_FIELD },
    },
  }, async (req, reply) => {
    const r = await elevated(req, reply); if (!r) return reply;
    const { appId } = req.params as { appId: string };
    const out = await withActor(r.tx, r.actor, (tx) => moderatorOffer(tx, appId));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });
}
