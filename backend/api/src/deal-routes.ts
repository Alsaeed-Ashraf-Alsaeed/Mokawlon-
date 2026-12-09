// منصة مقاولون — the property deal over HTTP (S-A, migrations 0395/0396; owner, 10 Nov 2026):
//   POST /api/v1/properties/:id/deal   {threadId}  the owner proposes «تم الاتفاق مع فلان» to the other party of a thread
//   POST /api/v1/goods/:id/deal        {threadId, quantity?}  the same for a good, with how much of it was taken (goods PT1c-b)
//   POST /api/v1/deals/:id/answer      {accept}    the person named says yes (closes the ad) or no
//   POST /api/v1/deals/:id/withdraw                the owner takes an open proposal back
//   GET  /api/v1/chats/:id/deal                    what the chat strip draws: this pair's deal, and the ads that can be proposed
//                                                  (a good's, with what is free of it and its unit: goods PT1c-c)
// Every route is signed-in only and party-only. "Not yours" and "not there" are ONE answer, 404, on all four: a deal id or a
// property id cannot be walked to learn whose it is, and a person who never contacted the ad is a stranger the owner cannot name.
// The refusals about the caller's OWN ad and OWN thread are 403 `blocked` and 409 `conflict` with a `reason` (below).
import type { FastifyInstance, FastifyReply } from 'fastify';
import { withActor } from '../../core/src/actor.ts';
import { answerDeal, proposeDeal, proposeGoodDeal, threadDeal, withdrawDeal, DEAL_KINDS, DEAL_STATES, type ProposeOutcome } from '../../core/src/deals.ts';
import { errorResponses, fail, guards, type AuthRouteDeps } from './auth-routes.ts';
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

// The wire reason for "this deal is already settled" (confirmed, declined, withdrawn or voided). NOT `not_open`: that is D13's reason for a
// project that takes no more quotes, and the apps map it to THAT sentence. The database door's own outcome is still `not_open`.
const SETTLED = 'deal_settled';

// The deal on the wire, here and in the rating route (property-review-routes.ts), which answers the same object. `review` is the
// deal's one live rating (S-B, 0402) and `canRate` whether the CALLER may rate it now.
// The list of required fields STAYS ABOVE `properties`: the app's pin (mobile-app/test/deals_wire_pin_test.dart) reads the first such list in
// this file that begins with the id as the deal's field set, and the rating nested below has a list of its own, which must come after it
// (and no comment here may spell the list out, for the pin reads comments too).
export const DEAL_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['id', 'kind', 'state', 'mine', 'proposedAt', 'answeredAt', 'review', 'canRate'],
  properties: {
    id: { type: 'string' }, kind: { type: 'string', enum: [...DEAL_KINDS] },
    // Exactly one pair is sent, by kind: a property's advert and title, or a good's (S-G2). Neither is in the required list, so each is
    // written when the deal carries it and left out otherwise.
    propertyId: { type: 'string' }, propertyTitle: { type: 'string' }, goodId: { type: 'string' }, goodTitle: { type: 'string' },
    // A good's amount (goods PT1c-c), sent with a good's deal only: how much it takes (null: the whole good) in which unit, what it
    // left once confirmed, and whether its «نعم» closes the good (core's deals.ts, goodClosesSql).
    goodQuantity: { type: ['number', 'null'] }, goodUnitKey: { type: ['string', 'null'] }, goodUnitRaw: { type: ['string', 'null'] },
    goodLeft: { type: ['number', 'null'] }, goodCloses: { type: 'boolean' },
    // A good's deal only (goods B10, RT2): it was a rental when proposed (0561's copy on the deal), for the strip's «استئجار».
    goodRent: { type: 'boolean' },
    // A good's deal only (goods B10, the wanted half, 0568): it was a wanted post's (the deal's copy): the customer asked the supplier
    // who met it, the supplier's yes closed the post for good, and the customer rates the supplier.
    goodWanted: { type: 'boolean' },
    // A property's deal only (0570): it was a wanted post's (the deal's copy), the same as goodWanted for a wanted property.
    propertyWanted: { type: 'boolean' },
    state: { type: 'string', enum: [...DEAL_STATES] }, mine: { type: 'string', enum: ['owner', 'taker'] },
    proposedAt: { type: 'string' }, answeredAt: { type: ['string', 'null'] },
    review: {
      anyOf: [
        {
          type: 'object', additionalProperties: false,
          properties: {
            id: { type: 'string' }, rate: { type: 'number' }, body: { type: 'string' }, writtenAt: { type: 'string' },
            reply: { type: ['string', 'null'] }, repliedAt: { type: ['string', 'null'] },
          },
          required: ['id', 'rate', 'body', 'writtenAt', 'reply', 'repliedAt'],
        },
        { type: 'null' },
      ],
    },
    canRate: { type: 'boolean' },
  },
} as const;

export function registerDealRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { signedIn } = guards(deps);
  const UUID = { type: 'string', pattern: UUID_PATTERN } as const;
  const REFUSALS = { ...errorResponses, 400: ERROR_WITH_FIELD, 403: ERROR_WITH_FIELD, 404: ERROR_WITH_FIELD, 409: ERROR_WITH_FIELD, 429: ERROR_WITH_FIELD };
  const DEAL = DEAL_SCHEMA;
  const ONE_DEAL = { type: 'object', additionalProperties: false, properties: { deal: DEAL }, required: ['deal'] } as const;

  // The owner proposes. 200 {deal}. 404 for an ad that is not theirs, a thread that is not theirs, or a person who never contacted
  // THIS ad; 403 `blocked`; 409 `conflict` with reason wanted | not_live | taker_gone | already_proposed (declined_recently is still
  // mapped, for a database before 0445; since 0445 no door answers it: after a «لا» the owner may ask the same person again at once);
  // 429 `rate_limited` (ten an hour and thirty a day per owner, three a day per person named). Its `Retry-After: 3600` is a MINIMUM wait,
  // not a promise: the hourly meter clears in an hour, but the daily ones (thirty an owner, three a pair) can need longer, and the door
  // answers one outcome for both, so a client that retries after an hour may be refused once more, at no cost.
  app.post('/api/v1/properties/:id/deal', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['threadId'], properties: { threadId: UUID } },
      response: { 200: ONE_DEAL, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { threadId } = req.body as { threadId: string };
    return sendProposal(reply, await withActor(r.tx, r.actor, (tx) => proposeDeal(tx, id, threadId)));
  });

  // A goods listing's publisher proposes (S-G2, 0413): the same body, answers and meters as a property's, through listing_deal_propose.
  // 0556 (goods PT1c-b): `quantity`, how much of the good the buyer took, in its unit. Left out, the take is the whole good, as before
  // (an app before goods PT2 sends none). The door answers three more 409 reasons: stock_short (more than is free of the good now),
  // whole_only (an amount for a good taken whole, other than its own quantity) and bad_quantity (three decimals at most, and a whole
  // number on a counted unit). The schema bounds it to the column's (numeric(14,3)); the door decides the rest.
  app.post('/api/v1/goods/:id/deal', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: {
        type: 'object', additionalProperties: false, required: ['threadId'],
        properties: { threadId: UUID, quantity: { type: 'number', exclusiveMinimum: 0, maximum: 99999999999 } },
      },
      response: { 200: ONE_DEAL, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { threadId, quantity } = req.body as { threadId: string; quantity?: number };
    return sendProposal(reply, await withActor(r.tx, r.actor, (tx) => proposeGoodDeal(tx, id, threadId, quantity)));
  });

  // The person named answers. 200 {deal} (state confirmed | declined). 404 for a deal that is not theirs; 403 `blocked`; 409
  // `conflict` reason deal_settled (already settled) or voided (the ad left the live set: the deal is voided now, nothing closed),
  // or stock_gone (a good's deal asked for more than it has left: voided now, the seller told; goods PT1c-a, 0555).
  app.post('/api/v1/deals/:id/answer', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      body: { type: 'object', additionalProperties: false, required: ['accept'], properties: { accept: { type: 'boolean' } } },
      response: { 200: ONE_DEAL, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const { accept } = req.body as { accept: boolean };
    const out = await withActor(r.tx, r.actor, (tx) => answerDeal(tx, id, accept));
    switch (out.outcome) {
      case 'confirmed': case 'declined': return reply.code(200).send({ deal: out.deal });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'blocked': return fail(reply, 403, 'blocked');
      case 'voided': return fail(reply, 409, 'conflict', { reason: 'voided' });
      case 'stock_gone': return fail(reply, 409, 'conflict', { reason: 'stock_gone' });
      case 'not_open': return fail(reply, 409, 'conflict', { reason: SETTLED });
    }
  });

  // The owner withdraws. 200 {deal} (state withdrawn). 404 for a deal that is not theirs; 409 `conflict` reason deal_settled.
  app.post('/api/v1/deals/:id/withdraw', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: { 200: ONE_DEAL, ...REFUSALS },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => withdrawDeal(tx, id));
    switch (out.outcome) {
      case 'withdrawn': return reply.code(200).send({ deal: out.deal });
      case 'unknown': return fail(reply, 404, 'not_found');
      case 'not_open': return fail(reply, 409, 'conflict', { reason: SETTLED });
    }
  });

  // What the strip draws for this thread: {deal: this pair's open proposal or newest deal | null, candidates: the caller's ads this
  // person contacted that can be proposed, at most five}. 404 for a thread the caller is not a party to or a block has closed.
  app.get('/api/v1/chats/:id/deal', {
    schema: {
      params: { type: 'object', required: ['id'], properties: { id: UUID } },
      response: {
        200: {
          type: 'object', additionalProperties: false,
          properties: {
            deal: { anyOf: [DEAL, { type: 'null' }] },
            candidates: {
              type: 'array',
              items: {
                type: 'object', additionalProperties: false,
                properties: { kind: { type: 'string', enum: [...DEAL_KINDS] }, propertyId: { type: 'string' }, goodId: { type: 'string' }, title: { type: 'string' },
                  // A good's amount question (goods PT1c-c; its stock, `quantity`, goods PT2a; core's DealCandidate says each): sent with a
                  // good only.
                  wholeOnly: { type: 'boolean' }, free: { type: ['number', 'null'] }, quantity: { type: ['number', 'null'] },
                  unitKey: { type: ['string', 'null'] },
                  unitRaw: { type: ['string', 'null'] }, decimals: { type: ['integer', 'null'] }, priceClears: { type: 'boolean' },
                  priceIsText: { type: 'boolean' },
                  // goods B10, RT2: the good is on offer for rent (its dialog asks «تأكيد استئجار السلعة»).
                  rent: { type: 'boolean' },
                  // goods B10, the wanted half (0568): the good is a wanted post, the caller its customer (its dialog asks whether this
                  // person met the need; the yes closes the post for good). Sent with a property too since 0570: a wanted property.
                  wanted: { type: 'boolean' } },
                required: ['kind', 'title'],
              },
            },
          },
          required: ['deal', 'candidates'],
        },
        ...REFUSALS,
      },
    },
  }, async (req, reply) => {
    const r = await signedIn(req, reply); if (!r) return reply;
    const { id } = req.params as { id: string };
    const out = await withActor(r.tx, r.actor, (tx) => threadDeal(tx, id));
    if (!out) return fail(reply, 404, 'not_found');
    return reply.code(200).send(out);
  });
}

/** A proposal's answer, one mapping for both kinds: a property's and a good's refusals are the same set and answer the same. */
function sendProposal(reply: FastifyReply, out: ProposeOutcome) {
  switch (out.outcome) {
    case 'proposed': return reply.code(200).send({ deal: out.deal });
    case 'unknown': return fail(reply, 404, 'not_found');
    case 'blocked': return fail(reply, 403, 'blocked');
    case 'rate_limited': reply.header('retry-after', '3600'); return fail(reply, 429, 'rate_limited');
    case 'wanted': case 'not_live': case 'taker_gone': case 'already_proposed': case 'declined_recently':
    case 'stock_short': case 'whole_only': case 'bad_quantity':
      return fail(reply, 409, 'conflict', { reason: out.outcome });
  }
}
