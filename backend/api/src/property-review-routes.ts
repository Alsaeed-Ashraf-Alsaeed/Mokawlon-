// منصة مقاولون — a property is rated by the person who took it, and the owner replies (S-B, migration 0402; owner, 10 Nov 2026):
//   POST /api/v1/deals/:id/review                {rate, body?}   the person named in a CONFIRMED deal rates its owner, once
//   POST /api/v1/property-reviews/:id/reply      {reply}         the rated owner answers a rating, once
// Both are signed-in only. The first answers the Deal itself (deal-routes.ts's DEAL_SCHEMA, now with `review` filled and `canRate`
// false), so the app redraws the strip from the answer; the strip's own read (GET /chats/:id/deal) carries the same two fields.
// "Not yours" and "not there" are ONE answer, 404, on the first: a deal id cannot be walked to learn whose it is.
// Refusals: 400 validation_failed (stars not in halves from one to five, words over 400), 404 not_found, 409 conflict with a reason —
// `not_confirmed` (proposed, declined, withdrawn or voided) or `already_rated` (this deal OR this PROPERTY has its rating, taken down or
// not: one rating per property, ever; the same person may rate the same owner for another property, owner 12 Nov 2026). NO 403 `blocked` and NO 429: a block does not rewrite history (0261), and the two unique indexes
// are the bound. The reply's refusals are F3's (reviews/:id/reply): 404, 403 forbidden `not_the_subject`, 409 `already_replied`, 400.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { rateDeal, replyToGoodReview, replyToPropertyReview, type PropertyReviewDraft } from '../../core/src/property-reviews.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
import { DEAL_SCHEMA } from './deal-routes.ts';
import { UUID_PATTERN } from '../../core/src/ids.ts';

const ERROR_WITH_FIELD = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' }, reason: { type: 'string' }, field: { type: 'string' }, issues: { type: 'array', items: { type: 'string' } } },
      required: ['code'],
    },
  },
  required: ['error'],
} as const;

export function registerPropertyReviewRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const REFUSALS = { ...errorResponses, 400: ERROR_WITH_FIELD, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD };

  app.post('/api/v1/deals/:id/review', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: {
        type: 'object', additionalProperties: false, required: ['rate'],
        properties: {
          // One to five in halves: `multipleOf: 0.5` is exact for these doubles; the door refuses anything else by name as well.
          rate: { type: 'number', minimum: 1, maximum: 5, multipleOf: 0.5 },
          body: { type: ['string', 'null'], maxLength: 400 },
        },
      },
      response: { 200: { type: 'object', additionalProperties: false, properties: { deal: DEAL_SCHEMA }, required: ['deal'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => rateDeal(tx, id, req.body as PropertyReviewDraft));
    switch (out.outcome) {
      case 'written': return reply.code(200).send({ deal: out.deal });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'bad_rate': return fail(reply, 400, 'validation_failed', { issues: ['rate is one to five, in halves'] });
      case 'not_confirmed': case 'already_rated': return fail(reply, 409, 'conflict', { reason: out.outcome });
    }
  });

  app.post('/api/v1/property-reviews/:id/reply', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['reply'], properties: { reply: { type: 'string', minLength: 1, maxLength: 400 } } },
      response: { 200: { type: 'object', additionalProperties: false, properties: { repliedAt: { type: 'string' } }, required: ['repliedAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { reply: text } = req.body as { reply: string };
    const out = await withActor(r.tx, r.actor, (tx) => replyToPropertyReview(tx, id, text));
    switch (out.outcome) {
      case 'replied': return reply.code(200).send({ repliedAt: out.repliedAt });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_subject': return fail(reply, 403, 'forbidden', { reason: 'not_the_subject' });
      case 'already_replied': return fail(reply, 409, 'conflict', { reason: 'already_replied' });
      case 'blank': return fail(reply, 400, 'validation_failed', { issues: ['reply: nothing is left once trimmed'] });
    }
  });

  // The rated publisher replies once to a GOODS rating (S-G2, 0413's listing_review_reply): the same body and answers as above.
  app.post('/api/v1/good-reviews/:id/reply', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['reply'], properties: { reply: { type: 'string', minLength: 1, maxLength: 400 } } },
      response: { 200: { type: 'object', additionalProperties: false, properties: { repliedAt: { type: 'string' } }, required: ['repliedAt'] }, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { reply: text } = req.body as { reply: string };
    const out = await withActor(r.tx, r.actor, (tx) => replyToGoodReview(tx, id, text));
    switch (out.outcome) {
      case 'replied': return reply.code(200).send({ repliedAt: out.repliedAt });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_the_subject': return fail(reply, 403, 'forbidden', { reason: 'not_the_subject' });
      case 'already_replied': return fail(reply, 409, 'conflict', { reason: 'already_replied' });
      case 'blank': return fail(reply, 400, 'validation_failed', { issues: ['reply: nothing is left once trimmed'] });
    }
  });
}
