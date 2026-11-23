// منصة مقاولون — S-R over HTTP: the caller's own ratings page (owner, 12 Nov 2026: one page with every rating type, opened by a
// rating's notice and by the profile's rating card).
//   GET /api/v1/me/ratings?kind=project|property|good&cursor=   → {summary, items, nextCursor}
// Signed-in only; the caller's own ratings, so no account id is taken from the request. `kind` narrows the LIST (absent: every
// kind); the summary is always every kind's. 20 a page, newest first; a cursor this list (of this kind) did not mint is 400
// `bad_cursor`, as on every paged route. What is counted, listed and withheld is core/src/ratings.ts's header.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { BadCursorError } from '../../core/src/cursor.ts';
import { myRatings, RATING_KINDS, RATING_SUMMARY_SCHEMA, type RatingKind } from '../../core/src/ratings.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';

// One rating on the wire. THE LIST OF REQUIRED FIELDS STAYS FIRST in this file: the app's pin reads the first such list here as the
// item's field set, so no other required list, and no comment spelling one out, may come before it.
export const RATING_ITEM_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['kind', 'id', 'thingId', 'title', 'rate', 'body', 'writtenAt', 'reply', 'repliedAt', 'raterName', 'raterImageUrl', 'criteria'],
  properties: {
    kind: { type: 'string', enum: [...RATING_KINDS] }, id: { type: 'string' }, thingId: { type: ['string', 'null'] },
    title: { type: 'string' }, rate: { type: 'number' }, body: { type: 'string' }, writtenAt: { type: 'string' },
    reply: { type: ['string', 'null'] }, repliedAt: { type: ['string', 'null'] },
    raterName: { type: 'string' }, raterImageUrl: { type: ['string', 'null'] },
    // A project rating's scores, `{}` otherwise (ratings.ts): a contractor's four, or a customer's four (0505). The labels are the
    // database's enum, so they are named, not open.
    criteria: {
      type: 'object', additionalProperties: false,
      properties: {
        workmanship: { type: 'number' }, punctuality: { type: 'number' },
        cleanliness: { type: 'number' }, priceAccuracy: { type: 'number' },
        requirementsClarity: { type: 'number' }, paymentCommitment: { type: 'number' },
        responsiveness: { type: 'number' }, agreementCommitment: { type: 'number' },
      },
    },
  },
} as const;

/** {overall, project, property, good}: here, on GET /me (me-routes.ts), on S-C's public profile, and on an ad's page; core's. */
export { RATING_SUMMARY_SCHEMA };

export function registerRatingRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  app.get('/api/v1/me/ratings', {
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: { kind: { type: 'string', enum: [...RATING_KINDS] }, cursor: { type: 'string', maxLength: 400 } },
      },
      response: {
        200: {
          type: 'object', additionalProperties: false,
          properties: {
            summary: RATING_SUMMARY_SCHEMA,
            items: { type: 'array', items: RATING_ITEM_SCHEMA },
            nextCursor: { type: ['string', 'null'] },
          },
          required: ['summary', 'items', 'nextCursor'],
        },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { kind, cursor } = req.query as { kind?: RatingKind; cursor?: string };
    try {
      return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => myRatings(tx, { kind, cursor })));
    } catch (err) {
      // A cursor this list did not mint is the caller's typo, 400 by name, as on every paged route (cursor.ts).
      if (err instanceof BadCursorError) return fail(reply, 400, 'bad_cursor');
      throw err;
    }
  });
}
