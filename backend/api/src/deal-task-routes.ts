// منصة مقاولون — S-H over HTTP: what a deal still asks of the caller, for the banner the app keeps on top until it is done (owner,
// 12 Nov 2026: the other party «may lose the action, as this action is important»).
//   GET /api/v1/me/deal-tasks   → {toAnswer: [task], toRate: [task]}, each task {dealId, kind, title, threadId, at}, and a good's
//                                 how much of it the deal takes (goodQuantity, goodUnitKey, goodUnitRaw: goods PT1c-c) and whether
//                                 it was a rental (goodRent: goods B10, RT2)
// Signed-in only; the caller's own deals as the person named. Both lists always present (empty is []), newest deal first, at most
// ten each. A task acted on since it was read is refused by its own door as it already is: answering a settled deal is 409 `conflict`
// reason deal_settled (or voided), rating a rated property is 409 `conflict` reason already_rated — the app drops the banner on either. What is in each
// list, and why, is core/src/deal-tasks.ts's header.
import type { FastifyInstance } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { DEAL_TASK_KINDS, myDealTasks } from '../../core/src/deal-tasks.ts';
import { errorResponses, guards, type AuthRouteDeps } from './auth-routes.ts';

// One task on the wire. THE LIST OF REQUIRED FIELDS STAYS FIRST in this file: the app's pin reads the first such list here as the
// task's field set, so no other required list, and no comment spelling one out, may come before it.
export const DEAL_TASK_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['dealId', 'kind', 'title', 'threadId', 'at'],
  properties: {
    dealId: { type: 'string' },
    // `good` arrives with S-G (goods deals); the app draws both from the start.
    kind: { type: 'string', enum: [...DEAL_TASK_KINDS] },
    title: { type: 'string' }, threadId: { type: 'string' }, at: { type: 'string' },
    // A good's task only (goods PT1c-c): how much the deal takes (null: the whole good), in the unit it was proposed in.
    goodQuantity: { type: ['number', 'null'] }, goodUnitKey: { type: ['string', 'null'] }, goodUnitRaw: { type: ['string', 'null'] },
    // A good's task only (goods B10, RT2): the deal was a rental (0561), so the banner asks «هل استأجرت السلعة؟».
    goodRent: { type: 'boolean' },
    // A good's task only (goods B10, the wanted half, 0568): the deal was a wanted post's, so the supplier is asked «هل لبّيت هذا
    // الطلب؟» and the customer is asked to rate the supplier who met it.
    goodWanted: { type: 'boolean' },
    // A property's task only (0570): the same for a wanted property, so the person who met it is asked «هل لبّيت هذا الطلب؟» and
    // the customer is asked to rate that person.
    propertyWanted: { type: 'boolean' },
  },
} as const;

export function registerDealTaskRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  app.get('/api/v1/me/deal-tasks', {
    schema: {
      response: {
        200: {
          type: 'object', additionalProperties: false,
          properties: {
            toAnswer: { type: 'array', items: DEAL_TASK_SCHEMA },
            toRate: { type: 'array', items: DEAL_TASK_SCHEMA },
          },
          required: ['toAnswer', 'toRate'],
        },
        ...errorResponses,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    return reply.code(200).send(await withActor(r.tx, r.actor, (tx) => myDealTasks(tx)));
  });
}
